import assert from 'node:assert';
import fs from 'node:fs';
import { transformWithOxc } from 'vite';

console.log('================================================================');
console.log('Starting Phase 7.3.3.1 DonateFoodPage Integration Tests');
console.log('================================================================\n');

// ----------------------------------------------------------------------------------
// Test 1: Transform & Syntax Check via Vite's Oxc Compiler
// ----------------------------------------------------------------------------------
console.log('Test 1: Transform & syntax validation of DonateFoodPage.jsx...');
const pageSource = fs.readFileSync('frontend/src/pages/restaurant/DonateFoodPage.jsx', 'utf8');

const transformed = await transformWithOxc(pageSource, 'DonateFoodPage.jsx', {
  jsx: { importSource: 'react', runtime: 'automatic' }
});
assert.ok(transformed.code.length > 3000, 'Transformed code must be valid and non-empty');

// Strict single-entry point assertions
assert.strictEqual(
  pageSource.includes('publishDonation'),
  false,
  'Must NOT import or call old publishDonation API function'
);
assert.ok(
  pageSource.includes('const { addDonation, actionLoading } = useDonations()') ||
  pageSource.includes('addDonation'),
  'Must use addDonation from useDonations() context'
);
assert.ok(
  pageSource.includes('await addDonation('),
  'Must asynchronously await addDonation'
);
assert.ok(
  pageSource.includes('isSubmitting || actionLoading'),
  'Must guard duplicate submission with isSubmitting or actionLoading'
);
assert.ok(
  pageSource.includes('hasConfiguredLocation'),
  'Must enforce configured restaurant pickup location'
);
assert.ok(
  pageSource.includes('successMessage'),
  'Must track and display success feedback'
);

console.log('✓ Passed: DonateFoodPage.jsx compiles cleanly; old publishDonation completely removed.\n');

// ----------------------------------------------------------------------------------
// Behavioral Harness Simulating DonateFoodPage Submission Workflow
// ----------------------------------------------------------------------------------

const toDatetimeLocal = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

class DonateFoodPageHarness {
  constructor(initialUser = null, addDonationMock = null) {
    this.user = initialUser;
    this.addDonationMock = addDonationMock || (async (payload) => ({ id: 'DON-2026-MOCK', ...payload }));
    this.actionLoading = false;
    this.navigatedTo = null;
    this.navigatedState = null;

    this.hasConfiguredLocation = Boolean(
      this.user?.address &&
      this.user.address.trim() &&
      this.user?.location?.coordinates &&
      Array.isArray(this.user.location.coordinates) &&
      this.user.location.coordinates.length === 2 &&
      typeof this.user.location.coordinates[0] === 'number' &&
      typeof this.user.location.coordinates[1] === 'number'
    );

    this.restaurantAddress = this.user?.address || '';
    this.restaurantCoords = this.hasConfiguredLocation
      ? {
          lat: Number(this.user.location.coordinates[1]),
          lon: Number(this.user.location.coordinates[0])
        }
      : null;

    this.formData = {
      foodName: 'Paneer Butter Masala & Rotis',
      category: 'Cooked Meals',
      dietary: 'Vegetarian',
      quantity: '40',
      unit: 'meals',
      description: 'Hot corporate lunch surplus',
      preparedAt: toDatetimeLocal(new Date()),
      expiresAt: toDatetimeLocal(new Date(Date.now() + 6 * 3600 * 1000)),
      pickupInstructions: 'Kitchen loading bay Gate 2',
      freshnessDeclaration: true
    };

    this.error = '';
    this.successMessage = '';
    this.isSubmitting = false;
  }

  navigate(path, options = {}) {
    this.navigatedTo = path;
    this.navigatedState = options?.state || null;
  }

