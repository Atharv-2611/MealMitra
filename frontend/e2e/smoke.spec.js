import { test, expect } from '@playwright/test';

test.describe('Phase 7.5.5.1 — MealMitra Frontend Smoke Test', () => {
  test('should load landing page, verify title, accessible navigation links, and zero uncaught errors', async ({ page }) => {
    // 5. Capture uncaught page errors and fail if any occur during the test
    const pageErrors = [];
    page.on('pageerror', (exception) => {
      pageErrors.push(exception);
    });

    // 1. Open the application at http://127.0.0.1:5173
    await page.goto('http://127.0.0.1:5173');

    // 6. Verify the browser page has a meaningful document title
    await expect(page).toHaveTitle(/MealMitra/i);
    const title = await page.title();
    expect(title.trim().length).toBeGreaterThan(5);

    // 2. Verify the landing page loads successfully
    const brandElement = page.locator('header').getByText('MealMitra');
    await expect(brandElement).toBeVisible();

    // Verify main landing page hero section is rendered
    const heroSection = page.locator('section.hero-mesh-bg');
    await expect(heroSection).toBeVisible();

    // 3. Verify the Login navigation element is accessible
    const loginLink = page.locator('header').getByRole('link', { name: /log in/i });
    await expect(loginLink).toBeVisible();
    await expect(loginLink).toHaveAttribute('href', '/login');

    // 4. Verify the Register navigation element is accessible
    const registerLink = page.locator('header').getByRole('link', { name: /register/i });
    await expect(registerLink).toBeVisible();
    await expect(registerLink).toHaveAttribute('href', '/register');

    // Verify no uncaught page errors were triggered
    expect(pageErrors, `Uncaught page errors were detected: ${pageErrors.map(e => e.message).join(', ')}`).toHaveLength(0);
  });
});
