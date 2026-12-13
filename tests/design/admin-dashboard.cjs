const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const base = process.argv[2] ?? "http://127.0.0.1:4173";
  const password = process.env.CLIPSTREAM_QA_ADMIN_PASSWORD;
  assert(password, "Set CLIPSTREAM_QA_ADMIN_PASSWORD to verify the provisioned local account");
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true });
    await page.goto(base + "/admin");
    await page.getByRole("heading", { name: "Administrator sign-in" }).waitFor();
    assert.equal(await page.getByRole("navigation", { name: "Main navigation" }).count(), 0);
    await page.getByLabel("Username", { exact: true }).fill("admin");
    await page.getByLabel("Password", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("Check your username and password.").waitFor();
    await page.getByLabel("Password", { exact: true }).fill(password);
    const login = page.waitForResponse(r => r.url().endsWith("/api/auth/admin/login") && r.status() === 200);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const token = (await (await login).json()).accessToken;
    const options = { headers: { Authorization: "Bearer " + token } };
    const users = await (await page.request.get(base + "/api/users/admin/summary", options)).json();
    const videos = await (await page.request.get(base + "/api/videos/admin/summary", options)).json();
    assert(users.total > 0 && users.administrators > 0);
    assert(videos.posts > 0 && videos.sourceBytes > 0);
    const metrics = page.getByLabel("Platform overview");
    await metrics.getByText("Total users", { exact: true }).waitFor();
    await metrics.locator("div").filter({ hasText: "Total posts" }).getByText(String(videos.posts), { exact: true }).waitFor();
    const jobs = await (await page.request.get(base + "/api/videos/admin/jobs", options)).json();
    const tailResponse = await page.request.get(base + "/api/videos/admin/jobs?after=" + jobs[0].id, options);
    assert.equal(tailResponse.status(), 200);
    assert(!(await tailResponse.json()).some(job => job.id === jobs[0].id));
    await page.getByRole("button", { name: "Clips and jobs" }).click();
    await page.getByRole("button", { name: "Storage details", exact: true }).first().click();
    const storage = page.getByRole("region", { name: "Video storage details" });
    await storage.getByText(/ISO base media|WebM|QuickTime|Matroska/).waitFor();
    await storage.getByText("HLS playlists with MPEG-TS segments").waitFor();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.reload();
    await page.getByLabel("Platform overview").waitFor();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByRole("heading", { name: "Administrator sign-in" }).waitFor();
    assert.equal((await page.request.get(base + "/api/videos/admin/summary")).status(), 401);
    console.log("PASS dedicated admin login, actual totals, source formats, HLS storage, responsive widths and sign-out.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
