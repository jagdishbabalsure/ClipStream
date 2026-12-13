const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const base = process.argv[2] ?? "http://127.0.0.1:5173";
  const expected = process.argv[3] ?? "The gateway could not be reached.";
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto(base);
    await page.getByRole("heading", { name: "Latest clips" }).waitFor();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Connection", exact: true }).count(), 0);
    await page.goto(base + "/status");
    await page.getByRole("status").filter({ hasText: expected }).waitFor();
    await page.getByRole("button", { name: "Check again" }).click();
    await page.getByRole("status").filter({ hasText: expected }).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "Connection" }).waitFor();
    await page.getByRole("status").filter({ hasText: expected }).waitFor();
    assert.deepEqual(pageErrors, []);
    console.log("PASS React widths, navigation, reload, retry and connection status:", expected);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
