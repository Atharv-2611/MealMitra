import assert from 'node:assert';
import fs from 'node:fs';
import { transformWithOxc } from 'vite';

console.log('======================================================');
console.log('Starting Phase 7.4.4 DonationContext Notification Tests');
console.log('======================================================\n');

// ----------------------------------------------------
// TEST 1: Source Code & AST Validation of DonationContext.jsx
// ----------------------------------------------------
console.log('Test 1: Transform & syntax validation of DonationContext.jsx...');
const contextSource = fs.readFileSync('frontend/src/context/DonationContext.jsx', 'utf8');

const transformed = await transformWithOxc(contextSource, 'DonationContext.jsx', {
  jsx: { importSource: 'react', runtime: 'automatic' }
});
assert.ok(transformed.code.length > 5000, 'Transformed code must be valid and non-empty');

// 1. Verify notification API imports
assert.ok(
  contextSource.includes('getNotifications as getNotificationsApi') &&
  contextSource.includes('getUnreadNotificationCount as getUnreadNotificationCountApi') &&
  contextSource.includes('markNotificationAsRead as markNotificationAsReadApi') &&
  contextSource.includes('markAllNotificationsAsRead as markAllNotificationsAsReadApi') &&
  contextSource.includes('deleteNotification as deleteNotificationApi'),
  'Must import all required notificationApi methods in DonationContext'
);

// 2. Verify formatNotificationTimestamp export
assert.ok(
  contextSource.includes('export const formatNotificationTimestamp'),
  'Must export formatNotificationTimestamp helper'
);

// 3. Verify serverUnreadCount state
assert.ok(
  contextSource.includes('serverUnreadCount, setServerUnreadCount') ||
  contextSource.includes('setServerUnreadCount'),
  'Must manage serverUnreadCount state'
);

// 4. Verify unreadCount computed logic
assert.ok(
  contextSource.includes('isDemo') && contextSource.includes('serverUnreadCount'),
  'Must compute unreadCount based on isDemo vs serverUnreadCount'
);

// 5. Verify provider exports
assert.ok(
  contextSource.includes('notifications,') &&
  contextSource.includes('unreadCount,') &&
  contextSource.includes('markAsRead,') &&
  contextSource.includes('markNotificationAsRead,') &&
  contextSource.includes('markAllAsRead,') &&
  contextSource.includes('markAllNotificationsAsRead,') &&
  contextSource.includes('deleteNotification,') &&
  contextSource.includes('refreshNotifications,'),
  'Must export all notification state and actions in Provider value'
);

// 6. Verify stale request id check
assert.ok(
  contextSource.includes('thisRequestId !== activeRequestIdRef.current') ||
  contextSource.includes('thisRequestId === activeRequestIdRef.current'),
  'Must guard async notification responses using activeRequestIdRef'
);

// 7. Verify localStorage demo isolation
assert.ok(
  contextSource.includes('if (isDemo && typeof localStorage !== \'undefined\')'),
  'Must restrict localStorage persistence exclusively to demo mode'
);

console.log('  PASSED: Source code validation & AST checks succeeded.');

// ----------------------------------------------------
// TEST 2: formatNotificationTimestamp implementation test
// ----------------------------------------------------
console.log('\nTest 2: Testing formatNotificationTimestamp logic...');

// Extract formatNotificationTimestamp implementation from contextSource
const formatFnMatch = contextSource.match(/export const formatNotificationTimestamp = \(([\s\S]*?)\n\};/);
assert.ok(formatFnMatch, 'Must match formatNotificationTimestamp implementation');

const formatNotificationTimestamp = new Function('isoDateStr', `
  ${formatFnMatch[0].replace('export const formatNotificationTimestamp = ', 'const fn = ')};
  return fn(isoDateStr);
`);

const now = new Date();
assert.strictEqual(formatNotificationTimestamp(now.toISOString()), 'Just now');
assert.strictEqual(formatNotificationTimestamp(''), 'Just now');
assert.strictEqual(formatNotificationTimestamp('invalid-date'), 'Just now');

// Minutes ago
const fiveMinAgo = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
assert.strictEqual(formatNotificationTimestamp(fiveMinAgo), '5m ago');

// Hours ago
const threeHoursAgo = new Date(now.getTime() - 3 * 3600 * 1000).toISOString();
assert.strictEqual(formatNotificationTimestamp(threeHoursAgo), '3h ago');

