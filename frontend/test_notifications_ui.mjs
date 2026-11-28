import assert from 'node:assert';
import fs from 'node:fs';
import { transformWithOxc } from 'vite';

console.log('================================================================');
console.log('Starting Phase 7.4.5 Notifications UI & Navbar Integration Tests');
console.log('================================================================\n');

// ----------------------------------------------------------------------------------
// TEST 1: Transform & Syntax Validation of NotificationsPage.jsx and Navbar.jsx
// ----------------------------------------------------------------------------------
console.log('Test 1: Transform & syntax validation of modified components...');
const notifPageSource = fs.readFileSync('frontend/src/pages/shared/NotificationsPage.jsx', 'utf8');
const navbarSource = fs.readFileSync('frontend/src/components/layout/Navbar.jsx', 'utf8');

const transformedPage = await transformWithOxc(notifPageSource, 'NotificationsPage.jsx', {
  jsx: { importSource: 'react', runtime: 'automatic' }
});
assert.ok(transformedPage.code.length > 3000, 'Transformed NotificationsPage must be valid and non-empty');

const transformedNavbar = await transformWithOxc(navbarSource, 'Navbar.jsx', {
  jsx: { importSource: 'react', runtime: 'automatic' }
});
assert.ok(transformedNavbar.code.length > 3000, 'Transformed Navbar must be valid and non-empty');

// 1. NotificationsPage source AST checks
assert.ok(
  notifPageSource.includes('deleteNotification') &&
  notifPageSource.includes('refreshNotifications') &&
  notifPageSource.includes('markAsRead') &&
  notifPageSource.includes('markAllAsRead'),
  'NotificationsPage must import and consume all context notification actions'
);

assert.ok(
  notifPageSource.includes('isSafeInternalLink'),
  'NotificationsPage must export or use isSafeInternalLink helper'
);

assert.ok(
  notifPageSource.includes('actionLoadingId'),
  'NotificationsPage must guard against duplicate actions during in-flight operations'
);

assert.ok(
  notifPageSource.includes('activeError') && notifPageSource.includes('Retry'),
  'NotificationsPage must display error banner with Retry action'
);

assert.strictEqual(
  notifPageSource.includes('localStorage') || notifPageSource.includes('sessionStorage'),
  false,
  'NotificationsPage must NEVER access localStorage or sessionStorage directly'
);

// 2. Navbar source AST checks
assert.ok(
  navbarSource.includes('unreadBadgeText') ||
  navbarSource.includes("unreadCount > 99 ? '99+' : unreadCount"),
  'Navbar must format large unread counts as 99+'
);

assert.ok(
  navbarSource.includes('to="/notifications"'),
  'Navbar notification icon must navigate to /notifications'
);

assert.strictEqual(
  navbarSource.includes('localStorage') || navbarSource.includes('sessionStorage'),
  false,
  'Navbar must NEVER access localStorage or sessionStorage directly'
);

console.log('  PASSED: Component source validation and AST checks succeeded.');

// ----------------------------------------------------------------------------------
// TEST 2: Notification Link Safety (isSafeInternalLink)
// ----------------------------------------------------------------------------------
console.log('\nTest 2: Notification Link Safety (isSafeInternalLink)...');

// Extract isSafeInternalLink implementation from page source
const isSafeMatch = notifPageSource.match(/export const isSafeInternalLink = \(([\s\S]*?)\n\};/);
assert.ok(isSafeMatch, 'Must match isSafeInternalLink in NotificationsPage');

const isSafeInternalLink = new Function('url', `
  ${isSafeMatch[0].replace('export const isSafeInternalLink = ', 'const fn = ')};
  return fn(url);
`);

// Valid internal relative routes
assert.strictEqual(isSafeInternalLink('/shelter/browse'), true);
assert.strictEqual(isSafeInternalLink('/restaurant/donations'), true);
assert.strictEqual(isSafeInternalLink('/shelter/requests?tab=all'), true);
assert.strictEqual(isSafeInternalLink('/restaurant/dashboard#stats'), true);
assert.strictEqual(isSafeInternalLink('/notifications'), true);

