const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");

(async () => {
  const base = "http://127.0.0.1:4173";
  const file = process.argv[2];
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const page = await browser.newPage();
    const api = page.request;
    const password = "upload-testing-123";
    async function register() {
      const username = "upload_" + randomBytes(6).toString("hex");
      assert.equal((await api.post(base + "/api/auth/register", {
        data: { username, email: username + "@example.test", password },
      })).status(), 201);
      return username;
    }
    const username = await register();
    assert.equal((await api.post(base + "/api/videos/upload")).status(), 401);
    await page.goto(base + "/account");
    await page.getByLabel("Username or email").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    const login = page.waitForResponse(r => r.url().endsWith("/api/auth/login") && r.status() === 200);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const { accessToken } = await (await login).json();
    await page.getByRole("heading", { name: "Your account" }).waitFor();
    await page.getByRole("link", { name: "Upload", exact: true }).click();
    await page.getByLabel("Video", { exact: true }).setInputFiles(file);
    const caption = "Upload integration check " + username;
    await page.getByLabel("Caption").fill(caption);
    await page.getByLabel("Hashtags").fill("#outdoors #cliptest");
    const submission = page.waitForResponse(r => r.url().endsWith("/api/videos/upload"));
    await page.getByRole("button", { name: "Upload clip" }).click();
    const accepted = await submission;
    assert.equal(accepted.status(), 202, await accepted.text());
    const job = await accepted.json();
    await page.getByRole("status").filter({ hasText: "Queued for processing" }).waitFor();
    await page.getByRole("button", { name: "Check status" }).click();
    const headers = { Authorization: "Bearer " + accessToken };
    const statusPath = base + "/api/videos/" + job.videoId + "/status";
    assert.equal((await (await api.get(statusPath, { headers })).json()).jobId, job.jobId);
    const other = await register();
    const otherSession = await api.post(base + "/api/auth/login", {
      headers: { Origin: base }, data: { identifier: other, password },
    });
    assert.equal((await api.get(statusPath, {
      headers: { Authorization: "Bearer " + (await otherSession.json()).accessToken },
    })).status(), 404);
    const upload = (buffer, extra = {}) => api.post(base + "/api/videos/upload", {
      headers, multipart: { category: "outdoors", file: { name: "clip.mp4", mimeType: "video/mp4", buffer }, ...extra },
    });
    assert.equal((await upload(readFileSync(file))).status(), 409);
    assert.equal((await upload(readFileSync(file), { trimEndMs: "1000" })).status(), 422);
    assert.equal((await upload(Buffer.from("invalid media"))).status(), 422);
    console.log("PASS upload form, status, owner isolation, duplicate and invalid media checks.");
    await page.getByRole("status").filter({ hasText: "PUBLISHED" }).waitFor({ timeout: 90000 });
    const retryPath = base + "/api/videos/" + job.videoId + "/retry";
    assert.equal((await api.post(retryPath, { headers })).status(), 409);
    assert.equal((await api.post(retryPath, {
      headers: { Authorization: "Bearer " + (await otherSession.json()).accessToken },
    })).status(), 404);
    const media = base + "/api/media/" + job.videoId;
    const master = await api.get(media + "/master.m3u8");
    assert.equal(master.status(), 200);
    const ladder = (await master.text()).split("\n").filter(line => line.endsWith("/playlist.m3u8"));
    const expected = (process.argv[3] ?? "360p,480p,720p").split(",");
    assert.deepEqual(ladder, expected.map(label => label + "/playlist.m3u8"));
    for (const variant of ladder) {
      const playlist = await api.get(media + "/" + variant);
      assert.equal(playlist.status(), 200);
      assert.match(await playlist.text(), /#EXT-X-ENDLIST/);
      const segment = await api.get(media + "/" + variant.replace("playlist.m3u8", "segment_00000.ts"));
      assert.equal(segment.headers()["content-type"], "video/mp2t");
      assert((await segment.body()).length > 0);
    }
    const player = page.getByLabel("Published clip");
    await player.evaluate(video => { video.muted = true; });
    await page.waitForFunction(() => document.querySelector('video[aria-label="Published clip"]')?.readyState >= 2);
    await player.evaluate(video => video.play());
    await page.waitForFunction(() => document.querySelector('video[aria-label="Published clip"]')?.currentTime > 0.25);
    console.log("PASS expected HLS renditions, anonymous segment access and real browser playback.");
    const quality = page.getByRole("combobox", { name: /Playback quality/ });
    await quality.waitFor();
    assert.equal(await quality.locator("option:checked").textContent(), "Auto");
    for (const target of [expected[0], expected.at(-1)]) {
      await quality.selectOption({ label: target });
      await player.evaluate(video => { video.currentTime = 0; });
      await page.getByText("Playing at " + target, { exact: true }).waitFor({ timeout: 15000 });
    }
    await quality.selectOption({ label: "Auto" });
    assert.equal(await quality.inputValue(), "-1");
    console.log("PASS manual quality switches and return to Auto.");
    assert.equal((await api.get(base + "/api/feed/latest?cursor=%21")).status(), 400);
    let first;
    for (let tries = 0; tries < 30; tries++) {
      first = await (await api.get(base + "/api/feed/latest?limit=1")).json();
      if (first.items?.[0]?.id === job.videoId) break;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    assert.equal(first.items[0].id, job.videoId);
    assert(first.nextCursor);
    const second = await (await api.get(base + "/api/feed/latest?limit=1&cursor=" +
      encodeURIComponent(first.nextCursor))).json();
    assert.notEqual(second.items[0].id, job.videoId);
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await page.getByRole("heading", { name: "For you" }).waitFor();
    await page.getByRole("button", { name: "Play " + caption, exact: true }).click();
    const feedPlayer = page.getByLabel("Published clip");
    await page.waitForFunction(() => document.querySelector('video[aria-label="Published clip"]')?.readyState >= 2);
    await feedPlayer.evaluate(video => { video.muted = true; return video.play(); });
    await page.waitForFunction(() => document.querySelector('video[aria-label="Published clip"]')?.currentTime > 0.25);
    console.log("PASS publication reached the paginated home feed and played in Edge.");
    await page.getByRole("article").filter({ hasText: caption }).getByRole("link", { name: "Open clip", exact: true }).click();
    const detail = await (await api.get(base + "/api/videos/" + job.videoId)).json();
    const creator = await (await api.get(base + "/api/users/" + detail.creatorId)).json();
    const panel = page.getByRole("region", { name: "Clip details" });
    await panel.getByRole("heading", { name: caption, exact: true }).waitFor();
    await panel.getByRole("link").filter({ hasText: "@" + creator.username }).waitFor();
    assert.equal(await panel.locator("time").getAttribute("datetime"), detail.publishedAt);
    assert(detail.durationMs >= 3000 && detail.sourceWidth > 0 && detail.sourceHeight > 0);
    await panel.getByText("#cliptest", { exact: true }).waitFor();
    await panel.getByText(detail.sourceWidth + " × " + detail.sourceHeight, { exact: true }).waitFor();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await panel.getByRole("link").filter({ hasText: "@" + creator.username }).click();
    await page.getByRole("heading", { name: "Published clips", exact: true }).waitFor();
    await page.getByRole("article").getByRole("heading", { name: caption, exact: true }).waitFor();
    console.log("PASS clip creator, publication time, hashtags, source dimensions, creator library and responsive detail.");
    console.log(job.videoId);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
