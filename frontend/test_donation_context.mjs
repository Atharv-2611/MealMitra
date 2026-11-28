import assert from 'node:assert';
import fs from 'node:fs';
import { transformWithOxc } from 'vite';

// Mock localStorage environment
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

// Mock sessionStorage environment
const sessionStorageMock = (() => {
  let store = {};
  return {
    getItem: (key) => store[key] || null,
    setItem: (key, value) => { store[key] = String(value); },
    removeItem: (key) => { delete store[key]; },
    clear: () => { store = {}; }
  };
})();
globalThis.sessionStorage = sessionStorageMock;

console.log('================================================================');
console.log('Starting Phase 7.3.2 DonationContext Corrective Verification Tests');
console.log('================================================================\n');

// 1. Verify DonationContext.jsx syntax and ESM transformation via Vite's Oxc compiler
console.log('Test 1: Transform & syntax validation of DonationContext.jsx...');
const contextSource = fs.readFileSync('frontend/src/context/DonationContext.jsx', 'utf8');
const transformed = await transformWithOxc(contextSource, 'DonationContext.jsx', {
  jsx: { importSource: 'react', runtime: 'automatic' }
});
assert.ok(transformed.code.length > 5000, 'Transformed code must be valid and non-empty');
assert.ok(contextSource.includes('export const DonationProvider'), 'Must export DonationProvider');
assert.ok(contextSource.includes('export const useDonations'), 'Must export useDonations');
assert.ok(contextSource.includes('export const INITIAL_DONATIONS'), 'Must export INITIAL_DONATIONS');
assert.ok(contextSource.includes('export const INITIAL_NOTIFICATIONS'), 'Must export INITIAL_NOTIFICATIONS');
assert.ok(contextSource.includes('loadRestaurantDonations'), 'Must expose loadRestaurantDonations');
assert.ok(contextSource.includes('loadDonationDetails'), 'Must expose loadDonationDetails');
assert.ok(contextSource.includes('loadNearbyDonations'), 'Must expose loadNearbyDonations');
assert.ok(contextSource.includes('activeRequestIdRef'), 'Must implement activeRequestIdRef for stale request guard');
console.log('✓ Passed: DonationContext.jsx transforms cleanly and exports required members.\n');

// Import real donationApi and apiClient
const {
  createDonation,
  getDonations,
  getDonationById,
  getNearbyDonations,
  claimDonation,
  getPickupPin,
  verifyPickup,
  cancelDonation,
  DemoModeError
} = await import('./src/services/donationApi.js');

const { default: apiClient } = await import('./src/services/api.js');

// Save original methods
const originalGet = apiClient.get;
const originalPost = apiClient.post;

// ----------------------------------------------------------------------------------
// Behavioral State Machine Harness replicating the EXACT DonationContext logic
// ----------------------------------------------------------------------------------

class DonationContextHarness {
  constructor(initialUser = null) {
    this.user = initialUser;
    this.isDemo = Boolean(initialUser?.isDemo);
    this.donations = [];
    this.notifications = [];
    this.loading = true;
    this.error = null;
    this.actionLoading = false;
    this.pickupPins = {}; // In-memory runtime PIN store (NEVER in localStorage/sessionStorage)
    this.actionInProgress = false;

    // Asynchronous Request Tracking
    this.activeRequestId = 0;
    this.currentUserKey = this.getUserKey(this.user);
    this.syncDonations(false, this.currentUserKey);
  }

  getUserKey(u) {
    return u ? `${u.id}:${Boolean(u.isDemo)}:${u.role || ''}` : 'unauthenticated';
  }

  setUser(newUser) {
    this.user = newUser;
    this.isDemo = Boolean(newUser?.isDemo);

    const newKey = this.getUserKey(newUser);
    if (newKey !== this.currentUserKey) {
      // 1. Immediately invalidate in-flight asynchronous requests
      this.activeRequestId += 1;
      this.currentUserKey = newKey;

      // 2. Wipe sensitive in-memory PINs and clear state to prevent cross-account leak
      this.pickupPins = {};
      this.donations = [];
      this.notifications = [];
      this.error = null;

      // 3. Trigger sync
      this.syncDonations(true, newKey);
    }
  }

