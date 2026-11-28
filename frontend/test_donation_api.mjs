import assert from 'node:assert';

// Mock localStorage environment
const localStorageMock = (() => {
  let store = {};
  return {
    getItem: (key) => store[key] || null,
    setItem: (key, value) => { store[key] = String(value); },
    removeItem: (key) => { delete store[key]; },
    clear: () => { store = {}; }
  };
})();
globalThis.localStorage = localStorageMock;

// Import services
const {
  createDonation,
  getDonations,
  getDonationById,
  getNearbyDonations,
  claimDonation,
  getPickupPin,
  verifyPickup,
  cancelDonation,
  publishDonation,
  DemoModeError
} = await import('./src/services/donationApi.js');

const {
  default: apiClient,
  isDemoSession,
  getMe,
  registerUserProfile,
  saveRestaurantLocation,
  saveShelterLocation
} = await import('./src/services/api.js');

console.log('======================================================');
console.log('Starting Phase 7.3.1 Donation API Service Layer Tests');
console.log('======================================================\n');

// Store original methods to restore later
const originalGet = apiClient.get;
const originalPost = apiClient.post;
const originalPut = apiClient.put;

let capturedRequests = [];

const resetMocks = () => {
  localStorageMock.clear();
  capturedRequests = [];
  apiClient.get = async (url, config = {}) => {
    capturedRequests.push({ method: 'GET', url, config });
    return { data: { success: true, url, params: config.params } };
  };
  apiClient.post = async (url, data, config = {}) => {
    capturedRequests.push({ method: 'POST', url, data, config });
    return { data: { success: true, url, data } };
  };
  apiClient.put = async (url, data, config = {}) => {
    capturedRequests.push({ method: 'PUT', url, data, config });
    return { data: { success: true, url, data } };
  };
};

