from datetime import datetime, timezone
from typing import Optional, List, Literal
from pydantic import BaseModel, Field

# Valid notification types across MealMitra lifecycle events
NotificationType = Literal[
    "claim",
    "food_available",
    "pickup_verified",
    "donation_cancelled",
    "claim_released",
    "donation_expired",
    "system",
    "info",
    "success"
]


class NotificationBase(BaseModel):
    type: NotificationType = Field(
        ...,
        description="Type of notification event"
    )
    title: str = Field(
        ...,
        min_length=2,
        max_length=120,
        description="Short human-readable notification title"
    )
    message: str = Field(
        ...,
        min_length=2,
        max_length=500,
        description="Readable notification message details"
    )
    link: Optional[str] = Field(
        default=None,
        max_length=200,
        description="Safe internal frontend route (e.g. /shelter/requests or /restaurant/donations)"
    )


class NotificationCreate(NotificationBase):
    """
    Internal schema used for creating notifications on the backend.
    Note: recipientId is derived from authoritative server-side logic / Firebase UID,
    never trusted from a client-provided request body.
    """
    recipientId: str = Field(
        ...,
        min_length=1,
        max_length=128,
        description="Authoritative Firebase UID of the recipient"
    )


class NotificationResponse(NotificationBase):
    """
    Sanitized notification response model returned to the authenticated client.
    Guaranteed not to leak MongoDB internal `_id` or sensitive security material.
    """
    id: str = Field(..., description="Unique backend-generated notification identifier")
    recipientId: str = Field(..., description="Firebase UID of the recipient")
    read: bool = Field(default=False, description="Read receipt status flag")
    createdAt: str = Field(..., description="ISO 8601 UTC creation timestamp")


class UnreadCountResponse(BaseModel):
    """Response containing the count of unread notifications for the authenticated user."""
    unreadCount: int = Field(..., ge=0, description="Total count of unread notifications")


class MarkAllReadResponse(BaseModel):
    """Response returning the number of notifications marked as read."""
    modifiedCount: int = Field(..., ge=0, description="Total count of notifications modified")


class NotificationDeleteResponse(BaseModel):
    """Response returned upon successful notification deletion."""
    success: bool = Field(default=True, description="Deletion success indicator")
    id: str = Field(..., description="ID of the deleted notification")
    message: str = Field(default="Notification deleted successfully", description="Status message")
