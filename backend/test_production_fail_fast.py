import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from fastapi.testclient import TestClient
from app.main import app
from app.database.connection import is_fail_fast_enabled, check_fail_fast_db
from fastapi import HTTPException

client = TestClient(app)

class TestProductionFailFast(unittest.TestCase):
    def test_fail_fast_flag_detection(self):
        with patch.dict(os.environ, {"MEALMITRA_MODE": "production"}):
            self.assertTrue(is_fail_fast_enabled())
        with patch.dict(os.environ, {"MEALMITRA_MODE": "development", "FAIL_FAST_ON_DB_DISCONNECT": "true"}):
            self.assertTrue(is_fail_fast_enabled())
        with patch.dict(os.environ, {"MEALMITRA_MODE": "development", "FAIL_FAST_ON_DB_DISCONNECT": "false"}):
            self.assertFalse(is_fail_fast_enabled())

    def test_check_fail_fast_db_raises_503_when_disconnected_in_production(self):
        with patch.dict(os.environ, {"MEALMITRA_MODE": "production"}):
            with patch("app.database.connection.check_database_connection", return_value=False):
                with self.assertRaises(HTTPException) as ctx:
                    check_fail_fast_db()
                self.assertEqual(ctx.exception.status_code, 503)

    def test_check_fail_fast_db_no_op_in_development(self):
        with patch.dict(os.environ, {"MEALMITRA_MODE": "development", "FAIL_FAST_ON_DB_DISCONNECT": "false"}):
            with patch("app.database.connection.check_database_connection", return_value=False):
                # Should not raise
                check_fail_fast_db()

    def test_public_impact_stats_fail_fast_in_production(self):
        with patch.dict(os.environ, {"MEALMITRA_MODE": "production"}):
            with patch("app.routes.donations.get_db", return_value=None), \
                 patch("app.routes.donations.check_database_connection", return_value=False), \
                 patch("app.database.connection.get_db", return_value=None), \
                 patch("app.database.connection.check_database_connection", return_value=False):
                response = client.get("/api/donations/impact-stats")
                self.assertEqual(response.status_code, 503)
                self.assertIn("temporarily unavailable", response.json().get("detail", ""))

if __name__ == "__main__":
    unittest.main()
