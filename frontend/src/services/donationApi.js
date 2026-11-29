import apiClient, { isDemoSession } from './api.js';

/**
 * Custom error class raised when an unauthenticated demo session attempts
 * to invoke a protected backend mutation or PIN retrieval endpoint.
 */
export class DemoModeError extends Error {
  constructor(message = 'Demo mode: protected backend operations cannot be executed by demo accounts.') {
    super(message);
    this.name = 'DemoModeError';
    this.isDemoBlocked = true;
    this.code = 'DEMO_MODE_BLOCKED';
    this.status = 403;
  }
}

/**
 * Validates that the current request is not being executed under a demo session
 * when the endpoint is protected by backend Firebase authentication.
 * Throws a DemoModeError before any network call is dispatched.
 *
 * @param {string} actionName - Human-readable action name for error reporting
 * @param {Object} [config] - Request configuration object
 */
export const assertNotDemo = (actionName, config = {}) => {
  if (isDemoSession(config)) {
    throw new DemoModeError(
      `Demo mode: ${actionName} cannot be executed by demo accounts. Please sign in with a verified account.`
    );
  }
};

// ==========================================
// 1. Create Donation (Protected: Restaurant)
// ==========================================
/**
 * Publish a new surplus food donation batch.
 * Endpoint: POST /api/donations
 * Protected: Requires Firebase authentication (role 'restaurant').
 *
 * @param {Object} data - Donation creation payload (DonationCreate schema)
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Object>} Created DonationResponse object (HTTP 201)
 */
