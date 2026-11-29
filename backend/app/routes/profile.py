import logging
from datetime import datetime, timezone
from typing import Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from app.database.connection import (
    get_db,
    check_database_connection,
    check_fail_fast_db,
    fail_fast_on_exception,
    is_fail_fast_enabled
)
from app.utils.firebase_auth import get_current_firebase_user
from app.schemas.profile import ProfileLocationUpdate, UserProfile, RestaurantLocationUpdate, RestaurantProfile, PreferencesUpdate

logger = logging.getLogger("mealmitra.profile")

router = APIRouter()

# In-memory storage fallback used strictly during isolated offline tests
_FALLBACK_PROFILES: Dict[str, Dict[str, Any]] = {}


@router.get("/{user_id}", response_model=UserProfile)
def get_user_profile(
    user_id: str,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Fetch organization profile (restaurant or shelter) including configured address and geographical coordinates.
    Protected: Requires valid Firebase ID token matching user_id.
    Cross-user profile retrieval is strictly forbidden (HTTP 403).
    Nonexistent profiles return HTTP 404.
    """
    auth_uid = current_user.get("uid")
    if auth_uid != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not authorized to view another user's profile."
        )

    db = get_db()
    if db is not None and check_database_connection():
        try:
            # Check users, restaurants, or shelters collection
            doc = db["users"].find_one({"$or": [{"id": user_id}, {"uid": user_id}]})
            if not doc:
                for coll_name in ["restaurants", "shelters"]:
                    doc = db[coll_name].find_one({"id": user_id})
                    if doc:
                        break
            if doc:
                doc["_id"] = str(doc.get("_id", ""))
                return doc
        except Exception as e:
            logger.error("Database error in get_user_profile: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if not is_fail_fast_enabled() and user_id in _FALLBACK_PROFILES:
        return _FALLBACK_PROFILES[user_id]

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Profile for user '{user_id}' not found."
    )


@router.put("/{user_id}/location", response_model=UserProfile)
def update_user_location(
    user_id: str,
    payload: ProfileLocationUpdate,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Update the organization's receiving or pickup address and GeoJSON coordinates.
    GeoJSON coordinates must strictly follow [longitude, latitude] order.
    Protected: Requires valid Firebase ID token matching the profile user_id.
    """
    auth_uid = current_user.get("uid")
    if auth_uid != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not authorized to update another user's profile."
        )

    if not payload.address or not payload.address.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Address cannot be empty"
        )

    coords = payload.location.coordinates
    if len(coords) != 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="GeoJSON coordinates must be [longitude, latitude]"
        )

    lon, lat = coords[0], coords[1]
    if not (-180.0 <= lon <= 180.0) or not (-90.0 <= lat <= 90.0):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid coordinates range: longitude [-180, 180], latitude [-90, 90]"
        )

    update_fields = {
        "address": payload.address.strip(),
        "location": {
            "type": "Point",
            "coordinates": [float(lon), float(lat)]
        },
        "updatedAt": datetime.now(timezone.utc).isoformat()
    }

    if payload.organizationName:
        update_fields["organizationName"] = payload.organizationName
    if payload.name:
        update_fields["name"] = payload.name
    if payload.phone:
        update_fields["phone"] = payload.phone
    if payload.fssaiLicense is not None:
        update_fields["fssaiLicense"] = payload.fssaiLicense
    if payload.openingHours is not None:
        update_fields["openingHours"] = payload.openingHours
    if payload.ngoRegistration is not None:
        update_fields["ngoRegistration"] = payload.ngoRegistration
    if payload.beneficiaryCount is not None:
        update_fields["beneficiaryCount"] = payload.beneficiaryCount
    if payload.vehicleAvailable is not None:
        update_fields["vehicleAvailable"] = payload.vehicleAvailable
    if payload.storageFacilities is not None:
        update_fields["storageFacilities"] = payload.storageFacilities
    if payload.darpanId is not None:
        update_fields["darpanId"] = payload.darpanId
    if payload.notificationPreferences is not None:
        update_fields["notificationPreferences"] = payload.notificationPreferences

    # Explicitly guarantee 'role' is never mutable via profile updates
    update_fields.pop("role", None)

    db = get_db()
    if db is not None and check_database_connection():
        try:
            # Query existing user from DB to preserve their immutable role
            existing_user = db["users"].find_one({"$or": [{"id": user_id}, {"uid": user_id}]})
            if not existing_user:
                for coll in ["restaurants", "shelters"]:
                    existing_user = db[coll].find_one({"id": user_id})
                    if existing_user:
                        break

            if not existing_user:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Profile for user '{user_id}' not found."
                )

            stored_role = existing_user.get("role", "restaurant")
            coll_name = "shelters" if stored_role == "shelter" else "restaurants"

            # Update role-specific collection
            res_role = db[coll_name].update_one(
                {"id": user_id},
                {"$set": update_fields}
            )
            # Update unified users collection
            res_user = db["users"].update_one(
                {"$or": [{"id": user_id}, {"uid": user_id}]},
                {"$set": update_fields}
            )

            if res_role.matched_count == 0 and res_user.matched_count == 0:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Profile for user '{user_id}' not found."
                )

            saved = db["users"].find_one({"$or": [{"id": user_id}, {"uid": user_id}]}) or db[coll_name].find_one({"id": user_id})
            if saved:
                saved["_id"] = str(saved.get("_id", ""))
                if not is_fail_fast_enabled():
                    _FALLBACK_PROFILES[user_id] = saved
                return saved

            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Profile for user '{user_id}' not found."
            )
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Database error in update_user_location: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if not is_fail_fast_enabled():
        from app.routes.auth import _FALLBACK_USERS
        if user_id in _FALLBACK_PROFILES or user_id in _FALLBACK_USERS:
            target = _FALLBACK_PROFILES.get(user_id) or _FALLBACK_USERS[user_id]
            target.update(update_fields)
            _FALLBACK_PROFILES[user_id] = target
            return target
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Profile for user '{user_id}' not found."
        )

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Database service temporarily unavailable."
    )


