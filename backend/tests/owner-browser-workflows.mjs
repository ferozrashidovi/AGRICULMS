import { chromium, expect as playwrightExpect } from "../../.tools/browser-qa/node_modules/@playwright/test/index.mjs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const baseURL = "http://127.0.0.1:3100";
const expect = playwrightExpect.configure({ timeout: 20_000 });
const email = `owner-${randomUUID()}@agriculms.test`;
const password = randomUUID();
execFileSync(".tools/php/php.exe", [], {
  env: { ...process.env, DB_DATABASE: "agriculms_test", OWNER_QA_EMAIL: email, OWNER_QA_PASSWORD: password },
  input: `<?php
require 'backend/vendor/autoload.php';
$app = require 'backend/bootstrap/app.php';
$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
if (Illuminate\\Support\\Facades\\DB::connection()->getDatabaseName() !== 'agriculms_test') exit(2);
(new App\\Models\\User)->forceFill([
    'name' => 'Owner browser test', 'email' => getenv('OWNER_QA_EMAIL'), 'password' => getenv('OWNER_QA_PASSWORD'),
    'role' => 'admin', 'status' => 'active', 'is_owner' => true, 'locale' => 'en',
])->save();`,
});

const browser = await chromium.launch(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {});
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ baseURL, viewport });
    await context.addInitScript(() => { if (!localStorage.getItem("agriculms-language")) localStorage.setItem("agriculms-language", "en"); });
    const page = await context.newPage();
    await page.goto("/");
    const menu = page.getByRole("button", { name: /^(Menu|মেনু)$/ });
    if (await menu.isVisible()) await menu.click();
    await page.locator('a[href="/account?section=center"]').first().click();
    await page.locator('[name="email"]').fill(email);
    await page.locator('[name="password"]').fill(password);
    await page.getByRole("checkbox", { name: "Remember me" }).check();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Admin Center" })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("link", { name: "Back to dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Administrator dashboard" })).toBeVisible();
    await page.getByRole("link", { name: "Open Admin Panel" }).click();
    await expect(page.getByRole("heading", { name: "Admin Center" })).toBeVisible();
    const cookies = await context.cookies();
    expect(cookies.some((cookie) => cookie.name.startsWith("remember_web_") && cookie.expires > 0)).toBe(true);
    await context.clearCookies({ name: /^agriculms_(browser|owner)_test$/ });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Admin Center" })).toBeVisible();
    await page.goto("/");
    await page.locator('a[href="/guest?mode=advice"]').first().click();
    await expect(page.getByRole("heading", { name: "Ask for agricultural advice" })).toBeVisible();
    await page.goto("/inputs?category=machinery");
    await expect(page.getByRole("heading", { name: "Machinery Market" })).toBeVisible();
    await page.goto("/crops");
    await page.locator('a[href^="/crops?listing="]').first().click();
    await page.getByRole("link", { name: "Send as a buying company" }).click();
    await expect(page.getByRole("button", { name: /Buying Company.*Open in demo mode/ })).toBeVisible();
    await page.getByRole("button", { name: /Buying Company.*Open in demo mode/ }).click();
    await expect(page.getByRole("button", { name: "Send enquiry", exact: true })).toBeVisible();
    await page.getByLabel("Change demo role").click();
    await page.getByRole("button", { name: "Return to administration" }).click();
    await expect(page.getByRole("heading", { name: "Admin Center" })).toBeVisible();
    const other = await context.newPage();
    await other.goto("/account?section=center");
    await expect(other.getByRole("heading", { name: "Admin Center" })).toBeVisible();
    for (const role of ["Farmer", "Agricultural Officer", "Vendor", "Buying Company"]) {
      await page.getByRole("button", { name: role, exact: true }).click();
      await expect(page.getByText(`Demo mode · ${role}`, { exact: true })).toBeVisible();
      await expect(other.getByText(`Demo mode · ${role}`, { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByText(`Demo mode · ${role}`, { exact: true })).toBeVisible();
      await page.getByLabel("Change demo role").click();
      await page.getByRole("button", { name: "Return to administration" }).click();
      await expect(page.getByRole("heading", { name: "Admin Center" })).toBeVisible();
    }
    const language = page.getByLabel("Language");
    await language.selectOption("bn");
    await expect(page.getByRole("heading", { name: "প্রশাসন কেন্দ্র" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "প্রশাসন কেন্দ্র" })).toBeVisible();
    await page.getByLabel("ভাষা").selectOption("en");
    await page.getByLabel("Profile menu").click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(other.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    await context.close();
    console.log(`Owner session and four role switches passed at ${viewport.width}×${viewport.height}`);
  }
} finally {
  await browser.close();
}
