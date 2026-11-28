import { test, expect } from '@playwright/test';

/**
 * Unique generators for test isolation.
 * Guarantees zero collision across test runs without deleting data.
 */
const generateUniqueEmail = (role) => {
  const timestamp = Date.now();
  const randomSuffix = Math.floor(Math.random() * 100000);
  return `e2e_${role}_${timestamp}_${randomSuffix}@mealmitra-test.org`;
};

const generateUniqueFoodName = () => {
  const timestamp = Date.now();
  const randomSuffix = Math.floor(Math.random() * 100000);
  return `E2E_Batch_${timestamp}_${randomSuffix}`;
};

const toDatetimeLocal = (date) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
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

test.describe('Phase 7.5.5.4 — Donation Lifecycle E2E Tests', () => {

  test('Test 1 — Complete donation lifecycle', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_cycle');
    const shelterEmail = generateUniqueEmail('shel_cycle');
    const uniqueFoodName = generateUniqueFoodName();

    // 1. Register a fresh restaurant account using existing registration UI
    await registerUser(page, {
      role: 'restaurant',
      name: 'Rohan Joshi',
      email: restEmail,
      org: 'Joshi Royal Kitchen',
      phone: '+91 98205 11223',
      address: '42 Senapati Bapat Marg, Lower Parel, Mumbai 400013',
      password
    });

    // 2. Configure restaurant location through /restaurant/profile
    await page.goto('/restaurant/profile');
    await expect(page).toHaveURL(/\/restaurant\/profile/);

    // 3. Save location and verify profile update succeeds
    const saveLocationBtn = page.getByTestId('profile-save-location');
    await expect(saveLocationBtn).toBeVisible({ timeout: 10000 });
    await saveLocationBtn.click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    // 4. Open /restaurant/donate
    await page.goto('/restaurant/donate');
    await expect(page).toHaveURL(/\/restaurant\/donate/);

    // 5. Fill all required donation fields with valid values
    await page.getByTestId('donate-food-name').fill(uniqueFoodName);
    await page.getByTestId('donate-category').selectOption('Cooked Meals');
    await page.getByTestId('donate-dietary').selectOption('Vegetarian');
    await page.getByTestId('donate-quantity').fill('40');
    await page.getByTestId('donate-unit').selectOption('meals');
    await page.getByTestId('donate-description').fill('Fresh hot meals held in insulated containers');
    await page.getByTestId('donate-instructions').fill('Report to dispatch dock Gate 2');

    // 6. Set preparedAt to valid recent time and expiresAt to future time
    const now = new Date();
    const future = new Date(Date.now() + 8 * 3600 * 1000);
    await page.locator('input[name="preparedAt"]').fill(toDatetimeLocal(now));
    await page.locator('input[name="expiresAt"]').fill(toDatetimeLocal(future));

    // 7. Check freshness declaration
    await page.getByTestId('donate-freshness-declaration').check();

    // 8. Publish donation
    const submitBtn = page.getByTestId('donate-submit');
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    // 9. Verify success message and available status on /restaurant/donations
    await expect(page).toHaveURL(/\/restaurant\/donations/, { timeout: 15000 });
    await expect(page.getByText(/successfully listed on the network/i)).toBeVisible({ timeout: 10000 });

    // Verify row with uniqueFoodName has Available status
    const donationRow = page.locator('tr', { hasText: uniqueFoodName });
    await expect(donationRow).toBeVisible({ timeout: 10000 });
    await expect(donationRow).toContainText(/available/i);

    // 10. Log out
    await logoutUser(page);

    // 11. Register fresh shelter account
    await registerUser(page, {
      role: 'shelter',
      name: 'Sunita Patil',
      email: shelterEmail,
      org: 'Patil Food Care NGO',
      phone: '+91 99301 44556',
      address: '15 Lady Jamshedji Road, Mahim, Mumbai 400016',
      password
    });

    // 12. Open /shelter/browse and search for unique food name
    await page.goto('/shelter/browse');
    await expect(page).toHaveURL(/\/shelter\/browse/);
    await page.getByTestId('browse-search-input').fill(uniqueFoodName);

    // 13. Claim the matching donation
    await expect(page.getByRole('heading', { name: uniqueFoodName })).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-donation-btn').click();

    // 14. Confirm claim in modal
    const confirmBtn = page.getByTestId('claim-confirm-submit');
    await expect(confirmBtn).toBeVisible({ timeout: 10000 });
    await confirmBtn.click();

    // 15. Capture 4-digit PIN from data-testid="pickup-pin-display"
    const pinDisplay = page.getByTestId('pickup-pin-display');
    await expect(pinDisplay).toBeVisible({ timeout: 10000 });
    const rawPin = await pinDisplay.textContent();
    const pin = rawPin ? rawPin.trim() : '';

    // 16. Verify that PIN contains exactly 4 digits
    expect(pin).toMatch(/^\d{4}$/);

    // Close modal
    await page.getByTestId('claim-modal-close').click();

    // 17. Log out the shelter
    await logoutUser(page);

    // 18. Log in as original restaurant
    await page.goto('/login');
    await page.getByTestId('login-email').fill(restEmail);
    await page.getByTestId('login-password').fill(password);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 15000 });

    // 19. Open /restaurant/donations
    await page.goto('/restaurant/donations');
    await expect(page).toHaveURL(/\/restaurant\/donations/);

    // 20. Find unique donation and open Verify Handover
    const claimedRow = page.locator('tr', { hasText: uniqueFoodName });
    await expect(claimedRow).toBeVisible({ timeout: 10000 });
    await expect(claimedRow).toContainText(/claimed/i);
    await claimedRow.getByTestId('verify-handover-btn').click();

    // 21. Enter captured PIN and submit
    await expect(page.getByTestId('handover-pin-input')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('handover-pin-input').fill(pin);
    await page.getByTestId('handover-pin-submit').click();

    // 22. Verify success message and final Picked Up status
    await expect(page.getByText(/Pickup verified successfully/i)).toBeVisible({ timeout: 10000 });

    const completedRow = page.locator('tr', { hasText: uniqueFoodName });
    await expect(completedRow).toBeVisible({ timeout: 10000 });
    await expect(completedRow).toContainText(/Picked Up/i);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test 2 — Invalid pickup PIN', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_inv_pin');
    const shelterEmail = generateUniqueEmail('shel_inv_pin');
    const uniqueFoodName = generateUniqueFoodName();

    // 1. Create fresh restaurant and shelter account, configure location, create donation
    await registerUser(page, {
      role: 'restaurant',
      name: 'Aditya Sen',
      email: restEmail,
      org: 'Sen Bistro & Grill',
      phone: '+91 98206 77889',
      address: '88 Juhu Tara Road, Mumbai 400049',
      password
    });

    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    await page.goto('/restaurant/donate');
    await page.getByTestId('donate-food-name').fill(uniqueFoodName);
    await page.getByTestId('donate-quantity').fill('25');
    await page.getByTestId('donate-freshness-declaration').check();
    await page.getByTestId('donate-submit').click();
    await expect(page).toHaveURL(/\/restaurant\/donations/, { timeout: 15000 });

    await logoutUser(page);

    // 2. Shelter claims donation
    await registerUser(page, {
      role: 'shelter',
      name: 'Deepak Varma',
      email: shelterEmail,
      org: 'Varma Care Trust',
      phone: '+91 99302 99887',
      address: '22 Sion Circle, Mumbai 400022',
      password
    });

    await page.goto('/shelter/browse');
    await page.getByTestId('browse-search-input').fill(uniqueFoodName);
    await expect(page.getByRole('heading', { name: uniqueFoodName })).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-donation-btn').click();
    await page.getByTestId('claim-confirm-submit').click();

    // Capture real PIN to ensure wrong PIN differs
    const pinDisplay = page.getByTestId('pickup-pin-display');
    await expect(pinDisplay).toBeVisible({ timeout: 10000 });
    const realPin = (await pinDisplay.textContent()).trim();
    await page.getByTestId('claim-modal-close').click();

    await logoutUser(page);

    // 3. Log in as restaurant
    await page.goto('/login');
    await page.getByTestId('login-email').fill(restEmail);
    await page.getByTestId('login-password').fill(password);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 15000 });

    // 4. Open handover modal
    await page.goto('/restaurant/donations');
    const claimedRow = page.locator('tr', { hasText: uniqueFoodName });
    await expect(claimedRow).toBeVisible({ timeout: 10000 });
    await claimedRow.getByTestId('verify-handover-btn').click();

    // 5. Enter deliberately incorrect 4-digit PIN differing from real PIN
    const wrongPin = realPin === '1234' ? '4321' : '1234';
    await expect(page.getByTestId('handover-pin-input')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('handover-pin-input').fill(wrongPin);

    // 6. Submit once only
    await page.getByTestId('handover-pin-submit').click();

    // 7. Verify invalid PIN error appears
    await expect(page.getByText(/Invalid pickup verification code/i)).toBeVisible({ timeout: 10000 });

    // 8. Close modal and verify donation remains claimed
    await page.getByRole('button', { name: /^cancel$/i }).click();
    await expect(claimedRow).toBeVisible({ timeout: 10000 });
    await expect(claimedRow).toContainText(/claimed/i);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test 3 — Already-claimed donation', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_claimed');
    const shelterAEmail = generateUniqueEmail('shel_a');
    const shelterBEmail = generateUniqueEmail('shel_b');
    const uniqueFoodName = generateUniqueFoodName();

    // 1. Create fresh restaurant and configure location
    await registerUser(page, {
      role: 'restaurant',
      name: 'Pooja Hegde',
      email: restEmail,
      org: 'Hegde Coastal Dining',
      phone: '+91 98207 33445',
      address: '14 Worli Sea Face, Mumbai 400030',
      password
    });

    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    // 2. Create uniquely named donation
    await page.goto('/restaurant/donate');
    await page.getByTestId('donate-food-name').fill(uniqueFoodName);
    await page.getByTestId('donate-quantity').fill('20');
    await page.getByTestId('donate-freshness-declaration').check();
    await page.getByTestId('donate-submit').click();
    await expect(page).toHaveURL(/\/restaurant\/donations/, { timeout: 15000 });

    await logoutUser(page);

    // 3. Register Shelter A and claim the donation
    await registerUser(page, {
      role: 'shelter',
      name: 'Manoj Tiwari',
      email: shelterAEmail,
      org: 'Tiwari Seva Mandal',
      phone: '+91 99303 11223',
      address: '5 Chembur Naka, Mumbai 400071',
      password
    });

    await page.goto('/shelter/browse');
    await page.getByTestId('browse-search-input').fill(uniqueFoodName);
    await expect(page.getByRole('heading', { name: uniqueFoodName })).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-donation-btn').click();
    await page.getByTestId('claim-confirm-submit').click();
    await expect(page.getByTestId('pickup-pin-display')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-modal-close').click();

    // 4. Log out Shelter A
    await logoutUser(page);

    // 5. Register Shelter B
    await registerUser(page, {
      role: 'shelter',
      name: 'Nisha Kothari',
      email: shelterBEmail,
      org: 'Kothari Relief Center',
      phone: '+91 99304 55667',
      address: '9 Ghatkopar East, Mumbai 400077',
      password
    });

    // 6. Search for unique donation in /shelter/browse
    await page.goto('/shelter/browse');
    await page.getByTestId('browse-search-input').fill(uniqueFoodName);

    // 7. Verify claimed donation is not available for Shelter B to claim
    await expect(page.getByRole('heading', { name: uniqueFoodName })).not.toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('heading', { name: /no surplus food found matching your criteria/i })).toBeVisible({ timeout: 5000 });

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

});