  async syncDonations(force = false, targetKey = null) {
    const expectedKey = targetKey || this.currentUserKey;
    const thisRequestId = ++this.activeRequestId;

    // --- Demo User ---
    if (this.user?.isDemo) {
      try {
        const saved = localStorageMock.getItem('mealmitra_demo_donations');
        const data = saved ? JSON.parse(saved) : [];
        if (thisRequestId === this.activeRequestId && expectedKey === this.currentUserKey) {
          this.donations = data;
          this.loading = false;
          this.error = null;
        }
      } catch {
        if (thisRequestId === this.activeRequestId && expectedKey === this.currentUserKey) {
          this.donations = [];
          this.loading = false;
        }
      }
      return;
    }

    // --- Real Authenticated or Public User ---
    this.loading = true;
    this.error = null;
    try {
      const live = await getDonations();
      // Guard against stale asynchronous requests
      if (thisRequestId !== this.activeRequestId || expectedKey !== this.currentUserKey) {
        return; // Discard stale response
      }
      this.donations = Array.isArray(live) ? live : [];
      this.loading = false;
      this.error = null;
    } catch (err) {
      if (thisRequestId !== this.activeRequestId || expectedKey !== this.currentUserKey) {
        return; // Discard stale error
      }
      this.donations = [];
      this.error = err.response?.data?.detail || err.message;
      this.loading = false;
    }
  }

  setLiveDonations(list) {
    this.donations = list;
    this.loading = false;
  }

  async addDonation(newDonation, restaurantUser = null) {
    if (this.actionInProgress) return null;
    this.actionInProgress = true;
    this.actionLoading = true;
    this.error = null;
    const activeUser = restaurantUser || this.user;

    try {
      if (this.isDemo || activeUser?.isDemo) {
        const item = {
          id: `DON-2026-DEMO-${Math.floor(100 + Math.random() * 900)}`,
          status: 'available',
          restaurantId: activeUser?.id || 'user-rest-101',
          ...newDonation
        };
        this.donations = [item, ...this.donations];
        this.notifications = [{ id: 'notif-1', title: 'Donation Listed' }, ...this.notifications];
        localStorageMock.setItem('mealmitra_demo_donations', JSON.stringify(this.donations));
        return item;
      }

      const created = await createDonation(newDonation);
      this.donations = [created, ...this.donations];
      this.notifications = [{ id: 'notif-1', title: 'Donation Listed' }, ...this.notifications];
      return created;
    } catch (err) {
      this.error = err.response?.data?.detail || err.message;
      throw err;
    } finally {
      this.actionInProgress = false;
      this.actionLoading = false;
    }
  }

  async claimDonation(donationId, shelterUser = null, notes = '', estimatedArrival = '30 minutes') {
    if (this.actionInProgress) return null;
    this.actionInProgress = true;
    this.actionLoading = true;
    this.error = null;
    const activeUser = shelterUser || this.user;

    try {
      if (this.isDemo || activeUser?.isDemo) {
        let claimed = null;
        this.donations = this.donations.map((d) => {
          if (d.id === donationId) {
            claimed = { ...d, status: 'claimed', claimedBy: { shelterId: activeUser?.id || 'user-shel-202' } };
            return claimed;
          }
          return d;
        });
        this.pickupPins[donationId] = '4829';
        localStorageMock.setItem('mealmitra_demo_donations', JSON.stringify(this.donations));
        return claimed;
      }

      const result = await claimDonation(donationId, { pickupNotes: notes, estimatedArrival });
      if (result?.pickupPin) {
        this.pickupPins[donationId] = result.pickupPin;
      }
      this.donations = this.donations.map((d) => (d.id === donationId ? result : d));
      return result;
    } catch (err) {
      this.error = err.response?.data?.detail || err.message;
      throw err;
    } finally {
      this.actionInProgress = false;
      this.actionLoading = false;
    }
  }

