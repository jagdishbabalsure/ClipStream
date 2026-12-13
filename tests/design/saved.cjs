const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

(async () => {
  const base = process.argv[2] ?? "http://127.0.0.1:4173";
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const page = await browser.newPage();
    const api = page.request;
    const clip = (await (await api.get(base + "/api/feed/latest?limit=1")).json()).items[0];
    const path = base + "/api/engagement/videos/" + clip.id + "/save";
    assert.equal((await api.put(path)).status(), 401);
    assert.equal((await api.get(base + "/api/engagement/saved")).status(), 401);
    const username = "saved_" + randomBytes(6).toString("hex");
    const password = "clipstream-save-qa-123";
    assert.equal((await api.post(base + "/api/auth/register", {
      data: { username, email: username + "@example.test", password },
    })).status(), 201);
    await page.goto(base + "/account");
    await page.getByLabel("Username or email").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("heading", { name: "Your account" }).waitFor();
    await page.getByRole("link", { name: "Home", exact: true }).click();

    const card = page.getByRole("article").first();
    await card.getByRole("button", { name: "Save clip", exact: true }).click();
    await card.getByRole("button", { name: "Unsave clip", exact: true }).waitFor();
    await page.getByRole("link", { name: "Saved", exact: true }).click();
    await page.reload();
    await page.getByRole("link", { name: "Open saved clip" }).click();
    assert(page.url().endsWith("/clips/" + clip.id));

    const guest = await browser.newPage();
    await guest.goto(page.url());
    await guest.getByRole("heading", { name: clip.caption || "Clip", exact: true }).waitFor();
    await guest.waitForFunction(() => document.querySelector('video[aria-label="Published clip"]')?.readyState >= 2);
    await guest.getByLabel("Published clip").evaluate(video => { video.muted = true; return video.play(); });
    await guest.waitForFunction(() => document.querySelector('video[aria-label="Published clip"]')?.currentTime > 0.25);
    await guest.close();

    await page.getByRole("button", { name: "Unsave clip", exact: true }).click();
    await page.getByRole("button", { name: "Save clip", exact: true }).waitFor();
    await page.getByRole("link", { name: "Saved", exact: true }).click();
    await page.getByText("Save a clip from Home to find it here.", { exact: true }).waitFor();

    await page.getByRole("link", { name: "Home", exact: true }).click();
    await page.getByLabel("Find clips").fill(clip.caption.slice(0, 100));
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByRole("article").getByRole("heading", { name: clip.caption, exact: true }).first().waitFor();
    await page.getByLabel("Find clips").fill("missing_" + randomBytes(6).toString("hex"));
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByText("No clips match your search.", { exact: true }).waitFor();
    console.log("PASS private saved clips, reload, direct guest playback, unsave and caption search.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
