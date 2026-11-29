import os
import atexit
import logging
from urllib.parse import urlsplit
from typing import Optional, Any
from pymongo import MongoClient
from pymongo.errors import ConnectionFailure, ServerSelectionTimeoutError
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("mealmitra")

_CONFIG_DEFAULT = object()


def get_safe_mongodb_host(url: str) -> str:
    """
    Extracts only host and port (or cluster name/replica set hosts) from a MongoDB connection string.
    Strips usernames, passwords, auth credentials, parameters, and query strings.
    Never returns original raw URI, credentials, or parsed path as fallback.
    """
    if not url or not isinstance(url, str) or not url.strip():
        return "<unknown>"

    clean_url = url.strip()
    normalized = clean_url if "://" in clean_url else f"mongodb://{clean_url}"

    try:
        parsed = urlsplit(normalized)
        netloc = parsed.netloc
        if not netloc:
            return "<unknown>"

        # Strip userinfo: user:password@host
        host_part = netloc.rsplit("@", 1)[-1].strip()
        if not host_part:
            return "<unknown>"

        # Validate that host_part does not contain suspicious userinfo delimiters or URI parts
        if any(c in host_part for c in ("/", "?", "#", " ")):
            return "<unknown>"

        return host_part
    except Exception:
        return "<unknown>"


def validate_database_config(mode: Any = _CONFIG_DEFAULT, raw_env_db: Any = _CONFIG_DEFAULT) -> str:
    """
    Validates database configuration to enforce strict isolation between
    development/production and E2E testing environments.

    Returns the validated database name.
    Raises RuntimeError if configuration violates isolation rules.
    """
    if mode is _CONFIG_DEFAULT:
        mode = os.getenv("MEALMITRA_MODE")

    mode_str = mode.strip().lower() if mode else ""

    if raw_env_db is _CONFIG_DEFAULT:
        raw_env_db = os.getenv("DATABASE_NAME")

    if mode_str == "e2e":
        if not raw_env_db or not str(raw_env_db).strip():
            raise RuntimeError("E2E mode (MEALMITRA_MODE=e2e) requires explicit DATABASE_NAME='mealmitra_e2e'")
        cleaned_db = str(raw_env_db).strip()
        if cleaned_db != "mealmitra_e2e":
            raise RuntimeError(f"E2E mode (MEALMITRA_MODE=e2e) must use database 'mealmitra_e2e', got '{cleaned_db}'")
        return cleaned_db
    else:
        cleaned_db = str(raw_env_db).strip() if raw_env_db else "mealmitra"
        if cleaned_db == "mealmitra_e2e":
            raise RuntimeError("E2E database 'mealmitra_e2e' cannot be used outside E2E mode (MEALMITRA_MODE must be 'e2e')")
        return cleaned_db or "mealmitra"


MONGODB_URL = os.getenv("MONGODB_URL", "mongodb://localhost:27017")
DATABASE_NAME = validate_database_config()


def is_fail_fast_enabled() -> bool:
    """
    Returns True if the backend is configured to fail fast on database unavailability.
    Enforced when MEALMITRA_MODE is 'production' or FAIL_FAST_ON_DB_DISCONNECT is 'true'.
    """
    mode = os.getenv("MEALMITRA_MODE", "").strip().lower()
    fail_fast_env = os.getenv("FAIL_FAST_ON_DB_DISCONNECT", "").strip().lower()
    return mode == "production" or fail_fast_env in ("true", "1", "yes")


def check_fail_fast_db(detail: str = "Database service temporarily unavailable. Please retry shortly."):
    """
    If fail-fast mode is active (e.g. MEALMITRA_MODE=production) and MongoDB connection is unavailable,
    raises HTTPException 503 Service Unavailable instead of silently falling back to in-memory storage.
    """
    if is_fail_fast_enabled():
        if get_db() is None or not check_database_connection():
            from fastapi import HTTPException, status
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=detail
            )


def fail_fast_on_exception(e: Exception, detail: str = "Database service temporarily unavailable. Please retry shortly."):
    """
    When an active database operation fails during a request, immediately raises
    HTTPException 503 Service Unavailable rather than silently swallowing the error
    or falling back to in-memory fixtures.
    """
    from fastapi import HTTPException, status
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=detail
    )


# If module is reloaded and an unclosed client exists in globals, close it safely first
if "client" in globals() and globals()["client"] is not None:
    try:
        globals()["client"].close()
    except Exception:
        pass

client = None
db = None
is_connected = False

