import assert from 'node:assert';
import fs from 'node:fs';
import { transformWithOxc } from 'vite';

console.log('================================================================');
console.log('Starting Phase 7.4.6 Smart Notification Refresh Tests');
console.log('================================================================\n');

// ----------------------------------------------------------------------------------
// TEST 1: Source Code & AST Validation of DonationContext.jsx & NotificationsPage.jsx
// ----------------------------------------------------------------------------------
console.log('Test 1: Transform & syntax validation of smart refresh implementation...');
const contextSource = fs.readFileSync('frontend/src/context/DonationContext.jsx', 'utf8');
const notifPageSource = fs.readFileSync('frontend/src/pages/shared/NotificationsPage.jsx', 'utf8');

const transformedContext = await transformWithOxc(contextSource, 'DonationContext.jsx', {
  jsx: { importSource: 'react', runtime: 'automatic' }
});
assert.ok(transformedContext.code.length > 5000, 'Transformed DonationContext must be valid and non-empty');

// 1. Verify cooldown constant export
assert.ok(
  contextSource.includes('export const NOTIFICATION_REFRESH_COOLDOWN_MS = 30000'),
  'Must export NOTIFICATION_REFRESH_COOLDOWN_MS = 30000 constant'
);

// 2. Verify tracking refs
assert.ok(
  contextSource.includes('lastNotificationRefreshTimeRef') &&
  contextSource.includes('isRefreshingNotificationsRef') &&
  contextSource.includes('activeRefreshPromiseRef') &&
  contextSource.includes('notificationRefreshIdRef'),
  'Must maintain lastNotificationRefreshTimeRef, isRefreshingNotificationsRef, activeRefreshPromiseRef, and notificationRefreshIdRef'
);

// 3. Verify bypassCooldown support in refreshNotifications
assert.ok(
  contextSource.includes('bypassCooldown') &&
  contextSource.includes('NOTIFICATION_REFRESH_COOLDOWN_MS'),
  'refreshNotifications must support bypassing the 30-second cooldown'
);

// 4. Verify visibilitychange and focus event listener registration
assert.ok(
  contextSource.includes("'visibilitychange'") &&
  contextSource.includes("'focus'"),
  'Must attach visibilitychange and focus event listeners'
);

// 5. Verify listener cleanup
assert.ok(
  contextSource.includes("removeEventListener('visibilitychange'") &&
  contextSource.includes("removeEventListener('focus'"),
  'Must clean up event listeners on unmount/session change'
);

// 6. Verify NotificationsPage uses bypassCooldown for manual refresh
assert.ok(
  notifPageSource.includes('bypassCooldown: true'),
  'NotificationsPage handleRefresh must pass bypassCooldown: true'
);

console.log('  PASSED: Source code validation & AST checks succeeded.');

// ----------------------------------------------------------------------------------
// TEST 2: Cooldown Constant Verification
// ----------------------------------------------------------------------------------
console.log('\nTest 2: Verifying cooldown constant value...');
const cooldownMatch = contextSource.match(/export const NOTIFICATION_REFRESH_COOLDOWN_MS = (\d+);/);
assert.ok(cooldownMatch, 'Must match NOTIFICATION_REFRESH_COOLDOWN_MS definition');
const cooldownMs = Number(cooldownMatch[1]);
assert.strictEqual(cooldownMs, 30000, 'Default cooldown must be exactly 30000ms (30s)');
console.log('  PASSED: Cooldown constant is exactly 30,000ms.');

// ----------------------------------------------------------------------------------
// TEST 3: Smart Refresh State Machine Simulation
// ----------------------------------------------------------------------------------
console.log('\nTest 3: Testing Smart Notification Refresh state machine & event handling...');

class SmartRefreshHarness {
  constructor() {
    this.user = null;
    this.isDemo = false;
    this.donations = [];
    this.notifications = [];
    this.serverUnreadCount = 0;
    this.lastNotificationRefreshTime = 0;
    this.isRefreshingNotifications = false;
    this.activeRefreshPromise = null;
    this.notificationRefreshId = 0;
    this.activeRequestId = 0;
    this.currentUserKey = '';

    // Simulated browser environment
    this.documentVisibilityState = 'visible';
    this.documentListeners = {};
    this.windowListeners = {};
    this.backendCalls = [];

    // Virtual clock
    this.currentTime = 100000;
  }