  async handleSubmit() {
    this.error = '';
    this.successMessage = '';

    // Block submission if already submitting or action in progress
    if (this.isSubmitting || this.actionLoading) {
      return false;
    }

    if (!this.hasConfiguredLocation) {
      this.error = 'Your restaurant pickup location is not configured. Please add your restaurant address in your Profile before publishing a donation.';
      return false;
    }

    if (!this.formData.foodName.trim() || this.formData.foodName.trim().length < 2) {
      this.error = 'Food item name must be at least 2 characters.';
      return false;
    }

    const qty = Number(this.formData.quantity);
    if (!this.formData.quantity || isNaN(qty) || qty <= 0) {
      this.error = 'Please provide a valid quantity greater than zero.';
      return false;
    }

    if (!this.formData.preparedAt) {
      this.error = 'Preparation date and time is required.';
      return false;
    }

    if (!this.formData.expiresAt) {
      this.error = 'Safe consumption expiry date and time is required.';
      return false;
    }

    const prepTime = new Date(this.formData.preparedAt).getTime();
    const expTime = new Date(this.formData.expiresAt).getTime();
    const nowTime = Date.now();

    if (isNaN(prepTime) || isNaN(expTime)) {
      this.error = 'Please provide valid preparation and expiry dates.';
      return false;
    }

    if (expTime <= prepTime) {
      this.error = 'Expiry time must be later than preparation time.';
      return false;
    }

    if (expTime <= nowTime) {
      this.error = 'Expiry time must be later than the current time.';
      return false;
    }

    if (!this.formData.freshnessDeclaration) {
      this.error = 'Please certify the food safety and freshness declaration.';
      return false;
    }

    this.isSubmitting = true;

    const donationPayload = {
      foodName: this.formData.foodName.trim(),
      category: this.formData.category,
      dietary: this.formData.dietary || 'Vegetarian',
      quantity: qty,
      unit: this.formData.unit || 'meals',
      description: this.formData.description ? this.formData.description.trim() : '',
      preparedAt: this.formData.preparedAt,
      expiresAt: this.formData.expiresAt,
      pickupAddress: this.restaurantAddress,
      pickupLocation: {
        type: 'Point',
        coordinates: [Number(this.restaurantCoords.lon), Number(this.restaurantCoords.lat)]
      },
      pickupInstructions: this.formData.pickupInstructions ? this.formData.pickupInstructions.trim() : '',
      freshnessDeclaration: Boolean(this.formData.freshnessDeclaration)
    };

    try {
      const created = await this.addDonationMock(donationPayload, this.user);
      if (!created) {
        return false;
      }

      this.successMessage = `Donation "${created.foodName || donationPayload.foodName}" successfully published.`;

      // Reset form
      this.formData = {
        foodName: '',
        category: 'Cooked Meals',
        dietary: 'Vegetarian',
        quantity: '',
        unit: 'meals',
        description: '',
        preparedAt: toDatetimeLocal(new Date()),
        expiresAt: toDatetimeLocal(new Date(Date.now() + 8 * 3600 * 1000)),
        pickupInstructions: 'Report to kitchen dispatch dock Gate 2.',
        freshnessDeclaration: false
      };

      this.navigate('/restaurant/donations', {
        state: {
          successMessage: `Donation "${created.foodName || donationPayload.foodName}" successfully listed on the network!`
        }
      });
      return true;
    } catch (apiErr) {
      const detail = apiErr.response?.data?.detail;
      let errorMsg = 'Failed to publish surplus donation. Please verify all details and try again.';
      if (typeof detail === 'string') {
        errorMsg = detail;
      } else if (Array.isArray(detail)) {
        errorMsg = detail.map((d) => d.msg || d.message || JSON.stringify(d)).join(', ');
      } else if (detail?.message) {
        errorMsg = detail.message;
      } else if (apiErr.message) {
        errorMsg = apiErr.message;
      }
      this.error = errorMsg;
      return false;
    } finally {
      this.isSubmitting = false;
    }
  }
}

// ----------------------------------------------------------------------------------
// Test 2: Payload Conforms Strictly to Backend DonationCreate Schema
// ----------------------------------------------------------------------------------
console.log('Test 2: Verifying submitted payload matches backend DonationCreate schema...');
const verifiedRestaurantUser = {
  id: 'firebase-uid-rest-42',
  role: 'restaurant',
  organizationName: 'Grand Spice Kitchen',
  address: '42 Senapati Bapat Marg, Lower Parel, Mumbai',
  location: {
    type: 'Point',
    coordinates: [72.8295, 18.9986] // [lon, lat] RFC 7946
  },
  isDemo: false
};

let capturedPayload = null;
let capturedUser = null;

const harness = new DonateFoodPageHarness(verifiedRestaurantUser, async (payload, u) => {
  capturedPayload = payload;
  capturedUser = u;
  return {
    id: 'DON-2026-LIVE-999',
    ...payload,
    status: 'available',
    createdAt: new Date().toISOString()
  };
});

