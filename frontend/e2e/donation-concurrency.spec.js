import { test, expect } from '@playwright/test';

/**
 * Helper to generate unique disposable emails.
 */
const generateUniqueEmail = (prefix = 'conc') => {
  const timestamp = Date.now();
  const randomSuffix = Math.floor(Math.random() * 100000);
  return `e2e_${prefix}_${timestamp}_${randomSuffix}@mealmitra.local`;
};

/**
 * Helper to generate unique food item names.
 */
const generateUniqueFoodName = (prefix = 'ConcFood') => {
  const timestamp = Date.now();
  const randomSuffix = Math.floor(Math.random() * 100000);
  return `E2E_${prefix}_${timestamp}_${randomSuffix}`;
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
 * Retrieve the active Firebase ID token from IndexedDB within the page context.
 */
const getIndexedDBToken = async (page) => {
  return page.evaluate(async () => {
    for (let i = 0; i < 30; i++) {
      const token = await new Promise((resolve) => {
        const req = indexedDB.open('firebaseLocalStorageDb');
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('firebaseLocalStorage')) {
            resolve(null);
            return;
          }
          const tx = db.transaction('firebaseLocalStorage', 'readonly');
          const store = tx.objectStore('firebaseLocalStorage');
          const getAll = store.getAll();
          getAll.onsuccess = () => {
            const item = getAll.result?.[0];
            resolve(item?.value?.stsTokenManager?.accessToken || null);
          };
          getAll.onerror = () => resolve(null);
        };
        req.onerror = () => resolve(null);
      });
      if (token) return token;
      await new Promise((r) => setTimeout(r, 100));
    }
    return null;
  });
};

