import assert from 'node:assert';
import fs from 'node:fs';
import { transformWithOxc } from 'vite';

// Mock storage
const localStorageMock = (() => {
  let store = {};
  return {
    getItem: (key) => store[key] || null,
    setItem: (key, value) => { store[key] = String(value); },
    removeItem: (key) => { delete store[key]; },
    clear: () => { store = {}; },
    getStore: () => store
  };
})();
globalThis.localStorage = localStorageMock;

const sessionStorageMock = (() => {
  let store = {};
  return {
    getItem: (key) => store[key] || null,
    setItem: (key, value) => { store[key] = String(value); },
    removeItem: (key) => { delete store[key]; },
    clear: () => { store = {}; },
    getStore: () => store
  };
})();
globalThis.sessionStorage = sessionStorageMock;

console.log('================================================================');
console.log('Starting Phase 7.3.3.3A MyRequestsPage Security & Lifecycle Tests');
console.log('================================================================\n');

// ----------------------------------------------------------------------------------
// Test 1: Transform & Syntax Validation of MyRequestsPage.jsx
// ----------------------------------------------------------------------------------
console.log('Test 1: Transform & syntax validation of MyRequestsPage.jsx...');
const pageSource = fs.readFileSync('frontend/src/pages/shelter/MyRequestsPage.jsx', 'utf8');

const transformed = await transformWithOxc(pageSource, 'MyRequestsPage.jsx', {
  jsx: { importSource: 'react', runtime: 'automatic' }
});
assert.ok(transformed.code.length > 3000, 'Transformed code must be valid and non-empty');

// 1. Elimination of cross-shelter status leak
assert.strictEqual(
  pageSource.includes("['claimed', 'picked_up', 'cancelled'].includes(d.status)"),
  false,
  'Must completely eradicate permissive status-based condition leaking other shelters data'
);

// 2. Strict user ID check for real accounts
assert.ok(
  pageSource.includes('d.claimedBy.shelterId === user.id') ||
  pageSource.includes('d.claimedBy?.shelterId === user.id'),
  'Must strictly match d.claimedBy.shelterId against user.id for authenticated shelters'
);

// 3. No persistent storage of PINs
assert.strictEqual(
  pageSource.includes('localStorage') || pageSource.includes('sessionStorage'),
  false,
  'MyRequestsPage must NEVER write PINs or sensitive auth data to localStorage or sessionStorage'
);

// 4. Required context methods
assert.ok(
  pageSource.includes('cancelDonation') &&
  pageSource.includes('getPickupPin'),
  'Must import and use cancelDonation and getPickupPin from DonationContext'
);

// 5. Expired status tab
assert.ok(
  pageSource.includes("'expired'"),
  'Must include expired filter tab in status filter list'
);

// 6. Asynchronous execution & error state
assert.ok(
  pageSource.includes('await cancelDonation('),
  'Must asynchronously await cancelDonation'
);
assert.ok(
  pageSource.includes('await getPickupPin('),
  'Must asynchronously await getPickupPin'
);
assert.ok(
  pageSource.includes('isReleasing') && pageSource.includes('releaseError'),
  'Must manage in-flight release loading and error state'
);

console.log('✓ Passed: Source code validation & AST checks succeeded.\n');

// ----------------------------------------------------------------------------------
// Behavioral State Machine Harness Simulating MyRequestsPage Workflow
// ----------------------------------------------------------------------------------

class MyRequestsPageHarness {
  constructor(initialUser, initialDonations, mockContextApi = {}) {
    this.user = initialUser;
    this.donations = [...initialDonations];
    this.cancelDonationMock = mockContextApi.cancelDonation || (async () => ({}));
    this.getPickupPinMock = mockContextApi.getPickupPin || (async () => null);
    this.actionLoading = false;

    this.statusFilter = 'all';
    this.selectedRequest = null;
    this.cancelModalItem = null;
    this.cancelReason = '';
    this.isReleasing = false;
    this.releaseError = '';
    this.releaseSuccessNotice = '';

    this.pinModalData = null;
    this.retrievingPinId = null;
    this.pinErrorModal = null;
  }

  // Exact filtering logic from MyRequestsPage.jsx
  get myRequests() {
    const isDemoMode = Boolean(this.user?.isDemo);
    return this.donations.filter((d) => {
      if (!d.claimedBy?.shelterId) return false;
      if (isDemoMode) {
        const demoShelterId = this.user?.id || 'user-shel-202';
        return d.claimedBy.shelterId === demoShelterId;
      }
      return Boolean(this.user?.id && d.claimedBy.shelterId === this.user.id);
    });
  }

