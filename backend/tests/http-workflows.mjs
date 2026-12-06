import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const frontend = "http://127.0.0.1:3000";
const password = randomUUID();
const suffix = randomUUID().slice(0, 8);
const demoPassword = readFileSync("backend/.env.demo", "utf8").match(/^AGRICULMS_DEMO_PASSWORD=(.*)$/m)[1].trim();
const client = () => new Map();

async function request(jar, path, expected, method = "GET", body, port = 8001, csrf = true) {
  const headers = { Accept: "application/json", Origin: frontend, "Accept-Language": "bn" };
  if (method !== "GET" && csrf) {
    await request(jar, "/sanctum/csrf-cookie", 204, "GET", undefined, port);
    headers["X-XSRF-TOKEN"] = decodeURIComponent(jar.get("XSRF-TOKEN"));
  }
  if (body) headers["Content-Type"] = "application/json";
  if (jar.size) headers.Cookie = [...jar].map(([key, value]) => key + "=" + value).join("; ");
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: body && JSON.stringify(body) });
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split("; ", 1)[0];
    const split = pair.indexOf("=");
    jar.set(pair.slice(0, split), pair.slice(split + 1));
  }
  assert.ok([expected].flat().includes(response.status), `${method} ${path}: ${response.status} expected ${expected}`);
  assert.equal(response.headers.get("access-control-allow-origin"), frontend);
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  return { status: response.status, data: response.status === 204 ? null : await response.json() };
}
const post = (jar, path, data, expected = 200, port = 8001) => request(jar, "/api" + path, expected, "POST", data, port);
const get = (jar, path, expected = 200, port = 8001) => request(jar, "/api" + path, expected, "GET", undefined, port);
const patch = (jar, path, data, expected = 200) => request(jar, "/api" + path, expected, "PATCH", data);
const login = (jar, email, secret = password, port = 8001) => post(jar, "/login", { email, password: secret }, 200, port);
const email = (name) => `${name}-${suffix}@agriculms.test`;

for (const role of ["farmer", "officer", "vendor", "company", "admin"]) {
  const jar = client();
  assert.equal((await login(jar, role + "@agriculms.test", demoPassword, 8000)).data.role, role);
  assert.equal((await get(jar, "/me", 200, 8000)).data.role, role);
  assert.ok((await get(jar, "/overview", 200, 8000)).data.counts);
}
console.log("Five demo role sessions and PostgreSQL dashboard metrics passed.");
for (const path of ["/", "/account", "/account?section=advisories&record=1", "/updates"]) {
  const response = await fetch(frontend + path);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /AGRICULMS/);
}
const preflight = await fetch("http://127.0.0.1:8001/api/login", { method: "OPTIONS", headers: {
  Origin: frontend, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-xsrf-token, content-type",
} });
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get("access-control-allow-origin"), frontend);
await request(client(), "/api/login", 419, "POST", { email: email("admin"), password }, 8001, false);
console.log("Frontend routes, CORS preflight and real CSRF rejection passed.");

