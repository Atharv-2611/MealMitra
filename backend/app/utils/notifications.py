"""
Reusable notification helper utilities for MealMitra donation lifecycle triggers.
Handles authoritative Firebase UID resolution, idempotency checks,
fault-tolerant insertion, and security sanitization.
"""

import logging
import uuid
from datetime import datetime, timezone
from typing import Optional, Dict, Any
from pymongo.errors import DuplicateKeyError

from app.database.connection import get_db, check_database_connection
from app.routes.notifications import _FALLBACK_NOTIFICATIONS, _sanitize_notification

logger = logging.getLogger("mealmitra.notifications.lifecycle")


def resolve_firebase_uid(
    profile_or_role_id: Optional[str],
    role: Optional[str] = None,
    db: Any = None
) -> Optional[str]:
    """
    Authoritatively resolves an organization or profile identifier
    (e.g., restaurantId, claimedBy.shelterId) to the user's authentic Firebase UID.

    Checks:
    1. MongoDB `users` collection matching `id` or `uid`.
    2. Role-specific collections (`restaurants` or `shelters`) matching `id`,
       `restaurantId`/`shelterId`, or `userId`.
    3. In-memory fallback authentication stores (`_FALLBACK_USERS`, `_FALLBACK_PROFILES`).
    4. Defaults to `profile_or_role_id` if no mapping document exists.
    """
    if not profile_or_role_id:
        return None

    if db is None:
        db = get_db()

    if db is not None and check_database_connection():
        try:
            # 1. Look up directly in users collection
            user_doc = db["users"].find_one({
                "$or": [
                    {"id": profile_or_role_id},
                    {"uid": profile_or_role_id}
                ]
            })
            if user_doc:
                if user_doc.get("id") == profile_or_role_id or user_doc.get("uid") == profile_or_role_id:
                    return user_doc.get("uid") or user_doc.get("id")

            # 2. Look up in role-specific collection
            colls_to_check = []
            if role == "restaurant":
                colls_to_check = ["restaurants"]
            elif role == "shelter":
                colls_to_check = ["shelters"]
            else:
                colls_to_check = ["restaurants", "shelters"]

            for coll_name in colls_to_check:
                coll_doc = db[coll_name].find_one({
                    "$or": [
                        {"id": profile_or_role_id},
                        {"uid": profile_or_role_id},
                        {"restaurantId": profile_or_role_id},
                        {"shelterId": profile_or_role_id},
                        {"userId": profile_or_role_id}
                    ]
                })
                if coll_doc and any(
                    coll_doc.get(k) == profile_or_role_id
                    for k in ["id", "uid", "restaurantId", "shelterId", "userId"]
                ):
                    if coll_doc.get("uid"):
                        return coll_doc["uid"]
                    if coll_doc.get("userId"):
                        # Resolve user UID from users collection
                        linked = db["users"].find_one({
                            "$or": [
                                {"id": coll_doc["userId"]},
                                {"uid": coll_doc["userId"]}
                            ]
                        })
                        if linked and (linked.get("id") == coll_doc["userId"] or linked.get("uid") == coll_doc["userId"]):
                            return linked.get("uid") or linked.get("id")
                        return coll_doc["userId"]
                    return coll_doc.get("id")
        except Exception as err:
            logger.warning("Error resolving Firebase UID from DB for %s: %s", profile_or_role_id, err)

    # 3. Check in-memory fallback users (app.routes.auth)
    try:
        from app.routes.auth import _FALLBACK_USERS
        if profile_or_role_id in _FALLBACK_USERS:
            u = _FALLBACK_USERS[profile_or_role_id]
            return u.get("uid") or u.get("id")
        for u in _FALLBACK_USERS.values():
            if u.get("id") == profile_or_role_id or u.get("uid") == profile_or_role_id:
                return u.get("uid") or u.get("id")
    except Exception:
        pass

    # 4. Check in-memory fallback profiles (app.routes.profile)
    try:
        from app.routes.profile import _FALLBACK_PROFILES
        if profile_or_role_id in _FALLBACK_PROFILES:
            p = _FALLBACK_PROFILES[profile_or_role_id]
            return p.get("uid") or p.get("id")
    except Exception:
        pass

    # 5. Default fallback
    return profile_or_role_id


