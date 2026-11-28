import apiClient, { isDemoSession } from './api.js';

/**
 * Custom error class raised when an unauthenticated demo session attempts
 * to invoke a protected backend notification API endpoint.
 */
export class DemoModeError extends Error {
  constructor(message = 'Demo mode: notification operations cannot be executed by demo accounts.') {
    super(message);
    this.name = 'DemoModeError';
    this.isDemoBlocked = true;
    this.code = 'DEMO_MODE_BLOCKED';
    this.status = 403;
  }
}

/**
 * Validates that the current request is not being executed under a demo session.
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
// 1. List Notifications
// ==========================================
/**
 * Retrieve paginated notifications belonging exclusively to the authenticated Firebase user.
 * Endpoint: GET /api/notifications
 * Protected: Requires Firebase authentication (any role).
 *
 * Supported query parameters:
 * - limit: max notifications to return (default: 20)
 * - skip: number of notifications to skip for pagination (default: 0)
 * - unread_only / unreadOnly: boolean to filter only unread notifications (default: false)
 *
 * @param {Object} [params] - Query parameters
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Array<Object>>} List of NotificationResponse objects
 */
export const getNotifications = async (params = {}, config = {}) => {
  assertNotDemo('getNotifications', config);
  try {
    const queryParams = { ...params, ...(config.params || {}) };

    // Support camelCase frontend alias for unread_only
    if (queryParams.unreadOnly !== undefined && queryParams.unread_only === undefined) {
      queryParams.unread_only = queryParams.unreadOnly;
      delete queryParams.unreadOnly;
    }

    const response = await apiClient.get('/notifications', {
      ...config,
      params: queryParams,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 2. Get Unread Notification Count
// ==========================================
/**
 * Return count of unread notifications belonging to the authenticated Firebase user.
 * Endpoint: GET /api/notifications/unread-count
 * Protected: Requires Firebase authentication (any role).
 *
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<{ unreadCount: number }>} Object containing unreadCount
 */
export const getUnreadNotificationCount = async (config = {}) => {
  assertNotDemo('getUnreadNotificationCount', config);
  try {
    const response = await apiClient.get('/notifications/unread-count', {
      ...config,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 3. Mark Single Notification as Read
// ==========================================
/**
 * Mark an individual notification as read.
 * Endpoint: PATCH /api/notifications/:id/read
 * Protected: Requires Firebase authentication (ownership required).
 *
 * @param {string} notificationId - Unique ID of notification
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<Object>} Updated NotificationResponse object
 */
export const markNotificationAsRead = async (notificationId, config = {}) => {
  assertNotDemo('markNotificationAsRead', config);
  if (!notificationId) {
    throw new Error('Notification ID is required.');
  }
  try {
    const response = await apiClient.patch(`/notifications/${encodeURIComponent(notificationId)}/read`, null, {
      ...config,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 4. Mark All Notifications as Read
// ==========================================
/**
 * Mark all unread notifications belonging to the authenticated Firebase user as read.
 * Endpoint: POST /api/notifications/read-all
 * Protected: Requires Firebase authentication (any role).
 *
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<{ modifiedCount: number }>} Object containing modifiedCount
 */
export const markAllNotificationsAsRead = async (config = {}) => {
  assertNotDemo('markAllNotificationsAsRead', config);
  try {
    const response = await apiClient.post('/notifications/read-all', null, {
      ...config,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    throw err;
  }
};

// ==========================================
// 5. Delete Single Notification
// ==========================================
/**
 * Delete a notification belonging to the authenticated user.
 * Endpoint: DELETE /api/notifications/:id
 * Protected: Requires Firebase authentication (ownership required).
 *
 * @param {string} notificationId - Unique ID of notification
 * @param {Object} [config] - Optional Axios request configuration overrides
 * @returns {Promise<{ success: boolean, id: string, message: string }>} Deletion status object
 */
export const deleteNotification = async (notificationId, config = {}) => {
  assertNotDemo('deleteNotification', config);
  if (!notificationId) {
    throw new Error('Notification ID is required.');
  }
  try {
    const response = await apiClient.delete(`/notifications/${encodeURIComponent(notificationId)}`, {
      ...config,
      requiresAuth: true
    });
    return response.data;
  } catch (err) {
    throw err;
  }
};