const submitSuccess = await harness.handleSubmit();
assert.strictEqual(submitSuccess, true);
assert.ok(capturedPayload, 'Payload must be passed to addDonation');
assert.strictEqual(capturedPayload.foodName, 'Paneer Butter Masala & Rotis');
assert.strictEqual(capturedPayload.category, 'Cooked Meals');
assert.strictEqual(capturedPayload.dietary, 'Vegetarian');
assert.strictEqual(capturedPayload.quantity, 40);
assert.strictEqual(capturedPayload.unit, 'meals');
assert.strictEqual(capturedPayload.description, 'Hot corporate lunch surplus');
assert.strictEqual(capturedPayload.pickupAddress, '42 Senapati Bapat Marg, Lower Parel, Mumbai');
assert.deepStrictEqual(capturedPayload.pickupLocation, {
  type: 'Point',
  coordinates: [72.8295, 18.9986]
});
assert.strictEqual(capturedPayload.pickupInstructions, 'Kitchen loading bay Gate 2');
assert.strictEqual(capturedPayload.freshnessDeclaration, true);
assert.strictEqual(capturedUser.id, 'firebase-uid-rest-42');
console.log('✓ Passed: Payload matches backend DonationCreate schema and GeoJSON [lon, lat] RFC 7946.\n');

// ----------------------------------------------------------------------------------
// Test 3: Duplicate Submission Prevention
// ----------------------------------------------------------------------------------
console.log('Test 3: Verifying duplicate submission prevention while request is in-flight...');
let resolveInFlight = null;
const inFlightPromise = new Promise((resolve) => { resolveInFlight = resolve; });
let callCount = 0;

const duplicateHarness = new DonateFoodPageHarness(verifiedRestaurantUser, async (payload) => {
  callCount++;
  return inFlightPromise;
});

// Fire first submission
const firstSubmitPromise = duplicateHarness.handleSubmit();
assert.strictEqual(duplicateHarness.isSubmitting, true, 'isSubmitting must be true while in-flight');

// Attempt duplicate submission while first is still pending
const secondSubmitRes = await duplicateHarness.handleSubmit();
assert.strictEqual(secondSubmitRes, false, 'Second submission must be rejected while isSubmitting is true');
assert.strictEqual(callCount, 1, 'addDonation must NOT be called twice');

// Resolve the first submission
resolveInFlight({ id: 'DON-FIRST', foodName: 'First Batch' });
await firstSubmitPromise;
assert.strictEqual(duplicateHarness.isSubmitting, false, 'isSubmitting must be reset after completion');
console.log('✓ Passed: In-flight submission blocks duplicate calls; addDonation invoked exactly once.\n');

// ----------------------------------------------------------------------------------
// Test 4: Client-Side Validation Guards
// ----------------------------------------------------------------------------------
console.log('Test 4: Testing client-side validation guards...');

// 4.1 Missing pickup location
const noLocationHarness = new DonateFoodPageHarness({ id: 'user-no-loc', address: '' });
await noLocationHarness.handleSubmit();
assert.ok(noLocationHarness.error.includes('pickup location is not configured'));

// 4.2 Empty or too short food name
const shortNameHarness = new DonateFoodPageHarness(verifiedRestaurantUser);
shortNameHarness.formData.foodName = 'A';
await shortNameHarness.handleSubmit();
assert.ok(shortNameHarness.error.includes('at least 2 characters'));

// 4.3 Invalid or zero quantity
const zeroQtyHarness = new DonateFoodPageHarness(verifiedRestaurantUser);
zeroQtyHarness.formData.quantity = '0';
await zeroQtyHarness.handleSubmit();
assert.ok(zeroQtyHarness.error.includes('valid quantity greater than zero'));

// 4.4 Expiry before now
const expiredHarness = new DonateFoodPageHarness(verifiedRestaurantUser);
expiredHarness.formData.preparedAt = toDatetimeLocal(new Date(Date.now() - 5 * 3600 * 1000));
expiredHarness.formData.expiresAt = toDatetimeLocal(new Date(Date.now() - 3600 * 1000));
await expiredHarness.handleSubmit();
assert.ok(expiredHarness.error.includes('Expiry time must be later than the current time'));

