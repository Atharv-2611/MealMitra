import sys
import unittest
from fastapi.testclient import TestClient

from app.main import app
from app.utils.firebase_auth import get_current_firebase_user
from app.database.connection import get_db, check_database_connection
from app.routes.notifications import create_notification_document, _FALLBACK_NOTIFICATIONS

client = TestClient(app)

USER_A_UID = "firebase-test-user-a-111"
USER_B_UID = "firebase-test-user-b-222"

MOCK_USER_A = {
    "uid": USER_A_UID,
    "email": "user_a@mealmitra.org",
    "name": "Shelter Officer A",
    "claims": {"role": "shelter"}
}

MOCK_USER_B = {
    "uid": USER_B_UID,
    "email": "user_b@mealmitra.org",
    "name": "Restaurant Partner B",
    "claims": {"role": "restaurant"}
}


class TestBackendNotificationSuite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = get_db()
        cls.has_db = cls.db is not None and check_database_connection()

    def setUp(self):
        # Reset dependency overrides
        app.dependency_overrides = {}

        # Clear test notifications
        if self.has_db:
            self.db["notifications"].delete_many({
                "recipientId": {"$in": [USER_A_UID, USER_B_UID]}
            })
        _FALLBACK_NOTIFICATIONS.clear()

    def tearDown(self):
        app.dependency_overrides = {}
        if self.has_db:
            self.db["notifications"].delete_many({
                "recipientId": {"$in": [USER_A_UID, USER_B_UID]}
            })
        _FALLBACK_NOTIFICATIONS.clear()

    # ----------------------------------------------------------------------
    # 1. Missing Token Returns 401
    # ----------------------------------------------------------------------
    def test_01_missing_token_returns_401(self):
        """Requests without Authorization header must be rejected with HTTP 401."""
        res_list = client.get("/api/notifications")
        self.assertEqual(res_list.status_code, 401)
        self.assertIn("Authorization header missing", res_list.json()["detail"])

        res_count = client.get("/api/notifications/unread-count")
        self.assertEqual(res_count.status_code, 401)

        res_patch = client.patch("/api/notifications/fake-id/read")
        self.assertEqual(res_patch.status_code, 401)

        res_read_all = client.post("/api/notifications/read-all")
        self.assertEqual(res_read_all.status_code, 401)

        res_del = client.delete("/api/notifications/fake-id")
        self.assertEqual(res_del.status_code, 401)

    # ----------------------------------------------------------------------
    # 2. Invalid Token Returns 401
    # ----------------------------------------------------------------------
    def test_02_invalid_token_returns_401(self):
        """Requests with malformed / invalid Bearer token must return HTTP 401."""
        headers = {"Authorization": "Bearer malformed.fake.token"}
        res = client.get("/api/notifications", headers=headers)
        self.assertEqual(res.status_code, 401)

    # ----------------------------------------------------------------------
    # 3. User A Can Retrieve Their Notifications
    # ----------------------------------------------------------------------
    def test_03_user_a_can_retrieve_their_notifications(self):
        """Authenticated User A must receive their own notifications."""
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A

        notif1 = create_notification_document(
            recipient_id=USER_A_UID,
            notif_type="food_available",
            title="Surplus Food Available",
            message="Royal Kitchen listed 40 meals in Matunga.",
            link="/shelter/browse"
        )
        notif2 = create_notification_document(
            recipient_id=USER_A_UID,
            notif_type="claim",
            title="Pickup Scheduled",
            message="Your reservation for Biryani was confirmed.",
            link="/shelter/requests"
        )

        res = client.get("/api/notifications")
        self.assertEqual(res.status_code, 200)
        items = res.json()
        self.assertIsInstance(items, list)
        self.assertEqual(len(items), 2)

        returned_ids = {n["id"] for n in items}
        self.assertIn(notif1["id"], returned_ids)
        self.assertIn(notif2["id"], returned_ids)
        for n in items:
            self.assertEqual(n["recipientId"], USER_A_UID)

    # ----------------------------------------------------------------------
    # 4. User A Cannot Retrieve User B's Notifications (Cross-Account Isolation)
    # ----------------------------------------------------------------------
    def test_04_user_a_cannot_retrieve_user_b_notifications(self):
        """User A must NEVER see User B's notifications."""
        # Create notification for User A
        notif_a = create_notification_document(
            recipient_id=USER_A_UID,
            notif_type="info",
            title="User A Secret Alert",
            message="Private alert for User A only."
        )
        # Create notification for User B
        notif_b = create_notification_document(
            recipient_id=USER_B_UID,
            notif_type="claim",
            title="User B Secret Alert",
            message="Private alert for User B only."
        )

        # Authenticate as User A
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A
        res_a = client.get("/api/notifications")
        self.assertEqual(res_a.status_code, 200)
        items_a = res_a.json()
        ids_a = [n["id"] for n in items_a]
        self.assertIn(notif_a["id"], ids_a)
        self.assertNotIn(notif_b["id"], ids_a)

        # Authenticate as User B
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_B
        res_b = client.get("/api/notifications")
        self.assertEqual(res_b.status_code, 200)
        items_b = res_b.json()
        ids_b = [n["id"] for n in items_b]
        self.assertIn(notif_b["id"], ids_b)
        self.assertNotIn(notif_a["id"], ids_b)

    # ----------------------------------------------------------------------
    # 5. Pagination Works (Limit & Skip)
    # ----------------------------------------------------------------------
    def test_05_pagination_limit_and_skip(self):
        """Pagination parameters limit and skip must correctly page results."""
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A

        for i in range(5):
            create_notification_document(
                recipient_id=USER_A_UID,
                notif_type="info",
                title=f"Notification #{i}",
                message=f"Detailed message {i}."
            )

        # Limit 2, Skip 0
        res_page1 = client.get("/api/notifications?limit=2&skip=0")
        self.assertEqual(res_page1.status_code, 200)
        items_page1 = res_page1.json()
        self.assertEqual(len(items_page1), 2)

        # Limit 2, Skip 2
        res_page2 = client.get("/api/notifications?limit=2&skip=2")
        self.assertEqual(res_page2.status_code, 200)
        items_page2 = res_page2.json()
        self.assertEqual(len(items_page2), 2)

        # Verify no overlap between page 1 and page 2
        page1_ids = {n["id"] for n in items_page1}
        page2_ids = {n["id"] for n in items_page2}
        self.assertEqual(len(page1_ids.intersection(page2_ids)), 0)

    # ----------------------------------------------------------------------
    # 6. Unread-Only Filtering Works
    # ----------------------------------------------------------------------
    def test_06_unread_only_filtering(self):
        """Filtering with unread_only=true must omit read notifications."""
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A

        notif_read = create_notification_document(
            recipient_id=USER_A_UID,
            notif_type="info",
            title="Read Alert",
            message="Already seen."
        )
        # Mark it read
        if self.has_db:
            self.db["notifications"].update_one({"id": notif_read["id"]}, {"$set": {"read": True}})
        else:
            for d in _FALLBACK_NOTIFICATIONS:
                if d.get("id") == notif_read["id"]:
                    d["read"] = True

        notif_unread = create_notification_document(
            recipient_id=USER_A_UID,
            notif_type="info",
            title="Unread Alert",
            message="Still pending."
        )

        # Query all
        res_all = client.get("/api/notifications?unread_only=false")
        self.assertEqual(len(res_all.json()), 2)

        # Query unread only
        res_unread = client.get("/api/notifications?unread_only=true")
        self.assertEqual(res_unread.status_code, 200)
        unread_items = res_unread.json()
        self.assertEqual(len(unread_items), 1)
        self.assertEqual(unread_items[0]["id"], notif_unread["id"])
        self.assertEqual(unread_items[0]["read"], False)

    # ----------------------------------------------------------------------
    # 7. Unread Count is Correct
    # ----------------------------------------------------------------------
    def test_07_unread_count_is_correct(self):
        """Unread count must accurately report count of unread notifications."""
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A

        # Initially 0
        res0 = client.get("/api/notifications/unread-count")
        self.assertEqual(res0.status_code, 200)
        self.assertEqual(res0.json(), {"unreadCount": 0})

        # Add 3 unread for User A and 2 for User B
        create_notification_document(USER_A_UID, "info", "A1", "Msg A1")
        n2 = create_notification_document(USER_A_UID, "info", "A2", "Msg A2")
        create_notification_document(USER_A_UID, "info", "A3", "Msg A3")
        create_notification_document(USER_B_UID, "info", "B1", "Msg B1")
        create_notification_document(USER_B_UID, "info", "B2", "Msg B2")

        # Check User A count
        res_a = client.get("/api/notifications/unread-count")
        self.assertEqual(res_a.status_code, 200)
        self.assertEqual(res_a.json()["unreadCount"], 3)

        # Mark 1 read for User A
        client.patch(f"/api/notifications/{n2['id']}/read")
        res_a_after = client.get("/api/notifications/unread-count")
        self.assertEqual(res_a_after.json()["unreadCount"], 2)

        # Switch to User B: must be 2
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_B
        res_b = client.get("/api/notifications/unread-count")
        self.assertEqual(res_b.json()["unreadCount"], 2)

    # ----------------------------------------------------------------------
    # 8. Mark One as Read Works for Owner
    # ----------------------------------------------------------------------
    def test_08_mark_one_as_read_works_for_owner(self):
        """Owner can mark their unread notification as read."""
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A

        notif = create_notification_document(USER_A_UID, "info", "Title", "Message")
        self.assertEqual(notif["read"], False)

        res = client.patch(f"/api/notifications/{notif['id']}/read")
        self.assertEqual(res.status_code, 200)
        updated = res.json()
        self.assertEqual(updated["id"], notif["id"])
        self.assertEqual(updated["read"], True)

    # ----------------------------------------------------------------------
    # 9. Mark One as Read Cannot Modify Another User's Notification (404)
    # ----------------------------------------------------------------------
    def test_09_mark_one_cannot_modify_foreign_notification(self):
        """User A attempting to mark User B's notification must receive HTTP 404."""
        notif_b = create_notification_document(USER_B_UID, "info", "User B Notif", "Message B")

        # Authenticate as User A
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A
        res = client.patch(f"/api/notifications/{notif_b['id']}/read")
        self.assertEqual(res.status_code, 404)
        self.assertIn("Notification not found", res.json()["detail"])

        # Verify notif_b was NOT marked read
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_B
        res_b = client.get("/api/notifications")
        b_item = next(n for n in res_b.json() if n["id"] == notif_b["id"])
        self.assertEqual(b_item["read"], False)

    # ----------------------------------------------------------------------
    # 10. Mark All as Read Affects Only the Owner
    # ----------------------------------------------------------------------
    def test_10_mark_all_as_read_affects_only_owner(self):
        """POST /api/notifications/read-all marks all unread for caller only."""
        create_notification_document(USER_A_UID, "info", "A1", "Msg A1")
        create_notification_document(USER_A_UID, "info", "A2", "Msg A2")
        notif_b = create_notification_document(USER_B_UID, "info", "B1", "Msg B1")

        # User A calls read-all
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A
        res_a = client.post("/api/notifications/read-all")
        self.assertEqual(res_a.status_code, 200)
        self.assertEqual(res_a.json()["modifiedCount"], 2)

        # User A unread count is now 0
        count_a = client.get("/api/notifications/unread-count").json()["unreadCount"]
        self.assertEqual(count_a, 0)

        # User B unread count is STILL 1
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_B
        count_b = client.get("/api/notifications/unread-count").json()["unreadCount"]
        self.assertEqual(count_b, 1)

    # ----------------------------------------------------------------------
    # 11. Delete Works for Owner
    # ----------------------------------------------------------------------
    def test_11_delete_works_for_owner(self):
        """Owner can successfully delete their notification."""
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A

        notif = create_notification_document(USER_A_UID, "info", "To Delete", "Message")
        res = client.delete(f"/api/notifications/{notif['id']}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["success"], True)
        self.assertEqual(res.json()["id"], notif["id"])

        # Subsequent GET returns 0 items
        res_get = client.get("/api/notifications")
        self.assertEqual(len(res_get.json()), 0)

    # ----------------------------------------------------------------------
    # 12. Delete Cannot Delete Another User's Notification (404)
    # ----------------------------------------------------------------------
    def test_12_delete_cannot_delete_foreign_notification(self):
        """User A attempting to delete User B's notification must receive HTTP 404."""
        notif_b = create_notification_document(USER_B_UID, "info", "B's Item", "Message")

        # User A attempts to delete
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A
        res = client.delete(f"/api/notifications/{notif_b['id']}")
        self.assertEqual(res.status_code, 404)

        # Verify notif_b still exists for User B
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_B
        res_b = client.get("/api/notifications")
        self.assertEqual(len(res_b.json()), 1)
        self.assertEqual(res_b.json()[0]["id"], notif_b["id"])

    # ----------------------------------------------------------------------
    # 13. Invalid Query Parameters are Rejected (HTTP 422)
    # ----------------------------------------------------------------------
    def test_13_invalid_query_parameters_rejected(self):
        """Query parameters exceeding bounds (limit=0, limit=101, skip=-1) must return 422."""
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A

        # limit = 0 (< 1)
        res_zero = client.get("/api/notifications?limit=0")
        self.assertEqual(res_zero.status_code, 422)

        # limit = 101 (> 100)
        res_over = client.get("/api/notifications?limit=101")
        self.assertEqual(res_over.status_code, 422)

        # skip = -1 (< 0)
        res_neg = client.get("/api/notifications?skip=-1")
        self.assertEqual(res_neg.status_code, 422)

    # ----------------------------------------------------------------------
    # 14. Notification Responses Never Expose Internal or Sensitive Fields
    # ----------------------------------------------------------------------
    def test_14_responses_never_expose_internal_or_sensitive_fields(self):
        """Responses must never leak MongoDB internal `_id` or sensitive security fields."""
        app.dependency_overrides[get_current_firebase_user] = lambda: MOCK_USER_A

        create_notification_document(USER_A_UID, "claim", "Handoff Ready", "Proceed to dock.")
        res = client.get("/api/notifications")
        self.assertEqual(res.status_code, 200)
        item = res.json()[0]

        # Verify forbidden fields
        for forbidden in ["_id", "pin", "pinHmac", "pinSalt", "pinNonce", "pinCiphertext", "verificationCode"]:
            self.assertNotIn(forbidden, item, f"Forbidden field '{forbidden}' must not be exposed in API response")

        # Verify required sanitized schema fields
        for expected in ["id", "recipientId", "type", "title", "message", "read", "createdAt"]:
            self.assertIn(expected, item, f"Expected field '{expected}' must be present in API response")


if __name__ == "__main__":
    unittest.main()
