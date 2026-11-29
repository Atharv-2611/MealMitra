import logging
import uuid
from datetime import datetime, timezone
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo import ReturnDocument

from app.database.connection import (
    get_db,
    check_database_connection,
    check_fail_fast_db,
    fail_fast_on_exception,
    is_fail_fast_enabled
)
from app.utils.firebase_auth import get_current_firebase_user
from app.schemas.notification import (
    NotificationResponse,
    UnreadCountResponse,
    MarkAllReadResponse,
    NotificationDeleteResponse
)

logger = logging.getLogger("mealmitra.notifications")

router = APIRouter()

# In-memory fallback notifications store when MongoDB is in fallback/offline mode
_FALLBACK_NOTIFICATIONS: List[Dict[str, Any]] = []


def _get_utc_now_iso() -> str:
    """Return the current UTC time formatted as an ISO 8601 string."""
    return datetime.now(timezone.utc).isoformat()


def _sanitize_notification(doc: Dict[str, Any]) -> Dict[str, Any]:
    """
    Sanitize notification document before returning to client.
    Guarantees internal MongoDB `_id` and any cryptographic keys or PINs are stripped.
    """
    if not doc:
        return {}
    clean = dict(doc)
    clean.pop("_id", None)
    for sensitive_field in [
        "pin", "pinHmac", "pinSalt", "pinNonce",
        "pinCiphertext", "verificationCode", "pickupPin"
    ]:
        clean.pop(sensitive_field, None)
    return clean


def create_notification_document(
    recipient_id: str,
    notif_type: str,
    title: str,
    message: str,
    link: Optional[str] = None
) -> Dict[str, Any]:
    """
    Internal helper to generate a standardized notification document.
    Ensures unique IDs and UTC timestamps are created server-side.
    """
    notif_id = f"notif-{uuid.uuid4().hex[:12]}"
    now_iso = _get_utc_now_iso()
    doc = {
        "id": notif_id,
        "recipientId": recipient_id,
        "type": notif_type,
        "title": title.strip(),
        "message": message.strip(),
        "link": link.strip() if link else None,
        "read": False,
        "createdAt": now_iso
    }

    db = get_db()
    if db is not None and check_database_connection():
        try:
            db["notifications"].insert_one(dict(doc))
        except Exception as e:
            logger.error("Failed to insert notification into MongoDB: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to save notification."
            )
    else:
        check_fail_fast_db()
        if not is_fail_fast_enabled():
            _FALLBACK_NOTIFICATIONS.insert(0, dict(doc))

    return _sanitize_notification(doc)


