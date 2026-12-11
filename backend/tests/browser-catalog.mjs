import { chromium, expect } from "../../.tools/browser-qa/node_modules/@playwright/test/index.mjs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const origin = process.env.AGRICULMS_PUBLIC_URL || "http://127.0.0.1:3100";
const local = !process.env.AGRICULMS_PUBLIC_URL;
const apiOrigin = local ? "http://127.0.0.1:8100" : origin;
const password = randomUUID();
const tag = randomUUID().slice(0, 8);
const email = (role) => `catalog-${role}-${tag}@agriculms.test`;
const product = "Power tiller QA " + tag;
const customCrop = "Tomatillo QA " + tag;
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });

async function open(width = 1440) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width, height: 900 } });
  if (width === 1440) await context.addInitScript(() => {
    if (!localStorage.getItem("agriculms-language")) localStorage.setItem("agriculms-language", "en");
  });
  return context.newPage();
}

const exact = (name) => ({ name, exact: true });
const link = (page, name) => page.getByRole("link", exact(name)).first();
const button = (page, name) => page.getByRole("button", exact(name));
const named = (page, name) => page.locator(`form :is(input, textarea, select)[name="${name}"]`);
const region = (page, name) => page.getByRole("region", exact(name));

async function visibleText(page, value) {
  await expect(page.getByText(value, { exact: true })).toBeVisible({ timeout: 15_000 });
}

async function fill(page, values) {
  for (const [name, value] of Object.entries(values)) await named(page, name).fill(value);
}

async function login(page, role, path = "/account", bangla = false) {
  await page.goto(path);
  await fill(page, { email: email(role), password });
  await button(page, bangla ? "লগইন করুন" : "Sign in").click();
  await expect(page.getByLabel(bangla ? "প্রোফাইল মেনু" : "Profile menu")).toBeVisible();
}

async function checkFit(page) {
  await expect.poll(() => page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const clipped = [...document.querySelectorAll("#catalog-editor legend, #catalog-editor label, #catalog-editor button, #catalog-editor output")]
      .filter((node) => node.getClientRects().length && node.scrollWidth - node.clientWidth > 1);
    return { overflow, clipped: clipped.map((node) => node.textContent.trim()) };
  })).toEqual({ overflow: 0, clipped: [] });
}

async function cropEditor(page, isCustom = false) {
  if (!isCustom) await page.getByLabel("Search standard crops").fill("aman");
  await page.getByRole("combobox", exact("Crop name")).selectOption(isCustom ? "other" : "aman-paddy");
  if (isCustom) await page.getByLabel("Your crop name").fill(customCrop);
  await fill(page, { quantity: "500", price: "33", district: "Narayanganj", upazila: "Sonargaon" });
  const reference = region(page, "Published local market price");
  await expect(reference).toContainText(isCustom ? "No published market price" : "AGRICULMS demo dataset");
  if (!isCustom) await expect(reference).toContainText("34.00");
  await expect(page.locator("output")).toContainText("16,500");
  await button(page, "Publish crop listing").click();
  await visibleText(page, "Your crop listing has been published");
  return await link(page, "View public listing").getAttribute("href");
}

