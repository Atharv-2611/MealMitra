import os
import sys
import unittest
import importlib
from unittest.mock import patch, MagicMock

# Ensure backend root is in Python path for test discovery from any directory
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from app.database.connection import validate_database_config, get_safe_mongodb_host
import app.database.connection as conn_mod
from app.utils.firebase_auth import (
    is_e2e_emulator_permitted,
    verify_firebase_admin_project_id,
    verify_firebase_id_token
)
import app.utils.firebase_auth as auth_mod
from fastapi import HTTPException
import firebase_admin
from firebase_admin import auth


class TestE2ESafetySuite(unittest.TestCase):
    """
    Unit test suite verifying fail-closed environment isolation,
    MongoDB database protection, credential-safe logging,
    strict Firebase Auth Emulator guards, and project ID consistency.
    """

    # --- Scenario 1: Normal mode + DATABASE_NAME=mealmitra accepted ---
    def test_01_normal_mode_accepts_standard_database(self):
        """Standard development database name is accepted in normal/default mode."""
        db = validate_database_config(mode=None, raw_env_db="mealmitra")
        self.assertEqual(db, "mealmitra")

        db_dev = validate_database_config(mode="development", raw_env_db="mealmitra")
        self.assertEqual(db_dev, "mealmitra")

        db_default = validate_database_config(mode=None, raw_env_db=None)
        self.assertEqual(db_default, "mealmitra")

    # --- Scenario 2: Normal mode + DATABASE_NAME=mealmitra_e2e rejected ---
    def test_02_normal_mode_rejects_e2e_database(self):
        """Normal mode must reject mealmitra_e2e to prevent accidental development collisions."""
        with self.assertRaises(RuntimeError) as ctx:
            validate_database_config(mode=None, raw_env_db="mealmitra_e2e")
        self.assertIn("cannot be used outside E2E mode", str(ctx.exception))

        with self.assertRaises(RuntimeError) as ctx:
            validate_database_config(mode="development", raw_env_db="mealmitra_e2e")
        self.assertIn("cannot be used outside E2E mode", str(ctx.exception))

    # --- Scenario 3: E2E mode + missing DATABASE_NAME rejected ---
    def test_03_e2e_mode_rejects_missing_database(self):
        """E2E mode must fail-closed if DATABASE_NAME is missing or empty."""
        with self.assertRaises(RuntimeError) as ctx:
            validate_database_config(mode="e2e", raw_env_db=None)
        self.assertIn("requires explicit DATABASE_NAME='mealmitra_e2e'", str(ctx.exception))

        with self.assertRaises(RuntimeError) as ctx:
            validate_database_config(mode="e2e", raw_env_db="")
        self.assertIn("requires explicit DATABASE_NAME='mealmitra_e2e'", str(ctx.exception))

    # --- Scenario 4: E2E mode + wrong database name rejected ---
    def test_04_e2e_mode_rejects_wrong_database(self):
        """E2E mode must strictly reject any database name other than mealmitra_e2e."""
        with self.assertRaises(RuntimeError) as ctx:
            validate_database_config(mode="e2e", raw_env_db="mealmitra")
        self.assertIn("must use database 'mealmitra_e2e'", str(ctx.exception))

        with self.assertRaises(RuntimeError) as ctx:
            validate_database_config(mode="e2e", raw_env_db="production_db")
        self.assertIn("must use database 'mealmitra_e2e'", str(ctx.exception))

    # --- Scenario 5: E2E mode + exact database name (mealmitra_e2e) accepted ---
    def test_05_e2e_mode_accepts_exact_e2e_database(self):
        """E2E mode accepts exactly mealmitra_e2e without fallback."""
        db = validate_database_config(mode="e2e", raw_env_db="mealmitra_e2e")
        self.assertEqual(db, "mealmitra_e2e")

        db_trimmed = validate_database_config(mode="e2e", raw_env_db="  mealmitra_e2e  ")
        self.assertEqual(db_trimmed, "mealmitra_e2e")

    # --- Scenario 6: Emulator host configured outside E2E mode rejected ---
    @patch.dict(os.environ, {
        "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099",
        "MEALMITRA_MODE": "development",
        "DATABASE_NAME": "mealmitra",
        "FIREBASE_PROJECT_ID": "mealmitra-188e2"
    }, clear=False)
    def test_06_emulator_host_outside_e2e_rejected(self):
        """Configuring Firebase Auth Emulator outside MEALMITRA_MODE=e2e must raise RuntimeError."""
        with self.assertRaises(RuntimeError) as ctx:
            is_e2e_emulator_permitted()
        self.assertIn("strictly forbidden outside E2E mode", str(ctx.exception))

    # --- Scenario 7: E2E mode with wrong Firebase project ID rejected ---
    @patch.dict(os.environ, {
        "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099",
        "MEALMITRA_MODE": "e2e",
        "DATABASE_NAME": "mealmitra_e2e",
        "FIREBASE_PROJECT_ID": "mealmitra-188e2"  # Real project ID instead of demo project
    }, clear=False)
    def test_07_emulator_with_wrong_project_id_rejected(self):
        """Firebase Auth Emulator must reject non-demo project IDs in E2E mode."""
        with self.assertRaises(RuntimeError) as ctx:
            is_e2e_emulator_permitted()
        self.assertIn("requires FIREBASE_PROJECT_ID='demo-mealmitra-e2e'", str(ctx.exception))

    # --- Scenario 8: E2E mode with wrong emulator host rejected ---
    @patch.dict(os.environ, {
        "FIREBASE_AUTH_EMULATOR_HOST": "localhost:9099",  # Not 127.0.0.1:9099
        "MEALMITRA_MODE": "e2e",
        "DATABASE_NAME": "mealmitra_e2e",
        "FIREBASE_PROJECT_ID": "demo-mealmitra-e2e"
    }, clear=False)
    def test_08_emulator_with_wrong_host_rejected(self):
        """Firebase Auth Emulator must strictly bind to 127.0.0.1:9099."""
        with self.assertRaises(RuntimeError) as ctx:
            is_e2e_emulator_permitted()
        self.assertIn("FIREBASE_AUTH_EMULATOR_HOST must be '127.0.0.1:9099'", str(ctx.exception))

    # --- Scenario 9: Exact E2E configuration permits emulator verification path ---
    @patch.dict(os.environ, {
        "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099",
        "MEALMITRA_MODE": "e2e",
        "DATABASE_NAME": "mealmitra_e2e",
        "FIREBASE_PROJECT_ID": "demo-mealmitra-e2e"
    }, clear=False)
    def test_09_exact_e2e_configuration_permits_emulator(self):
        """When all 4 safety criteria match, emulator verification path is permitted."""
        permitted = is_e2e_emulator_permitted()
        self.assertTrue(permitted)

    # --- Scenario 10: Existing normal Firebase verification behavior remains intact ---
    @patch.dict(os.environ, {
        "FIREBASE_AUTH_EMULATOR_HOST": "",  # Unset
        "MEALMITRA_MODE": "development",
        "DATABASE_NAME": "mealmitra",
        "FIREBASE_PROJECT_ID": "mealmitra-188e2"
    }, clear=False)
    def test_10_normal_firebase_behavior_intact(self):
        """Normal mode without emulator host returns False for emulator permitted, and token rejection still occurs."""
        permitted = is_e2e_emulator_permitted()
        self.assertFalse(permitted)

        with self.assertRaises(HTTPException) as ctx:
            verify_firebase_id_token("")
        self.assertEqual(ctx.exception.status_code, 401)

        with self.assertRaises(HTTPException) as ctx:
            verify_firebase_id_token("   ")
        self.assertEqual(ctx.exception.status_code, 401)

    # --- Scenario 11: Hardened MongoDB URL Host Extraction Tests ---
    def test_11_safe_mongodb_host_masking(self):
        """Test that get_safe_mongodb_host safely extracts host and strips all credentials and queries."""
        # Standard localhost
        self.assertEqual(get_safe_mongodb_host("mongodb://localhost:27017"), "localhost:27017")
        self.assertEqual(get_safe_mongodb_host("mongodb://127.0.0.1:27017"), "127.0.0.1:27017")

        # Credentials masking
        url_with_auth = "mongodb://admin:super_secret_password_123@cluster0.example.mongodb.net:27017/mealmitra?ssl=true&authSource=admin"
        safe_host = get_safe_mongodb_host(url_with_auth)
        self.assertEqual(safe_host, "cluster0.example.mongodb.net:27017")
        self.assertNotIn("super_secret_password_123", safe_host)
        self.assertNotIn("admin", safe_host)
        self.assertNotIn("ssl=true", safe_host)

        # mongodb+srv scheme
        srv_url = "mongodb+srv://" + "user:secret@" + "mycluster.mongodb.net/mealmitra"
        safe_srv = get_safe_mongodb_host(srv_url)
        self.assertEqual(safe_srv, "mycluster.mongodb.net")
        self.assertNotIn("secret", safe_srv)
        self.assertNotIn("user", safe_srv)

        # IPv6 hosts
        ipv6_url = "mongodb://user:pass@[2001:db8::1]:27017/dbname"
        self.assertEqual(get_safe_mongodb_host(ipv6_url), "[2001:db8::1]:27017")

        # Comma-separated replica set hosts
        replica_url = "mongodb://user:pass@host1:27017,host2:27018/?replicaSet=rs"
        self.assertEqual(get_safe_mongodb_host(replica_url), "host1:27017,host2:27018")

        # Scheme-less URI with credentials: must NOT leak password
        schemeless = "user:secret_pw@localhost:27017"
        safe_schemeless = get_safe_mongodb_host(schemeless)
        self.assertEqual(safe_schemeless, "localhost:27017")
        self.assertNotIn("secret_pw", safe_schemeless)

        # Multiple @ characters in unescaped userinfo
        multi_at = "mongodb://user:p@ss@word@localhost:27017"
        self.assertEqual(get_safe_mongodb_host(multi_at), "localhost:27017")

        # Empty / malformed inputs return safe placeholder
        self.assertEqual(get_safe_mongodb_host(""), "<unknown>")
        self.assertEqual(get_safe_mongodb_host(None), "<unknown>")
        self.assertEqual(get_safe_mongodb_host("mongodb://"), "<unknown>")
        self.assertEqual(get_safe_mongodb_host("mongodb://user:pass@"), "<unknown>")
        self.assertEqual(get_safe_mongodb_host("not a url at all %%%"), "<unknown>")

    # --- Scenario 12: Lifespan Startup Validation Tests ---
    def test_12_lifespan_startup_validation(self):
        """Test lifespan startup validation under various environment configurations."""
        import asyncio
        from app.main import lifespan, app

        async def run_lifespan():
            with patch("app.main.close_database_connection"):
                async with lifespan(app):
                    pass

        # 1. Normal mode (without emulator, without e2e DB) succeeds
        with patch.dict(os.environ, {
            "MEALMITRA_MODE": "development",
            "DATABASE_NAME": "mealmitra",
            "FIREBASE_AUTH_EMULATOR_HOST": ""
        }, clear=False):
            asyncio.run(run_lifespan())

        # 2. Normal mode with emulator host set must fail
        with patch.dict(os.environ, {
            "MEALMITRA_MODE": "development",
            "DATABASE_NAME": "mealmitra",
            "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099"
        }, clear=False):
            with self.assertRaises(RuntimeError) as ctx:
                asyncio.run(run_lifespan())
            self.assertIn("FIREBASE_AUTH_EMULATOR_HOST is set but MEALMITRA_MODE is not 'e2e'", str(ctx.exception))

        # 3. Normal mode with e2e DB name must fail
        with patch.dict(os.environ, {
            "MEALMITRA_MODE": "development",
            "DATABASE_NAME": "mealmitra_e2e",
            "FIREBASE_AUTH_EMULATOR_HOST": ""
        }, clear=False):
            with self.assertRaises(RuntimeError) as ctx:
                asyncio.run(run_lifespan())
            self.assertIn("DATABASE_NAME is 'mealmitra_e2e' but MEALMITRA_MODE is not 'e2e'", str(ctx.exception))

        # 4. Valid E2E mode succeeds
        mock_e2e_app = MagicMock()
        mock_e2e_app.project_id = "demo-mealmitra-e2e"
        with patch.object(firebase_admin, "get_app", return_value=mock_e2e_app):
            with patch.dict(os.environ, {
                "MEALMITRA_MODE": "e2e",
                "DATABASE_NAME": "mealmitra_e2e",
                "FIREBASE_PROJECT_ID": "demo-mealmitra-e2e",
                "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099"
            }, clear=False):
                asyncio.run(run_lifespan())

        # 5. Invalid E2E mode (wrong DB) must fail
        with patch.dict(os.environ, {
            "MEALMITRA_MODE": "e2e",
            "DATABASE_NAME": "mealmitra",
            "FIREBASE_PROJECT_ID": "demo-mealmitra-e2e",
            "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099"
        }, clear=False):
            with self.assertRaises(RuntimeError) as ctx:
                asyncio.run(run_lifespan())
            self.assertIn("E2E configuration validation failure", str(ctx.exception))

        # 6. E2E mode with missing emulator host must fail
        with patch.dict(os.environ, {
            "MEALMITRA_MODE": "e2e",
            "DATABASE_NAME": "mealmitra_e2e",
            "FIREBASE_PROJECT_ID": "demo-mealmitra-e2e",
            "FIREBASE_AUTH_EMULATOR_HOST": ""
        }, clear=False):
            with self.assertRaises(RuntimeError) as ctx:
                asyncio.run(run_lifespan())
            self.assertIn("FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'", str(ctx.exception))

        # 7. E2E mode with missing/wrong project ID must fail
        with patch.dict(os.environ, {
            "MEALMITRA_MODE": "e2e",
            "DATABASE_NAME": "mealmitra_e2e",
            "FIREBASE_PROJECT_ID": "mealmitra-188e2",
            "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099"
        }, clear=False):
            with self.assertRaises(RuntimeError) as ctx:
                asyncio.run(run_lifespan())
            self.assertIn("FIREBASE_PROJECT_ID='demo-mealmitra-e2e'", str(ctx.exception))

    # --- Scenario 13: E2E Emulator Verification Prevents Public Cert Fallback ---
    @patch.dict(os.environ, {
        "MEALMITRA_MODE": "e2e",
        "DATABASE_NAME": "mealmitra_e2e",
        "FIREBASE_PROJECT_ID": "demo-mealmitra-e2e",
        "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099"
    }, clear=False)
    @patch("google.oauth2.id_token.verify_firebase_token")
    def test_13_e2e_emulator_verification_no_fallback(self, mock_google_verify):
        """In E2E mode, emulator token verification never falls back to Google public cert verifier."""
        mock_e2e_app = MagicMock()
        mock_e2e_app.project_id = "demo-mealmitra-e2e"
        with patch.object(firebase_admin, "get_app", return_value=mock_e2e_app):
            # 1. Successful Admin emulator verification succeeds
            mock_claims = {
                "uid": "e2e-user-123",
                "email": "e2e@shelter.org",
                "name": "E2E User",
                "aud": "demo-mealmitra-e2e",
                "iss": "https://securetoken.google.com/demo-mealmitra-e2e"
            }
            with patch.object(auth, "verify_id_token", return_value=mock_claims):
                user = verify_firebase_id_token("valid_emulator_jwt")
                self.assertEqual(user["uid"], "e2e-user-123")
                self.assertEqual(user["email"], "e2e@shelter.org")
                mock_google_verify.assert_not_called()

            # 2. Failed Admin emulator verification raises HTTP 401 immediately without calling Google cert verifier
            with patch.object(auth, "verify_id_token", side_effect=Exception("Signature invalid in emulator")):
                with self.assertRaises(HTTPException) as ctx:
                    verify_firebase_id_token("invalid_emulator_jwt")
                self.assertEqual(ctx.exception.status_code, 401)
                self.assertEqual(ctx.exception.detail, "Authentication token verification failed")
                # Proves Google public certificate verifier was NEVER called
                mock_google_verify.assert_not_called()

    # --- Scenario 14: Firebase Admin Project ID Consistency ---
    def test_14_firebase_admin_project_id_consistency(self):
        """Firebase Admin app project ID must match active E2E project ID or fail closed."""
        # Case A: E2E mode with matching demo project ID succeeds
        mock_e2e_app = MagicMock()
        mock_e2e_app.project_id = "demo-mealmitra-e2e"
        with patch.object(firebase_admin, "get_app", return_value=mock_e2e_app):
            with patch.dict(os.environ, {
                "MEALMITRA_MODE": "e2e",
                "FIREBASE_PROJECT_ID": "demo-mealmitra-e2e"
            }, clear=False):
                pid = verify_firebase_admin_project_id()
                self.assertEqual(pid, "demo-mealmitra-e2e")

        # Case B: E2E mode with mismatched (production/dev) project ID fails closed
        mock_dev_app = MagicMock()
        mock_dev_app.project_id = "mealmitra-188e2"
        with patch.object(firebase_admin, "get_app", return_value=mock_dev_app):
            with patch.dict(os.environ, {
                "MEALMITRA_MODE": "e2e",
                "FIREBASE_PROJECT_ID": "demo-mealmitra-e2e"
            }, clear=False):
                with self.assertRaises(RuntimeError) as ctx:
                    verify_firebase_admin_project_id()
                self.assertIn("mismatched project ID 'mealmitra-188e2'", str(ctx.exception))
                self.assertIn("Fail closed", str(ctx.exception))

    # --- Scenario 15: Import-time MongoDB Connection Guard ---
    def test_15_import_time_mongodb_guard(self):
        """Reloading connection module under invalid E2E DB fails closed before MongoClient initialization."""
        conn_mod.close_database_connection()
        with patch("pymongo.MongoClient") as mock_mc:
            with patch.dict(os.environ, {
                "MEALMITRA_MODE": "e2e",
                "DATABASE_NAME": "wrong_database"
            }, clear=False):
                with self.assertRaises(RuntimeError) as ctx:
                    importlib.reload(conn_mod)
                self.assertIn("must use database 'mealmitra_e2e'", str(ctx.exception))
                # Proves MongoClient was NEVER called
                mock_mc.assert_not_called()

        # Restore module cleanly under normal environment
        with patch.dict(os.environ, {
            "MEALMITRA_MODE": "development",
            "DATABASE_NAME": "mealmitra"
        }, clear=False):
            importlib.reload(conn_mod)

    # --- Scenario 16: Import-time Firebase Auth Emulator Guard ---
    def test_16_import_time_firebase_guard(self):
        """Reloading firebase_auth module with emulator host outside E2E mode fails closed upon import."""
        with patch.dict(os.environ, {
            "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099",
            "MEALMITRA_MODE": "development"
        }, clear=False):
            with self.assertRaises(RuntimeError) as ctx:
                importlib.reload(auth_mod)
            self.assertIn("strictly forbidden outside E2E mode", str(ctx.exception))

        # Restore module cleanly under normal environment
        with patch.dict(os.environ, {
            "FIREBASE_AUTH_EMULATOR_HOST": "",
            "MEALMITRA_MODE": "development"
        }, clear=False):
            importlib.reload(auth_mod)


if __name__ == "__main__":
    unittest.main()