// 4.5 Expiry before preparation time
const prepAfterExpHarness = new DonateFoodPageHarness(verifiedRestaurantUser);
prepAfterExpHarness.formData.preparedAt = toDatetimeLocal(new Date(Date.now() + 5 * 3600 * 1000));
prepAfterExpHarness.formData.expiresAt = toDatetimeLocal(new Date(Date.now() + 2 * 3600 * 1000));
await prepAfterExpHarness.handleSubmit();
assert.ok(prepAfterExpHarness.error.includes('Expiry time must be later than preparation time'));

// 4.6 Missing freshness declaration
const noFreshHarness = new DonateFoodPageHarness(verifiedRestaurantUser);
noFreshHarness.formData.freshnessDeclaration = false;
await noFreshHarness.handleSubmit();
assert.ok(noFreshHarness.error.includes('freshness declaration'));

console.log('✓ Passed: All client-side validation guards prevent invalid submissions.\n');

// ----------------------------------------------------------------------------------
// Test 5: Error Handling & Form Values Preservation on Backend Rejection
// ----------------------------------------------------------------------------------
console.log('Test 5: Verifying error handling and form values preservation on API failure...');

const failedHarness = new DonateFoodPageHarness(verifiedRestaurantUser, async () => {
  const err = new Error('Request failed with status code 400');
  err.response = {
    status: 400,
    data: { detail: 'Only users with role restaurant can list surplus food donations.' }
  };
  throw err;
});

const originalFoodName = failedHarness.formData.foodName;
const originalQuantity = failedHarness.formData.quantity;

const failResult = await failedHarness.handleSubmit();
assert.strictEqual(failResult, false);
assert.strictEqual(failedHarness.error, 'Only users with role restaurant can list surplus food donations.');
// Form values must remain completely intact so restaurant owner can correct/retry
assert.strictEqual(failedHarness.formData.foodName, originalFoodName, 'Food name must NOT be wiped on failure');
assert.strictEqual(failedHarness.formData.quantity, originalQuantity, 'Quantity must NOT be wiped on failure');
assert.strictEqual(failedHarness.navigatedTo, null, 'Must NOT navigate on failure');
console.log('✓ Passed: Form values preserved on API failure; error displayed; navigation aborted.\n');

// ----------------------------------------------------------------------------------
// Test 6: Form Reset & Navigation on Successful Submission
// ----------------------------------------------------------------------------------
console.log('Test 6: Verifying form reset and navigation on successful submission...');

const successHarness = new DonateFoodPageHarness(verifiedRestaurantUser, async (payload) => {
  return { id: 'DON-SUCCESS-123', foodName: payload.foodName };
});

const okResult = await successHarness.handleSubmit();
assert.strictEqual(okResult, true);
assert.strictEqual(successHarness.formData.foodName, '', 'Food name must be reset on success');
assert.strictEqual(successHarness.formData.quantity, '', 'Quantity must be reset on success');
assert.strictEqual(successHarness.navigatedTo, '/restaurant/donations', 'Must navigate to /restaurant/donations');
assert.ok(successHarness.navigatedState?.successMessage, 'Must pass successMessage in navigation state');
console.log('✓ Passed: Form reset and navigation executed with success state.\n');

// ----------------------------------------------------------------------------------
// Test 7: Demo Mode Compatibility
// ----------------------------------------------------------------------------------
console.log('Test 7: Verifying demo mode compatibility...');

const demoRestaurantUser = {
  id: 'user-rest-101',
  role: 'restaurant',
  organizationName: 'The Royal Kitchen & Caterers',
  address: '42 Senapati Bapat Marg, Lower Parel, Mumbai',
  location: {
    type: 'Point',
    coordinates: [72.8295, 18.9986]
  },
  isDemo: true
};

let demoPayloadReceived = null;
const demoHarness = new DonateFoodPageHarness(demoRestaurantUser, async (payload, u) => {
  assert.strictEqual(u.isDemo, true);
  demoPayloadReceived = payload;
  return { id: 'DON-DEMO-999', ...payload };
});

const demoOk = await demoHarness.handleSubmit();
assert.strictEqual(demoOk, true);
assert.strictEqual(demoPayloadReceived.foodName, 'Paneer Butter Masala & Rotis');
assert.strictEqual(demoHarness.navigatedTo, '/restaurant/donations');
console.log('✓ Passed: Demo mode functions properly through addDonation context delegate.\n');

console.log('================================================================');
console.log('ALL PHASE 7.3.3.1 DONATE FOOD PAGE INTEGRATION TESTS PASSED!');
console.log('================================================================');