@router.put("/{user_id}", response_model=UserProfile)
def update_full_profile(
    user_id: str,
    payload: ProfileLocationUpdate,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """Update complete profile details. Requires authentication matching the profile user_id."""
    return update_user_location(user_id, payload, current_user=current_user)


@router.put("/{user_id}/preferences")
def update_user_preferences(
    user_id: str,
    payload: PreferencesUpdate,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Update organization notification and dispatch alert preferences.
    Requires Firebase authentication matching profile user_id.
    """
    auth_uid = current_user.get("uid")
    if auth_uid != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not authorized to update another user's preferences."
        )

    db = get_db()
    if db is not None and check_database_connection():
        try:
            # First check if user exists in DB before updating preferences
            existing_user = db["users"].find_one({"$or": [{"id": user_id}, {"uid": user_id}]})
            if not existing_user:
                for coll in ["restaurants", "shelters"]:
                    existing_user = db[coll].find_one({"id": user_id})
                    if existing_user:
                        break

            if not existing_user:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Profile for user '{user_id}' not found."
                )

            update_data = {
                "notificationPreferences": payload.preferences,
                "updatedAt": datetime.now(timezone.utc).isoformat()
            }
            res_user = db["users"].update_one(
                {"$or": [{"id": user_id}, {"uid": user_id}]},
                {"$set": update_data}
            )
            res_role_count = 0
            for coll in ["restaurants", "shelters"]:
                r = db[coll].update_one(
                    {"id": user_id},
                    {"$set": update_data}
                )
                res_role_count += r.matched_count

            if res_user.matched_count == 0 and res_role_count == 0:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Profile for user '{user_id}' not found."
                )

            user_doc = db["users"].find_one({"$or": [{"id": user_id}, {"uid": user_id}]})
            if not user_doc:
                for coll in ["restaurants", "shelters"]:
                    user_doc = db[coll].find_one({"id": user_id})
                    if user_doc:
                        break
            if user_doc:
                user_doc["_id"] = str(user_doc.get("_id", ""))
                if not is_fail_fast_enabled():
                    _FALLBACK_PROFILES[user_id] = user_doc
                return {"message": "Preferences saved successfully", "preferences": payload.preferences}
            else:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Profile for user '{user_id}' not found.")
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Error saving preferences to MongoDB: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if not is_fail_fast_enabled():
        from app.routes.auth import _FALLBACK_USERS
        if user_id in _FALLBACK_PROFILES or user_id in _FALLBACK_USERS:
            _FALLBACK_PROFILES.setdefault(user_id, {"id": user_id})["notificationPreferences"] = payload.preferences
            return {"message": "Preferences saved successfully", "preferences": payload.preferences}
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Profile for user '{user_id}' not found.")

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Database service temporarily unavailable."
    )