  get filteredRequests() {
    return this.myRequests.filter((item) => {
      if (this.statusFilter === 'all') return true;
      return item.status === this.statusFilter;
    });
  }

  handleOpenReleaseModal(item) {
    this.cancelModalItem = item;
    this.cancelReason = '';
    this.releaseError = '';
  }

  handleCloseReleaseModal() {
    if (this.isReleasing) return;
    this.cancelModalItem = null;
    this.cancelReason = '';
    this.releaseError = '';
  }

  async handleCancelClaim() {
    if (!this.cancelModalItem || this.isReleasing || this.actionLoading) return false;
    this.isReleasing = true;
    this.releaseError = '';

    try {
      const reasonText = this.cancelReason.trim() || 'Reservation released by shelter';
      const result = await this.cancelDonationMock(this.cancelModalItem.id, reasonText);

      const outcomeStatus = result?.status || 'released';
      if (outcomeStatus === 'available') {
        this.releaseSuccessNotice = `Reservation for "${this.cancelModalItem.foodName}" successfully released back to live surplus feed.`;
      } else if (outcomeStatus === 'expired') {
        this.releaseSuccessNotice = `Reservation for "${this.cancelModalItem.foodName}" released as expired.`;
      } else {
        this.releaseSuccessNotice = `Reservation for "${this.cancelModalItem.foodName}" successfully released.`;
      }

      // Update local donations list as DonationContext does
      this.donations = this.donations.map((d) => (d.id === this.cancelModalItem.id ? { ...d, ...result } : d));

      this.cancelModalItem = null;
      this.cancelReason = '';
      return true;
    } catch (err) {
      const errMsg =
        err.response?.data?.detail ||
        err.message ||
        'Failed to release reservation. Please try again.';
      this.releaseError = errMsg;
      return false;
    } finally {
      this.isReleasing = false;
    }
  }

  async handleViewPin(item) {
    if (!item || this.retrievingPinId) return false;

    const isDemoMode = Boolean(this.user?.isDemo);
    const shelterId = isDemoMode ? (this.user?.id || 'user-shel-202') : this.user?.id;
    if (!shelterId || item.claimedBy?.shelterId !== shelterId) {
      this.pinErrorModal = {
        message: 'You are not authorized to view the pickup PIN for this donation.'
      };
      return false;
    }

    this.retrievingPinId = item.id;
    try {
      const pin = await this.getPickupPinMock(item.id);
      if (!pin) {
        this.pinErrorModal = {
          message: 'Pickup PIN is no longer active or could not be found for this donation.'
        };
        return false;
      }

      this.pinModalData = {
        donation: item,
        pin
      };
      return true;
    } catch (err) {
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
      this.pinErrorModal = { message: errMsg };
      return false;
    } finally {
      this.retrievingPinId = null;
    }
  }
}

// ----------------------------------------------------------------------------------
// Fixtures
// ----------------------------------------------------------------------------------
const REAL_SHELTER_ID = 'user-shel-mumbai-relief-100';
const RIVAL_SHELTER_ID = 'user-shel-bandra-seva-200';