async function publicChecks(page) {
  await page.goto("/");
  await expect(region(page, "Published market prices").locator("ul > li")).toHaveCount(4);
  await expect(region(page, "Local weather")).toContainText("Open-Meteo", { timeout: 20_000 });
  await page.getByLabel("Select a crop").selectOption("onion");
  await expect(region(page, "Published market prices")).toContainText("72.00");
  await page.getByLabel("Language").selectOption("bn");
  await expect(region(page, "প্রকাশিত বাজারদর")).toContainText("পেঁয়াজ");
  await expect(region(page, "প্রকাশিত বাজারদর")).toContainText("৭২.০০");
  await page.getByLabel("এলাকা বাছুন").selectOption("chattogram");
  await page.getByLabel("এলাকা বাছুন").selectOption("narayanganj");
  await page.getByLabel("এলাকা বাছুন").selectOption("khulna");
  await expect(region(page, "প্রকাশিত বাজারদর")).toContainText("৬৮.০০");
  await expect(region(page, "এলাকার আবহাওয়া")).toHaveCount(1);
  await expect(region(page, "এলাকার আবহাওয়া")).toContainText("খুলনা");
  await link(page, "সব বাজারদর দেখুন").click();
  await expect(page).toHaveURL(/\/updates\?area=khulna&crop=onion/);
  await expect(page.getByLabel("ফসল বাছাই করুন")).toHaveValue("onion");
  await page.getByLabel("ভাষা").selectOption("en");
  await expect(region(page, "Published market prices")).toContainText("Khulna");

  await page.goto("/crops");
  await page.getByRole("combobox", exact("Crop")).selectOption("garlic");
  await page.getByLabel("District", { exact: true }).fill("Chattogram");
  await button(page, "Search").click();
  const card = page.getByRole("link", { name: /Garlic/ });
  await expect(card).toContainText("145");
  await expect(card).toContainText("Demo data");
  await card.click();
  await expect(page.getByRole("heading", exact("Garlic"))).toBeVisible();
  await expect(page.getByRole("article")).toContainText("120 kg");

  await page.goto("/inputs?category=machinery");
  await page.getByLabel("Search products").fill("Power tiller");
  await button(page, "Search").click();
  const powerTiller = page.getByRole("link", { name: /Power tiller/ });
  await expect(powerTiller).toContainText("Demo listing");
  await expect(powerTiller).toContainText("135,000");
  await powerTiller.click();
  await expect(page.getByRole("heading", exact("Power tiller"))).toBeVisible();
  await expect(page.getByRole("article")).toContainText("In stock");
  await page.getByLabel("Language").selectOption("bn");
  await expect(page.getByRole("heading", exact("পাওয়ার টিলার"))).toBeVisible();
  console.log("Chrome: filtered market prices, Open-Meteo, public crop and machinery details, both languages");
}

