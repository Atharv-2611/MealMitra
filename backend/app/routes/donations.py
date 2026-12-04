import copy
import math
import uuid
import logging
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
from app.utils.firebase_auth import get_current_firebase_user, get_optional_firebase_user
from app.utils.crypto import (
    generate_pickup_pin,
    compute_pin_hmac,
    verify_pin_hmac,
    encrypt_pin_gcm,
    decrypt_pin_gcm
)
from app.schemas.donation import (
    DonationCreate,
    DonationResponse,
    DonationClaimRequest,
    DonationClaimResponse,
    PickupVerifyRequest,
    DonationCancelRequest,
    PickupPinResponse
)
from app.utils.notifications import resolve_firebase_uid, create_lifecycle_notification

logger = logging.getLogger("mealmitra.donations")

router = APIRouter()

# In-memory fallback fixture list strictly used for isolated testing
_FALLBACK_DONATIONS: List[Dict[str, Any]] = []


def _get_utc_now_iso() -> str:
    """Returns current UTC timestamp in ISO 8601 format ending with Z."""
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _is_donor_restaurant(
    doc: Dict[str, Any],
    caller_uid: Optional[str],
    user_profile: Optional[Dict[str, Any]] = None,
    db: Any = None
) -> bool:
    """
    Authoritatively checks if the caller is the donor restaurant that owns the donation.
    Accounts for Firebase UID, profile ID, restaurantId, and database-resolved UIDs.
    """
    if not caller_uid or not doc:
        return False
    rest_id = doc.get("restaurantId")
    if not rest_id:
        return False
    if rest_id == caller_uid:
        return True
    if user_profile:
        for k in ("id", "uid", "restaurantId", "userId"):
            val = user_profile.get(k)
            if val and val == rest_id:
                return True
    if db is not None:
        try:
            resolved_uid = resolve_firebase_uid(rest_id, role="restaurant", db=db)
            if resolved_uid and resolved_uid == caller_uid:
                return True
        except Exception:
            pass
    return False


def _is_claiming_shelter(
    doc: Dict[str, Any],
    caller_uid: Optional[str],
    user_profile: Optional[Dict[str, Any]] = None,
    db: Any = None
) -> bool:
    """
    Authoritatively checks if the caller is the shelter that reserved/claimed the donation.
    Accounts for Firebase UID, profile ID, shelterId, and database-resolved UIDs.
    """
    if not caller_uid or not doc:
        return False
    claimed_by = doc.get("claimedBy")
    if not claimed_by or not isinstance(claimed_by, dict):
        return False
    shelter_id = claimed_by.get("shelterId")
    if not shelter_id:
        return False
    if shelter_id == caller_uid:
        return True
    if user_profile:
        for k in ("id", "uid", "shelterId", "userId"):
            val = user_profile.get(k)
            if val and val == shelter_id:
                return True
    if db is not None:
        try:
            resolved_uid = resolve_firebase_uid(shelter_id, role="shelter", db=db)
            if resolved_uid and resolved_uid == caller_uid:
                return True
        except Exception:
            pass
    return False


def _sanitize_donation(
    doc: Dict[str, Any],
    caller_uid: Optional[str] = None,
    user_profile: Optional[Dict[str, Any]] = None,
    is_donor: bool = False,
    is_claimant: bool = False,
    db: Any = None
) -> Dict[str, Any]:
    """
    Strips internal cryptographic hashes, salts, nonces, ciphertexts,
    and attempt counters from donation documents before returning them in API responses.
    Preserves claimant contact details for the owning restaurant and claiming shelter,
    while strictly masking them for public or unrelated viewers.
    """
    clean = dict(doc)
    if "_id" in clean:
        clean["_id"] = str(clean["_id"])

    # Strictly strip all internal security fields
    for internal_field in [
        "pinHmac",
        "pinSalt",
        "pinNonce",
        "pinCiphertext",
        "pinFailedAttempts",
        "maxPinAttempts",
        "pinVerified",
        "verificationCode",
        "pickupPin",
        "pin",
        # Legacy fields if present in older documents
        "pinHash",
        "claimantPinCipher",
        "claimSessionId"
    ]:
        clean.pop(internal_field, None)

    # For public or non-owner viewers, sanitize private contact details from claimedBy subdocument
    if clean.get("claimedBy"):
        if not is_donor and not is_claimant and caller_uid:
            is_donor = _is_donor_restaurant(clean, caller_uid, user_profile, db=db)
            is_claimant = _is_claiming_shelter(clean, caller_uid, user_profile, db=db)

        if not is_donor and not is_claimant:
            safe_claim = dict(clean["claimedBy"])
            safe_claim.pop("contactPhone", None)
            safe_claim.pop("notes", None)
            clean["claimedBy"] = safe_claim

    return clean


def _parse_iso_datetime(dt_str: str) -> datetime:
    """Safely parses an ISO datetime string into an aware UTC datetime object."""
    try:
        clean = dt_str.replace("Z", "+00:00")
        dt = datetime.fromisoformat(clean)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid datetime format: '{dt_str}'. Expected ISO 8601 string."
        )


def _get_user_profile(user_uid: str) -> Dict[str, Any]:
    """
    Retrieves the registered user profile from the MongoDB 'users' collection.
    Raises HTTPException(403) if user is not registered.
    """
    db = get_db()
    if db is not None and check_database_connection():
        try:
            profile = db["users"].find_one({
                "$or": [
                    {"id": user_uid},
                    {"uid": user_uid}
                ]
            })
            if not profile:
                for coll in ["restaurants", "shelters"]:
                    profile = db[coll].find_one({"id": user_uid})
                    if profile:
                        break
            if profile:
                return profile
        except Exception as e:
            logger.error("Database error in _get_user_profile: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    check_fail_fast_db()

    # Fallback lookup in memory
    from app.routes.auth import _FALLBACK_USERS
    if not is_fail_fast_enabled() and user_uid in _FALLBACK_USERS:
        return _FALLBACK_USERS[user_uid]

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="MealMitra user profile not registered. Please complete registration first."
    )


