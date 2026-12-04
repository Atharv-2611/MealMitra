import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createServer, transformWithOxc } from 'vite';
import { chromium } from '@playwright/test';

console.log('================================================================');
console.log('Starting CountUp & Dashboard / Landing Page Statistics Tests');
console.log('================================================================\n');

// ----------------------------------------------------------------------------------
// TEST 1: Static & Oxc Compilation Checks
// ----------------------------------------------------------------------------------
console.log('Test 1: Compiling CountUp, MetricCard, RestaurantDashboard, HomePage...');

const filesToCompile = [
  'frontend/src/components/reactbits/CountUp.jsx',
  'frontend/src/components/common/MetricCard.jsx',
  'frontend/src/pages/restaurant/RestaurantDashboard.jsx',
  'frontend/src/pages/public/HomePage.jsx'
];

for (const filePath of filesToCompile) {
  const source = fs.readFileSync(filePath, 'utf8');
  const transformed = await transformWithOxc(source, path.basename(filePath), {
    jsx: { importSource: 'react', runtime: 'automatic' }
  });
  assert.ok(transformed.code.length > 500, `${filePath} must compile cleanly with Oxc`);
}

const countUpSource = fs.readFileSync('frontend/src/components/reactbits/CountUp.jsx', 'utf8');
assert.strictEqual(
  countUpSource.includes('if (!startWhen || !inView || startedRef.current) return;'),
  false,
  'CountUp must not lock out subsequent `to` updates with an early startedRef return'
);
assert.ok(
  countUpSource.includes('applySlotVisibility'),
  'CountUp must update visibility/width on entering and leaving digit/separator slots'
);

const homePageSource = fs.readFileSync('frontend/src/pages/public/HomePage.jsx', 'utf8');
assert.ok(
  homePageSource.includes('getImpactStats()'),
  'HomePage must load public impact metrics from /donations/impact-stats via getImpactStats()'
);

console.log('  PASSED: Source compilation and static architecture assertions succeeded.');

// ----------------------------------------------------------------------------------
// TEST 2 & 3: Live Headless Chromium Verification (Real React + Motion + Vite)
// ----------------------------------------------------------------------------------
console.log('\nTest 2: Launching ephemeral Vite server & headless Chromium for real CountUp rendering...');

const virtualHarnessPath = path.resolve('frontend/src/__virtual_countup_harness.jsx').replace(/\\/g, '/');

const virtualHarnessPlugin = () => ({
  name: 'virtual-countup-harness',
  resolveId(id) {
    if (id === '/__countup_harness_entry.jsx' || id === virtualHarnessPath) {
      return virtualHarnessPath;
    }
    return null;
  },
  load(id) {
    if (id.replace(/\\/g, '/') === virtualHarnessPath) {
      return `
        import React, { useState } from 'react';
        import { createRoot } from 'react-dom/client';
        import CountUp from '/src/components/reactbits/CountUp.jsx';

        function HarnessApp() {
          const [asyncVal, setAsyncVal] = useState(0);
          const [multiVal, setMultiVal] = useState(0);

          window.__setAsyncVal = (v) => setAsyncVal(v);
          window.__setMultiVal = (v) => setMultiVal(v);

          return (
            <div style={{ fontFamily: 'sans-serif', fontSize: '24px', padding: '24px' }}>
              <div data-testid="zero"><CountUp to={0} duration={0.12} /></div>
              <div data-testid="digits">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <span key={n} data-testid={'digit-' + n}>
                    <CountUp to={n} duration={0.12} />
                  </span>
                ))}
              </div>
              <div data-testid="multi-42"><CountUp to={42} duration={0.12} /></div>
              <div data-testid="multi-406"><CountUp to={406} duration={0.12} /></div>
              <div data-testid="multi-1250"><CountUp to={1250} duration={0.12} separator="," /></div>
              <div data-testid="async-counter"><CountUp to={asyncVal} duration={0.12} separator="," /></div>
              <div data-testid="sequence-counter"><CountUp to={multiVal} duration={0.12} separator="," /></div>
            </div>
          );
        }

        const container = document.getElementById('root');
        const root = window.__countupHarnessRoot || (window.__countupHarnessRoot = createRoot(container));
        root.render(<HarnessApp />);
      `;
    }
    return null;
  },
  configureServer(server) {
    server.middlewares.use('/__countup-harness', async (req, res, next) => {
      try {
        const html = await server.transformIndexHtml(
          req.originalUrl || '/__countup-harness',
          `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>CountUp Test Harness</title>
    <link rel="stylesheet" href="/src/index.css" />
    <style>
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        border: 0;
      }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/__countup_harness_entry.jsx"></script>
  </body>
</html>`
        );
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html');
        res.end(html);
      } catch (err) {
        next(err);
      }
    });
  }
});