test.describe('Phase 7.5.5.6 — Double-Claim Concurrency E2E Tests', () => {

  test('Test 1 — Simultaneous claim collision between two authenticated shelters', async ({ browser }) => {
    test.setTimeout(90000);

    const restaurantContext = await browser.newContext();
    const shelterAContext = await browser.newContext();
    const shelterBContext = await browser.newContext();

    const restaurantPage = await restaurantContext.newPage();
    const shelterAPage = await shelterAContext.newPage();
    const shelterBPage = await shelterBContext.newPage();

    const pageErrorsRest = [];
    const pageErrorsA = [];
    const pageErrorsB = [];
    restaurantPage.on('pageerror', (err) => pageErrorsRest.push(err));
    shelterAPage.on('pageerror', (err) => pageErrorsA.push(err));
    shelterBPage.on('pageerror', (err) => pageErrorsB.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_conc');
    const shelterAEmail = generateUniqueEmail('shelter_a');
    const shelterBEmail = generateUniqueEmail('shelter_b');

    const timestamp = Date.now();
    const shelterAOrg = `Alpha Shelter Org ${timestamp}`;
    const shelterBOrg = `Beta Shelter Org ${timestamp}`;
    const uniqueFoodName = generateUniqueFoodName('Biryani');

    try {
      // =========================================================================
      // Step 1: Register a fresh restaurant account
      // =========================================================================
      await registerUser(restaurantPage, {
        role: 'restaurant',
        name: 'Kabir Oberoi',
        email: restEmail,
        org: `Oberoi Spices ${timestamp}`,
        phone: '+91 98201 11223',
        address: '15 Marine Drive, Nariman Point, Mumbai 400021',
        password
      });

      // =========================================================================
      // Step 2: Configure restaurant location
      // =========================================================================
      await restaurantPage.goto('/restaurant/profile');
      await restaurantPage.getByTestId('profile-save-location').click();
      await expect(restaurantPage.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

      // =========================================================================
      // Step 3: Create one uniquely named available donation
      // =========================================================================
      await restaurantPage.goto('/restaurant/donate');
      await restaurantPage.getByTestId('donate-food-name').fill(uniqueFoodName);
      await restaurantPage.getByTestId('donate-quantity').fill('40');
      await restaurantPage.getByTestId('donate-freshness-declaration').check();

      // Intercept creation response to extract donationId directly
      const createResponsePromise = restaurantPage.waitForResponse(
        (res) => res.url().includes('/api/donations') && res.request().method() === 'POST'
      );
      await restaurantPage.getByTestId('donate-submit').click();
      const createResponse = await createResponsePromise;
      expect(createResponse.status()).toBe(201);
      const createdData = await createResponse.json();
      const donationId = createdData.id;
      expect(donationId).toBeTruthy();

      await expect(restaurantPage).toHaveURL(/\/restaurant\/donations/, { timeout: 15000 });

      // =========================================================================
      // Step 4 & 5: Register and authenticate Shelter A and Shelter B in separate contexts
      // =========================================================================
      await registerUser(shelterAPage, {
        role: 'shelter',
        name: 'Shelter A Representative',
        email: shelterAEmail,
        org: shelterAOrg,
        phone: '+91 99201 22334',
        address: '25 Dadar West, Mumbai 400028',
        password
      });

      await registerUser(shelterBPage, {
        role: 'shelter',
        name: 'Shelter B Representative',
        email: shelterBEmail,
        org: shelterBOrg,
        phone: '+91 99202 33445',
        address: '88 Bandra East, Mumbai 400051',
        password
      });

      // Both shelters navigate to browse page
      await shelterAPage.goto('/shelter/browse');
      await shelterBPage.goto('/shelter/browse');

      // Both shelters search for the unique donation
      await shelterAPage.getByTestId('browse-search-input').fill(uniqueFoodName);
      await shelterBPage.getByTestId('browse-search-input').fill(uniqueFoodName);

      await expect(shelterAPage.getByRole('heading', { name: uniqueFoodName })).toBeVisible({ timeout: 10000 });
      await expect(shelterBPage.getByRole('heading', { name: uniqueFoodName })).toBeVisible({ timeout: 10000 });

      // Both open the claim confirmation modal
      await shelterAPage.getByTestId('claim-donation-btn').click();
      await shelterBPage.getByTestId('claim-donation-btn').click();

      await expect(shelterAPage.getByTestId('claim-confirm-submit')).toBeVisible({ timeout: 10000 });
      await expect(shelterBPage.getByTestId('claim-confirm-submit')).toBeVisible({ timeout: 10000 });

      // =========================================================================
      // Step 6: Trigger concurrent claim requests as close together as practical
      // =========================================================================
      const claimResponsePromiseA = shelterAPage.waitForResponse(
        (res) => res.url().includes('/api/donations/') && res.url().includes('/claim')
      );
      const claimResponsePromiseB = shelterBPage.waitForResponse(
        (res) => res.url().includes('/api/donations/') && res.url().includes('/claim')
      );

      // Dispatch both claim confirmations concurrently
      await Promise.all([
        shelterAPage.getByTestId('claim-confirm-submit').click(),
        shelterBPage.getByTestId('claim-confirm-submit').click()
      ]);

      const [claimResA, claimResB] = await Promise.all([
        claimResponsePromiseA,
        claimResponsePromiseB
      ]);

      const statusA = claimResA.status();
      const statusB = claimResB.status();

      // =========================================================================
      // Step 7 & 8: Verify exactly one claim succeeds (200) and one receives conflict (409)
      // =========================================================================
      const statuses = [statusA, statusB].sort();
      expect(statuses, 'Expected exactly one HTTP 200 and one HTTP 409 from atomic claim execution').toEqual([200, 409]);

      const aWon = statusA === 200;
      const winnerPage = aWon ? shelterAPage : shelterBPage;
      const loserPage = aWon ? shelterBPage : shelterAPage;
      const winnerOrg = aWon ? shelterAOrg : shelterBOrg;
      const loserOrg = aWon ? shelterBOrg : shelterAOrg;

      // =========================================================================
      // Step 10: Verify successful claimant receives the pickup PIN in the UI
      // =========================================================================
      await expect(winnerPage.getByTestId('pickup-pin-display')).toBeVisible({ timeout: 10000 });
      const winnerPinText = (await winnerPage.getByTestId('pickup-pin-display').textContent()).trim();
      expect(winnerPinText).toMatch(/^\d{4}$/);

      // =========================================================================
      // Step 8 & 11: Verify losing shelter receives conflict response and cannot see/retrieve PIN
      // =========================================================================
      await expect(
        loserPage.getByText(/already been claimed by another shelter|claim conflict|no longer available/i)
      ).toBeVisible({ timeout: 10000 });
      await expect(loserPage.getByTestId('pickup-pin-display')).not.toBeVisible();

      // Verify at the authenticated API layer: winning token retrieves PIN, losing token is 403 Forbidden
      const winnerToken = await getIndexedDBToken(winnerPage);
      const loserToken = await getIndexedDBToken(loserPage);
      expect(winnerToken, 'Winning shelter must have valid Firebase auth token').toBeTruthy();
      expect(loserToken, 'Losing shelter must have valid Firebase auth token').toBeTruthy();

      const winnerApiPinRes = await winnerPage.request.get(
        `http://127.0.0.1:8000/api/donations/${donationId}/pin`,
        { headers: { Authorization: `Bearer ${winnerToken}` } }
      );
      expect(winnerApiPinRes.status()).toBe(200);
      const winnerApiPinData = await winnerApiPinRes.json();
      expect(winnerApiPinData.pickupPin).toBe(winnerPinText);

      const loserApiPinRes = await loserPage.request.get(
        `http://127.0.0.1:8000/api/donations/${donationId}/pin`,
        { headers: { Authorization: `Bearer ${loserToken}` } }
      );
      expect(loserApiPinRes.status(), 'Losing shelter must be forbidden from accessing pickup PIN').toBe(403);

      // Verify losing shelter does not see this donation in /shelter/requests
      await loserPage.goto('/shelter/requests');
      await expect(loserPage.getByText(uniqueFoodName)).not.toBeVisible({ timeout: 5000 });

      // =========================================================================
      // Step 9: Verify donation has only one claimant in restaurant dashboard & backend state
      // =========================================================================
      await restaurantPage.goto('/restaurant/donations');
      const donationRow = restaurantPage.locator('tbody tr').filter({ hasText: uniqueFoodName }).first();
      await expect(donationRow).toBeVisible({ timeout: 10000 });
      await expect(donationRow).toContainText(/claimed|reserved/i);
      await expect(donationRow).toContainText(winnerOrg);
      await expect(donationRow).not.toContainText(loserOrg);

      // Direct backend verification: single claimedBy record assigned to the winner
      const backendDonationRes = await restaurantPage.request.get(
        `http://127.0.0.1:8000/api/donations/${donationId}`
      );
      expect(backendDonationRes.status()).toBe(200);
      const backendDonationData = await backendDonationRes.json();
      expect(backendDonationData.status).toBe('claimed');
      expect(backendDonationData.claimedBy).toBeTruthy();
      expect(backendDonationData.claimedBy.shelterName).toBe(winnerOrg);

      // =========================================================================
      // Step 12: Verify restaurant receives only one claim notification
      // =========================================================================
      await restaurantPage.goto('/notifications');

      // Click manual refresh button (which bypasses 30s smart refresh cooldown)
      const refreshBtn = restaurantPage.locator('button[aria-label="Refresh notifications"]');
      await expect(refreshBtn).toBeVisible({ timeout: 10000 });
      const notifResponsePromise = restaurantPage.waitForResponse(
        (res) => res.url().includes('/api/notifications') && res.request().method() === 'GET'
      );
      await refreshBtn.click();
      await notifResponsePromise;

      await expect(restaurantPage.getByTestId('notification-card')).toHaveCount(1, { timeout: 10000 });
      await expect(restaurantPage.getByTestId('notification-title')).toHaveText('Donation Reserved');
      await expect(restaurantPage.getByTestId('notification-card')).toContainText(winnerOrg);
      await expect(restaurantPage.getByTestId('notification-card')).not.toContainText(loserOrg);

      const badge = restaurantPage.getByTestId('navbar-notifications-badge');
      await expect(badge).toHaveText('1');

      // Direct backend verification: exactly 1 claim notification created for this donation
      const restToken = await getIndexedDBToken(restaurantPage);
      const restNotifRes = await restaurantPage.request.get(
        'http://127.0.0.1:8000/api/notifications',
        { headers: { Authorization: `Bearer ${restToken}` } }
      );
      expect(restNotifRes.status()).toBe(200);
      const notifList = await restNotifRes.json();
      const claimNotifs = notifList.filter(
        (n) => n.title === 'Donation Reserved' && n.message.includes(uniqueFoodName)
      );
      expect(claimNotifs).toHaveLength(1);
      expect(claimNotifs[0].title).toBe('Donation Reserved');
      expect(claimNotifs[0].message).toContain(winnerOrg);
      expect(claimNotifs[0].message).not.toContain(loserOrg);

      // Verify zero uncaught browser errors across all three sessions
      expect(pageErrorsRest, `Restaurant page errors: ${pageErrorsRest.map(e => e.message).join(', ')}`).toHaveLength(0);
      expect(pageErrorsA, `Shelter A page errors: ${pageErrorsA.map(e => e.message).join(', ')}`).toHaveLength(0);
      expect(pageErrorsB, `Shelter B page errors: ${pageErrorsB.map(e => e.message).join(', ')}`).toHaveLength(0);

    } finally {
      await restaurantContext.close();
      await shelterAContext.close();
      await shelterBContext.close();
    }
  });

});