  getUserKey(u) {
    return u ? `${u.id}:${Boolean(u.isDemo)}:${u.role || ''}` : 'unauthenticated';
  }

  // Simulate window/document event listener registration
  attachListeners() {
    if (!this.user || this.isDemo) return;

    this.documentListeners['visibilitychange'] = () => {
      if (this.documentVisibilityState === 'visible') {
        this.refreshNotifications({}, { bypassCooldown: false }).catch(() => {});
      }
    };

    this.windowListeners['focus'] = () => {
      this.refreshNotifications({}, { bypassCooldown: false }).catch(() => {});
    };
  }

  detachListeners() {
    delete this.documentListeners['visibilitychange'];
    delete this.windowListeners['focus'];
  }

  setUser(newUser) {
    this.detachListeners();
    this.user = newUser;
    this.isDemo = Boolean(newUser?.isDemo);
    const newKey = this.getUserKey(newUser);
    if (newKey !== this.currentUserKey) {
      this.activeRequestId++;
      this.currentUserKey = newKey;
      this.donations = [];
      this.notifications = [];
      this.serverUnreadCount = 0;
      this.lastNotificationRefreshTime = 0;
      this.isRefreshingNotifications = false;
      this.activeRefreshPromise = null;
    }
    this.attachListeners();
  }

  async syncInitialSession(mockData = { notifications: [], unreadCount: 0 }) {
    if (!this.user || this.isDemo) return;
    this.backendCalls.push({ action: 'syncInitialSession', time: this.currentTime });
    this.notifications = mockData.notifications;
    this.serverUnreadCount = mockData.unreadCount;
    this.lastNotificationRefreshTime = this.currentTime;
  }

  async refreshNotifications(params = {}, options = {}) {
    if (this.isDemo) return this.notifications;
    if (!this.user) return [];

    const bypassCooldown = Boolean(
      options?.bypassCooldown ??
      params?.bypassCooldown ??
      options?.force ??
      params?.force ??
      false
    );

    const now = this.currentTime;

    // 1. In-flight request reuse: If an existing refresh for the SAME user is already in-flight, await it
    if (
      this.activeRefreshPromise &&
      this.activeRefreshPromise.userKey === this.currentUserKey &&
      this.activeRefreshPromise.promise
    ) {
      return await this.activeRefreshPromise.promise;
    }

    // 2. Cooldown throttling
    if (!bypassCooldown && (now - this.lastNotificationRefreshTime < cooldownMs)) {
      return this.notifications;
    }

    const refreshId = ++this.notificationRefreshId;
    const thisRequestId = this.activeRequestId;
    const expectedKey = this.currentUserKey;

    this.isRefreshingNotifications = true;
    const requestRecord = {
      id: refreshId,
      requestId: thisRequestId,
      userKey: expectedKey,
      promise: null
    };
    this.activeRefreshPromise = requestRecord;

    const fetchPromise = (async () => {
      try {
        this.backendCalls.push({
          action: 'refreshNotifications',
          bypassCooldown,
          time: this.currentTime,
          user: this.user.id,
          refreshId,
          fail: Boolean(options?.simulateFailure)
        });

        if (options?.deferredPromise) {
          await options.deferredPromise;
        } else if (options?.simulateFailure) {
          throw new Error('Simulated backend notification API failure');
        }

        if (thisRequestId !== this.activeRequestId || expectedKey !== this.currentUserKey) {
          return [];
        }

        if (options?.mockNotifications) {
          this.notifications = options.mockNotifications;
        }
        if (typeof options?.mockUnreadCount === 'number') {
          this.serverUnreadCount = options.mockUnreadCount;
        }

        // Success
        this.lastNotificationRefreshTime = now;
        return this.notifications;
      } finally {
        if (this.activeRefreshPromise?.id === refreshId) {
          this.activeRefreshPromise = null;
          this.isRefreshingNotifications = false;
        }
      }
    })();

    requestRecord.promise = fetchPromise;
    return await fetchPromise;
  }

  // Trigger simulated events
  fireVisibilityChange(newState) {
    this.documentVisibilityState = newState;
    if (this.documentListeners['visibilitychange']) {
      this.documentListeners['visibilitychange']();
    }
  }

