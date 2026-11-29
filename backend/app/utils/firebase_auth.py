import os
import logging
from typing import Optional, Dict, Any
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import firebase_admin
from firebase_admin import auth, credentials
from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_requests
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("mealmitra.auth")

FIREBASE_PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", "mealmitra-188e2")
FIREBASE_SERVICE_ACCOUNT_KEY = os.getenv("FIREBASE_SERVICE_ACCOUNT_KEY")

_firebase_app: Optional[firebase_admin.App] = None
_has_service_account: bool = False


def is_e2e_emulator_permitted() -> bool:
    """
    Validates whether Firebase Auth Emulator usage is strictly permitted.

    Emulator usage is allowed ONLY when ALL 4 conditions are met:
    1. MEALMITRA_MODE == "e2e"
    2. DATABASE_NAME == "mealmitra_e2e"
    3. FIREBASE_PROJECT_ID == "demo-mealmitra-e2e"
    4. FIREBASE_AUTH_EMULATOR_HOST == "127.0.0.1:9099"

    If FIREBASE_AUTH_EMULATOR_HOST is set but any condition is violated,
    a RuntimeError is raised to fail closed.

    If FIREBASE_AUTH_EMULATOR_HOST is unset, returns False.
    """
    emulator_host = os.getenv("FIREBASE_AUTH_EMULATOR_HOST")
    if not emulator_host:
        return False

    mode = os.getenv("MEALMITRA_MODE")
    db_name = os.getenv("DATABASE_NAME")
    project_id = os.getenv("FIREBASE_PROJECT_ID", FIREBASE_PROJECT_ID)

    if mode != "e2e":
        raise RuntimeError(
            f"FIREBASE_AUTH_EMULATOR_HOST is configured ('{emulator_host}'), "
            f"but MEALMITRA_MODE is '{mode}'. Firebase Auth Emulator is strictly forbidden outside E2E mode."
        )

    if db_name != "mealmitra_e2e":
        raise RuntimeError(
            f"FIREBASE_AUTH_EMULATOR_HOST is configured, but DATABASE_NAME is '{db_name}'. "
            f"Firebase Auth Emulator requires DATABASE_NAME='mealmitra_e2e'."
        )

    if project_id != "demo-mealmitra-e2e":
        raise RuntimeError(
            f"FIREBASE_AUTH_EMULATOR_HOST is configured, but FIREBASE_PROJECT_ID is '{project_id}'. "
            f"Firebase Auth Emulator requires FIREBASE_PROJECT_ID='demo-mealmitra-e2e'."
        )

    if emulator_host != "127.0.0.1:9099":
        raise RuntimeError(
            f"FIREBASE_AUTH_EMULATOR_HOST must be '127.0.0.1:9099', got '{emulator_host}'."
        )

    return True


def verify_firebase_admin_project_id() -> str:
    """
    Verifies that the active Firebase Admin SDK app is initialized with the expected project ID.
    In E2E mode, enforces that the app's project_id strictly matches 'demo-mealmitra-e2e'.
    Raises RuntimeError if an existing app has an inconsistent or mismatched project ID.
    Returns the verified active project ID.
    """
    mode = os.getenv("MEALMITRA_MODE")
    expected_project_id = os.getenv("FIREBASE_PROJECT_ID", FIREBASE_PROJECT_ID)

    if firebase_admin._apps:
        try:
            app = firebase_admin.get_app()
            app_project_id = getattr(app, "project_id", None)
            if mode == "e2e":
                if app_project_id != "demo-mealmitra-e2e":
                    raise RuntimeError(
                        f"Firebase Admin app initialized with mismatched project ID '{app_project_id}'. "
                        f"E2E testing strictly requires project ID 'demo-mealmitra-e2e'. Fail closed."
                    )
            elif app_project_id and expected_project_id and app_project_id != expected_project_id:
                raise RuntimeError(
                    f"Firebase Admin app project ID mismatch: expected '{expected_project_id}', got '{app_project_id}'."
                )
            return app_project_id or expected_project_id
        except ValueError:
            pass

    return expected_project_id


# Fail-closed guard: reject emulator host configuration outside valid E2E environment
if os.getenv("FIREBASE_AUTH_EMULATOR_HOST"):
    is_e2e_emulator_permitted()
if os.getenv("MEALMITRA_MODE") == "e2e":
    verify_firebase_admin_project_id()

# Initialize Firebase Admin SDK safely
try:
    if not firebase_admin._apps:
        if FIREBASE_SERVICE_ACCOUNT_KEY and os.path.exists(FIREBASE_SERVICE_ACCOUNT_KEY):
            cred = credentials.Certificate(FIREBASE_SERVICE_ACCOUNT_KEY)
            _firebase_app = firebase_admin.initialize_app(cred, options={"projectId": FIREBASE_PROJECT_ID})
            _has_service_account = True
            logger.info("Firebase Admin initialized using service account key file at %s", FIREBASE_SERVICE_ACCOUNT_KEY)
        elif os.getenv("GOOGLE_APPLICATION_CREDENTIALS") and os.path.exists(os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "")):
            _firebase_app = firebase_admin.initialize_app(options={"projectId": FIREBASE_PROJECT_ID})
            _has_service_account = True
            logger.info("Firebase Admin initialized with Application Default Credentials (ADC)")
        else:
            _firebase_app = firebase_admin.initialize_app(options={"projectId": FIREBASE_PROJECT_ID})
            _has_service_account = False
            logger.info("Firebase Admin initialized with project ID %s (public verification mode)", FIREBASE_PROJECT_ID)
    else:
        _firebase_app = firebase_admin.get_app()