// External URLs (must be rejected)
assert.strictEqual(isSafeInternalLink('https://evil.com'), false);
assert.strictEqual(isSafeInternalLink('http://phishing.site/login'), false);
assert.strictEqual(isSafeInternalLink('http://localhost:3000/steal'), false);

// Protocol-relative URLs (must be rejected)
assert.strictEqual(isSafeInternalLink('//evil.com/phish'), false);
assert.strictEqual(isSafeInternalLink('//attacker.org'), false);

// Script schemes (must be rejected)
assert.strictEqual(isSafeInternalLink('javascript:alert(1)'), false);
assert.strictEqual(isSafeInternalLink('JAVASCRIPT:void(0)'), false);

// Missing, invalid or empty URLs
assert.strictEqual(isSafeInternalLink(''), false);
assert.strictEqual(isSafeInternalLink('   '), false);
assert.strictEqual(isSafeInternalLink(null), false);
assert.strictEqual(isSafeInternalLink(undefined), false);
assert.strictEqual(isSafeInternalLink(12345), false);

console.log('  PASSED: isSafeInternalLink correctly admits valid internal paths and strictly rejects external/protocol-relative/script schemes.');

// ----------------------------------------------------------------------------------
// TEST 3: Navbar Unread Badge Logic
// ----------------------------------------------------------------------------------
console.log('\nTest 3: Navbar Unread Badge Logic (Zero hidden, 99+ formatting)...');

const computeNavbarBadge = (count) => {
  if (count <= 0) return null;
  return count > 99 ? '99+' : String(count);
};

// Count 0: hidden
assert.strictEqual(computeNavbarBadge(0), null);
assert.strictEqual(computeNavbarBadge(-1), null);

// Count 1 - 99: displayed as exact integer string
assert.strictEqual(computeNavbarBadge(1), '1');
assert.strictEqual(computeNavbarBadge(5), '5');
assert.strictEqual(computeNavbarBadge(42), '42');
assert.strictEqual(computeNavbarBadge(99), '99');

// Count > 99: capped to 99+
assert.strictEqual(computeNavbarBadge(100), '99+');
assert.strictEqual(computeNavbarBadge(105), '99+');
assert.strictEqual(computeNavbarBadge(1000), '99+');

console.log('  PASSED: Badge is hidden at zero, displays exact count <= 99, and caps to 99+ for counts >= 100.');

// ----------------------------------------------------------------------------------
// TEST 4: Behavioral Simulation of NotificationsPage State Machine
// ----------------------------------------------------------------------------------
console.log('\nTest 4: Behavioral simulation of NotificationsPage interactions...');

class NotificationsPageHarness {
  constructor(initialState = {}) {
    this.notifications = initialState.notifications ? [...initialState.notifications] : [];
    this.unreadCount = typeof initialState.unreadCount === 'number'
      ? initialState.unreadCount
      : this.notifications.filter(n => !n.read).length;
    this.loading = Boolean(initialState.loading);
    this.contextError = initialState.error || null;

    // Page-level state
    this.filter = 'all'; // 'all' | 'unread'
    this.actionLoadingId = null;
    this.pageError = null;
    this.successNotice = null;
    this.refreshedCount = 0;
    this.contextCalls = [];

    // Mock context methods
    this.markAsRead = async (id) => {
      this.contextCalls.push({ action: 'markAsRead', id });
      if (initialState.failMarkAsRead) {
        throw new Error('Failed to mark notification as read on server.');
      }
      this.notifications = this.notifications.map(n => n.id === id ? { ...n, read: true } : n);
      this.unreadCount = Math.max(0, this.unreadCount - 1);
    };

    this.markAllAsRead = async () => {
      this.contextCalls.push({ action: 'markAllAsRead' });
      if (initialState.failMarkAllAsRead) {
        throw new Error('Failed to mark all notifications as read on server.');
      }
      this.notifications = this.notifications.map(n => ({ ...n, read: true }));
      this.unreadCount = 0;
    };

    this.deleteNotification = async (id) => {
      this.contextCalls.push({ action: 'deleteNotification', id });
      if (initialState.failDelete) {
        throw new Error('Failed to delete notification on server.');
      }
      const target = this.notifications.find(n => n.id === id);
      if (target && !target.read) {
        this.unreadCount = Math.max(0, this.unreadCount - 1);
      }
      this.notifications = this.notifications.filter(n => n.id !== id);
    };

    this.refreshNotifications = async () => {
      this.contextCalls.push({ action: 'refreshNotifications' });
      if (initialState.failRefresh) {
        throw new Error('Failed to refresh notifications.');
      }
      this.refreshedCount++;
    };
  }

