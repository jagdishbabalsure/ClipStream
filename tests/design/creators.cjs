const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

(async () => {
  const base = process.argv[2] ?? "http://127.0.0.1:4173";
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const page = await browser.newPage();
    const api = page.request;
    const { items } = await (await api.get(base + "/api/feed/latest?limit=1")).json();
    const creator = items[0].creatorId;
    const profile = await api.get(base + "/api/users/" + creator);
    assert.equal(profile.status(), 200);
    const { displayName, followers } = await profile.json();
    const path = base + "/api/users/" + creator + "/follow";
    assert.equal((await api.put(path)).status(), 401);
    const username = "follow_" + randomBytes(6).toString("hex");
    const password = "clipstream-follow-qa-123";
    assert.equal((await api.post(base + "/api/auth/register", {
      data: { username, email: username + "@example.test", password },
    })).status(), 201);
    await page.goto(base + "/account");
    await page.getByLabel("Username or email").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("heading", { name: "Your account" }).waitFor();
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await page.getByRole("link", { name: "View creator" }).first().click();
    await page.getByRole("heading", { name: displayName, exact: true }).waitFor();
    await page.getByRole("button", { name: "Follow", exact: true }).click();
    await page.getByRole("button", { name: "Unfollow", exact: true }).waitFor();
    await page.getByText(new RegExp("^" + (followers + 1) + " followers")).waitFor();
    await page.reload();
    await page.getByRole("button", { name: "Unfollow", exact: true }).click();
    await page.getByRole("button", { name: "Follow", exact: true }).waitFor();
    await page.getByText(new RegExp("^" + followers + " followers")).waitFor();
    console.log("PASS public creator profile, authorization, follow persistence and unfollow.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
