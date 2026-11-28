import assert from 'node:assert';

// Provide environment variables for Firebase configuration during Node testing
process.env.VITE_FIREBASE_API_KEY = 'mock-api-key';
process.env.VITE_FIREBASE_AUTH_DOMAIN = 'mock-auth-domain.firebaseapp.com';
process.env.VITE_FIREBASE_PROJECT_ID = 'mock-project-id';
process.env.VITE_FIREBASE_APP_ID = '1:123456789:web:abcdef';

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
  getNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
  DemoModeError,
  assertNotDemo
} = await import('./src/services/notificationApi.js');

const { default: apiClient } = await import('./src/services/api.js');

console.log('======================================================');
console.log('Starting Phase 7.4.4 Notification API Service Tests');
console.log('======================================================\n');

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
  apiClient.patch = async (url, data, config = {}) => {
    capturedRequests.push({ method: 'PATCH', url, data, config });
    return { data: { success: true, url, data } };
  };
  apiClient.delete = async (url, config = {}) => {
    capturedRequests.push({ method: 'DELETE', url, config });
    return { data: { success: true, url } };
  };
};

try {
  // ----------------------------------------------------
  // TEST 1: getNotifications(params)
  // ----------------------------------------------------
  console.log('Test 1: getNotifications(params) endpoint, parameters, and auth...');
  resetMocks();
  await getNotifications({ limit: 10, skip: 5, unreadOnly: true });

  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'GET');
  assert.strictEqual(capturedRequests[0].url, '/notifications');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true);
  assert.deepStrictEqual(capturedRequests[0].config.params, {
    limit: 10,
    skip: 5,
    unread_only: true
  });
  console.log('  PASSED: getNotifications dispatches GET /notifications with requiresAuth and mapped params');

  // ----------------------------------------------------
  // TEST 2: getUnreadNotificationCount()
  // ----------------------------------------------------
  console.log('\nTest 2: getUnreadNotificationCount() endpoint and auth...');
  resetMocks();
  apiClient.get = async (url, config) => {
    capturedRequests.push({ method: 'GET', url, config });
    return { data: { unreadCount: 7 } };
  };

  const unreadRes = await getUnreadNotificationCount();
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'GET');
  assert.strictEqual(capturedRequests[0].url, '/notifications/unread-count');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true);
  assert.strictEqual(unreadRes.unreadCount, 7);
  console.log('  PASSED: getUnreadNotificationCount dispatches GET /notifications/unread-count');

  // ----------------------------------------------------
  // TEST 3: markNotificationAsRead(id)
  // ----------------------------------------------------
  console.log('\nTest 3: markNotificationAsRead(id) endpoint and validation...');
  resetMocks();
  const notifId = 'notif-abc-123';
  await markNotificationAsRead(notifId);

  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'PATCH');
  assert.strictEqual(capturedRequests[0].url, `/notifications/${notifId}/read`);
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true);
  console.log('  PASSED: markNotificationAsRead dispatches PATCH /notifications/:id/read');

  // Missing ID check
  await assert.rejects(
    async () => await markNotificationAsRead(''),
    /Notification ID is required/
  );
  console.log('  PASSED: markNotificationAsRead throws error when ID is empty');

  // ----------------------------------------------------
  // TEST 4: markAllNotificationsAsRead()
  // ----------------------------------------------------
  console.log('\nTest 4: markAllNotificationsAsRead() endpoint and auth...');
  resetMocks();
  apiClient.post = async (url, data, config) => {
    capturedRequests.push({ method: 'POST', url, data, config });
    return { data: { modifiedCount: 4 } };
  };

  const markAllRes = await markAllNotificationsAsRead();
  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'POST');
  assert.strictEqual(capturedRequests[0].url, '/notifications/read-all');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true);
  assert.strictEqual(markAllRes.modifiedCount, 4);
  console.log('  PASSED: markAllNotificationsAsRead dispatches POST /notifications/read-all');

  // ----------------------------------------------------
  // TEST 5: deleteNotification(id)
  // ----------------------------------------------------
  console.log('\nTest 5: deleteNotification(id) endpoint, validation, and auth...');
  resetMocks();
  await deleteNotification('notif-xyz-999');

  assert.strictEqual(capturedRequests.length, 1);
  assert.strictEqual(capturedRequests[0].method, 'DELETE');
  assert.strictEqual(capturedRequests[0].url, '/notifications/notif-xyz-999');
  assert.strictEqual(capturedRequests[0].config.requiresAuth, true);
  console.log('  PASSED: deleteNotification dispatches DELETE /notifications/:id');

  // Missing ID check
  await assert.rejects(
    async () => await deleteNotification(''),
    /Notification ID is required/
  );
  console.log('  PASSED: deleteNotification throws error when ID is empty');

  // ----------------------------------------------------
  // TEST 6: Demo Mode Isolation across all endpoints
  // ----------------------------------------------------
  console.log('\nTest 6: Demo mode isolation blocks all backend operations...');
  resetMocks();
  localStorageMock.setItem(
    'mealmitra_user',
    JSON.stringify({ id: 'user-rest-101', isDemo: true, email: 'contact@royalkitchen.com' })
  );

  const demoEndpoints = [
    { name: 'getNotifications', fn: () => getNotifications() },
    { name: 'getUnreadNotificationCount', fn: () => getUnreadNotificationCount() },
    { name: 'markNotificationAsRead', fn: () => markNotificationAsRead('notif-1') },
    { name: 'markAllNotificationsAsRead', fn: () => markAllNotificationsAsRead() },
    { name: 'deleteNotification', fn: () => deleteNotification('notif-1') }
  ];

  for (const ep of demoEndpoints) {
    await assert.rejects(
      async () => await ep.fn(),
      (err) => {
        assert.ok(err instanceof DemoModeError, `${ep.name} must throw DemoModeError`);
        assert.strictEqual(err.code, 'DEMO_MODE_BLOCKED');
        assert.strictEqual(err.status, 403);
        assert.strictEqual(err.isDemoBlocked, true);
        return true;
      },
      `${ep.name} should be blocked in demo mode`
    );
  }

  // Ensure zero network requests escaped
  assert.strictEqual(
    capturedRequests.length,
    0,
    'Zero HTTP requests should be dispatched when executing under a demo session'
  );
  console.log('  PASSED: All 5 notification endpoints strictly blocked by assertNotDemo() with 0 network calls dispatched');

  // ----------------------------------------------------
  // TEST 7: Explicit config.isDemo = true blocks call
  // ----------------------------------------------------
  console.log('\nTest 7: Explicit config { isDemo: true } blocks call without localStorage...');
  resetMocks();
  await assert.rejects(
    async () => await getNotifications({}, { isDemo: true }),
    DemoModeError
  );
  assert.strictEqual(capturedRequests.length, 0);
  console.log('  PASSED: Explicit isDemo: true blocks execution before network dispatch');

  // ----------------------------------------------------
  // TEST 8: Error propagation
  // ----------------------------------------------------
  console.log('\nTest 8: Error propagation for HTTP errors (401, 404, etc.)...');
  resetMocks();
  apiClient.patch = async () => {
    const error = new Error('Notification not found.');
    error.response = { status: 404, data: { detail: 'Notification not found.' } };
    throw error;
  };

  await assert.rejects(
    async () => await markNotificationAsRead('notif-missing'),
    (err) => {
      assert.strictEqual(err.response?.status, 404);
      assert.strictEqual(err.response?.data?.detail, 'Notification not found.');
      return true;
    }
  );
  console.log('  PASSED: Backend errors are faithfully preserved and propagated');

  console.log('\n======================================================');
  console.log('ALL NOTIFICATION API SERVICE TESTS PASSED SUCCESSFULLY');
  console.log('======================================================');
} catch (err) {
  console.error('\nFAILED TEST:', err);
  process.exit(1);
}