let stage = "fixtures";
try {
  if (local) {
    const fixture = `<?php
require 'backend/vendor/autoload.php';
$app = require 'backend/bootstrap/app.php';
$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
if (Illuminate\\Support\\Facades\\DB::selectOne('select current_database() as name')->name !== 'agriculms_test') exit(2);
foreach (json_decode(getenv('CATALOG_TEST_FIXTURES'), true) as $fixture) {
    (new App\\Models\\User)->forceFill($fixture)->save();
}`;
    execFileSync(".tools/php/php.exe", [], { input: fixture, env: {
      ...process.env, DB_DATABASE: "agriculms_test",
      CATALOG_TEST_FIXTURES: JSON.stringify(["vendor", "company"].map((role) => ({
        name: "Catalog " + role, role, status: "active", email: email(role), password,
      }))),
    } });
  }

  stage = "public data";
  const publicPage = await open();
  await publicChecks(publicPage);
  if (local) {
    stage = "farmer signup, standard and custom crop";
    const farmer = await open();
    await farmer.goto("/account?section=listings&create=1");
    await expect(farmer).toHaveURL(/section=listings&create=1/);
    await link(farmer, "Create an account").click();
    await expect(named(farmer, "role")).toHaveValue("farmer");
    await fill(farmer, { name: "Catalog Farmer", email: email("farmer"), password });
    await button(farmer, "Create account").click();
    const standard = await cropEditor(farmer);
    await link(farmer, "My crop listings").click();
    await expect(farmer.getByRole("heading", exact("Aman paddy"))).toBeVisible();
    await link(farmer, "List a crop for sale").click();
    const custom = await cropEditor(farmer, true);
    await publicPage.getByLabel("ভাষা").selectOption("en");
    await publicPage.goto(standard);
    await expect(publicPage.getByRole("heading", exact("Aman paddy"))).toBeVisible();
    await publicPage.goto(custom);
    await expect(publicPage.getByRole("heading", exact(customCrop))).toBeVisible();
    console.log("Chrome: Farmer registered, saw reference, published standard and custom crops");

    stage = "vendor and farmer ordering";
    const vendor = await open();
    await login(vendor, "vendor");
    await link(vendor, "Add a product or machine").click();
    await fill(vendor, { name: product, description: "Machine for test", area: "Khulna", price: "135000", stock: "1",
      brand_model: "Test model", specifications: "Vendor supplied test specifications" });
    await named(vendor, "condition").selectOption("used");
    await button(vendor, "Publish product").click();
    await visibleText(vendor, "Your product has been published");
    const productLink = await link(vendor, "View as buyers see it").getAttribute("href");
    await farmer.goto(productLink);
    await expect(farmer.getByRole("heading", exact(product))).toBeVisible();
    await expect(farmer.getByRole("article")).toContainText("Used");
    await link(farmer, "Choose quantity and order").click();
    await farmer.getByLabel("Quantity", { exact: true }).fill("1");
    await button(farmer, "Place order").click();
    await visibleText(farmer, "Changes saved.");
    await visibleText(farmer, "Out of stock");
    await publicPage.goto(productLink);
    await visibleText(publicPage, "Out of stock");
    await expect(link(publicPage, "Choose quantity and order")).toHaveCount(0);
    await vendor.goto("/account?section=orders");
    await expect(vendor.getByRole("article").filter({ hasText: product })).toContainText("Quantity · 1");
    await vendor.goto("/account?section=products");
    await expect(vendor.getByRole("article").filter({ hasText: product })).toContainText("Stock · 0");
    const pending = await open();
    await pending.goto("/account?section=products&create=1&mode=register");
    await expect(named(pending, "role")).toHaveValue("vendor");
    await fill(pending, { name: "Pending seller", email: email("pending"), password });
    await button(pending, "Create account").click();
    await expect(pending.getByText(/once an administrator approves/)).toBeVisible();
    await expect(button(pending, "Publish product")).toHaveCount(0);
    console.log("Chrome: approved Vendor published, Farmer ordered, Vendor saw order and zero stock, pending Vendor gated");

    stage = "enquiry and reply";
    const company = await open();
    await company.goto(custom);
    await link(company, "Send as a crop buyer").click();
    await fill(company, { email: email("company"), password });
    await button(company, "Sign in").click();
    await company.getByLabel("Requested quantity").fill("25");
    await company.getByLabel("Message").fill("Interested in 25 kg");
    await button(company, "Send enquiry").click();
    await visibleText(company, "Changes saved.");
    await farmer.goto("/account?section=enquiries");
    await farmer.getByRole("article").filter({ hasText: customCrop }).getByRole("link", exact("View details")).click();
    await farmer.getByLabel("Reply").fill("The crop is available");
    await button(farmer, "Send reply").click();
    await expect(farmer.getByRole("article")).toContainText("The crop is available");
    await company.goto("/account?section=enquiries");
    await expect(company.getByRole("article")).toContainText("The crop is available");
    await publicPage.reload();
    await publicPage.goto(custom);
    await expect(publicPage.getByRole("article")).toContainText("500 kg");
    console.log("Chrome: Company enquiry and Farmer reply preserved crop quantity");

    stage = "public enquiry reaches the signed-in farmer";
    await publicPage.getByRole("link", exact("Send purchase enquiry")).click();
    await publicPage.getByLabel("Requested quantity").fill("7");
    await publicPage.getByLabel("Message", exact("Message")).fill("Public buyer asks to collect seven kg.");
    await button(publicPage, "Send enquiry").click();
    await expect(publicPage.getByText("Enquiry sent. No order has been confirmed.")).toBeVisible();
    const guestReply = await publicPage.getByRole("link", exact("Open private link")).getAttribute("href");
    await farmer.goto("/account?section=notices");
    await farmer.locator(".dashboard-record").first().getByRole("link", exact("Open record")).click();
    await expect(farmer.getByText("Public buyer asks to collect seven kg.")).toBeVisible();
    await farmer.getByLabel("Reply", { exact: true }).fill("Seven kg can be collected on Friday.");
    await button(farmer, "Send reply").click();
    await expect(farmer.getByText(/Seven kg can be collected on Friday/)).toBeVisible();
    await publicPage.goto(guestReply);
    await expect(publicPage.getByText("Seven kg can be collected on Friday.")).toBeVisible();
    await publicPage.goto(custom);
    await expect(publicPage.getByRole("article")).toContainText("500 kg");
    console.log("Chrome: guest buyer reached the signed-in Farmer by notification, received reply, and stock stayed unchanged");

    stage = "responsive forms";
    for (const width of [320, 390, 1440]) {
      const phone = await open(width);
      await login(phone, "farmer", "/account?section=listings&create=1", width < 1440);
      if (width === 1440) await phone.getByLabel("Language").selectOption("bn");
      await phone.getByRole("combobox", exact("ফসলের নাম")).selectOption("onion");
      await fill(phone, { quantity: "500", price: "33", district: "নারায়ণগঞ্জ", upazila: "সোনারগাঁ" });
      await expect(phone.locator("output")).toContainText("১৬,৫০০");
      await expect(button(phone, "ফসল প্রকাশ করুন")).toBeVisible();
      await checkFit(phone);
      await phone.getByLabel("ভাষা").selectOption("en");
      await expect(phone.locator("output")).toContainText("16,500");
      await expect(phone.getByRole("combobox", exact("Crop name"))).toHaveValue("onion");
      await expect(named(phone, "upazila")).toHaveValue("সোনারগাঁ");
      await checkFit(phone);
      await phone.getByLabel("Profile menu").click();
      await button(phone, "Sign out").click();
      await expect(button(phone, "Sign in")).toBeVisible();
      await login(phone, "vendor", "/account?section=products&create=1");
      await expect(button(phone, "Publish product")).toBeVisible();
      await checkFit(phone);
      await phone.getByLabel("Language").selectOption("bn");
      await expect(button(phone, "পণ্য প্রকাশ করুন")).toBeVisible();
      await checkFit(phone);
      await phone.context().close();
    }
    console.log("Chrome: crop and vendor forms at 320, 390 and 1440 px, both languages, preserved entries");

    stage = "independent loading, empty and error states";
    const states = await open();
    const headers = { "Access-Control-Allow-Origin": origin };
    await states.route(`${apiOrigin}/api/prices?*`, (route) => route.fulfill({ json: { data: [], last_page: 1 }, headers }));
    await states.goto("/updates?area=chattogram");
    await visibleText(states, "Market prices for this area have not been published yet");
    await expect(region(states, "Local weather")).toContainText("Open-Meteo", { timeout: 20_000 });
    await states.unrouteAll();
    await states.route(`${apiOrigin}/api/prices?*`, (route) => route.fulfill({ status: 503, json: {}, headers }));
    await states.getByLabel("Choose an area").selectOption("narayanganj");
    await expect(region(states, "Published market prices").getByRole("alert")).toContainText("Could not load market prices.");
    await expect(region(states, "Local weather")).toContainText("Open-Meteo", { timeout: 20_000 });
    await states.unrouteAll();
    await states.route(`${apiOrigin}/api/weather?*`, (route) => route.fulfill({ status: 503, json: {}, headers }));
    await button(states, "Get weather").click();
    await expect(region(states, "Local weather").getByRole("alert")).toContainText("Weather data is unavailable.");
    await region(states, "Published market prices").getByRole("button", exact("Try again")).click();
    await expect(region(states, "Published market prices")).toContainText("AGRICULMS demo dataset");
    console.log("Chrome: empty and failed prices, provider failure and independent retry");
  }
} catch (failure) {
  console.error("Failed at " + stage);
  throw failure;
} finally {
  await browser.close();
}