# ==========================================
# 1. List Notifications for Current User
# ==========================================
@router.get("", response_model=List[NotificationResponse])
def list_notifications(
    limit: int = Query(20, ge=1, le=100, description="Max notifications to return"),
    skip: int = Query(0, ge=0, description="Number of notifications to skip for pagination"),
    unread_only: bool = Query(False, description="Filter only unread notifications"),
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Retrieve paginated notifications belonging exclusively to the authenticated Firebase UID.
    Ordered newest first (createdAt descending).
    """
    recipient_uid = current_user["uid"]
    query: Dict[str, Any] = {"recipientId": recipient_uid}
    if unread_only:
        query["read"] = False

    db = get_db()
    if db is not None and check_database_connection():
        try:
            cursor = (
                db["notifications"]
                .find(query)
                .sort([("createdAt", -1)])
                .skip(skip)
                .limit(limit)
            )
            return [_sanitize_notification(doc) for doc in cursor]
        except Exception as e:
            logger.error("Database error in list_notifications: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    check_fail_fast_db()
    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory fallback
    filtered = [
        d for d in _FALLBACK_NOTIFICATIONS
        if d.get("recipientId") == recipient_uid and (not unread_only or not d.get("read"))
    ]
    filtered.sort(key=lambda d: d.get("createdAt", ""), reverse=True)
    paginated = filtered[skip: skip + limit]
    return [_sanitize_notification(d) for d in paginated]


# ==========================================
# 2. Get Unread Notification Count
# ==========================================
@router.get("/unread-count", response_model=UnreadCountResponse)
def get_unread_count(
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Return count of unread notifications belonging exclusively to the authenticated user.
    """
    recipient_uid = current_user["uid"]
    query = {"recipientId": recipient_uid, "read": False}

    db = get_db()
    if db is not None and check_database_connection():
        try:
            count = db["notifications"].count_documents(query)
            return UnreadCountResponse(unreadCount=count)
        except Exception as e:
            logger.error("Database error in get_unread_count: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    check_fail_fast_db()
    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory fallback
    count = sum(
        1 for d in _FALLBACK_NOTIFICATIONS
        if d.get("recipientId") == recipient_uid and not d.get("read")
    )
    return UnreadCountResponse(unreadCount=count)


# ==========================================
# 3. Mark Single Notification as Read
# ==========================================
@router.patch("/{notification_id}/read", response_model=NotificationResponse)
def mark_notification_read(
    notification_id: str,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Mark an individual notification as read.
    Requires ownership: returns 404 if notification is missing or belongs to another user.
    """
    recipient_uid = current_user["uid"]
    query = {"id": notification_id, "recipientId": recipient_uid}

    db = get_db()
    if db is not None and check_database_connection():
        try:
            updated = db["notifications"].find_one_and_update(
                query,
                {"$set": {"read": True}},
                return_document=ReturnDocument.AFTER
            )
            if not updated:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Notification not found."
                )
            return _sanitize_notification(updated)
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Database error in mark_notification_read: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    check_fail_fast_db()
    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory fallback
    for d in _FALLBACK_NOTIFICATIONS:
        if d.get("id") == notification_id and d.get("recipientId") == recipient_uid:
            d["read"] = True
            return _sanitize_notification(d)

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Notification not found."
    )


# ==========================================
# 4. Mark All Notifications as Read
# ==========================================
@router.post("/read-all", response_model=MarkAllReadResponse)
def mark_all_notifications_read(
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Mark all unread notifications belonging to the authenticated Firebase UID as read.
    """
    recipient_uid = current_user["uid"]
    query = {"recipientId": recipient_uid, "read": False}

    db = get_db()
    if db is not None and check_database_connection():
        try:
            result = db["notifications"].update_many(query, {"$set": {"read": True}})
            return MarkAllReadResponse(modifiedCount=result.modified_count)
        except Exception as e:
            logger.error("Database error in mark_all_notifications_read: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    check_fail_fast_db()
    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory fallback
    modified_count = 0
    for d in _FALLBACK_NOTIFICATIONS:
        if d.get("recipientId") == recipient_uid and not d.get("read"):
            d["read"] = True
            modified_count += 1

    return MarkAllReadResponse(modifiedCount=modified_count)


# ==========================================
# 5. Delete Single Notification
# ==========================================
@router.delete("/{notification_id}", response_model=NotificationDeleteResponse)
def delete_notification(
    notification_id: str,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Delete a notification belonging to the authenticated user.
    Returns 404 if notification is missing or belongs to another user.
    """
    recipient_uid = current_user["uid"]
    query = {"id": notification_id, "recipientId": recipient_uid}

    db = get_db()
    if db is not None and check_database_connection():
        try:
            result = db["notifications"].delete_one(query)
            if result.deleted_count == 0:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Notification not found."
                )
            return NotificationDeleteResponse(
                success=True,
                id=notification_id,
                message="Notification deleted successfully."
            )
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Database error in delete_notification: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    check_fail_fast_db()
    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory fallback
    for i, d in enumerate(_FALLBACK_NOTIFICATIONS):
        if d.get("id") == notification_id and d.get("recipientId") == recipient_uid:
            _FALLBACK_NOTIFICATIONS.pop(i)
            return NotificationDeleteResponse(
                success=True,
                id=notification_id,
                message="Notification deleted successfully."
            )

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Notification not found."
    )