def create_lifecycle_notification(
    recipient_uid: Optional[str],
    actor_uid: Optional[str],
    notif_type: str,
    title: str,
    message: str,
    link: Optional[str] = None,
    donation_id: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    db: Any = None
) -> Optional[Dict[str, Any]]:
    """
    Safely creates a persistent notification for a lifecycle transaction.

    Guarantees:
    - Never notifies the actor for their own action (`recipient_uid != actor_uid`).
    - Strips all cryptographic secrets, PINs, salts, nonces, and ciphertexts.
    - Idempotent: suppresses duplicates for the same (recipientId, idempotencyKey).
    - Concurrency-safe: handles DuplicateKeyError gracefully.
    - Fault-tolerant: database or network errors are logged and will not raise or abort.
    """
    if not recipient_uid:
        return None

    # Guard: do not notify actor for their own action
    if actor_uid and recipient_uid == actor_uid:
        logger.debug("Suppressing self-notification for actor_uid %s", actor_uid)
        return None

    try:
        if db is None:
            db = get_db()

        has_db = (db is not None and check_database_connection())

        # Determine effective transition-specific idempotency key
        effective_key = idempotency_key
        if not effective_key and donation_id:
            # Fallback default for terminal events if no explicit key was provided
            if notif_type in ("pickup_verified", "donation_cancelled", "donation_expired"):
                effective_key = f"{donation_id}:{notif_type}"

        # Idempotency check: avoid duplicate notifications for repeated lifecycle events
        if effective_key:
            if has_db:
                existing = db["notifications"].find_one({
                    "recipientId": recipient_uid,
                    "idempotencyKey": effective_key
                })
                if existing:
                    logger.info(
                        "Idempotency: notification already exists for recipient %s, key %s",
                        recipient_uid, effective_key
                    )
                    return _sanitize_notification(existing)
            else:
                for item in _FALLBACK_NOTIFICATIONS:
                    if (
                        item.get("recipientId") == recipient_uid
                        and item.get("idempotencyKey") == effective_key
                    ):
                        logger.info(
                            "Idempotency: fallback notification already exists for recipient %s, key %s",
                            recipient_uid, effective_key
                        )
                        return _sanitize_notification(item)

        notif_id = f"notif-{uuid.uuid4().hex[:12]}"
        now_iso = datetime.now(timezone.utc).isoformat()

        doc: Dict[str, Any] = {
            "id": notif_id,
            "recipientId": recipient_uid,
            "type": notif_type,
            "title": title.strip()[:120],
            "message": message.strip()[:500],
            "link": link.strip() if link else None,
            "read": False,
            "createdAt": now_iso
        }
        if donation_id:
            doc["donationId"] = donation_id
        if effective_key:
            doc["idempotencyKey"] = effective_key

        if has_db:
            try:
                db["notifications"].insert_one(dict(doc))
            except DuplicateKeyError as dup_err:
                logger.info(
                    "DuplicateKeyError for notification (recipient=%s, key=%s). Re-fetching existing: %s",
                    recipient_uid, effective_key, dup_err
                )
                if effective_key:
                    existing = db["notifications"].find_one({
                        "recipientId": recipient_uid,
                        "idempotencyKey": effective_key
                    })
                    if existing:
                        return _sanitize_notification(existing)
                cur_by_id = db["notifications"].find_one({"id": notif_id})
                if cur_by_id:
                    return _sanitize_notification(cur_by_id)
                return _sanitize_notification(doc)
        else:
            _FALLBACK_NOTIFICATIONS.insert(0, dict(doc))

        logger.info(
            "Created lifecycle notification %s (type=%s, recipient=%s, donation=%s, key=%s)",
            notif_id, notif_type, recipient_uid, donation_id, effective_key
        )
        return _sanitize_notification(doc)

    except Exception as exc:
        logger.error(
            "Failed to create lifecycle notification (recipient=%s, type=%s, donation=%s): %s",
            recipient_uid, notif_type, donation_id, exc
        )
        return None
