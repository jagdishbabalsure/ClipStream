const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

(async () => {
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const username = "qa_" + randomBytes(6).toString("hex");
    const email = username + "@example.test";
    const base = process.argv[2] ?? "http://127.0.0.1:4173";
    const endpoint = new URL("/api/auth/register", base).href;
    const goodPassword = "clipstream-testing-123";
    const registerButton = page.getByRole("button", { name: "Create account" });
    await page.goto(base);
    await page.getByRole("link", { name: "Create account" }).click();
    await page.getByLabel("Username").fill(username.toUpperCase());
    await page.getByLabel("Email").fill(email.toUpperCase());
    await page.getByLabel("Password").fill(goodPassword);
    const [response] = await Promise.all([
      page.waitForResponse(result => result.url() === endpoint),
      registerButton.click(),
    ]);
    assert.equal(response.status(), 201);
    const body = await response.json();
    assert.deepEqual(Object.keys(body).sort(), ["displayName", "id", "username"]);
    assert.equal(body.username, username);
    await page.getByRole("heading", { name: "Account created" }).waitFor();

    const conflict = await page.request.post(endpoint, {
      data: { username, email, password: goodPassword },
    });
    assert.equal(conflict.status(), 409);
    assert.equal((await conflict.json()).code, "ACCOUNT_EXISTS");

    const invalid = await page.request.post(endpoint, {
      data: { username: "!bad name!", email: "not-an-email", password: "weak" },
    });
    assert.equal(invalid.status(), 400);
    const errors = await invalid.json();
    assert.equal(errors.code, "INVALID_REGISTRATION");
    assert(errors.fieldErrors.some(({field}) => field === "username"));
    assert(errors.correlationId);

    const longUtf8Password = await page.request.post(endpoint, {
      data: { username, email, password: "🔒".repeat(20) },
    });
    assert.equal(longUtf8Password.status(), 400);
    assert.equal((await longUtf8Password.json()).code, "INVALID_PASSWORD");
    console.log("PASS real React registration, normalized username, duplicate conflict, validation and UTF-8 password limit");
    console.log("Test user ID:", body.id);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
