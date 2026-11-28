import os
import sys
import unittest
from datetime import datetime, timezone, timedelta
from unittest.mock import patch

# Ensure backend root is on sys.path
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from fastapi.testclient import TestClient
from app.main import app
from app.database.connection import get_db, check_database_connection
from app.utils.firebase_auth import get_current_firebase_user
from app.routes.notifications import _FALLBACK_NOTIFICATIONS
from app.routes.donations import _FALLBACK_DONATIONS
from app.utils.notifications import resolve_firebase_uid, create_lifecycle_notification

client = TestClient(app)

REST_A_UID = "test-firebase-rest-notif-aaa"
REST_B_UID = "test-firebase-rest-notif-bbb"
SHEL_A_UID = "test-firebase-shel-notif-xxx"
SHEL_B_UID = "test-firebase-shel-notif-yyy"

CUSTOM_PROF_ID = "custom-rest-prof-999"
CUSTOM_FIREBASE_UID = "firebase-custom-uid-888"

MOCK_REST_A = {"uid": REST_A_UID, "email": "rest_a@test.com", "name": "Chef Vikram A"}
MOCK_REST_B = {"uid": REST_B_UID, "email": "rest_b@test.com", "name": "Chef Sunil B"}
MOCK_SHEL_A = {"uid": SHEL_A_UID, "email": "shel_a@test.com", "name": "Shelter Officer A"}
MOCK_SHEL_B = {"uid": SHEL_B_UID, "email": "shel_b@test.com", "name": "Shelter Officer B"}