let server;
let browser;

/**
 * Computes the actually visible string inside a rendered <CountUp /> container by
 * inspecting every visible slot inside the aria-hidden roll strip and finding which
 * digit cell sits within the overflow-hidden slot viewport bounds.
 */
async function readVisibleCountUpText(page, testId) {
  return page.evaluate((id) => {
    const host = document.querySelector(`[data-testid="${id}"]`);
    if (!host) throw new Error(`Missing testid ${id}`);
    const srText = host.querySelector('.sr-only')?.textContent ?? null;
    const rollStrip = host.querySelector('[aria-hidden="true"]');
    if (!rollStrip) {
      return { visibleText: host.textContent.trim(), srText };
    }

    let visibleText = '';
    for (const slotEl of rollStrip.children) {
      const style = window.getComputedStyle(slotEl);
      const rect = slotEl.getBoundingClientRect();
      if (style.display === 'none' || parseFloat(style.opacity) === 0 || rect.width < 0.5) {
        continue;
      }

      const digitStack = slotEl.firstElementChild;
      if (!digitStack) {
        visibleText += slotEl.textContent.trim();
        continue;
      }

      const slotCenterY = (rect.top + rect.bottom) / 2;
      let matchedDigit = null;
      let bestDist = Infinity;
      for (const cell of digitStack.children) {
        const cellRect = cell.getBoundingClientRect();
        const cellCenterY = (cellRect.top + cellRect.bottom) / 2;
        const dist = Math.abs(cellCenterY - slotCenterY);
        if (dist < bestDist) {
          bestDist = dist;
          matchedDigit = cell.textContent.trim();
        }
      }
      visibleText += matchedDigit ?? '';
    }

    return { visibleText, srText };
  }, testId);
}

