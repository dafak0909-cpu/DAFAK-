import { access, readFile } from "node:fs/promises";
import path from "node:path";

const output = path.resolve(process.cwd(), "out");
const requiredRoutes = [
  "",
  "login",
  "signup",
  "setup-business",
  "customers",
  "suppliers",
  "products",
  "invoices",
  "invoices/new",
  "purchases",
  "expenses",
  "debts",
  "reports",
  "subscription",
  "settings",
  "admin/subscriptions",
];

const requiredFiles = [
  ...requiredRoutes.map((route) => path.join(output, route, "index.html")),
  path.join(output, "sw.js"),
  path.join(output, "icon.svg"),
];

const failures = [];
for (const file of requiredFiles) {
  try {
    await access(file);
  } catch {
    failures.push(path.relative(output, file) || "index.html");
  }
}

const rootHtmlPath = path.join(output, "index.html");
try {
  const html = await readFile(rootHtmlPath, "utf8");
  if (!html.includes("<html") || !html.includes("</html>")) {
    failures.push("index.html (invalid HTML document)");
  }
} catch {
  // The missing-file check above reports this with the expected route.
}

if (failures.length > 0) {
  console.error("DAFAK static export verification failed:");
  for (const failure of failures) console.error(` - ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`DAFAK static export verified: ${requiredRoutes.length} routes and required PWA assets.`);
}