def _haversine_distance_meters(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    """Calculates great-circle distance between two points in meters."""
    r = 6371000.0  # Earth radius in meters
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    a = (math.sin(delta_phi / 2.0) ** 2 +
         math.cos(phi1) * math.cos(phi2) * (math.sin(delta_lambda / 2.0) ** 2))
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return r * c


# ==========================================
# 1. Secure Donation Creation
# ==========================================
@router.post("", response_model=DonationResponse, status_code=status.HTTP_201_CREATED)
def create_donation(
    payload: DonationCreate,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Publish a new surplus food donation.
    Requires Firebase authentication and role 'restaurant'.
    Derives restaurant identity strictly from the authenticated user profile.
    """
    user_profile = _get_user_profile(current_user["uid"])

    if user_profile.get("role") != "restaurant":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only users with role 'restaurant' can list surplus food donations."
        )

    # Validate location configuration
    if not payload.pickupAddress or not payload.pickupAddress.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your restaurant pickup location is not configured. Please add your restaurant address in your Profile before publishing a donation."
        )

    coords = payload.pickupLocation.coordinates
    if len(coords) != 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pickup coordinates must be [longitude, latitude]."
        )

    lon, lat = coords[0], coords[1]
    if not (-180.0 <= lon <= 180.0) or not (-90.0 <= lat <= 90.0):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid coordinates range: longitude [-180, 180], latitude [-90, 90]."
        )

    # Validate preparedAt and expiresAt
    now_utc = datetime.now(timezone.utc)
    prepared_dt = _parse_iso_datetime(payload.preparedAt)
    expires_dt = _parse_iso_datetime(payload.expiresAt)

    if expires_dt <= now_utc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Expiry time must be later than the current time."
        )

    if expires_dt <= prepared_dt:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Expiry time must be later than preparation time."
        )

    # Derive immutable restaurant ownership strictly from authenticated MongoDB profile
    restaurant_id = str(user_profile.get("id") or current_user["uid"])
    restaurant_name = str(user_profile.get("organizationName") or user_profile.get("name") or "Restaurant Partner")

    donation_id = f"DON-2026-{uuid.uuid4().hex[:6].upper()}"
    now_iso = _get_utc_now_iso()

    doc: Dict[str, Any] = {
        "id": donation_id,
        "foodName": payload.foodName.strip(),
        "category": payload.category,
        "dietary": payload.dietary or "Vegetarian",
        "quantity": float(payload.quantity),
        "unit": payload.unit or "meals",
        "description": payload.description or "",
        "preparedAt": payload.preparedAt,
        "expiresAt": payload.expiresAt,
        "pickupAddress": payload.pickupAddress.strip(),
        "pickupLocation": {
            "type": "Point",
            "coordinates": [float(lon), float(lat)]
        },
        "pickupInstructions": payload.pickupInstructions or "",
        "freshnessDeclaration": payload.freshnessDeclaration,
        "restaurantId": restaurant_id,
        "restaurantName": restaurant_name,
        "status": "available",
        "claimedBy": None,
        "claimedAt": None,
        "completedAt": None,
        "cancellationReason": None,
        "createdAt": now_iso
    }

    db = get_db()
    if db is not None and check_database_connection():
        try:
            db["donations"].insert_one(dict(doc))
            return _sanitize_donation(doc)
        except Exception as e:
            logger.error("Failed to insert donation into MongoDB: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Database error while publishing donation."
            )
    else:
        check_fail_fast_db()

    if not is_fail_fast_enabled():
        _FALLBACK_DONATIONS.insert(0, doc)
        return _sanitize_donation(doc)

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Database service temporarily unavailable."
    )


# ==========================================
# 2. Nearby Donation Search
# ==========================================
@router.get("/nearby", response_model=List[DonationResponse])
def get_nearby_donations(
    latitude: float = Query(..., ge=-90.0, le=90.0, description="Latitude (-90 to 90)"),
    longitude: float = Query(..., ge=-180.0, le=180.0, description="Longitude (-180 to 180)"),
    radius_km: float = Query(default=10.0, gt=0.0, le=100.0, description="Search radius in kilometers (max 100)")
):
    """
    Search available surplus food donations within a geospatial radius.
    Utilizes MongoDB 2dsphere index on pickupLocation.
    Excludes expired and non-available donations.
    """
    max_meters = radius_km * 1000.0
    now_iso = _get_utc_now_iso()

    db = get_db()
    if db is not None and check_database_connection():
        try:
            query = {
                "status": "available",
                "expiresAt": {"$gt": now_iso},
                "pickupLocation": {
                    "$nearSphere": {
                        "$geometry": {
                            "type": "Point",
                            "coordinates": [longitude, latitude]  # RFC 7946 GeoJSON [lon, lat]
                        },
                        "$maxDistance": max_meters
                    }
                }
            }
            cursor = db["donations"].find(query).limit(50)
            results = [_sanitize_donation(d) for d in cursor]
            return results
        except Exception as e:
            logger.error("MongoDB nearby search error: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory Haversine fallback calculation
    nearby_results = []
    for d in _FALLBACK_DONATIONS:
        if d.get("status") == "available" and d.get("expiresAt", "") > now_iso:
            coords = d.get("pickupLocation", {}).get("coordinates", [])
            if len(coords) == 2:
                d_lon, d_lat = coords[0], coords[1]
                dist = _haversine_distance_meters(longitude, latitude, d_lon, d_lat)
                if dist <= max_meters:
                    nearby_results.append(_sanitize_donation(d))

    return nearby_results


# ==========================================
# 3. Secure Donation Listing and Retrieval
# ==========================================
@router.get("", response_model=List[DonationResponse])
def list_donations(
    restaurant_id: Optional[str] = Query(None, description="Filter by restaurant ID"),
    status_filter: Optional[str] = Query(None, description="Filter by status (e.g. available, claimed, picked_up)"),
    category: Optional[str] = Query(None, description="Filter by category"),
    dietary: Optional[str] = Query(None, description="Filter by dietary standard"),
    auth_user: Optional[Dict[str, Any]] = Depends(get_optional_firebase_user)
):
    """
    List food donations with strict tenant isolation and role-based authorization.
    - Public visitors & shelters can browse available, unexpired donations only.
    - Authenticated shelters requesting private statuses or manipulating parameters receive HTTP 403.
    - Authenticated restaurants can view and manage their own donations across statuses.
    - Restaurants are strictly forbidden from viewing another restaurant's donations (HTTP 403).
    - Unauthenticated callers cannot query private management statuses (HTTP 401).
    - Cryptographic PIN hashes, salts, and nonces are never exposed.
    """
    now_iso = _get_utc_now_iso()
    caller_uid = auth_user.get("uid") if auth_user else None
    caller_profile = None
    caller_role = None
    caller_rest_id = None

    if caller_uid:
        try:
            caller_profile = _get_user_profile(caller_uid)
            caller_role = caller_profile.get("role")
            if caller_role == "restaurant":
                caller_rest_id = str(caller_profile.get("id") or caller_uid)
        except HTTPException as http_err:
            if http_err.status_code == status.HTTP_503_SERVICE_UNAVAILABLE:
                raise
            # If 403 (unregistered profile), user is treated as unauthenticated public
            caller_profile = None
            caller_role = None

    db = get_db()

    # Enforce role-based tenant isolation rules:
    if caller_role == "restaurant":
        # Authenticated Restaurant:
        # Can access all statuses belonging to its own restaurant.
        # Cannot access another restaurant's records.
        if restaurant_id and restaurant_id != caller_rest_id and restaurant_id != caller_uid:
            if not _is_donor_restaurant({"restaurantId": restaurant_id}, caller_uid, caller_profile, db=db):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Forbidden: You are not authorized to view or manage another restaurant's donations."
                )

        target_rest_id = caller_rest_id
        effective_status = status_filter if status_filter else "all"
    elif caller_role == "shelter":
        # Authenticated Shelter:
        # Can only browse available, unexpired donations through the general listing endpoint.
        # Cannot request private statuses (claimed, picked_up, cancelled, all).
        if status_filter and status_filter != "available":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Forbidden: Shelters can only browse available donations through the general listing endpoint."
            )
        effective_status = "available"
        target_rest_id = restaurant_id  # Allowed to filter available donations by restaurant
    else:
        # Unauthenticated / unregistered:
        # Can only browse available, unexpired donations.
        if status_filter and status_filter != "available":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required to view non-public donation management records."
            )
        effective_status = "available"
        target_rest_id = restaurant_id  # Allowed to filter available donations by restaurant

    if db is not None and check_database_connection():
        try:
            query: Dict[str, Any] = {}
            if target_rest_id:
                query["restaurantId"] = target_rest_id
            if category:
                query["category"] = category
            if dietary:
                query["dietary"] = dietary

            if effective_status == "available":
                query["status"] = "available"
                query["expiresAt"] = {"$gt": now_iso}
            elif effective_status and effective_status != "all":
                query["status"] = effective_status

            cursor = db["donations"].find(query).sort("createdAt", -1).limit(100)
            results = []
            for item in cursor:
                # If item is marked available but expired, update or hide from available
                if item.get("status") == "available" and item.get("expiresAt", "") <= now_iso:
                    if effective_status == "available":
                        continue
                    item["status"] = "expired"
                results.append(_sanitize_donation(item, caller_uid=caller_uid, user_profile=caller_profile, db=db))
            return results
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Database error in list_donations: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory fallback
    res = []
    for d in _FALLBACK_DONATIONS:
        if target_rest_id and d.get("restaurantId") != target_rest_id:
            continue
        if category and d.get("category") != category:
            continue
        if dietary and d.get("dietary") != dietary:
            continue

        item = dict(d)
        if item.get("status") == "available" and item.get("expiresAt", "") <= now_iso:
            if effective_status == "available":
                continue
            item["status"] = "expired"
        elif effective_status and effective_status != "all" and item.get("status") != effective_status:
            continue

        res.append(_sanitize_donation(item, caller_uid=caller_uid, user_profile=caller_profile))
    return res


@router.get("/impact-stats")
def get_public_impact_stats():
    """
    Public platform impact metrics genuinely aggregated from database records.
    Counts completed ('picked_up') donations for impact calculations.
    Returns 0 when the platform has no data.
    """
    now_iso = _get_utc_now_iso()
    db = get_db()
    if db is not None and check_database_connection():
        try:
            # 1. Sum meals and count for completed ('picked_up') donations only
            pipeline = [
                {"$match": {"status": "picked_up"}},
                {"$group": {"_id": None, "totalMeals": {"$sum": "$quantity"}, "count": {"$sum": 1}}}
            ]
            res = list(db["donations"].aggregate(pipeline))
            meals_saved = int(res[0]["totalMeals"]) if res else 0
            completed_count = int(res[0]["count"]) if res else 0

            # 2. Count registered partner kitchens
            kitchens_count = db["users"].count_documents({"role": "restaurant"})
            if kitchens_count == 0:
                kitchens_count = db["restaurants"].count_documents({})

            # 3. Count verified shelters
            shelters_count = db["users"].count_documents({"role": "shelter"})
            if shelters_count == 0:
                shelters_count = db["shelters"].count_documents({})

            # 4. Count active available listings
            active_count = db["donations"].count_documents({
                "status": "available",
                "expiresAt": {"$gt": now_iso}
            })

            return {
                "mealsSaved": meals_saved,
                "completedDonations": completed_count,
                "partnerKitchens": kitchens_count,
                "verifiedShelters": shelters_count,
                "activeListings": active_count
            }
        except Exception as e:
            logger.error("Database error in get_public_impact_stats: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory fallback
    completed = [d for d in _FALLBACK_DONATIONS if d.get("status") == "picked_up"]
    return {
        "mealsSaved": sum(int(d.get("quantity") or 0) for d in completed),
        "completedDonations": len(completed),
        "partnerKitchens": len(set(d.get("restaurantId") for d in _FALLBACK_DONATIONS if d.get("restaurantId"))),
        "verifiedShelters": len(set(d.get("claimedBy", {}).get("shelterId") for d in completed if d.get("claimedBy"))),
        "activeListings": len([d for d in _FALLBACK_DONATIONS if d.get("status") == "available"])
    }


@router.get("/{donation_id}", response_model=DonationResponse)
def get_donation(
    donation_id: str,
    auth_user: Optional[Dict[str, Any]] = Depends(get_optional_firebase_user)
):
    """
    Retrieve a single food donation by ID with strict privacy protections.
    - Public visitors & unrelated shelters can only retrieve available, unexpired donations.
    - Inaccessible private records (claimed, picked_up, cancelled, or expired) return 404.
    - The owning donor restaurant can retrieve its own records across all statuses.
    - The claiming shelter can retrieve its own active claimed record for pickup coordination.
    - Internal cryptographic PIN hashes, salts, and nonces are completely stripped.
    """
    now_iso = _get_utc_now_iso()
    caller_uid = auth_user.get("uid") if auth_user else None
    caller_profile = None

    if caller_uid:
        try:
            caller_profile = _get_user_profile(caller_uid)
        except HTTPException as http_err:
            if http_err.status_code == status.HTTP_503_SERVICE_UNAVAILABLE:
                raise
            caller_profile = None

    db = get_db()
    doc = None
    if db is not None and check_database_connection():
        try:
            doc = db["donations"].find_one({"id": donation_id})
        except Exception as e:
            logger.error("Database error in get_donation: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if doc is None and not is_fail_fast_enabled():
        for d in _FALLBACK_DONATIONS:
            if d.get("id") == donation_id:
                doc = dict(d)
                break

    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Donation {donation_id} not found."
        )

    doc_status = doc.get("status")
    is_expired = bool(doc.get("expiresAt", "") <= now_iso)
    is_available_and_unexpired = (doc_status == "available" and not is_expired)

    is_donor = _is_donor_restaurant(doc, caller_uid, caller_profile, db=db)
    is_claimant = _is_claiming_shelter(doc, caller_uid, caller_profile, db=db)

    # 1. Available and unexpired donations are publicly accessible
    if is_available_and_unexpired:
        return _sanitize_donation(doc, caller_uid=caller_uid, user_profile=caller_profile, db=db)

    # 2. Private records: accessible ONLY to owning donor restaurant or claiming shelter
    if is_donor:
        if doc_status == "available" and is_expired:
            doc["status"] = "expired"
        return _sanitize_donation(doc, caller_uid=caller_uid, user_profile=caller_profile, is_donor=True, db=db)

    if is_claimant:
        return _sanitize_donation(doc, caller_uid=caller_uid, user_profile=caller_profile, is_claimant=True, db=db)

    # 3. Unrelated or anonymous callers cannot retrieve private records (prefer 404 to avoid leaking existence)
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Donation {donation_id} not found."
    )


# ==========================================
# 4. Atomic Donation Claiming
# ==========================================
@router.post("/{donation_id}/claim", response_model=DonationClaimResponse)
def claim_donation(
    donation_id: str,
    payload: DonationClaimRequest,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Shelter reserves an available food donation batch.
    Requires Firebase authentication and role 'shelter'.
    Executes an atomic MongoDB find_one_and_update to eliminate race conditions.
    Generates a cryptographically secure 4-digit PIN.
    Stores:
      - Keyed HMAC-SHA256 digest + random salt (for verification without leaking PIN).
      - Authenticated ciphertext via AES-256-GCM + random 12-byte nonce (for shelter recovery).
    The plaintext PIN is returned exclusively to the claiming shelter in this response.
    """
    user_profile = _get_user_profile(current_user["uid"])

    if user_profile.get("role") != "shelter":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only verified shelters can claim food donations."
        )

    now_iso = _get_utc_now_iso()
    shelter_id = str(user_profile.get("id") or current_user["uid"])
    shelter_name = str(user_profile.get("organizationName") or user_profile.get("name") or "").strip() or None
    shelter_phone = str(user_profile.get("phone") or "").strip() or None

    # Generate cryptographically secure 4-digit PIN
    pickup_pin = generate_pickup_pin()

    # 1. Keyed HMAC-SHA256 verification hash with unique random salt
    pin_hmac, salt = compute_pin_hmac(pickup_pin)

    # 2. Authenticated encryption via AES-256-GCM with fresh 12-byte nonce and AAD binding
    pin_nonce, pin_ciphertext = encrypt_pin_gcm(pickup_pin, donation_id, shelter_id)

    claimed_subdoc = {
        "shelterId": shelter_id,
        "shelterName": shelter_name,
        "contactPhone": shelter_phone,
        "notes": payload.pickupNotes.strip() if payload.pickupNotes else None,
        "expectedPickupTime": payload.estimatedArrival.strip() if payload.estimatedArrival else None
    }

    db = get_db()
    if db is not None and check_database_connection():
        try:
            # Check current donation existence
            existing = db["donations"].find_one({"id": donation_id})
            if not existing:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Donation {donation_id} not found."
                )

            claim_session_id = f"cs-{uuid.uuid4().hex[:12]}"
            # Atomic claim operation: only succeeds if status == "available" AND expiresAt > now_iso
            update_doc = {
                "$set": {
                    "status": "claimed",
                    "claimedBy": claimed_subdoc,
                    "claimedAt": now_iso,
                    "claimSessionId": claim_session_id,
                    "pinHmac": pin_hmac,
                    "pinSalt": salt,
                    "pinNonce": pin_nonce,
                    "pinCiphertext": pin_ciphertext,
                    "pinFailedAttempts": 0,
                    "maxPinAttempts": 5,
                    "pinVerified": False
                }
            }

            updated = db["donations"].find_one_and_update(
                {
                    "id": donation_id,
                    "status": "available",
                    "expiresAt": {"$gt": now_iso}
                },
                update_doc,
                return_document=ReturnDocument.AFTER
            )

            if not updated:
                # Re-fetch to provide precise HTTP 409 Conflict reason
                current_state = db["donations"].find_one({"id": donation_id})
                if not current_state:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")
                if current_state.get("expiresAt", "") <= now_iso:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="This donation has expired and can no longer be claimed."
                    )
                if current_state.get("status") != "available":
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=f"Donation is no longer available (current status: {current_state.get('status')})."
                    )
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Donation claim conflict: batch was already reserved."
                )

            # Also update fallback state for parity in non-production
            if not is_fail_fast_enabled():
                for i, item in enumerate(_FALLBACK_DONATIONS):
                    if item.get("id") == donation_id:
                        _FALLBACK_DONATIONS[i] = dict(updated)
                        break

            # Dispatch claim notification to restaurant owner
            try:
                rest_profile_id = updated.get("restaurantId")
                rest_uid = resolve_firebase_uid(rest_profile_id, role="restaurant", db=db)
                if rest_uid:
                    shelter_name = claimed_subdoc.get("shelterName") or "A registered shelter"
                    food_name = updated.get("foodName") or "food donation"
                    create_lifecycle_notification(
                        recipient_uid=rest_uid,
                        actor_uid=current_user["uid"],
                        notif_type="claim",
                        title="Donation Reserved",
                        message=f"{shelter_name} has reserved your donation of '{food_name}'.",
                        link="/restaurant/donations",
                        donation_id=donation_id,
                        idempotency_key=f"{donation_id}:claim:{claim_session_id}",
                        db=db
                    )
            except Exception as notif_err:
                logger.warning("Failed to trigger claim notification for donation %s: %s", donation_id, notif_err)

            response_dict = _sanitize_donation(updated)
            response_dict["pickupPin"] = pickup_pin
            return response_dict
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Database error in claim_donation: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable. Please retry shortly."
            )
    else:
        check_fail_fast_db()

    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory atomic fallback claim
    for item in _FALLBACK_DONATIONS:
        if item.get("id") == donation_id:
            if item.get("expiresAt", "") <= now_iso:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This donation has expired and can no longer be claimed."
                )
            if item.get("status") != "available":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Donation is no longer available (current status: {item.get('status')})."
                )

            claim_session_id = f"cs-{uuid.uuid4().hex[:12]}"
            item["status"] = "claimed"
            item["claimedBy"] = claimed_subdoc
            item["claimedAt"] = now_iso
            item["claimSessionId"] = claim_session_id
            item["pinHmac"] = pin_hmac
            item["pinSalt"] = salt
            item["pinNonce"] = pin_nonce
            item["pinCiphertext"] = pin_ciphertext
            item["pinFailedAttempts"] = 0
            item["maxPinAttempts"] = 5
            item["pinVerified"] = False

            # Dispatch fallback claim notification to restaurant owner
            try:
                rest_profile_id = item.get("restaurantId")
                rest_uid = resolve_firebase_uid(rest_profile_id, role="restaurant", db=None)
                if rest_uid:
                    shelter_name = claimed_subdoc.get("shelterName") or "A registered shelter"
                    food_name = item.get("foodName") or "food donation"
                    create_lifecycle_notification(
                        recipient_uid=rest_uid,
                        actor_uid=current_user["uid"],
                        notif_type="claim",
                        title="Donation Reserved",
                        message=f"{shelter_name} has reserved your donation of '{food_name}'.",
                        link="/restaurant/donations",
                        donation_id=donation_id,
                        idempotency_key=f"{donation_id}:claim:{claim_session_id}",
                        db=None
                    )
            except Exception as notif_err:
                logger.warning("Failed to trigger fallback claim notification for donation %s: %s", donation_id, notif_err)

            response_dict = _sanitize_donation(item)
            response_dict["pickupPin"] = pickup_pin
            return response_dict

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Donation {donation_id} not found.")


