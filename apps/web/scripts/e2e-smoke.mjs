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
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
