import { test, expect } from '@playwright/test';
import { execFileSync } from 'child_process';

/**
 * Helper to generate unique disposable emails.
 */
const generateUniqueEmail = (prefix = 'exp') => {
  const timestamp = Date.now();
  const randomSuffix = Math.floor(Math.random() * 100000);
  return `e2e_${prefix}_${timestamp}_${randomSuffix}@mealmitra.local`;
};

/**
 * Helper to generate unique food item names.
 */
const generateUniqueFoodName = (prefix = 'ExpiryFood') => {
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

/**
 * Safely updates the expiresAt timestamp of a single specific donation
 * to a past ISO datetime in the isolated mealmitra_e2e MongoDB database.
 */
const expireDonationInDb = (donationId) => {
  const pastIso = new Date(Date.now() - 3600 * 1000).toISOString().replace('.000Z', 'Z');
  const pythonScript = `
import pymongo
client = pymongo.MongoClient('mongodb://127.0.0.1:27017')
db = client['mealmitra_e2e']
res = db['donations'].update_one({'id': '${donationId}'}, {'$set': {'expiresAt': '${pastIso}'}})
if res.modified_count != 1:
    raise RuntimeError(f'Failed to expire donation ${donationId} in mealmitra_e2e')
`;
  execFileSync('python', ['-c', pythonScript], { stdio: 'pipe' });
};

test.describe('Phase 7.5.5.7 — Donation Expiry Validation E2E Tests', () => {

  test('Test 1 — Reject invalid expiry during donation creation', async ({ page }) => {
    test.setTimeout(60000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_val');
    const uniqueFoodName = generateUniqueFoodName('PastExpiry');

    // 1. Register restaurant and configure location
    await registerUser(page, {
      role: 'restaurant',
      name: 'Chef Ananya Sharma',
      email: restEmail,
      org: 'Sharma Fine Dining',
      phone: '+91 98205 11223',
      address: '10 BKC Commercial Hub, Mumbai 400051',
      password
    });

    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    // 2. Navigate to donate page
    await page.goto('/restaurant/donate');
    await page.getByTestId('donate-food-name').fill(uniqueFoodName);
    await page.getByTestId('donate-quantity').fill('25');
    await page.getByTestId('donate-freshness-declaration').check();

    // 3. Set expiry to a date in the past
    const expiresInput = page.locator('input[name="expiresAt"]');
    await expiresInput.fill('2022-01-01T12:00');

    // 4. Attempt to submit invalid form
    await page.getByTestId('donate-submit').click();

    // 5. Verify client-side validation error is displayed and submission is blocked
    await expect(
      page.getByText(/expiry time must be later than (preparation|the current) time/i)
    ).toBeVisible({ timeout: 5000 });
    await expect(page).toHaveURL(/\/restaurant\/donate/);

    // 6. Test preparation time ordering: set preparedAt to future, and expiresAt before preparedAt
    const prepInput = page.locator('input[name="preparedAt"]');
    await prepInput.fill('2028-06-15T14:00');
    await expiresInput.fill('2028-06-15T12:00');

    await page.getByTestId('donate-submit').click();
    await expect(page.getByText(/expiry time must be later than preparation time/i)).toBeVisible({ timeout: 5000 });
    await expect(page).toHaveURL(/\/restaurant\/donate/);

    // 7. Verify backend API strictly rejects expired payload (HTTP 400 Bad Request)
    const token = await getIndexedDBToken(page);
    expect(token).toBeTruthy();

    const pastIso = new Date(Date.now() - 3600 * 1000).toISOString().replace('.000Z', 'Z');
    const prepIso = new Date(Date.now() - 7200 * 1000).toISOString().replace('.000Z', 'Z');

    const apiRejectRes = await page.request.post('http://127.0.0.1:8000/api/donations', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        foodName: uniqueFoodName,
        category: 'Cooked Meals',
        dietary: 'Vegetarian',
        quantity: 25,
        unit: 'meals',
        description: 'Testing expiry API validation',
        preparedAt: prepIso,
        expiresAt: pastIso,
        pickupAddress: '10 BKC Commercial Hub, Mumbai 400051',
        pickupLocation: { type: 'Point', coordinates: [72.868, 19.066] },
        freshnessDeclaration: true
      }
    });

    expect(apiRejectRes.status()).toBe(400);
    const apiError = await apiRejectRes.json();
    expect(apiError.detail).toMatch(/expiry time must be later than the current time/i);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test 2 — Expired donation cannot be claimed', async ({ page }) => {
    test.setTimeout(60000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_claim_exp');
    const shelterEmail = generateUniqueEmail('shel_claim_exp');
    const uniqueFoodName = generateUniqueFoodName('CannotClaimExp');

    // 1. Restaurant creates valid donation
    await registerUser(page, {
      role: 'restaurant',
      name: 'Chef Rajesh Khanna',
      email: restEmail,
      org: 'Khanna Banquet Kitchen',
      phone: '+91 98206 22334',
      address: '40 Worli Sea Face, Mumbai 400030',
      password
    });

    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    await page.goto('/restaurant/donate');
    await page.getByTestId('donate-food-name').fill(uniqueFoodName);
    await page.getByTestId('donate-quantity').fill('50');
    await page.getByTestId('donate-freshness-declaration').check();

    const createResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/donations') && res.request().method() === 'POST'
    );
    await page.getByTestId('donate-submit').click();
    const createRes = await createResponsePromise;
    expect(createRes.status()).toBe(201);
    const donationData = await createRes.json();
    const donationId = donationData.id;
    expect(donationId).toBeTruthy();

    await expect(page).toHaveURL(/\/restaurant\/donations/, { timeout: 15000 });

    // 2. Control-expire the donation in mealmitra_e2e database
    expireDonationInDb(donationId);

    // 3. Register a shelter account
    await registerUser(page, {
      role: 'shelter',
      name: 'Sister Mary Care',
      email: shelterEmail,
      org: 'Grace Shelter Home',
      phone: '+91 99307 88990',
      address: '12 Byculla East, Mumbai 400027',
      password
    });

    const shelterToken = await getIndexedDBToken(page);
    expect(shelterToken).toBeTruthy();

    // 4. Attempt to claim the expired donation via authenticated API
    const claimRes = await page.request.post(`http://127.0.0.1:8000/api/donations/${donationId}/claim`, {
      headers: { Authorization: `Bearer ${shelterToken}` },
      data: { pickupNotes: 'Attempting to claim expired food batch' }
    });

    // 5. Verify claim is strictly rejected with HTTP 409 Conflict
    expect(claimRes.status()).toBe(409);
    const claimErr = await claimRes.json();
    expect(claimErr.detail).toMatch(/expired and can no longer be claimed/i);

    // 6. Verify shelter cannot access pickup PIN for expired batch
    const pinRes = await page.request.get(`http://127.0.0.1:8000/api/donations/${donationId}/pin`, {
      headers: { Authorization: `Bearer ${shelterToken}` }
    });
    expect([400, 403, 404]).toContain(pinRes.status());

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test 3 — Future-expiry donation can be claimed', async ({ page }) => {
    test.setTimeout(60000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_claim_valid');
    const shelterEmail = generateUniqueEmail('shel_claim_valid');
    const uniqueFoodName = generateUniqueFoodName('ValidFutureExp');

    // 1. Restaurant creates valid donation with future expiry
    await registerUser(page, {
      role: 'restaurant',
      name: 'Chef Meera Rao',
      email: restEmail,
      org: 'Rao Heritage Kitchen',
      phone: '+91 98207 33445',
      address: '77 Bandra West, Mumbai 400050',
      password
    });

    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    await page.goto('/restaurant/donate');
    await page.getByTestId('donate-food-name').fill(uniqueFoodName);
    await page.getByTestId('donate-quantity').fill('35');
    await page.getByTestId('donate-freshness-declaration').check();

    const createResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/donations') && res.request().method() === 'POST'
    );
    await page.getByTestId('donate-submit').click();
    const createRes = await createResponsePromise;
    expect(createRes.status()).toBe(201);
    const donationData = await createRes.json();
    const donationId = donationData.id;

    await expect(page).toHaveURL(/\/restaurant\/donations/, { timeout: 15000 });

    // 2. Register shelter and navigate to browse
    await registerUser(page, {
      role: 'shelter',
      name: 'Arjun Nambiar',
      email: shelterEmail,
      org: 'Nambiar Relief Foundation',
      phone: '+91 99308 11223',
      address: '55 Sion West, Mumbai 400022',
      password
    });

    await page.goto('/shelter/browse');
    await page.getByTestId('browse-search-input').fill(uniqueFoodName);
    await expect(page.getByRole('heading', { name: uniqueFoodName })).toBeVisible({ timeout: 10000 });

    // 3. Claim donation through the UI
    await page.getByTestId('claim-donation-btn').click();
    await expect(page.getByTestId('claim-confirm-submit')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('claim-confirm-submit').click();

    // 4. Verify claim succeeds and pickup PIN is delivered
    await expect(page.getByTestId('pickup-pin-display')).toBeVisible({ timeout: 10000 });
    const pickupPin = (await page.getByTestId('pickup-pin-display').textContent()).trim();
    expect(pickupPin).toMatch(/^\d{4}$/);

    // 5. Verify PIN retrieval via authenticated API endpoint
    const shelterToken = await getIndexedDBToken(page);
    expect(shelterToken).toBeTruthy();

    const pinApiRes = await page.request.get(`http://127.0.0.1:8000/api/donations/${donationId}/pin`, {
      headers: { Authorization: `Bearer ${shelterToken}` }
    });
    expect(pinApiRes.status()).toBe(200);
    const pinData = await pinApiRes.json();
    expect(pinData.pickupPin).toBe(pickupPin);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

  test('Test 4 — Expired donation is not presented in available listings', async ({ page }) => {
    test.setTimeout(60000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const password = 'TestPass@123';
    const restEmail = generateUniqueEmail('rest_hide_exp');
    const shelterEmail = generateUniqueEmail('shel_hide_exp');
    const uniqueFoodName = generateUniqueFoodName('HiddenExpired');

    // 1. Restaurant creates donation
    await registerUser(page, {
      role: 'restaurant',
      name: 'Chef Tanvi Desai',
      email: restEmail,
      org: 'Desai Gourmet Caterers',
      phone: '+91 98208 44556',
      address: '18 Prabhadevi, Mumbai 400025',
      password
    });

    await page.goto('/restaurant/profile');
    await page.getByTestId('profile-save-location').click();
    await expect(page.getByText(/location saved successfully/i)).toBeVisible({ timeout: 10000 });

    await page.goto('/restaurant/donate');
    await page.getByTestId('donate-food-name').fill(uniqueFoodName);
    await page.getByTestId('donate-quantity').fill('20');
    await page.getByTestId('donate-freshness-declaration').check();

    const createResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/donations') && res.request().method() === 'POST'
    );
    await page.getByTestId('donate-submit').click();
    const createRes = await createResponsePromise;
    expect(createRes.status()).toBe(201);
    const donationData = await createRes.json();
    const donationId = donationData.id;

    await expect(page).toHaveURL(/\/restaurant\/donations/, { timeout: 15000 });

    // 2. Verify donation is in available list BEFORE expiration
    const beforeExpRes = await page.request.get(
      'http://127.0.0.1:8000/api/donations?status_filter=available'
    );
    expect(beforeExpRes.status()).toBe(200);
    const beforeList = await beforeExpRes.json();
    const foundBefore = beforeList.some((d) => d.id === donationId);
    expect(foundBefore, 'Donation must be present in available listings prior to expiry').toBe(true);

    // 3. Expire the donation in mealmitra_e2e database
    expireDonationInDb(donationId);

    // 4. Verify donation is EXCLUDED from available listings AFTER expiration in backend API
    const afterExpRes = await page.request.get(
      'http://127.0.0.1:8000/api/donations?status_filter=available'
    );
    expect(afterExpRes.status()).toBe(200);
    const afterList = await afterExpRes.json();
    const foundAfter = afterList.some((d) => d.id === donationId);
    expect(foundAfter, 'Expired donation must be excluded from available listings').toBe(false);

    // 5. Register shelter and verify expired donation is not visible in /shelter/browse
    await registerUser(page, {
      role: 'shelter',
      name: 'Sunil Gavaskar',
      email: shelterEmail,
      org: 'Gavaskar Community Kitchen',
      phone: '+91 99309 66778',
      address: '8 Shivaji Park, Dadar, Mumbai 400028',
      password
    });

    await page.goto('/shelter/browse');
    await page.getByTestId('browse-search-input').fill(uniqueFoodName);

    // 6. Assert expired donation is not visible and empty state is presented
    await expect(page.getByRole('heading', { name: uniqueFoodName })).not.toBeVisible({ timeout: 5000 });
    await expect(
      page.getByRole('heading', { name: /no surplus food found matching your criteria/i })
    ).toBeVisible({ timeout: 5000 });

    expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });

});
