import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useDonations } from '../../context/DonationContext';
import { Button } from '../../components/common/Button';
import { Badge, CategoryBadge } from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import {
  UtensilsCrossed,
  PlusCircle,
  Search,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  X,
  KeyRound,
  AlertCircle
} from 'lucide-react';

export const MyDonationsPage = () => {
  const { user } = useAuth();
  const {
    donations,
    verifyPickup,
    cancelDonation,
    refreshDonations,
    actionLoading
  } = useDonations();
  const location = useLocation();
  const navigate = useNavigate();

  // Initialize flash message from React Router location state if present
  const [flashMessage, setFlashMessage] = useState(() => location.state?.successMessage || '');

  // Immediately consume navigation state so refresh or back-navigation does not re-trigger it
  useEffect(() => {
    if (location.state?.successMessage) {
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state?.successMessage, location.pathname, navigate]);

  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDonation, setSelectedDonation] = useState(null);

  // Verification PIN modal state
  const [verifyModalItem, setVerifyModalItem] = useState(null);
  const [pinCode, setPinCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [verifySuccessNotice, setVerifySuccessNotice] = useState('');

  // Cancellation modal state
  const [cancelModalItem, setCancelModalItem] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [cancelSuccessNotice, setCancelSuccessNotice] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  // Strict ownership filtering:
  // - Real authenticated restaurant: strictly matches d.restaurantId === user.id.
  //   Never uses fallback restaurant ID, and never uses permissive role-based conditions.
  // - Demo user: isolated to demo restaurant ID fixtures ('user-rest-101') or user.id if demo.
  const isDemoMode = Boolean(user?.isDemo);
  const myDonations = donations.filter((d) => {
    if (!d.restaurantId) return false;
    if (isDemoMode) {
      const demoRestId = user?.id || 'user-rest-101';
      return d.restaurantId === demoRestId;
    }
    return Boolean(user?.id && d.restaurantId === user.id);
  });

  const query = searchQuery.trim().toLowerCase();
  const filteredDonations = myDonations.filter((item) => {
    const matchesStatus =
      statusFilter === 'all' ? true : item.status === statusFilter;
    const matchesSearch =
      !query ||
      (item.foodName || '').toLowerCase().includes(query) ||
      (item.id || '').toLowerCase().includes(query) ||
      (item.category || '').toLowerCase().includes(query);
    return matchesStatus && matchesSearch;
  });

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setCurrentPage(1);
  };

  const handleStatusFilterChange = (st) => {
    setStatusFilter(st);
    setCurrentPage(1);
  };

  const totalPages = Math.ceil(filteredDonations.length / ITEMS_PER_PAGE) || 1;
  const safeCurrentPage = Math.min(Math.max(currentPage, 1), totalPages);
  const startIndex = (safeCurrentPage - 1) * ITEMS_PER_PAGE;
  const paginatedDonations = filteredDonations.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  // Handover PIN verification handlers
  const handleOpenVerifyModal = (item) => {
    if (item.status !== 'claimed') return;
    setVerifyModalItem(item);
    setPinCode('');
    setVerifyError('');
  };

  const handleCloseVerifyModal = () => {
    if (isVerifying) return;
    setVerifyModalItem(null);
    setPinCode('');
    setVerifyError('');
  };

  const handleConfirmVerifyPickup = async (e) => {
    if (e) e.preventDefault();
    if (!verifyModalItem || isVerifying || actionLoading) return;

    const trimmedCode = pinCode.trim();
    if (!trimmedCode || trimmedCode.length < 4 || trimmedCode.length > 10) {
      setVerifyError('Please enter a valid 4 to 10-character pickup code provided by the shelter.');
      return;
    }

    setIsVerifying(true);
    setVerifyError('');

    try {
      await verifyPickup(verifyModalItem.id, trimmedCode);

      setVerifySuccessNotice(
        `Pickup verified successfully for "${verifyModalItem.foodName}". Batch marked as picked up.`
      );
      // Clear PIN input only after successful verification
      setPinCode('');
      setVerifyModalItem(null);
      if (selectedDonation?.id === verifyModalItem.id) {
        setSelectedDonation(null);
      }
    } catch (err) {
      console.error('[MyDonationsPage] verifyPickup failed:', err);
      const status = err.response?.status;
      const detail = err.response?.data?.detail;

      if (status === 409) {
        setVerifyError(
          detail || 'Donation status conflict or listing expired. Refreshing feed...'
        );
        try {
          if (refreshDonations) await refreshDonations();
        } catch {}
      } else if (status === 429) {
        setVerifyError(
          detail || 'Maximum verification attempts exceeded. Pickup verification is locked.'
        );
      } else if (status === 400) {
        setVerifyError(
          detail || 'Invalid verification code. Please check the PIN provided by the shelter.'
        );
      } else if (status === 403) {
        setVerifyError(
          detail || 'Forbidden: You are not authorized to verify pickup for this donation.'
        );
      } else {
        setVerifyError(
          detail || err.message || 'Pickup verification failed. Please try again.'
        );
      }
      // Note: pinCode is preserved on recoverable errors so the user can easily adjust without full re-typing
    } finally {
      setIsVerifying(false);
    }
  };

  // Cancellation handlers
  const handleOpenCancelModal = (item) => {
    setCancelModalItem(item);
    setCancelReason('');
    setCancelError('');
  };

  const handleCloseCancelModal = () => {
    if (isCancelling) return;
    setCancelModalItem(null);
    setCancelReason('');
    setCancelError('');
  };

  const handleConfirmCancel = async () => {
    if (!cancelModalItem || isCancelling || actionLoading) return;
    setIsCancelling(true);
    setCancelError('');

    try {
      const reasonText = cancelReason.trim() || 'Cancelled by donor restaurant';
      await cancelDonation(cancelModalItem.id, reasonText);

      setCancelSuccessNotice(
        `Donation listing "${cancelModalItem.foodName}" was cancelled.`
      );
      setCancelModalItem(null);
      setCancelReason('');
      if (selectedDonation?.id === cancelModalItem.id) {
        setSelectedDonation(null);
      }
    } catch (err) {
      console.error('[MyDonationsPage] cancelDonation failed:', err);
      const errMsg =
        err.response?.data?.detail ||
        err.message ||
        'Failed to cancel donation. Please try again.';
      setCancelError(errMsg);
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-10 space-y-6">
      {/* Success Flash Banner */}
      {flashMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium text-emerald-800">{flashMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setFlashMessage('')}
            className="text-emerald-700 hover:text-emerald-900 p-1 rounded-md hover:bg-emerald-100 transition-colors shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Verification Success Banner */}
      {verifySuccessNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium text-emerald-800">{verifySuccessNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setVerifySuccessNotice('')}
            className="text-emerald-700 hover:text-emerald-900 p-1 rounded-md hover:bg-emerald-100 transition-colors shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Cancellation Success Banner */}
      {cancelSuccessNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium text-emerald-800">{cancelSuccessNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setCancelSuccessNotice('')}
            className="text-emerald-700 hover:text-emerald-900 p-1 rounded-md hover:bg-emerald-100 transition-colors shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-[#e3e8ee] gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-light text-[#0d253d] tracking-tight">
            My Food Donations
          </h1>
          <p className="text-xs sm:text-sm text-[#64748d] mt-1 font-light">
            Monitor surplus listings, track NGO collection statuses, and verify distributions.
          </p>
        </div>

        <Link to="/restaurant/donate">
          <Button variant="primary" size="md" icon={PlusCircle} spark>
            Donate Food
          </Button>
        </Link>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748d] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={handleSearchChange}
            placeholder="Search by food name, ID or category..."
            className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
          />
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto p-1 bg-[#f6f9fc] border border-[#e3e8ee] rounded-full">
          {['all', 'available', 'claimed', 'picked_up', 'cancelled', 'expired'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => handleStatusFilterChange(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-full capitalize transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-[#533afd] shadow-xs'
                  : 'text-[#64748d] hover:text-[#0d253d]'
              }`}
            >
              {st === 'picked_up' ? 'Picked Up' : st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Donations Table */}
      <div className="bg-white border border-[#e3e8ee] rounded-xl shadow-stripe-1 overflow-hidden">
        {filteredDonations.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-[#f6f9fc] border border-[#e3e8ee] text-[#64748d] flex items-center justify-center mx-auto">
              <UtensilsCrossed className="w-6 h-6 text-[#533afd]" />
            </div>
            <h3 className="text-base font-normal text-[#0d253d]">
              No donations found
            </h3>
            <p className="text-xs text-[#64748d] max-w-sm mx-auto font-light">
              {searchQuery || statusFilter !== 'all'
                ? 'Try adjusting your search criteria or filter to see more listings.'
                : 'You have not published any surplus food donations yet.'}
            </p>
            {!searchQuery && statusFilter === 'all' && (
              <div className="pt-2">
                <Link to="/restaurant/donate">
                  <Button variant="primary" size="sm">
                    Publish First Donation
                  </Button>
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e3e8ee] bg-[#f6f9fc] text-[11px] font-semibold text-[#64748d] uppercase tracking-wider">
                  <th className="py-3 px-4 md:px-6">Food Batch</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Portions</th>
                  <th className="py-3 px-4">Claimed By</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e3e8ee] text-xs sm:text-sm font-light text-[#273951]">
                {paginatedDonations.map((item) => (
                  <tr key={item.id} className="hover:bg-[#f6f9fc]/60 transition-colors">
                    <td className="py-4 px-4 md:px-6">
                      <p className="font-normal text-[#0d253d]">{item.foodName}</p>
                      <p className="text-[11px] text-[#64748d] tnum mt-0.5">{item.id}</p>
                    </td>
                    <td className="py-4 px-4">
                      <CategoryBadge category={item.category} />
                    </td>
                    <td className="py-4 px-4 font-medium text-[#0d253d] tnum">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-4 px-4">
                      {item.claimedBy ? (
                        <div>
                          <p className="font-normal text-[#0d253d]">
                            {item.claimedBy.shelterName}
                          </p>
                          <p className="text-[11px] text-[#64748d] tnum">
                            {item.claimedBy.contactPhone}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[#64748d] italic text-xs">Unclaimed</span>
                      )}
                    </td>
                    <td className="py-4 px-4">
                      <Badge variant={item.status === 'expired' ? 'neutral' : item.status}>
                        {item.status === 'picked_up' ? 'Picked Up' : item.status.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="py-4 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="subtle"
                          size="sm"
                          onClick={() => setSelectedDonation(item)}
                        >
                          View
                        </Button>

                        {item.status === 'claimed' && (
                          <Button
                            variant="primary"
                            size="sm"
                            icon={KeyRound}
                            data-testid="verify-handover-btn"
                            onClick={() => handleOpenVerifyModal(item)}
                            disabled={isVerifying || isCancelling}
                          >
                            Verify Handover
                          </Button>
                        )}

                        {item.status === 'available' && (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => handleOpenCancelModal(item)}
                            disabled={isCancelling || isVerifying}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {filteredDonations.length > 0 && (
          <div className="px-4 md:px-6 py-3.5 border-t border-[#e3e8ee] bg-[#fdfdfe] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748d]">
            <div className="tnum font-light text-xs">
              Showing <span className="font-medium text-[#0d253d]">{startIndex + 1}</span> to{' '}
              <span className="font-medium text-[#0d253d]">
                {Math.min(startIndex + ITEMS_PER_PAGE, filteredDonations.length)}
              </span>{' '}
              of <span className="font-medium text-[#0d253d]">{filteredDonations.length}</span> donations
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  disabled={safeCurrentPage === 1}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-[#e3e8ee] bg-white text-[#273951] hover:bg-[#f6f9fc] hover:text-[#0d253d] disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-xs font-medium cursor-pointer"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>

                <div className="flex items-center gap-1 px-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setCurrentPage(pageNum)}
                      className={`w-7 h-7 rounded-full text-xs font-medium transition-colors flex items-center justify-center tnum cursor-pointer ${
                        safeCurrentPage === pageNum
                          ? 'bg-[#533afd] text-white shadow-2xs'
                          : 'text-[#273951] hover:bg-[#f6f9fc] hover:text-[#0d253d]'
                      }`}
                      aria-label={`Page ${pageNum}`}
                      aria-current={safeCurrentPage === pageNum ? 'page' : undefined}
                    >
                      {pageNum}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  disabled={safeCurrentPage === totalPages}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-[#e3e8ee] bg-white text-[#273951] hover:bg-[#f6f9fc] hover:text-[#0d253d] disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-xs font-medium cursor-pointer"
                  aria-label="Next page"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Details Modal */}
      <Modal
        isOpen={Boolean(selectedDonation)}
        onClose={() => setSelectedDonation(null)}
        title={selectedDonation?.foodName || 'Donation Details'}
        subtitle={`Reference ID: ${selectedDonation?.id}`}
      >
        {selectedDonation && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between pb-3 border-b border-[#e3e8ee]">
              <span className="text-xs text-[#64748d]">Current Status</span>
              <Badge variant={selectedDonation.status === 'expired' ? 'neutral' : selectedDonation.status}>
                {selectedDonation.status === 'picked_up' ? 'Picked Up' : selectedDonation.status.replace('_', ' ')}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className="text-xs text-[#64748d] block">Category</span>
                <span className="font-normal text-[#0d253d]">{selectedDonation.category}</span>
              </div>
              <div>
                <span className="text-xs text-[#64748d] block">Quantity</span>
                <span className="font-medium text-[#0d253d] tnum">
                  {selectedDonation.quantity} {selectedDonation.unit}
                </span>
              </div>
              <div>
                <span className="text-xs text-[#64748d] block">Preparation Time</span>
                <span className="text-xs text-[#273951] tnum">
                  {selectedDonation.preparedAt ? new Date(selectedDonation.preparedAt).toLocaleString() : 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-xs text-[#64748d] block">Expiry Deadline</span>
                <span className="text-xs text-rose-600 font-medium tnum">
                  {selectedDonation.expiresAt ? new Date(selectedDonation.expiresAt).toLocaleString() : 'N/A'}
                </span>
              </div>
            </div>

            <div>
              <span className="text-xs text-[#64748d] block mb-1">Description</span>
              <p className="text-xs text-[#273951] bg-[#f6f9fc] p-3 rounded-lg border border-[#e3e8ee] leading-relaxed">
                {selectedDonation.description || 'No additional description provided.'}
              </p>
            </div>

            <div>
              <span className="text-xs text-[#64748d] block mb-1">Pickup Instructions</span>
              <p className="text-xs text-[#273951] leading-relaxed">
                {selectedDonation.pickupInstructions || 'Standard kitchen dispatch gate.'}
              </p>
            </div>

            {selectedDonation.claimedBy && (
              <div className="p-4 rounded-xl bg-[#eef0ff] border border-[#b9b9f9]/40 space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4434d4] block">
                  Claimed Organization Details
                </span>
                <p className="text-sm font-medium text-[#0d253d]">
                  {selectedDonation.claimedBy.shelterName}
                </p>
                <p className="text-xs text-[#64748d]">
                  Phone: {selectedDonation.claimedBy.contactPhone}
                </p>
                {selectedDonation.claimedBy.expectedPickupTime && (
                  <p className="text-xs text-[#64748d] tnum">
                    Scheduled pickup: {new Date(selectedDonation.claimedBy.expectedPickupTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-[#e3e8ee]">
              {selectedDonation.status === 'claimed' && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={KeyRound}
                  onClick={() => {
                    const itemToVerify = selectedDonation;
                    handleOpenVerifyModal(itemToVerify);
                  }}
                  disabled={isVerifying || isCancelling}
                >
                  Verify Handover
                </Button>
              )}
              <Button
                variant="subtle"
                size="sm"
                onClick={() => setSelectedDonation(null)}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Handover Verification PIN Modal */}
      <Modal
        isOpen={Boolean(verifyModalItem)}
        onClose={handleCloseVerifyModal}
        title="Verify Physical Handover"
        subtitle={`Enter pickup PIN for batch "${verifyModalItem?.foodName}"`}
      >
        <form onSubmit={handleConfirmVerifyPickup} className="space-y-4">
          <p className="text-xs text-[#64748d] font-light leading-relaxed">
            The shelter volunteer or vehicle driver will provide a 4-digit code. Enter it below to verify and complete the handover.
          </p>

          {/* Conflict or Error Alert */}
          {verifyError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-medium text-rose-900">Verification Failed</span>
                <p>{verifyError}</p>
              </div>
            </div>
          )}

          {/* Claim Summary */}
          {verifyModalItem && (
            <div className="p-3 bg-[#f6f9fc] border border-[#e3e8ee] rounded-xl text-xs space-y-1.5 text-[#273951]">
              <div className="flex justify-between">
                <span className="text-[#64748d]">Claiming NGO:</span>
                <span className="font-medium text-[#0d253d]">
                  {verifyModalItem.claimedBy?.shelterName || 'Registered Shelter'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748d]">Portions:</span>
                <span className="font-medium text-[#0d253d] tnum">
                  {verifyModalItem.quantity} {verifyModalItem.unit}
                </span>
              </div>
              {verifyModalItem.claimedBy?.contactPhone && (
                <div className="flex justify-between">
                  <span className="text-[#64748d]">Contact:</span>
                  <span className="tnum">{verifyModalItem.claimedBy.contactPhone}</span>
                </div>
              )}
            </div>
          )}

          {/* PIN Input */}
          <div>
            <label className="block text-xs font-medium text-[#0d253d] mb-1.5">
              Pickup Verification PIN (from Shelter Volunteer)
            </label>
            <input
              type="text"
              autoFocus
              maxLength={10}
              data-testid="handover-pin-input"
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value.replace(/[^0-9a-zA-Z]/g, ''))}
              placeholder="e.g. 4829"
              disabled={isVerifying}
              className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-lg px-4 py-2.5 text-center font-mono text-xl tracking-[0.25em] focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] disabled:bg-[#f6f9fc] disabled:cursor-not-allowed"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#e3e8ee]">
            <Button
              variant="subtle"
              size="sm"
              onClick={handleCloseVerifyModal}
              disabled={isVerifying}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              data-testid="handover-pin-submit"
              disabled={isVerifying || pinCode.trim().length < 4}
            >
              {isVerifying ? 'Verifying...' : 'Confirm Handover'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Confirmation Modal */}
      <Modal
        isOpen={Boolean(cancelModalItem)}
        onClose={handleCloseCancelModal}
        title="Cancel Food Donation"
        subtitle={`Are you sure you want to cancel listing ${cancelModalItem?.id}?`}
      >
        <div className="space-y-4">
          <p className="text-xs text-[#64748d] font-light">
            Once cancelled, shelters will no longer be able to discover or reserve this batch.
          </p>

          {/* Cancellation Error Banner */}
          {cancelError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-medium text-rose-900">Cancellation Failed</span>
                <p>{cancelError}</p>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#0d253d] mb-1">
              Cancellation Reason (Optional)
            </label>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              disabled={isCancelling}
              placeholder="e.g. Consumed internally or cold chain compromised"
              className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] disabled:bg-[#f6f9fc] disabled:cursor-not-allowed"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#e3e8ee]">
            <Button
              variant="subtle"
              size="sm"
              onClick={handleCloseCancelModal}
              disabled={isCancelling}
            >
              Keep Listing
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleConfirmCancel}
              disabled={isCancelling}
            >
              {isCancelling ? 'Cancelling...' : 'Confirm Cancellation'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