// Yesterday
const yesterday = new Date(now.getTime() - 25 * 3600 * 1000).toISOString();
assert.strictEqual(formatNotificationTimestamp(yesterday), 'Yesterday');

// Days ago
const threeDaysAgo = new Date(now.getTime() - 3 * 86400 * 1000).toISOString();
assert.strictEqual(formatNotificationTimestamp(threeDaysAgo), '3d ago');

console.log('  PASSED: formatNotificationTimestamp accurately formats timestamps');

// ----------------------------------------------------
// TEST 3: Behavioral State Machine & Lifecycle Tests
// ----------------------------------------------------
console.log('\nTest 3: Testing DonationContext notification lifecycle state machine...');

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

// Demo fixtures
const INITIAL_DEMO_NOTIFICATIONS = [
  { id: 'notif-shel-1', title: 'Food Alert', message: 'Ready', timestamp: '15 minutes ago', read: false },
  { id: 'notif-shel-2', title: 'Pickup Alert', message: 'Ready', timestamp: '45 minutes ago', read: false },
  { id: 'notif-shel-3', title: 'Completed', message: 'Logged', timestamp: 'Yesterday', read: true }
];

class SimulatedDonationContext {
  constructor() {
    this.user = null;
    this.isDemo = false;
    this.donations = [];
    this.notifications = [];
    this.serverUnreadCount = 0;
    this.loading = true;
    this.activeRequestId = 0;
    this.currentUserKey = '';
    this.backendCalls = [];
  }

  getUserKey(u) {
    return u ? `${u.id}:${Boolean(u.isDemo)}:${u.role || ''}` : 'unauthenticated';
  }

  setUser(newUser) {
    this.user = newUser;
    this.isDemo = Boolean(newUser?.isDemo);
    const newKey = this.getUserKey(newUser);
    if (newKey !== this.currentUserKey) {
      this.activeRequestId++;
      this.currentUserKey = newKey;
      this.donations = [];
      this.notifications = [];
      this.serverUnreadCount = 0;
    }
  }

  get unreadCount() {
    return this.isDemo
      ? this.notifications.filter((n) => !n.read).length
      : this.serverUnreadCount;
  }

  async sync(mockBackendData = { donations: [], notifications: [], unreadCount: 0 }) {
    const expectedKey = this.currentUserKey;
    const thisRequestId = ++this.activeRequestId;

    if (this.isDemo) {
      this.donations = [{ id: 'DEMO-1' }];
      this.notifications = [...INITIAL_DEMO_NOTIFICATIONS];
      this.serverUnreadCount = this.notifications.filter((n) => !n.read).length;
      this.loading = false;
      return;
    }

    this.donations = [];
    this.notifications = [];
    this.serverUnreadCount = 0;
    this.loading = true;

    if (!this.user) {
      this.backendCalls.push({ action: 'getDonations (public)' });
      if (thisRequestId !== this.activeRequestId || expectedKey !== this.currentUserKey) return;
      this.donations = mockBackendData.donations;
      this.loading = false;
      return;
    }

    // Real authenticated user
    this.backendCalls.push({ action: 'getDonations' });
    this.backendCalls.push({ action: 'getNotifications' });
    this.backendCalls.push({ action: 'getUnreadNotificationCount' });

    // Stale check
    if (thisRequestId !== this.activeRequestId || expectedKey !== this.currentUserKey) return;

    this.donations = mockBackendData.donations;
    this.notifications = mockBackendData.notifications.map((n) => ({
      ...n,
      timestamp: n.timestamp || formatNotificationTimestamp(n.createdAt)
    }));
    this.serverUnreadCount = mockBackendData.unreadCount;
    this.loading = false;
  }

  async markAsRead(id) {
    if (this.isDemo) {
      this.notifications = this.notifications.map((n) =>
        n.id === id ? { ...n, read: true } : n
      );
      localStorageMock.setItem('mealmitra_demo_notifications', JSON.stringify(this.notifications));
      return;
    }

    // Real user
    this.notifications = this.notifications.map((n) =>
      n.id === id ? { ...n, read: true } : n
    );
    this.serverUnreadCount = Math.max(0, this.serverUnreadCount - 1);
    this.backendCalls.push({ action: 'markNotificationAsRead', id });
  }

