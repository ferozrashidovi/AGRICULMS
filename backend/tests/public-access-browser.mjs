import { chromium, expect as assertions } from "../../.tools/browser-qa/node_modules/@playwright/test/index.mjs";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

const expect = assertions.configure({ timeout: 20_000 });
const baseURL = "http://127.0.0.1:3100";
const title = "ধানের পাতা হলুদ " + randomUUID().slice(0, 8);
const email = randomUUID() + "@agriculms.test";
const password = randomUUID();
execFileSync(".tools/php/php.exe", [], {
  env: { ...process.env, DB_DATABASE: "agriculms_test", QA_EMAIL: email, QA_PASSWORD: password },
  input: `<?php
require 'backend/vendor/autoload.php';
$app = require 'backend/bootstrap/app.php';
$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
if (Illuminate\\Support\\Facades\\DB::connection()->getDatabaseName() !== 'agriculms_test') exit(2);
(new App\\Models\\User)->forceFill(['name' => 'QA Officer', 'email' => getenv('QA_EMAIL'), 'password' => getenv('QA_PASSWORD'),
    'role' => 'officer', 'status' => 'active'])->save();`,
});

const browser = await chromium.launch(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {});
try {
  for (const width of [320, 390, 1440]) {
    const guest = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
    const page = await guest.newPage();
    await page.goto("/");
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("#asking-prices")).toBeVisible();
    await expect(page.getByText("ডেমো বিজ্ঞাপন").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole("link", { name: "কৃষি পরামর্শ চান", exact: true }).click();
    await expect(page.getByRole("heading", { name: "কৃষি পরামর্শ চাই" })).toBeVisible();
    await page.getByLabel("ভাষা").selectOption("en");
    await expect(page.getByLabel("Problem")).toBeVisible();
    if (width === 390) {
      await page.getByLabel("Crop", { exact: true }).fill("আমন ধান");
      await page.getByLabel("Area", { exact: true }).fill("নারায়ণগঞ্জ");
      await page.getByLabel("Problem").fill(title);
      await page.getByRole("button", { name: "Submit" }).click();
      const privateUrl = await page.getByRole("link", { name: "Open private link" }).getAttribute("href");
      const staff = await browser.newContext({ baseURL });
      await staff.addInitScript(() => localStorage.setItem("agriculms-language", "en"));
      const officer = await staff.newPage();
      await officer.goto("/account?section=advisories");
      await officer.getByLabel("Email", { exact: true }).fill(email);
      await officer.getByLabel("Password", { exact: true }).fill(password);
      await officer.getByRole("button", { name: "Sign in", exact: true }).click();
      await officer.getByRole("article").filter({ hasText: title }).getByRole("link").click();
      await officer.getByRole("button", { name: "Claim case" }).click();
      await officer.getByLabel("Reply", { exact: true }).fill("এটি পরীক্ষার উত্তর।");
      await officer.getByRole("checkbox", { name: "Resolve case" }).check();
      const sent = officer.waitForResponse((response) => response.url().endsWith("/replies") && response.request().method() === "POST");
      await officer.getByRole("button", { name: "Send reply" }).click();
      expect((await sent).ok()).toBe(true);
      await page.goto(privateUrl);
      await expect(page.getByText("এটি পরীক্ষার উত্তর।")).toBeVisible();
      await staff.close();

      await page.goto("/guest?mode=crop");
      await page.getByLabel("Crop name").fill("QA red taro");
      await page.getByLabel("District").fill("Narayanganj");
      await page.getByLabel("Upazila").fill("Sonargaon");
      await page.getByLabel("Quantity", { exact: true }).fill("9");
      await page.getByLabel("Asking price per unit (BDT)").fill("50");
      await page.getByRole("button", { name: "Preview listing" }).click();
      await expect(page.getByRole("article", { name: "Listing preview" })).toContainText("QA red taro");
      await page.getByRole("button", { name: "Publish listing" }).click();
      const cropLink = page.getByRole("link", { name: "View public listing" });
      await expect(cropLink).toBeVisible();
      const manage = await page.getByRole("link", { name: "Open private link" }).getAttribute("href");
      await cropLink.click();
      await expect(page.getByRole("heading", { name: "QA red taro" })).toBeVisible();
      const publicListing = page.url();
      const shopper = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
      await shopper.addInitScript(() => localStorage.setItem("agriculms-language", "en"));
      const buyer = await shopper.newPage();
      await buyer.goto(publicListing);
      await buyer.getByRole("link", { name: "Send purchase enquiry" }).click();
      await buyer.getByLabel("Message", { exact: true }).fill("Can I collect two kg tomorrow?");
      await buyer.getByLabel("Requested quantity").fill("10");
      await buyer.getByRole("button", { name: "Send enquiry" }).click();
      await expect(buyer.locator("main").getByRole("alert")).toContainText("Enter a quantity within the amount listed");
      await buyer.getByLabel("Requested quantity").fill("2");
      await buyer.getByRole("button", { name: "Send enquiry" }).click();
      await expect(buyer.getByText("Enquiry sent. No order has been confirmed.")).toBeVisible();
      const enquiryLink = await buyer.getByRole("link", { name: "Open private link" }).getAttribute("href");
      await page.goto(manage);
      await expect(page.getByText(/Can I collect two kg tomorrow/)).toBeVisible();
      await page.getByLabel("Reply", { exact: true }).fill("Yes, collect it tomorrow morning.");
      await page.getByRole("button", { name: "Send reply" }).click();
      await expect(page.getByText(/Yes, collect it tomorrow morning/)).toBeVisible();
      await buyer.goto(enquiryLink);
      await expect(buyer.getByText("Yes, collect it tomorrow morning.")).toBeVisible();
      await buyer.goto(publicListing);
      await expect(buyer.getByText(/9[.,]00 kg|9 kg/).first()).toBeVisible();
      await shopper.close();
      console.log("Public crop enquiry reached the seller, buyer saw the reply and quantity was unchanged");
      await page.getByLabel("Status").selectOption("closed");
      await page.getByRole("button", { name: "Submit" }).click();
      await expect(page.getByRole("status")).toContainText("Saved");

      await page.goto("/inputs?category=machinery");
      await page.locator('a[href^="/inputs?product="]').first().click();
      await page.getByRole("link", { name: "Send purchase enquiry" }).click();
      await page.getByLabel("Requested quantity").fill("2");
      await page.getByRole("button", { name: "Send enquiry" }).click();
      await expect(page.getByText("Enquiry sent. No order has been confirmed.")).toBeVisible();
    }
    await guest.close();
    console.log(`Chrome public paths and bilingual layout passed at ${width}px`);
  }
  const demo = await browser.newContext({ baseURL });
  await demo.addInitScript(() => localStorage.setItem("agriculms-language", "en"));
  const page = await demo.newPage();
  await page.goto("/account");
  await page.getByRole("button", { name: "Start demo" }).click();
  await expect(page.getByText("Demo mode · Farmer", { exact: true })).toBeVisible();
  await page.goto("/account?section=advisories&create=1");
  const topic = "isolated demo " + randomUUID();
  await page.locator("[name=crop]").fill("Wheat");
  await page.locator("[name=area]").fill("Dhaka");
  await page.locator("[name=title]").fill(topic);
  await page.getByLabel("Description", { exact: true }).fill("Test question");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Changes saved.")).toBeVisible();
  await page.getByLabel("Change demo role").click();
  await page.getByRole("button", { name: "Agricultural Officer", exact: true }).click();
  await expect(page.getByText("Demo mode · Agricultural Officer", { exact: true })).toBeVisible();
  await page.goto("/account?section=advisories");
  await expect(page.getByRole("heading", { name: topic })).toBeVisible();
  const separate = await browser.newContext({ baseURL });
  await separate.addInitScript(() => localStorage.setItem("agriculms-language", "en"));
  const other = await separate.newPage();
  await other.goto("/account");
  await other.getByLabel("Demo role").selectOption("officer");
  await other.getByRole("button", { name: "Start demo" }).click();
  await expect(other.getByText("Demo mode · Agricultural Officer", { exact: true })).toBeVisible();
  await other.goto("/account?section=advisories");
  await expect(other.getByText("ডেমো · আমন ধানের পাতা হলুদ")).toBeVisible();
  await expect(other.getByRole("heading", { name: topic })).toHaveCount(0);
  console.log("Chrome teacher demo switches roles in one session and isolates other visitors");

  await page.getByLabel("Change demo role").click();
  await page.getByRole("button", { name: "Crop Buyer", exact: true }).click();
  await expect(page.getByText("Demo mode · Crop Buyer", { exact: true })).toBeVisible();
  await page.goto("/account?section=buying-requirements");
  await page.getByLabel("Crop", { exact: true }).fill("Aman paddy");
  await page.getByLabel("District", { exact: true }).fill("Narayanganj");
  await page.getByLabel("Unit", { exact: true }).fill("kg");
  await page.getByLabel("Quantity", { exact: true }).fill("10");
  await page.getByLabel("Needed by").fill(new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Publish requirement" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.getByLabel("Change demo role").click();
  await page.getByRole("button", { name: "Farmer", exact: true }).click();
  await expect(page.getByText("Demo mode · Farmer", { exact: true })).toBeVisible();
  await page.goto("/account?section=buying-requirements");
  await page.getByLabel("Private message").fill("My crop is available.");
  await page.getByRole("button", { name: "Respond with my listing" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.getByLabel("Change demo role").click();
  await page.getByRole("button", { name: "Crop Buyer", exact: true }).click();
  await expect(page.getByText("Demo mode · Crop Buyer", { exact: true })).toBeVisible();
  await page.goto("/account?section=buying-requirements");
  await page.getByRole("button", { name: "Farmer responses" }).click();
  await expect(page.getByText("My crop is available.")).toBeVisible();
  console.log("Chrome company requirement and farmer response passed");
} finally {
  await browser.close();
}
