import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const output = path.resolve("apps/web/out");
const mime = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".ico": "image/x-icon",
};
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://127.0.0.1").pathname);
    let file = path.resolve(output, "." + pathname);
    if (file !== output && !file.startsWith(output + path.sep)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    try {
      const info = await import("node:fs/promises").then(fs => fs.stat(file));
      if (info.isDirectory()) file = path.join(file, "index.html");
    } catch {
      if (!path.extname(file)) file = path.join(file, "index.html");
    }
    const body = await readFile(file);
    response.writeHead(200, { "content-type": mime[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
});

await new Promise(resolve => server.listen(4173, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));

  const home = await page.goto("http://127.0.0.1:4173/");
  if (!home?.ok()) throw new Error("Home page did not load successfully.");
  await page.getByRole("heading", { name: "إدارة أعمالك تبدأ من هنا" }).waitFor();
  await page.getByRole("link", { name: "تسجيل الدخول" }).waitFor();
  await page.getByRole("link", { name: "إنشاء حساب جديد" }).waitFor();

  await page.goto("http://127.0.0.1:4173/login/");
  const login = page.locator("form");
  await login.getByLabel("البريد الإلكتروني").fill("not-an-email");
  await login.getByLabel("كلمة المرور").fill("valid-pass-123");
  if (await login.evaluate(form => form.checkValidity())) throw new Error("Login form accepted an invalid email.");
  await login.getByLabel("البريد الإلكتروني").fill("merchant@example.com");
  await login.getByLabel("كلمة المرور").fill("");
  if (await login.evaluate(form => form.checkValidity())) throw new Error("Login form accepted an empty password.");

  await page.goto("http://127.0.0.1:4173/signup/");
  const signup = page.locator("form");
  await signup.getByLabel("الاسم الكامل").fill("Test Merchant");
  await signup.getByLabel("اسم النشاط التجاري").fill("X");
  await signup.getByLabel("البريد الإلكتروني").fill("merchant@example.com");
  await signup.getByLabel("كلمة المرور").fill("valid-pass-123");
  if (await signup.evaluate(form => form.checkValidity())) throw new Error("Signup form accepted a one-character business name.");

  const routes = ["setup-business","customers","suppliers","products","invoices","invoices/new","purchases","expenses","debts","reports","subscription","settings","admin/subscriptions"];
  for (const route of routes) {
    // Fetch static route documents directly: protected screens intentionally redirect
    // unauthenticated browser sessions to /login after hydration.
    const result = await page.request.get(`http://127.0.0.1:4173/${route}/`);
    if (!result.ok()) throw new Error(`Route failed to load: /${route}/ (HTTP ${result.status()})`);
  }
  if (errors.length) throw new Error("Browser runtime errors: " + errors.join(" | "));
  console.log("DAFAK browser acceptance smoke tests passed: guest entry, login/signup validation, responsive viewport, and 13 application routes.");


// Authenticated browser flows use deterministic Supabase HTTP mocks. No real account,
// credentials, database, or external Supabase project is contacted by these tests.
const testUser = {
  id: "11111111-2222-4333-8444-555555555555",
  aud: "authenticated",
  role: "authenticated",
  email: "merchant@example.com",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { full_name: "Test Merchant", business_name: "Test Store" },
  created_at: "2026-01-01T00:00:00.000Z",
};
const base64url = value => Buffer.from(value).toString("base64url");
const testJwt = [
  base64url(JSON.stringify({ alg: "HS256", typ: "JWT" })),
  base64url(JSON.stringify({ sub: testUser.id, role: "authenticated", aud: "authenticated", exp: 4102444800, iat: 1767225600, email: testUser.email })),
  "browser-test-signature",
].join(".");
const testSession = {
  access_token: testJwt,
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: "browser-test-refresh-token",
  user: testUser,
};

async function mockSupabase(page, { signupSession = true, member = true } = {}) {
  const calls = [];
  let hasMembership = member;
  await page.route("https://example.supabase.co/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    calls.push({ method, pathname: url.pathname });
    const json = (body, status = 200) => route.fulfill({
      status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
      body: JSON.stringify(body),
    });
    if (method === "OPTIONS") return route.fulfill({
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
        "access-control-allow-headers": "authorization,apikey,content-type,x-client-info,prefer",
      },
    });
    if (url.pathname === "/auth/v1/token") return json(testSession);
    if (url.pathname === "/auth/v1/signup") {
      return json(signupSession ? testSession : { user: testUser, session: null });
    }
    if (url.pathname === "/auth/v1/user") return json(testUser);
    if (url.pathname === "/rest/v1/business_members") {
      if (!hasMembership) return json([]);
      return url.searchParams.get("select") === "id"
        ? json([{ id: "membership-test-id" }])
        : json([{ business_id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" }]);
    }
    if (["/rest/v1/invoices", "/rest/v1/expenses", "/rest/v1/payments"].includes(url.pathname)) return json([]);
    if (url.pathname === "/rest/v1/rpc/create_business") {
      hasMembership = true;
      return json(null);
    }
    return json({ message: "Unexpected mocked Supabase request", path: url.pathname }, 500);
  });
  return calls;
}

const authPageErrors = [];
const authPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
authPage.on("pageerror", error => authPageErrors.push(error.message));

// Successful login verifies the auth user, resolves business membership, and
// navigates into the authenticated dashboard.
const loginCalls = await mockSupabase(authPage, { member: true });
await authPage.goto("http://127.0.0.1:4173/login/");
await authPage.getByLabel("البريد الإلكتروني").fill("merchant@example.com");
await authPage.getByLabel("كلمة المرور").fill("valid-pass-123");
await authPage.getByRole("button", { name: "دخول" }).click();
await authPage.getByRole("heading", { name: "مرحباً بك في دفعك" }).waitFor({ timeout: 10000 });
await authPage.locator(".data-error").waitFor({ state: "hidden", timeout: 10000 });
if (!["/rest/v1/invoices", "/rest/v1/expenses", "/rest/v1/payments"].every(path => loginCalls.some(call => call.pathname === path))) {
  throw new Error("Authenticated dashboard did not load all financial summary datasets.");
}
if (!loginCalls.some(call => call.pathname === "/auth/v1/token")
  || !loginCalls.some(call => call.pathname === "/auth/v1/user")
  || !loginCalls.some(call => call.pathname === "/rest/v1/business_members")) {
  throw new Error("Login flow did not complete all expected mocked Supabase requests.");
}
await authPage.close();

// A valid signup without an immediate session must show the email-confirmation
// instruction and must not attempt to create a business prematurely.
const confirmationPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
const confirmationCalls = await mockSupabase(confirmationPage, { signupSession: false });
await confirmationPage.goto("http://127.0.0.1:4173/signup/");
await confirmationPage.getByLabel("الاسم الكامل").fill("Test Merchant");
await confirmationPage.getByLabel("اسم النشاط التجاري").fill("Test Store");
await confirmationPage.getByLabel("البريد الإلكتروني").fill("merchant@example.com");
await confirmationPage.getByLabel("كلمة المرور").fill("valid-pass-123");
await confirmationPage.getByRole("button", { name: "إنشاء الحساب" }).click();
await confirmationPage.getByRole("status").getByText(/تحقق من بريدك الإلكتروني/).waitFor({ timeout: 10000 });
if (confirmationCalls.some(call => call.pathname === "/rest/v1/rpc/create_business")) {
  throw new Error("Signup attempted business creation before email confirmation.");
}
await confirmationPage.close();

// Signup with an active session creates the business once and navigates home.
const activeSignupPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
const activeSignupCalls = await mockSupabase(activeSignupPage, { signupSession: true, member: true });
await activeSignupPage.goto("http://127.0.0.1:4173/signup/");
await activeSignupPage.getByLabel("الاسم الكامل").fill("Test Merchant");
await activeSignupPage.getByLabel("اسم النشاط التجاري").fill("Test Store");
await activeSignupPage.getByLabel("البريد الإلكتروني").fill("merchant@example.com");
await activeSignupPage.getByLabel("كلمة المرور").fill("valid-pass-123");
await activeSignupPage.getByRole("button", { name: "إنشاء الحساب" }).click();
await activeSignupPage.getByRole("heading", { name: "مرحباً بك في دفعك" }).waitFor({ timeout: 10000 });
if (activeSignupCalls.filter(call => call.pathname === "/rest/v1/rpc/create_business").length !== 1) {
  throw new Error("Active signup did not create exactly one business.");
}
await activeSignupPage.close();

// A user who confirmed email signs in without a business, receives the saved
// business name on the setup screen, creates the business once, and reaches home.
const setupPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
const setupCalls = await mockSupabase(setupPage, { member: false });
const setupPageErrors = [];
setupPage.on("pageerror", error => setupPageErrors.push(error.message));
await setupPage.goto("http://127.0.0.1:4173/login/");
await setupPage.getByLabel("البريد الإلكتروني").fill("merchant@example.com");
await setupPage.getByLabel("كلمة المرور").fill("valid-pass-123");
await setupPage.getByRole("button", { name: "دخول" }).click();
await setupPage.getByRole("heading", { name: "إعداد نشاطك التجاري · Business setup" }).waitFor({ timeout: 10000 });
const setupName = setupPage.getByLabel("اسم النشاط التجاري");
await setupName.waitFor({ timeout: 10000 });
if (await setupName.inputValue() !== "Test Store") {
  throw new Error("Business setup did not prefill the business name saved at signup.");
}
await setupPage.getByRole("button", { name: "إنشاء النشاط · Create business" }).click();
await setupPage.getByRole("heading", { name: "مرحباً بك في دفعك" }).waitFor({ timeout: 10000 });
if (setupCalls.filter(call => call.pathname === "/rest/v1/rpc/create_business").length !== 1) {
  throw new Error("First-time business setup did not create exactly one business.");
}
if (setupPageErrors.length) throw new Error("Business setup browser runtime errors: " + setupPageErrors.join(" | "));
await setupPage.close();

if (authPageErrors.length) throw new Error("Authenticated browser runtime errors: " + authPageErrors.join(" | "));
console.log("DAFAK authenticated browser tests passed: login with membership, signup email confirmation, and active-session business creation.");


} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