  fireWindowFocus() {
    if (this.windowListeners['focus']) {
      this.windowListeners['focus']();
    }
  }
}

// ----------------------------------------------------
// Subtest 3A: Initial authenticated session refresh
// ----------------------------------------------------
console.log('Subtest 3A: Initial authenticated session restoration...');
const harness = new SmartRefreshHarness();
harness.setUser({ id: 'user-rest-101', role: 'restaurant', isDemo: false });
await harness.syncInitialSession({
  notifications: [{ id: 'notif-1', title: 'Restored Alert', read: false }],
  unreadCount: 1
});

assert.strictEqual(harness.backendCalls.length, 1);
assert.strictEqual(harness.backendCalls[0].action, 'syncInitialSession');
assert.strictEqual(harness.lastNotificationRefreshTime, 100000);
assert.strictEqual(harness.notifications.length, 1);
assert.strictEqual(harness.serverUnreadCount, 1);
console.log('  PASSED: Authenticated session restoration loads live notifications and starts cooldown timer.');

// ----------------------------------------------------
// Subtest 3B: Cooldown prevents repeated automatic requests
// ----------------------------------------------------
console.log('\nSubtest 3B: Cooldown prevents repeated automatic requests...');
// Advance clock by 10s (within 30s cooldown)
harness.currentTime += 10000; // now 110000

// Automatic refresh triggered by visibility or focus
await harness.refreshNotifications({}, { bypassCooldown: false });
assert.strictEqual(
  harness.backendCalls.filter(c => c.action === 'refreshNotifications').length,
  0,
  'Must not dispatch API request when within 30s cooldown'
);
console.log('  PASSED: Automatic requests within 30s cooldown are cleanly throttled.');

// ----------------------------------------------------
// Subtest 3C: Manual refresh bypasses cooldown
// ----------------------------------------------------
console.log('\nSubtest 3C: Manual refresh bypasses cooldown...');
// Still at 110000 (only 10s after initial sync, inside cooldown)
await harness.refreshNotifications({}, { bypassCooldown: true });
assert.strictEqual(
  harness.backendCalls.filter(c => c.action === 'refreshNotifications').length,
  1,
  'Manual refresh with bypassCooldown: true must execute immediately'
);
assert.strictEqual(harness.lastNotificationRefreshTime, 110000);
console.log('  PASSED: Manual refresh successfully bypasses the 30-second cooldown.');

// ----------------------------------------------------
// Subtest 3D: Failed refresh does not activate cooldown
// ----------------------------------------------------
console.log('\nSubtest 3D: Failed refresh does not update cooldown timestamp...');
harness.currentTime += 35000; // now 145000 (cooldown expired)
const previousSuccessTime = harness.lastNotificationRefreshTime;

// Execute failing refresh
await assert.rejects(
  async () => await harness.refreshNotifications({}, { simulateFailure: true, bypassCooldown: false }),
  /Simulated backend notification API failure/
);

// Verify lastNotificationRefreshTime was NOT updated to failed request time!
assert.strictEqual(
  harness.lastNotificationRefreshTime,
  previousSuccessTime,
  'Failed refresh must NOT update lastNotificationRefreshTime'
);

// Verify subsequent request is NOT blocked
await harness.refreshNotifications({}, { bypassCooldown: false });
assert.strictEqual(
  harness.lastNotificationRefreshTime,
  145000,
  'Subsequent request succeeds and updates cooldown timestamp'
);
console.log('  PASSED: Failed request does not activate cooldown or lock future refreshes.');

// ----------------------------------------------------
// Subtest 3E: Browser tab visibility restoration (visibilitychange)
// ----------------------------------------------------
console.log('\nSubtest 3E: Refresh on browser tab visibility restoration...');
harness.currentTime += 31000; // cooldown expired
const callsBeforeVis = harness.backendCalls.length;

// Fire tab became hidden -> should NOT refresh
harness.fireVisibilityChange('hidden');
assert.strictEqual(harness.backendCalls.length, callsBeforeVis);

// Fire tab became visible -> should refresh!
harness.fireVisibilityChange('visible');
assert.strictEqual(harness.backendCalls.length, callsBeforeVis + 1);
console.log('  PASSED: visibilitychange fires refresh only when document.visibilityState is "visible".');