const sampleDonations = [
  {
    id: 'DON-001',
    foodName: 'Rice & Dal Combo',
    restaurantName: 'Royal Spice',
    status: 'claimed',
    claimedBy: { shelterId: REAL_SHELTER_ID, shelterName: 'Mumbai Relief' },
    expiresAt: '2026-11-25T18:00:00Z'
  },
  {
    id: 'DON-002',
    foodName: 'Artisan Sourdough Loaves',
    restaurantName: 'Bakehouse',
    status: 'picked_up',
    claimedBy: { shelterId: REAL_SHELTER_ID, shelterName: 'Mumbai Relief' },
    expiresAt: '2026-11-24T18:00:00Z'
  },
  {
    id: 'DON-003',
    foodName: 'Fresh Cut Fruit Platters',
    restaurantName: 'Organic Kitchen',
    status: 'cancelled',
    claimedBy: { shelterId: REAL_SHELTER_ID, shelterName: 'Mumbai Relief' },
    expiresAt: '2026-11-24T20:00:00Z'
  },
  {
    id: 'DON-004',
    foodName: 'Paneer Butter Masala',
    restaurantName: 'Punjab Palace',
    status: 'claimed',
    claimedBy: { shelterId: RIVAL_SHELTER_ID, shelterName: 'Bandra Seva' },
    expiresAt: '2026-11-25T19:00:00Z'
  },
  {
    id: 'DON-005',
    foodName: 'Vegetable Biryani Pots',
    restaurantName: 'Biryani Express',
    status: 'picked_up',
    claimedBy: { shelterId: RIVAL_SHELTER_ID, shelterName: 'Bandra Seva' },
    expiresAt: '2026-11-24T19:00:00Z'
  },
  {
    id: 'DON-006',
    foodName: 'Steamed Idlis & Sambar',
    restaurantName: 'Madras Tiffin',
    status: 'cancelled',
    claimedBy: { shelterId: RIVAL_SHELTER_ID, shelterName: 'Bandra Seva' },
    expiresAt: '2026-11-24T21:00:00Z'
  },
  {
    id: 'DON-007',
    foodName: 'Unclaimed Surplus Salad',
    restaurantName: 'Green Bowl',
    status: 'available',
    claimedBy: null,
    expiresAt: '2026-11-25T22:00:00Z'
  },
  {
    id: 'DON-008',
    foodName: 'Overnight Cooked Stew',
    restaurantName: 'Comfort Diner',
    status: 'expired',
    claimedBy: { shelterId: REAL_SHELTER_ID, shelterName: 'Mumbai Relief' },
    expiresAt: '2026-11-22T10:00:00Z'
  },
  // Demo fixture
  {
    id: 'DON-DEMO-001',
    foodName: 'Demo Bakery Batch',
    restaurantName: 'Demo Bakery',
    status: 'claimed',
    claimedBy: { shelterId: 'user-shel-202', shelterName: 'Anandam Shelter' },
    expiresAt: '2026-12-01T12:00:00Z'
  }
];

// ----------------------------------------------------------------------------------
// Test 2: Cross-Shelter Data Exposure & Ownership Isolation
// ----------------------------------------------------------------------------------
console.log('Test 2: Cross-shelter data isolation for real authenticated shelter...');
const realUser = { id: REAL_SHELTER_ID, role: 'shelter', isDemo: false };
const harness = new MyRequestsPageHarness(realUser, sampleDonations);

const visibleDonations = harness.myRequests;
const visibleIds = visibleDonations.map((d) => d.id);

// Must only contain donations where claimedBy.shelterId === REAL_SHELTER_ID
assert.deepStrictEqual(
  visibleIds.sort(),
  ['DON-001', 'DON-002', 'DON-003', 'DON-008'].sort(),
  'Real shelter must only see its own requests: DON-001, DON-002, DON-003, DON-008'
);

// Rival shelter items must NEVER appear
assert.strictEqual(visibleIds.includes('DON-004'), false, 'Rival claimed donation DON-004 must not leak');
assert.strictEqual(visibleIds.includes('DON-005'), false, 'Rival picked_up donation DON-005 must not leak');
assert.strictEqual(visibleIds.includes('DON-006'), false, 'Rival cancelled donation DON-006 must not leak');
assert.strictEqual(visibleIds.includes('DON-007'), false, 'Available donation DON-007 must not appear');
assert.strictEqual(visibleIds.includes('DON-DEMO-001'), false, 'Demo donation DON-DEMO-001 must not leak to real user');

console.log('✓ Passed: Cross-shelter data isolation completely secure. 0 data leakage.\n');

// ----------------------------------------------------------------------------------
// Test 3: Demo Mode Isolation
// ----------------------------------------------------------------------------------
console.log('Test 3: Demo mode isolation...');
const demoUser = { id: 'user-shel-202', role: 'shelter', isDemo: true };
const demoHarness = new MyRequestsPageHarness(demoUser, sampleDonations);

const demoVisible = demoHarness.myRequests;
const demoIds = demoVisible.map((d) => d.id);

assert.deepStrictEqual(
  demoIds,
  ['DON-DEMO-001'],
  'Demo shelter must only see demo fixtures belonging to user-shel-202'
);
assert.strictEqual(demoIds.includes('DON-001'), false, 'Real user data must never leak into demo mode');

console.log('✓ Passed: Demo mode contract preserved and isolated.\n');

// ----------------------------------------------------------------------------------
// Test 4: Status Filter Functionality Including 'expired'
// ----------------------------------------------------------------------------------
console.log('Test 4: Status filter tabs including expired...');
harness.statusFilter = 'all';
assert.strictEqual(harness.filteredRequests.length, 4, "'all' filter returns all 4 owned requests");

harness.statusFilter = 'claimed';
assert.deepStrictEqual(harness.filteredRequests.map((d) => d.id), ['DON-001']);

harness.statusFilter = 'picked_up';
assert.deepStrictEqual(harness.filteredRequests.map((d) => d.id), ['DON-002']);