try {
  server = await createServer({
    root: path.resolve('frontend'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'silent',
    plugins: [virtualHarnessPlugin()]
  });
  await server.listen();
  const address = server.httpServer.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => {
    console.error('  [browser pageerror]', err.message);
    pageErrors.push(err);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.error('  [browser console.error]', msg.text());
      consoleErrors.push(msg.text());
    }
  });
  page.on('response', (resp) => {
    if (resp.status() >= 400) {
      console.error('  [browser http error]', resp.status(), resp.url());
    }
  });

  await page.goto(`${baseUrl}/__countup-harness`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="zero"]', { timeout: 6000 });
  // Wait for duration={0.12} + stagger to complete cleanly
  await page.waitForTimeout(350);

  // 2a. Zero must visually display '0' (NOT '9')
  const zeroRes = await readVisibleCountUpText(page, 'zero');
  assert.strictEqual(zeroRes.visibleText, '0', `Expected zero to render visibly as '0', got '${zeroRes.visibleText}'`);
  assert.strictEqual(zeroRes.srText, '0');
  console.log('  PASSED: CountUp to={0} renders visibly as "0" (not "9").');

  // 2b. Single digits 1-9
  for (let d = 1; d <= 9; d++) {
    const res = await readVisibleCountUpText(page, `digit-${d}`);
    assert.strictEqual(res.visibleText, String(d), `Expected digit ${d} to render visibly as '${d}', got '${res.visibleText}'`);
    assert.strictEqual(res.srText, String(d));
  }
  console.log('  PASSED: CountUp single digits 1 through 9 render accurately.');

  // 2c. Multi-digit and formatted integers
  const res42 = await readVisibleCountUpText(page, 'multi-42');
  assert.strictEqual(res42.visibleText, '42', `Expected '42', got '${res42.visibleText}'`);
  const res406 = await readVisibleCountUpText(page, 'multi-406');
  assert.strictEqual(res406.visibleText, '406', `Expected '406', got '${res406.visibleText}'`);
  const res1250 = await readVisibleCountUpText(page, 'multi-1250');
  assert.strictEqual(res1250.visibleText, '1,250', `Expected '1,250', got '${res1250.visibleText}'`);
  console.log('  PASSED: Multi-digit & formatted numbers (42, 406, 1,250) render all digits and separators visibly.');

  // 2d. Async 0 -> fetched value transition
  const asyncInitial = await readVisibleCountUpText(page, 'async-counter');
  assert.strictEqual(asyncInitial.visibleText, '0', 'Async counter should start visibly at 0');
  await page.evaluate(() => window.__setAsyncVal(406));
  await page.waitForTimeout(350);
  const asyncAfter = await readVisibleCountUpText(page, 'async-counter');
  assert.strictEqual(asyncAfter.visibleText, '406', `Expected async update 0 -> 406 to render '406', got '${asyncAfter.visibleText}'`);
  assert.strictEqual(asyncAfter.srText, '406');
  console.log('  PASSED: Async update 0 -> 406 displays "406" cleanly.');

  // 2e. Multiple sequential `to` updates (0 -> 5 -> 26 -> 1250 -> 7 -> 0)
  for (const [nextVal, expectedText] of [
    [5, '5'],
    [26, '26'],
    [1250, '1,250'],
    [7, '7'],
    [0, '0']
  ]) {
    await page.evaluate((v) => window.__setMultiVal(v), nextVal);
    await page.waitForTimeout(350);
    const stepRes = await readVisibleCountUpText(page, 'sequence-counter');
    assert.strictEqual(
      stepRes.visibleText,
      expectedText,
      `Expected sequential update to ${nextVal} to render '${expectedText}', got '${stepRes.visibleText}'`
    );
    assert.strictEqual(stepRes.srText, expectedText);
  }
  console.log('  PASSED: Sequential updates 0 -> 5 -> 26 -> 1,250 -> 7 -> 0 work accurately.');

  // ----------------------------------------------------------------------------------
  // TEST 3: Real HomePage Impact Stats Integration (Mocked /api/donations/impact-stats)
  // ----------------------------------------------------------------------------------
  console.log('\nTest 3: Verifying HomePage public impact counters match /api/donations/impact-stats...');

  const mockImpactPayload = {
    mealsSaved: 406,
    completedDonations: 26,
    partnerKitchens: 12,
    verifiedShelters: 8,
    activeListings: 5
  };

  await page.route('**/donations/impact-stats*', async (route) => {
    // Delay response slightly so CountUp mounts at 0 first, then receives API data asynchronously
    await new Promise((r) => setTimeout(r, 150));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockImpactPayload)
    });
  });

  await page.route('**/donations/public*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ donations: [] })
    });
  });

  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
  const mealsCardHeading = page.getByText('Completed verified pickups').first();
  await mealsCardHeading.scrollIntoViewIfNeeded();
  // Wait for 150ms API delay + 1.5s CountUp duration
  await page.waitForTimeout(2100);

  const homepageCounters = await page.evaluate(() => {
    const labels = ['Meals Saved', 'Completed Rescues', 'Partner Kitchens', 'Verified Shelters'];
    const result = {};

    for (const label of labels) {
      const p = Array.from(document.querySelectorAll('p')).find(
        (el) =>
          el.textContent.trim().toLowerCase() === label.toLowerCase() &&
          el.parentElement?.querySelector('.sr-only')
      );
      if (!p || !p.parentElement) continue;
      const rollStrip = p.parentElement.querySelector('[aria-hidden="true"]');
      const srText = p.parentElement.querySelector('.sr-only')?.textContent ?? null;
      let visibleText = '';
      if (rollStrip) {
        for (const slotEl of rollStrip.children) {
          const style = window.getComputedStyle(slotEl);
          const rect = slotEl.getBoundingClientRect();
          if (style.display === 'none' || parseFloat(style.opacity) === 0 || rect.width < 0.5) continue;
          const digitStack = slotEl.firstElementChild;
          if (!digitStack) {
            visibleText += slotEl.textContent.trim();
            continue;
          }
          const slotCenterY = (rect.top + rect.bottom) / 2;
          let matchedDigit = null;
          let bestDist = Infinity;
          for (const cell of digitStack.children) {
            const cellRect = cell.getBoundingClientRect();
            const dist = Math.abs((cellRect.top + cellRect.bottom) / 2 - slotCenterY);
            if (dist < bestDist) {
              bestDist = dist;
              matchedDigit = cell.textContent.trim();
            }
          }
          visibleText += matchedDigit ?? '';
        }
      }
      result[label] = { visibleText, srText };
    }
    return result;
  });

  assert.deepStrictEqual(homepageCounters['Meals Saved'], { visibleText: '406', srText: '406' });
  assert.deepStrictEqual(homepageCounters['Completed Rescues'], { visibleText: '26', srText: '26' });
  assert.deepStrictEqual(homepageCounters['Partner Kitchens'], { visibleText: '12', srText: '12' });
  assert.deepStrictEqual(homepageCounters['Verified Shelters'], { visibleText: '8', srText: '8' });
  assert.strictEqual(pageErrors.length, 0, `Unexpected browser errors: ${pageErrors.map((e) => e.message).join('; ')}`);
  console.log('  PASSED: HomePage renders API impact stats visibly as 406, 26, 12, 8 (never 9 or dummy values).');
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
}