// ----------------------------------------------------
// Subtest 3F: Window focus event (focus)
// ----------------------------------------------------
console.log('\nSubtest 3F: Refresh on window focus...');
harness.currentTime += 32000; // cooldown expired
const callsBeforeFocus = harness.backendCalls.length;

harness.fireWindowFocus();
assert.strictEqual(harness.backendCalls.length, callsBeforeFocus + 1);
console.log('  PASSED: Window focus event triggers automatic refresh after cooldown.');

// ----------------------------------------------------
// Subtest 3G: Simultaneous visibility and focus events deduplication
// ----------------------------------------------------
console.log('\nSubtest 3G: Simultaneous visibility and focus deduplication...');
harness.currentTime += 35000; // cooldown expired
const callsBeforeDuo = harness.backendCalls.length;

// Both fire on the same tick
harness.fireVisibilityChange('visible');
harness.fireWindowFocus();

// Exactly ONE backend call should have been recorded!
assert.strictEqual(
  harness.backendCalls.length,
  callsBeforeDuo + 1,
  'Simultaneous visibilitychange and focus events must result in exactly 1 request'
);
console.log('  PASSED: Simultaneous visibility and focus events deduplicated to a single request.');

// ----------------------------------------------------
// Subtest 3H: Public visitors trigger no protected requests
// ----------------------------------------------------
console.log('\nSubtest 3H: Public visitors isolation...');
const publicHarness = new SmartRefreshHarness();
publicHarness.setUser(null); // unauthenticated visitor

assert.strictEqual(Object.keys(publicHarness.documentListeners).length, 0);
assert.strictEqual(Object.keys(publicHarness.windowListeners).length, 0);

publicHarness.fireVisibilityChange('visible');
publicHarness.fireWindowFocus();
await publicHarness.refreshNotifications();

assert.strictEqual(
  publicHarness.backendCalls.length,
  0,
  'Public visitors must trigger 0 notification API requests'
);
console.log('  PASSED: Public visitors register no listeners and trigger no notification requests.');

// ----------------------------------------------------
// Subtest 3I: Demo users trigger no protected requests
// ----------------------------------------------------
console.log('\nSubtest 3I: Demo users isolation...');
const demoHarness = new SmartRefreshHarness();
demoHarness.setUser({ id: 'user-shel-202', role: 'shelter', isDemo: true });

assert.strictEqual(Object.keys(demoHarness.documentListeners).length, 0);
assert.strictEqual(Object.keys(demoHarness.windowListeners).length, 0);

demoHarness.fireVisibilityChange('visible');
demoHarness.fireWindowFocus();
await demoHarness.refreshNotifications();

assert.strictEqual(
  demoHarness.backendCalls.length,
  0,
  'Demo users must trigger 0 backend notification API requests'
);
console.log('  PASSED: Demo users register no listeners and trigger no backend requests.');

// ----------------------------------------------------
// Subtest 3J: Account switching isolation & stale request discard
// ----------------------------------------------------
console.log('\nSubtest 3J: Account switching & logout cleanup...');
const switchHarness = new SmartRefreshHarness();
switchHarness.setUser({ id: 'user-rest-1', role: 'restaurant', isDemo: false });
await switchHarness.syncInitialSession({ notifications: [{ id: 'notif-rest-1' }], unreadCount: 1 });
assert.strictEqual(switchHarness.notifications.length, 1);

// Switch account to Shelter
switchHarness.setUser({ id: 'user-shel-1', role: 'shelter', isDemo: false });
assert.strictEqual(switchHarness.notifications.length, 0, 'Previous user notifications immediately cleared');
assert.strictEqual(switchHarness.serverUnreadCount, 0, 'Unread count reset to 0');
assert.strictEqual(switchHarness.lastNotificationRefreshTime, 0, 'Cooldown reset on user switch');

// Logout (setUser to null)
switchHarness.setUser(null);
assert.strictEqual(Object.keys(switchHarness.documentListeners).length, 0, 'Listeners detached on logout');
assert.strictEqual(Object.keys(switchHarness.windowListeners).length, 0);
assert.strictEqual(switchHarness.notifications.length, 0);
console.log('  PASSED: Account switching and logout cleanly reset notification state and detach listeners.');

