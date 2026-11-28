import { test, expect } from '@playwright/test';

/**
 * Unique generators for test isolation.
 * Guarantees zero collision across test runs without deleting data.
 */
const generateUniqueEmail = (role) => {
  const timestamp = Date.now();
  const randomSuffix = Math.floor(Math.random() * 100000);
  return `e2e_notif_${role}_${timestamp}_${randomSuffix}@mealmitra-test.org`;
};

const generateUniqueFoodName = (prefix = 'Batch') => {
  const timestamp = Date.now();
  const randomSuffix = Math.floor(Math.random() * 100000);
  return `E2E_Notif_${prefix}_${timestamp}_${randomSuffix}`;
};

/**
 * Reusable helper to register a user via the UI.
 */
const registerUser = async (page, { role, name, email, org, phone, address, password }) => {
  await page.goto('/register');
  if (role === 'restaurant') {
    await page.getByTestId('register-role-restaurant').click();
  } else {
    await page.getByTestId('register-role-shelter').click();
  }
  await page.getByTestId('register-name').fill(name);
  await page.getByTestId('register-email').fill(email);
  await page.getByTestId('register-org').fill(org);
  await page.getByTestId('register-phone').fill(phone);
  await page.getByTestId('register-address').fill(address);
  await page.getByTestId('register-password').fill(password);
  await page.getByTestId('register-confirm-password').fill(password);
  await page.getByTestId('register-submit').click();

  const targetDashboard = role === 'restaurant' ? /\/restaurant\/dashboard/ : /\/shelter\/dashboard/;
  await expect(page).toHaveURL(targetDashboard, { timeout: 15000 });
};

/**
 * Reusable helper to log out.
 */
const logoutUser = async (page) => {
  const logoutButton = page.locator('header button[title="Log out"]');
  await expect(logoutButton).toBeVisible({ timeout: 10000 });
  await logoutButton.click();
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:5173\/?$/, { timeout: 10000 });
};

/**
 * Helper to create and publish a donation from /restaurant/donate.
 */
const createDonation = async (page, foodName, quantity = '30') => {
  await page.goto('/restaurant/donate');
  await expect(page).toHaveURL(/\/restaurant\/donate/);
  await page.getByTestId('donate-food-name').fill(foodName);
  await page.getByTestId('donate-quantity').fill(quantity);
  await page.getByTestId('donate-freshness-declaration').check();
  await page.getByTestId('donate-submit').click();
  await expect(page).toHaveURL(/\/restaurant\/donations/, { timeout: 15000 });
};

