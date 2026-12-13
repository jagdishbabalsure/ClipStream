const { chromium, request } = require("playwright");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

(async () => {
  const origin = process.argv[2] ?? "http://127.0.0.1:4173";
  const browser = await chromium.launch({ channel: "msedge" });
  const independent = await request.newContext({ baseURL: origin });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const username = "session_" + randomBytes(5).toString("hex");
    const password = "clipstream-session-qa-123";
    const api = page.request;
    const options = { headers: { Origin: origin } };

    assert.equal((await api.post(origin + "/api/auth/register", {
      data: { username, email: username + "@example.test", password },
    })).status(), 201);
    assert.equal((await api.get(origin + "/api/users/me")).status(), 401);

    await page.goto(origin);
    await page.getByRole("link", { name: "Account", exact: true }).click();
    await page.getByLabel("Username or email").fill(username);
    await page.getByLabel("Password", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Invalid username, email or password." }).waitFor();
    await page.getByLabel("Password", { exact: true }).fill(password);

    const signedIn = page.waitForResponse(result => result.url().endsWith("/api/auth/login"));
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const login = await signedIn;
    assert.equal(login.status(), 200);
    const { accessToken } = await login.json();
    await page.getByRole("heading", { name: "Your account" }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);

    await page.getByLabel("Display name").fill("ClipStream QA");
    await page.getByLabel("Bio").fill("Testing profile persistence");
    await page.getByRole("button", { name: "Save profile", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Profile saved." }).waitFor();
    await page.getByLabel("Outdoors", { exact: true }).check();
    await page.getByRole("button", { name: "Save interests", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Interests saved." }).waitFor();

    const refreshCookie = async () =>
      (await page.context().cookies()).find(cookie => cookie.name === "clipstream_refresh");
    const firstCookie = await refreshCookie();
    assert(firstCookie.httpOnly);
    assert.equal(firstCookie.sameSite, "Strict");

    const refresh = page.waitForResponse(result => result.url().endsWith("/api/auth/refresh"));
    await page.reload();
    assert.equal((await refresh).status(), 200);
    await page.getByRole("heading", { name: "Your account" }).waitFor();
    assert.notEqual((await refreshCookie()).value, firstCookie.value);
    assert.equal(await page.getByLabel("Display name").inputValue(), "ClipStream QA");
    assert.equal(await page.getByLabel("Bio").inputValue(), "Testing profile persistence");
    assert(await page.getByLabel("Outdoors", { exact: true }).isChecked());

    const [header, payload, signature] = accessToken.split(".");
    const tampered = [header, payload, (signature[0] === "A" ? "B" : "A") + signature.slice(1)].join(".");
    assert.equal((await api.get(origin + "/api/users/me", {
      headers: { Authorization: "Bearer " + tampered },
    })).status(), 401);
    assert.equal((await api.get(origin + "/api/users/admin/unknown", {
      headers: { Authorization: "Bearer " + accessToken },
    })).status(), 403);

    const foreign = await api.post(origin + "/api/auth/refresh", { headers: { Origin: "https://example.test" } });
    assert.equal(foreign.status(), 403);
    const replay = await independent.post("/api/auth/refresh", {
      headers: { Origin: origin, Cookie: "clipstream_refresh=" + firstCookie.value },
    });
    assert.equal(replay.status(), 401);
    assert.equal((await api.post(origin + "/api/auth/refresh", options)).status(), 401);

    await page.reload();
    await page.getByLabel("Username or email").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("heading", { name: "Your account" }).waitFor();
    const loggedOutCookie = (await refreshCookie()).value;
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByRole("heading", { name: "Sign in" }).waitFor();
    assert.equal(await refreshCookie(), undefined);
    assert.equal((await independent.post("/api/auth/refresh", {
      headers: { Origin: origin, Cookie: "clipstream_refresh=" + loggedOutCookie },
    })).status(), 401);
    console.log("PASS login, protected profile, refresh on reload, cookie rotation, replay revocation, JWT rejection, origin check and logout.");
  } finally {
    await independent.dispose();
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
