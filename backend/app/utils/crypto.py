import os
import hmac
import hashlib
import secrets
from typing import Tuple, Optional
from dotenv import load_dotenv
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag

load_dotenv()


def _parse_and_validate_key(env_var_name: str) -> bytes:
    """
    Parses and validates a 256-bit cryptographic key from an environment variable.
    Accepts 64-character hexadecimal strings (32 bytes) or raw 32-byte strings.
    Fails safely if missing or invalid length.
    """
    val = os.getenv(env_var_name)
    if not val or not isinstance(val, str) or not val.strip():
        raise RuntimeError(
            f"Cryptographic configuration error: Environment variable '{env_var_name}' is missing or empty. "
            "A secure 256-bit key (64 hex characters or 32 raw bytes) must be configured."
        )

    clean_val = val.strip()

    # Hexadecimal format (64 characters = 32 bytes)
    if len(clean_val) == 64:
        try:
            key_bytes = bytes.fromhex(clean_val)
            if len(key_bytes) == 32:
                return key_bytes
        except ValueError:
            pass

    key_bytes = clean_val.encode("utf-8")
    if len(key_bytes) != 32:
        raise RuntimeError(
            f"Cryptographic configuration error: Environment variable '{env_var_name}' is invalid. "
            f"Expected exactly 32 bytes (or 64 hex characters), got {len(key_bytes)} bytes."
        )

    return key_bytes


def get_encryption_key() -> bytes:
    """Retrieves and validates the 32-byte AES-GCM encryption key."""
    return _parse_and_validate_key("PIN_ENCRYPTION_KEY")


def get_hmac_key() -> bytes:
    """
    Retrieves and validates the 32-byte HMAC verification key.
    Enforces strict key separation from the AES-GCM encryption key.
    """
    enc_key = get_encryption_key()
    hmac_key = _parse_and_validate_key("PIN_HMAC_KEY")

    if hmac_key == enc_key:
        raise RuntimeError(
            "Cryptographic configuration error: 'PIN_HMAC_KEY' must not be identical to 'PIN_ENCRYPTION_KEY'. "
            "Dedicated, distinct keys are required for authenticated encryption and keyed verification."
        )

    return hmac_key


def generate_pickup_pin() -> str:
    """
    Generates a cryptographically secure 4-digit numeric pickup verification PIN.
    Format: '0000' to '9999'.
    """
    return f"{secrets.randbelow(10000):04d}"


def encrypt_pin_gcm(pin: str, donation_id: str, shelter_id: str) -> Tuple[str, str]:
    """
    Encrypts the 4-digit PIN using AES-256-GCM authenticated encryption.
    Generates a fresh 12-byte random nonce for every operation.
    Binds the ciphertext cryptographically to donation_id and shelter_id via Associated Authenticated Data (AAD).
    Returns (nonce_hex, ciphertext_hex).
    """
    key = get_encryption_key()
    aesgcm = AESGCM(key)
    nonce = secrets.token_bytes(12)  # Standard 96-bit fresh nonce
    aad = f"{donation_id}:{shelter_id}".encode("utf-8")

    ciphertext = aesgcm.encrypt(nonce, pin.strip().encode("utf-8"), aad)
    return nonce.hex(), ciphertext.hex()


def decrypt_pin_gcm(nonce_hex: str, ciphertext_hex: str, donation_id: str, shelter_id: str) -> str:
    """
    Decrypts and authenticates the PIN ciphertext using AES-256-GCM.
    Validates the authentication tag against the nonce and AAD.
    Raises InvalidTag if ciphertext, nonce, or AAD has been tampered with or modified.
    """
    key = get_encryption_key()
    aesgcm = AESGCM(key)
    nonce = bytes.fromhex(nonce_hex)
    ciphertext = bytes.fromhex(ciphertext_hex)
    aad = f"{donation_id}:{shelter_id}".encode("utf-8")

    plaintext_bytes = aesgcm.decrypt(nonce, ciphertext, aad)
    return plaintext_bytes.decode("utf-8")


def compute_pin_hmac(pin: str, salt: Optional[str] = None) -> Tuple[str, str]:
    """
    Computes a keyed HMAC-SHA256 verification hash of the PIN with a per-claim random salt.
    Because the HMAC key is kept strictly on the server and never stored in MongoDB,
    an offline dictionary attack on the 10,000 PIN combinations is mathematically impossible
    even if the database is leaked.
    Returns (pin_hmac, salt).
    """
    hmac_key = get_hmac_key()
    if salt is None:
        salt = secrets.token_hex(16)

    data = f"{salt}:{pin.strip()}".encode("utf-8")
    pin_hmac = hmac.new(hmac_key, data, hashlib.sha256).hexdigest()
    return pin_hmac, salt


def verify_pin_hmac(pin: str, salt: str, expected_hmac: str) -> bool:
    """
    Verifies a candidate PIN against a stored salt and HMAC digest in constant time.
    """
    if not pin or not salt or not expected_hmac:
        return False

    candidate_hmac, _ = compute_pin_hmac(pin.strip(), salt)
    return hmac.compare_digest(candidate_hmac, expected_hmac)