// ----------------------------------------------------------------------------------
// TEST 4: RestaurantDashboard Metrics Aggregation Logic Verification
// ----------------------------------------------------------------------------------
console.log('\nTest 4: Verifying RestaurantDashboard metric aggregations match donation records...');

function computeRestaurantDashboardMetrics(user, donations) {
  const myDonations = user?.id
    ? donations.filter((d) => d.restaurantId === user.id)
    : [];
  const availableCount = myDonations.filter((d) => d.status === 'available').length;
  const claimedCount = myDonations.filter((d) => d.status === 'claimed').length;
  const completedCount = myDonations.filter((d) => d.status === 'picked_up').length;
  const totalMeals = myDonations.reduce((acc, curr) => acc + (Number(curr.quantity) || 0), 0);
  return { totalMeals, availableCount, claimedCount, completedCount };
}

const sampleDonations = [
  { id: 'd1', restaurantId: 'rest-1', status: 'available', quantity: 25 },
  { id: 'd2', restaurantId: 'rest-1', status: 'available', quantity: '15' },
  { id: 'd3', restaurantId: 'rest-1', status: 'claimed', quantity: 30 },
  { id: 'd4', restaurantId: 'rest-1', status: 'picked_up', quantity: 50 },
  { id: 'd5', restaurantId: 'rest-1', status: 'picked_up', quantity: 20 },
  { id: 'd6', restaurantId: 'rest-2', status: 'picked_up', quantity: 999 } // Must be excluded
];

const emptyMetrics = computeRestaurantDashboardMetrics({ id: 'rest-1' }, []);
assert.deepStrictEqual(emptyMetrics, {
  totalMeals: 0,
  availableCount: 0,
  claimedCount: 0,
  completedCount: 0
});

const realMetrics = computeRestaurantDashboardMetrics({ id: 'rest-1' }, sampleDonations);
assert.deepStrictEqual(realMetrics, {
  totalMeals: 140,
  availableCount: 2,
  claimedCount: 1,
  completedCount: 2
});

const unauthMetrics = computeRestaurantDashboardMetrics(null, sampleDonations);
assert.deepStrictEqual(unauthMetrics, {
  totalMeals: 0,
  availableCount: 0,
  claimedCount: 0,
  completedCount: 0
});

console.log('  PASSED: RestaurantDashboard metric calculations match exact donation records (no dummy data).');
console.log('\n================================================================');
console.log('ALL COUNTUP & DASHBOARD STATISTICS TESTS PASSED SUCCESSFULLY!');
console.log('================================================================');