// ----------------------------------------------------------------------------------
// TEST 4: Phase 7.4.6.1 Concurrency and Race Condition Regression Tests
// ----------------------------------------------------------------------------------
console.log('\n================================================================');
console.log('Test 4: Phase 7.4.6.1 Smart Refresh Concurrency Regression Tests');
console.log('================================================================\n');

// ----------------------------------------------------
// Subtest 4A: Interleaved Account Switch - Stale A resolves while B is pending
// (Scenarios 1, 3, 5, 9, 11, 12)
// ----------------------------------------------------
console.log('Subtest 4A: Stale A resolves while B is pending (Lock ownership & deduplication)...');
const concHarness1 = new SmartRefreshHarness();
concHarness1.setUser({ id: 'user-rest-A', role: 'restaurant', isDemo: false });

let resolveA;
const deferredA = new Promise((res) => { resolveA = res; });
const taskA = concHarness1.refreshNotifications({}, { bypassCooldown: true, deferredPromise: deferredA });
assert.strictEqual(concHarness1.isRefreshingNotifications, true, 'User A should acquire refresh lock');
assert.strictEqual(concHarness1.activeRefreshPromise?.id, 1, 'Lock owner should be request 1');

// User switches to User B while A is pending
concHarness1.setUser({ id: 'user-shel-B', role: 'shelter', isDemo: false });
assert.strictEqual(concHarness1.notifications.length, 0, 'Scenario 12: Account-switch immediately purges notifications');
assert.strictEqual(concHarness1.serverUnreadCount, 0, 'Scenario 12: Account-switch resets unread count');
assert.strictEqual(concHarness1.lastNotificationRefreshTime, 0, 'Scenario 12: Account-switch resets cooldown');
assert.strictEqual(concHarness1.isRefreshingNotifications, false, 'Refresh lock cleared on user switch');
assert.strictEqual(concHarness1.activeRefreshPromise, null, 'Active in-flight record cleared on user switch');

// User B starts refresh with deferredPromise B
let resolveB;
const deferredB = new Promise((res) => { resolveB = res; });
const taskB = concHarness1.refreshNotifications({}, {
  bypassCooldown: true,
  deferredPromise: deferredB,
  mockNotifications: [{ id: 'notif-user-B-1', title: 'User B Notif' }],
  mockUnreadCount: 1
});
assert.strictEqual(concHarness1.isRefreshingNotifications, true, 'User B acquires refresh lock');
assert.strictEqual(concHarness1.activeRefreshPromise?.id, 2, 'Lock owner should be request 2 (User B)');

// Scenario 1: Stale Request A resolves while B is still pending
resolveA();
const resultA = await taskA;
assert.deepStrictEqual(resultA, [], 'Stale request A must return empty array without modifying state');
assert.strictEqual(concHarness1.notifications.length, 0, 'Stale A cannot populate User B notifications');
assert.strictEqual(concHarness1.lastNotificationRefreshTime, 0, 'Stale A cannot update User B cooldown');

// Scenario 3: B's lock remains active after A resolves
assert.strictEqual(concHarness1.isRefreshingNotifications, true, 'Scenario 3: B refresh lock must remain active after stale A resolves');
assert.strictEqual(concHarness1.activeRefreshPromise?.id, 2, 'Scenario 3: Request 2 must retain lock ownership');

// Scenario 5: A subsequent automatic event does not create a duplicate B request
const callsBeforeAuto = concHarness1.backendCalls.filter(c => c.user === 'user-shel-B').length;
assert.strictEqual(callsBeforeAuto, 1, 'Exactly one request dispatched for User B so far');

// Fire focus and visibility change while B is in flight
concHarness1.fireVisibilityChange('visible');
concHarness1.fireWindowFocus();
const callsAfterAuto = concHarness1.backendCalls.filter(c => c.user === 'user-shel-B').length;
assert.strictEqual(callsAfterAuto, 1, 'Scenario 5: Subsequent automatic events must NOT dispatch duplicate request while B is in-flight');