# ==========================================
# 5. Claiming Shelter PIN Retrieval (On Refresh)
# ==========================================
@router.get("/{donation_id}/pin", response_model=PickupPinResponse)
def get_claimant_pickup_pin(
    donation_id: str,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Secure PIN re-retrieval for the claiming shelter.
    Allows the shelter to recover their 4-digit pickup code upon page refresh.
    Protected by Firebase authentication and strict claimant ownership checks.
    Decrypts the AES-256-GCM ciphertext using the server encryption key and authenticated AAD.
    """
    user_profile = _get_user_profile(current_user["uid"])
    if user_profile.get("role") != "shelter":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only shelters can retrieve pickup PINs."
        )
    shelter_id = str(user_profile.get("id") or current_user["uid"])

    doc = None
    db = get_db()
    if db is not None and check_database_connection():
        try:
            doc = db["donations"].find_one({"id": donation_id})
        except Exception as e:
            logger.error("Database error in get_claimant_pickup_pin: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if doc is None and not is_fail_fast_enabled():
        for d in _FALLBACK_DONATIONS:
            if d.get("id") == donation_id:
                doc = d
                break

    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")

    # Strict authorization: only the claiming shelter can retrieve the PIN
    if not _is_claiming_shelter(doc, current_user["uid"], user_profile, db=db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to view the pickup PIN for this donation."
        )

    if doc.get("status") != "claimed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pickup PIN is only active for donations in 'claimed' status."
        )

    pin_nonce = doc.get("pinNonce")
    pin_ciphertext = doc.get("pinCiphertext")

    if not pin_nonce or not pin_ciphertext:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pickup PIN is no longer available or has been invalidated."
        )

    try:
        decrypted_pin = decrypt_pin_gcm(pin_nonce, pin_ciphertext, donation_id, shelter_id)
    except Exception as e:
        logger.error("Failed to decrypt claimant PIN: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error retrieving pickup PIN."
        )

    return PickupPinResponse(
        donationId=donation_id,
        pickupPin=decrypted_pin,
        status="claimed"
    )


# ==========================================
# 6. Physical Pickup Verification
# ==========================================
@router.post("/{donation_id}/verify-pickup", response_model=DonationResponse)
def verify_pickup(
    donation_id: str,
    payload: PickupVerifyRequest,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Restaurant verifies the 4-digit PIN at physical handoff.
    Requires Firebase authentication and donor restaurant ownership.
    Compares candidate PIN against the stored keyed HMAC-SHA256 digest in constant time.
    Enforces atomic failed-attempt limit (max 5) safe against concurrent race conditions.
    On success: marks status 'picked_up' and completely wipes all PIN fields.
    """
    user_profile = _get_user_profile(current_user["uid"])
    restaurant_id = str(user_profile.get("id") or current_user["uid"])

    if user_profile.get("role") != "restaurant":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only restaurants can verify food pickup handoffs."
        )

    now_iso = _get_utc_now_iso()

    db = get_db()
    doc = None
    if db is not None and check_database_connection():
        try:
            doc = db["donations"].find_one({"id": donation_id})
        except Exception as e:
            logger.error("Database error in cancel_donation find: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if doc is None and not is_fail_fast_enabled():
        for d in _FALLBACK_DONATIONS:
            if d.get("id") == donation_id:
                doc = d
                break

    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")

    # Ownership check: donor restaurant must match
    if not _is_donor_restaurant(doc, current_user["uid"], user_profile, db=db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the donor restaurant owner can verify pickup for this donation."
        )

    current_status = doc.get("status")
    if current_status == "picked_up":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Donation has already been picked up and completed."
        )
    if current_status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Donation has been cancelled."
        )
    if current_status != "claimed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Donation cannot be verified in current status '{current_status}'. Must be 'claimed'."
        )

    # Expiration check
    if doc.get("expiresAt", "") <= now_iso:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Donation has expired. Food cannot be distributed past expiry."
        )

    # Brute-force protection: check failed attempts limit
    max_attempts = doc.get("maxPinAttempts", 5)
    failed_attempts = doc.get("pinFailedAttempts", 0)

    if failed_attempts >= max_attempts:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Maximum verification attempts exceeded. Pickup verification is locked."
        )

    # Cryptographic PIN verification via keyed HMAC-SHA256
    stored_hmac = doc.get("pinHmac")
    stored_salt = doc.get("pinSalt", "")

    is_valid = bool(stored_hmac and verify_pin_hmac(payload.verificationCode, stored_salt, stored_hmac))

    # --- CASE A: Incorrect PIN ---
    if not is_valid:
        if db is not None and check_database_connection():
            try:
                # Atomic conditional increment: only increment if still below max_attempts
                failed_update = db["donations"].find_one_and_update(
                    {
                        "id": donation_id,
                        "status": "claimed",
                        "pinFailedAttempts": {"$lt": max_attempts}
                    },
                    {"$inc": {"pinFailedAttempts": 1}},
                    return_document=ReturnDocument.AFTER
                )
            except Exception as e:
                logger.error("Database error during failed PIN increment: %s", e)
                fail_fast_on_exception(e)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Database service temporarily unavailable. Please retry shortly."
                )
            if not failed_update:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Maximum verification attempts exceeded. Pickup verification is locked."
                )
            new_attempts = failed_update["pinFailedAttempts"]
        else:
            check_fail_fast_db()
            if is_fail_fast_enabled():
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Database service temporarily unavailable."
                )
            doc["pinFailedAttempts"] = failed_attempts + 1
            new_attempts = doc["pinFailedAttempts"]

        rem = max(0, max_attempts - new_attempts)
        if new_attempts >= max_attempts:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Maximum verification attempts exceeded. Pickup verification is locked."
            )

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid pickup verification code. {rem} attempt(s) remaining."
        )

    # --- CASE B: PIN Matched ---
    update_fields = {
        "status": "picked_up",
        "completedAt": now_iso,
        "pinHmac": None,
        "pinSalt": None,
        "pinNonce": None,
        "pinCiphertext": None,
        "pinVerified": True
    }

    if db is not None and check_database_connection():
        try:
            # Atomic transition: only succeeds if status == 'claimed' and pinFailedAttempts < max_attempts
            updated = db["donations"].find_one_and_update(
                {
                    "id": donation_id,
                    "status": "claimed",
                    "pinFailedAttempts": {"$lt": max_attempts}
                },
                {"$set": update_fields},
                return_document=ReturnDocument.AFTER
            )
        except Exception as e:
            logger.error("Database error during verify_pickup update: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable. Please retry shortly."
            )
        if not updated:
            try:
                cur = db["donations"].find_one({"id": donation_id})
            except Exception as e:
                logger.error("Database error checking current status: %s", e)
                fail_fast_on_exception(e)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Database service temporarily unavailable."
                )
            if cur and cur.get("pinFailedAttempts", 0) >= max_attempts:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Maximum verification attempts exceeded. Pickup verification is locked."
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Verification conflict: donation status changed concurrently."
            )

        # Notify claimant shelter of completed pickup
        try:
            claimant_shelter_id = doc.get("claimedBy", {}).get("shelterId") if doc.get("claimedBy") else None
            shelter_uid = resolve_firebase_uid(claimant_shelter_id, role="shelter", db=db)
            if shelter_uid:
                food_name = updated.get("foodName") or doc.get("foodName") or "food donation"
                claim_session = doc.get("claimSessionId") or updated.get("completedAt") or now_iso
                create_lifecycle_notification(
                    recipient_uid=shelter_uid,
                    actor_uid=current_user["uid"],
                    notif_type="pickup_verified",
                    title="Pickup Verified & Complete",
                    message=f"Pickup for '{food_name}' has been verified. Thank you for your partnership!",
                    link="/shelter/requests",
                    donation_id=donation_id,
                    idempotency_key=f"{donation_id}:pickup_verified:{claim_session}",
                    db=db
                )
        except Exception as notif_err:
            logger.warning("Failed to trigger pickup_verified notification for donation %s: %s", donation_id, notif_err)

        return _sanitize_donation(updated)

    check_fail_fast_db()
    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory fallback
    doc.update(update_fields)
    try:
        claimant_shelter_id = doc.get("claimedBy", {}).get("shelterId") if doc.get("claimedBy") else None
        shelter_uid = resolve_firebase_uid(claimant_shelter_id, role="shelter", db=None)
        if shelter_uid:
            food_name = doc.get("foodName") or "food donation"
            claim_session = doc.get("claimSessionId") or now_iso
            create_lifecycle_notification(
                recipient_uid=shelter_uid,
                actor_uid=current_user["uid"],
                notif_type="pickup_verified",
                title="Pickup Verified & Complete",
                message=f"Pickup for '{food_name}' has been verified. Thank you for your partnership!",
                link="/shelter/requests",
                donation_id=donation_id,
                idempotency_key=f"{donation_id}:pickup_verified:{claim_session}",
                db=None
            )
    except Exception as notif_err:
        logger.warning("Failed to trigger fallback pickup_verified notification for donation %s: %s", donation_id, notif_err)

    return _sanitize_donation(doc)