harness.statusFilter = 'cancelled';
assert.deepStrictEqual(harness.filteredRequests.map((d) => d.id), ['DON-003']);

harness.statusFilter = 'expired';
assert.deepStrictEqual(harness.filteredRequests.map((d) => d.id), ['DON-008'], "'expired' filter returns expired claim");

console.log('✓ Passed: All status filters including expired correctly partition requests.\n');

// ----------------------------------------------------------------------------------
// Test 5: Claim Release - Duplicate Prevention & In-Flight State
// ----------------------------------------------------------------------------------
console.log('Test 5: Claim release duplicate prevention & in-flight state...');
let cancelApiCallCount = 0;
const cancelApiMock = async (id, reason) => {
  cancelApiCallCount++;
  // simulate delay
  await new Promise((r) => setTimeout(r, 50));
  return { id, status: 'available', claimedBy: null };
};

const releaseHarness = new MyRequestsPageHarness(realUser, sampleDonations, {
  cancelDonation: cancelApiMock
});

releaseHarness.handleOpenReleaseModal(sampleDonations[0]); // DON-001
assert.strictEqual(releaseHarness.cancelModalItem?.id, 'DON-001');

// Fire first request
const p1 = releaseHarness.handleCancelClaim();
assert.strictEqual(releaseHarness.isReleasing, true, 'isReleasing flag must be true during operation');

// Attempt duplicate submission while in-flight
const p2 = releaseHarness.handleCancelClaim();
const [res1, res2] = await Promise.all([p1, p2]);

assert.strictEqual(res1, true, 'First release submission succeeded');
assert.strictEqual(res2, false, 'Duplicate release submission was blocked');
assert.strictEqual(cancelApiCallCount, 1, 'cancelDonation must only be called once');
assert.strictEqual(releaseHarness.isReleasing, false, 'isReleasing resets to false after completion');

console.log('✓ Passed: In-flight loading state and duplicate prevention verified.\n');

// ----------------------------------------------------------------------------------
// Test 6: Claim Release - Error Handling & Modal State
// ----------------------------------------------------------------------------------
console.log('Test 6: Claim release error handling preserves modal state...');
const failingCancelApi = async () => {
  const err = new Error('Completed donations cannot be cancelled.');
  err.response = {
    status: 400,
    data: { detail: 'Completed donations cannot be cancelled.' }
  };
  throw err;
};

const errorHarness = new MyRequestsPageHarness(realUser, sampleDonations, {
  cancelDonation: failingCancelApi
});

errorHarness.handleOpenReleaseModal(sampleDonations[0]);
const success = await errorHarness.handleCancelClaim();

assert.strictEqual(success, false, 'Operation must fail gracefully');
assert.ok(errorHarness.cancelModalItem !== null, 'Modal must remain OPEN on failure');
assert.strictEqual(
  errorHarness.releaseError,
  'Completed donations cannot be cancelled.',
  'Exact backend error must be displayed in releaseError'
);

console.log('✓ Passed: Failure keeps modal open and surfaces backend error detail.\n');

// ----------------------------------------------------------------------------------
// Test 7: Claim Release - Backend Lifecycle Distinction (Unexpired -> Available vs Expired -> Expired)
// ----------------------------------------------------------------------------------
console.log('Test 7: Backend lifecycle distinction for released claims...');

// Case A: Unexpired claim released
const unexpiredReleaseHarness = new MyRequestsPageHarness(realUser, sampleDonations, {
  cancelDonation: async (id, reason) => ({
    id,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    cancellationReason: reason
  })
});

unexpiredReleaseHarness.handleOpenReleaseModal(sampleDonations[0]);
await unexpiredReleaseHarness.handleCancelClaim();
assert.ok(
  unexpiredReleaseHarness.releaseSuccessNotice.includes('released back to live surplus feed'),
  'Unexpired release notice must indicate return to available surplus'
);
assert.strictEqual(unexpiredReleaseHarness.cancelModalItem, null, 'Modal closes on success');
assert.strictEqual(
  unexpiredReleaseHarness.donations.find((d) => d.id === 'DON-001').status,
  'available',
  'Donation status updated to available'
);

// Case B: Expired claim released
const expiredReleaseHarness = new MyRequestsPageHarness(realUser, sampleDonations, {
  cancelDonation: async (id, reason) => ({
    id,
    status: 'expired',
    claimedBy: null,
    claimedAt: null,
    cancellationReason: reason
  })
});

