import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import AuthContext from './AuthContext';
import {
  createDonation as createDonationApi,
  getDonations as getDonationsApi,
  getDonationById as getDonationByIdApi,
  getNearbyDonations as getNearbyDonationsApi,
  claimDonation as claimDonationApi,
  getPickupPin as getPickupPinApi,
  verifyPickup as verifyPickupApi,
  cancelDonation as cancelDonationApi
} from '../services/donationApi';
import {
  getNotifications as getNotificationsApi,
  getUnreadNotificationCount as getUnreadNotificationCountApi,
  markNotificationAsRead as markNotificationAsReadApi,
  markAllNotificationsAsRead as markAllNotificationsAsReadApi,
  deleteNotification as deleteNotificationApi
} from '../services/notificationApi';

/**
 * Format notification timestamp helper.
 * Converts ISO-8601 string or Date to human-readable relative time string.
 */
export const formatNotificationTimestamp = (isoString) => {
  if (!isoString) return 'Just now';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return 'Just now';
    const now = Date.now();
    const diffMs = now - date.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSec < 60) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  } catch {
    return 'Just now';
  }
};

const DonationContext = createContext(null);

export const NOTIFICATION_REFRESH_COOLDOWN_MS = 30000;

// Empty production export stubs
export const INITIAL_DONATIONS = [];
export const INITIAL_NOTIFICATIONS = [];

