import os
import sys
import unittest
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient
from pymongo.errors import PyMongoError

sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from app.main import app
from app.utils.firebase_auth import get_current_firebase_user, get_optional_firebase_user
from app.routes.profile import _FALLBACK_PROFILES
from app.routes.auth import _FALLBACK_USERS
from app.routes.donations import _FALLBACK_DONATIONS
from app.routes.notifications import _FALLBACK_NOTIFICATIONS

client = TestClient(app)


class TestProductionSecuritySuite(unittest.TestCase):
    """
    Comprehensive security, reliability, and tenant isolation test suite verifying:
    1. Unauthenticated profile reads return 401; cross-user profile reads return 403.
    2. Donation listing authorization:
       - Anonymous with restaurant_id cannot query private statuses (401 on private status).
       - Shelter querying status_filter=all or claimed returns 403.
       - Restaurant can retrieve its own claimed/picked_up donations.
       - Restaurant cannot retrieve another restaurant's records (403).
    3. Individual donation retrieval:
       - Anonymous user cannot retrieve claimed donation (404).
       - Unrelated shelter cannot retrieve another shelter's claimed donation (404).
       - Owning restaurant can retrieve own claimed donation (200).
       - Claiming shelter can retrieve own claimed donation (200).
       - Available public donations remain accessible (200).
    4. Pickup security and lifecycle authorization:
       - Unrelated shelter cannot retrieve another shelter's PIN (403).
       - Claiming shelter can retrieve its PIN (200).
       - Another restaurant cannot verify pickup (403).
       - Unrelated user cannot cancel a donation (403).
    5. Missing profile updates return 404 without inventing data.
    6. Database operation failures return 503 without misleading 404, 409, 429, or fake success.
    7. Notifications cannot be read or mutated across users.
    8. Health endpoint reflects production database availability (503 on outage).
    """

    def tearDown(self):
        app.dependency_overrides.clear()
        _FALLBACK_PROFILES.clear()
        _FALLBACK_USERS.clear()
        _FALLBACK_DONATIONS.clear()
        _FALLBACK_NOTIFICATIONS.clear()

    # -------------------------------------------------------------
    # 1. Profile Authentication & Cross-User Isolation
    # -------------------------------------------------------------
    def test_01_profile_authentication_and_cross_user_isolation(self):
        """Unauthenticated profile read returns 401; cross-user read returns 403."""
        # Unauthenticated
        res_unauth = client.get("/api/profile/user-target-123")
        self.assertEqual(res_unauth.status_code, 401)
        self.assertIn("Authorization header missing", res_unauth.json().get("detail", ""))

        # Cross-user access
        app.dependency_overrides[get_current_firebase_user] = lambda: {
            "uid": "attacker-uid-007",
            "email": "attacker@evil.com"
        }
        res_cross = client.get("/api/profile/victim-uid-999")
        self.assertEqual(res_cross.status_code, 403)
        self.assertIn("Forbidden", res_cross.json().get("detail", ""))

    # -------------------------------------------------------------
    # 2. Donation Listing Authorization
    # -------------------------------------------------------------
    def test_02_listing_authorization_anonymous_and_shelter_and_restaurant(self):
        """
        Donation listing tenant isolation rules:
        - Anonymous request with private status returns 401.
        - Anonymous request with restaurant_id returns only available donations.
        - Shelter request with status_filter=all or status_filter=claimed returns 403.
        - Restaurant A cannot query Restaurant B's donations (403).
        - Restaurant A can query its own donations across all statuses.
        """
        # Case A: Anonymous request with private status returns 401
        res_anon_private = client.get("/api/donations?status_filter=claimed")
        self.assertEqual(res_anon_private.status_code, 401)
        self.assertIn("Authentication required", res_anon_private.json().get("detail", ""))

        res_anon_all = client.get("/api/donations?restaurant_id=rest-101&status_filter=all")
        self.assertEqual(res_anon_all.status_code, 401)

        # Case B: Shelter request with status_filter=all or claimed returns 403
        shelter_uid = "shelter-test-uid-101"
        app.dependency_overrides[get_optional_firebase_user] = lambda: {
            "uid": shelter_uid,
            "email": "shelter@relief.org"
        }
        with patch("app.routes.donations.get_db") as mock_get_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_users = MagicMock()
            mock_donations = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {"users": mock_users, "donations": mock_donations}.get(key, MagicMock())
            mock_get_db.return_value = mock_db

            mock_users.find_one.return_value = {
                "id": shelter_uid,
                "role": "shelter"
            }

            res_shelter_all = client.get("/api/donations?status_filter=all")
            self.assertEqual(res_shelter_all.status_code, 403)
            self.assertIn("Shelters can only browse available donations", res_shelter_all.json().get("detail", ""))

            res_shelter_claimed = client.get("/api/donations?status_filter=claimed")
            self.assertEqual(res_shelter_claimed.status_code, 403)

        # Case C: Restaurant A cannot query Restaurant B's records (403)
        rest_a_uid = "rest-a-uid-101"
        app.dependency_overrides[get_optional_firebase_user] = lambda: {
            "uid": rest_a_uid,
            "email": "resta@kitchen.com"
        }
        with patch("app.routes.donations.get_db") as mock_get_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_users = MagicMock()
            mock_donations = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {"users": mock_users, "donations": mock_donations}.get(key, MagicMock())
            mock_get_db.return_value = mock_db

            mock_users.find_one.return_value = {
                "id": rest_a_uid,
                "role": "restaurant"
            }

            res_cross_rest = client.get("/api/donations?restaurant_id=rest-b-uid-202")
            self.assertEqual(res_cross_rest.status_code, 403)
            self.assertIn("Forbidden", res_cross_rest.json().get("detail", ""))

            # Case D: Restaurant A can query its own records across all statuses
            mock_cursor = [
                {
                    "id": "DON-REST-A-1",
                    "foodName": "Fresh Meals",
                    "category": "Prepared Food",
                    "dietary": "Vegetarian",
                    "quantity": 10.0,
                    "unit": "meals",
                    "preparedAt": "2026-11-29T10:00:00Z",
                    "expiresAt": "2026-11-29T22:00:00Z",
                    "pickupAddress": "123 Rest Street, Mumbai",
                    "pickupLocation": {"type": "Point", "coordinates": [72.82, 18.94]},
                    "status": "claimed",
                    "restaurantId": rest_a_uid,
                    "claimedBy": {
                        "shelterId": "shelter-x",
                        "shelterName": "Care Home",
                        "contactPhone": "+91 9988776655"
                    },
                    "createdAt": "2026-11-29T10:00:00Z"
                }
            ]
            mock_donations.find.return_value.sort.return_value.limit.return_value = mock_cursor

            res_own_rest = client.get(f"/api/donations?restaurant_id={rest_a_uid}&status_filter=all")
            self.assertEqual(res_own_rest.status_code, 200)
            items = res_own_rest.json()
            self.assertEqual(len(items), 1)
            self.assertEqual(items[0]["status"], "claimed")
            # Owning restaurant sees claimant phone
            self.assertEqual(items[0]["claimedBy"]["contactPhone"], "+91 9988776655")

    # -------------------------------------------------------------
    # 3. Individual Donation Retrieval Access Control
    # -------------------------------------------------------------
    def test_03_get_donation_access_control(self):
        """
        Individual donation retrieval privacy:
        - Anonymous user cannot retrieve claimed donation (404).
        - Unrelated shelter cannot retrieve another shelter's claimed donation (404).
        - Owning restaurant can retrieve own claimed donation (200, claimant contact preserved).
        - Claiming shelter can retrieve own claimed donation (200, claimant notes preserved).
        - Available unexpired public donations remain accessible (200).
        """
        rest_owner_uid = "rest-owner-uid-100"
        shelter_claimant_uid = "shelter-claimant-uid-200"
        unrelated_shelter_uid = "shelter-unrelated-uid-300"

        sample_claimed_doc = {
            "id": "DON-CLAIMED-TEST-1",
            "foodName": "Fresh Biryani",
            "category": "Prepared Food",
            "dietary": "Non-Vegetarian",
            "quantity": 15.0,
            "unit": "kg",
            "preparedAt": "2026-11-29T08:00:00Z",
            "expiresAt": "2026-11-29T22:00:00Z",
            "pickupAddress": "45 Biryani Lane, Mumbai",
            "pickupLocation": {"type": "Point", "coordinates": [72.83, 18.95]},
            "status": "claimed",
            "restaurantId": rest_owner_uid,
            "claimedBy": {
                "shelterId": shelter_claimant_uid,
                "shelterName": "Anandam Shelter",
                "contactPhone": "+91 9123456789",
                "notes": "Gate 2 entry code 4499"
            },
            "pinHmac": "secret_hmac",
            "pinSalt": "secret_salt",
            "pinNonce": "secret_nonce",
            "pinCiphertext": "secret_cipher",
            "pinFailedAttempts": 1,
            "maxPinAttempts": 5,
            "createdAt": "2026-11-29T10:00:00Z"
        }

        sample_available_doc = {
            "id": "DON-AVAIL-TEST-1",
            "foodName": "Fresh Veg Pulao",
            "category": "Prepared Food",
            "dietary": "Vegetarian",
            "quantity": 20.0,
            "unit": "meals",
            "preparedAt": "2026-11-29T08:00:00Z",
            "expiresAt": "2099-01-01T00:00:00Z",
            "pickupAddress": "45 Biryani Lane, Mumbai",
            "pickupLocation": {"type": "Point", "coordinates": [72.83, 18.95]},
            "status": "available",
            "restaurantId": rest_owner_uid,
            "createdAt": "2026-11-29T10:00:00Z"
        }

        with patch("app.routes.donations.get_db") as mock_get_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_users = MagicMock()
            mock_donations = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {"users": mock_users, "donations": mock_donations}.get(key, MagicMock())
            mock_get_db.return_value = mock_db

            # 1. Anonymous user cannot retrieve claimed donation (404)
            app.dependency_overrides.clear()
            mock_donations.find_one.return_value = dict(sample_claimed_doc)
            res_anon = client.get("/api/donations/DON-CLAIMED-TEST-1")
            self.assertEqual(res_anon.status_code, 404)

            # 2. Unrelated shelter cannot retrieve claimed donation (404)
            app.dependency_overrides[get_optional_firebase_user] = lambda: {
                "uid": unrelated_shelter_uid,
                "email": "unrelated@shelter.org"
            }
            mock_users.find_one.return_value = {"id": unrelated_shelter_uid, "role": "shelter"}
            res_unrelated = client.get("/api/donations/DON-CLAIMED-TEST-1")
            self.assertEqual(res_unrelated.status_code, 404)

            # 3. Owning restaurant CAN retrieve claimed donation (200)
            app.dependency_overrides[get_optional_firebase_user] = lambda: {
                "uid": rest_owner_uid,
                "email": "owner@kitchen.com"
            }
            mock_users.find_one.return_value = {"id": rest_owner_uid, "role": "restaurant"}
            res_owner = client.get("/api/donations/DON-CLAIMED-TEST-1")
            self.assertEqual(res_owner.status_code, 200)
            owner_data = res_owner.json()
            self.assertEqual(owner_data["id"], "DON-CLAIMED-TEST-1")
            self.assertEqual(owner_data["claimedBy"]["contactPhone"], "+91 9123456789")
            self.assertNotIn("pinHmac", owner_data)
            self.assertNotIn("pinCiphertext", owner_data)

            # 4. Claiming shelter CAN retrieve claimed donation (200)
            app.dependency_overrides[get_optional_firebase_user] = lambda: {
                "uid": shelter_claimant_uid,
                "email": "claimant@shelter.org"
            }
            mock_users.find_one.return_value = {"id": shelter_claimant_uid, "role": "shelter"}
            res_claimant = client.get("/api/donations/DON-CLAIMED-TEST-1")
            self.assertEqual(res_claimant.status_code, 200)
            claimant_data = res_claimant.json()
            self.assertEqual(claimant_data["id"], "DON-CLAIMED-TEST-1")
            self.assertEqual(claimant_data["claimedBy"]["notes"], "Gate 2 entry code 4499")
            self.assertNotIn("pinHmac", claimant_data)

            # 5. Public available unexpired donation is accessible to anonymous user (200)
            app.dependency_overrides.clear()
            mock_donations.find_one.return_value = dict(sample_available_doc)
            res_avail = client.get("/api/donations/DON-AVAIL-TEST-1")
            self.assertEqual(res_avail.status_code, 200)
            self.assertEqual(res_avail.json()["status"], "available")

    # -------------------------------------------------------------
    # 4. Pickup Security & Lifecycle Authorization
    # -------------------------------------------------------------
    def test_04_pickup_security_and_lifecycle_authorization(self):
        """
        - Unrelated shelter cannot retrieve another shelter's PIN (403).
        - Claiming shelter can retrieve its PIN (200).
        - Non-owning restaurant cannot verify pickup (403).
        - Unrelated user cannot cancel a donation (403).
        """
        rest_uid = "rest-owner-401"
        shelter_a_uid = "shelter-a-402"
        shelter_b_uid = "shelter-b-403"
        other_rest_uid = "rest-stranger-404"

        # 1. Unrelated shelter cannot retrieve PIN
        app.dependency_overrides[get_current_firebase_user] = lambda: {
            "uid": shelter_b_uid,
            "email": "shelterb@relief.org"
        }
        with patch("app.routes.donations.get_db") as mock_get_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_users = MagicMock()
            mock_donations = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {"users": mock_users, "donations": mock_donations}.get(key, MagicMock())
            mock_get_db.return_value = mock_db

            mock_users.find_one.return_value = {"id": shelter_b_uid, "role": "shelter"}
            mock_donations.find_one.return_value = {
                "id": "DON-PIN-1",
                "status": "claimed",
                "claimedBy": {"shelterId": shelter_a_uid},
                "pinNonce": "nonce123",
                "pinCiphertext": "cipher123"
            }

            res_pin_unauth = client.get("/api/donations/DON-PIN-1/pin")
            self.assertEqual(res_pin_unauth.status_code, 403)
            self.assertIn("not authorized", res_pin_unauth.json().get("detail", "").lower())

        # 2. Claiming shelter can retrieve its PIN
        app.dependency_overrides[get_current_firebase_user] = lambda: {
            "uid": shelter_a_uid,
            "email": "sheltera@relief.org"
        }
        with patch("app.routes.donations.get_db") as mock_get_db, \
             patch("app.routes.donations.check_database_connection", return_value=True), \
             patch("app.routes.donations.decrypt_pin_gcm", return_value="5544"):
            mock_users = MagicMock()
            mock_donations = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {"users": mock_users, "donations": mock_donations}.get(key, MagicMock())
            mock_get_db.return_value = mock_db

            mock_users.find_one.return_value = {"id": shelter_a_uid, "role": "shelter"}
            mock_donations.find_one.return_value = {
                "id": "DON-PIN-1",
                "status": "claimed",
                "claimedBy": {"shelterId": shelter_a_uid},
                "pinNonce": "nonce123",
                "pinCiphertext": "cipher123"
            }

            res_pin_legit = client.get("/api/donations/DON-PIN-1/pin")
            self.assertEqual(res_pin_legit.status_code, 200)
            self.assertEqual(res_pin_legit.json()["pickupPin"], "5544")

        # 3. Non-owning restaurant cannot verify pickup (403)
        app.dependency_overrides[get_current_firebase_user] = lambda: {
            "uid": other_rest_uid,
            "email": "stranger@kitchen.com"
        }
        with patch("app.routes.donations.get_db") as mock_get_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_users = MagicMock()
            mock_donations = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {"users": mock_users, "donations": mock_donations}.get(key, MagicMock())
            mock_get_db.return_value = mock_db

            mock_users.find_one.return_value = {"id": other_rest_uid, "role": "restaurant"}
            mock_donations.find_one.return_value = {
                "id": "DON-VERIFY-1",
                "restaurantId": rest_uid,
                "status": "claimed"
            }

            res_verify = client.post("/api/donations/DON-VERIFY-1/verify-pickup", json={"verificationCode": "5544"})
            self.assertEqual(res_verify.status_code, 403)
            self.assertIn("donor restaurant owner", res_verify.json().get("detail", "").lower())

        # 4. Unrelated user cannot cancel a donation (403)
        app.dependency_overrides[get_current_firebase_user] = lambda: {
            "uid": other_rest_uid,
            "email": "stranger@kitchen.com"
        }
        with patch("app.routes.donations.get_db") as mock_get_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_users = MagicMock()
            mock_donations = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {"users": mock_users, "donations": mock_donations}.get(key, MagicMock())
            mock_get_db.return_value = mock_db

            mock_users.find_one.return_value = {"id": other_rest_uid, "role": "restaurant"}
            mock_donations.find_one.return_value = {
                "id": "DON-CANCEL-1",
                "restaurantId": rest_uid,
                "claimedBy": {"shelterId": shelter_a_uid},
                "status": "claimed"
            }

            res_cancel = client.post("/api/donations/DON-CANCEL-1/cancel", json={"reason": "Unauthorized attempt"})
            self.assertEqual(res_cancel.status_code, 403)
            self.assertIn("not authorized", res_cancel.json().get("detail", "").lower())

    # -------------------------------------------------------------
    # 5. Missing Profiles Return 404 (No Fabricated Profiles)
    # -------------------------------------------------------------
    def test_05_missing_profile_updates_return_404(self):
        """Updating location or preferences for a nonexistent profile returns 404, never inventing data."""
        ghost_uid = "ghost-user-404"
        app.dependency_overrides[get_current_firebase_user] = lambda: {
            "uid": ghost_uid,
            "email": "ghost@nowhere.com"
        }

        with patch("app.routes.profile.get_db") as mock_get_db, \
             patch("app.routes.profile.check_database_connection", return_value=True):
            mock_users = MagicMock()
            mock_restaurants = MagicMock()
            mock_shelters = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {
                "users": mock_users,
                "restaurants": mock_restaurants,
                "shelters": mock_shelters
            }.get(key, MagicMock())
            mock_get_db.return_value = mock_db

            mock_users.find_one.return_value = None
            mock_restaurants.find_one.return_value = None
            mock_shelters.find_one.return_value = None

            # Location update on non-existent profile
            res_loc = client.put(f"/api/profile/{ghost_uid}/location", json={
                "address": "123 Ghost Lane",
                "location": {"type": "Point", "coordinates": [72.85, 19.10]}
            })
            self.assertEqual(res_loc.status_code, 404)
            self.assertIn("not found", res_loc.json().get("detail", "").lower())

            # Preferences update on non-existent profile
            res_pref = client.put(f"/api/profile/{ghost_uid}/preferences", json={
                "preferences": {"emailNotifications": True}
            })
            self.assertEqual(res_pref.status_code, 404)
            self.assertIn("not found", res_pref.json().get("detail", "").lower())

    # -------------------------------------------------------------
    # 6. Database Operation Failures Return 503 (No Misleading Responses)
    # -------------------------------------------------------------
    def test_06_database_operation_failures_return_503(self):
        """Database driver errors must return 503 rather than misleading 404, 409, 429, or silent success."""
        test_uid = "db-err-test-user"
        app.dependency_overrides[get_current_firebase_user] = lambda: {
            "uid": test_uid,
            "email": "dberr@test.com"
        }

        # Case A: Register duplicate-check failure must raise 503, never proceed
        with patch("app.routes.auth.get_db") as mock_auth_db, \
             patch("app.routes.auth.check_database_connection", return_value=True):
            mock_db = MagicMock()
            mock_db["users"].find_one.side_effect = PyMongoError("MongoDB replica set connection timeout")
            mock_auth_db.return_value = mock_db

            res_reg = client.post("/api/auth/register", json={
                "role": "restaurant",
                "name": "DB Error Test",
                "organizationName": "DB Org",
                "phone": "+91 9999999999",
                "address": "Fail Road"
            })
            self.assertEqual(res_reg.status_code, 503)

        # Case B: Nearby search database failure must return 503
        with patch("app.routes.donations.get_db") as mock_don_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_db = MagicMock()
            mock_db["donations"].find.side_effect = PyMongoError("Geospatial index read failure")
            mock_don_db.return_value = mock_db

            res_nearby = client.get("/api/donations/nearby?latitude=18.9986&longitude=72.8295&radius_km=10")
            self.assertEqual(res_nearby.status_code, 503)

        # Case C: Public impact stats database failure must return 503
        with patch("app.routes.donations.get_db") as mock_don_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_db = MagicMock()
            mock_db["donations"].aggregate.side_effect = PyMongoError("Aggregation pipeline error")
            mock_don_db.return_value = mock_db

            res_impact = client.get("/api/donations/impact-stats")
            self.assertEqual(res_impact.status_code, 503)

        # Case D: verify_pickup write failure must return 503, never misleading 429
        with patch("app.routes.donations.get_db") as mock_don_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_users = MagicMock()
            mock_donations = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {"users": mock_users, "donations": mock_donations}.get(key, MagicMock())
            mock_don_db.return_value = mock_db

            mock_users.find_one.return_value = {"id": test_uid, "role": "restaurant"}
            mock_donations.find_one.return_value = {
                "id": "DON-FAIL-PIN-1",
                "restaurantId": test_uid,
                "status": "claimed",
                "expiresAt": "2099-01-01T00:00:00Z",
                "pinHmac": "real_hmac",
                "pinSalt": "real_salt",
                "pinFailedAttempts": 0,
                "maxPinAttempts": 5
            }
            # Simulating database driver failure on the atomic update
            mock_donations.find_one_and_update.side_effect = PyMongoError("Socket closed during write")

            res_verify = client.post("/api/donations/DON-FAIL-PIN-1/verify-pickup", json={
                "verificationCode": "9999"  # Incorrect PIN
            })
            self.assertEqual(res_verify.status_code, 503)

        # Case E: cancel_donation database error must return 503, never misleading 404
        with patch("app.routes.donations.get_db") as mock_don_db, \
             patch("app.routes.donations.check_database_connection", return_value=True):
            mock_users = MagicMock()
            mock_donations = MagicMock()
            mock_db = MagicMock()
            mock_db.__getitem__.side_effect = lambda key: {"users": mock_users, "donations": mock_donations}.get(key, MagicMock())
            mock_don_db.return_value = mock_db

            mock_users.find_one.return_value = {"id": test_uid, "role": "restaurant"}
            mock_donations.find_one.return_value = {
                "id": "DON-CANCEL-ERR-1",
                "restaurantId": test_uid,
                "status": "available",
                "expiresAt": "2099-01-01T00:00:00Z"
            }
            mock_donations.find_one_and_update.side_effect = PyMongoError("Write conflict in replica set")

            res_cancel = client.post("/api/donations/DON-CANCEL-ERR-1/cancel", json={
                "reason": "Valid cancel"
            })
            self.assertEqual(res_cancel.status_code, 503)

    # -------------------------------------------------------------
    # 7. Notification Tenant Isolation
    # -------------------------------------------------------------
    def test_07_notification_mutations_and_reads_cannot_cross_users(self):
        """User A cannot read, mark read, or delete User B's notifications."""
        user_a_uid = "user-a-uid-101"
        app.dependency_overrides[get_current_firebase_user] = lambda: {
            "uid": user_a_uid,
            "email": "usera@test.com"
        }

        with patch("app.routes.notifications.get_db") as mock_notif_db, \
             patch("app.routes.notifications.check_database_connection", return_value=True):
            mock_db = MagicMock()
            # Notification belonging to User B
            mock_db["notifications"].find_one_and_update.return_value = None  # query has recipientId: user_a_uid
            mock_db["notifications"].delete_one.return_value = MagicMock(deleted_count=0)
            mock_notif_db.return_value = mock_db

            # User A tries to mark User B's notification as read
            res_read = client.patch("/api/notifications/notif-user-b-999/read")
            self.assertEqual(res_read.status_code, 404)

            # User A tries to delete User B's notification
            res_del = client.delete("/api/notifications/notif-user-b-999")
            self.assertEqual(res_del.status_code, 404)

    # -------------------------------------------------------------
    # 8. Health Endpoint Fail-Fast in Production
    # -------------------------------------------------------------
    def test_08_health_endpoint_fails_fast_in_production(self):
        """In production mode, /health must fail fast (503) if MongoDB is unavailable."""
        with patch.dict(os.environ, {"MEALMITRA_MODE": "production"}):
            with patch("app.database.connection.check_database_connection", return_value=False):
                res_health = client.get("/health")
                self.assertEqual(res_health.status_code, 503)
                self.assertIn("unavailable", res_health.json().get("detail", "").lower())


if __name__ == "__main__":
    unittest.main()