def _dispatch_cancellation_notification(
    old_doc: Dict[str, Any],
    new_doc: Dict[str, Any],
    is_donor: bool,
    is_expired: bool,
    reason: str,
    actor_uid: str,
    db: Any
) -> None:
    """
    Dispatches notifications following successful cancellation or claim release.
    Fault-tolerant: failures are logged and will not raise or reverse donation updates.
    """
    try:
        food_name = new_doc.get("foodName") or old_doc.get("foodName") or "food donation"
        donation_id = new_doc.get("id") or old_doc.get("id")

        if is_donor:
            # Only notify claiming shelter if donation was in claimed status prior to cancellation
            claimed_by = old_doc.get("claimedBy")
            if claimed_by and claimed_by.get("shelterId"):
                shelter_profile_id = claimed_by["shelterId"]
                shelter_uid = resolve_firebase_uid(shelter_profile_id, role="shelter", db=db)
                if shelter_uid:
                    msg = f"Your reservation for '{food_name}' was cancelled by the donor restaurant."
                    if reason and reason != "Cancelled by donor restaurant":
                        msg += f" Reason: {reason}"
                    claim_session = old_doc.get("claimSessionId") or new_doc.get("cancelledAt") or "cancelled"
                    create_lifecycle_notification(
                        recipient_uid=shelter_uid,
                        actor_uid=actor_uid,
                        notif_type="donation_cancelled",
                        title="Donation Cancelled",
                        message=msg[:500],
                        link="/shelter/requests",
                        donation_id=donation_id,
                        idempotency_key=f"{donation_id}:donation_cancelled:{claim_session}",
                        db=db
                    )
        else:
            # Claiming shelter released claim -> notify donor restaurant
            rest_profile_id = new_doc.get("restaurantId") or old_doc.get("restaurantId")
            rest_uid = resolve_firebase_uid(rest_profile_id, role="restaurant", db=db)
            if rest_uid:
                claim_session = old_doc.get("claimSessionId") or "session"
                if is_expired:
                    notif_type = "donation_expired"
                    title = "Donation Expired"
                    msg = f"The reservation for '{food_name}' was released, but the listing has expired."
                    idemp_key = f"{donation_id}:donation_expired:{claim_session}"
                else:
                    notif_type = "claim_released"
                    title = "Donation Claim Released"
                    msg = f"The reservation for '{food_name}' was released and is available again."
                    idemp_key = f"{donation_id}:claim_released:{claim_session}"

                create_lifecycle_notification(
                    recipient_uid=rest_uid,
                    actor_uid=actor_uid,
                    notif_type=notif_type,
                    title=title,
                    message=msg[:500],
                    link="/restaurant/donations",
                    donation_id=donation_id,
                    idempotency_key=idemp_key,
                    db=db
                )
    except Exception as exc:
        logger.warning("Failed to dispatch cancellation notification for donation: %s", exc)