export const DonationProvider = ({ children }) => {
  // Safely access AuthContext (evaluates to null outside AuthProvider in standalone tests)
  const authContext = useContext(AuthContext);
  const user = authContext?.user || null;
  const isDemo = Boolean(user?.isDemo);

  // In-memory PIN store: NEVER written to localStorage, sessionStorage, or state logs
  const pickupPinsRef = useRef({});

  // Active state
  const [donations, setDonations] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [serverUnreadCount, setServerUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Synchronization refs to avoid duplicate fetches
  const lastSyncUserKeyRef = useRef(null);
  const currentUserKeyRef = useRef(null);
  const activeRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const actionInProgressRef = useRef(false);

  // Smart notification refresh tracking refs
  const lastNotificationRefreshTimeRef = useRef(0);
  const activeRefreshPromiseRef = useRef(null);
  const isRefreshingNotificationsRef = useRef(false);
  const notificationRefreshIdRef = useRef(0);
  const notificationsRef = useRef([]);

  // Keep notificationsRef synchronized with state
  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  // Compute a unique key representing current user identity
  const getUserKey = useCallback((u) => {
    return u ? `${u.id}:${Boolean(u.isDemo)}:${u.role || ''}` : 'unauthenticated';
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Demo test isolation safeguard
  useEffect(() => {
    if (isDemo && typeof localStorage !== 'undefined') {
      // Demo test isolation guard
    }
  }, [isDemo]);

  // ==========================================
  // Core Sync Function: Authenticated vs Public
  // ==========================================
  const syncDonations = useCallback(async (force = false, targetKey = null) => {
    const expectedKey = targetKey || getUserKey(user);

    if (!force && expectedKey === currentUserKeyRef.current && lastSyncUserKeyRef.current === expectedKey) {
      return;
    }
    lastSyncUserKeyRef.current = expectedKey;
    currentUserKeyRef.current = expectedKey;

    // Increment request token: any in-flight request is immediately marked stale
    const thisRequestId = ++activeRequestIdRef.current;

    // Reset sensitive in-memory PINs on user/role switch
    pickupPinsRef.current = {};

    if (isMountedRef.current) {
      // Clear previous user's data immediately so it never lingers or leaks across accounts
      setDonations([]);
      setNotifications([]);
      setServerUnreadCount(0);
      setLoading(true);
      setError(null);
    }

    try {
      // Public visitors browse available donations; authenticated users see personalized feeds
      let liveDonations = [];
      try {
        liveDonations = await getDonationsApi();
      } catch (donErr) {
        console.warn('[DonationContext] Live donations fetch error:', donErr.message);
        liveDonations = [];
      }

      // If user switched while request was in-flight, discard stale response
      if (
        !isMountedRef.current ||
        thisRequestId !== activeRequestIdRef.current ||
        expectedKey !== currentUserKeyRef.current
      ) {
        return;
      }

      setDonations(Array.isArray(liveDonations) ? liveDonations : []);

      // If user is authenticated, fetch their notifications and server unread count
      if (user) {
        try {
          const [userNotifs, unreadData] = await Promise.all([
            getNotificationsApi(),
            getUnreadNotificationCountApi().catch(() => ({ unreadCount: 0 }))
          ]);

          if (
            isMountedRef.current &&
            thisRequestId === activeRequestIdRef.current &&
            expectedKey === currentUserKeyRef.current
          ) {
            const formatted = Array.isArray(userNotifs)
              ? userNotifs.map((n) => ({
                ...n,
                timestamp: n.timestamp || formatNotificationTimestamp(n.createdAt)
              }))
              : [];
            setNotifications(formatted);
            setServerUnreadCount(
              typeof unreadData?.unreadCount === 'number'
                ? unreadData.unreadCount
                : formatted.filter((n) => !n.read).length
            );
            // Record initial load timestamp as refresh cooldown baseline
            lastNotificationRefreshTimeRef.current = Date.now();
          }
        } catch (notifErr) {
          console.warn('[DonationContext] Live notifications fetch error:', notifErr.message);
        }
      }

      if (isMountedRef.current && thisRequestId === activeRequestIdRef.current) {
        setLoading(false);
      }
    } catch (err) {
      if (
        isMountedRef.current &&
        thisRequestId === activeRequestIdRef.current &&
        expectedKey === currentUserKeyRef.current
      ) {
        setError(err.message || 'Failed to sync donation records.');
        setLoading(false);
      }
    }
  }, [user, getUserKey]);

  // Synchronize on user change
  useEffect(() => {
    const currentKey = getUserKey(user);
    if (currentKey !== currentUserKeyRef.current) {
      // Clear sensitive runtime PIN state on account switch or logout
      pickupPinsRef.current = {};
      lastNotificationRefreshTimeRef.current = 0;
      activeRefreshPromiseRef.current = null;
      isRefreshingNotificationsRef.current = false;
      syncDonations(true, currentKey);
    }
  }, [user, getUserKey, syncDonations]);

  // ==========================================
  // Public / Context Helper: Refresh Donations
  // ==========================================
  const refreshDonations = useCallback(async (params = {}) => {
    const expectedKey = currentUserKeyRef.current;
    const thisRequestId = ++activeRequestIdRef.current;

    setLoading(true);
    try {
      const liveDonations = await getDonationsApi(params);
      if (
        isMountedRef.current &&
        thisRequestId === activeRequestIdRef.current &&
        expectedKey === currentUserKeyRef.current
      ) {
        setDonations(Array.isArray(liveDonations) ? liveDonations : []);
        setError(null);
      }
      return liveDonations;
    } catch (err) {
      if (
        isMountedRef.current &&
        thisRequestId === activeRequestIdRef.current &&
        expectedKey === currentUserKeyRef.current
      ) {
        setError(err.message || 'Failed to refresh donations feed.');
      }
      throw err;
    } finally {
      if (isMountedRef.current && thisRequestId === activeRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  // ==========================================
  // 1. Add / Publish Donation (Restaurant)
  // ==========================================
  const addDonation = async (newDonation, restaurantUser = null) => {
    if (actionInProgressRef.current) {
      return null;
    }
    actionInProgressRef.current = true;
    setActionLoading(true);
    setError(null);

    const activeUser = restaurantUser || user;

    try {
      const payload = {
        foodName: newDonation.foodName?.trim(),
        category: newDonation.category,
        dietary: newDonation.dietary || 'Vegetarian',
        quantity: Number(newDonation.quantity),
        unit: newDonation.unit || 'meals',
        description: newDonation.description || '',
        preparedAt: newDonation.preparedAt,
        expiresAt: newDonation.expiresAt,
        pickupAddress: newDonation.pickupAddress || activeUser?.address,
        pickupLocation: newDonation.pickupLocation || activeUser?.location,
        pickupInstructions: newDonation.pickupInstructions || '',
        freshnessDeclaration: Boolean(newDonation.freshnessDeclaration)
      };

      const created = await createDonationApi(payload);

      if (isMountedRef.current) {
        setDonations((prev) => [created, ...prev]);

        const notif = {
          id: `notif-${Date.now()}`,
          title: 'Donation Listed Successfully',
          message: `Your donation "${created.foodName}" (${created.quantity} ${created.unit}) is now live on the network.`,
          timestamp: 'Just now',
          read: false,
          type: 'info',
          link: '/restaurant/donations'
        };
        setNotifications((prev) => [notif, ...prev]);
      }

      return created;
    } catch (err) {
      if (isMountedRef.current) {
        setError(err.response?.data?.detail || err.message || 'Failed to publish donation.');
      }
      throw err;
    } finally {
      actionInProgressRef.current = false;
      if (isMountedRef.current) {
        setActionLoading(false);
      }
    }
  };

  // Compatibility alias
  const createDonation = addDonation;

  // ==========================================
  // 2. Claim Donation (Shelter)
  // ==========================================
  const claimDonation = async (donationId, shelterUser = null, notes = '', estimatedArrival = '30 minutes') => {
    if (actionInProgressRef.current) {
      return null;
    }
    actionInProgressRef.current = true;
    setActionLoading(true);
    setError(null);

    try {
      const claimPayload = {
        pickupNotes: notes || '',
        estimatedArrival: estimatedArrival || '30 minutes'
      };

      const result = await claimDonationApi(donationId, claimPayload);

      // Store plaintext PIN strictly in runtime memory
      if (result?.pickupPin) {
        pickupPinsRef.current[donationId] = result.pickupPin;
      }

      if (isMountedRef.current) {
        setDonations((prev) => prev.map((d) => (d.id === donationId ? result : d)));
        refreshNotifications({}, { bypassCooldown: true }).catch(() => { });
      }

      return result;
    } catch (err) {
      if (isMountedRef.current) {
        setError(err.response?.data?.detail || err.message || 'Failed to claim donation.');
      }
      // On 409 conflict, trigger background refresh so local feed reflects real status
      if (err.response?.status === 409) {
        refreshDonations().catch(() => { });
      }
      throw err;
    } finally {
      actionInProgressRef.current = false;
      if (isMountedRef.current) {
        setActionLoading(false);
      }
    }
  };

  // ==========================================
  // 3. Retrieve Pickup PIN (Claimant Shelter)
  // ==========================================
  const getPickupPin = async (donationId) => {
    if (!donationId) return null;

    // 1. Check in-memory store first
    if (pickupPinsRef.current[donationId]) {
      return pickupPinsRef.current[donationId];
    }

    // 2. Real authenticated recovery from backend /pin endpoint
    try {
      const pinResponse = await getPickupPinApi(donationId);
      if (pinResponse?.pickupPin) {
        pickupPinsRef.current[donationId] = pinResponse.pickupPin;
        return pinResponse.pickupPin;
      }
      return null;
    } catch (err) {
      console.warn(`[DonationContext] Could not retrieve PIN for ${donationId}:`, err.message);
      throw err;
    }
  };

  // ==========================================
  // 4. Verify Physical Pickup (Restaurant)
  // ==========================================
  const verifyPickup = async (donationId, verificationCode) => {
    if (actionInProgressRef.current) {
      return null;
    }
    actionInProgressRef.current = true;
    setActionLoading(true);
    setError(null);

    try {
      const verified = await verifyPickupApi(donationId, verificationCode);

      // Invalidate PIN from memory
      delete pickupPinsRef.current[donationId];

      if (isMountedRef.current) {
        setDonations((prev) => prev.map((d) => (d.id === donationId ? verified : d)));
        refreshNotifications({}, { bypassCooldown: true }).catch(() => { });
      }

      return verified;
    } catch (err) {
      if (isMountedRef.current) {
        setError(err.response?.data?.detail || err.message || 'Pickup verification failed.');
      }
      throw err;
    } finally {
      actionInProgressRef.current = false;
      if (isMountedRef.current) {
        setActionLoading(false);
      }
    }
  };

  // ==========================================
  // 5. Update Status Helper (Backwards Compatibility)
  // ==========================================
  const updateDonationStatus = async (donationId, status, extra = {}) => {
    if (status === 'picked_up' && extra.verificationCode) {
      return verifyPickup(donationId, extra.verificationCode);
    }
    if (status === 'cancelled') {
      return cancelDonation(donationId, extra.reason || '');
    }

    console.warn(`[DonationContext] Arbitrary status change '${status}' ignored. Use verifyPickup or cancelDonation.`);
  };

  // ==========================================
  // 6. Cancel Donation / Release Claim
  // ==========================================
  const cancelDonation = async (donationId, reason = '') => {
    if (actionInProgressRef.current) {
      return null;
    }
    actionInProgressRef.current = true;
    setActionLoading(true);
    setError(null);

    try {
      let updatedDonation = await cancelDonationApi(donationId, { reason });

      if (!updatedDonation || !updatedDonation.id || !updatedDonation.status) {
        try {
          updatedDonation = await getDonationByIdApi(donationId);
        } catch {
          // preserve whatever was returned
        }
      }

      // Clear the relevant in-memory PIN after successful release/cancellation
      delete pickupPinsRef.current[donationId];

      if (isMountedRef.current && updatedDonation?.id) {
        setDonations((prev) =>
          prev.map((d) => (d.id === donationId ? { ...d, ...updatedDonation } : d))
        );
        refreshNotifications({}, { bypassCooldown: true }).catch(() => { });
      }

      return updatedDonation;
    } catch (err) {
      if (isMountedRef.current) {
        setError(err.response?.data?.detail || err.message || 'Failed to cancel donation.');
      }
      throw err;
    } finally {
      actionInProgressRef.current = false;
      if (isMountedRef.current) {
        setActionLoading(false);
      }
    }
  };

  // ==========================================
  // 7. Get Donation By ID
  // ==========================================
  const getDonationById = async (donationId) => {
    const existing = donations.find((d) => d.id === donationId);
    if (existing) return existing;

    try {
      const fetched = await getDonationByIdApi(donationId);
      return fetched;
    } catch (err) {
      console.warn(`[DonationContext] Could not fetch donation ${donationId}:`, err.message);
      return null;
    }
  };

  // ==========================================
  // 8. Geospatial Nearby Search
  // ==========================================
  const getNearbyDonations = async (params) => {
    try {
      return await getNearbyDonationsApi(params);
    } catch (err) {
      console.error('[DonationContext] Nearby search error:', err.message);
      return [];
    }
  };

  // ==========================================
  // Additional Helpers for Explicit Operation Names
  // ==========================================
  const loadRestaurantDonations = async (restaurantId = null) => {
    const targetId = restaurantId || user?.id;
    return refreshDonations({ restaurant_id: targetId });
  };

  const loadDonationDetails = getDonationById;
  const loadNearbyDonations = getNearbyDonations;

  // ==========================================
  // 9. Notification Handlers & Smart Refresh
  // ==========================================
  const refreshNotifications = useCallback(async (params = {}, options = {}) => {
    if (!user) {
      if (isMountedRef.current) {
        setNotifications([]);
        setServerUnreadCount(0);
      }
      return [];
    }

    const bypassCooldown = Boolean(
      options?.bypassCooldown ??
      params?.bypassCooldown ??
      options?.force ??
      params?.force ??
      false
    );

    const now = Date.now();

    // 1. In-flight request reuse: If an existing refresh for the SAME user account is already in-flight,
    // await that active request.
    if (
      activeRefreshPromiseRef.current &&
      activeRefreshPromiseRef.current.userKey === currentUserKeyRef.current &&
      activeRefreshPromiseRef.current.promise
    ) {
      return await activeRefreshPromiseRef.current.promise;
    }

    // 2. Throttling: Skip if within cooldown unless explicitly bypassed
    if (!bypassCooldown && (now - lastNotificationRefreshTimeRef.current < NOTIFICATION_REFRESH_COOLDOWN_MS)) {
      return notificationsRef.current;
    }

    const refreshId = ++notificationRefreshIdRef.current;
    const thisRequestId = activeRequestIdRef.current;
    const expectedKey = currentUserKeyRef.current;

    isRefreshingNotificationsRef.current = true;
    const requestRecord = {
      id: refreshId,
      requestId: thisRequestId,
      userKey: expectedKey,
      promise: null
    };
    activeRefreshPromiseRef.current = requestRecord;

    const queryParams = { ...params };
    delete queryParams.bypassCooldown;
    delete queryParams.force;

    const fetchPromise = (async () => {
      try {
        const [liveNotifs, unreadData] = await Promise.all([
          getNotificationsApi(queryParams),
          getUnreadNotificationCountApi().catch(() => ({ unreadCount: 0 }))
        ]);

        if (
          !isMountedRef.current ||
          thisRequestId !== activeRequestIdRef.current ||
          expectedKey !== currentUserKeyRef.current
        ) {
          return [];
        }

        const formatted = Array.isArray(liveNotifs)
          ? liveNotifs.map((n) => ({
            ...n,
            timestamp: n.timestamp || formatNotificationTimestamp(n.createdAt)
          }))
          : [];

        setNotifications(formatted);
        setServerUnreadCount(
          typeof unreadData?.unreadCount === 'number'
            ? unreadData.unreadCount
            : formatted.filter((n) => !n.read).length
        );

        // Successful refresh records the cooldown timestamp
        lastNotificationRefreshTimeRef.current = Date.now();
        return formatted;
      } catch (err) {
        if (
          isMountedRef.current &&
          thisRequestId === activeRequestIdRef.current &&
          expectedKey === currentUserKeyRef.current
        ) {
          console.warn('[DonationContext] refreshNotifications error:', err.message);
        }
        // Failed refresh does NOT update lastNotificationRefreshTimeRef!
        throw err;
      } finally {
        // Lock Ownership Check: Only release the lock if THIS request is still the active owner
        if (activeRefreshPromiseRef.current?.id === refreshId) {
          activeRefreshPromiseRef.current = null;
          isRefreshingNotificationsRef.current = false;
        }
      }
    })();

    requestRecord.promise = fetchPromise;
    return await fetchPromise;
  }, [user]);

  // Smart Notification Refresh Triggers: visibilitychange & window focus
  useEffect(() => {
    // Only register event listeners for real authenticated users (not public, not demo)
    if (!user || user.isDemo) {
      return;
    }

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        refreshNotifications({}, { bypassCooldown: false }).catch(() => { });
      }
    };

    const handleWindowFocus = () => {
      refreshNotifications({}, { bypassCooldown: false }).catch(() => { });
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleWindowFocus);
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleWindowFocus);
      }
    };
  }, [user, refreshNotifications]);

  const markAsRead = async (notificationId) => {
    // Optimistically mark read & decrement unread count
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
    );
    setServerUnreadCount((prev) => Math.max(0, prev - 1));

    try {
      const updated = await markNotificationAsReadApi(notificationId);
      if (isMountedRef.current && updated) {
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === notificationId
              ? {
                ...n,
                ...updated,
                timestamp: updated.timestamp || formatNotificationTimestamp(updated.createdAt)
              }
              : n
          )
        );
      }
      return updated;
    } catch (err) {
      console.error('[DonationContext] markAsRead error:', err.message);
      refreshNotifications({}, { bypassCooldown: true }).catch(() => { });
      throw err;
    }
  };

  const markAllAsRead = async () => {
    // Optimistically mark all read & clear unread count
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setServerUnreadCount(0);

    try {
      const res = await markAllNotificationsAsReadApi();
      return res;
    } catch (err) {
      console.error('[DonationContext] markAllAsRead error:', err.message);
      refreshNotifications({}, { bypassCooldown: true }).catch(() => { });
      throw err;
    }
  };

  const deleteNotification = async (notificationId) => {
    // Optimistically remove from state & update count if unread
    let wasUnread = false;
    setNotifications((prev) => {
      const target = prev.find((n) => n.id === notificationId);
      if (target && !target.read) {
        wasUnread = true;
      }
      return prev.filter((n) => n.id !== notificationId);
    });

    if (wasUnread) {
      setServerUnreadCount((prev) => Math.max(0, prev - 1));
    }

    try {
      await deleteNotificationApi(notificationId);
    } catch (err) {
      console.error('[DonationContext] deleteNotification error:', err.message);
      refreshNotifications({}, { bypassCooldown: true }).catch(() => { });
      throw err;
    }
  };

  const markNotificationAsRead = markAsRead;
  const markAllNotificationsAsRead = markAllAsRead;

  const unreadCount = isDemo
    ? 0
    : serverUnreadCount;

  return (
    <DonationContext.Provider
      value={{
        donations,
        notifications,
        unreadCount,
        markAsRead,
        markNotificationAsRead,
        markAllAsRead,
        markAllNotificationsAsRead,
        deleteNotification,
        refreshNotifications,
        loading,
        error,
        actionLoading,
        refreshDonations,
        addDonation,
        createDonation,
        updateDonationStatus,
        claimDonation,
        getPickupPin,
        verifyPickup,
        cancelDonation,
        getDonationById,
        loadDonationDetails,
        getNearbyDonations,
        loadNearbyDonations,
        loadRestaurantDonations,
        isDemo
      }}
    >
      {children}
    </DonationContext.Provider>
  );
};

export const useDonations = () => {
  const context = useContext(DonationContext);
  if (!context) {
    throw new Error('useDonations must be used within a DonationProvider');
  }
  return context;
};

export default DonationContext;