export const createDonation = async (data, config = {}) => {
  assertNotDemo('createDonation', config);
  try {
    const response = await apiClient.post('/donations', data, {
      ...config,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 2. List Donations (Public Browsing)
// ==========================================
/**
 * Fetch available surplus food donations with optional filtering.
 * Endpoint: GET /api/donations
 * Public: No authentication required.
 *
 * Supported query parameters:
 * - restaurant_id / restaurantId
 * - status_filter / status ('available', 'claimed', 'picked_up', 'cancelled', 'all')
 * - category (e.g. 'Cooked Meals', 'Raw Produce', 'Bakery', 'Dairy')
 * - dietary (e.g. 'Vegetarian', 'Non-Vegetarian', 'Vegan')
 *
 * @param {Object} [params] - Query parameters
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Array<Object>>} List of DonationResponse objects
 */
export const getDonations = async (params = {}, config = {}) => {
  try {
    const queryParams = { ...params, ...(config.params || {}) };

    // Support camelCase frontend aliases
    if (queryParams.restaurantId && !queryParams.restaurant_id) {
      queryParams.restaurant_id = queryParams.restaurantId;
      delete queryParams.restaurantId;
    }
    if (queryParams.status && !queryParams.status_filter) {
      queryParams.status_filter = queryParams.status;
      delete queryParams.status;
    }

    const response = await apiClient.get('/donations', {
      ...config,
      params: queryParams
    });
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 3. Get Single Donation by ID (Public)
// ==========================================
/**
 * Retrieve a single food donation by its unique identifier.
 * Endpoint: GET /api/donations/{id}
 * Public: No authentication required.
 *
 * @param {string} id - Unique donation ID (e.g. 'DON-2026-081')
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Object>} DonationResponse object
 */
export const getDonationById = async (id, config = {}) => {
  if (!id || typeof id !== 'string') {
    throw new Error('Donation ID must be a non-empty string.');
  }

  try {
    const response = await apiClient.get(`/donations/${encodeURIComponent(id)}`, config);
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 4. Nearby Geospatial Donation Search (Public)
// ==========================================
/**
 * Search available food donations within a geospatial radius using MongoDB 2dsphere.
 * Endpoint: GET /api/donations/nearby
 * Public: No authentication required.
 *
 * Supported query parameters:
 * - latitude / lat: number (-90 to 90)
 * - longitude / lng / lon: number (-180 to 180)
 * - radius_km / radiusKm / radius: number (default 10, max 100)
 *
 * @param {Object} params - Coordinates and radius parameters
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Array<Object>>} List of nearby DonationResponse objects
 */
export const getNearbyDonations = async (params = {}, config = {}) => {
  try {
    const queryParams = { ...params, ...(config.params || {}) };

    // Support flexible coordinates property names
    if (queryParams.lat !== undefined && queryParams.latitude === undefined) {
      queryParams.latitude = queryParams.lat;
      delete queryParams.lat;
    }
    if (queryParams.lng !== undefined && queryParams.longitude === undefined) {
      queryParams.longitude = queryParams.lng;
      delete queryParams.lng;
    }
    if (queryParams.lon !== undefined && queryParams.longitude === undefined) {
      queryParams.longitude = queryParams.lon;
      delete queryParams.lon;
    }
    if (queryParams.radiusKm !== undefined && queryParams.radius_km === undefined) {
      queryParams.radius_km = queryParams.radiusKm;
      delete queryParams.radiusKm;
    }
    if (queryParams.radius !== undefined && queryParams.radius_km === undefined) {
      queryParams.radius_km = queryParams.radius;
      delete queryParams.radius;
    }

    const response = await apiClient.get('/donations/nearby', {
      ...config,
      params: queryParams
    });
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 5. Claim Donation (Protected: Shelter)
// ==========================================
/**
 * Reserve an available food donation batch atomically.
 * Endpoint: POST /api/donations/{id}/claim
 * Protected: Requires Firebase authentication (role 'shelter').
 *
 * Returns DonationClaimResponse including the single-use 4-digit verification PIN
 * delivered exclusively to the claiming shelter.
 *
 * @param {string} id - Unique donation ID (e.g. 'DON-2026-081')
 * @param {Object} [data] - Claim request details (pickupNotes, estimatedArrival)
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Object>} DonationClaimResponse with pickupPin
 */
export const claimDonation = async (id, data = {}, config = {}) => {
  if (!id || typeof id !== 'string') {
    throw new Error('Donation ID must be a non-empty string.');
  }

  assertNotDemo('claimDonation', config);

  try {
    const response = await apiClient.post(
      `/donations/${encodeURIComponent(id)}/claim`,
      data,
      {
        ...config,
        requiresAuth: true
      }
    );
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 6. Retrieve Pickup PIN (Protected: Claimant Shelter)
// ==========================================
/**
 * Securely re-retrieve the 4-digit pickup verification PIN for an active claimed donation.
 * Allows the claiming shelter to recover their PIN upon browser refresh.
 * Endpoint: GET /api/donations/{id}/pin
 * Protected: Requires Firebase authentication and claimant shelter ownership.
 *
 * @param {string} id - Unique donation ID (e.g. 'DON-2026-081')
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Object>} PickupPinResponse: { donationId, pickupPin, status }
 */
export const getPickupPin = async (id, config = {}) => {
  if (!id || typeof id !== 'string') {
    throw new Error('Donation ID must be a non-empty string.');
  }

  assertNotDemo('getPickupPin', config);

  try {
    const response = await apiClient.get(
      `/donations/${encodeURIComponent(id)}/pin`,
      {
        ...config,
        requiresAuth: true
      }
    );
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 7. Verify Physical Pickup (Protected: Donor Restaurant)
// ==========================================
/**
 * Verify 4-digit PIN at physical handoff and complete the donation.
 * Endpoint: POST /api/donations/{id}/verify-pickup
 * Protected: Requires Firebase authentication and donor restaurant ownership.
 *
 * On success, status becomes 'picked_up' and internal PIN security fields are wiped.
 * On failure, returns 400 with remaining attempts, or 429 upon reaching max 5 attempts.
 *
 * @param {string} id - Unique donation ID (e.g. 'DON-2026-081')
 * @param {Object|string} data - Verification code string or object: { verificationCode: '1234' }
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Object>} Completed DonationResponse object
 */
export const verifyPickup = async (id, data, config = {}) => {
  if (!id || typeof id !== 'string') {
    throw new Error('Donation ID must be a non-empty string.');
  }

  assertNotDemo('verifyPickup', config);

  const payload = typeof data === 'string'
    ? { verificationCode: data.trim() }
    : { verificationCode: (data?.verificationCode || data?.code || '').trim(), ...data };

  if (!payload.verificationCode) {
    throw new Error('Verification code is required for pickup verification.');
  }

  try {
    const response = await apiClient.post(
      `/donations/${encodeURIComponent(id)}/verify-pickup`,
      payload,
      {
        ...config,
        requiresAuth: true
      }
    );
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 8. Cancel Donation / Release Claim (Protected: Restaurant or Shelter)
// ==========================================
/**
 * Cancel a donation listing (donor restaurant) or release an active reservation (claimant shelter).
 * Endpoint: POST /api/donations/{id}/cancel
 * Protected: Requires Firebase authentication and ownership (donor or claimant).
 *
 * @param {string} id - Unique donation ID (e.g. 'DON-2026-081')
 * @param {Object|string} [data] - Optional reason string or object: { reason: 'Volunteer unavailable' }
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Object>} Updated DonationResponse object
 */
export const cancelDonation = async (id, data = {}, config = {}) => {
  if (!id || typeof id !== 'string') {
    throw new Error('Donation ID must be a non-empty string.');
  }

  assertNotDemo('cancelDonation', config);

  const payload = typeof data === 'string'
    ? { reason: data.trim() }
    : { reason: (data?.reason || '').trim(), ...data };

  try {
    const response = await apiClient.post(
      `/donations/${encodeURIComponent(id)}/cancel`,
      payload,
      {
        ...config,
        requiresAuth: true
      }
    );
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// Compatibility Aliases
// ==========================================
export const publishDonation = createDonation;

/**
 * Public platform statistics genuinely derived from database records.
 * Endpoint: GET /api/donations/impact-stats (Public)
 */
export const getImpactStats = async (config = {}) => {
  try {
    const response = await apiClient.get('/donations/impact-stats', config);
    return response.data;
  } catch (err) {
    console.warn('[API] getImpactStats fallback:', err.message);
    return {
      mealsSaved: 0,
      completedDonations: 0,
      partnerKitchens: 0,
      verifiedShelters: 0,
      activeListings: 0
    };
  }
};
