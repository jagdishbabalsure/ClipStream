const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

(async () => {
  const base = process.argv[2] ?? "http://127.0.0.1:4173";
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const page = await browser.newPage();
    const api = page.request;
    const feed = await (await api.get(base + "/api/feed/latest?limit=1")).json();
    const video = feed.items[0].id;
    const path = base + "/api/engagement/videos/" + video + "/like";
    const initial = await (await api.get(path)).json();
    assert.equal(initial.liked, false);
    assert.equal((await api.put(path)).status(), 401);

    const username = "like_" + randomBytes(6).toString("hex");
    const password = "clipstream-like-qa-123";
    assert.equal((await api.post(base + "/api/auth/register", {
      data: { username, email: username + "@example.test", password },
    })).status(), 201);
    await page.goto(base + "/account");
    await page.getByLabel("Username or email").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    const login = page.waitForResponse(response => response.url().endsWith("/api/auth/login") && response.status() === 200);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const { accessToken } = await (await login).json();
    await page.getByRole("heading", { name: "Your account" }).waitFor();
    await page.getByRole("link", { name: "Home", exact: true }).click();

    const clip = page.getByRole("article").first();
    await clip.getByRole("button", { name: "Like clip", exact: true }).click();
    await clip.getByRole("button", { name: "Unlike clip" }).waitFor();
    const options = { headers: { Authorization: "Bearer " + accessToken } };
    const repeats = await Promise.all([api.put(path, options), api.put(path, options)]);
    for (const result of repeats) {
      assert.equal(result.status(), 200);
      assert.deepEqual(await result.json(), { liked: true, count: initial.count + 1 });
    }

    await page.reload();
    await clip.getByRole("button", { name: "Unlike clip" }).click();
    await clip.getByRole("button", { name: "Like clip", exact: true }).waitFor();
    assert.deepEqual(await (await api.delete(path, options)).json(), initial);
    assert.deepEqual(await (await api.get(path)).json(), initial);
    console.log("PASS likes, reload persistence, concurrent duplicate requests, unlike and guest authorization.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