try {
  // ----------------------------------------------------
  // TEST 1: createDonation(data)
  // ----------------------------------------------------
  console.log('Test 1: createDonation(data) endpoint, method, and auth...');
  resetMocks();
  const mockDonationPayload = {
    foodName: 'Paneer Butter Masala',
    category: 'Cooked Meals',
    dietary: 'Vegetarian',
    quantity: 25,
    unit: 'meals',
    preparedAt: '2026-11-23T12:00:00Z',
    expiresAt: '2026-11-23T22:00:00Z',
    pickupAddress: '42 Senapati Bapat Marg, Mumbai',
    pickupLocation: { type: 'Point', coordinates: [72.8295, 18.9986] },
    freshnessDeclaration: true
  };

  const createRes = await createDonation(mockDonationPayload);
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'POST');
  assert.strictEqual(capturedRequests[0].url, '/donations');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true, 'createDonation must set requiresAuth: true');
  assert.strictEqual(capturedRequests[0].data.foodName, 'Paneer Butter Masala');
  assert.strictEqual(createRes.success, true);
  console.log('✓ Passed: createDonation uses POST /donations with requiresAuth: true\n');

  // ----------------------------------------------------
  // TEST 2: getDonations(params)
  // ----------------------------------------------------
  console.log('Test 2: getDonations(params) public listing and param mapping...');
  resetMocks();
  await getDonations({ restaurantId: 'rest-123', status: 'available', category: 'Cooked Meals' });
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'GET');
  assert.strictEqual(capturedRequests[0].url, '/donations');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, undefined, 'getDonations must be public');
  assert.strictEqual(capturedRequests[0].config.params.restaurant_id, 'rest-123', 'restaurantId should map to restaurant_id');
  assert.strictEqual(capturedRequests[0].config.params.status_filter, 'available', 'status should map to status_filter');
  assert.strictEqual(capturedRequests[0].config.params.category, 'Cooked Meals');
  console.log('✓ Passed: getDonations uses GET /donations without requiresAuth and maps parameters\n');

  // ----------------------------------------------------
  // TEST 3: getDonationById(id)
  // ----------------------------------------------------
  console.log('Test 3: getDonationById(id) public retrieval and ID validation...');
  resetMocks();
  await getDonationById('DON-2026-081');
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'GET');
  assert.strictEqual(capturedRequests[0].url, '/donations/DON-2026-081');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, undefined, 'getDonationById must be public');

  // Verify ID validation error
  let caughtIdErr = false;
  try {
    await getDonationById('');
  } catch (err) {
    caughtIdErr = true;
    assert.match(err.message, /Donation ID/);
  }
  assert.strictEqual(caughtIdErr, true, 'Empty donation ID must throw validation error');
  console.log('✓ Passed: getDonationById uses GET /donations/:id without requiresAuth and validates ID\n');

  // ----------------------------------------------------
  // TEST 4: getNearbyDonations(params)
  // ----------------------------------------------------
  console.log('Test 4: getNearbyDonations(params) geospatial search...');
  resetMocks();
  await getNearbyDonations({ lat: 18.9986, lng: 72.8295, radiusKm: 15 });
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'GET');
  assert.strictEqual(capturedRequests[0].url, '/donations/nearby');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, undefined, 'getNearbyDonations must be public');
  assert.strictEqual(capturedRequests[0].config.params.latitude, 18.9986);
  assert.strictEqual(capturedRequests[0].config.params.longitude, 72.8295);
  assert.strictEqual(capturedRequests[0].config.params.radius_km, 15);
  console.log('✓ Passed: getNearbyDonations uses GET /donations/nearby and maps coordinates/radius\n');

  // ----------------------------------------------------
  // TEST 5: claimDonation(id, data)
  // ----------------------------------------------------
  console.log('Test 5: claimDonation(id, data) reservation and PIN delivery...');
  resetMocks();
  apiClient.post = async (url, data, config) => {
    capturedRequests.push({ method: 'POST', url, data, config });
    return {
      data: {
        id: 'DON-2026-081',
        status: 'claimed',
        pickupPin: '4829',
        claimedBy: { shelterId: 'shel-202', shelterName: 'Anandam Shelter' }
      }
    };
  };

  const claimRes = await claimDonation('DON-2026-081', {
    pickupNotes: 'Van MH-01-AB-1234 arriving',
    estimatedArrival: '20 minutes'
  });
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'POST');
  assert.strictEqual(capturedRequests[0].url, '/donations/DON-2026-081/claim');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true, 'claimDonation must set requiresAuth: true');
  assert.strictEqual(capturedRequests[0].data.pickupNotes, 'Van MH-01-AB-1234 arriving');
  assert.strictEqual(claimRes.pickupPin, '4829', 'Claim response delivers pickupPin in memory');
  console.log('✓ Passed: claimDonation uses POST /donations/:id/claim with requiresAuth: true\n');

  // ----------------------------------------------------
  // TEST 6: getPickupPin(id)
  // ----------------------------------------------------
  console.log('Test 6: getPickupPin(id) shelter PIN recovery on refresh...');
  resetMocks();
  apiClient.get = async (url, config) => {
    capturedRequests.push({ method: 'GET', url, config });
    return {
      data: {
        donationId: 'DON-2026-081',
        pickupPin: '4829',
        status: 'claimed'
      }
    };
  };

  const pinRes = await getPickupPin('DON-2026-081');
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'GET');
  assert.strictEqual(capturedRequests[0].url, '/donations/DON-2026-081/pin');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true, 'getPickupPin must set requiresAuth: true');
  assert.strictEqual(pinRes.pickupPin, '4829');
  console.log('✓ Passed: getPickupPin uses GET /donations/:id/pin with requiresAuth: true\n');

  // ----------------------------------------------------
  // TEST 7: verifyPickup(id, data)
  // ----------------------------------------------------
  console.log('Test 7: verifyPickup(id, data) restaurant handoff verification...');
  resetMocks();
  // String code argument
  await verifyPickup('DON-2026-081', '4829');
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'POST');
  assert.strictEqual(capturedRequests[0].url, '/donations/DON-2026-081/verify-pickup');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true, 'verifyPickup must set requiresAuth: true');
  assert.strictEqual(capturedRequests[0].data.verificationCode, '4829');

  // Object code argument
  resetMocks();
  await verifyPickup('DON-2026-081', { verificationCode: '9999' });
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].data.verificationCode, '9999');
  console.log('✓ Passed: verifyPickup uses POST /donations/:id/verify-pickup with requiresAuth: true\n');

  // ----------------------------------------------------
  // TEST 8: cancelDonation(id, data)
  // ----------------------------------------------------
  console.log('Test 8: cancelDonation(id, data) donor cancel & claim release...');
  resetMocks();
  // String reason argument
  await cancelDonation('DON-2026-081', 'Vehicle breakdown');
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'POST');
  assert.strictEqual(capturedRequests[0].url, '/donations/DON-2026-081/cancel');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true, 'cancelDonation must set requiresAuth: true');
  assert.strictEqual(capturedRequests[0].data.reason, 'Vehicle breakdown');

  // Object reason argument
  resetMocks();
  await cancelDonation('DON-2026-081', { reason: 'Kitchen closed' });
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].data.reason, 'Kitchen closed');
  console.log('✓ Passed: cancelDonation uses POST /donations/:id/cancel with requiresAuth: true\n');

  // ----------------------------------------------------
  // TEST 9: Error Propagation (409 Conflict, 429 Too Many Requests, 404, 400)
  // ----------------------------------------------------
  console.log('Test 9: Backend Error Propagation (409, 429, 404, 400)...');
  resetMocks();
  // 409 Conflict simulation
  apiClient.post = async () => {
    const error = new Error('Request failed with status code 409');
    error.response = {
      status: 409,
      data: { detail: 'Donation claim conflict: batch was already reserved.' }
    };
    throw error;
  };

  let caught409 = null;
  try {
    await claimDonation('DON-2026-081');
  } catch (err) {
    caught409 = err;
  }
  assert.ok(caught409, 'claimDonation must rethrow 409 Conflict');
  assert.strictEqual(caught409.response.status, 409);
  assert.strictEqual(caught409.response.data.detail, 'Donation claim conflict: batch was already reserved.');

  // 429 Too Many Requests simulation
  apiClient.post = async () => {
    const error = new Error('Request failed with status code 429');
    error.response = {
      status: 429,
      data: { detail: 'Maximum verification attempts exceeded. Pickup verification is locked.' }
    };
    throw error;
  };

  let caught429 = null;
  try {
    await verifyPickup('DON-2026-081', '0000');
  } catch (err) {
    caught429 = err;
  }
  assert.ok(caught429, 'verifyPickup must rethrow 429 Too Many Requests');
  assert.strictEqual(caught429.response.status, 429);
  assert.strictEqual(caught429.response.data.detail, 'Maximum verification attempts exceeded. Pickup verification is locked.');
  console.log('✓ Passed: Backend errors (409, 429) propagated intact with status and response data\n');

  // ----------------------------------------------------
  // TEST 10: Demo-mode Isolation
  // ----------------------------------------------------
  console.log('Test 10: Demo-mode isolation on protected donation operations...');
  resetMocks();
  localStorageMock.setItem('mealmitra_user', JSON.stringify({
    id: 'user-rest-101',
    role: 'restaurant',
    isDemo: true
  }));

  // Verify assertNotDemo blocks each protected endpoint before dispatching request
  const protectedCalls = [
    { name: 'createDonation', fn: () => createDonation(mockDonationPayload) },
    { name: 'claimDonation', fn: () => claimDonation('DON-2026-081') },
    { name: 'getPickupPin', fn: () => getPickupPin('DON-2026-081') },
    { name: 'verifyPickup', fn: () => verifyPickup('DON-2026-081', '1234') },
    { name: 'cancelDonation', fn: () => cancelDonation('DON-2026-081') }
  ];

  for (const { name, fn } of protectedCalls) {
    let caughtDemoErr = null;
    try {
      await fn();
    } catch (err) {
      caughtDemoErr = err;
    }
    assert.ok(caughtDemoErr, `${name} must reject in demo mode`);
    assert.strictEqual(caughtDemoErr.isDemoBlocked, true, `${name} error must have isDemoBlocked flag`);
    assert.strictEqual(caughtDemoErr.code, 'DEMO_MODE_BLOCKED');
    assert.strictEqual(capturedRequests.length, 0, `No network request must be made for demo ${name}`);
  }

  // Public operations must still succeed for demo users
  await getDonations();
  assert.strictEqual(capturedRequests.length, 1, 'Public getDonations must execute in demo mode');
  await getDonationById('DON-2026-081');
  assert.strictEqual(capturedRequests.length, 2, 'Public getDonationById must execute in demo mode');
  await getNearbyDonations({ lat: 18.9986, lng: 72.8295 });
  assert.strictEqual(capturedRequests.length, 3, 'Public getNearbyDonations must execute in demo mode');
  console.log('✓ Passed: Demo users strictly blocked from protected operations; public browsing works\n');

  // ----------------------------------------------------
  // TEST 11: Compatibility Aliases & Auth API Stability
  // ----------------------------------------------------
  console.log('Test 11: Compatibility aliases and existing auth API stability...');
  resetMocks();
  assert.strictEqual(publishDonation, createDonation, 'publishDonation is an alias for createDonation');

  await getMe();
  assert.strictEqual(capturedRequests[0].url, '/auth/me');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true);

  await registerUserProfile({ name: 'Test' });
  assert.strictEqual(capturedRequests[1].url, '/auth/register');
  assert.strictEqual(capturedRequests[1].config.requiresAuth, true);

  await saveRestaurantLocation('rest-1', { address: 'A' });
  assert.strictEqual(capturedRequests[2].url, '/profile/rest-1/location');
  assert.strictEqual(capturedRequests[2].config.requiresAuth, true);

  await saveShelterLocation('shel-1', { address: 'B' });
  assert.strictEqual(capturedRequests[3].url, '/profile/shel-1/location');
  assert.strictEqual(capturedRequests[3].config.requiresAuth, true);
  console.log('✓ Passed: Existing auth and profile endpoints retain exact behavior\n');

  console.log('======================================================');
  console.log('ALL PHASE 7.3.1 DONATION API SERVICE TESTS PASSED!');
  console.log('======================================================');
} finally {
  apiClient.get = originalGet;
  apiClient.post = originalPost;
  apiClient.put = originalPut;
}