class TestDonationLifecycleNotificationSuite(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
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
            },
            # Custom mapping test user: id != uid
            {
                "id": CUSTOM_PROF_ID,
                "uid": CUSTOM_FIREBASE_UID,
                "email": "custom_rest@test.com",
                "role": "restaurant",
                "name": "Custom Profile Chef",
                "organizationName": "Custom Profile Eatery",
                "phone": "+91 9820099999",
                "address": "Colaba, Mumbai",
                "createdAt": now_iso
            }
        ]

        if cls.has_db:
            for u in cls.test_users:
                cls.db["users"].update_one({"id": u["id"]}, {"$set": u}, upsert=True)
                if u["role"] == "restaurant":
                    cls.db["restaurants"].update_one({"id": u["id"]}, {"$set": u}, upsert=True)
                else:
                    cls.db["shelters"].update_one({"id": u["id"]}, {"$set": u}, upsert=True)
        else:
            from app.routes.auth import _FALLBACK_USERS
            for u in cls.test_users:
                _FALLBACK_USERS[u["id"]] = u

    @classmethod
    def tearDownClass(cls):
        if cls.has_db:
            test_ids = [REST_A_UID, REST_B_UID, SHEL_A_UID, SHEL_B_UID, CUSTOM_PROF_ID, CUSTOM_FIREBASE_UID]
            cls.db["users"].delete_many({"id": {"$in": test_ids}})
            cls.db["restaurants"].delete_many({"id": {"$in": test_ids}})
            cls.db["shelters"].delete_many({"id": {"$in": test_ids}})
            if cls.created_donation_ids:
                cls.db["donations"].delete_many({"id": {"$in": list(cls.created_donation_ids)}})
            cls.db["notifications"].delete_many({"recipientId": {"$in": test_ids}})

    def setUp(self):
        app.dependency_overrides = {}
        self._clear_test_notifications()

    def tearDown(self):
        app.dependency_overrides = {}
        self._clear_test_notifications()

    def _clear_test_notifications(self):
        test_ids = [REST_A_UID, REST_B_UID, SHEL_A_UID, SHEL_B_UID, CUSTOM_PROF_ID, CUSTOM_FIREBASE_UID]
        if self.has_db:
            self.db["notifications"].delete_many({"recipientId": {"$in": test_ids}})
        _FALLBACK_NOTIFICATIONS.clear()

    def _get_notifications_for(self, recipient_uid: str):
        if self.has_db:
            cursor = self.db["notifications"].find({"recipientId": recipient_uid}).sort("createdAt", -1)
            return list(cursor)
        return [n for n in _FALLBACK_NOTIFICATIONS if n.get("recipientId") == recipient_uid]

    def _create_test_donation(self, restaurant_user=MOCK_REST_A, hours_valid=4):
        app.dependency_overrides[get_current_firebase_user] = lambda: restaurant_user
        now = datetime.now(timezone.utc)
        payload = {
            "foodName": "Fresh Dal Makhani & Jeera Rice",
            "category": "Cooked Meals",
            "dietary": "Vegetarian",
            "quantity": 25.0,
            "unit": "meals",
            "description": "High quality freshly prepared meals in insulated containers.",
            "preparedAt": now.isoformat(),
            "expiresAt": (now + timedelta(hours=hours_valid)).isoformat(),
            "pickupAddress": "42 Senapati Bapat Marg, Lower Parel, Mumbai",
            "pickupLocation": {"type": "Point", "coordinates": [72.8295, 18.9986]},
            "freshnessDeclaration": True
        }
        res = client.post("/api/donations", json=payload)
        self.assertEqual(res.status_code, 201, f"Donation creation failed: {res.text}")
        donation_id = res.json()["id"]
        self.created_donation_ids.add(donation_id)
        return res.json()

    # ----------------------------------------------------------------------
    # 1. Successful Claim Creates Notification for Restaurant Owner
    # ----------------------------------------------------------------------
    def test_01_successful_claim_creates_notification_for_restaurant_owner(self):
        """Claiming a donation must dispatch a 'claim' notification to the donor restaurant."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]

        # Shelter A claims the donation
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        claim_payload = {
            "pickupEta": (datetime.now(timezone.utc) + timedelta(minutes=45)).isoformat(),
            "notes": "Arriving with insulated vehicle"
        }
        res = client.post(f"/api/donations/{d_id}/claim", json=claim_payload)
        self.assertEqual(res.status_code, 200)
        self.assertIn("pickupPin", res.json())

        # Verify Restaurant Owner received notification
        notifs_rest = self._get_notifications_for(REST_A_UID)
        self.assertEqual(len(notifs_rest), 1)
        notif = notifs_rest[0]
        self.assertEqual(notif["type"], "claim")
        self.assertEqual(notif["title"], "Donation Reserved")
        self.assertEqual(notif["recipientId"], REST_A_UID)
        self.assertEqual(notif["link"], "/restaurant/donations")
        self.assertFalse(notif["read"])
        self.assertIn("Fresh Dal Makhani", notif["message"])

        # Claiming shelter must NOT receive a claim notification (no self-notification)
        notifs_shel = self._get_notifications_for(SHEL_A_UID)
        self.assertEqual(len(notifs_shel), 0)

    # ----------------------------------------------------------------------
    # 2. Successful Release Creates Notification for Restaurant Owner
    # ----------------------------------------------------------------------
    def test_02_successful_release_creates_notification_for_restaurant_owner(self):
        """Shelter releasing an unexpired claim notifies restaurant with 'claim_released'."""
        donation = self._create_test_donation(MOCK_REST_A, hours_valid=6)
        d_id = donation["id"]

        # Shelter claims
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        client.post(f"/api/donations/{d_id}/claim", json={"notes": "Holding temporarily"})
        self._clear_test_notifications()

        # Shelter releases claim
        res = client.post(f"/api/donations/{d_id}/cancel", json={"reason": "Vehicle breakdown"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "available")

        # Restaurant must receive 'claim_released' notification
        notifs = self._get_notifications_for(REST_A_UID)
        self.assertEqual(len(notifs), 1)
        self.assertEqual(notifs[0]["type"], "claim_released")
        self.assertEqual(notifs[0]["title"], "Donation Claim Released")
        self.assertEqual(notifs[0]["link"], "/restaurant/donations")

    def test_02b_expired_release_creates_donation_expired_notification(self):
        """Shelter releasing an expired claim notifies restaurant with 'donation_expired'."""
        donation = self._create_test_donation(MOCK_REST_A, hours_valid=1)
        d_id = donation["id"]

        # Shelter claims
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        client.post(f"/api/donations/{d_id}/claim", json={"notes": "Claiming"})
        self._clear_test_notifications()

        # Mark donation as expired in database
        past_iso = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        if self.has_db:
            self.db["donations"].update_one({"id": d_id}, {"$set": {"expiresAt": past_iso}})
        else:
            for item in _FALLBACK_DONATIONS:
                if item.get("id") == d_id:
                    item["expiresAt"] = past_iso

        # Shelter releases claim
        res = client.post(f"/api/donations/{d_id}/cancel", json={"reason": "Cannot collect in time"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "expired")

        # Restaurant must receive 'donation_expired' notification
        notifs = self._get_notifications_for(REST_A_UID)
        self.assertEqual(len(notifs), 1)
        self.assertEqual(notifs[0]["type"], "donation_expired")
        self.assertEqual(notifs[0]["title"], "Donation Expired")

    # ----------------------------------------------------------------------
    # 3. Successful Cancellation of Claimed Donation Notifies Shelter
    # ----------------------------------------------------------------------
    def test_03_restaurant_cancelling_claimed_donation_notifies_shelter(self):
        """Donor cancelling a claimed donation must dispatch 'donation_cancelled' to shelter."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]

        # Shelter claims
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        client.post(f"/api/donations/{d_id}/claim", json={"notes": "Reserved"})
        self._clear_test_notifications()

        # Restaurant cancels
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_REST_A
        res = client.post(f"/api/donations/{d_id}/cancel", json={"reason": "Kitchen equipment malfunction"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "cancelled")

        # Shelter must receive 'donation_cancelled' notification
        shel_notifs = self._get_notifications_for(SHEL_A_UID)
        self.assertEqual(len(shel_notifs), 1)
        self.assertEqual(shel_notifs[0]["type"], "donation_cancelled")
        self.assertEqual(shel_notifs[0]["title"], "Donation Cancelled")
        self.assertEqual(shel_notifs[0]["link"], "/shelter/requests")
        self.assertIn("malfunction", shel_notifs[0]["message"])

        # Restaurant must NOT receive self-notification
        rest_notifs = self._get_notifications_for(REST_A_UID)
        self.assertEqual(len(rest_notifs), 0)

    def test_03b_restaurant_cancelling_unclaimed_donation_creates_zero_notifications(self):
        """Cancelling an unclaimed donation involves no shelter and sends 0 notifications."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]
        self._clear_test_notifications()

        # Restaurant cancels available donation
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_REST_A
        res = client.post(f"/api/donations/{d_id}/cancel", json={"reason": "Excess inventory consumed"})
        self.assertEqual(res.status_code, 200)

        # Neither restaurant nor shelter should have notifications
        self.assertEqual(len(self._get_notifications_for(REST_A_UID)), 0)
        self.assertEqual(len(self._get_notifications_for(SHEL_A_UID)), 0)

    # ----------------------------------------------------------------------
    # 4. Successful Pickup Verification Notifies Shelter
    # ----------------------------------------------------------------------
    def test_04_successful_pickup_verification_notifies_claiming_shelter(self):
        """Restaurant verifying pickup PIN must dispatch 'pickup_verified' to claiming shelter."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]

        # Shelter claims and obtains PIN
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        claim_res = client.post(f"/api/donations/{d_id}/claim", json={"notes": "On the way"})
        pin = claim_res.json()["pickupPin"]
        self._clear_test_notifications()

        # Restaurant verifies PIN
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_REST_A
        verify_res = client.post(f"/api/donations/{d_id}/verify-pickup", json={"verificationCode": pin})
        self.assertEqual(verify_res.status_code, 200)
        self.assertEqual(verify_res.json()["status"], "picked_up")

        # Shelter must receive 'pickup_verified' notification
        shel_notifs = self._get_notifications_for(SHEL_A_UID)
        self.assertEqual(len(shel_notifs), 1)
        self.assertEqual(shel_notifs[0]["type"], "pickup_verified")
        self.assertEqual(shel_notifs[0]["title"], "Pickup Verified & Complete")
        self.assertEqual(shel_notifs[0]["link"], "/shelter/requests")

        # Restaurant must NOT receive self-notification
        self.assertEqual(len(self._get_notifications_for(REST_A_UID)), 0)

    # ----------------------------------------------------------------------
    # 5. Failed Claim Creates 0 Notifications
    # ----------------------------------------------------------------------
    def test_05_failed_claim_creates_zero_notifications(self):
        """Failed claim operations (conflict, 404, expired) must never produce notifications."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]

        # Shelter A claims first (succeeds)
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        client.post(f"/api/donations/{d_id}/claim", json={"notes": "Claimed first"})
        self._clear_test_notifications()

        # Shelter B tries to claim already claimed donation (409 Conflict)
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_B
        conflict_res = client.post(f"/api/donations/{d_id}/claim", json={"notes": "Claimed second"})
        self.assertEqual(conflict_res.status_code, 409)

        # Shelter B tries to claim non-existent donation (404 Not Found)
        not_found_res = client.post("/api/donations/NON-EXISTENT-ID/claim", json={"notes": "Fake"})
        self.assertEqual(not_found_res.status_code, 404)

        # 0 new notifications for anyone
        self.assertEqual(len(self._get_notifications_for(REST_A_UID)), 0)
        self.assertEqual(len(self._get_notifications_for(SHEL_A_UID)), 0)
        self.assertEqual(len(self._get_notifications_for(SHEL_B_UID)), 0)

    # ----------------------------------------------------------------------
    # 6. Failed Cancellation Creates 0 Notifications
    # ----------------------------------------------------------------------
    def test_06_failed_cancellation_creates_zero_notifications(self):
        """Unauthorized or invalid cancellations must produce 0 notifications."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]
        self._clear_test_notifications()

        # Unauthorized shelter tries to cancel restaurant's donation (403 Forbidden)
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_B
        res_403 = client.post(f"/api/donations/{d_id}/cancel", json={"reason": "Malicious attempt"})
        self.assertEqual(res_403.status_code, 403)

        self.assertEqual(len(self._get_notifications_for(REST_A_UID)), 0)
        self.assertEqual(len(self._get_notifications_for(SHEL_B_UID)), 0)

    # ----------------------------------------------------------------------
    # 7. Failed Pickup Verification Creates 0 Notifications
    # ----------------------------------------------------------------------
    def test_07_failed_pickup_verification_creates_zero_notifications(self):
        """Invalid PIN attempts must not create pickup verification notifications."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]

        # Shelter claims
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        client.post(f"/api/donations/{d_id}/claim", json={"notes": "Waiting"})
        self._clear_test_notifications()

        # Restaurant provides wrong PIN (400 Bad Request)
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_REST_A
        res_bad_pin = client.post(f"/api/donations/{d_id}/verify-pickup", json={"verificationCode": "0000"})
        self.assertEqual(res_bad_pin.status_code, 400)

        # 0 notifications sent to shelter
        self.assertEqual(len(self._get_notifications_for(SHEL_A_UID)), 0)

    # ----------------------------------------------------------------------
    # 8. Recipient UID Resolved From DB (Not Client-Supplied Identity)
    # ----------------------------------------------------------------------
    def test_08_recipient_uid_resolved_from_database_relationships(self):
        """
        When donation has restaurantId as custom profile ID, recipientId
        on notification resolves to the authentic Firebase UID from database.
        """
        custom_rest = {"uid": CUSTOM_FIREBASE_UID, "email": "custom_rest@test.com", "name": "Custom Chef"}
        donation = self._create_test_donation(custom_rest)
        d_id = donation["id"]

        # Ensure restaurantId in donation document matches custom profile ID
        if self.has_db:
            self.db["donations"].update_one({"id": d_id}, {"$set": {"restaurantId": CUSTOM_PROF_ID}})
        self._clear_test_notifications()

        # Shelter A claims donation
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        res = client.post(f"/api/donations/{d_id}/claim", json={"notes": "Testing UID resolution"})
        self.assertEqual(res.status_code, 200)

        # Verify notification was routed to the resolved Firebase UID (CUSTOM_FIREBASE_UID)
        notifs = self._get_notifications_for(CUSTOM_FIREBASE_UID)
        self.assertEqual(len(notifs), 1)
        self.assertEqual(notifs[0]["recipientId"], CUSTOM_FIREBASE_UID)
        self.assertEqual(notifs[0]["type"], "claim")

    # ----------------------------------------------------------------------
    # 9. No Notification Contains Pickup PINs or Crypto Fields
    # ----------------------------------------------------------------------
    def test_09_no_notification_contains_pickup_pins_or_crypto_fields(self):
        """Notifications must NEVER leak PINs, hashes, salts, nonces, or tokens."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]

        # Claim donation
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        claim_res = client.post(f"/api/donations/{d_id}/claim", json={"notes": "Check secrets"})
        pin = claim_res.json()["pickupPin"]

        # Verify pickup
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_REST_A
        client.post(f"/api/donations/{d_id}/verify-pickup", json={"verificationCode": pin})

        all_notifs = self._get_notifications_for(REST_A_UID) + self._get_notifications_for(SHEL_A_UID)
        self.assertTrue(len(all_notifs) >= 2)

        forbidden_keys = [
            "pin", "pinHmac", "pinSalt", "pinNonce", "pinCiphertext",
            "verificationCode", "pickupPin", "pinHash"
        ]

        for n in all_notifs:
            for k in forbidden_keys:
                self.assertNotIn(k, n, f"Forbidden key '{k}' found in notification record")
            # Ensure PIN text is not in title or message
            self.assertNotIn(pin, n.get("title", ""), "Pickup PIN leaked in notification title")
            self.assertNotIn(pin, n.get("message", ""), "Pickup PIN leaked in notification message")

    # ----------------------------------------------------------------------
    # 10. Repeated Lifecycle Requests Do Not Create Duplicate Notifications
    # ----------------------------------------------------------------------
    def test_10_repeated_lifecycle_requests_do_not_create_duplicate_notifications(self):
        """Idempotency check prevents duplicate notifications for repeated lifecycle triggers."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]

        test_key = f"{d_id}:claim:cs-unique-session-1"

        # Trigger claim notification twice with the same idempotency key
        notif1 = create_lifecycle_notification(
            recipient_uid=REST_A_UID,
            actor_uid=SHEL_A_UID,
            notif_type="claim",
            title="Donation Reserved",
            message="Shelter reserved food",
            link="/restaurant/donations",
            donation_id=d_id,
            idempotency_key=test_key,
            db=self.db
        )
        self.assertIsNotNone(notif1)

        notif2 = create_lifecycle_notification(
            recipient_uid=REST_A_UID,
            actor_uid=SHEL_A_UID,
            notif_type="claim",
            title="Donation Reserved",
            message="Shelter reserved food",
            link="/restaurant/donations",
            donation_id=d_id,
            idempotency_key=test_key,
            db=self.db
        )
        self.assertIsNotNone(notif2)

        # Must have exactly 1 notification in store
        notifs = self._get_notifications_for(REST_A_UID)
        self.assertEqual(len(notifs), 1)
        self.assertEqual(notifs[0]["idempotencyKey"], test_key)

    # ----------------------------------------------------------------------
    # 10B. Complete 4-Step Multi-Transition Cycle (Phase 7.4.3.1 Verification)
    # ----------------------------------------------------------------------
    def test_10b_multi_transition_cycle_creates_distinct_notifications(self):
        """
        Verify the complete lifecycle cycle:
        1. Shelter A claims donation.
        2. Shelter A releases it.
        3. Shelter B claims the same donation.
        4. Shelter B releases it.
        Expected: Exactly 4 distinct notifications for the restaurant owner.
        """
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]
        self._clear_test_notifications()

        # Step 1: Shelter A claims donation
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        claim_a_res = client.post(f"/api/donations/{d_id}/claim", json={"notes": "Shelter A claim"})
        self.assertEqual(claim_a_res.status_code, 200)

        # Check DB to get claimSessionId for Shelter A
        doc_after_a = self.db["donations"].find_one({"id": d_id}) if self.has_db else next(
            (d for d in _FALLBACK_DONATIONS if d.get("id") == d_id), None
        )
        session_a = doc_after_a.get("claimSessionId")
        self.assertIsNotNone(session_a, "claimSessionId must be persisted after claim")

        # Step 2: Shelter A releases donation
        release_a_res = client.post(f"/api/donations/{d_id}/cancel", json={"reason": "Shelter A schedule conflict"})
        self.assertEqual(release_a_res.status_code, 200)
        self.assertEqual(release_a_res.json()["status"], "available")

        # Step 3: Shelter B claims the same donation
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_B
        claim_b_res = client.post(f"/api/donations/{d_id}/claim", json={"notes": "Shelter B claim"})
        self.assertEqual(claim_b_res.status_code, 200)

        # Check DB to get claimSessionId for Shelter B
        doc_after_b = self.db["donations"].find_one({"id": d_id}) if self.has_db else next(
            (d for d in _FALLBACK_DONATIONS if d.get("id") == d_id), None
        )
        session_b = doc_after_b.get("claimSessionId")
        self.assertIsNotNone(session_b, "New claimSessionId must be persisted after second claim")
        self.assertNotEqual(session_a, session_b, "Shelter B claim must have a different claimSessionId")

        # Step 4: Shelter B releases donation
        release_b_res = client.post(f"/api/donations/{d_id}/cancel", json={"reason": "Shelter B vehicle issue"})
        self.assertEqual(release_b_res.status_code, 200)
        self.assertEqual(release_b_res.json()["status"], "available")

        # Restaurant owner MUST have received exactly 4 distinct notifications!
        notifs = self._get_notifications_for(REST_A_UID)
        self.assertEqual(len(notifs), 4, f"Expected 4 notifications for restaurant owner, got {len(notifs)}")

        # Verify the 4 notification types and messages (ordered newest first)
        types = [n["type"] for n in reversed(notifs)]  # chronological order: Step 1, 2, 3, 4
        self.assertEqual(types, ["claim", "claim_released", "claim", "claim_released"])

        # Verify transition keys are distinct and properly formatted
        keys = [n.get("idempotencyKey") for n in reversed(notifs)]
        self.assertEqual(keys[0], f"{d_id}:claim:{session_a}")
        self.assertEqual(keys[1], f"{d_id}:claim_released:{session_a}")
        self.assertEqual(keys[2], f"{d_id}:claim:{session_b}")
        self.assertEqual(keys[3], f"{d_id}:claim_released:{session_b}")

    # ----------------------------------------------------------------------
    # 10C. Concurrent Notification Creation Cannot Produce Duplicates
    # ----------------------------------------------------------------------
    def test_10c_concurrent_duplicate_key_handled_gracefully(self):
        """Simulate concurrent DuplicateKeyError and confirm graceful recovery without error."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]

        test_key = f"{d_id}:claim:concurrent-test-key"

        # First insert succeeds
        notif1 = create_lifecycle_notification(
            recipient_uid=REST_A_UID,
            actor_uid=SHEL_A_UID,
            notif_type="claim",
            title="Donation Reserved",
            message="Initial insert",
            link="/restaurant/donations",
            donation_id=d_id,
            idempotency_key=test_key,
            db=self.db
        )
        self.assertIsNotNone(notif1)

        # Second insert with same key (simulating concurrent race)
        notif2 = create_lifecycle_notification(
            recipient_uid=REST_A_UID,
            actor_uid=SHEL_A_UID,
            notif_type="claim",
            title="Donation Reserved",
            message="Concurrent second insert",
            link="/restaurant/donations",
            donation_id=d_id,
            idempotency_key=test_key,
            db=self.db
        )
        self.assertIsNotNone(notif2)
        self.assertEqual(notif1["id"], notif2["id"])

        notifs = self._get_notifications_for(REST_A_UID)
        self.assertEqual(len(notifs), 1)

    # ----------------------------------------------------------------------
    # 10D. Repeated Cancellation is Rejected
    # ----------------------------------------------------------------------
    def test_10d_repeated_cancellation_rejected(self):
        """Attempting to cancel an already cancelled donation must be rejected with HTTP 400."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]
        self._clear_test_notifications()

        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_REST_A

        # First cancellation succeeds
        res1 = client.post(f"/api/donations/{d_id}/cancel", json={"reason": "Kitchen issue"})
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res1.json()["status"], "cancelled")

        # Second cancellation must be rejected with HTTP 400
        res2 = client.post(f"/api/donations/{d_id}/cancel", json={"reason": "Repeat attempt"})
        self.assertEqual(res2.status_code, 400)
        self.assertIn("already been cancelled", res2.json()["detail"])

    # ----------------------------------------------------------------------
    # 11. Existing Donation Lifecycle Behavior Remains Unchanged
    # ----------------------------------------------------------------------
    def test_11_existing_donation_lifecycle_behavior_remains_unchanged(self):
        """Full lifecycle flow operates with exact backward compatibility."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]
        self.assertEqual(donation["status"], "available")

        # Claim
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A
        claim_res = client.post(f"/api/donations/{d_id}/claim", json={"notes": "Testing parity"})
        self.assertEqual(claim_res.status_code, 200)
        c_body = claim_res.json()
        self.assertEqual(c_body["status"], "claimed")
        self.assertEqual(c_body["claimedBy"]["shelterId"], SHEL_A_UID)
        pin = c_body["pickupPin"]
        self.assertEqual(len(pin), 4)

        # Verify Pickup
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_REST_A
        verify_res = client.post(f"/api/donations/{d_id}/verify-pickup", json={"verificationCode": pin})
        self.assertEqual(verify_res.status_code, 200)
        v_body = verify_res.json()
        self.assertEqual(v_body["status"], "picked_up")
        self.assertIn("completedAt", v_body)

    # ----------------------------------------------------------------------
    # 12. Notification Insertion Failure Does Not Break Donation Transition
    # ----------------------------------------------------------------------
    def test_12_notification_failure_does_not_corrupt_or_reverse_donation_transition(self):
        """If notification persistence fails, donation lifecycle transition must still succeed."""
        donation = self._create_test_donation(MOCK_REST_A)
        d_id = donation["id"]

        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_SHEL_A

        # Patch notification creation to simulate database/network failure
        with patch("app.routes.donations.create_lifecycle_notification", side_effect=Exception("DB Failure")):
            claim_res = client.post(f"/api/donations/{d_id}/claim", json={"notes": "Fault tolerance test"})
            # Donation claim MUST STILL succeed
            self.assertEqual(claim_res.status_code, 200)
            self.assertEqual(claim_res.json()["status"], "claimed")
            self.assertIn("pickupPin", claim_res.json())


if __name__ == "__main__":
    unittest.main()