test.describe('Phase 7.5.5.5 — Notification Lifecycle E2E Tests', () => {

  test('Test 1 — Lifecycle notification generation', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_gen');
    const shelterEmail = generateUniqueEmail('shel_gen');
    const shelterOrg = 'Anand Seva Foundation';
    const uniqueFoodName = generateUniqueFoodName('Life1');

    // 1. Register fresh restaurant account
    await registerUser(page, {
      role: 'restaurant',
      name: 'Chef Suresh',
      email: restEmail,
      org: 'Suresh Royal Dining',
      phone: '+91 98200 44551',
      address: '42 Senapati Bapat Marg, Lower Parel, Mumbai 400013',
      password
    });

    // 2. Configure restaurant location
    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    // 3. Create uniquely named donation
    await createDonation(page, uniqueFoodName, '35');
    await logoutUser(page);

    // 4. Register fresh shelter account
    await registerUser(page, {
      role: 'shelter',
      name: 'Sister Anita',
      email: shelterEmail,
      org: shelterOrg,
      phone: '+91 99300 55662',
      address: '15 Station Road, Matunga East, Mumbai 400019',
      password
    });

    // 5. Claim the donation
    await page.goto('/shelter/browse');
    await page.getByTestId('browse-search-input').fill(uniqueFoodName);
    await expect(page.getByRole('heading', { name: uniqueFoodName })).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-donation-btn').click();
    await page.getByTestId('claim-confirm-submit').click();

    // Capture actual 4-digit PIN from shelter's confirmation modal
    const pinDisplay = page.getByTestId('pickup-pin-display');
    await expect(pinDisplay).toBeVisible({ timeout: 10000 });
    const realPin = (await pinDisplay.textContent()).trim();
    expect(realPin).toMatch(/^\d{4}$/);
    await page.getByTestId('claim-modal-close').click();

    await logoutUser(page);

    // 6. Log in as the restaurant
    await page.goto('/login');
    await page.getByTestId('login-email').fill(restEmail);
    await page.getByTestId('login-password').fill(password);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 15000 });

    // 7. Verify that Navbar unread badge displays 1
    const notifBadge = page.getByTestId('navbar-notifications-badge');
    await expect(notifBadge).toBeVisible({ timeout: 10000 });
    await expect(notifBadge).toHaveText('1');

    const notifLink = page.getByTestId('navbar-notifications-link');
    await expect(notifLink).toHaveAttribute('aria-label', /Notifications \(1 unread\)/i);

    // 8. Open Notifications
    await notifLink.click();
    await expect(page).toHaveURL(/\/notifications/);

    // 9. Verify notification title is "Donation Reserved"
    const card = page.getByTestId('notification-card').first();
    await expect(card).toBeVisible({ timeout: 10000 });
    await expect(card.getByTestId('notification-title')).toHaveText('Donation Reserved');

    // 10. Verify message contains shelter name and donation name
    await expect(card).toContainText(shelterOrg);
    await expect(card).toContainText(uniqueFoodName);

    // 11. Verify notification is unread (unread dot and mark as read button present)
    await expect(card.locator('span[title="Unread"]')).toBeVisible();
    await expect(card.getByTestId('mark-read-btn')).toBeVisible();

    // 12. Click View details and verify navigation to restaurant donations page (auto-marks read)
    await card.getByRole('link', { name: /view details/i }).click();
    await expect(page).toHaveURL(/\/restaurant\/donations/, { timeout: 15000 });

    // 13. Complete pickup verification using shelter's actual PIN
    const claimedRow = page.locator('tr', { hasText: uniqueFoodName });
    await expect(claimedRow).toBeVisible({ timeout: 10000 });
    await claimedRow.getByTestId('verify-handover-btn').click();

    await expect(page.getByTestId('handover-pin-input')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('handover-pin-input').fill(realPin);
    await page.getByTestId('handover-pin-submit').click();
    await expect(page.getByText(/Pickup verified successfully/i)).toBeVisible({ timeout: 10000 });

    await logoutUser(page);

    // 14. Log in as the shelter
    await page.goto('/login');
    await page.getByTestId('login-email').fill(shelterEmail);
    await page.getByTestId('login-password').fill(password);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/shelter\/dashboard/, { timeout: 15000 });

    // 15. Open Notifications
    await page.getByTestId('navbar-notifications-link').click();
    await expect(page).toHaveURL(/\/notifications/);

    // 16. Verify "Pickup Verified & Complete" appears
    await expect(page.getByText(/Pickup Verified & Complete/i)).toBeVisible({ timeout: 10000 });
    await expect(page.locator('body')).toContainText(uniqueFoodName);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test 2 — Mark as read and delete', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_read_del');
    const shelterEmail = generateUniqueEmail('shel_read_del');
    const uniqueFoodName = generateUniqueFoodName('ReadDel');

    // 1. Create fresh restaurant and shelter account
    await registerUser(page, {
      role: 'restaurant',
      name: 'Chef Amit',
      email: restEmail,
      org: 'Amit Catering Hub',
      phone: '+91 98201 66778',
      address: '77 Linking Road, Bandra West, Mumbai 400050',
      password
    });

    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    // 2. Create donation and have shelter claim it
    await createDonation(page, uniqueFoodName, '20');
    await logoutUser(page);

    await registerUser(page, {
      role: 'shelter',
      name: 'Brother David',
      email: shelterEmail,
      org: 'David Relief Society',
      phone: '+91 99301 77889',
      address: '88 Sion Trombay Road, Chembur, Mumbai 400071',
      password
    });

    await page.goto('/shelter/browse');
    await page.getByTestId('browse-search-input').fill(uniqueFoodName);
    await expect(page.getByRole('heading', { name: uniqueFoodName })).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-donation-btn').click();
    await page.getByTestId('claim-confirm-submit').click();
    await expect(page.getByTestId('pickup-pin-display')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-modal-close').click();
    await logoutUser(page);

    // 3. Log in as restaurant
    await page.goto('/login');
    await page.getByTestId('login-email').fill(restEmail);
    await page.getByTestId('login-password').fill(password);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 15000 });

    // 4. Open Notifications
    await page.getByTestId('navbar-notifications-link').click();
    await expect(page).toHaveURL(/\/notifications/);

    // 5. Verify one unread notification exists
    await expect(page.getByTestId('notification-card')).toHaveCount(1, { timeout: 10000 });
    const markReadBtn = page.getByTestId('mark-read-btn');
    await expect(markReadBtn).toBeVisible({ timeout: 10000 });

    // 6. Click Mark as read
    await markReadBtn.click();

    // 7. Verify unread indicator disappears
    await expect(page.locator('span[title="Unread"]')).not.toBeVisible({ timeout: 10000 });

    // 8. Verify Mark as read button disappears
    await expect(page.getByTestId('mark-read-btn')).not.toBeVisible();

    // 9. Verify Navbar unread badge disappears and accessible label becomes "Notifications"
    await expect(page.getByTestId('navbar-notifications-badge')).not.toBeVisible();
    await expect(page.getByTestId('navbar-notifications-link')).toHaveAttribute('aria-label', 'Notifications');

    // 10. Delete the notification
    const deleteBtn = page.getByTestId('delete-notif-btn');
    await expect(deleteBtn).toBeVisible();
    await deleteBtn.click();

    // 11. Verify deletion confirmation
    await expect(page.getByText('Notification deleted.')).toBeVisible({ timeout: 10000 });

    // 12. Verify notification card disappears
    await expect(page.getByTestId('notification-card')).toHaveCount(0);

    // 13. Verify empty state "No notifications to display"
    await expect(page.getByText('No notifications to display')).toBeVisible({ timeout: 10000 });

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test 3 — Mark all as read and filtering', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_bulk');
    const shelterEmail = generateUniqueEmail('shel_bulk');
    const foodName1 = generateUniqueFoodName('BulkA');
    const foodName2 = generateUniqueFoodName('BulkB');

    // 1. Register fresh restaurant and shelter accounts
    await registerUser(page, {
      role: 'restaurant',
      name: 'Chef Rajiv',
      email: restEmail,
      org: 'Rajiv Gourmet Express',
      phone: '+91 98202 88990',
      address: '101 Juhu Tara Road, Mumbai 400049',
      password
    });

    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    // 2. Create two uniquely named donations
    await createDonation(page, foodName1, '15');
    await createDonation(page, foodName2, '25');
    await logoutUser(page);

    // 3. Have shelter claim both donations
    await registerUser(page, {
      role: 'shelter',
      name: 'Sister Mary',
      email: shelterEmail,
      org: 'Mary Mission Center',
      phone: '+91 99302 11224',
      address: '33 Dadar West, Mumbai 400028',
      password
    });

    // Claim Donation 1
    await page.goto('/shelter/browse');
    await page.getByTestId('browse-search-input').fill(foodName1);
    await expect(page.getByRole('heading', { name: foodName1 })).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-donation-btn').click();
    await page.getByTestId('claim-confirm-submit').click();
    await expect(page.getByTestId('pickup-pin-display')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-modal-close').click();

    // Claim Donation 2
    await page.getByTestId('browse-search-input').fill(foodName2);
    await expect(page.getByRole('heading', { name: foodName2 })).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-donation-btn').click();
    await page.getByTestId('claim-confirm-submit').click();
    await expect(page.getByTestId('pickup-pin-display')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-modal-close').click();

    await logoutUser(page);

    // 4. Log in as the restaurant
    await page.goto('/login');
    await page.getByTestId('login-email').fill(restEmail);
    await page.getByTestId('login-password').fill(password);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 15000 });

    // 5. Open Notifications
    await page.getByTestId('navbar-notifications-link').click();
    await expect(page).toHaveURL(/\/notifications/);

    // 6. Verify two unread notifications exist
    await expect(page.getByTestId('notification-card')).toHaveCount(2, { timeout: 10000 });
    const markAllBtn = page.getByTestId('mark-all-read-btn');
    await expect(markAllBtn).toBeVisible({ timeout: 10000 });
    await expect(markAllBtn).toContainText(/Mark All as Read \(2\)/i);

    // 7. Click Mark All as Read (2)
    await markAllBtn.click();

    // 8. Verify success message "All notifications marked as read."
    await expect(page.getByText('All notifications marked as read.')).toBeVisible({ timeout: 10000 });

    // 9. Verify unread count becomes zero
    await expect(page.getByTestId('navbar-notifications-badge')).not.toBeVisible();
    await expect(page.getByTestId('mark-all-read-btn')).not.toBeVisible();

    // 10. Open Unread filter
    await page.getByTestId('filter-unread-btn').click();

    // 11. Verify "No unread alerts"
    await expect(page.getByText('No unread alerts')).toBeVisible({ timeout: 10000 });

    // 12. Open All Alerts
    await page.getByTestId('filter-all-btn').click();

    // 13. Verify both notifications remain visible and are marked as read
    await expect(page.getByTestId('notification-card')).toHaveCount(2, { timeout: 10000 });
    await expect(page.getByTestId('mark-read-btn')).toHaveCount(0);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test 4 — Account isolation and route protection', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const userAEmail = generateUniqueEmail('user_a');
    const userBEmail = generateUniqueEmail('user_b');
    const shelterEmail = generateUniqueEmail('shel_iso');
    const uniqueFoodName = generateUniqueFoodName('IsoA');

    // 1. Create User A and generate at least one notification
    await registerUser(page, {
      role: 'restaurant',
      name: 'User A Owner',
      email: userAEmail,
      org: 'User A Kitchens',
      phone: '+91 98203 11223',
      address: '50 Colaba Causeway, Mumbai 400005',
      password
    });

    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    await createDonation(page, uniqueFoodName, '10');
    await logoutUser(page);

    // Shelter claims User A's donation
    await registerUser(page, {
      role: 'shelter',
      name: 'Shelter Helper',
      email: shelterEmail,
      org: 'Helper Shelter Foundation',
      phone: '+91 99303 44556',
      address: '60 Dadar East, Mumbai 400014',
      password
    });

    await page.goto('/shelter/browse');
    await page.getByTestId('browse-search-input').fill(uniqueFoodName);
    await expect(page.getByRole('heading', { name: uniqueFoodName })).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-donation-btn').click();
    await page.getByTestId('claim-confirm-submit').click();
    await expect(page.getByTestId('pickup-pin-display')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-modal-close').click();
    await logoutUser(page);

    // 2. Register fresh User B in the same browser session
    await registerUser(page, {
      role: 'restaurant',
      name: 'User B Owner',
      email: userBEmail,
      org: 'User B Bistro',
      phone: '+91 98204 99887',
      address: '90 Versova, Andheri West, Mumbai 400061',
      password
    });

    // 3. Navigate to /notifications
    await page.getByTestId('navbar-notifications-link').click();
    await expect(page).toHaveURL(/\/notifications/);

    // 4. Verify User B cannot see User A's notifications
    await expect(page.getByTestId('notification-card')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(uniqueFoodName);

    // 5. Verify User B sees appropriate empty state
    await expect(page.getByText('No notifications to display')).toBeVisible({ timeout: 10000 });

    // 6. Log out User B
    await logoutUser(page);

    // 7. Navigate directly to /notifications while unauthenticated
    await page.goto('/notifications');

    // 8. Verify the application redirects to /login
    await expect(page).toHaveURL(/\/login/, { timeout: 10000 });

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

});
