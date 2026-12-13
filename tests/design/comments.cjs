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
    const path = base + "/api/engagement/videos/" + items[0].id + "/comments";
    const password = "clipstream-comment-qa-123";
    const unique = randomBytes(6).toString("hex");
    const older = "Older comment " + unique;
    const recent = "<b>Literal comment " + unique + "</b>";
    async function register(username) {
      assert.equal((await api.post(base + "/api/auth/register", {
        data: { username, email: username + "@example.test", password },
      })).status(), 201);
    }
    const owner = "comment_" + unique;
    const other = "other_" + unique;
    await register(owner);
    await register(other);
    assert.equal((await api.post(path, { data: { body: older } })).status(), 401);

    await page.goto(base + "/account");
    await page.getByLabel("Username or email").fill(owner);
    await page.getByLabel("Password", { exact: true }).fill(password);
    const login = page.waitForResponse(response => response.url().endsWith("/api/auth/login") && response.status() === 200);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const { accessToken } = await (await login).json();
    const options = { headers: { Authorization: "Bearer " + accessToken } };
    assert.equal((await api.post(path, { ...options, data: { body: older } })).status(), 201);
    assert.equal((await api.post(path, { ...options, data: { body: " ".repeat(4) } })).status(), 400);
    await page.getByRole("heading", { name: "Your account" }).waitFor();
    await page.getByRole("link", { name: "Home", exact: true }).click();
    const clip = page.getByRole("article").first();
    await clip.getByRole("button", { name: "Comments", exact: true }).click();
    await clip.getByText(older, { exact: true }).waitFor();
    await clip.getByLabel("Write a comment").fill(recent);
    await clip.getByRole("button", { name: "Post comment", exact: true }).click();
    await clip.getByRole("listitem").getByText(recent, { exact: true }).waitFor();

    const first = await (await api.get(path + "?limit=1")).json();
    assert.equal(first.items[0].body, recent);
    assert.equal(first.items[0].canDelete, false);
    const second = await (await api.get(path + "?limit=1&cursor=" + first.nextCursor)).json();
    assert.equal(second.items[0].body, older);
    const deletion = base + "/api/engagement/comments/" + first.items[0].id;
    const otherLogin = await api.post(base + "/api/auth/login", {
      headers: { Origin: base }, data: { identifier: other, password },
    });
    const otherToken = (await otherLogin.json()).accessToken;
    assert.equal((await api.delete(deletion, {
      headers: { Authorization: "Bearer " + otherToken },
    })).status(), 403);

    // Restore the original account after the direct other-account login replaced the browser cookie.
    await api.post(base + "/api/auth/login", {
      headers: { Origin: base }, data: { identifier: owner, password },
    });
    await page.reload();
    await clip.getByRole("button", { name: "Comments", exact: true }).click();
    const ownComment = clip.getByRole("listitem").filter({ hasText: recent });
    await ownComment.getByRole("button", { name: "Delete comment" }).click();
    await ownComment.waitFor({ state: "hidden" });
    assert.equal((await api.delete(deletion, options)).status(), 204);
    assert.equal((await (await api.get(path + "?limit=1")).json()).items[0].body, older);
    console.log("PASS guest reads, browser posting, escaped text, cursor pagination and owner-only deletion.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