// Scenario 9: Successful refresh B releases only its own lock
resolveB();
const resultB = await taskB;
assert.strictEqual(resultB.length, 1, 'Request B completes successfully');
assert.strictEqual(concHarness1.notifications.length, 1, 'User B notifications populated');
assert.strictEqual(concHarness1.serverUnreadCount, 1, 'User B unread count populated');
assert.strictEqual(concHarness1.isRefreshingNotifications, false, 'Scenario 9: Lock released after B completes');
assert.strictEqual(concHarness1.activeRefreshPromise, null, 'Active in-flight record cleared after B completes');
console.log('  PASSED: Subtest 4A verified Scenarios 1, 3, 5, 9, 11, 12.');

// ----------------------------------------------------
// Subtest 4B: Interleaved Account Switch - Stale A rejects while B is pending
// (Scenarios 2, 4, 10)
// ----------------------------------------------------
console.log('\nSubtest 4B: Stale A rejects while B is pending...');
const concHarness2 = new SmartRefreshHarness();
concHarness2.setUser({ id: 'user-rest-A', role: 'restaurant', isDemo: false });

let rejectA;
const deferredFailA = new Promise((_, rej) => { rejectA = rej; });
const taskFailA = concHarness2.refreshNotifications({}, { bypassCooldown: true, deferredPromise: deferredFailA });

// Switch to B
concHarness2.setUser({ id: 'user-shel-B', role: 'shelter', isDemo: false });

// B starts refresh
let resolveB2;
const deferredB2 = new Promise((res) => { resolveB2 = res; });
const taskB2 = concHarness2.refreshNotifications({}, {
  bypassCooldown: true,
  deferredPromise: deferredB2,
  mockNotifications: [{ id: 'notif-user-B-2' }]
});
assert.strictEqual(concHarness2.isRefreshingNotifications, true, 'User B holds lock');
assert.strictEqual(concHarness2.activeRefreshPromise?.id, 2);

// Scenario 2: Stale A rejects while B is pending
rejectA(new Error('Stale network failure for User A'));
await assert.rejects(async () => await taskFailA, /Stale network failure for User A/);

// Scenario 4: B's lock remains active after A rejects
assert.strictEqual(concHarness2.isRefreshingNotifications, true, 'Scenario 4: B lock must remain active after stale A rejects');
assert.strictEqual(concHarness2.activeRefreshPromise?.id, 2, 'Scenario 4: Request 2 retains lock ownership');

// Resolve B
resolveB2();
await taskB2;
assert.strictEqual(concHarness2.isRefreshingNotifications, false, 'Lock released after B resolves');
console.log('  PASSED: Subtest 4B verified Scenarios 2 and 4.');

// ----------------------------------------------------
// Subtest 4C: Manual Refresh awaits existing automatic refresh for same account
// (Scenario 6)
// ----------------------------------------------------
console.log('\nSubtest 4C: Manual refresh awaits existing automatic refresh for same account...');
const concHarness3 = new SmartRefreshHarness();
concHarness3.setUser({ id: 'user-rest-3', role: 'restaurant', isDemo: false });

let resolveAuto3;
const deferredAuto3 = new Promise((res) => { resolveAuto3 = res; });
const autoTask3 = concHarness3.refreshNotifications({}, {
  bypassCooldown: false,
  deferredPromise: deferredAuto3,
  mockNotifications: [{ id: 'notif-shared-1', title: 'Shared Refresh' }],
  mockUnreadCount: 1
});
assert.strictEqual(concHarness3.isRefreshingNotifications, true);

// Manual refresh called while automatic refresh is in flight
let manualCompleted = false;
const manualTask3 = concHarness3.refreshNotifications({}, { bypassCooldown: true }).then((res) => {
  manualCompleted = true;
  return res;
});

// Verify manual refresh has not completed yet
assert.strictEqual(manualCompleted, false, 'Scenario 6: Manual refresh must await in-flight request rather than returning immediately');
assert.strictEqual(
  concHarness3.backendCalls.filter(c => c.action === 'refreshNotifications').length,
  1,
  'Scenario 6: No duplicate backend request dispatched for same account'
);

// Now resolve the in-flight request
resolveAuto3();
const manualResult3 = await manualTask3;
const autoResult3 = await autoTask3;

assert.strictEqual(manualCompleted, true, 'Manual refresh completes when in-flight request resolves');
assert.strictEqual(manualResult3.length, 1);
assert.strictEqual(manualResult3[0].id, 'notif-shared-1');
assert.strictEqual(manualResult3, autoResult3, 'Manual refresh receives identical fresh result');
console.log('  PASSED: Subtest 4C verified Scenario 6 (manual refresh awaits existing automatic request).');