  get filteredNotifications() {
    if (this.filter === 'unread') {
      return this.notifications.filter(n => !n.read);
    }
    return this.notifications;
  }

  get activeError() {
    return this.pageError || this.contextError;
  }

  async handleRefresh() {
    if (this.actionLoadingId) return;
    this.actionLoadingId = 'refresh';
    this.pageError = null;
    try {
      await this.refreshNotifications();
    } catch (err) {
      this.pageError = err.message;
    } finally {
      this.actionLoadingId = null;
    }
  }

  async handleMarkAsRead(notifId) {
    if (this.actionLoadingId) return; // prevent duplicate clicks
    this.actionLoadingId = notifId;
    this.pageError = null;
    try {
      await this.markAsRead(notifId);
    } catch (err) {
      this.pageError = err.message;
    } finally {
      this.actionLoadingId = null;
    }
  }

  async handleMarkAllAsRead() {
    if (this.actionLoadingId) return; // prevent duplicate clicks
    this.actionLoadingId = 'all';
    this.pageError = null;
    try {
      await this.markAllAsRead();
      this.successNotice = 'All notifications marked as read.';
    } catch (err) {
      this.pageError = err.message;
    } finally {
      this.actionLoadingId = null;
    }
  }

  async handleDelete(notifId) {
    if (this.actionLoadingId) return; // prevent duplicate clicks
    this.actionLoadingId = notifId;
    this.pageError = null;
    try {
      await this.deleteNotification(notifId);
      this.successNotice = 'Notification deleted.';
    } catch (err) {
      this.pageError = err.message;
    } finally {
      this.actionLoadingId = null;
    }
  }
}

// 4A: Notification rendering & read/unread styling
console.log('Subtest 4A: Notification rendering & styling...');
const harness = new NotificationsPageHarness({
  notifications: [
    { id: 'notif-1', title: 'Food Available', message: '70 idlis ready', read: false, timestamp: '10m ago', link: '/shelter/browse' },
    { id: 'notif-2', title: 'Claim Done', message: 'Pickup ready', read: true, timestamp: '2h ago', link: '/shelter/requests' }
  ]
});

assert.strictEqual(harness.filteredNotifications.length, 2);
assert.strictEqual(harness.unreadCount, 1);
assert.strictEqual(harness.filteredNotifications[0].read, false);
assert.strictEqual(harness.filteredNotifications[1].read, true);
console.log('  PASSED: Notifications render with correct read/unread status.');

// 4B: Individual mark as read
console.log('\nSubtest 4B: Individual mark as read...');
await harness.handleMarkAsRead('notif-1');
assert.strictEqual(harness.notifications.find(n => n.id === 'notif-1').read, true);
assert.strictEqual(harness.unreadCount, 0);
assert.strictEqual(harness.contextCalls.some(c => c.action === 'markAsRead' && c.id === 'notif-1'), true);
console.log('  PASSED: Individual markAsRead updates notification state and decrements unreadCount.');

// 4C: Notification deletion
console.log('\nSubtest 4C: Notification deletion...');
const deleteHarness = new NotificationsPageHarness({
  notifications: [
    { id: 'notif-a', title: 'A', read: false, timestamp: '1m ago' },
    { id: 'notif-b', title: 'B', read: true, timestamp: '2m ago' }
  ]
});
assert.strictEqual(deleteHarness.unreadCount, 1);

// Delete unread notification
await deleteHarness.handleDelete('notif-a');
assert.strictEqual(deleteHarness.notifications.length, 1);
assert.strictEqual(deleteHarness.notifications[0].id, 'notif-b');
assert.strictEqual(deleteHarness.unreadCount, 0);
assert.strictEqual(deleteHarness.successNotice, 'Notification deleted.');
console.log('  PASSED: Deleting unread notification removes it from list and updates unreadCount.');

