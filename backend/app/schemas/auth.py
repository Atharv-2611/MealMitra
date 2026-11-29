from typing import Literal, Optional, Dict, Any
from pydantic import BaseModel, Field
from app.schemas.common import GeoJSONPoint


class UserRegisterRequest(BaseModel):
    """
    Registration payload submitted after Firebase Authentication.
    Role must be strictly 'restaurant' or 'shelter' and is immutable post-registration.
    """
    role: Literal["restaurant", "shelter"] = Field(
        ...,
        description="Role must be strictly 'restaurant' or 'shelter'"
    )
    name: str = Field(
        ...,
        min_length=2,
        max_length=120,
        description="Authorized representative full name"
    )
    organizationName: str = Field(
        ...,
        min_length=2,
        max_length=150,
        description="Organization, kitchen, or NGO entity name"
    )
    phone: str = Field(
        ...,
        min_length=8,
        max_length=25,
        description="Contact telephone or mobile number"
    )
    address: str = Field(
        ...,
        min_length=5,
        description="Full physical street address for food pickup or delivery"
    )
    # Role-specific optional fields:
    fssaiLicense: Optional[str] = Field(
        None,
        max_length=30,
        description="14-digit FSSAI food hygiene license (Restaurant)"
    )
    ngoRegistration: Optional[str] = Field(
        None,
        max_length=60,
        description="Govt NGO Registration or Darpan ID (Shelter)"
    )
    beneficiaryCount: Optional[str] = Field(
        None,
        max_length=60,
        description="Average daily meals or individuals served (Shelter)"
    )


class UserProfileResponse(BaseModel):
    """
    Standardized response model for authenticated user profile.
    """
    id: str
    uid: str
    email: str
    role: Literal["restaurant", "shelter"]
    name: str
    organizationName: str
    phone: str
    address: str
    location: Optional[GeoJSONPoint] = None
    fssaiLicense: Optional[str] = None
    ngoRegistration: Optional[str] = None
    beneficiaryCount: Optional[str] = None
    openingHours: Optional[str] = None
    notificationPreferences: Optional[Dict[str, Any]] = None
    createdAt: Optional[str] = None
