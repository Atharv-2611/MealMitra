import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useDonations } from '../../context/DonationContext';
import { Button } from '../../components/common/Button';
import { Badge, CategoryBadge } from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import {
  Heart,
  Search,
  MapPin,
  Building2,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  Copy,
  Check,
  Clock,
  Loader2
} from 'lucide-react';

export const MyRequestsPage = () => {
  const { user } = useAuth();
  const { donations, cancelDonation, getPickupPin, actionLoading } = useDonations();

  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [cancelModalItem, setCancelModalItem] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isReleasing, setIsReleasing] = useState(false);
  const [releaseError, setReleaseError] = useState('');
  const [releaseSuccessNotice, setReleaseSuccessNotice] = useState('');

  const [pinModalData, setPinModalData] = useState(null);
  const [retrievingPinId, setRetrievingPinId] = useState(null);
  const [pinErrorModal, setPinErrorModal] = useState(null);
  const [copiedPin, setCopiedPin] = useState(false);

  // Strict ownership filtering:
  // - Real authenticated shelter: strictly matches d.claimedBy?.shelterId === user.id.
  //   Never uses fallback shelter ID, and never uses permissive status-based conditions.
  // - Demo user: isolated to demo shelter ID fixtures ('user-shel-202') or user.id if demo.
  const isDemoMode = Boolean(user?.isDemo);
  const myRequests = donations.filter((d) => {
    if (!d.claimedBy?.shelterId) return false;
    if (isDemoMode) {
      const demoShelterId = user?.id || 'user-shel-202';
      return d.claimedBy.shelterId === demoShelterId;
    }
    return Boolean(user?.id && d.claimedBy.shelterId === user.id);
  });

  const filteredRequests = myRequests.filter((item) => {
    if (statusFilter === 'all') return true;
    return item.status === statusFilter;
  });

  // Open release modal for an active claim
  const handleOpenReleaseModal = (item) => {
    setCancelModalItem(item);
    setCancelReason('');
    setReleaseError('');
  };

  const handleCloseReleaseModal = () => {
    if (isReleasing) return;
    setCancelModalItem(null);
    setCancelReason('');
    setReleaseError('');
  };

  // Connect release action to cancelDonation()
  const handleCancelClaim = async () => {
    if (!cancelModalItem || isReleasing || actionLoading) return;
    setIsReleasing(true);
    setReleaseError('');

    try {
      const reasonText = cancelReason.trim() || 'Reservation released by shelter';
      const result = await cancelDonation(cancelModalItem.id, reasonText);

      // Backend distinction: unexpired returns 'available', expired returns 'expired'
      const outcomeStatus = result?.status || 'released';
      if (outcomeStatus === 'available') {
        setReleaseSuccessNotice(
          `Reservation for "${cancelModalItem.foodName}" successfully released back to live surplus feed.`
        );
      } else if (outcomeStatus === 'expired') {
        setReleaseSuccessNotice(
          `Reservation for "${cancelModalItem.foodName}" released as expired.`
        );
      } else {
        setReleaseSuccessNotice(
          `Reservation for "${cancelModalItem.foodName}" successfully released.`
        );
      }

      setCancelModalItem(null);
      setCancelReason('');
    } catch (err) {
      console.error('[MyRequestsPage] Claim release failed:', err);
      const errMsg =
        err.response?.data?.detail ||
        err.message ||
        'Failed to release reservation. Please try again.';
      setReleaseError(errMsg);
    } finally {
      setIsReleasing(false);
    }
  };

  // Secure PIN retrieval for claimed donations
  const handleViewPin = async (item) => {
    if (!item || retrievingPinId) return;

    // Defense-in-depth ownership verification
    const shelterId = isDemoMode ? (user?.id || 'user-shel-202') : user?.id;
    if (!shelterId || item.claimedBy?.shelterId !== shelterId) {
      setPinErrorModal({
        message: 'You are not authorized to view the pickup PIN for this donation.'
      });
      return;
    }

    setRetrievingPinId(item.id);
    try {
      const pin = await getPickupPin(item.id);
      if (!pin) {
        setPinErrorModal({
          message: 'Pickup PIN is no longer active or could not be found for this donation.'
        });
        return;
      }

      setPinModalData({
        donation: item,
        pin
      });
      setCopiedPin(false);
    } catch (err) {
      console.error('[MyRequestsPage] Could not retrieve PIN:', err);
      let errMsg = 'Failed to retrieve pickup PIN. Please check your connection and try again.';
      if (err.response?.status === 403) {
        errMsg = 'Forbidden: You are not authorized to view the pickup PIN for this reservation.';
      } else if (err.response?.status === 404) {
        errMsg = 'The pickup PIN for this reservation has expired or has already been verified.';
      } else if (err.response?.status === 400) {
        errMsg = err.response?.data?.detail || 'Pickup PIN is only available for active claimed reservations.';
      } else if (err.response?.data?.detail) {
        errMsg = err.response.data.detail;
      }
      setPinErrorModal({ message: errMsg });
    } finally {
      setRetrievingPinId(null);
    }
  };

  const handleCopyPin = (pin) => {
    if (!pin) return;
    navigator.clipboard?.writeText(pin).then(() => {
      setCopiedPin(true);
      setTimeout(() => setCopiedPin(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-[#e3e8ee] gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-light text-[#0d253d] tracking-tight">
            My Food Requests & Pickups
          </h1>
          <p className="text-xs sm:text-sm text-[#64748d] mt-1 font-light">
            Coordinate ongoing collections, retrieve kitchen dispatch instructions, and log distributions.
          </p>
        </div>

        <Link to="/shelter/browse">
          <Button variant="primary" size="md" icon={Search} spark>
            Browse More Food
          </Button>
        </Link>
      </div>

      {/* Release Success Flash Banner */}
      {releaseSuccessNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium text-emerald-800">{releaseSuccessNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setReleaseSuccessNotice('')}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer font-medium text-sm leading-none"
            aria-label="Dismiss banner"
          >
            ✕
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto p-1 bg-[#f6f9fc] border border-[#e3e8ee] rounded-full max-w-fit">
        {['all', 'claimed', 'picked_up', 'cancelled', 'expired'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-full capitalize transition-all cursor-pointer whitespace-nowrap ${
              statusFilter === st
                ? 'bg-white text-[#533afd] shadow-xs'
                : 'text-[#64748d] hover:text-[#0d253d]'
            }`}
          >
            {st === 'claimed'
              ? 'Scheduled Pickup'
              : st === 'picked_up'
              ? 'Picked Up'
              : st.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Requests Table / Cards */}
      <div className="bg-white border border-[#e3e8ee] rounded-xl shadow-stripe-1 overflow-hidden">
        {filteredRequests.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-[#f6f9fc] border border-[#e3e8ee] text-[#64748d] flex items-center justify-center mx-auto">
              <Heart className="w-6 h-6 text-[#ea2261]" />
            </div>
            <h3 className="text-base font-normal text-[#0d253d]">
              No claimed requests in this view
            </h3>
            <p className="text-xs text-[#64748d] max-w-sm mx-auto font-light">
              Explore the live food directory to reserve available surplus meals for your community.
            </p>
            <div className="pt-2">
              <Link to="/shelter/browse">
                <Button variant="primary" size="sm">
                  Browse Surplus Directory
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e3e8ee] bg-[#f6f9fc] text-[11px] font-semibold text-[#64748d] uppercase tracking-wider">
                  <th className="py-3 px-4 md:px-6">Donation & Donor</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Portions</th>
                  <th className="py-3 px-4">Pickup Window</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e3e8ee] text-xs sm:text-sm font-light text-[#273951]">
                {filteredRequests.map((item) => (
                  <tr key={item.id} className="hover:bg-[#f6f9fc]/60 transition-colors">
                    <td className="py-4 px-4 md:px-6">
                      <p className="font-normal text-[#0d253d]">{item.foodName}</p>
                      <p className="text-[11px] text-[#64748d] flex items-center gap-1 mt-0.5">
                        <Building2 className="w-3 h-3 text-[#533afd]" />
                        <span>{item.restaurantName}</span>
                      </p>
                    </td>
                    <td className="py-4 px-4">
                      <CategoryBadge category={item.category} />
                    </td>
                    <td className="py-4 px-4 font-medium text-[#0d253d] tnum">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-4 px-4">
                      <p className="text-rose-600 font-normal tnum">
                        {new Date(item.expiresAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </p>
                      <p className="text-[11px] text-[#64748d] tnum">
                        {new Date(item.expiresAt).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric'
                        })}
                      </p>
                    </td>
                    <td className="py-4 px-4">
                      <Badge variant={item.status === 'expired' ? 'neutral' : item.status}>
                        {item.status === 'claimed'
                          ? 'Pickup Scheduled'
                          : item.status === 'picked_up'
                          ? 'Picked Up'
                          : item.status.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="py-4 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="subtle"
                          size="sm"
                          onClick={() => setSelectedRequest(item)}
                        >
                          Details
                        </Button>

                        {item.status === 'claimed' && (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={KeyRound}
                              onClick={() => handleViewPin(item)}
                              disabled={retrievingPinId === item.id}
                            >
                              {retrievingPinId === item.id ? 'Loading...' : 'View PIN'}
                            </Button>

                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => handleOpenReleaseModal(item)}
                              disabled={isReleasing || retrievingPinId === item.id}
                            >
                              Release
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Details Modal */}
      <Modal
        isOpen={Boolean(selectedRequest)}
        onClose={() => setSelectedRequest(null)}
        title={selectedRequest?.foodName || 'Pickup Details'}
        subtitle={`Listing Ref: ${selectedRequest?.id}`}
      >
        {selectedRequest && (
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="p-4 bg-[#f6f9fc] rounded-xl border border-[#e3e8ee] space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748d]">
                Donor Establishment
              </span>
              <p className="text-base font-normal text-[#0d253d]">
                {selectedRequest.restaurantName}
              </p>
              <div className="flex items-start gap-1.5 text-[#273951]">
                <MapPin className="w-3.5 h-3.5 text-[#533afd] shrink-0 mt-0.5" />
                <span>{selectedRequest.pickupAddress}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 py-2 border-y border-[#e3e8ee] text-xs">
              <div>
                <span className="text-[#64748d] block">Portion Quantity:</span>
                <span className="font-medium text-[#0d253d] tnum">
                  {selectedRequest.quantity} {selectedRequest.unit}
                </span>
              </div>
              <div>
                <span className="text-[#64748d] block">Dietary Standard:</span>
                <span className="font-normal text-[#0d253d]">{selectedRequest.dietary}</span>
              </div>
              <div>
                <span className="text-[#64748d] block">Cooked / Prepared:</span>
                <span className="tnum text-[#273951]">{new Date(selectedRequest.preparedAt).toLocaleString()}</span>
              </div>
              <div>
                <span className="text-[#64748d] block">Expiry Deadline:</span>
                <span className="font-medium text-rose-600 tnum">{new Date(selectedRequest.expiresAt).toLocaleString()}</span>
              </div>
            </div>

            <div>
              <span className="text-xs font-medium text-[#0d253d] block mb-1">
                Dispatch Instructions from Kitchen
              </span>
              <p className="p-3 rounded-lg bg-[#f6f9fc] text-xs text-[#273951] leading-relaxed border border-[#e3e8ee]">
                {selectedRequest.pickupInstructions || 'Report to reception or service dock.'}
              </p>
            </div>

            {selectedRequest.cancellationReason && (
              <div>
                <span className="text-xs font-medium text-rose-700 block mb-1">
                  Cancellation / Release Reason
                </span>
                <p className="p-3 rounded-lg bg-rose-50 text-xs text-rose-800 leading-relaxed border border-rose-200">
                  {selectedRequest.cancellationReason}
                </p>
              </div>
            )}

            {selectedRequest.claimedBy?.notes && (
              <div>
                <span className="text-xs font-medium text-[#0d253d] block mb-1">
                  Logistics & Handover Notes
                </span>
                <p className="p-3 rounded-lg bg-[#f6f9fc] text-xs text-[#273951] leading-relaxed border border-[#e3e8ee]">
                  {selectedRequest.claimedBy.notes}
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#e3e8ee]">
              {selectedRequest.status === 'claimed' && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={KeyRound}
                  onClick={() => handleViewPin(selectedRequest)}
                  disabled={retrievingPinId === selectedRequest.id}
                >
                  {retrievingPinId === selectedRequest.id ? 'Retrieving PIN...' : 'View Pickup PIN'}
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSelectedRequest(null)}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Pickup PIN Modal */}
      <Modal
        isOpen={Boolean(pinModalData)}
        onClose={() => setPinModalData(null)}
        title="Pickup Verification PIN"
        subtitle={`Present to kitchen staff upon arrival: ${pinModalData?.donation?.foodName || ''}`}
      >
        {pinModalData && (
          <div className="space-y-5 text-center">
            {/* PIN Presentation Box */}
            <div className="p-6 bg-[#f6f9fc] border border-[#e3e8ee] rounded-2xl space-y-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748d]">
                4-Digit Handover Code
              </span>
              <div
                data-testid="pickup-pin-display"
                className="text-4xl font-mono font-bold text-[#533afd] tracking-[0.35em] pl-3 py-2 select-all"
              >
                {pinModalData.pin}
              </div>
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => handleCopyPin(pinModalData.pin)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium text-[#533afd] bg-white border border-[#e3e8ee] hover:bg-[#f6f9fc] transition-colors cursor-pointer"
                >
                  {copiedPin ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Copied to Clipboard</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-[#64748d] max-w-sm mx-auto font-light leading-relaxed">
                Provide this 4-digit code to the donor kitchen staff. They will enter it on their terminal to verify and complete the handoff.
              </p>
            </div>

            {/* Donation Summary */}
            <div className="p-3.5 bg-white border border-[#e3e8ee] rounded-xl space-y-2 text-xs text-left">
              <div className="flex justify-between text-[#64748d]">
                <span>Donor Kitchen:</span>
                <span className="font-medium text-[#0d253d]">{pinModalData.donation.restaurantName}</span>
              </div>
              <div className="flex justify-between text-[#64748d]">
                <span>Portions:</span>
                <span className="font-medium text-[#0d253d]">
                  {pinModalData.donation.quantity} {pinModalData.donation.unit}
                </span>
              </div>
              <div className="flex justify-between text-[#64748d]">
                <span>Pickup Address:</span>
                <span className="font-medium text-[#0d253d] text-right max-w-xs truncate">
                  {pinModalData.donation.pickupAddress}
                </span>
              </div>
              <div className="flex justify-between text-rose-600 font-medium">
                <span>Must Collect Before:</span>
                <span className="tnum">
                  {new Date(pinModalData.donation.expiresAt).toLocaleString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    month: 'short',
                    day: 'numeric'
                  })}
                </span>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-[#e3e8ee]">
              <Button
                variant="subtle"
                size="sm"
                onClick={() => setPinModalData(null)}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* PIN Error Modal */}
      <Modal
        isOpen={Boolean(pinErrorModal)}
        onClose={() => setPinErrorModal(null)}
        title="Unable to Retrieve PIN"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-medium text-rose-900">Pickup PIN Unavailable</p>
              <p>{pinErrorModal?.message}</p>
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <Button
              variant="subtle"
              size="sm"
              onClick={() => setPinErrorModal(null)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      </Modal>

      {/* Cancel / Release Request Modal */}
      <Modal
        isOpen={Boolean(cancelModalItem)}
        onClose={handleCloseReleaseModal}
        title="Release Reserved Food Donation"
        subtitle={`Release batch "${cancelModalItem?.foodName}"?`}
      >
        <div className="space-y-4 text-xs sm:text-sm">
          <p className="text-xs text-[#64748d] font-light leading-relaxed">
            If your vehicle or volunteer is unable to collect this batch, releasing it will immediately return the food to the live feed so another shelter can rescue it before expiry.
          </p>

          {/* Release Error Alert */}
          {releaseError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-medium text-rose-900">Release Failed</span>
                <p>{releaseError}</p>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#0d253d] mb-1">
              Release Reason (Optional)
            </label>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              disabled={isReleasing}
              placeholder="e.g. Volunteer vehicle delayed or distribution capacity full"
              className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] disabled:bg-[#f6f9fc] disabled:cursor-not-allowed"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#e3e8ee]">
            <Button
              variant="subtle"
              size="sm"
              onClick={handleCloseReleaseModal}
              disabled={isReleasing}
            >
              Keep Reservation
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleCancelClaim}
              disabled={isReleasing}
            >
              {isReleasing ? 'Releasing...' : 'Release Batch for Other NGOs'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