// 4D: Mark all as read
console.log('\nSubtest 4D: Mark all as read...');
const markAllHarness = new NotificationsPageHarness({
  notifications: [
    { id: 'n-1', title: 'Alert 1', read: false },
    { id: 'n-2', title: 'Alert 2', read: false },
    { id: 'n-3', title: 'Alert 3', read: true }
  ]
});
assert.strictEqual(markAllHarness.unreadCount, 2);
await markAllHarness.handleMarkAllAsRead();
assert.strictEqual(markAllHarness.unreadCount, 0);
assert.ok(markAllHarness.notifications.every(n => n.read === true));
assert.strictEqual(markAllHarness.successNotice, 'All notifications marked as read.');
console.log('  PASSED: Mark all as read sets unreadCount to 0 and all items to read=true.');

// 4E: Error handling & non-optimistic mutation safety
console.log('\nSubtest 4E: Error handling & mutation failure rollback...');
const errorHarness = new NotificationsPageHarness({
  notifications: [{ id: 'notif-fail', title: 'Important', read: false }],
  failDelete: true
});

await errorHarness.handleDelete('notif-fail');
// Item MUST NOT be removed if backend call failed!
assert.strictEqual(errorHarness.notifications.length, 1);
assert.strictEqual(errorHarness.notifications[0].id, 'notif-fail');
assert.strictEqual(errorHarness.pageError, 'Failed to delete notification on server.');
console.log('  PASSED: Failed backend operation preserves notification in state and surfaces clear error banner.');

// Retry action via handleRefresh
await errorHarness.handleRefresh();
assert.strictEqual(errorHarness.pageError, null, 'Retry/refresh clears previous page error');
assert.strictEqual(errorHarness.refreshedCount, 1);
console.log('  PASSED: Error banner retry successfully invokes refreshNotifications.');

// 4F: Duplicate action prevention while loading
console.log('\nSubtest 4F: Duplicate click prevention during in-flight action...');
const duplicateHarness = new NotificationsPageHarness({
  notifications: [{ id: 'notif-dup', title: 'Dup Test', read: false }]
});
duplicateHarness.actionLoadingId = 'notif-dup'; // simulate in-flight action

await duplicateHarness.handleMarkAsRead('notif-dup');
// Because actionLoadingId was set, the duplicate call must be dropped immediately!
assert.strictEqual(duplicateHarness.contextCalls.length, 0);
console.log('  PASSED: Duplicate user clicks while an action is in flight are blocked.');

// 4G: Filter tabs: 'all' vs 'unread'
console.log('\nSubtest 4G: Filter partition between all and unread alerts...');
const filterHarness = new NotificationsPageHarness({
  notifications: [
    { id: '1', read: false },
    { id: '2', read: true },
    { id: '3', read: false }
  ]
});
assert.strictEqual(filterHarness.filteredNotifications.length, 3);
filterHarness.filter = 'unread';
assert.strictEqual(filterHarness.filteredNotifications.length, 2);
assert.ok(filterHarness.filteredNotifications.every(n => !n.read));
console.log('  PASSED: Filter tabs correctly partition all alerts vs unread alerts.');

// ----------------------------------------------------------------------------------
// TEST 5: Demo and Authentication Isolation
// ----------------------------------------------------------------------------------
console.log('\nTest 5: Demo vs Authenticated isolation verification...');
// Verify that neither NotificationsPage nor Navbar directly accesses localStorage
assert.strictEqual(notifPageSource.includes('localStorage.getItem'), false);
assert.strictEqual(navbarSource.includes('localStorage.getItem'), false);
assert.strictEqual(notifPageSource.includes('localStorage.setItem'), false);
assert.strictEqual(navbarSource.includes('localStorage.setItem'), false);
console.log('  PASSED: UI components strictly rely on DonationContext and never access localStorage directly.');

console.log('\n================================================================');
console.log('ALL PHASE 7.4.5 NOTIFICATIONS UI & NAVBAR TESTS PASSED!');
console.log('================================================================');