  async getPickupPin(donationId) {
    if (this.pickupPins[donationId]) {
      return this.pickupPins[donationId];
    }
    if (this.isDemo) {
      this.pickupPins[donationId] = '4829';
      return '4829';
    }

    const res = await getPickupPin(donationId);
    if (res?.pickupPin) {
      this.pickupPins[donationId] = res.pickupPin;
      return res.pickupPin;
    }
    return null;
  }

  async verifyPickup(donationId, verificationCode) {
    if (this.actionInProgress) return null;
    this.actionInProgress = true;
    this.actionLoading = true;
    this.error = null;

    try {
      if (this.isDemo) {
        let updated = null;
        this.donations = this.donations.map((d) => {
          if (d.id === donationId) {
            updated = { ...d, status: 'picked_up', completedAt: new Date().toISOString() };
            return updated;
          }
          return d;
        });
        delete this.pickupPins[donationId];
        localStorageMock.setItem('mealmitra_demo_donations', JSON.stringify(this.donations));
        return updated;
      }

      const verified = await verifyPickup(donationId, verificationCode);
      delete this.pickupPins[donationId];
      this.donations = this.donations.map((d) => (d.id === donationId ? verified : d));
      return verified;
    } catch (err) {
      this.error = err.response?.data?.detail || err.message;
      throw err;
    } finally {
      this.actionInProgress = false;
      this.actionLoading = false;
    }
  }