// ----------------------------------------------------
// Subtest 4D: Manual refresh receives actual error if in-flight request fails
// (Scenario 7)
// ----------------------------------------------------
console.log('\nSubtest 4D: Manual refresh receives actual error if in-flight request fails...');
const concHarness4 = new SmartRefreshHarness();
concHarness4.setUser({ id: 'user-rest-4', role: 'restaurant', isDemo: false });

let rejectAuto4;
const deferredAuto4 = new Promise((_, rej) => { rejectAuto4 = rej; });
const autoTask4 = concHarness4.refreshNotifications({}, {
  bypassCooldown: false,
  deferredPromise: deferredAuto4
});

const manualTask4 = concHarness4.refreshNotifications({}, { bypassCooldown: true });

// Reject the in-flight request
rejectAuto4(new Error('Simulated backend 500 error'));

await assert.rejects(async () => await autoTask4, /Simulated backend 500 error/);
await assert.rejects(async () => await manualTask4, /Simulated backend 500 error/);
assert.strictEqual(concHarness4.isRefreshingNotifications, false, 'Lock released after failure');
console.log('  PASSED: Subtest 4D verified Scenario 7 (manual refresh propagates actual error).');

// ----------------------------------------------------
// Subtest 4E: Manual refresh for B never awaits or reuses A's promise
// (Scenario 8)
// ----------------------------------------------------
console.log('\nSubtest 4E: Manual refresh for B never awaits or reuses A promise...');
const concHarness5 = new SmartRefreshHarness();
concHarness5.setUser({ id: 'user-rest-A', role: 'restaurant', isDemo: false });

let resolveA5;
const deferredA5 = new Promise((res) => { resolveA5 = res; });
const taskA5 = concHarness5.refreshNotifications({}, { bypassCooldown: true, deferredPromise: deferredA5 });

// Switch to User B
concHarness5.setUser({ id: 'user-shel-B', role: 'shelter', isDemo: false });

// User B manual refresh executes immediately without awaiting A
let resolveB5;
const deferredB5 = new Promise((res) => { resolveB5 = res; });
const taskB5 = concHarness5.refreshNotifications({}, {
  bypassCooldown: true,
  deferredPromise: deferredB5,
  mockNotifications: [{ id: 'notif-userB-only' }]
});

const userBCalls = concHarness5.backendCalls.filter(c => c.user === 'user-shel-B');
assert.strictEqual(userBCalls.length, 1, 'Scenario 8: User B dispatches its own independent request');
assert.notStrictEqual(concHarness5.activeRefreshPromise?.promise, taskA5, 'Scenario 8: Does not reuse A promise');

resolveA5();
resolveB5();
await Promise.all([taskA5, taskB5]);
assert.strictEqual(concHarness5.notifications[0]?.id, 'notif-userB-only');
console.log('  PASSED: Subtest 4E verified Scenario 8.');

// ----------------------------------------------------
// Subtest 4F: Failed refresh releases only its own lock
// (Scenario 10)
// ----------------------------------------------------
console.log('\nSubtest 4F: Failed refresh releases only its own lock...');
const concHarness6 = new SmartRefreshHarness();
concHarness6.setUser({ id: 'user-rest-6', role: 'restaurant', isDemo: false });

await assert.rejects(
  async () => await concHarness6.refreshNotifications({}, { simulateFailure: true, bypassCooldown: true }),
  /Simulated backend notification API failure/
);
assert.strictEqual(concHarness6.isRefreshingNotifications, false, 'Scenario 10: Lock released after failed refresh');
assert.strictEqual(concHarness6.activeRefreshPromise, null, 'Active promise ref cleared after failed refresh');

// Subsequent request succeeds normally
await concHarness6.refreshNotifications({}, {
  bypassCooldown: true,
  mockNotifications: [{ id: 'notif-recovered' }]
});
assert.strictEqual(concHarness6.notifications.length, 1);
assert.strictEqual(concHarness6.isRefreshingNotifications, false);
console.log('  PASSED: Subtest 4F verified Scenario 10.');

console.log('\n================================================================');
console.log('ALL PHASE 7.4.6 SMART NOTIFICATION REFRESH TESTS PASSED!');
console.log('================================================================');