try:
    client = MongoClient(MONGODB_URL, serverSelectionTimeoutMS=2000)
    db = client[DATABASE_NAME]
    # Ping database to verify live connection
    client.admin.command("ping")
    is_connected = True
    logger.info("Connected to MongoDB (host: %s, database: %s)", get_safe_mongodb_host(MONGODB_URL), DATABASE_NAME)

    # Initialize database indexes
    for coll_name, index_spec, index_kwargs in [
        ("restaurants", [("location", "2dsphere")], {}),
        ("donations", [("pickupLocation", "2dsphere")], {}),
        ("donations", [("status", 1)], {}),
        ("donations", [("restaurantId", 1)], {}),
        ("donations", [("expiresAt", 1)], {}),
        ("donations", [("status", 1), ("expiresAt", 1)], {}),
        ("users", [("id", 1)], {"unique": True}),
        ("users", [("email", 1)], {"unique": True, "sparse": True}),
        ("restaurants", [("id", 1)], {"unique": True, "sparse": True}),
        ("shelters", [("id", 1)], {"unique": True, "sparse": True}),
        ("notifications", [("recipientId", 1), ("createdAt", -1)], {}),
        ("notifications", [("recipientId", 1), ("read", 1)], {})
    ]:
        try:
            db[coll_name].create_index(index_spec, **index_kwargs)
        except Exception as idx_err:
            if is_fail_fast_enabled():
                logger.error("Required database index initialization failed on %s %s: %s", coll_name, index_spec, idx_err)
                raise RuntimeError(f"Required database index initialization failed on {coll_name} {index_spec}: {idx_err}")
            else:
                logger.debug("Index notice for %s %s: %s", coll_name, index_spec, idx_err)

    # Safely verify no duplicate non-null IDs exist before creating unique index on donations.id
    try:
        pipeline = [
            {"$match": {"id": {"$ne": None, "$exists": True}}},
            {"$group": {"_id": "$id", "count": {"$sum": 1}}},
            {"$match": {"count": {"$gt": 1}}}
        ]
        donation_duplicates = list(db["donations"].aggregate(pipeline))
        if not donation_duplicates:
            db["donations"].create_index([("id", 1)], unique=True)
            logger.info("Unique index verified on donations.id.")
        else:
            logger.warning("Duplicate non-null IDs found in donations (%s); skipped unique index on donations.id.", len(donation_duplicates))
    except Exception as don_idx_err:
        logger.debug("Index notice for donations.id: %s", don_idx_err)

    # Safely verify no duplicate non-null IDs exist before creating unique index on notifications.id
    try:
        notif_pipeline = [
            {"$match": {"id": {"$ne": None, "$exists": True}}},
            {"$group": {"_id": "$id", "count": {"$sum": 1}}},
            {"$match": {"count": {"$gt": 1}}}
        ]
        notif_duplicates = list(db["notifications"].aggregate(notif_pipeline))
        if not notif_duplicates:
            db["notifications"].create_index([("id", 1)], unique=True)
            logger.info("Unique index verified on notifications.id.")
        else:
            logger.warning("Duplicate non-null IDs found in notifications (%s); skipped unique index on notifications.id.", len(notif_duplicates))
    except Exception as notif_idx_err:
        logger.debug("Index notice for notifications.id: %s", notif_idx_err)

    # Safely verify no duplicate (recipientId, idempotencyKey) pairs exist before creating unique sparse index
    try:
        idemp_pipeline = [
            {"$match": {"recipientId": {"$ne": None}, "idempotencyKey": {"$ne": None, "$exists": True}}},
            {"$group": {"_id": {"recipientId": "$recipientId", "idempotencyKey": "$idempotencyKey"}, "count": {"$sum": 1}}},
            {"$match": {"count": {"$gt": 1}}}
        ]
        idemp_duplicates = list(db["notifications"].aggregate(idemp_pipeline))
        if not idemp_duplicates:
            db["notifications"].create_index(
                [("recipientId", 1), ("idempotencyKey", 1)],
                unique=True,
                sparse=True
            )
            logger.info("Unique sparse index verified on notifications (recipientId, idempotencyKey).")
        else:
            logger.warning(
                "Duplicate (recipientId, idempotencyKey) found in notifications (%s); skipped unique index.",
                len(idemp_duplicates)
            )
    except Exception as idemp_idx_err:
        logger.debug("Index notice for notifications (recipientId, idempotencyKey): %s", idemp_idx_err)

    # Safely verify no duplicate non-null UIDs exist before creating unique sparse index on users.uid
    try:
        pipeline = [
            {"$match": {"uid": {"$ne": None, "$exists": True}}},
            {"$group": {"_id": "$uid", "count": {"$sum": 1}}},
            {"$match": {"count": {"$gt": 1}}}
        ]
        duplicates = list(db["users"].aggregate(pipeline))
        if not duplicates:
            db["users"].create_index([("uid", 1)], unique=True, sparse=True)
            logger.info("Unique sparse index verified on users.uid.")
        else:
            logger.warning("Duplicate non-null UIDs found in users (%s); skipped unique index on users.uid.", len(duplicates))
    except Exception as uid_idx_err:
        logger.debug("Index notice for users.uid: %s", uid_idx_err)

    logger.info("Indexes verified on restaurants, donations, shelters, users, and notifications.")

except (ConnectionFailure, ServerSelectionTimeoutError, Exception) as e:
    logger.warning(
        "MongoDB not reachable at host: %s, database: %s (error: %s). Operating in persistent fallback mode.",
        get_safe_mongodb_host(MONGODB_URL),
        DATABASE_NAME,
        type(e).__name__
    )
    is_connected = False
    # If client is not available or ping failed, db will be checked in operations


def check_database_connection():
    global is_connected
    if client is not None:
        try:
            client.admin.command("ping")
            is_connected = True
            return True
        except Exception:
            is_connected = False
            return False
    is_connected = False
    return False


def get_db():
    return db


def get_client():
    return client


def close_database_connection() -> None:
    """
    Safely and idempotently closes the global MongoClient connection and resets connection state.
    Safe to call multiple times, when client is None, or when client is already closed.
    """
    global client, db, is_connected
    if client is not None:
        try:
            client.close()
            logger.info("Closed MongoDB client connection.")
        except Exception as e:
            logger.warning("Error closing MongoDB client: %s", e)
        finally:
            client = None
            db = None
            is_connected = False
    else:
        is_connected = False


# Register cleanup at Python process exit for standalone test runs and scripts
atexit.register(close_database_connection)