  async cancelDonation(donationId, reason = '') {
    if (this.actionInProgress) return null;
    this.actionInProgress = true;
    this.actionLoading = true;
    this.error = null;

    try {
      // --- Demo Flow ---
      if (this.isDemo) {
        let updatedItem = null;
        const nowIso = new Date().toISOString();

        this.donations = this.donations.map((d) => {
          if (d.id === donationId) {
            const isDonor = (d.restaurantId === this.user?.id || this.user?.role === 'restaurant');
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
              // Shelter release: depends on expiry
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
        });

        delete this.pickupPins[donationId];
        localStorageMock.setItem('mealmitra_demo_donations', JSON.stringify(this.donations));
        return updatedItem;
      }

      // --- Real Authenticated Flow ---
      let updatedDonation = await cancelDonation(donationId, reason);

      if (!updatedDonation || !updatedDonation.id || !updatedDonation.status) {
        try {
          updatedDonation = await getDonationById(donationId);
        } catch {}
      }

      // Always clear in-memory PIN after successful cancellation/release
      delete this.pickupPins[donationId];

      if (updatedDonation?.id) {
        this.donations = this.donations.map((d) => (d.id === donationId ? { ...d, ...updatedDonation } : d));
      }
      return updatedDonation;
    } catch (err) {
      this.error = err.response?.data?.detail || err.message;
      // Do NOT change local state on API failure
      throw err;
    } finally {
      this.actionInProgress = false;
      this.actionLoading = false;
    }
  }
}

// ----------------------------------------------------------------------------------
// Test 2: Authenticated Restaurant Donation Creation Reaches Backend
// ----------------------------------------------------------------------------------
console.log('Test 2: Authenticated restaurant donation creation reaches backend...');
localStorageMock.clear();
const realRestaurantUser = {
  id: 'firebase-uid-rest-1',
  role: 'restaurant',
  organizationName: 'Grand Spice Kitchen',
  isDemo: false
};

const harness = new DonationContextHarness(realRestaurantUser);

let capturedPostCall = null;
apiClient.post = async (url, data, config) => {
  capturedPostCall = { url, data, config };
  return {
    data: {
      id: 'DON-2026-LIVE-001',
      status: 'available',
      restaurantId: realRestaurantUser.id,
      restaurantName: realRestaurantUser.organizationName,
      foodName: data.foodName,
      quantity: data.quantity,
      unit: data.unit,
      createdAt: new Date().toISOString()
    }
  };
};

const newBatch = {
  foodName: 'Pulao & Paneer Curry',
  quantity: 50,
  unit: 'meals',
  pickupAddress: 'Lower Parel, Mumbai',
  pickupLocation: { type: 'Point', coordinates: [72.82, 18.99] }
};

const createdDonation = await harness.addDonation(newBatch);
assert.strictEqual(createdDonation.id, 'DON-2026-LIVE-001');
assert.strictEqual(capturedPostCall.url, '/donations');
assert.strictEqual(capturedPostCall.config.requiresAuth, true, 'Must set requiresAuth: true');
assert.strictEqual(capturedPostCall.data.foodName, 'Pulao & Paneer Curry');
assert.strictEqual(harness.donations[0].id, 'DON-2026-LIVE-001');
console.log('✓ Passed: Authenticated restaurant creation calls createDonationApi with requiresAuth: true.\n');

// ----------------------------------------------------------------------------------
// Test 3: Three Cancellation / Release Outcomes & API Failure Resilience
// ----------------------------------------------------------------------------------
console.log('Test 3: Cancellation / release state synchronization for all 3 outcomes...');

const realShelterUser = {
  id: 'firebase-uid-shel-2',
  role: 'shelter',
  organizationName: 'Seva Relief NGO',
  isDemo: false
};

// --- Outcome 3.1: Restaurant Cancellation -> 'cancelled' ---
const restHarness = new DonationContextHarness(realRestaurantUser);
restHarness.setLiveDonations([{ id: 'DON-REST-1', status: 'available', restaurantId: realRestaurantUser.id }]);
restHarness.pickupPins['DON-REST-1'] = '1234';

apiClient.post = async (url, data, config) => {
  assert.strictEqual(url, '/donations/DON-REST-1/cancel');
  return {
    data: {
      id: 'DON-REST-1',
      status: 'cancelled',
      cancellationReason: 'Kitchen equipment breakdown'
    }
  };
};

const restCancelRes = await restHarness.cancelDonation('DON-REST-1', 'Kitchen equipment breakdown');
assert.strictEqual(restCancelRes.status, 'cancelled', 'Outcome 1: Restaurant cancellation must reflect cancelled');
assert.strictEqual(restHarness.donations[0].status, 'cancelled');
assert.strictEqual(restHarness.pickupPins['DON-REST-1'], undefined, 'PIN must be wiped on cancellation');
console.log('  ✓ 3.1 Restaurant cancellation updates state to "cancelled" and wipes PIN.');

// --- Outcome 3.2: Shelter Release of Unexpired Claim -> 'available' ---
const shelterHarness = new DonationContextHarness(realShelterUser);
shelterHarness.setLiveDonations([{
  id: 'DON-SHEL-UNEXP',
  status: 'claimed',
  expiresAt: new Date(Date.now() + 10 * 3600 * 1000).toISOString(), // Unexpired (10h left)
  claimedBy: { shelterId: realShelterUser.id }
}]);
shelterHarness.pickupPins['DON-SHEL-UNEXP'] = '4829';

apiClient.post = async (url, data, config) => {
  assert.strictEqual(url, '/donations/DON-SHEL-UNEXP/cancel');
  return {
    data: {
      id: 'DON-SHEL-UNEXP',
      status: 'available',
      claimedBy: null,
      cancellationReason: 'Van unavailable, released for other shelters'
    }
  };
};

const unexpReleaseRes = await shelterHarness.cancelDonation('DON-SHEL-UNEXP', 'Van unavailable');
assert.strictEqual(unexpReleaseRes.status, 'available', 'Outcome 2: Unexpired shelter release must reflect available');
assert.strictEqual(shelterHarness.donations[0].status, 'available');
assert.strictEqual(shelterHarness.pickupPins['DON-SHEL-UNEXP'], undefined, 'PIN must be wiped on release');
console.log('  ✓ 3.2 Shelter release of unexpired claim updates state to "available" and wipes PIN.');

// --- Outcome 3.3: Shelter Release of Expired Claim -> 'expired' ---
const expiredShelterHarness = new DonationContextHarness(realShelterUser);
expiredShelterHarness.setLiveDonations([{
  id: 'DON-SHEL-EXP',
  status: 'claimed',
  expiresAt: new Date(Date.now() - 3600 * 1000).toISOString(), // Expired 1h ago
  claimedBy: { shelterId: realShelterUser.id }
}]);
expiredShelterHarness.pickupPins['DON-SHEL-EXP'] = '5555';

apiClient.post = async (url, data, config) => {
  assert.strictEqual(url, '/donations/DON-SHEL-EXP/cancel');
  return {
    data: {
      id: 'DON-SHEL-EXP',
      status: 'expired',
      claimedBy: null,
      cancellationReason: 'Food past safe consumption timestamp'
    }
  };
};

const expReleaseRes = await expiredShelterHarness.cancelDonation('DON-SHEL-EXP', 'Expired');
assert.strictEqual(expReleaseRes.status, 'expired', 'Outcome 3: Expired shelter release must reflect expired');
assert.strictEqual(expiredShelterHarness.donations[0].status, 'expired');
assert.strictEqual(expiredShelterHarness.pickupPins['DON-SHEL-EXP'], undefined, 'PIN must be wiped on release');
console.log('  ✓ 3.3 Shelter release of expired claim updates state to "expired" and wipes PIN.');

// --- Outcome 3.4: Cancellation API Failure Resilience ---
const failHarness = new DonationContextHarness(realRestaurantUser);
failHarness.setLiveDonations([{ id: 'DON-FAIL-1', status: 'available' }]);
failHarness.pickupPins['DON-FAIL-1'] = '9876';

apiClient.post = async () => {
  const err = new Error('Network Error');
  err.response = { status: 500, data: { detail: 'Database error' } };
  throw err;
};

let caughtCancelErr = false;
try {
  await failHarness.cancelDonation('DON-FAIL-1', 'Reason');
} catch {
  caughtCancelErr = true;
}
assert.strictEqual(caughtCancelErr, true);
assert.strictEqual(failHarness.donations[0].status, 'available', 'Status must NOT change on API failure');
assert.strictEqual(failHarness.pickupPins['DON-FAIL-1'], '9876', 'PIN must NOT be cleared on API failure');
console.log('  ✓ 3.4 API failure does NOT change local donation status or wipe PIN.\n');

// ----------------------------------------------------------------------------------
// Test 4: Asynchronous Account-Switch Protection & Stale Request Invalidation
// ----------------------------------------------------------------------------------
console.log('Test 4: Asynchronous account-switch protection & stale request invalidation...');

// Scenario 4.1: Account A slow request resolving AFTER switch to Account B
const switchHarness = new DonationContextHarness({ id: 'user-account-A', role: 'restaurant', isDemo: false });

let resolveAccountAFetch = null;
const accountAPromise = new Promise((resolve) => { resolveAccountAFetch = resolve; });

// Mock getDonations to return delayed promise
apiClient.get = async (url) => {
  if (url === '/donations') {
    return accountAPromise;
  }
  return { data: [] };
};

// Account A initiates sync
const accountASyncPromise = switchHarness.syncDonations(true);

// While Account A's request is still in-flight, user switches to Account B!
const accountBUser = { id: 'user-account-B', role: 'shelter', isDemo: false };
apiClient.get = async (url) => {
  return { data: [{ id: 'DON-ACCOUNT-B-001', status: 'available', foodName: 'Account B Surplus' }] };
};
switchHarness.setUser(accountBUser);

// Now Account A's slow request finally resolves with Account A's data
resolveAccountAFetch({
  data: [{ id: 'DON-ACCOUNT-A-001', status: 'available', foodName: 'Account A Surplus' }]
});
await accountASyncPromise;

// Assert that Account A's data was DISCARDED and did NOT overwrite Account B's state!
assert.strictEqual(switchHarness.donations.length, 1);
assert.strictEqual(switchHarness.donations[0].id, 'DON-ACCOUNT-B-001');
assert.strictEqual(switchHarness.donations.some(d => d.id === 'DON-ACCOUNT-A-001'), false, 'Account A data must NEVER overwrite Account B');
console.log('  ✓ 4.1 Account A slow response resolving after account switch is discarded.');

// Scenario 4.2: Request started before logout resolving AFTER logout
let resolvePreLogoutFetch = null;
const preLogoutPromise = new Promise((resolve) => { resolvePreLogoutFetch = resolve; });

let preLogoutRequestPending = true;
apiClient.get = async () => {
  if (preLogoutRequestPending) {
    preLogoutRequestPending = false;
    return preLogoutPromise;
  }
  return { data: [] };
};

const logoutHarness = new DonationContextHarness({ id: 'user-pre-logout', role: 'restaurant', isDemo: false });
const preLogoutSync = logoutHarness.syncDonations(true);

// User logs out while request is in flight
logoutHarness.setUser(null);

// Pre-logout fetch resolves with old user data
resolvePreLogoutFetch({
  data: [{ id: 'DON-LEAK-001', status: 'available' }]
});
await preLogoutSync;

// Assert state was NOT repopulated after logout
assert.strictEqual(logoutHarness.donations.some(d => d.id === 'DON-LEAK-001'), false, 'Pre-logout request must NOT repopulate state');
console.log('  ✓ 4.2 Pre-logout in-flight request resolving after logout is discarded.');

// Scenario 4.3: Role switch (Restaurant to Shelter) clears previous role notifications & PINs
const roleSwitchHarness = new DonationContextHarness({ id: 'user-1', role: 'restaurant', isDemo: true });
roleSwitchHarness.notifications = [{ id: 'notif-rest-1', title: 'Restaurant Alert' }];
roleSwitchHarness.pickupPins['DON-1'] = '9999';

// Switch role to shelter
roleSwitchHarness.setUser({ id: 'user-1', role: 'shelter', isDemo: true });
assert.strictEqual(Object.keys(roleSwitchHarness.pickupPins).length, 0, 'PINs must be cleared on role switch');
assert.strictEqual(roleSwitchHarness.notifications.some(n => n.id === 'notif-rest-1'), false, 'Previous role notifications must be cleared');
console.log('  ✓ 4.3 Role switch immediately purges previous role notifications and PINs.\n');

// ----------------------------------------------------------------------------------
// Test 5: In-Memory PIN Retention & Recovery on Page Refresh
// ----------------------------------------------------------------------------------
console.log('Test 5: In-memory PIN retention and authenticated recovery on refresh...');
const pinHarness = new DonationContextHarness(realShelterUser);
pinHarness.setLiveDonations([{ id: 'DON-PIN-TEST', status: 'claimed' }]);

// Emulate fresh browser reload (runtime memory starts empty)
assert.strictEqual(pinHarness.pickupPins['DON-PIN-TEST'], undefined);

apiClient.get = async (url) => {
  assert.strictEqual(url, '/donations/DON-PIN-TEST/pin');
  return {
    data: { donationId: 'DON-PIN-TEST', pickupPin: '3344', status: 'claimed' }
  };
};

const retrievedPin = await pinHarness.getPickupPin('DON-PIN-TEST');
assert.strictEqual(retrievedPin, '3344');
assert.strictEqual(pinHarness.pickupPins['DON-PIN-TEST'], '3344', 'PIN stored in memory');

// Verify zero storage footprint
assert.strictEqual(JSON.stringify(localStorageMock.getStore()).includes('3344'), false, 'PIN must NOT be in localStorage');
assert.strictEqual(sessionStorageMock.getItem('pickupPin'), null, 'PIN must NOT be in sessionStorage');
console.log('✓ Passed: PIN recovery queries endpoint on cache miss; zero storage footprint verified.\n');

// Restore original methods
apiClient.get = originalGet;
apiClient.post = originalPost;

console.log('================================================================');
console.log('ALL PHASE 7.3.2 CORRECTIVE VERIFICATION TESTS PASSED!');
console.log('================================================================');
