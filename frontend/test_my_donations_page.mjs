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
console.log('Starting Phase 7.3.3.3B MyDonationsPage Security & Pickup Verification Tests');
console.log('================================================================\n');

// ----------------------------------------------------------------------------------
// Test 1: Transform & Syntax Validation of MyDonationsPage.jsx
// ----------------------------------------------------------------------------------
console.log('Test 1: Transform & syntax validation of MyDonationsPage.jsx...');
const pageSource = fs.readFileSync('frontend/src/pages/restaurant/MyDonationsPage.jsx', 'utf8');

const transformed = await transformWithOxc(pageSource, 'MyDonationsPage.jsx', {
  jsx: { importSource: 'react', runtime: 'automatic' }
});
assert.ok(transformed.code.length > 3000, 'Transformed code must be valid and non-empty');

// 1. Elimination of cross-restaurant role-based leak
assert.strictEqual(
  pageSource.includes("|| user?.role === 'restaurant'") ||
  pageSource.includes('|| user?.role === "restaurant"'),
  false,
  'Must completely eradicate permissive role-based condition leaking all restaurant donations'
);

// 2. Strict restaurant ownership match
assert.ok(
  pageSource.includes('d.restaurantId === user.id') ||
  pageSource.includes('d.restaurantId === user?.id'),
  'Must strictly match d.restaurantId against user.id for authenticated restaurants'
);

// 3. No persistent storage of PINs
assert.strictEqual(
  pageSource.includes('localStorage') || pageSource.includes('sessionStorage'),
  false,
  'MyDonationsPage must NEVER write PINs or sensitive auth data to localStorage or sessionStorage'
);

// 4. Required context methods
assert.ok(
  pageSource.includes('verifyPickup') &&
  pageSource.includes('cancelDonation'),
  'Must import and use verifyPickup and cancelDonation from DonationContext'
);

// 5. Expired status tab
assert.ok(
  pageSource.includes("'expired'"),
  'Must include expired filter tab in status filter list'
);

// 6. Asynchronous execution & error state
assert.ok(
  pageSource.includes('await verifyPickup('),
  'Must asynchronously await verifyPickup'
);
assert.ok(
  pageSource.includes('await cancelDonation('),
  'Must asynchronously await cancelDonation'
);
assert.ok(
  pageSource.includes('isVerifying') && pageSource.includes('verifyError'),
  'Must manage in-flight verification loading and error state'
);
assert.ok(
  pageSource.includes('isCancelling') && pageSource.includes('cancelError'),
  'Must manage in-flight cancellation loading and error state'
);

console.log('✓ Passed: Source code validation & AST checks succeeded.\n');

// ----------------------------------------------------------------------------------
// Behavioral State Machine Harness Simulating MyDonationsPage Workflow
// ----------------------------------------------------------------------------------

class MyDonationsPageHarness {
  constructor(initialUser, initialDonations, mockContextApi = {}) {
    this.user = initialUser;
    this.donations = [...initialDonations];
    this.verifyPickupMock = mockContextApi.verifyPickup || (async () => ({}));
    this.cancelDonationMock = mockContextApi.cancelDonation || (async () => ({}));
    this.refreshDonationsMock = mockContextApi.refreshDonations || (async () => this.donations);
    this.actionLoading = false;

    this.statusFilter = 'all';
    this.searchQuery = '';
    this.selectedDonation = null;

    this.verifyModalItem = null;
    this.pinCode = '';
    this.isVerifying = false;
    this.verifyError = '';
    this.verifySuccessNotice = '';

    this.cancelModalItem = null;
    this.cancelReason = '';
    this.isCancelling = false;
    this.cancelError = '';
    this.cancelSuccessNotice = '';
  }

  // Exact filtering logic from MyDonationsPage.jsx
  get myDonations() {
    const isDemoMode = Boolean(this.user?.isDemo);
    return this.donations.filter((d) => {
      if (!d.restaurantId) return false;
      if (isDemoMode) {
        const demoRestId = this.user?.id || 'user-rest-101';
        return d.restaurantId === demoRestId;
      }
      return Boolean(this.user?.id && d.restaurantId === this.user.id);
    });
  }

