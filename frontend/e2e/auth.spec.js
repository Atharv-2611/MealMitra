import { test, expect } from '@playwright/test';

/**
 * Generate an isolated, unique disposable email for each test run.
 * Guarantees zero account collision across parallel or sequential test runs.
 */
const generateUniqueEmail = (role) => {
  const timestamp = Date.now();
  const randomSuffix = Math.floor(Math.random() * 100000);
  return `e2e_${role}_${timestamp}_${randomSuffix}@mealmitra-test.org`;
};

test.describe('Phase 7.5.5.2 — Authentication E2E Tests', () => {

  test('Test A — Restaurant registration', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    await page.goto('/register');

    // 1. Select Restaurant role
    await page.getByTestId('register-role-restaurant').click();

    // 2. Fill required restaurant fields with valid unique test data
    const email = generateUniqueEmail('restaurant');
    await page.getByTestId('register-name').fill('Vikram Malhotra');
    await page.getByTestId('register-email').fill(email);
    await page.getByTestId('register-org').fill('Malhotra Gourmet Kitchen');
    await page.getByTestId('register-phone').fill('+91 98200 12345');
    await page.getByTestId('register-address').fill('123 Linking Road, Bandra West, Mumbai 400050');
    await page.getByTestId('register-password').fill('TestPass@123');
    await page.getByTestId('register-confirm-password').fill('TestPass@123');

    // 3. Submit registration
    await page.getByTestId('register-submit').click();

    // 4. Verify navigation to /restaurant/dashboard
    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 15000 });

    // 5. Verify restaurant-specific navigation is visible in header
    await expect(page.locator('header').getByRole('link', { name: /donate food/i })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: /my donations/i })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: /^profile$/i })).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test B — Shelter registration', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    await page.goto('/register');

    // 1. Select Shelter role
    await page.getByTestId('register-role-shelter').click();

    // 2. Fill required shelter fields with valid unique test data
    const email = generateUniqueEmail('shelter');
    await page.getByTestId('register-name').fill('Ananya Deshmukh');
    await page.getByTestId('register-email').fill(email);
    await page.getByTestId('register-org').fill('Seva Relief Foundation');
    await page.getByTestId('register-phone').fill('+91 99300 54321');
    await page.getByTestId('register-address').fill('78 Station Road, Dadar East, Mumbai 400014');
    await page.getByTestId('register-password').fill('TestPass@123');
    await page.getByTestId('register-confirm-password').fill('TestPass@123');

    // 3. Submit registration
    await page.getByTestId('register-submit').click();

    // 4. Verify navigation to /shelter/dashboard
    await expect(page).toHaveURL(/\/shelter\/dashboard/, { timeout: 15000 });

    // 5. Verify shelter-specific navigation is visible in header
    await expect(page.locator('header').getByRole('link', { name: /browse food/i })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: /my requests/i })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: /ngo profile/i })).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test C — Logout and relogin', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    // 1. Register a fresh restaurant account within this test
    await page.goto('/register');
    await page.getByTestId('register-role-restaurant').click();

    const email = generateUniqueEmail('rest_relogin');
    const password = 'TestPass@123';
    await page.getByTestId('register-name').fill('Kunal Kapoor');
    await page.getByTestId('register-email').fill(email);
    await page.getByTestId('register-org').fill('Kapoor Dining Services');
    await page.getByTestId('register-phone').fill('+91 98111 22334');
    await page.getByTestId('register-address').fill('45 Colaba Causeway, Mumbai 400001');
    await page.getByTestId('register-password').fill(password);
    await page.getByTestId('register-confirm-password').fill(password);
    await page.getByTestId('register-submit').click();

    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 15000 });

    // 2. Log out
    const logoutButton = page.locator('header button[title="Log out"]');
    await expect(logoutButton).toBeVisible();
    await logoutButton.click();

    // 3. Verify navigation to / and logged-out navigation
    await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:5173\/?$/);
    await expect(page.locator('header').getByRole('link', { name: /log in/i })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: /register/i })).toBeVisible();

    // 4. Log in using the same credentials
    await page.goto('/login');
    await page.getByTestId('login-email').fill(email);
    await page.getByTestId('login-password').fill(password);
    await page.getByTestId('login-submit').click();

    // 5. Verify navigation back to /restaurant/dashboard
    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 15000 });
    await expect(page.locator('header').getByRole('link', { name: /donate food/i })).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test D — Invalid login and route guards', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    // 1. Attempt login with invalid credentials and verify an error is displayed
    await page.goto('/login');
    await page.getByTestId('login-email').fill('nonexistent_e2e_user@mealmitra-test.org');
    await page.getByTestId('login-password').fill('InvalidPassword999');
    await page.getByTestId('login-submit').click();

    // Error banner must be displayed and URL must remain on /login
    await expect(page.locator('.bg-rose-50')).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/\/login/);

    // 2. Visit /restaurant/dashboard while unauthenticated and verify redirection to /login
    await page.goto('/restaurant/dashboard');
    await expect(page).toHaveURL(/\/login/, { timeout: 10000 });

    // 3. Register a restaurant account within the test
    await page.goto('/register');
    await page.getByTestId('register-role-restaurant').click();

    const email = generateUniqueEmail('rest_guard');
    const password = 'TestPass@123';
    await page.getByTestId('register-name').fill('Rajiv Mehra');
    await page.getByTestId('register-email').fill(email);
    await page.getByTestId('register-org').fill('Mehra Banquet Kitchen');
    await page.getByTestId('register-phone').fill('+91 97222 33445');
    await page.getByTestId('register-address').fill('89 S.V. Road, Andheri West, Mumbai 400058');
    await page.getByTestId('register-password').fill(password);
    await page.getByTestId('register-confirm-password').fill(password);
    await page.getByTestId('register-submit').click();

    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 15000 });

    // 4. Attempt to visit /shelter/dashboard and verify redirection back to /restaurant/dashboard
    await page.goto('/shelter/dashboard');
    await expect(page).toHaveURL(/\/restaurant\/dashboard/, { timeout: 10000 });

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

});
