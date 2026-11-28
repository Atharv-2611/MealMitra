from contextlib import asynccontextmanager
import os
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routes.profile import router as profile_router
from app.routes.donations import router as donations_router
from app.routes.auth import router as auth_router
from app.routes.notifications import router as notifications_router
from app.utils.crypto import get_encryption_key, get_hmac_key

logger = logging.getLogger("mealmitra")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Fail-fast validation of cryptographic secrets at startup
    try:
        get_encryption_key()
        get_hmac_key()
        logger.info("Cryptographic keys successfully validated for AES-256-GCM and HMAC-SHA256.")
    except Exception as e:
        logger.critical("Fatal startup failure: Cryptographic key configuration error: %s", e)
        raise RuntimeError(f"Cryptographic key configuration failure: {e}") from e

    # Fail-fast validation of runtime mode and database isolation
    mode = os.getenv("MEALMITRA_MODE", "").strip().lower()
    if mode == "e2e":
        try:
            from app.database.connection import validate_database_config
            validate_database_config(mode=mode, raw_env_db=os.getenv("DATABASE_NAME"))

            # Require explicit E2E Firebase project ID
            project_id = os.getenv("FIREBASE_PROJECT_ID")
            if not project_id or project_id.strip() != "demo-mealmitra-e2e":
                raise RuntimeError(
                    f"E2E mode requires explicit FIREBASE_PROJECT_ID='demo-mealmitra-e2e', got '{project_id}'"
                )

            # Require explicit E2E Firebase Auth Emulator Host
            emulator_host = os.getenv("FIREBASE_AUTH_EMULATOR_HOST")
            if not emulator_host or emulator_host.strip() != "127.0.0.1:9099":
                raise RuntimeError(
                    f"E2E mode requires explicit FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099', got '{emulator_host}'"
                )

            from app.utils.firebase_auth import is_e2e_emulator_permitted, verify_firebase_admin_project_id
            if not is_e2e_emulator_permitted():
                raise RuntimeError("Firebase Auth Emulator permission check failed in E2E mode")
            verify_firebase_admin_project_id()

            logger.info(
                "MealMitra API starting in E2E testing mode (database: %s, auth_emulator: %s, project_id: %s)",
                os.getenv("DATABASE_NAME"),
                emulator_host,
                project_id
            )
        except Exception as e:
            logger.critical("Fatal startup failure: E2E environment configuration error: %s", e)
            raise RuntimeError(f"E2E configuration validation failure: {e}") from e
    else:
        if os.getenv("FIREBASE_AUTH_EMULATOR_HOST"):
            err_msg = "FIREBASE_AUTH_EMULATOR_HOST is set but MEALMITRA_MODE is not 'e2e'."
            logger.critical("Fatal startup failure: %s", err_msg)
            raise RuntimeError(err_msg)
        if os.getenv("DATABASE_NAME") == "mealmitra_e2e":
            err_msg = "DATABASE_NAME is 'mealmitra_e2e' but MEALMITRA_MODE is not 'e2e'."
            logger.critical("Fatal startup failure: %s", err_msg)
            raise RuntimeError(err_msg)

    yield


app = FastAPI(
    title="MealMitra API",
    description="Food Donation and Operational Relief Platform",
    version="1.0.0",
    lifespan=lifespan
)

# Configure CORS for local development and preview
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount API Routers
app.include_router(auth_router, prefix="/api/auth", tags=["Authentication"])
app.include_router(profile_router, prefix="/api/profile", tags=["Restaurant Profile"])
app.include_router(donations_router, prefix="/api/donations", tags=["Donations"])
app.include_router(notifications_router, prefix="/api/notifications", tags=["Notifications"])



@app.get("/")
def home():
    return {
        "message": "Welcome to MealMitra API",
        "status": "Running",
        "version": "1.0.0"
    }


@app.get("/health")
def health():
    return {"status": "healthy"}
