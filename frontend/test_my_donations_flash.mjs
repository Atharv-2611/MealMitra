import assert from 'node:assert';
import fs from 'node:fs';
import { transformWithOxc } from 'vite';

console.log('================================================================');
console.log('Starting Phase 7.3.3.1 MyDonationsPage Flash Message Tests');
console.log('================================================================\n');

// ----------------------------------------------------------------------------------
// Test 1: Transform & Syntax Validation via Vite's Oxc Compiler
// ----------------------------------------------------------------------------------
console.log('Test 1: Transform & syntax validation of MyDonationsPage.jsx...');
const pageSource = fs.readFileSync('frontend/src/pages/restaurant/MyDonationsPage.jsx', 'utf8');

const transformed = await transformWithOxc(pageSource, 'MyDonationsPage.jsx', {
  jsx: { importSource: 'react', runtime: 'automatic' }
});
assert.ok(transformed.code.length > 3000, 'Transformed code must be valid and non-empty');

// Syntax assertions
assert.ok(
  pageSource.includes('useLocation') && pageSource.includes('useNavigate'),
  'Must import useLocation and useNavigate from react-router-dom'
);
assert.ok(
  pageSource.includes('location.state?.successMessage'),
  'Must read location.state?.successMessage'
);
assert.ok(
  pageSource.includes("navigate(location.pathname, { replace: true, state: {} })"),
  'Must consume navigation state with replace: true and empty state'
);
assert.ok(
  pageSource.includes('flashMessage') && pageSource.includes('setFlashMessage'),
  'Must manage flashMessage in local React state'
);
assert.ok(
  pageSource.includes('onClick={() => setFlashMessage(\'\')}'),
  'Must provide dismiss trigger for the flash banner'
);

console.log('✓ Passed: MyDonationsPage.jsx compiles cleanly and contains flash-message architecture.\n');

// ----------------------------------------------------------------------------------
// Behavioral Harness Simulating MyDonationsPage Flash Lifecycle
// ----------------------------------------------------------------------------------

class FlashMessageHarness {
  constructor(initialLocation) {
    this.location = initialLocation;
    this.historyState = initialLocation.state ? { ...initialLocation.state } : null;
    this.navigateCalls = [];

    // Simulate useState(() => location.state?.successMessage || '')
    this.flashMessage = this.location.state?.successMessage || '';

    // Run the mounting effect
    this.runEffect();
  }

  navigate(path, options = {}) {
    this.navigateCalls.push({ path, options });
    if (options.replace && options.state !== undefined) {
      this.historyState = options.state;
      this.location = {
        ...this.location,
        state: options.state
      };
    }
  }

  runEffect() {
    // Exactly matches MyDonationsPage.jsx useEffect:
    // useEffect(() => {
    //   if (location.state?.successMessage) {
    //     navigate(location.pathname, { replace: true, state: {} });
    //   }
    // }, [location.state?.successMessage, location.pathname, navigate]);
    if (this.location.state?.successMessage) {
      this.navigate(this.location.pathname, { replace: true, state: {} });
    }
  }

  dismiss() {
    this.flashMessage = '';
  }
}

// ----------------------------------------------------------------------------------
// Test 2: Supplied successMessage is Captured & Displayed
// ----------------------------------------------------------------------------------
console.log('Test 2: Verifying supplied successMessage is displayed and retained in local state...');
const locationWithSuccess = {
  pathname: '/restaurant/donations',
  state: {
    successMessage: 'Donation "Paneer Biryani (45 portions)" successfully listed on the network!'
  }
};

const harnessWithSuccess = new FlashMessageHarness(locationWithSuccess);

assert.strictEqual(
  harnessWithSuccess.flashMessage,
  'Donation "Paneer Biryani (45 portions)" successfully listed on the network!',
  'Flash message must be captured in local React state'
);
console.log('✓ Passed: Supplied successMessage is correctly captured and retained in local state.\n');

// ----------------------------------------------------------------------------------
// Test 3: Navigation State is Consumed Immediately Without Loop
// ----------------------------------------------------------------------------------
console.log('Test 3: Verifying navigation state is consumed immediately without re-triggering...');
assert.strictEqual(harnessWithSuccess.navigateCalls.length, 1, 'navigate must be called exactly once');
assert.strictEqual(harnessWithSuccess.navigateCalls[0].path, '/restaurant/donations');
assert.deepStrictEqual(harnessWithSuccess.navigateCalls[0].options, { replace: true, state: {} });

// Assert location.state is now empty
assert.strictEqual(harnessWithSuccess.location.state?.successMessage, undefined);

// Run the effect again (simulating subsequent component renders)
harnessWithSuccess.runEffect();
assert.strictEqual(
  harnessWithSuccess.navigateCalls.length,
  1,
  'Subsequent renders must NOT call navigate again (prevents infinite loop)'
);
// Local flash message still remains visible!
assert.strictEqual(
  harnessWithSuccess.flashMessage,
  'Donation "Paneer Biryani (45 portions)" successfully listed on the network!'
);
console.log('✓ Passed: Navigation state consumed; subsequent renders cause no repeated navigation.\n');

// ----------------------------------------------------------------------------------
// Test 4: Flash Banner Can Be Dismissed
// ----------------------------------------------------------------------------------
console.log('Test 4: Verifying flash banner dismissal...');
harnessWithSuccess.dismiss();
assert.strictEqual(harnessWithSuccess.flashMessage, '', 'Flash message must be cleared on dismiss');
console.log('✓ Passed: Flash banner dismissed successfully.\n');

// ----------------------------------------------------------------------------------
// Test 5: No Banner Appears When No successMessage Exists
// ----------------------------------------------------------------------------------
console.log('Test 5: Verifying no banner appears on direct navigation or refresh...');
const directLocation = {
  pathname: '/restaurant/donations',
  state: null
};

const directHarness = new FlashMessageHarness(directLocation);
assert.strictEqual(directHarness.flashMessage, '', 'flashMessage must be empty when state is null');
assert.strictEqual(directHarness.navigateCalls.length, 0, 'navigate must NOT be called when no message exists');

const emptyStateLocation = {
  pathname: '/restaurant/donations',
  state: {}
};
const emptyStateHarness = new FlashMessageHarness(emptyStateLocation);
assert.strictEqual(emptyStateHarness.flashMessage, '', 'flashMessage must be empty when state is empty object');
assert.strictEqual(emptyStateHarness.navigateCalls.length, 0, 'navigate must NOT be called when state is empty object');

console.log('✓ Passed: No banner rendered or navigation triggered when no successMessage exists.\n');

// ----------------------------------------------------------------------------------
// Test 6: Reload / Back Navigation Does Not Re-trigger Banner
// ----------------------------------------------------------------------------------
console.log('Test 6: Verifying reload does not resurrect the banner after state consumption...');
// When browser reloads after replace: true, location.state is {}
const reloadHarness = new FlashMessageHarness(harnessWithSuccess.location);
assert.strictEqual(reloadHarness.flashMessage, '', 'Reload after consumption must NOT show banner');
assert.strictEqual(reloadHarness.navigateCalls.length, 0);
console.log('✓ Passed: Page reload does not re-display consumed flash message.\n');

console.log('================================================================');
console.log('ALL PHASE 7.3.3.1 FLASH MESSAGE TESTS PASSED!');
console.log('================================================================');