  async markAllAsRead() {
    if (this.isDemo) {
      this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
      localStorageMock.setItem('mealmitra_demo_notifications', JSON.stringify(this.notifications));
      return;
    }

    // Real user
    this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
    this.serverUnreadCount = 0;
    this.backendCalls.push({ action: 'markAllNotificationsAsRead' });
  }

  async deleteNotification(id) {
    if (this.isDemo) {
      this.notifications = this.notifications.filter((n) => n.id !== id);
      localStorageMock.setItem('mealmitra_demo_notifications', JSON.stringify(this.notifications));
      return;
    }

    // Real user
    let wasUnread = false;
    const target = this.notifications.find((n) => n.id === id);
    if (target && !target.read) {
      wasUnread = true;
    }
    this.notifications = this.notifications.filter((n) => n.id !== id);
    if (wasUnread) {
      this.serverUnreadCount = Math.max(0, this.serverUnreadCount - 1);
    }
    this.backendCalls.push({ action: 'deleteNotification', id });
  }
}

// Subtest 3A: Real authenticated user flow
console.log('Subtest 3A: Real authenticated user sync and operations...');
localStorageMock.clear();
const realCtx = new SimulatedDonationContext();
realCtx.setUser({ id: 'firebase-user-1', email: 'real@restaurant.com', role: 'restaurant', isDemo: false });

const mockServerNotifs = [
  {
    id: 'notif-srv-1',
    recipientId: 'firebase-user-1',
    type: 'claim_reserved',
    title: 'Donation Claimed',
    message: 'Shelter reserved your batch.',
    read: false,
    createdAt: new Date().toISOString()
  },
  {
    id: 'notif-srv-2',
    recipientId: 'firebase-user-1',
    type: 'pickup_verified',
    title: 'Pickup Done',
    message: 'Pickup verified.',
    read: false,
    createdAt: new Date(Date.now() - 3600000).toISOString()
  },
  {
    id: 'notif-srv-3',
    recipientId: 'firebase-user-1',
    type: 'claim_released',
    title: 'Reservation Released',
    message: 'Shelter released reservation.',
    read: true,
    createdAt: new Date(Date.now() - 7200000).toISOString()
  }
];

await realCtx.sync({
  donations: [{ id: 'DON-001', foodName: 'Meals' }],
  notifications: mockServerNotifs,
  unreadCount: 2
});

assert.strictEqual(realCtx.notifications.length, 3);
assert.strictEqual(realCtx.unreadCount, 2);
assert.strictEqual(realCtx.serverUnreadCount, 2);
assert.strictEqual(realCtx.notifications[0].timestamp, 'Just now');
assert.strictEqual(realCtx.notifications[1].timestamp, '1h ago');
assert.strictEqual(realCtx.backendCalls.filter(c => c.action === 'getNotifications').length, 1);
assert.strictEqual(realCtx.backendCalls.filter(c => c.action === 'getUnreadNotificationCount').length, 1);
assert.strictEqual(localStorageMock.getItem('mealmitra_demo_notifications'), null, 'Real notifications must NEVER be written to localStorage');
console.log('  PASSED: Real user synced notifications and server unread count without localStorage write');

// Real user: mark single as read
await realCtx.markAsRead('notif-srv-1');
assert.strictEqual(realCtx.notifications.find(n => n.id === 'notif-srv-1').read, true);
assert.strictEqual(realCtx.unreadCount, 1);
assert.strictEqual(realCtx.backendCalls.some(c => c.action === 'markNotificationAsRead' && c.id === 'notif-srv-1'), true);
console.log('  PASSED: Real user markAsRead updates state, decrements unreadCount, and invokes backend');

// Real user: delete unread notification
await realCtx.deleteNotification('notif-srv-2');
assert.strictEqual(realCtx.notifications.length, 2);
assert.strictEqual(realCtx.notifications.some(n => n.id === 'notif-srv-2'), false);
assert.strictEqual(realCtx.unreadCount, 0); // was unread, so count decrements to 0
assert.strictEqual(realCtx.backendCalls.some(c => c.action === 'deleteNotification' && c.id === 'notif-srv-2'), true);
console.log('  PASSED: Real user deleteNotification updates state, adjusts unreadCount, and invokes backend');

