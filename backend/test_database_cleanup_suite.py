import os
import sys
import asyncio
import unittest
from unittest.mock import patch, MagicMock

# Ensure backend root is on sys.path
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

import app.database.connection as conn
from app.database.connection import (
    close_database_connection,
    check_database_connection,
    get_client,
    get_db
)
from app.main import app, lifespan


class TestDatabaseCleanupSuite(unittest.TestCase):
    """
    Focused unit tests verifying safe, idempotent MongoDB client cleanup,
    FastAPI lifespan integration, repeated call safety, and missing client handling.
    """

    def setUp(self):
        # Preserve active connection state before each test
        self._orig_client = conn.client
        self._orig_db = conn.db
        self._orig_connected = conn.is_connected

    def tearDown(self):
        # Always restore active connection state after each test
        conn.client = self._orig_client
        conn.db = self._orig_db
        conn.is_connected = self._orig_connected

    def test_01_close_database_connection_closes_client_and_resets_state(self):
        """close_database_connection() closes an active MongoClient and sets globals to None/False."""
        mock_client = MagicMock()
        mock_db = MagicMock()
        conn.client = mock_client
        conn.db = mock_db
        conn.is_connected = True

        close_database_connection()

        mock_client.close.assert_called_once()
        self.assertIsNone(conn.client)
        self.assertIsNone(conn.db)
        self.assertFalse(conn.is_connected)
        self.assertIsNone(get_client())
        self.assertIsNone(get_db())
        self.assertFalse(check_database_connection())

    def test_02_close_database_connection_idempotent_repeated_calls(self):
        """Calling close_database_connection() multiple times is safe and closes client exactly once."""
        mock_client = MagicMock()
        conn.client = mock_client
        conn.db = MagicMock()
        conn.is_connected = True

        # First call closes client
        close_database_connection()
        self.assertEqual(mock_client.close.call_count, 1)

        # Subsequent repeated calls are safe no-ops
        close_database_connection()
        close_database_connection()
        self.assertEqual(mock_client.close.call_count, 1)
        self.assertIsNone(conn.client)
        self.assertFalse(conn.is_connected)

    def test_03_close_database_connection_safe_when_client_is_none(self):
        """close_database_connection() is safe when client is None (already closed or never initialized)."""
        conn.client = None
        conn.db = None
        conn.is_connected = False

        # Must not raise any error
        close_database_connection()
        self.assertIsNone(conn.client)
        self.assertIsNone(conn.db)
        self.assertFalse(conn.is_connected)
        self.assertFalse(check_database_connection())

    def test_04_close_database_connection_handles_exception_during_close(self):
        """Exceptions raised during client.close() are caught safely and state is still cleaned up."""
        mock_client = MagicMock()
        mock_client.close.side_effect = Exception("Simulated socket/network failure during close")
        conn.client = mock_client
        conn.db = MagicMock()
        conn.is_connected = True

        # Must not propagate the exception
        close_database_connection()

        self.assertIsNone(conn.client)
        self.assertIsNone(conn.db)
        self.assertFalse(conn.is_connected)

    def test_05_lifespan_calls_cleanup_on_normal_shutdown(self):
        """FastAPI lifespan shutdown executes close_database_connection()."""
        with patch("app.main.close_database_connection") as mock_cleanup:
            async def run():
                async with lifespan(app):
                    pass

            asyncio.run(run())
            mock_cleanup.assert_called_once()

    def test_06_lifespan_calls_cleanup_on_startup_failure(self):
        """FastAPI lifespan executes close_database_connection() via try/finally even if startup fails."""
        with patch("app.main.get_encryption_key", side_effect=RuntimeError("Key validation failure")):
            with patch("app.main.close_database_connection") as mock_cleanup:
                async def run_failing_lifespan():
                    async with lifespan(app):
                        pass

                with self.assertRaises(RuntimeError):
                    asyncio.run(run_failing_lifespan())

                # Cleanup must have been invoked via finally block
                mock_cleanup.assert_called_once()


if __name__ == "__main__":
    unittest.main()