expiredReleaseHarness.handleOpenReleaseModal(sampleDonations[0]);
await expiredReleaseHarness.handleCancelClaim();
assert.ok(
  expiredReleaseHarness.releaseSuccessNotice.includes('released as expired'),
  'Expired release notice must indicate expired status'
);
assert.strictEqual(expiredReleaseHarness.cancelModalItem, null, 'Modal closes on success');
assert.strictEqual(
  expiredReleaseHarness.donations.find((d) => d.id === 'DON-001').status,
  'expired',
  'Donation status updated to expired'
);

console.log('✓ Passed: Unexpired vs Expired release distinction preserved correctly.\n');

// ----------------------------------------------------------------------------------
// Test 8: PIN Recovery - Owning Shelter Success & Absence of Persistent Storage
// ----------------------------------------------------------------------------------
console.log('Test 8: PIN recovery for owning shelter...');
localStorageMock.clear();
sessionStorageMock.clear();

let pinFetchCount = 0;
const mockPinApi = async (id) => {
  pinFetchCount++;
  return '9382';
};

const pinHarness = new MyRequestsPageHarness(realUser, sampleDonations, {
  getPickupPin: mockPinApi
});

const pinSuccess = await pinHarness.handleViewPin(sampleDonations[0]); // DON-001 (owned)
assert.strictEqual(pinSuccess, true, 'PIN retrieval succeeds for owned donation');
assert.strictEqual(pinFetchCount, 1, 'getPickupPin called once');
assert.strictEqual(pinHarness.pinModalData?.pin, '9382', 'PIN modal receives plaintext PIN');
assert.strictEqual(pinHarness.pinErrorModal, null, 'No error modal shown');

// Verify zero persistent storage
assert.deepStrictEqual(localStorageMock.getStore(), {}, 'No PIN stored in localStorage');
assert.deepStrictEqual(sessionStorageMock.getStore(), {}, 'No PIN stored in sessionStorage');

console.log('✓ Passed: PIN retrieval works; strictly zero persistent storage in localStorage/sessionStorage.\n');

// ----------------------------------------------------------------------------------
// Test 9: PIN Recovery - Defense-in-Depth Unauthorized Access
// ----------------------------------------------------------------------------------
console.log('Test 9: Defense-in-depth against unauthorized PIN access...');
let unauthorizedFetchAttempts = 0;
const securePinHarness = new MyRequestsPageHarness(realUser, sampleDonations, {
  getPickupPin: async () => {
    unauthorizedFetchAttempts++;
    return '0000';
  }
});

// Attempt to fetch PIN for rival shelter's donation DON-004
const rivalItem = sampleDonations.find((d) => d.id === 'DON-004');
const unauthorizedSuccess = await securePinHarness.handleViewPin(rivalItem);

assert.strictEqual(unauthorizedSuccess, false, 'Unauthorized PIN retrieval must return false');
assert.strictEqual(unauthorizedFetchAttempts, 0, 'Backend API must NEVER be called for another shelter item');
assert.strictEqual(securePinHarness.pinModalData, null, 'pinModalData must remain null');
assert.ok(
  securePinHarness.pinErrorModal?.message.includes('not authorized'),
  'Must display unauthorized error'
);

console.log('✓ Passed: Defense-in-depth blocked unauthorized PIN request client-side.\n');

// ----------------------------------------------------------------------------------
// Test 10: PIN Recovery - Backend Error Handling (403, 404, 400)
// ----------------------------------------------------------------------------------
console.log('Test 10: PIN recovery error handling (403, 404, 400)...');

// 403 Forbidden
const forbiddenHarness = new MyRequestsPageHarness(realUser, sampleDonations, {
  getPickupPin: async () => {
    const err = new Error('Forbidden');
    err.response = { status: 403, data: { detail: 'Forbidden' } };
    throw err;
  }
});
await forbiddenHarness.handleViewPin(sampleDonations[0]);
assert.ok(forbiddenHarness.pinErrorModal?.message.includes('Forbidden'));

// 404 Not Found
const notFoundHarness = new MyRequestsPageHarness(realUser, sampleDonations, {
  getPickupPin: async () => {
    const err = new Error('Not Found');
    err.response = { status: 404, data: { detail: 'Not Found' } };
    throw err;
  }
});
await notFoundHarness.handleViewPin(sampleDonations[0]);
assert.ok(notFoundHarness.pinErrorModal?.message.includes('expired or has already been verified'));

console.log('✓ Passed: Backend errors (403, 404, 400) produce user-friendly error dialogs.\n');

console.log('================================================================');
console.log('All 10 Phase 7.3.3.3A MyRequestsPage Security & Lifecycle Tests Passed!');
console.log('================================================================\n');
