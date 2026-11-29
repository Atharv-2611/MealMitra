import logging
from datetime import datetime, timezone
from typing import Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.errors import DuplicateKeyError, OperationFailure

from app.database.connection import (
    get_db,
    get_client,
    check_database_connection,
    check_fail_fast_db,
    fail_fast_on_exception,
    is_fail_fast_enabled
)
from app.utils.firebase_auth import get_current_firebase_user
from app.schemas.auth import UserRegisterRequest, UserProfileResponse

logger = logging.getLogger("mealmitra.auth_route")

router = APIRouter()

# In-memory user store for fallback mode when database is offline
_FALLBACK_USERS: Dict[str, Dict[str, Any]] = {}


@router.post("/register", response_model=UserProfileResponse, status_code=status.HTTP_201_CREATED)
def register_user(
    payload: UserRegisterRequest,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Register a new MealMitra profile following Firebase Authentication.
    Validates the Firebase ID token, validates role strictly ('restaurant' | 'shelter'),
    checks for duplicate registrations, and creates records in both 'users' and role-specific collections.
    """
    uid = current_user["uid"]
    email = current_user.get("email")
    normalized_email = email.strip().lower() if email else f"{uid}@firebase.user"

    now_iso = datetime.now(timezone.utc).isoformat()

    # Assemble unified profile document matching existing MongoDB schema conventions
    user_doc = {
        "id": uid,
        "uid": uid,
        "email": normalized_email,
        "role": payload.role,
        "name": payload.name.strip(),
        "organizationName": payload.organizationName.strip(),
        "phone": payload.phone.strip(),
        "address": payload.address.strip(),
        "location": None,
        "createdAt": now_iso
    }

    if payload.role == "restaurant":
        user_doc["fssaiLicense"] = payload.fssaiLicense.strip() if payload.fssaiLicense else None
        user_doc["openingHours"] = "09:00 AM - 10:00 PM"
    else:
        user_doc["ngoRegistration"] = payload.ngoRegistration.strip() if payload.ngoRegistration else None
        user_doc["beneficiaryCount"] = payload.beneficiaryCount.strip() if payload.beneficiaryCount else None
        user_doc["darpanId"] = payload.ngoRegistration.strip() if payload.ngoRegistration else None

    db = get_db()
    client = get_client()

    if db is not None and check_database_connection():
        # 1. Duplicate Registration Check
        try:
            existing_user = db["users"].find_one({
                "$or": [
                    {"id": uid},
                    {"uid": uid},
                    {"email": normalized_email}
                ]
            })
        except Exception as e:
            logger.error("Database error during duplicate check: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable while checking account existence."
            )

        if existing_user:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"An account with this Firebase UID or email ({normalized_email}) is already registered."
            )

        role_coll = "restaurants" if payload.role == "restaurant" else "shelters"
        inserted_transactionally = False

        # 2. Multi-collection transaction attempt if supported by MongoDB replica set
        if client is not None:
            try:
                with client.start_session() as session:
                    with session.start_transaction():
                        doc_to_insert = dict(user_doc)
                        db["users"].insert_one(doc_to_insert, session=session)
                        db[role_coll].insert_one(dict(user_doc), session=session)
                        inserted_transactionally = True
                        logger.info("Successfully registered user %s via MongoDB transaction", uid)
            except DuplicateKeyError as dup_err:
                # Duplicate key must be raised immediately as HTTP 409 Conflict, never retried
                logger.warning("DuplicateKeyError encountered in transaction for user %s: %s", uid, dup_err)
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"An account with this Firebase UID or email ({normalized_email}) is already registered."
                )
            except (OperationFailure, Exception) as txn_err:
                # Verify if transaction failure was caused by duplicate key constraint (code 11000)
                if (
                    isinstance(txn_err, DuplicateKeyError)
                    or getattr(txn_err, "code", None) == 11000
                    or "duplicate key" in str(txn_err).lower()
                ):
                    logger.warning("Duplicate key detected in transaction error for user %s: %s", uid, txn_err)
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=f"An account with this Firebase UID or email ({normalized_email}) is already registered."
                    )
                # Only proceed to sequential write if transactions are genuinely unsupported by the MongoDB server
                logger.info("MongoDB transactions genuinely unsupported or unavailable (%s). Using safe sequential write.", txn_err)
                inserted_transactionally = False

        # 3. Safe sequential insertion with compensating rollback fallback
        if not inserted_transactionally:
            try:
                db["users"].insert_one(dict(user_doc))
            except DuplicateKeyError:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Account with email {normalized_email} or UID already registered."
                )
            except Exception as e:
                logger.error("Failed to insert into users collection: %s", e)
                fail_fast_on_exception(e)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Database error while saving user profile."
                )

            # Insert into role-specific collection (restaurants / shelters)
            try:
                db[role_coll].insert_one(dict(user_doc))
                logger.info("Successfully registered user %s in %s collection", uid, role_coll)
            except DuplicateKeyError:
                try:
                    db["users"].delete_one({"id": uid})
                    logger.info("Compensating rollback deleted record from users following duplicate in %s", role_coll)
                except Exception as rollback_err:
                    logger.critical("Rollback failure: could not delete orphaned user %s: %s", uid, rollback_err)
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"A profile in {role_coll} already exists for this account."
                )
            except Exception as role_err:
                logger.error("Failed to insert into %s: %s. Initiating compensating rollback.", role_coll, role_err)
                # Compensating rollback: delete the user record created in Step 1
                try:
                    db["users"].delete_one({"id": uid})
                    logger.info("Compensating rollback deleted orphaned record from users collection for uid %s", uid)
                except Exception as rollback_err:
                    logger.critical(
                        "Rollback failure: could not delete orphaned user %s from users: %s. System may have partial record.",
                        uid, rollback_err
                    )
                fail_fast_on_exception(role_err)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Registration partially failed. A compensating rollback was executed."
                )

        # Clean document for response
        if "_id" in user_doc:
            del user_doc["_id"]
        if not is_fail_fast_enabled():
            _FALLBACK_USERS[uid] = dict(user_doc)
        return user_doc

    # In-memory Fallback Mode
    check_fail_fast_db()
    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable. Please retry shortly."
        )

    if uid in _FALLBACK_USERS or any(u.get("email") == normalized_email for u in _FALLBACK_USERS.values()):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An account with this Firebase UID or email ({normalized_email}) is already registered."
        )

    _FALLBACK_USERS[uid] = dict(user_doc)
    return user_doc


@router.get("/me", response_model=UserProfileResponse)
def get_current_user_profile(
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Retrieve the MealMitra profile for the authenticated Firebase user.
    If the user has authenticated with Firebase (e.g. Google Sign-In) but has not yet
    completed MealMitra profile registration, returns HTTP 404 with a structured payload:
    {"code": "USER_NOT_REGISTERED", "needs_registration": true}.
    """
    uid = current_user["uid"]
    email = current_user.get("email")
    normalized_email = email.strip().lower() if email else None

    db = get_db()
    if db is not None and check_database_connection():
        try:
            # Query users collection by id or uid, or fallback to email
            query = {"$or": [{"id": uid}, {"uid": uid}]}
            if normalized_email:
                query["$or"].append({"email": normalized_email})

            doc = db["users"].find_one(query)
            if doc:
                doc["_id"] = str(doc.get("_id", ""))
                # Ensure uid is present
                if "uid" not in doc:
                    doc["uid"] = doc.get("id", uid)
                return doc
        except Exception as e:
            logger.error("Error querying user profile from MongoDB: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    # Fail fast if production or explicitly configured
    check_fail_fast_db()

    # Check fallback in-memory registry strictly in offline test mode
    if not is_fail_fast_enabled():
        if uid in _FALLBACK_USERS:
            return _FALLBACK_USERS[uid]
        if normalized_email:
            for u in _FALLBACK_USERS.values():
                if u.get("email") == normalized_email:
                    return u

    # Standardized response reliably recognized by frontend
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={
            "code": "USER_NOT_REGISTERED",
            "message": "Authenticated with Firebase but MealMitra profile is not yet registered.",
            "uid": uid,
            "email": email,
            "needs_registration": True
        }
    )