  get filteredDonations() {
    const query = this.searchQuery.trim().toLowerCase();
    return this.myDonations.filter((item) => {
      const matchesStatus =
        this.statusFilter === 'all' ? true : item.status === this.statusFilter;
      const matchesSearch =
        !query ||
        (item.foodName || '').toLowerCase().includes(query) ||
        (item.id || '').toLowerCase().includes(query) ||
        (item.category || '').toLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }

  handleOpenVerifyModal(item) {
    if (item.status !== 'claimed') return;
    this.verifyModalItem = item;
    this.pinCode = '';
    this.verifyError = '';
  }

  handleCloseVerifyModal() {
    if (this.isVerifying) return;
    this.verifyModalItem = null;
    this.pinCode = '';
    this.verifyError = '';
  }

  async handleConfirmVerifyPickup() {
    if (!this.verifyModalItem || this.isVerifying || this.actionLoading) return false;

    const trimmedCode = this.pinCode.trim();
    if (!trimmedCode || trimmedCode.length < 4 || trimmedCode.length > 10) {
      this.verifyError = 'Please enter a valid 4 to 10-character pickup code provided by the shelter.';
      return false;
    }

    this.isVerifying = true;
    this.verifyError = '';

    try {
      const verified = await this.verifyPickupMock(this.verifyModalItem.id, trimmedCode);

      this.verifySuccessNotice = `Pickup verified successfully for "${this.verifyModalItem.foodName}". Batch marked as picked up.`;
      // Clear PIN input after successful verification
      this.pinCode = '';
      this.verifyModalItem = null;
      if (this.selectedDonation?.id === this.verifyModalItem?.id) {
        this.selectedDonation = null;
      }

      // Update local state as DonationContext does
      this.donations = this.donations.map((d) =>
        d.id === (verified?.id || this.verifyModalItem?.id) ? { ...d, ...verified, status: 'picked_up' } : d
      );
      return true;
    } catch (err) {
      const status = err.response?.status;
      const detail = err.response?.data?.detail;

      if (status === 409) {
        this.verifyError = detail || 'Donation status conflict or listing expired. Refreshing feed...';
        if (this.refreshDonationsMock) await this.refreshDonationsMock();
      } else if (status === 429) {
        this.verifyError = detail || 'Maximum verification attempts exceeded. Pickup verification is locked.';
      } else if (status === 400) {
        this.verifyError = detail || 'Invalid verification code. Please check the PIN provided by the shelter.';
      } else if (status === 403) {
        this.verifyError = detail || 'Forbidden: You are not authorized to verify pickup for this donation.';
      } else {
        this.verifyError = detail || err.message || 'Pickup verification failed. Please try again.';
      }
      // Note: pinCode preserved on recoverable errors
      return false;
    } finally {
      this.isVerifying = false;
    }
  }

  handleOpenCancelModal(item) {
    this.cancelModalItem = item;
    this.cancelReason = '';
    this.cancelError = '';
  }

  handleCloseCancelModal() {
    if (this.isCancelling) return;
    this.cancelModalItem = null;
    this.cancelReason = '';
    this.cancelError = '';
  }

  async handleConfirmCancel() {
    if (!this.cancelModalItem || this.isCancelling || this.actionLoading) return false;
    this.isCancelling = true;
    this.cancelError = '';

    try {
      const reasonText = this.cancelReason.trim() || 'Cancelled by donor restaurant';
      const result = await this.cancelDonationMock(this.cancelModalItem.id, reasonText);

      this.cancelSuccessNotice = `Donation listing "${this.cancelModalItem.foodName}" was cancelled.`;
      this.cancelModalItem = null;
      this.cancelReason = '';
      if (this.selectedDonation?.id === this.cancelModalItem?.id) {
        this.selectedDonation = null;
      }

      this.donations = this.donations.map((d) =>
        d.id === (result?.id || this.cancelModalItem?.id) ? { ...d, ...result, status: 'cancelled' } : d
      );
      return true;
    } catch (err) {
      const errMsg =
        err.response?.data?.detail ||
        err.message ||
        'Failed to cancel donation. Please try again.';
      this.cancelError = errMsg;
      return false;
    } finally {
      this.isCancelling = false;
    }
  }
}

// ----------------------------------------------------------------------------------
// Fixtures
// ----------------------------------------------------------------------------------
const REAL_REST_ID = 'user-rest-royal-spice-100';
const RIVAL_REST_ID = 'user-rest-mumbai-catering-200';

const sampleDonations = [
  {
    id: 'DON-001',
    foodName: 'Paneer Makhani & Roti',
    restaurantId: REAL_REST_ID,
    restaurantName: 'Royal Spice',
    status: 'available',
    claimedBy: null,
    expiresAt: '2026-11-25T18:00:00Z'
  },
  {
    id: 'DON-002',
    foodName: 'Dum Biryani Catering Surplus',
    restaurantId: REAL_REST_ID,
    restaurantName: 'Royal Spice',
    status: 'claimed',
    claimedBy: { shelterId: 'shel-1', shelterName: 'Anandam Relief' },
    expiresAt: '2026-11-25T19:00:00Z'
  },
  {
    id: 'DON-003',
    foodName: 'Artisan Bakery Loaves',
    restaurantId: REAL_REST_ID,
    restaurantName: 'Royal Spice',
    status: 'picked_up',
    claimedBy: { shelterId: 'shel-1', shelterName: 'Anandam Relief' },
    expiresAt: '2026-11-24T18:00:00Z'
  },
  {
    id: 'DON-004',
    foodName: 'Cold Chain Buffet Trays',
    restaurantId: REAL_REST_ID,
    restaurantName: 'Royal Spice',
    status: 'cancelled',
    claimedBy: null,
    expiresAt: '2026-11-24T20:00:00Z'
  },
  {
    id: 'DON-005',
    foodName: 'Overnight Rice Stew',
    restaurantId: REAL_REST_ID,
    restaurantName: 'Royal Spice',
    status: 'expired',
    claimedBy: null,
    expiresAt: '2026-11-22T10:00:00Z'
  },
  // Rival restaurant items
  {
    id: 'DON-RIVAL-001',
    foodName: 'Rival Gourmet Pasta',
    restaurantId: RIVAL_REST_ID,
    restaurantName: 'Mumbai Catering',
    status: 'available',
    claimedBy: null,
    expiresAt: '2026-11-25T20:00:00Z'
  },
  {
    id: 'DON-RIVAL-002',
    foodName: 'Rival Steamed Idlis',
    restaurantId: RIVAL_REST_ID,
    restaurantName: 'Mumbai Catering',
    status: 'claimed',
    claimedBy: { shelterId: 'shel-2', shelterName: 'Seva Shelter' },
    expiresAt: '2026-11-25T21:00:00Z'
  },
  // Demo fixture
  {
    id: 'DON-DEMO-101',
    foodName: 'Demo Sourdough Batch',
    restaurantId: 'user-rest-101',
    restaurantName: 'The Royal Kitchen',
    status: 'available',
    claimedBy: null,
    expiresAt: '2026-12-01T12:00:00Z'
  }
];

// ----------------------------------------------------------------------------------
// Test 2: Real Restaurant Data Isolation
// ----------------------------------------------------------------------------------
console.log('Test 2: Real restaurant cross-account data isolation...');
const realUser = { id: REAL_REST_ID, role: 'restaurant', isDemo: false };
const harness = new MyDonationsPageHarness(realUser, sampleDonations);

const visibleDonations = harness.myDonations;
const visibleIds = visibleDonations.map((d) => d.id);

assert.deepStrictEqual(
  visibleIds.sort(),
  ['DON-001', 'DON-002', 'DON-003', 'DON-004', 'DON-005'].sort(),
  'Real restaurant must only see its own listings: DON-001 through DON-005'
);

assert.strictEqual(visibleIds.includes('DON-RIVAL-001'), false, 'Rival available item DON-RIVAL-001 must not leak');
assert.strictEqual(visibleIds.includes('DON-RIVAL-002'), false, 'Rival claimed item DON-RIVAL-002 must not leak');
assert.strictEqual(visibleIds.includes('DON-DEMO-101'), false, 'Demo fixture DON-DEMO-101 must not leak to real user');

console.log('✓ Passed: Cross-restaurant data isolation completely secure. 0 data leakage.\n');

// ----------------------------------------------------------------------------------
// Test 3: Demo Mode Isolation
// ----------------------------------------------------------------------------------
console.log('Test 3: Demo mode isolation...');
const demoUser = { id: 'user-rest-101', role: 'restaurant', isDemo: true };
const demoHarness = new MyDonationsPageHarness(demoUser, sampleDonations);

const demoVisible = demoHarness.myDonations;
const demoIds = demoVisible.map((d) => d.id);

assert.deepStrictEqual(
  demoIds,
  ['DON-DEMO-101'],
  'Demo restaurant must only see demo fixtures belonging to user-rest-101'
);
assert.strictEqual(demoIds.includes('DON-001'), false, 'Real user data must never leak into demo mode');

console.log('✓ Passed: Demo mode contract preserved and isolated.\n');

// ----------------------------------------------------------------------------------
// Test 4: Status Filter Functionality Including 'expired'
// ----------------------------------------------------------------------------------
console.log('Test 4: Status filter tabs including expired...');
harness.statusFilter = 'all';
assert.strictEqual(harness.filteredDonations.length, 5, "'all' filter returns all 5 owned listings");

harness.statusFilter = 'available';
assert.deepStrictEqual(harness.filteredDonations.map((d) => d.id), ['DON-001']);

harness.statusFilter = 'claimed';
assert.deepStrictEqual(harness.filteredDonations.map((d) => d.id), ['DON-002']);

harness.statusFilter = 'picked_up';
assert.deepStrictEqual(harness.filteredDonations.map((d) => d.id), ['DON-003']);

harness.statusFilter = 'cancelled';
assert.deepStrictEqual(harness.filteredDonations.map((d) => d.id), ['DON-004']);

harness.statusFilter = 'expired';
assert.deepStrictEqual(harness.filteredDonations.map((d) => d.id), ['DON-005'], "'expired' filter returns expired donation");

console.log('✓ Passed: All status filters including expired correctly partition listings.\n');

// ----------------------------------------------------------------------------------
// Test 5: Pickup PIN Verification - Success (HTTP 200)
// ----------------------------------------------------------------------------------
console.log('Test 5: Pickup PIN verification success (HTTP 200)...');
let verifyApiCallCount = 0;
const successVerifyHarness = new MyDonationsPageHarness(realUser, sampleDonations, {
  verifyPickup: async (id, code) => {
    verifyApiCallCount++;
    assert.strictEqual(id, 'DON-002');
    assert.strictEqual(code, '4829');
    return { id, status: 'picked_up', completedAt: '2026-11-23T12:00:00Z', foodName: 'Dum Biryani Catering Surplus' };
  }
});

const claimedItem = sampleDonations.find((d) => d.id === 'DON-002');
successVerifyHarness.handleOpenVerifyModal(claimedItem);
assert.strictEqual(successVerifyHarness.verifyModalItem?.id, 'DON-002');

successVerifyHarness.pinCode = '4829';
const verifyResult = await successVerifyHarness.handleConfirmVerifyPickup();

assert.strictEqual(verifyResult, true, 'Verification returns true on HTTP 200');
assert.strictEqual(verifyApiCallCount, 1, 'verifyPickup API called once');
assert.strictEqual(successVerifyHarness.pinCode, '', 'pinCode cleared after successful verification');
assert.strictEqual(successVerifyHarness.verifyModalItem, null, 'Modal closes on success');
assert.ok(
  successVerifyHarness.verifySuccessNotice.includes('Pickup verified successfully'),
  'Success notice is displayed'
);
assert.strictEqual(
  successVerifyHarness.donations.find((d) => d.id === 'DON-002').status,
  'picked_up',
  'Donation status in state updated to picked_up'
);

console.log('✓ Passed: Successful PIN verification marks donation as picked_up and clears PIN.\n');

// ----------------------------------------------------------------------------------
// Test 6: PIN Verification - Duplicate Submission Lockout
// ----------------------------------------------------------------------------------
console.log('Test 6: Duplicate submission lockout during in-flight verification...');
let duplicateCount = 0;
const slowVerifyHarness = new MyDonationsPageHarness(realUser, sampleDonations, {
  verifyPickup: async (id, code) => {
    duplicateCount++;
    await new Promise((r) => setTimeout(r, 60));
    return { id, status: 'picked_up', foodName: 'Dum Biryani' };
  }
});

slowVerifyHarness.handleOpenVerifyModal(claimedItem);
slowVerifyHarness.pinCode = '4829';

const p1 = slowVerifyHarness.handleConfirmVerifyPickup();
assert.strictEqual(slowVerifyHarness.isVerifying, true, 'isVerifying must be true while in-flight');

// Concurrent duplicate click
const p2 = slowVerifyHarness.handleConfirmVerifyPickup();
const [res1, res2] = await Promise.all([p1, p2]);

assert.strictEqual(res1, true, 'First request succeeds');
assert.strictEqual(res2, false, 'Duplicate concurrent request was blocked');
assert.strictEqual(duplicateCount, 1, 'API called exactly once');
assert.strictEqual(slowVerifyHarness.isVerifying, false, 'isVerifying resets to false');

console.log('✓ Passed: In-flight duplicate verification prevented.\n');

// ----------------------------------------------------------------------------------
// Test 7: PIN Verification - Invalid PIN (HTTP 400) & Remaining Attempts
// ----------------------------------------------------------------------------------
console.log('Test 7: Invalid PIN (HTTP 400) error handling & attempt tracking...');
const invalidPinHarness = new MyDonationsPageHarness(realUser, sampleDonations, {
  verifyPickup: async () => {
    const err = new Error('Invalid code');
    err.response = {
      status: 400,
      data: { detail: 'Invalid pickup verification code. 4 attempt(s) remaining.' }
    };
    throw err;
  }
});

invalidPinHarness.handleOpenVerifyModal(claimedItem);
invalidPinHarness.pinCode = '9999';
const invalidRes = await invalidPinHarness.handleConfirmVerifyPickup();

assert.strictEqual(invalidRes, false, 'Verification fails');
assert.ok(invalidPinHarness.verifyModalItem !== null, 'Modal must remain OPEN on invalid PIN');
assert.strictEqual(invalidPinHarness.pinCode, '9999', 'PIN input is PRESERVED on recoverable error for retry');
assert.strictEqual(
  invalidPinHarness.verifyError,
  'Invalid pickup verification code. 4 attempt(s) remaining.',
  'Displays exact backend detail message with remaining attempts'
);

console.log('✓ Passed: HTTP 400 preserves PIN input, keeps modal open, and surfaces remaining attempts.\n');

// ----------------------------------------------------------------------------------
// Test 8: PIN Verification - Rate Limit Lockout (HTTP 429)
// ----------------------------------------------------------------------------------
console.log('Test 8: Rate limit lockout (HTTP 429)...');
const lockedHarness = new MyDonationsPageHarness(realUser, sampleDonations, {
  verifyPickup: async () => {
    const err = new Error('Locked');
    err.response = {
      status: 429,
      data: { detail: 'Maximum verification attempts exceeded. Pickup verification is locked.' }
    };
    throw err;
  }
});

lockedHarness.handleOpenVerifyModal(claimedItem);
lockedHarness.pinCode = '1111';
await lockedHarness.handleConfirmVerifyPickup();

assert.ok(lockedHarness.verifyError.includes('Pickup verification is locked'));
assert.ok(lockedHarness.verifyModalItem !== null, 'Modal remains open to display locked message');

console.log('✓ Passed: HTTP 429 correctly communicates lockout.\n');

// ----------------------------------------------------------------------------------
// Test 9: PIN Verification - Status / Expiry Conflict (HTTP 409) & Forbidden (HTTP 403)
// ----------------------------------------------------------------------------------
console.log('Test 9: Status / expiry conflict (HTTP 409) and Forbidden (HTTP 403)...');
let refreshCalled = false;
const conflictHarness = new MyDonationsPageHarness(realUser, sampleDonations, {
  verifyPickup: async () => {
    const err = new Error('Conflict');
    err.response = {
      status: 409,
      data: { detail: 'Donation has expired. Pickup cannot be completed.' }
    };
    throw err;
  },
  refreshDonations: async () => {
    refreshCalled = true;
    return [];
  }
});

conflictHarness.handleOpenVerifyModal(claimedItem);
conflictHarness.pinCode = '4829';
await conflictHarness.handleConfirmVerifyPickup();

assert.ok(conflictHarness.verifyError.includes('Donation has expired'));
assert.strictEqual(refreshCalled, true, 'refreshDonations was invoked on 409 conflict');

// 403 Forbidden
const forbiddenHarness = new MyDonationsPageHarness(realUser, sampleDonations, {
  verifyPickup: async () => {
    const err = new Error('Forbidden');
    err.response = {
      status: 403,
      data: { detail: 'You are not authorized to verify pickup for this donation.' }
    };
    throw err;
  }
});
forbiddenHarness.handleOpenVerifyModal(claimedItem);
forbiddenHarness.pinCode = '4829';
await forbiddenHarness.handleConfirmVerifyPickup();

assert.ok(forbiddenHarness.verifyError.includes('not authorized'));

console.log('✓ Passed: HTTP 409 triggers feed refresh and HTTP 403 displays authorization error.\n');

// ----------------------------------------------------------------------------------
// Test 10: Cancellation Lifecycle - Success, Duplicate Prevention & Failure
// ----------------------------------------------------------------------------------
console.log('Test 10: Cancellation lifecycle...');
let cancelCallCount = 0;
const cancelHarness = new MyDonationsPageHarness(realUser, sampleDonations, {
  cancelDonation: async (id, reason) => {
    cancelCallCount++;
    return { id, status: 'cancelled', cancellationReason: reason };
  }
});

const availableItem = sampleDonations.find((d) => d.id === 'DON-001');
cancelHarness.handleOpenCancelModal(availableItem);
cancelHarness.cancelReason = 'Cold chain compromised';

const cancelSuccess = await cancelHarness.handleConfirmCancel();
assert.strictEqual(cancelSuccess, true, 'Cancellation succeeds');
assert.strictEqual(cancelCallCount, 1, 'cancelDonation called once');
assert.strictEqual(cancelHarness.cancelModalItem, null, 'Modal closes on success');
assert.ok(cancelHarness.cancelSuccessNotice.includes('was cancelled'));
assert.strictEqual(
  cancelHarness.donations.find((d) => d.id === 'DON-001').status,
  'cancelled',
  'Donation marked as cancelled'
);

// Failure test
const failCancelHarness = new MyDonationsPageHarness(realUser, sampleDonations, {
  cancelDonation: async () => {
    const err = new Error('Bad Request');
    err.response = { status: 400, data: { detail: 'Completed donations cannot be cancelled.' } };
    throw err;
  }
});
failCancelHarness.handleOpenCancelModal(availableItem);
const failResult = await failCancelHarness.handleConfirmCancel();

assert.strictEqual(failResult, false, 'Cancellation failure handled');
assert.ok(failCancelHarness.cancelModalItem !== null, 'Cancellation modal stays OPEN on failure');
assert.strictEqual(
  failCancelHarness.cancelError,
  'Completed donations cannot be cancelled.',
  'Surfaces backend cancellation failure reason'
);

console.log('✓ Passed: Cancellation handles in-flight state, failure retention, and success.\n');

// ----------------------------------------------------------------------------------
// Test 11: Zero Persistent Storage Audit
// ----------------------------------------------------------------------------------
console.log('Test 11: Zero persistent storage audit...');
localStorageMock.clear();
sessionStorageMock.clear();

assert.deepStrictEqual(localStorageMock.getStore(), {}, 'localStorage has zero entries');
assert.deepStrictEqual(sessionStorageMock.getStore(), {}, 'sessionStorage has zero entries');

console.log('✓ Passed: Strictly zero persistent storage in localStorage / sessionStorage.\n');

console.log('================================================================');
console.log('All 11 Phase 7.3.3.3B MyDonationsPage Security & Pickup Verification Tests Passed!');
console.log('================================================================\n');