# ==========================================
# 7. Cancellation & Claim Release
# ==========================================
@router.post("/{donation_id}/cancel", response_model=DonationResponse)
def cancel_donation(
    donation_id: str,
    payload: DonationCancelRequest,
    current_user: Dict[str, Any] = Depends(get_current_firebase_user)
):
    """
    Cancel a donation listing or release an active claim.
    - Donor restaurant can cancel an available or claimed donation.
    - Claiming shelter can release its own active reservation.
    - Completed (picked_up) donations cannot be cancelled.
    - A released claim returns to 'available' only if unexpired.
    """
    user_profile = _get_user_profile(current_user["uid"])
    caller_id = str(user_profile.get("id") or current_user["uid"])
    now_iso = _get_utc_now_iso()

    db = get_db()
    doc = None
    if db is not None and check_database_connection():
        try:
            doc = db["donations"].find_one({"id": donation_id})
        except Exception as e:
            logger.error("Database error in cancel_donation find: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable."
            )
    else:
        check_fail_fast_db()

    if doc is None and not is_fail_fast_enabled():
        for d in _FALLBACK_DONATIONS:
            if d.get("id") == donation_id:
                doc = d
                break

    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")

    if doc.get("status") == "picked_up":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Completed donations cannot be cancelled."
        )

    if doc.get("status") == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This donation has already been cancelled."
        )

    is_donor = _is_donor_restaurant(doc, current_user["uid"], user_profile, db=db)
    is_claimant = _is_claiming_shelter(doc, current_user["uid"], user_profile, db=db)

    if not is_donor and not is_claimant:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to cancel this donation or release its reservation."
        )

    # Case A: Donor Restaurant Cancels
    if is_donor:
        reason = payload.reason.strip() if payload.reason else "Cancelled by donor restaurant"
        update_fields = {
            "status": "cancelled",
            "cancellationReason": reason,
            "cancelledAt": now_iso,
            "cancelledBy": caller_id,
            "pinHmac": None,
            "pinSalt": None,
            "pinNonce": None,
            "pinCiphertext": None
        }

    # Case B: Claiming Shelter Releases Claim
    else:
        if doc.get("status") != "claimed":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot release claim on donation with status '{doc.get('status')}'. Must be 'claimed'."
            )

        # If expired, mark expired; otherwise return to available
        is_expired = doc.get("expiresAt", "") <= now_iso
        new_status = "expired" if is_expired else "available"
        reason = payload.reason.strip() if payload.reason else "Reservation released by shelter"

        update_fields = {
            "status": new_status,
            "claimedBy": None,
            "claimedAt": None,
            "claimSessionId": None,
            "pinHmac": None,
            "pinSalt": None,
            "pinNonce": None,
            "pinCiphertext": None,
            "cancellationReason": reason
        }

    cancel_filter = {
        "id": donation_id,
        "status": doc.get("status")
    }

    if doc.get("status") == "claimed":
        cancel_filter["claimSessionId"] = doc.get("claimSessionId")
        cancel_filter["claimedBy.shelterId"] = (
            doc.get("claimedBy") or {}
        ).get("shelterId")

    if db is not None and check_database_connection():
        try:
            updated = db["donations"].find_one_and_update(
                cancel_filter,
                {"$set": update_fields},
                return_document=ReturnDocument.AFTER
            )
        except Exception as e:
            logger.error("Database error during cancel_donation update: %s", e)
            fail_fast_on_exception(e)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable. Please retry shortly."
            )
        if not updated:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Donation state changed. Please refresh and try again."
            )

        _dispatch_cancellation_notification(
            old_doc=doc,
            new_doc=updated,
            is_donor=is_donor,
            is_expired=(doc.get("expiresAt", "") <= now_iso) if not is_donor else False,
            reason=reason,
            actor_uid=current_user["uid"],
            db=db
        )
        return _sanitize_donation(updated)

    check_fail_fast_db()
    if is_fail_fast_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service temporarily unavailable."
        )

    # In-memory fallback
    if doc.get("status") != cancel_filter.get("status"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Donation state changed. Please refresh and try again."
        )
    if cancel_filter.get("status") == "claimed":
        if doc.get("claimSessionId") != cancel_filter.get("claimSessionId"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Donation state changed. Please refresh and try again."
            )
        cur_shelter = (doc.get("claimedBy") or {}).get("shelterId")
        if cur_shelter != cancel_filter.get("claimedBy.shelterId"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Donation state changed. Please refresh and try again."
            )

    old_doc = copy.deepcopy(doc)
    doc.update(update_fields)
    _dispatch_cancellation_notification(
        old_doc=old_doc,
        new_doc=doc,
        is_donor=is_donor,
        is_expired=(old_doc.get("expiresAt", "") <= now_iso) if not is_donor else False,
        reason=reason,
        actor_uid=current_user["uid"],
        db=None
    )
    return _sanitize_donation(doc)
