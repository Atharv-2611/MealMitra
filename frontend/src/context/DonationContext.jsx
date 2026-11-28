import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from './AuthContext';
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
 * Format ISO 8601 UTC timestamp to relative human-readable string for notification cards.
 * Preserves existing component expectations in NotificationsPage without requiring component edits.
 */
export const formatNotificationTimestamp = (isoDateStr) => {
  if (!isoDateStr) return 'Just now';
  try {
    const date = new Date(isoDateStr);
    if (isNaN(date.getTime())) return 'Just now';
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour}h ago`;
    const diffDay = Math.floor(diffHour / 24);
    if (diffDay === 1) return 'Yesterday';
    if (diffDay < 7) return `${diffDay}d ago`;
    return date.toLocaleDateString();
  } catch {
    return 'Just now';
  }
};

const DonationContext = createContext(null);

export const NOTIFICATION_REFRESH_COOLDOWN_MS = 30000;

const DEMO_DONATIONS_STORAGE_KEY = 'mealmitra_demo_donations';
const DEMO_NOTIFICATIONS_STORAGE_KEY = 'mealmitra_demo_notifications';

// Initial demo fixtures preserved for offline and demo mode isolation
export const INITIAL_DONATIONS = [
  // --- Available Surplus Food (Ready for Shelter Claim across all categories) ---
  {
    id: 'DON-2026-081',
    restaurantId: 'user-rest-101',
    restaurantName: 'The Royal Kitchen & Caterers',
    foodName: 'Paneer Butter Masala & Steamed Basmati Rice',
    category: 'Cooked Meals',
    dietary: 'Vegetarian',
    quantity: 45,
    unit: 'meals',
    description: 'Freshly prepared corporate catering surplus. Stored in high-grade insulated cambro containers at >65°C.',
    preparedAt: '2026-11-14T13:30',
    expiresAt: '2026-11-14T23:30',
    pickupAddress: '42 Senapati Bapat Marg, Lower Parel, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8295, 18.9986]
    },
    pickupInstructions: 'Enter through Service Gate 2, report to Chef Manoj at the kitchen dispatch dock.',
    freshnessDeclaration: true,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    createdAt: '2026-11-14T14:00:00Z'
  },
  {
    id: 'DON-2026-083',
    restaurantId: 'user-rest-305',
    restaurantName: 'Taj Confectioneries & Deli',
    foodName: 'Multigrain Veg Sandwiches & Fresh Seasonal Fruit Bowls',
    category: 'Cooked Meals',
    dietary: 'Vegetarian',
    quantity: 35,
    unit: 'packs',
    description: 'Hygienically pre-packed sandwiches and chilled fruit bowls, refrigerated at 4°C.',
    preparedAt: '2026-11-14T12:00',
    expiresAt: '2026-11-14T23:45',
    pickupAddress: 'Bandra West, Hill Road, Near Mehboob Studio, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8258, 19.0544]
    },
    pickupInstructions: 'Call store manager on arrival for dock release.',
    freshnessDeclaration: true,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    createdAt: '2026-11-14T13:45:00Z'
  },
  {
    id: 'DON-2026-084',
    restaurantId: 'user-rest-410',
    restaurantName: 'Green Garden Banquet Hall',
    foodName: 'Hyderabadi Veg Biryani & Cucumber Mint Raita',
    category: 'Cooked Meals',
    dietary: 'Vegetarian',
    quantity: 80,
    unit: 'meals',
    description: 'Wedding banquet lunch surplus prepared under standard culinary hygiene protocols.',
    preparedAt: '2026-11-14T14:30',
    expiresAt: '2026-11-15T02:00',
    pickupAddress: 'Andheri East, MIDC Central Road, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8697, 19.1197]
    },
    pickupInstructions: 'Security cabin at Gate 1 will guide to kitchen dock.',
    freshnessDeclaration: true,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    createdAt: '2026-11-14T15:00:00Z'
  },
  {
    id: 'DON-2026-090',
    restaurantId: 'user-rest-501',
    restaurantName: 'Amul Fresh Dairy Depot',
    foodName: 'Pasteurised Toned Milk Pouches (500ml crates)',
    category: 'Dairy',
    dietary: 'Vegetarian',
    quantity: 40,
    unit: 'litres',
    description: 'Surplus morning distribution crates held continuously in refrigerated cold room at 3°C.',
    preparedAt: '2026-11-14T06:00',
    expiresAt: '2026-11-16T18:00',
    pickupAddress: 'Kurla West, Near Kurla Railway Terminus, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8797, 19.0688]
    },
    pickupInstructions: 'Cold storage dock 3. Bring thermal carrier boxes or insulated bags.',
    freshnessDeclaration: true,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    createdAt: '2026-11-14T08:00:00Z'
  },
  {
    id: 'DON-2026-091',
    restaurantId: 'user-rest-502',
    restaurantName: 'Kisan Mandi Central Distribution',
    foodName: 'Farm Fresh Tomatoes, Capsicum & Golden Potatoes',
    category: 'Raw Produce',
    dietary: 'Vegetarian',
    quantity: 65,
    unit: 'kg',
    description: 'Grade-A wholesale agricultural produce crates sorted and crate-packed today.',
    preparedAt: '2026-11-14T07:00',
    expiresAt: '2026-11-17T20:00',
    pickupAddress: 'APMC Market Yard Phase 2, Vashi, Navi Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.9982, 19.0760]
    },
    pickupInstructions: 'Wholesale Shed 14. Loading helpers on site will assist loading your van.',
    freshnessDeclaration: true,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    createdAt: '2026-11-14T08:30:00Z'
  },
  {
    id: 'DON-2026-092',
    restaurantId: 'user-rest-503',
    restaurantName: 'Metro Cash & Carry Hub',
    foodName: 'Nutritious Multigrain Oats & High-Fiber Biscuit Packs',
    category: 'Packaged Foods',
    dietary: 'Vegetarian',
    quantity: 50,
    unit: 'boxes',
    description: 'Unopened sealed manufacturer distribution overstock in original corrugated master cartons.',
    preparedAt: '2026-11-14T09:00',
    expiresAt: '2026-12-30T23:59',
    pickupAddress: 'Bhandup West, LBS Marg, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.9328, 19.1528]
    },
    pickupInstructions: 'Customer service dispatch desk at Entry Gate B.',
    freshnessDeclaration: true,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    createdAt: '2026-11-14T10:00:00Z'
  },
  {
    id: 'DON-2026-093',
    restaurantId: 'user-rest-504',
    restaurantName: 'Madras Cafe & Catering',
    foodName: 'Steamed Idlis, Medu Vadas & Vegetable Sambar with Chutney',
    category: 'Cooked Meals',
    dietary: 'Vegetarian',
    quantity: 70,
    unit: 'meals',
    description: 'Morning corporate seminar surplus packed piping hot in sealed food-grade containers.',
    preparedAt: '2026-11-14T11:00',
    expiresAt: '2026-11-14T22:30',
    pickupAddress: 'King\'s Circle, Matunga East, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8561, 19.0269]
    },
    pickupInstructions: 'Direct kitchen gate on Telang Road. Very close to Matunga station.',
    freshnessDeclaration: true,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    createdAt: '2026-11-14T11:30:00Z'
  },
  {
    id: 'DON-2026-094',
    restaurantId: 'user-rest-505',
    restaurantName: 'Theobroma Artisan Bakery',
    foodName: 'Fresh Multigrain Loaves, Burger Buns & Cinnamon Rolls',
    category: 'Bakery',
    dietary: 'Vegetarian',
    quantity: 35,
    unit: 'boxes',
    description: 'Artisan bakery surplus from morning bake cycle.',
    preparedAt: '2026-11-14T10:30',
    expiresAt: '2026-11-15T18:00',
    pickupAddress: 'Palladium Mall Service Dock, Lower Parel, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8258, 18.9950]
    },
    pickupInstructions: 'Rear service entrance basement level 1.',
    freshnessDeclaration: true,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    createdAt: '2026-11-14T12:00:00Z'
  },
  {
    id: 'DON-2026-095',
    restaurantId: 'user-rest-506',
    restaurantName: 'Punjab Grill Corporate Caterers',
    foodName: 'Dal Makhani, Subz Miloni & Tandoori Roti Combo',
    category: 'Cooked Meals',
    dietary: 'Vegetarian',
    quantity: 50,
    unit: 'meals',
    description: 'Executive luncheon surplus held in insulated hot cambros at >70°C.',
    preparedAt: '2026-11-14T13:00',
    expiresAt: '2026-11-14T23:00',
    pickupAddress: 'BKC G-Block, Platina Building, Bandra Kurla Complex, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8683, 19.0626]
    },
    pickupInstructions: 'Report to Platina basement kitchen loading bay dock 2.',
    freshnessDeclaration: true,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    createdAt: '2026-11-14T13:30:00Z'
  },

  // --- Active Scheduled Pickups (Claimed by Anandam Food Relief Shelter) ---
  {
    id: 'DON-2026-082',
    restaurantId: 'user-rest-101',
    restaurantName: 'The Royal Kitchen & Caterers',
    foodName: 'Whole Wheat Breads & Artisan Croissant Assortment',
    category: 'Bakery',
    dietary: 'Vegetarian',
    quantity: 28,
    unit: 'boxes',
    description: 'Unsold premium morning bake batches. Packed cleanly in food-safe sealed bakery crates.',
    preparedAt: '2026-11-14T08:00',
    expiresAt: '2026-11-15T14:00',
    pickupAddress: '42 Senapati Bapat Marg, Lower Parel, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8295, 18.9986]
    },
    pickupInstructions: 'Reception counter, ask for Bakery Supervisor Duty Officer.',
    freshnessDeclaration: true,
    status: 'claimed',
    claimedBy: {
      shelterId: 'user-shel-202',
      shelterName: 'Anandam Food Relief Shelter',
      contactPhone: '+91 99302 77810',
      expectedPickupTime: '2026-11-14T20:30',
      notes: 'Insulated van MH-02-EE-4412 dispatched with 2 shelter volunteers.'
    },
    claimedAt: '2026-11-14T15:30:00Z',
    createdAt: '2026-11-14T11:00:00Z'
  },
  {
    id: 'DON-2026-085',
    restaurantId: 'user-rest-507',
    restaurantName: 'Grand Hyatt Banquet Kitchen',
    foodName: 'Steamed Jeera Rice & Rajma Masala with Tawa Roti',
    category: 'Cooked Meals',
    dietary: 'Vegetarian',
    quantity: 55,
    unit: 'meals',
    description: 'Corporate summit dinner surplus. Packed in heavy-duty food-grade insulated cambro containers.',
    preparedAt: '2026-11-14T16:00',
    expiresAt: '2026-11-15T01:30',
    pickupAddress: 'Off Western Express Highway, Santacruz East, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8517, 19.0790]
    },
    pickupInstructions: 'Security Gate 4, inform security for Banquet Kitchen Dock 2.',
    freshnessDeclaration: true,
    status: 'claimed',
    claimedBy: {
      shelterId: 'user-shel-202',
      shelterName: 'Anandam Food Relief Shelter',
      contactPhone: '+91 99302 77810',
      expectedPickupTime: '2026-11-14T21:45',
      notes: 'Volunteer driver Ramesh en route with hot holding cambros.'
    },
    claimedAt: '2026-11-14T17:15:00Z',
    createdAt: '2026-11-14T16:15:00Z'
  },

  // --- Completed Pickups / Distributed History by Anandam Shelter ---
  {
    id: 'DON-2026-079',
    restaurantId: 'user-rest-101',
    restaurantName: 'The Royal Kitchen & Caterers',
    foodName: 'Yellow Dal Tadka, Whole Wheat Roti & Mixed Veg',
    category: 'Cooked Meals',
    dietary: 'Vegetarian',
    quantity: 60,
    unit: 'meals',
    description: 'Seminar lunch surplus packed in insulated hot containers.',
    preparedAt: '2026-11-13T19:00',
    expiresAt: '2026-11-14T04:00',
    pickupAddress: '42 Senapati Bapat Marg, Lower Parel, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8295, 18.9986]
    },
    pickupInstructions: 'Kitchen loading bay dock.',
    freshnessDeclaration: true,
    status: 'picked_up',
    claimedBy: {
      shelterId: 'user-shel-202',
      shelterName: 'Anandam Food Relief Shelter',
      contactPhone: '+91 99302 77810',
      notes: 'Successfully distributed to 60 beneficiaries at Dharavi Community Center.'
    },
    claimedAt: '2026-11-13T20:15:00Z',
    completedAt: '2026-11-13T21:30:00Z',
    createdAt: '2026-11-13T19:30:00Z'
  },
  {
    id: 'DON-2026-077',
    restaurantId: 'user-rest-101',
    restaurantName: 'The Royal Kitchen & Caterers',
    foodName: 'Vegetable Cutlets & Mint Coriander Dip',
    category: 'Cooked Meals',
    dietary: 'Vegetarian',
    quantity: 30,
    unit: 'packs',
    description: 'Evening tea snack surplus, packed hot in foil trays.',
    preparedAt: '2026-11-12T16:00',
    expiresAt: '2026-11-12T22:00',
    pickupAddress: '42 Senapati Bapat Marg, Lower Parel, Mumbai',
    pickupLocation: {
      type: 'Point',
      coordinates: [72.8295, 18.9986]
    },
    pickupInstructions: 'Dispatch desk.',
    freshnessDeclaration: true,
    status: 'picked_up',
    claimedBy: {
      shelterId: 'user-shel-202',
      shelterName: 'Anandam Food Relief Shelter',
      contactPhone: '+91 99302 77810',
      notes: 'Distributed as evening snack for shelter children education batch.'
    },
    claimedAt: '2026-11-12T17:30:00Z',
    completedAt: '2026-11-12T18:45:00Z',
    createdAt: '2026-11-12T16:30:00Z'
  }
];

export const INITIAL_NOTIFICATIONS = [
  {
    id: 'notif-shel-1',
    title: 'New Food Surplus Alert',
    message: 'Madras Cafe posted 70 meals of "Steamed Idlis & Sambar" in Matunga East (800m away from your center).',
    timestamp: '15 minutes ago',
    read: false,
    type: 'food_available',
    link: '/shelter/browse'
  },
  {
    id: 'notif-shel-2',
    title: 'Upcoming Collection Reminder',
    message: 'Pickup at Grand Hyatt Banquet (55 meals) is scheduled for 09:45 PM tonight. Transport van assigned.',
    timestamp: '45 minutes ago',
    read: false,
    type: 'claim',
    link: '/shelter/requests'
  },
  {
    id: 'notif-shel-3',
    title: 'Distribution Verified & Logged',
    message: '95 meals of "Shahi Paneer & Dal Makhani" verified as distributed at Matunga Labor Colony. Thank you!',
    timestamp: 'Yesterday',
    read: true,
    type: 'success',
    link: '/shelter/requests'
  }
];

export const DonationProvider = ({ children }) => {
  // Safely access AuthContext (with fallback for standalone tests)
  let authContext = null;
  try {
    authContext = useAuth();
  } catch {
    authContext = null;
  }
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
  const lastSyncUserKeyRef = useRef('');
  const isMountedRef = useRef(true);
  const actionInProgressRef = useRef(false);

  // Request tracking to prevent stale asynchronous overwrites across account switches / logouts
  const activeRequestIdRef = useRef(0);
  const currentUserKeyRef = useRef('');

  // Smart notification refresh cooldown & in-flight concurrency tracking
  const lastNotificationRefreshTimeRef = useRef(0);
  const isRefreshingNotificationsRef = useRef(false);
  const activeRefreshPromiseRef = useRef(null);
  const notificationRefreshIdRef = useRef(0);
  const notificationsRef = useRef(notifications);

  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  const getUserKey = useCallback((u) => {
    return u ? `${u.id}:${Boolean(u.isDemo)}:${u.role || ''}` : 'unauthenticated';
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Helper to load demo donations from local storage or fixtures
  const loadDemoDonations = useCallback(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(DEMO_DONATIONS_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      }
    } catch (e) {
      console.warn('[DonationContext] Demo storage read error:', e);
    }
    return INITIAL_DONATIONS;
  }, []);

  // Helper to load demo notifications
  const loadDemoNotifications = useCallback(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(DEMO_NOTIFICATIONS_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      }
    } catch (e) {
      console.warn('[DonationContext] Demo notifications read error:', e);
    }
    return INITIAL_NOTIFICATIONS;
  }, []);

  // ==========================================
  // Core Sync Function: Authenticated vs Demo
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

    // --- CASE A: Demo User ---
    if (user?.isDemo) {
      const demoData = loadDemoDonations();
      const demoNotifs = loadDemoNotifications();
      if (
        isMountedRef.current &&
        thisRequestId === activeRequestIdRef.current &&
        expectedKey === currentUserKeyRef.current
      ) {
        setDonations(demoData);
        setNotifications(demoNotifs);
        setServerUnreadCount(demoNotifs.filter((n) => !n.read).length);
        setLoading(false);
        setError(null);
      }
      return;
    }

    // --- CASE B: Real Authenticated User or Public Visitor ---
    if (isMountedRef.current) {
      // Clear previous user's data immediately so it never lingers or leaks across accounts
      setDonations([]);
      setNotifications([]);
      setServerUnreadCount(0);
      setLoading(true);
      setError(null);
    }

    // Public / unauthenticated visitor: donations only, no notifications
    if (!user) {
      try {
        const liveDonations = await getDonationsApi();
        if (
          !isMountedRef.current ||
          thisRequestId !== activeRequestIdRef.current ||
          expectedKey !== currentUserKeyRef.current
        ) {
          return;
        }
        setDonations(Array.isArray(liveDonations) ? liveDonations : []);
        setNotifications([]);
        setServerUnreadCount(0);
        setLoading(false);
        setError(null);
      } catch (err) {
        if (
          !isMountedRef.current ||
          thisRequestId !== activeRequestIdRef.current ||
          expectedKey !== currentUserKeyRef.current
        ) {
          return;
        }
        console.error('[DonationContext] Failed to sync donations from backend:', err.response?.data || err.message);
        setDonations([]);
        setNotifications([]);
        setServerUnreadCount(0);
        setError(err.response?.data?.detail || err.message || 'Failed to load donations from server.');
        setLoading(false);
      }
      return;
    }

    // Real authenticated user: fetch both live donations and live notifications
    try {
      const [liveDonations, liveNotifs, unreadData] = await Promise.all([
        getDonationsApi(),
        getNotificationsApi({ limit: 50 }).catch((err) => {
          console.warn('[DonationContext] Failed to load notifications:', err.response?.data || err.message);
          return [];
        }),
        getUnreadNotificationCountApi().catch((err) => {
          console.warn('[DonationContext] Failed to load unread count:', err.response?.data || err.message);
          return { unreadCount: 0 };
        })
      ]);

      // Guard against stale asynchronous requests:
      // If user switched accounts or logged out while request was in-flight, discard!
      if (
        !isMountedRef.current ||
        thisRequestId !== activeRequestIdRef.current ||
        expectedKey !== currentUserKeyRef.current
      ) {
        return;
      }

      setDonations(Array.isArray(liveDonations) ? liveDonations : []);
      const formattedNotifs = Array.isArray(liveNotifs)
        ? liveNotifs.map((n) => ({
            ...n,
            timestamp: n.timestamp || formatNotificationTimestamp(n.createdAt)
          }))
        : [];
      setNotifications(formattedNotifs);
      setServerUnreadCount(
        typeof unreadData?.unreadCount === 'number'
          ? unreadData.unreadCount
          : formattedNotifs.filter((n) => !n.read).length
      );
      lastNotificationRefreshTimeRef.current = Date.now();
      setLoading(false);
      setError(null);
    } catch (err) {
      // Guard against stale error overwrites
      if (
        !isMountedRef.current ||
        thisRequestId !== activeRequestIdRef.current ||
        expectedKey !== currentUserKeyRef.current
      ) {
        return;
      }

      console.error('[DonationContext] Failed to sync data from backend:', err.response?.data || err.message);
      setDonations([]);
      setNotifications([]);
      setServerUnreadCount(0);
      setError(err.response?.data?.detail || err.message || 'Failed to load donations from server.');
      setLoading(false);
    }
  }, [user, getUserKey, loadDemoDonations, loadDemoNotifications]);

  // Synchronize and handle account switches, role changes, or logouts
  useEffect(() => {
    const newKey = getUserKey(user);
    if (newKey !== currentUserKeyRef.current) {
      // Invalidate active request token immediately
      activeRequestIdRef.current += 1;
      currentUserKeyRef.current = newKey;
      pickupPinsRef.current = {};
      lastNotificationRefreshTimeRef.current = 0;
      isRefreshingNotificationsRef.current = false;
      activeRefreshPromiseRef.current = null;
      setDonations([]);
      setNotifications([]);
      setServerUnreadCount(0);
      setError(null);
      syncDonations(true, newKey);
    } else if (!lastSyncUserKeyRef.current) {
      syncDonations(false, newKey);
    }
  }, [user, getUserKey, syncDonations]);

  // Persist demo changes to localStorage
  useEffect(() => {
    if (isDemo && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(DEMO_DONATIONS_STORAGE_KEY, JSON.stringify(donations));
      } catch (e) {
        console.error('[DonationContext] Demo donations persist error:', e);
      }
    }
  }, [donations, isDemo]);

  useEffect(() => {
    if (isDemo && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(DEMO_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(notifications));
      } catch (e) {
        console.error('[DonationContext] Demo notifications persist error:', e);
      }
    }
  }, [notifications, isDemo]);

  // ==========================================
  // Public / Context Helper: Refresh Donations
  // ==========================================
  const refreshDonations = useCallback(async (params = {}) => {
    const expectedKey = currentUserKeyRef.current;
    const thisRequestId = ++activeRequestIdRef.current;

    if (isDemo) {
      const demoData = loadDemoDonations();
      if (thisRequestId === activeRequestIdRef.current && expectedKey === currentUserKeyRef.current) {
        setDonations(demoData);
      }
      return demoData;
    }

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
        setError(err.response?.data?.detail || err.message);
      }
      throw err;
    } finally {
      if (
        isMountedRef.current &&
        thisRequestId === activeRequestIdRef.current &&
        expectedKey === currentUserKeyRef.current
      ) {
        setLoading(false);
      }
    }
  }, [isDemo, loadDemoDonations]);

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
      // --- Demo Flow ---
      if (isDemo || activeUser?.isDemo) {
        const donationItem = {
          id: newDonation.id || `DON-2026-DEMO-${Math.floor(100 + Math.random() * 900)}`,
          restaurantId: activeUser?.id || 'user-rest-101',
          restaurantName: activeUser?.organizationName || 'The Royal Kitchen & Caterers',
          pickupAddress: newDonation.pickupAddress || activeUser?.address || 'Mumbai, Maharashtra',
          pickupLocation: newDonation.pickupLocation || activeUser?.location || {
            type: 'Point',
            coordinates: [72.8295, 18.9986]
          },
          status: 'available',
          claimedBy: null,
          claimedAt: null,
          completedAt: null,
          cancellationReason: null,
          createdAt: new Date().toISOString(),
          ...newDonation
        };

        setDonations((prev) => [donationItem, ...prev]);

        const notif = {
          id: `notif-${Date.now()}`,
          title: 'Donation Listed Successfully',
          message: `Your donation "${donationItem.foodName}" (${donationItem.quantity} ${donationItem.unit}) is now live for verified NGOs to claim.`,
          timestamp: 'Just now',
          read: false,
          type: 'info',
          link: '/restaurant/donations'
        };
        setNotifications((prev) => [notif, ...prev]);
        return donationItem;
      }

      // --- Real Authenticated Flow ---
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

    const activeUser = shelterUser || user;

    try {
      // --- Demo Flow ---
      if (isDemo || activeUser?.isDemo) {
        let claimedItem = null;
        setDonations((prev) =>
          prev.map((d) => {
            if (d.id === donationId) {
              claimedItem = {
                ...d,
                status: 'claimed',
                claimedBy: {
                  shelterId: activeUser?.id || 'user-shel-202',
                  shelterName: activeUser?.organizationName || 'Anandam Food Relief Shelter',
                  contactPhone: activeUser?.phone || '+91 99302 77810',
                  expectedPickupTime: new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 16),
                  notes: notes || 'Volunteer transport vehicle assigned for rapid pickup.'
                },
                claimedAt: new Date().toISOString()
              };
              return claimedItem;
            }
            return d;
          })
        );

        // Store simulated PIN in memory for demo
        pickupPinsRef.current[donationId] = '4829';

        if (claimedItem) {
          const claimNotif = {
            id: `notif-${Date.now()}`,
            title: 'Donation Reserved & Scheduled',
            message: `You successfully reserved "${claimedItem.foodName}" (${claimedItem.quantity} ${claimedItem.unit}). Please complete pickup before expiry.`,
            timestamp: 'Just now',
            read: false,
            type: 'claim',
            link: '/shelter/requests'
          };
          setNotifications((prev) => [claimNotif, ...prev]);
        }
        return claimedItem;
      }

      // --- Real Authenticated Flow ---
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
        refreshNotifications({}, { bypassCooldown: true }).catch(() => {});
      }

      return result;
    } catch (err) {
      if (isMountedRef.current) {
        setError(err.response?.data?.detail || err.message || 'Failed to claim donation.');
      }
      // On 409 conflict, trigger background refresh so local feed reflects real status
      if (err.response?.status === 409) {
        refreshDonations().catch(() => {});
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

    // Demo fallback in memory
    if (isDemo) {
      const demoPin = pickupPinsRef.current[donationId] || '4829';
      pickupPinsRef.current[donationId] = demoPin;
      return demoPin;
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
      // --- Demo Flow ---
      if (isDemo) {
        let updatedItem = null;
        setDonations((prev) =>
          prev.map((d) => {
            if (d.id === donationId) {
              updatedItem = {
                ...d,
                status: 'picked_up',
                completedAt: new Date().toISOString()
              };
              return updatedItem;
            }
            return d;
          })
        );
        delete pickupPinsRef.current[donationId];

        const notif = {
          id: `notif-${Date.now()}`,
          title: 'Pickup Completed & Verified',
          message: 'Food donation handoff successfully completed.',
          timestamp: 'Just now',
          read: false,
          type: 'success',
          link: '/restaurant/donations'
        };
        setNotifications((prev) => [notif, ...prev]);
        return updatedItem;
      }

      // --- Real Authenticated Flow ---
      const verified = await verifyPickupApi(donationId, verificationCode);

      // Invalidate PIN from memory
      delete pickupPinsRef.current[donationId];

      if (isMountedRef.current) {
        setDonations((prev) => prev.map((d) => (d.id === donationId ? verified : d)));
        refreshNotifications({}, { bypassCooldown: true }).catch(() => {});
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

    if (isDemo) {
      setDonations((prev) =>
        prev.map((d) => (d.id === donationId ? { ...d, status } : d))
      );
      return;
    }

    // In authenticated mode, state updates must be confirmed by backend operations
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
      // --- Demo Flow ---
      if (isDemo) {
        let updatedItem = null;
        const nowIso = new Date().toISOString();

        setDonations((prev) =>
          prev.map((d) => {
            if (d.id === donationId) {
              const isDonor = (d.restaurantId === user?.id || user?.role === 'restaurant');
              const isExpired = d.expiresAt ? new Date(d.expiresAt) <= new Date() : false;

              if (isDonor) {
                // Outcome 1: Restaurant cancellation -> 'cancelled'
                updatedItem = {
                  ...d,
                  status: 'cancelled',
                  cancellationReason: reason || 'Cancelled by donor restaurant',
                  cancelledAt: nowIso,
                  claimedBy: null
                };
              } else {
                // Shelter release: depends on expiration
                if (isExpired) {
                  // Outcome 3: Shelter release of expired claim -> 'expired'
                  updatedItem = {
                    ...d,
                    status: 'expired',
                    cancellationReason: reason || 'Reservation released by shelter (expired)',
                    claimedBy: null,
                    claimedAt: null
                  };
                } else {
                  // Outcome 2: Shelter release of unexpired claim -> 'available'
                  updatedItem = {
                    ...d,
                    status: 'available',
                    cancellationReason: reason || 'Reservation released by shelter',
                    claimedBy: null,
                    claimedAt: null
                  };
                }
              }
              return updatedItem;
            }
            return d;
          })
        );
        delete pickupPinsRef.current[donationId];

        const notif = {
          id: `notif-${Date.now()}`,
          title: 'Donation Status Updated',
          message: `Donation was ${updatedItem?.status === 'available' ? 'released back to available' : updatedItem?.status}.`,
          timestamp: 'Just now',
          read: false,
          type: 'info',
          link: user?.role === 'restaurant' ? '/restaurant/donations' : '/shelter/requests'
        };
        setNotifications((prev) => [notif, ...prev]);
        return updatedItem;
      }

      // --- Real Authenticated Flow ---
      let updatedDonation = await cancelDonationApi(donationId, { reason });

      // Prefer using the actual backend response. If response does not contain sufficient data, fetch it.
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
        refreshNotifications({}, { bypassCooldown: true }).catch(() => {});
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

    if (!isDemo) {
      try {
        const fetched = await getDonationByIdApi(donationId);
        return fetched;
      } catch (err) {
        console.warn(`[DonationContext] Could not fetch donation ${donationId}:`, err.message);
        return null;
      }
    }
    return null;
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
    if (isDemo) {
      return donations.filter((d) => d.restaurantId === targetId || user?.role === 'restaurant');
    }
    return refreshDonations({ restaurant_id: targetId });
  };

  const loadDonationDetails = getDonationById;
  const loadNearbyDonations = getNearbyDonations;

  // ==========================================
  // 9. Notification Handlers & Smart Refresh
  // ==========================================
  const refreshNotifications = useCallback(async (params = {}, options = {}) => {
    if (isDemo) {
      const demoNotifs = loadDemoNotifications();
      if (isMountedRef.current) {
        setNotifications(demoNotifs);
        setServerUnreadCount(demoNotifs.filter((n) => !n.read).length);
      }
      return demoNotifs;
    }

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
    // await that active request. This prevents duplicate requests over the network and ensures
    // the caller (e.g. NotificationsPage manual refresh) receives the fresh result or error.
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
  }, [isDemo, user, loadDemoNotifications]);

  // Smart Notification Refresh Triggers: visibilitychange & window focus
  useEffect(() => {
    // Only register event listeners for real authenticated users (not public, not demo)
    if (!user || user.isDemo) {
      return;
    }

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        refreshNotifications({}, { bypassCooldown: false }).catch(() => {});
      }
    };

    const handleWindowFocus = () => {
      refreshNotifications({}, { bypassCooldown: false }).catch(() => {});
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
    if (isDemo) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
      );
      return;
    }

    // Real user flow: optimistically mark read & decrement unread count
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
      refreshNotifications({}, { bypassCooldown: true }).catch(() => {});
      throw err;
    }
  };

  const markAllAsRead = async () => {
    if (isDemo) {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      return;
    }

    // Real user flow: optimistically mark all read & clear unread count
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setServerUnreadCount(0);

    try {
      const res = await markAllNotificationsAsReadApi();
      return res;
    } catch (err) {
      console.error('[DonationContext] markAllAsRead error:', err.message);
      refreshNotifications({}, { bypassCooldown: true }).catch(() => {});
      throw err;
    }
  };

  const deleteNotification = async (notificationId) => {
    if (isDemo) {
      setNotifications((prev) => prev.filter((n) => n.id !== notificationId));
      return;
    }

    // Real user flow: optimistically remove from state & update count if unread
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
      const res = await deleteNotificationApi(notificationId);
      return res;
    } catch (err) {
      console.error('[DonationContext] deleteNotification error:', err.message);
      refreshNotifications({}, { bypassCooldown: true }).catch(() => {});
      throw err;
    }
  };

  const markNotificationAsRead = markAsRead;
  const markAllNotificationsAsRead = markAllAsRead;

  const unreadCount = isDemo
    ? notifications.filter((n) => !n.read).length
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