const source = `<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
if (Illuminate\\Support\\Facades\\DB::connection()->getDatabaseName() !== 'agriculms_test') exit(1);
(new App\\Models\\User)->forceFill([
    'name' => 'HTTP test admin', 'email' => getenv('HTTP_TEST_EMAIL'),
    'password' => getenv('HTTP_TEST_PASSWORD'), 'role' => 'admin', 'status' => 'active',
])->save();`;
execFileSync(".tools/php/php.exe", [], {
  cwd: process.cwd(),
  input: source.replace("vendor/autoload.php", "backend/vendor/autoload.php").replace("bootstrap/app.php", "backend/bootstrap/app.php"),
  env: { ...process.env, DB_DATABASE: "agriculms_test", HTTP_TEST_EMAIL: email("admin"), HTTP_TEST_PASSWORD: password },
  stdio: ["pipe", "pipe", "pipe"],
});
const admin = client();
await login(admin, email("admin"));
const sessions = {};
for (const [name, role] of Object.entries({ farmer: "farmer", other: "farmer", officer: "officer", rival: "officer", vendor: "vendor", company: "company" })) {
  const jar = sessions[name] = client();
  const { data } = await post(jar, "/register", { name, email: email(name), password, role, locale: "bn" }, 201);
  if (role !== "farmer") {
    await get(jar, "/overview", 403);
    await patch(admin, "/admin/users/" + data.id, { status: "active" });
  }
  await get(jar, "/overview");
}
const { farmer, other, officer, rival, vendor, company } = sessions;
const { data: advisory } = await post(farmer, "/advisories", {
  crop: "আমন ধান", area: "নারায়ণগঞ্জ", title: "আমার আমন ধানের পাতা হলুদ হয়ে যাচ্ছে।", description: "স্বয়ংক্রিয় ডেমো পরীক্ষা",
}, 201);
const claimPath = `/advisories/${advisory.id}/claim`;
const claims = await Promise.all([post(officer, claimPath, {}, [200, 409], 8001), post(rival, claimPath, {}, [200, 409], 8002)]);
assert.deepEqual(claims.map(x => x.status).sort(), [200, 409]);
await post(claims[0].status === 200 ? officer : rival, `/advisories/${advisory.id}/replies`, { message: "ডেমো উত্তর", resolve: true });
await post(farmer, "/logout", {}, 204);
await get(farmer, "/advisories/" + advisory.id, 401);
await login(farmer, email("farmer"));
assert.equal((await get(farmer, "/advisories/" + advisory.id)).data.replies[0].message, "ডেমো উত্তর");
await get(other, "/advisories/" + advisory.id, 403);
const notice = (await get(farmer, "/notices")).data.data[0];
await patch(farmer, "/notices/" + notice.id, {});
console.log("Parallel claim, persisted replies after logout, ownership and notifications passed.");

const { data: product } = await post(vendor, "/products", { name: "কোদাল " + suffix, description: "পরীক্ষা", category: "যন্ত্র", unit: "টি", price: "150.00", stock: 1, available: true }, 201);
const order = { product_id: product.id, quantity: 1, price: "150.00", submission: randomUUID() };
const otherOrder = { ...order, submission: randomUUID() };
const results = await Promise.all([post(farmer, "/orders", order, [201, 409], 8001), post(other, "/orders", otherOrder, [201, 409], 8002)]);
assert.deepEqual(results.map(x => x.status).sort(), [201, 409]);
const winner = results[0].status === 201 ? farmer : other;
const winnerInput = winner === farmer ? order : otherOrder;
const orderId = results.find(x => x.status === 201).data.id;
assert.equal((await post(winner, "/orders", winnerInput)).data.id, orderId);
const orderPath = "/orders/" + orderId;
const cancellation = await Promise.all([
  request(vendor, "/api" + orderPath, 200, "PATCH", { status: "cancelled" }, 8001),
  request(winner, "/api" + orderPath, 200, "PATCH", { status: "cancelled" }, 8002),
]);
assert.ok(cancellation.every(x => x.data.status === "cancelled"));
assert.equal((await get(vendor, "/products?q=" + suffix)).data.data[0].stock, 1);
console.log("Parallel last-unit order, idempotent retry, parallel cancellation and restored stock passed.");

const listing = { crop: "লাউ", district: "নারায়ণগঞ্জ", upazila: "সোনারগাঁ", unit: "কেজি", price: "30.00", quantity: "30.00", available_on: "2026-12-15", status: "open" };
const listingId = (await post(farmer, "/listings", listing, 201)).data.id;
const enquiryPath = `/listings/${listingId}/enquiries`;
const enquiryId = (await post(company, enquiryPath, { quantity: "10.00", message: "ডেমো আগ্রহ" }, 201)).data.id;
await post(farmer, `/enquiries/${enquiryId}/reply`, { reply: "ডেমো উত্তর" });
assert.equal((await get(company, "/enquiries/" + enquiryId)).data.status, "answered");
assert.equal((await get(farmer, "/listings")).data.data[0].quantity, "30.00");
await patch(farmer, "/listings/" + listingId, { ...listing, status: "closed" });
await post(company, enquiryPath, { quantity: "10.00", message: "পরীক্ষা" }, 409);
const target = (await get(company, "/me")).data.id;
await patch(admin, "/admin/users/" + target, { status: "suspended" });
await get(company, "/enquiries", 401);
console.log("Crop enquiry and reply, unchanged stock, closed listing and old suspended session passed.");
