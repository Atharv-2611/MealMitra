from typing import Optional, Dict, Any
from pydantic import BaseModel, Field
from app.schemas.common import GeoJSONPoint


class DonationCreate(BaseModel):
    foodName: str = Field(..., min_length=2, max_length=150, description="Name of the food item or batch")
    category: str = Field(..., description="Food category (e.g. Cooked Meals, Bakery, Raw Produce)")
    dietary: Optional[str] = Field(default="Vegetarian", description="Dietary classification")
    quantity: float = Field(..., gt=0, description="Quantity of food items/portions")
    unit: str = Field(default="meals", description="Unit (e.g. meals, boxes, kg, litres)")
    description: Optional[str] = Field(default="", max_length=1000, description="Storage specs, notes, allergens")
    preparedAt: str = Field(..., description="ISO datetime string when food was prepared")
    expiresAt: str = Field(..., description="ISO datetime string for safe consumption expiry")

    # Snapshot of the restaurant's location at time of donation
    pickupAddress: str = Field(..., min_length=5, description="Registered pickup street address snapshot")
    pickupLocation: GeoJSONPoint = Field(..., description="GeoJSON coordinates snapshot [longitude, latitude]")

    pickupInstructions: Optional[str] = Field(default="", max_length=500, description="Specific gate, floor, dock or contact instructions")
    freshnessDeclaration: bool = Field(default=True, description="Certification of food safety and hygiene")

    # Preserved for schema backwards compatibility; backend strictly derives these from authenticated session
    restaurantId: Optional[str] = Field(default=None, description="Derived from authenticated user")
    restaurantName: Optional[str] = Field(default=None, description="Derived from authenticated user profile")


class DonationResponse(DonationCreate):
    id: str
    status: str = "available"  # 'available' | 'claimed' | 'picked_up' | 'cancelled' | 'expired'
    claimedBy: Optional[Dict[str, Any]] = None
    claimedAt: Optional[str] = None
    completedAt: Optional[str] = None
    cancellationReason: Optional[str] = None
    createdAt: str


class DonationClaimRequest(BaseModel):
    pickupNotes: Optional[str] = Field(default="", max_length=500, description="Driver or volunteer vehicle notes")
    estimatedArrival: Optional[str] = Field(default="30 minutes", max_length=100, description="Estimated arrival window")


class DonationClaimResponse(DonationResponse):
    pickupPin: str = Field(..., description="Plaintext 4-digit verification PIN delivered exclusively to claiming shelter")


class PickupVerifyRequest(BaseModel):
    verificationCode: str = Field(..., min_length=4, max_length=10, description="4-digit pickup verification PIN provided by shelter driver")


class DonationCancelRequest(BaseModel):
    reason: Optional[str] = Field(default="", max_length=500, description="Reason for cancellation or claim release")


class PickupPinResponse(BaseModel):
    donationId: str
    pickupPin: str
    status: str
