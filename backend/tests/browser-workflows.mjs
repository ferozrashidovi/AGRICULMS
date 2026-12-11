import { chromium, expect as playwrightExpect } from "../../.tools/browser-qa/node_modules/@playwright/test/index.mjs";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";

const baseURL = "http://127.0.0.1:3100";
const password = randomUUID();
const tag = randomUUID().slice(0, 7);
const expect = playwrightExpect.configure({timeout: 15_000});
const roles = { farmer:"কৃষক", officer:"কৃষি কর্মকর্তা", vendor:"বিক্রেতা", company:"ফসল ক্রেতা", admin:"প্রশাসক" };
const cardTargets = {
  farmer: ["advisories", "listings", "orders", "products", "buying-requirements", "enquiries", "product-enquiries"],
  officer: ["advisories&status=open", "advisories&status=assigned", "advisories&status=resolved"],
  vendor: ["orders&status=placed", "products&status=low", "products&status=published", "product-enquiries"],
  company: ["listings", "buying-requirements#publish-requirement", "buying-requirements#my-requirements", "enquiries", "enquiries&status=answered"],
  admin: ["users&status=pending", "users", "prices", "activity", "system"],
};
const fixture = `<?php
require 'backend/vendor/autoload.php';
$app = require 'backend/bootstrap/app.php';
$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
if (Illuminate\\Support\\Facades\\DB::connection()->getDatabaseName() !== 'agriculms_test') exit(2);
foreach (json_decode(getenv('BROWSER_FIXTURES'), true) as $fixture) {
    (new App\\Models\\User)->forceFill($fixture)->save();
}`;
const requestedProfiles = process.env.AGRICULMS_BROWSER_PROFILES?.split(",");
const profiles = [
  { name:"desktop", viewport:{width:1440,height:900} },
  { name:"phone", viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:2 },
  { name:"mobile", viewport:{width:320,height:740}, isMobile:true, hasTouch:true, deviceScaleFactor:2 },
].filter(({name}) => !requestedProfiles || requestedProfiles.includes(name));
if (profiles.length === 0) throw new Error("Select desktop, phone or mobile browser profiles.");
const captures = process.env.AGRICULMS_CAPTURE_DIR;
const dashboardOnly = process.env.AGRICULMS_DASHBOARD_ONLY === "1";
if (captures) await mkdir(captures, { recursive:true });
async function capture(page, filename, fullPage = false) {
  if (!captures) return;
  await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0,0)));
  await page.screenshot({path:`${captures}/${filename}.png`,fullPage,animations:"disabled",style:"nextjs-portal { display:none; }"});
}
execFileSync(".tools/php/php.exe", [], { input: fixture, env: {
  ...process.env, DB_DATABASE:"agriculms_test",
  BROWSER_FIXTURES: JSON.stringify(profiles.flatMap(({name}) => Object.entries(roles).map(([role,label]) => ({
    name:label, email:`${role}-${name}-${tag}@agriculms.test`, password, role, status:"active", is_demo:role !== "vendor",
  })).concat({name:"অনুমোদনের পরীক্ষা", email:`pending-${name}-${tag}@agriculms.test`, password, role:"officer", status:"pending", is_demo:true}))),
}});
const browser = await chromium.launch(process.env.BROWSER_CHANNEL ? {channel:process.env.BROWSER_CHANNEL} : {});
const exact = (name) => ({ name, exact:true });
const menu = (p) => p.getByRole("navigation", exact("ড্যাশবোর্ড মেনু"));
async function openMenu(page) {
  const toggle=page.getByRole("button",{name:"মেনু",exact:true});
  if (await toggle.isVisible()) await toggle.click();
}
const action = (p,name) => p.getByRole("button", exact(name));
const linkIn = (p,name) => p.getByRole("link", exact(name));
const article = (p,text) => p.getByRole("article").filter({has:p.getByRole("heading",exact(text))});
const fill = async (scope, data) => {
  for (const [name,value] of Object.entries(data)) await scope.locator(`:is(input, textarea, select)[name="${name}"]`).fill(value);
};
async function layout(page) {
  await expect.poll(() => page.evaluate(() => ({
    overflow:document.documentElement.scrollWidth - document.documentElement.clientWidth,
    clipped:[...document.querySelectorAll("main h1, main h2, main h3, nav a, main button, main label")]
      .filter(el => el.getClientRects().length && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline")
      .map(el => el.textContent?.trim()).slice(0,6),
  }))).toEqual({overflow:0,clipped:[]});
}
async function go(p,name) {
  await openMenu(p);
  const link=menu(p).getByRole("link",exact(name));
  const href=await link.getAttribute("href");
  await link.click();
  await expect(p).toHaveURL(new URL(href,baseURL).href);
  await expect(p.locator("nav a[aria-current='page']")).toHaveAttribute("href",href);
  await expect(name === "সারাংশ" ? p.locator("[data-dashboard-heading]") : p.getByRole("heading",exact(name))).toBeVisible();
  await layout(p);
}
async function login(p,email) {
  await p.goto("/account");
  await fill(p,{email,password});
  await action(p,"লগইন করুন").click();
  await expect(p.getByLabel("প্রোফাইল মেনু")).toBeVisible();
}
async function newRecord(p,data,retry = false) {
  const panel=p.locator("details").filter({hasText:/নতুন রেকর্ড|পণ্য যোগ করুন|ফসলের তালিকা দিন/});
  if (!await panel.evaluate(element => element.open)) await panel.locator("summary").click();
  await expect(panel).toHaveAttribute("open", "");
  await fill(panel,data);
  await layout(p);
  await action(panel,"সংরক্ষণ করুন").click();
  if (retry) {
    await expect(panel.getByRole("alert")).toBeVisible({timeout:15_000});
    await expect(panel.locator('[name="title"]')).toHaveValue(data.title);
    await action(panel,"সংরক্ষণ করুন").click();
  }
  await expect(p.getByText("পরিবর্তন সংরক্ষিত হয়েছে।")).toBeVisible();
}
function recordLink(scope) { return scope.getByRole("link",exact("বিস্তারিত")); }
async function logout(p) {
  await p.getByLabel("প্রোফাইল মেনু").click();
  await action(p,"লগআউট").click();
  await expect(action(p,"লগইন করুন")).toBeVisible();
  await expect(menu(p)).toHaveCount(0);
  await p.reload();
  await expect(action(p,"লগইন করুন")).toBeVisible();
}

try {
for (const {name,...options} of profiles) {
  const contextFor = async () => {
    const ctx=await browser.newContext({...options,baseURL,locale:"bn-BD"});
    const page=await ctx.newPage();
    page.setDefaultTimeout(12_000);
    return page;
  };
  let stage="home";
  const opened=[];
  const open=async () => { const p=await contextFor(); opened.push(p); return p; };
  try {
    const home=await open();
    await home.goto("/");
    await capture(home,name === "desktop" ? "01-homepage" : `01-homepage-${name}`);
    await openMenu(home);
    await expect(home.getByRole("link",exact("লগইন"))).toBeVisible();
    if (name !== "desktop") {
      await home.keyboard.press("Escape");
      await expect(home.getByRole("button",exact("মেনু"))).toBeFocused();
      await expect(home.getByRole("link",exact("লগইন"))).toHaveCount(0);
    }
    await layout(home);
    const pages={};
    stage="five role login and menus";
    for (const [role,label] of Object.entries(roles)) {
      const page=pages[role]=await open();
      await login(page,`${role}-${name}-${tag}@agriculms.test`);
      await expect(page.getByText(label+" · সক্রিয়",exact(label+" · সক্রিয়"))).toBeVisible();
      const cards = page.locator(".dashboard-action");
      await expect(cards).toHaveCount(cardTargets[role].length);
      expect(await cards.evaluateAll((links) => links.map((link) => link.getAttribute("href")))).toEqual(cardTargets[role].map((item) => "/account?section=" + item));
      await page.getByLabel("প্রোফাইল মেনু").click();
      await expect(page.getByRole("link", exact("আমার প্রোফাইল"))).toBeVisible();
      await page.getByLabel("প্রোফাইল মেনু").click();
      await expect(page.locator(".dashboard-bell")).toBeVisible();
      await page.getByLabel("ভাষা").selectOption("en");
      await expect(page.getByRole("button", exact("Sign out"))).toHaveCount(0);
      await expect(page.getByRole("heading", exact(role === "vendor" ? "Orders to handle" : "Recent activity"))).toBeVisible();
      await layout(page);
      await page.getByLabel("Language").selectOption("bn");
      if (role === "farmer") await expect(page.getByRole("link", exact("আমার ফসল কেনার অনুরোধ"))).toBeVisible();
      if (name === "desktop") {
        for (const [index, target] of cardTargets[role].entries()) {
          await cards.nth(index).click();
          await expect(page).toHaveURL(baseURL + "/account?section=" + target);
          const anchor = target.split("#")[1];
          await expect(anchor ? page.locator("#" + anchor) : page.locator(".workspace-heading h2, .workspace-banner h2")).toBeVisible();
          await page.goBack();
          await expect(page.locator("[data-dashboard-heading]")).toBeVisible();
        }
      }
      if (name === "desktop") {
        await expect(page.getByRole("heading",exact(role === "vendor" ? "অর্ডারের করণীয়" : "সাম্প্রতিক কাজ"))).toBeVisible();
        await capture(page,({farmer:"02-farmer",officer:"03-officer",vendor:"04-vendor",company:"05-company",admin:"06-admin"})[role]);
      }
      await openMenu(page);
      await expect(menu(page)).toBeVisible();
      await layout(page);
    }
    const {farmer,officer,vendor,company,admin}=pages;
    await expect(vendor.getByRole("heading",exact("বিক্রির হিসাব"))).toBeVisible();
    await expect(company.getByRole("link",exact("ফসল খুঁজুন"))).toBeVisible();
    await officer.getByRole("link",{name:/^নতুন প্রশ্ন/}).click();
    await expect(officer.locator('select[name="status"]')).toHaveValue("open");
    await action(officer,"ফিল্টার সরান").click();
    await expect(officer.locator('select[name="status"]')).toHaveValue("");
    await farmer.getByRole("link",exact("পরামর্শ চাইুন")).click();
    await expect(farmer.locator('details[open] [name="crop"]')).toBeVisible();
    const suffix=`${name}-${tag}`;
    stage="advisory and notice";
    const topic="আমন ধানের পাতা হলুদ হয়ে যাচ্ছে এবং কয়েক দিনের মধ্যে পুরো জমিতে ছড়িয়ে পড়ছে "+suffix;
    const answer="পরামর্শ পরীক্ষার উত্তর "+suffix;
    await go(farmer,"কৃষি পরামর্শ");
    let lostResponse = false;
    if (name === "desktop") await farmer.route("http://127.0.0.1:8100/api/advisories", async (route) => {
      if (route.request().method() !== "POST" || lostResponse) return route.continue();
      lostResponse = true;
      const request = route.request();
      const headers = new Headers(await request.allHeaders());
      const responseHeaders = { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Credentials": "true" };
      const response = await fetch(request.url(), {
        method: "POST", headers, body: request.postData(), signal: AbortSignal.timeout(12_000),
      });
      if (response.status !== 201) return route.fulfill({status:response.status, body:await response.text(),
        contentType:"application/json", headers:responseHeaders});
      await route.fulfill({status:503,json:{message:"Response lost in transit"},headers:responseHeaders});
    });
    await newRecord(farmer,{crop:"আমন ধান",area:"নারায়ণগঞ্জ",title:topic,description:"জমির কয়েকটি ধান গাছের পাতায় হলুদ দাগ দেখা যাচ্ছে।"},name === "desktop");
    await expect(article(farmer,topic)).toBeVisible();
    await expect(article(farmer,topic)).toHaveCount(1);
    await go(officer,"কৃষি পরামর্শ");
    await recordLink(article(officer,topic)).click();
    await action(officer,"দায়িত্ব নিন").click();
    await fill(officer,{message:answer});
    await officer.locator('[name="resolve"]').check();
    await action(officer,"উত্তর পাঠান").click();
    await expect(officer.getByText(answer,{exact:true})).toBeVisible();
    await farmer.bringToFront();
    const bell = farmer.locator(".dashboard-bell");
    await expect(bell.locator(".dashboard-bell-count")).toBeVisible();
    await bell.click();
    await expect(farmer.getByRole("heading",exact("নোটিফিকেশন"))).toBeVisible();
    await article(farmer,"পরামর্শের উত্তর").getByRole("link",exact("রেকর্ড খুলুন")).click();
    await expect(farmer).toHaveURL(/section=advisories&record=\d+/);
    await expect(article(farmer,topic).getByText(answer,{exact:true})).toBeVisible();
    await expect(bell.locator(".dashboard-bell-count")).toHaveCount(0);
    await layout(farmer);
    console.log(name+": advisory and notification passed");

    stage="marketplace order";
    const product="পরীক্ষার সেচ পাম্প "+suffix;
    await go(vendor,"কৃষি উপকরণ");
    await linkIn(vendor, "পণ্য বা কৃষিযন্ত্র যোগ করুন").click();
    await fill(vendor,{name:product,description:"ডেমো পণ্য",area:"নারায়ণগঞ্জ",price:"50.25",stock:"5"});
    await vendor.locator('select[name="category"]').selectOption("machinery");
    await vendor.locator('select[name="condition"]').selectOption("new");
    await action(vendor,"পণ্য প্রকাশ করুন").click();
    await expect(vendor.getByText("পণ্যটি প্রকাশিত হয়েছে",{exact:true})).toBeVisible();
    const publicProduct = await linkIn(vendor,"ক্রেতারা যেভাবে দেখবেন").getAttribute("href");
    await home.goto(publicProduct);
    await expect(home.getByRole("heading",exact(product))).toBeVisible();
    await expect(article(vendor,product)).toContainText("মজুত · ৫");
    await go(farmer,"কৃষি উপকরণ");
    const item=article(farmer,product);
    await item.getByLabel("পরিমাণ",{exact:true}).fill("2");
    await expect(item.getByText("মোট দাম ৳১০০.৫০",{exact:true})).toBeVisible();
    await action(item,"অর্ডার দিন").click();
    await expect(farmer.getByText("পরিবর্তন সংরক্ষিত হয়েছে।")).toBeVisible();
    await go(vendor,"অর্ডার");
    await action(article(vendor,product),"গৃহীত").click();
    await expect(article(vendor,product).locator(".status-pill")).toHaveText("গৃহীত");
    await go(farmer,"অর্ডার");
    await recordLink(article(farmer,product)).click();
    await expect(farmer).toHaveURL(/section=orders&record=\d+/);
    await expect(linkIn(farmer,"তালিকায় ফিরুন")).toBeVisible();
    await expect(article(farmer,product).getByText("গৃহীত",{exact:true})).toBeVisible();
    await layout(farmer);
    console.log(name+": product, purchase and status passed");

    stage="crop enquiry";
    const crop="লাউ "+suffix, reply="ফসলের পরীক্ষামূলক উত্তর "+suffix;
    await go(farmer,"ফসলের তালিকা");
    await linkIn(farmer, "বিক্রির জন্য ফসল তালিকাভুক্ত করুন").click();
    await farmer.getByRole("combobox",exact("ফসলের নাম")).selectOption("other");
    await farmer.getByLabel("নিজের ফসলের নাম",{exact:true}).fill(crop);
    await fill(farmer,{quantity:"40",district:"নারায়ণগঞ্জ",upazila:"সোনারগাঁ",price:"32",available_on:"2026-12-25"});
    await action(farmer,"ফসল প্রকাশ করুন").click();
    await expect(farmer.getByText("আপনার ফসল প্রকাশিত হয়েছে",{exact:true})).toBeVisible();
    await go(company,"ফসলের তালিকা");
    await fill(company,{crop});
    await action(company,"খুঁজুন").click();
    await expect(article(company,crop)).toBeVisible();
    await recordLink(article(company,crop)).click();
    await expect(company).toHaveURL(/section=listings&record=\d+/);
    const listing=article(company,crop);
    await listing.locator("summary").click();
    await fill(listing,{quantity:"7",message:"সাত কেজি নেওয়ার আগ্রহ আছে।"});
    await action(listing,"আগ্রহ পাঠান").click();
    await expect(company.getByText("পরিবর্তন সংরক্ষিত হয়েছে।")).toBeVisible();
    await go(farmer,"ক্রয়ের আগ্রহ");
    await recordLink(article(farmer,crop)).click();
    await fill(farmer,{reply});
    await action(farmer,"উত্তর পাঠান").click();
    await expect(article(farmer,crop)).toContainText(reply);
    await go(company,"ক্রয়ের আগ্রহ");
    await recordLink(article(company,crop)).click();
    await expect(article(company,crop)).toContainText(reply);
    await go(farmer,"ফসলের তালিকা");
    await expect(article(farmer,crop)).toContainText("পরিমাণ · ৪০.০০ / কেজি");
    console.log(name+": enquiry, response and unchanged quantity passed");

    if (!dashboardOnly) {
    stage="admin approval and quote";
    const pending=await open();
    const email=`pending-${name}-${tag}@agriculms.test`;
    await login(pending,email);
    await expect(pending.getByText("কৃষি কর্মকর্তা · অনুমোদনের অপেক্ষায়")).toBeVisible();
    await expect(menu(pending)).toHaveCount(0);
    await go(admin,"ব্যবহারকারী");
    const application=admin.getByRole("article").filter({hasText:email});
    admin.once("dialog",dialog=>dialog.accept());
    await action(application,"অনুমোদন দিন").click();
    await expect(application.getByText("সক্রিয়",{exact:true})).toBeVisible();
    await pending.reload();
    await expect(pending.getByText("কৃষি কর্মকর্তা · সক্রিয়",{exact:true})).toBeVisible();
    await openMenu(pending);
    await expect(menu(pending).getByRole("link",exact("কৃষি পরামর্শ"))).toBeVisible();
    await go(pending,"কৃষি পরামর্শ");
    await go(admin,"কার্যক্রম");
    await expect(admin.getByRole("heading",exact("অ্যাকাউন্ট সক্রিয় করা হয়েছে")).first()).toBeVisible();
    await go(admin,"সিস্টেমের অবস্থা");
    const postgres = admin.locator(".metric-tile").filter({hasText:"PostgreSQL"});
    await expect(postgres).toContainText("সংযোগ পরীক্ষা সফল");
    await admin.route("http://127.0.0.1:8100/api/admin/system", route => route.fulfill({status:503,json:{message:"Unavailable"},headers:{
      "Access-Control-Allow-Origin":baseURL,"Access-Control-Allow-Credentials":"true",
    }}));
    await action(admin,"আবার যাচাই করুন").click();
    await expect(admin.getByText("সংযোগ পাওয়া যাচ্ছে না",{exact:true})).toBeVisible();
    await expect(postgres).toContainText("যাচাই করা যায়নি");
    await admin.unroute("http://127.0.0.1:8100/api/admin/system");
    await go(admin,"বাজারদর");
    const quote="পরীক্ষার আলু "+suffix, source="ডেমো উৎস "+suffix;
    const observedOn = new Intl.DateTimeFormat("sv-SE", { timeZone:"Asia/Dhaka", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date());
    const quotePanel=admin.locator("details").filter({hasText:"নতুন রেকর্ড"});
    await quotePanel.locator("summary").click();
    await fill(quotePanel,{product:quote,market:"নারায়ণগঞ্জ",unit:"কেজি",price:"28.50",observed_on:observedOn,source});
    await quotePanel.locator('[name="is_demo"]').check();
    await action(quotePanel,"সংরক্ষণ করুন").click();
    await expect(article(admin,quote)).toContainText(source);
    await home.goto("/updates");
    const publicQuote=home.getByRole("listitem").filter({has:home.getByRole("heading",exact(quote))});
    await expect(publicQuote).toContainText(source);
    await expect(publicQuote.locator("time")).toHaveAttribute("datetime",observedOn);
    await expect(publicQuote).toContainText("ডেমো তথ্য");
    await layout(home);
    console.log(name+": admin approval and public demo market price passed");

    stage="public updates, language, and independent failures";
    const weather = home.getByRole("region", exact("এলাকার আবহাওয়া"));
    await expect(weather).toContainText("Open-Meteo",{timeout:16_000});
    await expect(weather).toContainText(/সংগ্রহের সময়.+Asia\/Dhaka/);
    await home.goto("/");
    await home.getByLabel("এলাকা বাছুন").selectOption("chattogram");
    await home.getByRole("link",exact("সব বাজারদর দেখুন")).click();
    await expect(home).toHaveURL(/\/updates\?area=chattogram$/);
    await expect(weather).toContainText("চট্টগ্রাম");
    await expect(weather).toContainText("Open-Meteo",{timeout:16_000});

    const headers={"Access-Control-Allow-Origin":baseURL};
    const weatherURL="http://127.0.0.1:8100/api/weather?*";
    const priceURL="http://127.0.0.1:8100/api/prices?*";
    let slowWeatherStarted=false;
    let releaseSlowWeather, finishSlowWeather;
    const slowWeatherGate=new Promise(resolve => { releaseSlowWeather=resolve; });
    const slowWeatherDone=new Promise(resolve => { finishSlowWeather=resolve; });
    await home.route(weatherURL, async (route) => {
      const area = new URL(route.request().url()).searchParams.get("area");
      if (area === "rajshahi") return route.fulfill({status:503,json:{message:"Unavailable"},headers});
      if (area === "dhaka") { slowWeatherStarted=true; await slowWeatherGate; }
      await route.fulfill({json:{area,source:"Open-Meteo",retrieved_at:"2026-12-06T15:30:00+06:00",stale:false,
        current:{temperature_2m:area === "dhaka" ? 39 : 23,weather_code:0},units:{temperature_2m:"°C"}},headers}).catch(() => {});
      if (area === "dhaka") finishSlowWeather();
    });
    const picker=home.getByLabel("এলাকা বাছুন");
    await picker.selectOption("dhaka");
    await expect.poll(() => slowWeatherStarted).toBe(true);
    await picker.selectOption("chattogram");
    await picker.selectOption("narayanganj");
    await expect(weather).toContainText("২৩°C");
    releaseSlowWeather();
    await slowWeatherDone;
    await expect(weather).not.toContainText("৩৯°C");
    await expect(publicQuote).toBeVisible();
    await picker.selectOption("rajshahi");
    await expect(weather.getByRole("alert")).toContainText("আবহাওয়ার তথ্য পাওয়া যায়নি।");
    await expect(weather.getByRole("button",exact("আবার চেষ্টা করুন"))).toBeVisible();
    await home.route(priceURL, route => route.fulfill({status:500,json:{message:"Unavailable"},headers}));
    await picker.selectOption("narayanganj");
    await expect(weather).toContainText("২৩°C");
    await expect(home.getByText("বাজারদর লোড করা যায়নি।",{exact:true})).toBeVisible();
    await home.unroute(priceURL);
    await home.getByRole("region",exact("প্রকাশিত বাজারদর")).getByRole("button",exact("আবার চেষ্টা করুন")).click();
    await expect(publicQuote).toBeVisible();
    await layout(home);
    await home.getByLabel("ভাষা").selectOption("en");
    await expect(home.getByRole("heading",exact("Weather and market prices"))).toBeVisible();
    await expect(home.getByRole("region",exact("Local weather"))).toContainText("Narayanganj");
    await layout(home);
    await home.goto("/");
    await expect(home.getByRole("heading",exact("Farming information for your area"))).toBeVisible();
    await expect(home.getByRole("link",exact("List a crop for sale"))).toHaveAttribute("href", "/guest?mode=crop");
    await expect(home.getByRole("link",exact("Browse the crop market"))).toHaveAttribute("href", "/crops");
    await layout(home);
    await home.getByLabel("Language").selectOption("bn");
    console.log(name+": weather, market states, area context, navigation and both languages passed");

    if (name === "desktop") {
      stage="registration, language, profile and expired session";
      const registered=await open();
      const email=`signup-${tag}@agriculms.test`;
      await registered.goto("/account?mode=register");
      await fill(registered,{name:"পরীক্ষার কৃষক",email,password});
      await registered.getByLabel("ভাষা").selectOption("en");
      await expect(registered.locator('[name="name"]')).toHaveValue("পরীক্ষার কৃষক");
      await expect(registered.locator('[name="role"] option[value="admin"]')).toHaveCount(0);
      await action(registered,"Create account").click();
      await expect(registered.getByText("Farmer · Active",{exact:true})).toBeVisible();
      await registered.getByLabel("Language").selectOption("bn");
      await menu(registered).getByRole("link",exact("প্রোফাইল")).click();
      await fill(registered,{name:"পরিবর্তিত পরীক্ষার নাম"});
      await action(registered,"প্রোফাইল সংরক্ষণ করুন").click();
      await expect(registered.getByText("প্রোফাইল সংরক্ষিত হয়েছে।")).toBeVisible();
      await registered.reload();
      await expect(registered.locator('[name="name"]')).toHaveValue("পরিবর্তিত পরীক্ষার নাম");
      const expire=fixture.slice(0,fixture.indexOf("foreach")) + `
        $id = App\\Models\\User::where('email', getenv('BROWSER_TEST_EMAIL'))->value('id');
        $changed = Illuminate\\Support\\Facades\\DB::table('sessions')->where('user_id', $id)->update(['last_activity' => 1]);
        if (!$changed) exit(3);
      `;
      execFileSync(".tools/php/php.exe", [], {input:expire,env:{...process.env,DB_DATABASE:"agriculms_test",BROWSER_TEST_EMAIL:email}});
      await menu(registered).getByRole("link",exact("সারাংশ")).click();
      await expect(registered.getByText("সেশন শেষ হয়েছে। আবার লগইন করুন।")).toBeVisible();
      await expect(action(registered,"লগইন করুন")).toBeVisible();
      await registered.goto("/account?section=advisories&create=1");
      await fill(registered,{email,password});
      await action(registered,"লগইন করুন").click();
      await expect(registered.locator('details[open] [name="crop"]')).toBeVisible();
      console.log(name+": registration, language, profile and expired session passed");
    }

    }
    if (name === "desktop" && captures) {
      for (const [role, filename] of Object.entries({farmer:"02-farmer",officer:"03-officer",vendor:"04-vendor",company:"05-company",admin:"06-admin"})) {
        await go(pages[role],"সারাংশ");
        await expect(pages[role].getByRole("heading",exact(role === "vendor" ? "অর্ডারের করণীয়" : "সাম্প্রতিক কাজ"))).toBeVisible();
        await capture(pages[role],filename);
      }
    }
    if (name === "phone" && captures) {
      await go(farmer,"সারাংশ");
      await expect(farmer.getByRole("heading",exact("সাম্প্রতিক কাজ"))).toBeVisible();
      await capture(farmer,"07-farmer-mobile",true);
    }
    stage="five role logout";
    for (const page of Object.values(pages)) await logout(page);
    console.log(name+": five role login/menu/logout and viewport layout passed");
  } catch (error) {
    console.error(name+" failed during "+stage);
    let i=0;
    for (const page of opened) await page.screenshot({path:`.tools/browser-qa/${name}-failure-${++i}.png`,fullPage:true}).catch(()=>{});
    throw error;
  } finally {
    for (const page of opened) await page.context().close();
  }
}
} finally { await browser.close(); }
