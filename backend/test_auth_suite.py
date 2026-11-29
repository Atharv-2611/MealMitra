import sys
import unittest
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError
from app.main import app
from app.utils.firebase_auth import get_current_firebase_user
from app.database.connection import get_db, check_database_connection

client = TestClient(app)


class TestFirebaseAuthBackend(unittest.TestCase):

    def test_01_public_health_and_root(self):
        """Test health and root endpoints without regression."""
        res_root = client.get("/")
        self.assertEqual(res_root.status_code, 200)
        self.assertIn("version", res_root.json())

        res_health = client.get("/health")
        self.assertEqual(res_health.status_code, 200)
        self.assertEqual(res_health.json(), {"status": "healthy"})

    def test_02_existing_profile_and_donations(self):
        """Test existing profile and donation endpoints remain operational."""
        mock_user = {"uid": "user-rest-101", "email": "test@rest.com"}
        prev_override = app.dependency_overrides.get(get_current_firebase_user)
        app.dependency_overrides[get_current_firebase_user] = lambda: mock_user
        from app.routes.profile import _FALLBACK_PROFILES
        _FALLBACK_PROFILES["user-rest-101"] = {
            "id": "user-rest-101",
            "organizationName": "Test Restaurant",
            "role": "restaurant"
        }
        try:
            res_prof = client.get("/api/profile/user-rest-101")
            self.assertEqual(res_prof.status_code, 200)
            self.assertEqual(res_prof.json()["id"], "user-rest-101")

            res_donations = client.get("/api/donations")
            self.assertEqual(res_donations.status_code, 200)
            self.assertIsInstance(res_donations.json(), list)
        finally:
            if prev_override is not None:
                app.dependency_overrides[get_current_firebase_user] = prev_override
            else:
                app.dependency_overrides.pop(get_current_firebase_user, None)
            _FALLBACK_PROFILES.pop("user-rest-101", None)

    def test_03_auth_endpoints_reject_missing_token(self):
        """Protected endpoints must reject requests with missing token (HTTP 401)."""
        res_reg = client.post("/api/auth/register", json={
            "role": "restaurant",
            "name": "Test User",
            "organizationName": "Test Kitchen",
            "phone": "+91 9820011223",
            "address": "Mumbai Central"
        })
        self.assertEqual(res_reg.status_code, 401)
        self.assertIn("Authorization header missing", res_reg.json()["detail"])

        res_me = client.get("/api/auth/me")
        self.assertEqual(res_me.status_code, 401)
        self.assertIn("Authorization header missing", res_me.json()["detail"])

    def test_04_auth_endpoints_reject_invalid_token(self):
        """Protected endpoints must reject requests with invalid/tampered token (HTTP 401)."""
        headers = {"Authorization": "Bearer invalid_fake_token_12345"}
        res_reg = client.post("/api/auth/register", json={
            "role": "restaurant",
            "name": "Test User",
            "organizationName": "Test Kitchen",
            "phone": "+91 9820011223",
            "address": "Mumbai Central"
        }, headers=headers)
        self.assertEqual(res_reg.status_code, 401)
        self.assertIn("Invalid or expired authentication token", res_reg.json()["detail"])

        res_me = client.get("/api/auth/me", headers=headers)
        self.assertEqual(res_me.status_code, 401)

    def test_05_profile_location_requires_authentication(self):
        """PUT /api/profile/{user_id}/location must reject unauthenticated requests with HTTP 401."""
        res = client.put("/api/profile/test-user-123/location", json={
            "address": "42 Senapati Bapat Marg, Lower Parel, Mumbai",
            "location": {"type": "Point", "coordinates": [72.8295, 18.9986]}
        })
        self.assertEqual(res.status_code, 401)
        self.assertIn("Authorization header missing", res.json()["detail"])

    def test_06_profile_location_rejects_unauthorized_user(self):
        """Authenticated user A cannot update user B's profile (HTTP 403 Forbidden)."""
        mock_user_a = {
            "uid": "authenticated-user-aaa",
            "email": "usera@example.com",
            "name": "User A"
        }
        prev_override = app.dependency_overrides.get(get_current_firebase_user)
        app.dependency_overrides[get_current_firebase_user] = lambda: mock_user_a

        try:
            # User A attempts to modify User B's profile
            res = client.put("/api/profile/victim-user-bbb/location", json={
                "address": "Hacked Address 123",
                "location": {"type": "Point", "coordinates": [72.8295, 18.9986]}
            })
            self.assertEqual(res.status_code, 403)
            self.assertIn("Forbidden", res.json()["detail"])
        finally:
            if prev_override is not None:
                app.dependency_overrides[get_current_firebase_user] = prev_override
            else:
                app.dependency_overrides.pop(get_current_firebase_user, None)

    def test_07_profile_location_allows_authorized_user_and_preserves_role(self):
        """Authenticated user can update their own profile; role remains strictly immutable."""
        mock_user = {
            "uid": "firebase-test-owner-777",
            "email": "owner777@restaurant.com",
            "name": "Owner 777"
        }
        prev_override = app.dependency_overrides.get(get_current_firebase_user)
        app.dependency_overrides[get_current_firebase_user] = lambda: mock_user

        db = get_db()
        test_uid = mock_user["uid"]

        try:
            # 1. Register as restaurant
            reg_res = client.post("/api/auth/register", json={
                "role": "restaurant",
                "name": "Owner 777 Kitchen",
                "organizationName": "Owner Kitchen Entity",
                "phone": "+91 9820077777",
                "address": "Initial Address, Lower Parel",
                "fssaiLicense": "11521018777777"
            })
            self.assertEqual(reg_res.status_code, 201)
            self.assertEqual(reg_res.json()["role"], "restaurant")

            # 2. Update location and attempt to inject role: 'shelter'
            loc_res = client.put(f"/api/profile/{test_uid}/location", json={
                "address": "Updated Address 99, Worli Sea Face, Mumbai",
                "location": {"type": "Point", "coordinates": [72.8184, 19.0144]},
                "role": "shelter"  # Attempt to change role
            })
            self.assertEqual(loc_res.status_code, 200)
            updated_profile = loc_res.json()
            # Address updated
            self.assertIn("Worli Sea Face", updated_profile["address"])
            # Role MUST remain 'restaurant' (immutable!)
            self.assertEqual(updated_profile["role"], "restaurant")

            # Verify in database directly
            if db is not None and check_database_connection():
                user_in_db = db["users"].find_one({"id": test_uid})
                self.assertIsNotNone(user_in_db)
                self.assertEqual(user_in_db["role"], "restaurant")

        finally:
            if prev_override is not None:
                app.dependency_overrides[get_current_firebase_user] = prev_override
            else:
                app.dependency_overrides.pop(get_current_firebase_user, None)
            if db is not None and check_database_connection():
                try:
                    db["users"].delete_one({"id": test_uid})
                    db["restaurants"].delete_one({"id": test_uid})
                except Exception:
                    pass

    def test_08_registration_role_validation(self):
        """Role must be strictly 'restaurant' or 'shelter'."""
        mock_firebase_user = {
            "uid": "test-mock-uid-role-val",
            "email": "roletest@mealmitra.org",
            "name": "Role Tester"
        }
        prev_override = app.dependency_overrides.get(get_current_firebase_user)
        app.dependency_overrides[get_current_firebase_user] = lambda: mock_firebase_user

        try:
            res = client.post("/api/auth/register", json={
                "role": "superadmin",  # Invalid role
                "name": "Invalid Role User",
                "organizationName": "Bad Org",
                "phone": "+91 9820011223",
                "address": "123 Street"
            })
            self.assertEqual(res.status_code, 422)  # Pydantic validation error
        finally:
            if prev_override is not None:
                app.dependency_overrides[get_current_firebase_user] = prev_override
            else:
                app.dependency_overrides.pop(get_current_firebase_user, None)

    def test_09_unregistered_user_me_endpoint_format(self):
        """GET /api/auth/me for user authenticated with Firebase but not registered returns HTTP 404 with structured detail."""
        mock_unregistered = {
            "uid": "firebase-fresh-user-9999",
            "email": "freshuser@example.com",
            "name": "Fresh Google User"
        }
        prev_override = app.dependency_overrides.get(get_current_firebase_user)
        app.dependency_overrides[get_current_firebase_user] = lambda: mock_unregistered

        try:
            res = client.get("/api/auth/me")
            self.assertEqual(res.status_code, 404)
            data = res.json()["detail"]
            self.assertEqual(data["code"], "USER_NOT_REGISTERED")
            self.assertTrue(data["needs_registration"])
            self.assertEqual(data["uid"], "firebase-fresh-user-9999")
            self.assertEqual(data["email"], "freshuser@example.com")
        finally:
            if prev_override is not None:
                app.dependency_overrides[get_current_firebase_user] = prev_override
            else:
                app.dependency_overrides.pop(get_current_firebase_user, None)

    def test_10_successful_registration_and_duplicate_prevention(self):
        """Test registration flow, retrieval via /me, and rejection of duplicate registration."""
        mock_user = {
            "uid": "firebase-uid-registered-test-101",
            "email": "tester.kitchen@mealmitra.org",
            "name": "Vikram Test Kitchen"
        }
        prev_override = app.dependency_overrides.get(get_current_firebase_user)
        app.dependency_overrides[get_current_firebase_user] = lambda: mock_user

        try:
            reg_payload = {
                "role": "restaurant",
                "name": "Vikram Test Kitchen",
                "organizationName": "Royal Food Caterers Test",
                "phone": "+91 98201 99999",
                "address": "Plot 99, Lower Parel West, Mumbai 400013",
                "fssaiLicense": "11521018999999"
            }

            # 1. First registration should succeed (HTTP 201)
            res_reg = client.post("/api/auth/register", json=reg_payload)
            self.assertEqual(res_reg.status_code, 201)
            profile = res_reg.json()
            self.assertEqual(profile["id"], mock_user["uid"])
            self.assertEqual(profile["role"], "restaurant")
            self.assertEqual(profile["email"], mock_user["email"])
            self.assertEqual(profile["fssaiLicense"], "11521018999999")

            # 2. GET /me should now return HTTP 200 with the profile
            res_me = client.get("/api/auth/me")
            self.assertEqual(res_me.status_code, 200)
            me_data = res_me.json()
            self.assertEqual(me_data["uid"], mock_user["uid"])
            self.assertEqual(me_data["role"], "restaurant")

            # 3. Duplicate registration attempt should return HTTP 409 Conflict
            res_dup = client.post("/api/auth/register", json=reg_payload)
            self.assertEqual(res_dup.status_code, 409)
            self.assertIn("already registered", res_dup.json()["detail"])

        finally:
            if prev_override is not None:
                app.dependency_overrides[get_current_firebase_user] = prev_override
            else:
                app.dependency_overrides.pop(get_current_firebase_user, None)
            # Clean up test user from MongoDB if connected
            db = get_db()
            if db is not None and check_database_connection():
                try:
                    db["users"].delete_one({"id": mock_user["uid"]})
                    db["restaurants"].delete_one({"id": mock_user["uid"]})
                except Exception:
                    pass


if __name__ == "__main__":
    unittest.main()
