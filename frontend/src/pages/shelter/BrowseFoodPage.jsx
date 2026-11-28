import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useDonations } from '../../context/DonationContext';
import { Button } from '../../components/common/Button';
import { Badge, CategoryBadge } from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import { LocationPickerMap } from '../../components/common/LocationPickerMap';
import SpotlightCard from '../../components/reactbits/SpotlightCard';
import {
  Search,
  MapPin,
  UtensilsCrossed,
  ShieldCheck,
  Building2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Key
} from 'lucide-react';

export const BrowseFoodPage = () => {
  const { user } = useAuth();
  const {
    donations,
    claimDonation,
    getPickupPin,
    refreshDonations,
    actionLoading
  } = useDonations();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [claimModalDonation, setClaimModalDonation] = useState(null);
  const [pickupNotes, setPickupNotes] = useState('');
  const [estimatedArrival, setEstimatedArrival] = useState('30 minutes');
  const [isClaiming, setIsClaiming] = useState(false);
  const [claimError, setClaimError] = useState('');
  const [claimSuccessData, setClaimSuccessData] = useState(null);
  const [retrievingPinId, setRetrievingPinId] = useState(null);

  // Available food donations (excludes claimed/picked_up/cancelled)
  const availableItems = donations.filter((d) => d.status === 'available');

  // Active claims belonging to this shelter (for PIN retrieval & tracking)
  const myClaimedBatches = donations.filter((d) => {
    if (d.status !== 'claimed') return false;
    const shelterId = user?.id || (user?.isDemo ? 'user-shel-202' : null);
    return shelterId && d.claimedBy?.shelterId === shelterId;
  });

  const filteredItems = availableItems.filter((item) => {
    const matchesSearch =
      item.foodName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.restaurantName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.pickupAddress.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory =
      selectedCategory === 'All' ? true : item.category === selectedCategory;

    const matchesVeg = vegOnly ? item.dietary === 'Vegetarian' : true;

    return matchesSearch && matchesCategory && matchesVeg;
  });

  const handleOpenClaimModal = (item) => {
    if (!user) {
      navigate('/login', { state: { returnTo: '/shelter/browse' } });
      return;
    }
    setClaimError('');
    setClaimModalDonation(item);
  };

  const handleConfirmClaim = async () => {
    if (!claimModalDonation || isClaiming || actionLoading) return;
    setIsClaiming(true);
    setClaimError('');

    try {
      // Connect claim action to context with actual supported arguments
      const result = await claimDonation(
        claimModalDonation.id,
        user,
        pickupNotes.trim(),
        estimatedArrival
      );

      if (!result) return;

      // Extract plaintext PIN returned by backend claim endpoint or fetch via getPickupPin
      let pin = result.pickupPin;
      if (!pin) {
        try {
          pin = await getPickupPin(claimModalDonation.id);
        } catch {
          pin = null;
        }
      }

      // Display the PIN and confirmed claim details in success modal
      setClaimSuccessData({
        donation: { ...claimModalDonation, ...result },
        pin: pin || 'N/A'
      });

      // Clear claim modal form state
      setClaimModalDonation(null);
      setPickupNotes('');
      setEstimatedArrival('30 minutes');
    } catch (err) {
      console.error('[BrowseFoodPage] Claim error:', err);
      let errorMsg = 'Failed to reserve food batch. Please try again.';
      if (err.response?.status === 409) {
        errorMsg = 'This donation has already been claimed by another shelter or has expired.';
        // Refresh feed so user sees updated available listings
        refreshDonations().catch(() => {});
      } else if (err.response?.status === 401) {
        errorMsg = 'Authentication required. Please log in with your shelter account.';
      } else if (err.response?.status === 403) {
        errorMsg = 'Only registered shelter accounts can reserve food donations.';
      } else if (err.response?.status === 429) {
        errorMsg = 'Too many attempts. Please wait a few moments before trying again.';
      } else if (err.response?.data?.detail) {
        const detail = err.response.data.detail;
        errorMsg = typeof detail === 'string' ? detail : JSON.stringify(detail);
      } else if (err.message) {
        errorMsg = err.message;
      }
      setClaimError(errorMsg);
    } finally {
      setIsClaiming(false);
    }
  };

  // Re-retrieve PIN on demand / after page refresh
  const handleRetrievePin = async (donation) => {
    setRetrievingPinId(donation.id);
    try {
      const pin = await getPickupPin(donation.id);
      setClaimSuccessData({
        donation,
        pin: pin || 'N/A'
      });
    } catch (err) {
      console.error('[BrowseFoodPage] Could not retrieve PIN:', err);
    } finally {
      setRetrievingPinId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-10 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-[#e3e8ee] gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-light text-[#0d253d] tracking-tight">
            Browse Available Surplus Food
          </h1>
          <p className="text-xs sm:text-sm text-[#64748d] mt-1 font-light">
            Real-time surplus batches posted by commercial restaurants and caterers ready for dispatch.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#64748d] bg-[#f6f9fc] border border-[#e3e8ee] px-3.5 py-1.5 rounded-full">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span className="font-medium text-[#0d253d] tnum">{availableItems.length}</span>
          <span>batches actively listed</span>
        </div>
      </div>

      {/* Active Claims Banner (Allows retrieving PIN again after refresh) */}
      {myClaimedBatches.length > 0 && (
        <div className="p-4 sm:p-5 rounded-xl bg-[#eef2ff] border border-[#c7d2fe] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#533afd] animate-pulse"></span>
              <h2 className="text-xs sm:text-sm font-semibold text-[#0d253d] uppercase tracking-wider">
                My Active Food Reservations ({myClaimedBatches.length})
              </h2>
            </div>
            <span className="text-xs text-[#533afd] font-medium">
              Pick up before scheduled expiry
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {myClaimedBatches.map((batch) => (
              <div
                key={`active-${batch.id}`}
                className="bg-white p-3.5 rounded-lg border border-[#e0e7ff] flex items-center justify-between gap-3 shadow-xs"
              >
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs sm:text-sm font-medium text-[#0d253d] truncate">
                    {batch.foodName}
                  </h4>
                  <p className="text-[11px] text-[#64748d] truncate mt-0.5">
                    {batch.restaurantName} • {batch.quantity} {batch.unit}
                  </p>
                  <p className="text-[11px] text-rose-600 font-medium tnum mt-0.5">
                    Expires: {new Date(batch.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={retrievingPinId === batch.id}
                  onClick={() => handleRetrievePin(batch)}
                  className="shrink-0 text-xs"
                >
                  {retrievingPinId === batch.id ? 'Loading...' : 'View Pickup PIN'}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filtering Bar */}
      <div className="bg-white border border-[#e3e8ee] rounded-xl p-4 sm:p-5 shadow-stripe-1 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="md:col-span-8 relative">
            <Search className="w-4 h-4 text-[#64748d] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="browse-search-input"
              placeholder="Search by dish name, restaurant or area (e.g. Lower Parel, Biryani, Bread)..."
              className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md pl-10 pr-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
            />
          </div>

          {/* Pure Veg Toggle */}
          <div className="md:col-span-4 flex items-center justify-end">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-[#0d253d] select-none">
              <input
                type="checkbox"
                checked={vegOnly}
                onChange={(e) => setVegOnly(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-[#533afd] focus:ring-[#533afd]"
              />
              <span>Pure Vegetarian Only</span>
            </label>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-[#e3e8ee]">
          <span className="text-[11px] font-semibold text-[#64748d] uppercase tracking-wider mr-2 shrink-0">
            Category:
          </span>
          {['All', 'Cooked Meals', 'Bakery', 'Raw Produce', 'Packaged'].map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                selectedCategory === cat
                  ? 'bg-[#533afd] text-white shadow-xs'
                  : 'bg-[#f6f9fc] text-[#64748d] hover:text-[#0d253d] hover:bg-[#eef0ff]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Food Listings Grid */}
      {filteredItems.length === 0 ? (
        <div className="p-16 text-center bg-white border border-[#e3e8ee] rounded-xl shadow-stripe-1 space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#f6f9fc] border border-[#e3e8ee] text-[#64748d] flex items-center justify-center mx-auto">
            <UtensilsCrossed className="w-6 h-6" />
          </div>
          <h3 className="text-base font-normal text-[#0d253d]">
            No surplus food found matching your criteria
          </h3>
          <p className="text-xs text-[#64748d] max-w-sm mx-auto font-light">
            Try resetting your filters or check back in a few minutes as new restaurant batches are posted continuously.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredItems.map((item) => (
            <SpotlightCard
              key={item.id}
              spotlightColor="#533afd"
              className="flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <CategoryBadge category={item.category} />
                  <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full uppercase tnum">
                    Available
                  </span>
                </div>

                <h3 className="text-lg font-normal text-[#0d253d] tracking-tight mb-1">
                  {item.foodName}
                </h3>

                <p className="text-xs text-[#64748d] mb-3 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#533afd]" />
                  <span>{item.restaurantName}</span>
                </p>

                <p className="text-xs text-[#273951] mb-4 line-clamp-2 font-light leading-relaxed">
                  {item.description}
                </p>

                <div className="space-y-2 py-3 border-y border-[#e3e8ee] text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#64748d]">Portions Available:</span>
                    <span className="font-medium text-[#0d253d] tnum">
                      {item.quantity} {item.unit}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748d]">Dietary:</span>
                    <span className="font-normal text-[#0d253d]">{item.dietary}</span>
                  </div>
                  <div className="flex justify-between text-rose-600 font-normal">
                    <span>Safe Until:</span>
                    <span className="font-medium tnum">
                      {new Date(item.expiresAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-1.5 text-xs text-[#64748d] mt-3">
                  <MapPin className="w-3.5 h-3.5 text-[#533afd] shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{item.pickupAddress}</span>
                </div>
              </div>

              <div className="mt-5 pt-3">
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  spark
                  data-testid="claim-donation-btn"
                  onClick={() => handleOpenClaimModal(item)}
                >
                  Claim Donation Batch
                </Button>
              </div>
            </SpotlightCard>
          ))}
        </div>
      )}

      {/* Claim Confirmation Modal */}
      <Modal
        isOpen={Boolean(claimModalDonation)}
        onClose={() => {
          if (!isClaiming) {
            setClaimModalDonation(null);
            setClaimError('');
          }
        }}
        title="Confirm Surplus Food Reservation"
        subtitle={`Reserving: ${claimModalDonation?.foodName} (${claimModalDonation?.quantity} ${claimModalDonation?.unit})`}
      >
        {claimModalDonation && (
          <div className="space-y-4 text-xs sm:text-sm">
            {claimError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{claimError}</span>
              </div>
            )}

            <div className="p-3.5 bg-[#f6f9fc] rounded-lg border border-[#e3e8ee] space-y-1.5">
              <p className="text-xs text-[#64748d]">
                Donor Kitchen: <strong className="text-[#0d253d]">{claimModalDonation.restaurantName}</strong>
              </p>
              <p className="text-xs text-[#64748d]">
                Pickup Location: <strong className="text-[#0d253d]">{claimModalDonation.pickupAddress}</strong>
              </p>
              <p className="text-xs text-rose-600 font-medium tnum">
                Must be picked up before: {new Date(claimModalDonation.expiresAt).toLocaleString([], { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' })}
              </p>
            </div>

            {/* Restaurant Pickup Location Map */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#0d253d]">
                  Restaurant Pickup Location
                </label>
                {(() => {
                  const coords = claimModalDonation.pickupLocation?.coordinates;
                  const hasValid = Boolean(
                    coords &&
                    Array.isArray(coords) &&
                    coords.length === 2 &&
                    typeof coords[0] === 'number' &&
                    typeof coords[1] === 'number' &&
                    !isNaN(coords[0]) &&
                    !isNaN(coords[1])
                  );
                  if (!hasValid) return null;
                  const lon = Number(coords[0]);
                  const lat = Number(coords[1]);
                  return (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${lat},${lon}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-[#533afd] hover:underline font-medium inline-flex items-center gap-1"
                    >
                      <span>Open in Google Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  );
                })()}
              </div>

              {(() => {
                const coords = claimModalDonation.pickupLocation?.coordinates;
                const hasValid = Boolean(
                  coords &&
                  Array.isArray(coords) &&
                  coords.length === 2 &&
                  typeof coords[0] === 'number' &&
                  typeof coords[1] === 'number' &&
                  !isNaN(coords[0]) &&
                  !isNaN(coords[1])
                );
                if (hasValid) {
                  const lon = Number(coords[0]); // GeoJSON [longitude, latitude]
                  const lat = Number(coords[1]);
                  return (
                    <div className="rounded-xl overflow-hidden border border-[#e3e8ee] shadow-stripe-1">
                      <LocationPickerMap
                        key={`claim-map-${claimModalDonation.id}`}
                        latitude={lat}
                        longitude={lon}
                        address={`${claimModalDonation.restaurantName} - ${claimModalDonation.pickupAddress}`}
                        isEditable={false}
                        height="200px"
                      />
                    </div>
                  );
                }
                return (
                  <div className="p-3 bg-[#f6f9fc] border border-[#e3e8ee] rounded-xl text-xs text-[#64748d] flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#a8c3de] shrink-0" />
                    <span>
                      Map coordinates unavailable for this listing. Please follow the textual address: <strong>{claimModalDonation.pickupAddress}</strong>
                    </span>
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0d253d] mb-1">
                Estimated Volunteer / Van Arrival Window *
              </label>
              <select
                value={estimatedArrival}
                onChange={(e) => setEstimatedArrival(e.target.value)}
                className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd]"
              >
                <option value="30 minutes">Within 30 minutes</option>
                <option value="45 minutes">Within 45 minutes</option>
                <option value="1 hour">Within 1 hour</option>
                <option value="2 hours">Within 2 hours</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0d253d] mb-1">
                Pickup Notes & Driver Details (Optional)
              </label>
              <input
                type="text"
                value={pickupNotes}
                onChange={(e) => setPickupNotes(e.target.value)}
                placeholder="e.g. Volunteer Ramesh arriving in white Tata Ace (MH-01-AB-1234)"
                className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd]"
              />
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                By confirming, you agree to inspect temperature and food integrity at the kitchen dock and adhere to sanitary distribution guidelines.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#e3e8ee]">
              <Button
                variant="subtle"
                size="sm"
                disabled={isClaiming}
                onClick={() => setClaimModalDonation(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isClaiming || actionLoading}
                onClick={handleConfirmClaim}
                data-testid="claim-confirm-submit"
                spark
              >
                {isClaiming || actionLoading ? 'Reserving...' : 'Confirm Claim & Notify Kitchen'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Claim Success & Pickup PIN Modal */}
      <Modal
        isOpen={Boolean(claimSuccessData)}
        onClose={() => setClaimSuccessData(null)}
        title="Reservation Confirmed!"
        subtitle="One-Time Pickup Verification Code"
      >
        {claimSuccessData && (
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-semibold text-emerald-900 text-xs sm:text-sm">
                  Batch Reserved for {claimSuccessData.donation.foodName}
                </h4>
                <p className="text-emerald-800 text-xs mt-0.5 leading-relaxed">
                  Your reservation is confirmed. Kitchen staff has been notified of your estimated arrival.
                </p>
              </div>
            </div>

            {/* Verification Code Box */}
            <div className="p-5 bg-[#f6f9fc] border border-[#e3e8ee] rounded-xl text-center space-y-1.5 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748d]">
                Pickup Verification Code (PIN)
              </span>
              <div
                data-testid="pickup-pin-display"
                className="text-3xl sm:text-4xl font-mono font-bold tracking-widest text-[#533afd] py-1 select-all"
              >
                {claimSuccessData.pin}
              </div>
              <p className="text-[11px] text-[#64748d] max-w-sm mx-auto">
                Present this 4-digit code to the kitchen dispatch team at pickup to verify handoff.
              </p>
            </div>

            {/* Pickup Location Details */}
            <div className="p-3.5 bg-white border border-[#e3e8ee] rounded-xl space-y-2 text-xs">
              <div className="flex justify-between text-[#64748d]">
                <span>Donor Kitchen:</span>
                <span className="font-medium text-[#0d253d]">{claimSuccessData.donation.restaurantName}</span>
              </div>
              <div className="flex justify-between text-[#64748d]">
                <span>Quantity:</span>
                <span className="font-medium text-[#0d253d]">{claimSuccessData.donation.quantity} {claimSuccessData.donation.unit}</span>
              </div>
              <div className="flex justify-between text-[#64748d]">
                <span>Pickup Address:</span>
                <span className="font-medium text-[#0d253d] text-right max-w-xs">{claimSuccessData.donation.pickupAddress}</span>
              </div>
              <div className="flex justify-between text-rose-600 font-medium">
                <span>Must Collect Before:</span>
                <span className="tnum">
                  {new Date(claimSuccessData.donation.expiresAt).toLocaleString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    month: 'short',
                    day: 'numeric'
                  })}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#e3e8ee]">
              <Button
                variant="subtle"
                size="sm"
                data-testid="claim-modal-close"
                onClick={() => setClaimSuccessData(null)}
              >
                Close & Browse More
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setClaimSuccessData(null);
                  navigate('/shelter/requests');
                }}
                spark
              >
                Go to My Requests
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
