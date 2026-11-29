import sys
import os
import unittest
from unittest.mock import patch, MagicMock
import hashlib
import hmac
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from fastapi.testclient import TestClient
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

# Ensure backend root is on sys.path
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from pymongo.collection import Collection

from app.main import app
from app.utils.firebase_auth import get_current_firebase_user, get_optional_firebase_user
from app.database.connection import get_db, check_database_connection
from app.utils.crypto import (
    encrypt_pin_gcm,
    decrypt_pin_gcm,
    compute_pin_hmac,
    verify_pin_hmac,
    _parse_and_validate_key,
    get_encryption_key,
    get_hmac_key
)

client = TestClient(app)

# Test User Identifiers
REST_A_UID = "test-firebase-rest-aaa"
REST_B_UID = "test-firebase-rest-bbb"
SHEL_A_UID = "test-firebase-shel-xxx"
SHEL_B_UID = "test-firebase-shel-yyy"


def _make_mock_user(uid: str, email: str, name: str):
    return {"uid": uid, "email": email, "name": name}


class TestDonationLifecycleSuite(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        """Seed mock test users into MongoDB users collection for role checks."""
        cls.db = get_db()
        cls.has_db = (cls.db is not None and check_database_connection())
        cls.created_donation_ids = set()

        now_iso = datetime.now(timezone.utc).isoformat()

        cls.test_users = [
            {
                "id": REST_A_UID,
                "uid": REST_A_UID,
                "email": "rest_a@test.com",
                "role": "restaurant",
                "name": "Chef Vikram A",
                "organizationName": "The Royal Kitchen A",
                "phone": "+91 9820011111",
                "address": "42 Senapati Bapat Marg, Lower Parel, Mumbai",
                "createdAt": now_iso
            },
            {
                "id": REST_B_UID,
                "uid": REST_B_UID,
                "email": "rest_b@test.com",
                "role": "restaurant",
                "name": "Chef Sunil B",
                "organizationName": "The Continental Cafe B",
                "phone": "+91 9820022222",
                "address": "Hill Road, Bandra West, Mumbai",
                "createdAt": now_iso
            },
            {
                "id": SHEL_A_UID,
                "uid": SHEL_A_UID,
                "email": "shel_a@test.com",
                "role": "shelter",
                "name": "Sister Anita A",
                "organizationName": "Anandam Shelter A",
                "phone": "+91 9930033333",
                "address": "Matunga East, Mumbai",
                "createdAt": now_iso
            },
            {
                "id": SHEL_B_UID,
                "uid": SHEL_B_UID,
                "email": "shel_b@test.com",
                "role": "shelter",
                "name": "Brother David B",
                "organizationName": "Seva Food Bank B",
                "phone": "+91 9930044444",
                "address": "Dharavi, Mumbai",
                "createdAt": now_iso
            }
        ]

        if cls.has_db:
            for u in cls.test_users:
                cls.db["users"].update_one(
                    {"id": u["id"]},
                    {"$set": u},
                    upsert=True
                )
        else:
            # Fallback memory store
            from app.routes.auth import _FALLBACK_USERS
            for u in cls.test_users:
                _FALLBACK_USERS[u["id"]] = u

    @classmethod
    def tearDownClass(cls):
        """Cleanly purge all test records from MongoDB."""
        if cls.has_db:
            # Purge test users
            test_uids = [REST_A_UID, REST_B_UID, SHEL_A_UID, SHEL_B_UID]
            cls.db["users"].delete_many({"id": {"$in": test_uids}})
            cls.db["restaurants"].delete_many({"id": {"$in": test_uids}})
            cls.db["shelters"].delete_many({"id": {"$in": test_uids}})

            # Purge all test donations created in this run
            if cls.created_donation_ids:
                cls.db["donations"].delete_many({"id": {"$in": list(cls.created_donation_ids)}})

    def tearDown(self):
        app.dependency_overrides.clear()

    def _create_sample_donation(self, restaurant_uid=REST_A_UID, hours_to_expiry=12):
        """Helper to create a fresh valid donation."""
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            restaurant_uid, f"{restaurant_uid}@test.com", "Test Chef"
        )
        now = datetime.now(timezone.utc)
        prep = (now - timedelta(hours=1)).isoformat().replace("+00:00", "Z")
        exp = (now + timedelta(hours=hours_to_expiry)).isoformat().replace("+00:00", "Z")

        res = client.post("/api/donations", json={
            "foodName": "Fresh Steamed Veg Rice & Dal",
            "category": "Cooked Meals",
            "dietary": "Vegetarian",
            "quantity": 30.0,
            "unit": "meals",
            "description": "Insulated hot cambros",
            "preparedAt": prep,
            "expiresAt": exp,
            "pickupAddress": "42 Senapati Bapat Marg, Lower Parel, Mumbai",
            "pickupLocation": {"type": "Point", "coordinates": [72.8295, 18.9986]},
            "freshnessDeclaration": True
        })
        self.assertEqual(res.status_code, 201)
        don = res.json()
        self.__class__.created_donation_ids.add(don["id"])
        return don

    # -------------------------------------------------------------
    # 1. Unauthenticated donation creation returns 401
    # -------------------------------------------------------------
    def test_01_unauthenticated_donation_creation(self):
        res = client.post("/api/donations", json={
            "foodName": "Biryani",
            "category": "Cooked Meals",
            "quantity": 10.0,
            "unit": "meals",
            "preparedAt": "2026-11-20T10:00:00Z",
            "expiresAt": "2026-11-30T22:00:00Z",
            "pickupAddress": "Mumbai Central",
            "pickupLocation": {"type": "Point", "coordinates": [72.82, 18.99]},
            "freshnessDeclaration": True
        })
        self.assertEqual(res.status_code, 401)
        self.assertIn("Authorization header missing", res.json()["detail"])

    # -------------------------------------------------------------
    # 2. Shelter cannot create a donation (403)
    # -------------------------------------------------------------
    def test_02_shelter_cannot_create_donation(self):
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Shelter User"
        )
        now = datetime.now(timezone.utc)
        res = client.post("/api/donations", json={
            "foodName": "Shelter Attempt Listing",
            "category": "Cooked Meals",
            "quantity": 20.0,
            "unit": "meals",
            "preparedAt": now.isoformat().replace("+00:00", "Z"),
            "expiresAt": (now + timedelta(hours=6)).isoformat().replace("+00:00", "Z"),
            "pickupAddress": "Matunga Shelter Center",
            "pickupLocation": {"type": "Point", "coordinates": [72.85, 19.02]},
            "freshnessDeclaration": True
        })
        self.assertEqual(res.status_code, 403)
        self.assertIn("Only users with role 'restaurant'", res.json()["detail"])

    # -------------------------------------------------------------
    # 3. Restaurant can create its own donation
    # -------------------------------------------------------------
    def test_03_restaurant_can_create_own_donation(self):
        don = self._create_sample_donation(REST_A_UID, hours_to_expiry=8)
        self.assertEqual(don["restaurantId"], REST_A_UID)
        self.assertEqual(don["status"], "available")
        self.assertIn("DON-2026-", don["id"])

    # -------------------------------------------------------------
    # 4. Forged restaurant ID is ignored / derived from user
    # -------------------------------------------------------------
    def test_04_forged_restaurant_id_ignored(self):
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram"
        )
        now = datetime.now(timezone.utc)
        res = client.post("/api/donations", json={
            "foodName": "Dal Makhani",
            "category": "Cooked Meals",
            "quantity": 15.0,
            "unit": "meals",
            "preparedAt": now.isoformat().replace("+00:00", "Z"),
            "expiresAt": (now + timedelta(hours=5)).isoformat().replace("+00:00", "Z"),
            "pickupAddress": "42 Senapati Bapat Marg, Lower Parel",
            "pickupLocation": {"type": "Point", "coordinates": [72.8295, 18.9986]},
            "freshnessDeclaration": True,
            # Malicious attempt to forge another restaurant's ownership
            "restaurantId": "forged-victim-restaurant-999",
            "restaurantName": "Hacked Restaurant Name"
        })
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.__class__.created_donation_ids.add(data["id"])
        # Must strictly be REST_A_UID, NOT the forged ID!
        self.assertEqual(data["restaurantId"], REST_A_UID)
        self.assertNotEqual(data["restaurantId"], "forged-victim-restaurant-999")

    # -------------------------------------------------------------
    # 5. Restaurant cannot cancel another restaurant's donation (403)
    # -------------------------------------------------------------
    def test_05_restaurant_cannot_cancel_other_restaurant_donation(self):
        # Create donation under Restaurant A
        don = self._create_sample_donation(REST_A_UID)

        # Restaurant B attempts to cancel it
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_B_UID, "rest_b@test.com", "Chef Sunil B"
        )
        res = client.post(f"/api/donations/{don['id']}/cancel", json={
            "reason": "Malicious cancellation attempt"
        })
        self.assertEqual(res.status_code, 403)
        self.assertIn("not authorized", res.json()["detail"].lower())

    # -------------------------------------------------------------
    # 6. Unauthenticated claim returns 401
    # -------------------------------------------------------------
    def test_06_unauthenticated_claim_returns_401(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides.clear()
        res = client.post(f"/api/donations/{don['id']}/claim", json={
            "pickupNotes": "Anon claim"
        })
        self.assertEqual(res.status_code, 401)

    # -------------------------------------------------------------
    # 7. Restaurant cannot claim a donation (403)
    # -------------------------------------------------------------
    def test_07_restaurant_cannot_claim_donation(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_B_UID, "rest_b@test.com", "Chef Sunil B"
        )
        res = client.post(f"/api/donations/{don['id']}/claim", json={
            "pickupNotes": "Restaurant claiming food"
        })
        self.assertEqual(res.status_code, 403)
        self.assertIn("Only verified shelters", res.json()["detail"])

    # -------------------------------------------------------------
    # 8. Shelter can claim an available donation
    # -------------------------------------------------------------
    def test_08_shelter_can_claim_available_donation(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        res = client.post(f"/api/donations/{don['id']}/claim", json={
            "pickupNotes": "Van dispatched with insulated boxes",
            "estimatedArrival": "45 minutes"
        })
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["status"], "claimed")
        self.assertEqual(data["claimedBy"]["shelterId"], SHEL_A_UID)
        self.assertIn("pickupPin", data)

    # -------------------------------------------------------------
    # 9. Two simultaneous claim attempts cannot both succeed
    # -------------------------------------------------------------
    def test_09_two_simultaneous_claim_attempts_cannot_both_succeed(self):
        don = self._create_sample_donation(REST_A_UID)
        donation_id = don["id"]

        results = []

        def attempt_claim(shelter_uid):
            # Each thread uses its own TestClient or simulated call
            override_user = _make_mock_user(shelter_uid, f"{shelter_uid}@test.com", "Shelter")
            thread_app = app
            thread_client = TestClient(thread_app)
            # Override for this call
            thread_app.dependency_overrides[get_current_firebase_user] = lambda: override_user
            res = thread_client.post(f"/api/donations/{donation_id}/claim", json={
                "pickupNotes": f"Claim by {shelter_uid}"
            })
            results.append((shelter_uid, res.status_code, res.json()))

        with ThreadPoolExecutor(max_workers=2) as executor:
            f1 = executor.submit(attempt_claim, SHEL_A_UID)
            f2 = executor.submit(attempt_claim, SHEL_B_UID)
            f1.result()
            f2.result()

        status_codes = [r[1] for r in results]
        # Exactly one must be 200 (success), and the other must be 409 (conflict)
        self.assertEqual(sorted(status_codes), [200, 409])

    # -------------------------------------------------------------
    # 10. Expired donation cannot be claimed (409)
    # -------------------------------------------------------------
    def test_10_expired_donation_cannot_be_claimed(self):
        don = self._create_sample_donation(REST_A_UID, hours_to_expiry=2)
        # Directly backdate expiry in DB to simulate expired item
        past_iso = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat().replace("+00:00", "Z")
        if self.has_db:
            self.db["donations"].update_one({"id": don["id"]}, {"$set": {"expiresAt": past_iso}})
        else:
            from app.routes.donations import _FALLBACK_DONATIONS
            for d in _FALLBACK_DONATIONS:
                if d["id"] == don["id"]:
                    d["expiresAt"] = past_iso

        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        res = client.post(f"/api/donations/{don['id']}/claim", json={
            "pickupNotes": "Claiming expired food"
        })
        self.assertEqual(res.status_code, 409)
        self.assertIn("expired", res.json()["detail"].lower())

    # -------------------------------------------------------------
    # 11. Claiming shelter receives the PIN
    # -------------------------------------------------------------
    def test_11_claiming_shelter_receives_pin(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        res = client.post(f"/api/donations/{don['id']}/claim", json={
            "pickupNotes": "Pickup scheduled"
        })
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("pickupPin", data)
        pin = data["pickupPin"]
        self.assertTrue(len(pin) == 4 and pin.isdigit(), f"PIN {pin} is not 4 digits")

    # -------------------------------------------------------------
    # 12. Public listing does not expose the PIN or its hash
    # -------------------------------------------------------------
    def test_12_public_listing_does_not_expose_pin_or_hash(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Test"})
        self.assertEqual(claim_res.status_code, 200)

        # Anonymous public calls
        app.dependency_overrides.clear()
        res_list = client.get("/api/donations")
        self.assertEqual(res_list.status_code, 200)
        for item in res_list.json():
            self.assertNotIn("pickupPin", item)
            self.assertNotIn("pinHmac", item)
            self.assertNotIn("pinSalt", item)
            self.assertNotIn("pinNonce", item)
            self.assertNotIn("pinCiphertext", item)
            self.assertNotIn("pinHash", item)
            self.assertNotIn("claimantPinCipher", item)

        # Anonymous public call on claimed donation returns 404 (Requirement 3: Protect individual donation retrieval)
        res_anon_claimed = client.get(f"/api/donations/{don['id']}")
        self.assertEqual(res_anon_claimed.status_code, 404)

        # Authenticated owning restaurant retrieves its donation and verifies internal PIN secrets are stripped
        rest_user = _make_mock_user(REST_A_UID, "rest_a@test.com", "Chef Vikram A")
        app.dependency_overrides[get_current_firebase_user] = lambda: rest_user
        app.dependency_overrides[get_optional_firebase_user] = lambda: rest_user
        res_single = client.get(f"/api/donations/{don['id']}")
        self.assertEqual(res_single.status_code, 200)
        single_data = res_single.json()
        self.assertNotIn("pickupPin", single_data)
        self.assertNotIn("pinHmac", single_data)
        self.assertNotIn("pinSalt", single_data)
        self.assertNotIn("pinNonce", single_data)
        self.assertNotIn("pinCiphertext", single_data)
        self.assertNotIn("pinHash", single_data)
        self.assertNotIn("claimantPinCipher", single_data)

    # -------------------------------------------------------------
    # 13. Another shelter cannot retrieve the claimant's PIN (403)
    # -------------------------------------------------------------
    def test_13_another_shelter_cannot_retrieve_claimant_pin(self):
        don = self._create_sample_donation(REST_A_UID)
        # Shelter A claims
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Test"})
        pin_delivered = claim_res.json()["pickupPin"]

        # Shelter B tries to retrieve Shelter A's PIN
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_B_UID, "shel_b@test.com", "Brother David B"
        )
        snoop_res = client.get(f"/api/donations/{don['id']}/pin")
        self.assertEqual(snoop_res.status_code, 403)

        # Shelter A re-retrieves its own PIN successfully
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        legit_res = client.get(f"/api/donations/{don['id']}/pin")
        self.assertEqual(legit_res.status_code, 200)
        self.assertEqual(legit_res.json()["pickupPin"], pin_delivered)

    # -------------------------------------------------------------
    # 14. Wrong PIN is rejected (400)
    # -------------------------------------------------------------
    def test_14_wrong_pin_is_rejected(self):
        don = self._create_sample_donation(REST_A_UID)
        # Shelter claims
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claim"})

        # Restaurant verifies with wrong PIN
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )
        res = client.post(f"/api/donations/{don['id']}/verify-pickup", json={
            "verificationCode": "9999"  # Deliberately incorrect
        })
        self.assertEqual(res.status_code, 400)
        self.assertIn("Invalid pickup verification code", res.json()["detail"])

    # -------------------------------------------------------------
    # 15. Excessive incorrect PIN attempts are blocked (429)
    # -------------------------------------------------------------
    def test_15_excessive_incorrect_pin_attempts_blocked(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claim"})

        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )
        # Submit 5 incorrect PIN attempts (limit is 5)
        for _ in range(5):
            client.post(f"/api/donations/{don['id']}/verify-pickup", json={"verificationCode": "0000"})

        # 6th attempt should return 429 Too Many Requests
        lock_res = client.post(f"/api/donations/{don['id']}/verify-pickup", json={"verificationCode": "0000"})
        self.assertEqual(lock_res.status_code, 429)
        self.assertIn("Maximum verification attempts exceeded", lock_res.json()["detail"])

    # -------------------------------------------------------------
    # 16. Original restaurant can verify the correct PIN
    # -------------------------------------------------------------
    def test_16_original_restaurant_can_verify_correct_pin(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claim"})
        correct_pin = claim_res.json()["pickupPin"]

        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )
        verify_res = client.post(f"/api/donations/{don['id']}/verify-pickup", json={
            "verificationCode": correct_pin
        })
        self.assertEqual(verify_res.status_code, 200)
        self.assertEqual(verify_res.json()["status"], "picked_up")

    # -------------------------------------------------------------
    # 17. Successful verification changes status to picked_up
    # -------------------------------------------------------------
    def test_17_successful_verification_changes_status_to_picked_up(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claim"})
        correct_pin = claim_res.json()["pickupPin"]

        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )
        res = client.post(f"/api/donations/{don['id']}/verify-pickup", json={
            "verificationCode": correct_pin
        })
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "picked_up")
        self.assertIsNotNone(res.json().get("completedAt"))

    # -------------------------------------------------------------
    # 18. PIN cannot be reused (subsequent verification fails)
    # -------------------------------------------------------------
    def test_18_pin_cannot_be_reused(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claim"})
        correct_pin = claim_res.json()["pickupPin"]

        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )
        # First verification succeeds
        v1 = client.post(f"/api/donations/{don['id']}/verify-pickup", json={"verificationCode": correct_pin})
        self.assertEqual(v1.status_code, 200)

        # Second verification with same PIN must fail (409 Conflict)
        v2 = client.post(f"/api/donations/{don['id']}/verify-pickup", json={"verificationCode": correct_pin})
        self.assertEqual(v2.status_code, 409)

    # -------------------------------------------------------------
    # 19. Shelter can release its own claim
    # -------------------------------------------------------------
    def test_19_shelter_can_release_own_claim(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claim"})

        # Shelter releases claim
        rel_res = client.post(f"/api/donations/{don['id']}/cancel", json={
            "reason": "Vehicle breakdown on highway"
        })
        self.assertEqual(rel_res.status_code, 200)
        self.assertEqual(rel_res.json()["status"], "available")
        self.assertIsNone(rel_res.json().get("claimedBy"))

    # -------------------------------------------------------------
    # 20. Released donation becomes available only if not expired
    # -------------------------------------------------------------
    def test_20_released_donation_becomes_available_only_if_not_expired(self):
        don = self._create_sample_donation(REST_A_UID, hours_to_expiry=1)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claim"})

        # Simulate expiration during claim
        past_iso = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat().replace("+00:00", "Z")
        if self.has_db:
            self.db["donations"].update_one({"id": don["id"]}, {"$set": {"expiresAt": past_iso}})
        else:
            from app.routes.donations import _FALLBACK_DONATIONS
            for d in _FALLBACK_DONATIONS:
                if d["id"] == don["id"]:
                    d["expiresAt"] = past_iso

        rel_res = client.post(f"/api/donations/{don['id']}/cancel", json={
            "reason": "Releasing expired claim"
        })
        self.assertEqual(rel_res.status_code, 200)
        self.assertEqual(rel_res.json()["status"], "expired")

    # -------------------------------------------------------------
    # 21. Completed donation cannot be cancelled (400)
    # -------------------------------------------------------------
    def test_21_completed_donation_cannot_be_cancelled(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claim"})
        correct_pin = claim_res.json()["pickupPin"]

        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )
        client.post(f"/api/donations/{don['id']}/verify-pickup", json={"verificationCode": correct_pin})

        # Restaurant attempts to cancel completed donation
        cancel_res = client.post(f"/api/donations/{don['id']}/cancel", json={
            "reason": "Attempting to cancel already completed pickup"
        })
        self.assertEqual(cancel_res.status_code, 400)
        self.assertIn("Completed donations cannot be cancelled", cancel_res.json()["detail"])

    # -------------------------------------------------------------
    # 22. Nearby search returns only eligible donations
    # -------------------------------------------------------------
    def test_22_nearby_search_returns_only_eligible_donations(self):
        # Create an available donation in Lower Parel [72.8295, 18.9986]
        don_avail = self._create_sample_donation(REST_A_UID, hours_to_expiry=10)

        # Create another donation and claim it (so it is not available)
        don_claimed = self._create_sample_donation(REST_A_UID, hours_to_expiry=10)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        client.post(f"/api/donations/{don_claimed['id']}/claim", json={"pickupNotes": "Claimed"})

        # Query nearby within 5 km of Lower Parel
        app.dependency_overrides.clear()
        res = client.get("/api/donations/nearby?latitude=18.9986&longitude=72.8295&radius_km=5")
        self.assertEqual(res.status_code, 200)
        items = res.json()
        ids = [item["id"] for item in items]

        # The available donation should be present
        self.assertIn(don_avail["id"], ids)
        # The claimed donation MUST NOT be present in available nearby search
        self.assertNotIn(don_claimed["id"], ids)

    # -------------------------------------------------------------
    # 23. PIN encryption and decryption via AES-256-GCM
    # -------------------------------------------------------------
    def test_23_pin_encryption_decryption_aes_gcm(self):
        sample_pin = "8523"
        did = "DON-2026-TESTAES"
        sid = SHEL_A_UID

        nonce_hex, ciphertext_hex = encrypt_pin_gcm(sample_pin, did, sid)
        self.assertEqual(len(bytes.fromhex(nonce_hex)), 12)  # 12-byte nonce
        self.assertTrue(len(ciphertext_hex) > 0)

        # Decrypts cleanly with correct context
        recovered = decrypt_pin_gcm(nonce_hex, ciphertext_hex, did, sid)
        self.assertEqual(recovered, sample_pin)

    # -------------------------------------------------------------
    # 24. Tampered ciphertext or nonce fails authenticated decryption
    # -------------------------------------------------------------
    def test_24_tampered_ciphertext_or_nonce_fails_decryption(self):
        sample_pin = "1234"
        did = "DON-2026-TAMPER"
        sid = SHEL_A_UID

        nonce_hex, ciphertext_hex = encrypt_pin_gcm(sample_pin, did, sid)

        # 1. Tamper with ciphertext by flipping last byte
        ct_bytes = bytearray(bytes.fromhex(ciphertext_hex))
        ct_bytes[-1] ^= 0x01
        tampered_ct = ct_bytes.hex()
        with self.assertRaises(InvalidTag):
            decrypt_pin_gcm(nonce_hex, tampered_ct, did, sid)

        # 2. Tamper with nonce by flipping first byte
        nonce_bytes = bytearray(bytes.fromhex(nonce_hex))
        nonce_bytes[0] ^= 0x01
        tampered_nonce = nonce_bytes.hex()
        with self.assertRaises(InvalidTag):
            decrypt_pin_gcm(tampered_nonce, ciphertext_hex, did, sid)

        # 3. Tamper with AAD (different shelter or donation ID)
        with self.assertRaises(InvalidTag):
            decrypt_pin_gcm(nonce_hex, ciphertext_hex, "DON-2026-OTHER", sid)
        with self.assertRaises(InvalidTag):
            decrypt_pin_gcm(nonce_hex, ciphertext_hex, did, "attacker-shelter-id")

    # -------------------------------------------------------------
    # 25. Incorrect encryption key cannot decrypt the PIN
    # -------------------------------------------------------------
    def test_25_incorrect_encryption_key_fails_decryption(self):
        sample_pin = "9988"
        did = "DON-2026-KEYTEST"
        sid = SHEL_A_UID

        nonce_hex, ciphertext_hex = encrypt_pin_gcm(sample_pin, did, sid)

        # Simulate attacker with an arbitrary 32-byte AES-GCM key
        attacker_key = secrets.token_bytes(32)
        attacker_gcm = AESGCM(attacker_key)
        aad = f"{did}:{sid}".encode("utf-8")

        with self.assertRaises(InvalidTag):
            attacker_gcm.decrypt(bytes.fromhex(nonce_hex), bytes.fromhex(ciphertext_hex), aad)

    # -------------------------------------------------------------
    # 26. Database records contain no plaintext PIN
    # -------------------------------------------------------------
    def test_26_database_contains_no_plaintext_pin(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claiming"})
        self.assertEqual(claim_res.status_code, 200)
        plaintext_pin = claim_res.json()["pickupPin"]

        # Directly query the raw database document from MongoDB
        raw_doc = None
        if self.has_db:
            raw_doc = self.db["donations"].find_one({"id": don["id"]})
        else:
            from app.routes.donations import _FALLBACK_DONATIONS
            for d in _FALLBACK_DONATIONS:
                if d["id"] == don["id"]:
                    raw_doc = d
                    break

        self.assertIsNotNone(raw_doc)

        # Verify plaintext PIN does NOT appear in any key or value string of the document
        doc_str = str(raw_doc)
        self.assertNotIn(f"'{plaintext_pin}'", doc_str)
        self.assertNotIn(f'"{plaintext_pin}"', doc_str)
        self.assertNotIn("pickupPin", raw_doc)

        # Verify secure cryptographic fields ARE present
        self.assertIn("pinHmac", raw_doc)
        self.assertIn("pinSalt", raw_doc)
        self.assertIn("pinNonce", raw_doc)
        self.assertIn("pinCiphertext", raw_doc)

    # -------------------------------------------------------------
    # 27. Offline PIN dictionary attack fails without server HMAC key
    # -------------------------------------------------------------
    def test_27_offline_pin_dictionary_attack_fails_without_hmac_key(self):
        don = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{don['id']}/claim", json={"pickupNotes": "Claiming"})
        self.assertEqual(claim_res.status_code, 200)

        # Fetch the database record (what a database attacker would possess)
        raw_doc = None
        if self.has_db:
            raw_doc = self.db["donations"].find_one({"id": don["id"]})
        else:
            from app.routes.donations import _FALLBACK_DONATIONS
            for d in _FALLBACK_DONATIONS:
                if d["id"] == don["id"]:
                    raw_doc = d
                    break

        db_hmac = raw_doc["pinHmac"]
        db_salt = raw_doc["pinSalt"]

        # An attacker attempts an offline brute-force across all 10,000 combinations
        # using ordinary SHA-256 or an arbitrary HMAC key
        found_match = False
        attacker_guess_key = b"attacker_guessing_secret_0123456"
        for candidate in range(10000):
            cand_pin = f"{candidate:04d}"
            # Attempt 1: Ordinary salted SHA-256
            salted = f"{db_salt}:{cand_pin}".encode("utf-8")
            if hashlib.sha256(salted).hexdigest() == db_hmac:
                found_match = True
                break
            # Attempt 2: Attacker HMAC with wrong key
            cand_hmac = hmac.new(attacker_guess_key, salted, hashlib.sha256).hexdigest()
            if cand_hmac == db_hmac:
                found_match = True
                break

        # Zero matches out of 10,000! Database information alone cannot be offline brute-forced
        self.assertFalse(found_match, "Attacker succeeded in offline brute force without server key!")

    # -------------------------------------------------------------
    # 28. Missing or invalid cryptographic env vars fail safely
    # -------------------------------------------------------------
    def test_28_missing_or_invalid_crypto_env_vars_fail_safely(self):
        # 1. Missing environment variable
        orig_enc = os.environ.get("PIN_ENCRYPTION_KEY")
        orig_hmac = os.environ.get("PIN_HMAC_KEY")

        try:
            os.environ.pop("PIN_ENCRYPTION_KEY", None)
            with self.assertRaises(RuntimeError) as ctx:
                get_encryption_key()
            self.assertIn("missing or empty", str(ctx.exception))

            # 2. Key with invalid length (e.g. 10 bytes instead of 32)
            os.environ["PIN_ENCRYPTION_KEY"] = "short_key"
            with self.assertRaises(RuntimeError) as ctx:
                get_encryption_key()
            self.assertIn("invalid", str(ctx.exception).lower())

            # 3. Key reuse (HMAC key identical to Encryption key)
            test_key = secrets.token_hex(32)
            os.environ["PIN_ENCRYPTION_KEY"] = test_key
            os.environ["PIN_HMAC_KEY"] = test_key
            with self.assertRaises(RuntimeError) as ctx:
                get_hmac_key()
            self.assertIn("must not be identical", str(ctx.exception))

        finally:
            if orig_enc:
                os.environ["PIN_ENCRYPTION_KEY"] = orig_enc
            if orig_hmac:
                os.environ["PIN_HMAC_KEY"] = orig_hmac

    # -------------------------------------------------------------
    # 29. Concurrent failed attempts cannot bypass the 5-attempt limit
    # -------------------------------------------------------------
    def test_29_concurrent_failed_attempts_cannot_bypass_lockout(self):
        don = self._create_sample_donation(REST_A_UID)
        donation_id = don["id"]

        # Shelter claims donation
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{donation_id}/claim", json={"pickupNotes": "Claim"})
        self.assertEqual(claim_res.status_code, 200)

        # 10 concurrent verification requests with incorrect PINs
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )

        def send_wrong_pin():
            thread_client = TestClient(app)
            return thread_client.post(
                f"/api/donations/{donation_id}/verify-pickup",
                json={"verificationCode": "0000"}  # Incorrect PIN
            )

        with ThreadPoolExecutor(max_workers=10) as executor:
            futures = [executor.submit(send_wrong_pin) for _ in range(10)]
            responses = [f.result() for f in futures]

        status_codes = [r.status_code for r in responses]

        # Verify that both 400 (rejected attempts) and 429 (locked) were returned
        self.assertIn(400, status_codes)
        self.assertIn(429, status_codes)

        # In MongoDB, verify pinFailedAttempts was capped at 5 and never exceeded
        if self.has_db:
            raw = self.db["donations"].find_one({"id": donation_id})
            self.assertEqual(raw["pinFailedAttempts"], 5)

    # -------------------------------------------------------------
    # 30. Stale cancellation does not overwrite concurrent status change (409)
    # -------------------------------------------------------------
    def test_30_stale_cancellation_does_not_overwrite_status_change(self):
        """
        If a donation is claimed or modified after the initial read,
        a stale cancellation attempt must fail with HTTP 409 Conflict
        and not overwrite the newer state.
        """
        don = self._create_sample_donation(REST_A_UID)
        donation_id = don["id"]

        # Restaurant A attempts to cancel, but concurrently right after find_one read,
        # Shelter A claims the donation in MongoDB
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )

        orig_find_one = Collection.find_one

        def race_claim_after_read(self_coll, filter_query, *args, **kwargs):
            doc = orig_find_one(self_coll, filter_query, *args, **kwargs)
            if self_coll.name == "donations" and isinstance(filter_query, dict) and filter_query.get("id") == donation_id:
                # Concurrent update in MongoDB right after initial read
                self_coll.update_one(
                    {"id": donation_id},
                    {"$set": {
                        "status": "claimed",
                        "claimSessionId": "cs-race-123",
                        "claimedBy": {"shelterId": SHEL_A_UID, "shelterName": "Anandam Shelter A"}
                    }}
                )
            return doc

        with patch.object(Collection, "find_one", side_effect=race_claim_after_read, autospec=True):
            res = client.post(f"/api/donations/{donation_id}/cancel", json={
                "reason": "Stale cancellation attempt"
            })
            self.assertEqual(res.status_code, 409)
            self.assertIn("Donation state changed", res.json()["detail"])

        # Verify in DB that status remains 'claimed' and was not overwritten
        if self.has_db:
            db_doc = self.db["donations"].find_one({"id": donation_id})
            self.assertEqual(db_doc["status"], "claimed")
            self.assertEqual(db_doc["claimedBy"]["shelterId"], SHEL_A_UID)

    # -------------------------------------------------------------
    # 31. Stale claim release does not overwrite newer claim session (409)
    # -------------------------------------------------------------
    def test_31_stale_claim_release_does_not_overwrite_newer_claim_session(self):
        """
        A stale claim-release request with an outdated claimSessionId or shelter
        must fail with HTTP 409 Conflict and not release a newer active reservation.
        """
        don = self._create_sample_donation(REST_A_UID)
        donation_id = don["id"]

        # Shelter A claims donation
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        claim_res = client.post(f"/api/donations/{donation_id}/claim", json={"pickupNotes": "Claim 1"})
        self.assertEqual(claim_res.status_code, 200)

        newer_session_id = f"cs-newer-{secrets.token_hex(4)}"
        orig_find_one = Collection.find_one

        def race_claim_change(self_coll, filter_query, *args, **kwargs):
            doc = orig_find_one(self_coll, filter_query, *args, **kwargs)
            if self_coll.name == "donations" and isinstance(filter_query, dict) and filter_query.get("id") == donation_id:
                # Concurrent claim takeover right after initial read
                self_coll.update_one(
                    {"id": donation_id},
                    {"$set": {
                        "claimSessionId": newer_session_id,
                        "claimedBy": {
                            "shelterId": SHEL_B_UID,
                            "shelterName": "Seva Food Bank B",
                            "contactPhone": "+91 9930044444"
                        }
                    }}
                )
            return doc

        with patch.object(Collection, "find_one", side_effect=race_claim_change, autospec=True):
            res = client.post(f"/api/donations/{donation_id}/cancel", json={
                "reason": "Late release request"
            })
            self.assertEqual(res.status_code, 409)
            self.assertIn("Donation state changed", res.json()["detail"])

        # Verify in DB that Shelter B's claim is intact
        if self.has_db:
            current_doc = self.db["donations"].find_one({"id": donation_id})
            self.assertEqual(current_doc["status"], "claimed")
            self.assertEqual(current_doc["claimSessionId"], newer_session_id)
            self.assertEqual(current_doc["claimedBy"]["shelterId"], SHEL_B_UID)

    # -------------------------------------------------------------
    # 32. Donor restaurant can cancel available and claimed donations
    # -------------------------------------------------------------
    def test_32_donor_restaurant_can_cancel_available_and_claimed(self):
        """
        Donor restaurant can cancel an available donation or a claimed donation
        when there is no concurrent conflict (status becomes 'cancelled').
        """
        # Case A: Cancel available donation
        don_avail = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )
        res_a = client.post(f"/api/donations/{don_avail['id']}/cancel", json={
            "reason": "Kitchen closed early"
        })
        self.assertEqual(res_a.status_code, 200)
        self.assertEqual(res_a.json()["status"], "cancelled")

        # Case B: Cancel claimed donation
        don_claimed = self._create_sample_donation(REST_A_UID)
        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            SHEL_A_UID, "shel_a@test.com", "Sister Anita A"
        )
        c_res = client.post(f"/api/donations/{don_claimed['id']}/claim", json={"pickupNotes": "Claiming"})
        self.assertEqual(c_res.status_code, 200)

        app.dependency_overrides[get_current_firebase_user] = lambda: _make_mock_user(
            REST_A_UID, "rest_a@test.com", "Chef Vikram A"
        )
        res_b = client.post(f"/api/donations/{don_claimed['id']}/cancel", json={
            "reason": "Unavoidable emergency cancellation"
        })
        self.assertEqual(res_b.status_code, 200)
        self.assertEqual(res_b.json()["status"], "cancelled")


if __name__ == "__main__":
    unittest.main()
