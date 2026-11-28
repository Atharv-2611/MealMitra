import axios from 'axios';
import { auth } from '../config/firebase.js';

const API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || 'http://127.0.0.1:8000/api';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 8000,
  headers: {
    'Content-Type': 'application/json'
  }
});

/**
 * Helper to identify whether the current active session is in demo mode.
 * Checks both request-level flags and client localStorage session.
 * Ensures demo users are strictly prevented from attaching Firebase credentials.
 */
export const isDemoSession = (config = {}) => {
  if (config.isDemo === false) return false;
  if (config.isDemo === true) return true;
  if (config.headers?.['X-Demo-Mode'] === 'true') return true;

  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem('mealmitra_user');
      if (stored) {
        const user = JSON.parse(stored);
        if (
          user?.isDemo === true ||
          user?.id === 'user-rest-101' ||
          user?.id === 'user-shel-202' ||
          user?.email === 'contact@royalkitchen.com' ||
          user?.email === 'info@anandamfoundation.org'
        ) {
          return true;
        }
      }
    }
  } catch {
    // If parsing fails, default to false
  }

  return false;
};

// ==========================================
// Axios Request Interceptor for Firebase Auth
// ==========================================
apiClient.interceptors.request.use(
  async (config) => {
    // Only process authorization for requests explicitly marked as requiring auth
    if (config.requiresAuth) {
      // 1. Isolate demo sessions: never attach Firebase ID tokens for demo users
      if (isDemoSession(config)) {
        if (config.headers) {
          if (typeof config.headers.delete === 'function') {
            config.headers.delete('Authorization');
          } else {
            delete config.headers.Authorization;
          }
        }
        return config;
      }

      // 2. Attach Firebase ID token if an active Firebase session exists
      if (auth && auth.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          if (token) {
            config.headers = config.headers || {};
            if (typeof config.headers.set === 'function') {
              config.headers.set('Authorization', `Bearer ${token}`);
            } else {
              config.headers.Authorization = `Bearer ${token}`;
            }
          }
        } catch (tokenErr) {
          console.warn('[API] Could not retrieve Firebase ID token:', tokenErr.message);
          // Proceed without crashing; protected backend endpoint will handle unauthorized state
        }
      } else {
        // Missing Firebase session: safely continue without crashing.
        // Protected backend endpoint will return HTTP 401 Unauthorized cleanly.
      }
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// ==========================================
// Authentication API Helpers
// ==========================================

/**
 * Retrieve the MealMitra profile for the currently authenticated Firebase user.
 * Endpoint: GET /api/auth/me (Protected: Requires Firebase ID token)
 *
 * Responses:
 * - 200 OK: Full UserProfileResponse document.
 * - 404 Not Found with error.response.data.detail.code === "USER_NOT_REGISTERED":
 *   Firebase user is authenticated but has not completed MealMitra profile registration.
 */
export const getMe = async (config = {}) => {
  try {
    const response = await apiClient.get('/auth/me', {
      ...config,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    // Rethrow to preserve full backend response details (status code, detail.code, etc.)
    throw err;
  }
};

/**
 * Register a new MealMitra profile following Firebase authentication.
 * Endpoint: POST /api/auth/register (Protected: Requires Firebase ID token)
 *
 * @param {Object} profileData - Registration payload matching backend UserRegisterRequest schema
 * @param {Object} [config] - Optional Axios request configuration overrides
 */
export const registerUserProfile = async (profileData, config = {}) => {
  try {
    const response = await apiClient.post('/auth/register', profileData, {
      ...config,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    // Rethrow to preserve duplicate conflict (409) or validation (422) details
    throw err;
  }
};

// ==========================================
// Profile & Organization API Helpers
// ==========================================

/**
 * Fetch restaurant profile from backend/MongoDB.
 * Endpoint: GET /api/profile/{restaurantId} (Public)
 */
export const getRestaurantProfile = async (restaurantId, config = {}) => {
  try {
    const response = await apiClient.get(`/profile/${restaurantId}`, config);
    return response.data;
  } catch (err) {
    console.warn(`[API] getRestaurantProfile fallback for ${restaurantId}:`, err.message);
    return null;
  }
};

/**
 * Save restaurant location (address + GeoJSON Point coordinates) to backend/MongoDB.
 * GeoJSON coordinates must strictly be [longitude, latitude].
 * Endpoint: PUT /api/profile/{restaurantId}/location (Protected: Requires Firebase ID token matching restaurantId)
 */
export const saveRestaurantLocation = async (restaurantId, profileData, config = {}) => {
  try {
    const response = await apiClient.put(`/profile/${restaurantId}/location`, profileData, {
      ...config,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    console.error(`[API] saveRestaurantLocation error for ${restaurantId}:`, err.response?.data || err.message);
    throw err;
  }
};

/**
 * Fetch shelter profile from backend/MongoDB.
 * Endpoint: GET /api/profile/{shelterId} (Public)
 */
export const getShelterProfile = async (shelterId, config = {}) => {
  try {
    const response = await apiClient.get(`/profile/${shelterId}`, config);
    return response.data;
  } catch (err) {
    console.warn(`[API] getShelterProfile fallback for ${shelterId}:`, err.message);
    return null;
  }
};

/**
 * Save shelter receiving location (address + GeoJSON Point coordinates) to backend/MongoDB.
 * GeoJSON coordinates must strictly be [longitude, latitude].
 * Endpoint: PUT /api/profile/{shelterId}/location (Protected: Requires Firebase ID token matching shelterId)
 */
export const saveShelterLocation = async (shelterId, profileData, config = {}) => {
  try {
    const response = await apiClient.put(`/profile/${shelterId}/location`, profileData, {
      ...config,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    console.error(`[API] saveShelterLocation error for ${shelterId}:`, err.response?.data || err.message);
    throw err;
  }
};

// ==========================================
// Donation API Helpers
// ==========================================

/**
 * Publish food donation with snapshot of restaurant's pickup address and GeoJSON location.
 * Endpoint: POST /api/donations (Public in current backend implementation)
 */
export const publishDonation = async (donationData, config = {}) => {
  try {
    const response = await apiClient.post('/donations', donationData, config);
    return response.data;
  } catch (err) {
    console.error('[API] publishDonation error:', err.response?.data || err.message);
    throw err;
  }
};

/**
 * Fetch donations list with location snapshots.
 * Endpoint: GET /api/donations (Public browsing)
 */
export const getDonations = async (restaurantId = null, config = {}) => {
  try {
    const params = restaurantId ? { restaurant_id: restaurantId, ...(config.params || {}) } : (config.params || {});
    const response = await apiClient.get('/donations', { ...config, params });
    return response.data;
  } catch (err) {
    console.warn('[API] getDonations fallback:', err.message);
    return [];
  }
};

export { apiClient };
export default apiClient;