except Exception as e:
    logger.warning("Could not initialize Firebase Admin SDK directly: %s. Relying on Google public certificate verifier.", e)


# HTTP Bearer authentication scheme
security = HTTPBearer(auto_error=False)


def verify_firebase_id_token(token: str) -> Dict[str, Any]:
    """
    Verifies a Firebase ID token.
    Validates token signature, expiration timestamp, audience, and issuer.

    Returns decoded token dictionary with 'uid', 'email', and 'name'.
    Raises HTTPException(401) on invalid, expired, or malformed tokens.
    """
    if not token or not isinstance(token, str) or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or empty authentication token",
            headers={"WWW-Authenticate": "Bearer"}
        )

    clean_token = token.strip()
    decoded = None
    active_project_id = verify_firebase_admin_project_id()

    # Method 1A: Strict E2E Emulator Verification
    # In E2E mode, verify ONLY against the local Firebase Auth Emulator via Admin SDK.
    # Never fall through to public certificate verification.
    if is_e2e_emulator_permitted():
        try:
            decoded = auth.verify_id_token(clean_token, check_revoked=False)
        except Exception as emulator_err:
            logger.warning("Firebase emulator token verification failed: %s", type(emulator_err).__name__)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication token verification failed",
                headers={"WWW-Authenticate": "Bearer"}
            )
    else:
        # Normal Mode Method 1: Attempt verification with Firebase Admin SDK if service account is active
        if _has_service_account:
            try:
                decoded = auth.verify_id_token(clean_token, check_revoked=False)
            except Exception as admin_err:
                logger.debug("Firebase Admin verify_id_token failed (%s), attempting public cert verification", admin_err)

        # Normal Mode Method 2: Public Key Cryptographic Verification via google.oauth2.id_token
        # Directly validates token against Google's public certificates without requiring local private keys
        if decoded is None:
            try:
                request = google_requests.Request()
                decoded = google_id_token.verify_firebase_token(
                    clean_token,
                    request,
                    audience=active_project_id
                )
            except Exception as google_err:
                logger.warning("Firebase token verification rejected: %s", google_err)
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=f"Invalid or expired authentication token: {str(google_err)}",
                    headers={"WWW-Authenticate": "Bearer"}
                )

    if not decoded:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token verification failed",
            headers={"WWW-Authenticate": "Bearer"}
        )

    # Validate Audience (aud) must match active_project_id
    aud = decoded.get("aud")
    if aud != active_project_id:
        logger.warning("Token audience mismatch: expected %s, got %s", active_project_id, aud)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token audience mismatch: project ID invalid",
            headers={"WWW-Authenticate": "Bearer"}
        )

    # Validate Issuer (iss)
    expected_issuer = f"https://securetoken.google.com/{active_project_id}"
    iss = decoded.get("iss")
    if iss != expected_issuer:
        logger.warning("Token issuer mismatch: expected %s, got %s", expected_issuer, iss)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token issuer mismatch: invalid authentication authority",
            headers={"WWW-Authenticate": "Bearer"}
        )

    uid = decoded.get("uid") or decoded.get("sub") or decoded.get("user_id")
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token does not contain a valid user identifier (uid)",
            headers={"WWW-Authenticate": "Bearer"}
        )

    email = decoded.get("email")
    name = decoded.get("name") or decoded.get("display_name") or ""

    return {
        "uid": str(uid),
        "email": str(email).lower() if email else None,
        "name": str(name),
        "claims": decoded
    }


async def get_current_firebase_user(
    auth_header: Optional[HTTPAuthorizationCredentials] = Depends(security)
) -> Dict[str, Any]:
    """
    FastAPI dependency that extracts Bearer token from the Authorization header,
    verifies it with Firebase/Google, and returns the verified user data.
    """
    if not auth_header or not auth_header.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization header missing or not in 'Bearer <token>' format",
            headers={"WWW-Authenticate": "Bearer"}
        )

    return verify_firebase_id_token(auth_header.credentials)


async def get_optional_firebase_user(
    auth_header: Optional[HTTPAuthorizationCredentials] = Depends(security)
) -> Optional[Dict[str, Any]]:
    """
    FastAPI dependency that extracts and verifies Bearer token if present.
    If no Authorization header is provided, returns None without raising 401.
    If an invalid token is provided, raises 401.
    """
    if not auth_header or not auth_header.credentials:
        return None
    return verify_firebase_id_token(auth_header.credentials)