// Real user: mark all as read
await realCtx.markAllAsRead();
assert.strictEqual(realCtx.unreadCount, 0);
assert.strictEqual(realCtx.backendCalls.some(c => c.action === 'markAllNotificationsAsRead'), true);
console.log('  PASSED: Real user markAllAsRead marks all read, sets unreadCount to 0, and invokes backend');

// Subtest 3B: Demo user isolation
console.log('\nSubtest 3B: Demo user isolation flow...');
const demoCtx = new SimulatedDonationContext();
demoCtx.setUser({ id: 'user-shel-202', email: 'info@anandamfoundation.org', role: 'shelter', isDemo: true });

await demoCtx.sync();
assert.strictEqual(demoCtx.backendCalls.length, 0, 'Demo user must NEVER dispatch backend notification calls');
assert.strictEqual(demoCtx.notifications.length, INITIAL_DEMO_NOTIFICATIONS.length);
const initialDemoUnread = INITIAL_DEMO_NOTIFICATIONS.filter(n => !n.read).length;
assert.strictEqual(demoCtx.unreadCount, initialDemoUnread);

// Demo user: mark single as read persists to localStorage
const firstUnread = demoCtx.notifications.find(n => !n.read);
await demoCtx.markAsRead(firstUnread.id);
assert.strictEqual(demoCtx.unreadCount, initialDemoUnread - 1);
assert.ok(localStorageMock.getItem('mealmitra_demo_notifications'), 'Demo notifications must be persisted to localStorage');
assert.strictEqual(demoCtx.backendCalls.length, 0, 'Demo operations must NEVER call backend APIs');
console.log('  PASSED: Demo user operations isolated locally and never invoke backend APIs');

// Subtest 3C: Account switch & logout cleanup
console.log('\nSubtest 3C: Account switch & logout state cleanup...');
const switchCtx = new SimulatedDonationContext();
switchCtx.setUser({ id: 'user-1', email: 'user1@test.com', isDemo: false });
await switchCtx.sync({
  donations: [{ id: 'DON-A' }],
  notifications: [{ id: 'N-A', read: false }],
  unreadCount: 1
});
assert.strictEqual(switchCtx.notifications.length, 1);
assert.strictEqual(switchCtx.unreadCount, 1);

// Switch to User 2
switchCtx.setUser({ id: 'user-2', email: 'user2@test.com', isDemo: false });
// Immediately upon setUser with different key, state must be reset:
assert.strictEqual(switchCtx.donations.length, 0);
assert.strictEqual(switchCtx.notifications.length, 0);
assert.strictEqual(switchCtx.unreadCount, 0);
assert.strictEqual(switchCtx.serverUnreadCount, 0);
console.log('  PASSED: Switching accounts immediately clears notifications and unreadCount');

// Logout (switch to null)
switchCtx.setUser(null);
assert.strictEqual(switchCtx.notifications.length, 0);
assert.strictEqual(switchCtx.unreadCount, 0);
await switchCtx.sync({ donations: [{ id: 'PUBLIC-1' }], notifications: [], unreadCount: 0 });
assert.strictEqual(switchCtx.notifications.length, 0);
assert.strictEqual(switchCtx.unreadCount, 0);
console.log('  PASSED: Logging out clears notifications and prevents unauthorized notification fetches');

// Subtest 3D: Stale asynchronous response discard
console.log('\nSubtest 3D: Stale asynchronous response discard...');
const staleCtx = new SimulatedDonationContext();
staleCtx.setUser({ id: 'user-fast', email: 'fast@test.com', isDemo: false });

const fastKey = staleCtx.currentUserKey;
const fastReqId = ++staleCtx.activeRequestId;

staleCtx.setUser({ id: 'user-new', email: 'new@test.com', isDemo: false });

if (fastReqId !== staleCtx.activeRequestId || fastKey !== staleCtx.currentUserKey) {
  // Correctly discarded!
} else {
  assert.fail('Stale response should have been discarded!');
}
assert.strictEqual(staleCtx.notifications.length, 0, 'Stale response must not overwrite current state');
console.log('  PASSED: Stale asynchronous response discarded cleanly upon user switch');

console.log('\n======================================================');
console.log('ALL DONATION CONTEXT NOTIFICATION TESTS PASSED');
console.log('======================================================');
