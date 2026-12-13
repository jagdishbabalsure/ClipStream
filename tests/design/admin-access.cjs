const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { execFileSync } = require("node:child_process");

(async () => {
  const base = "http://127.0.0.1:4173";
  const browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage();
  const api = page.request;
  const password = "clipstream-admin-qa-123";
  const suffix = randomBytes(6).toString("hex");
  const staff = "admin_" + suffix;
  const member = "viewer_" + suffix;
  let moderation;
  let staffHeaders;
  let memberId;
  try {
    for (const username of [staff, member]) {
      const result = await api.post(base + "/api/auth/register", {
        data: { username, email: username + "@example.test", password },
      });
      assert.equal(result.status(), 201);
      if (username === member) memberId = (await result.json()).id;
    }
    execFileSync("pwsh", ["-NoProfile", "-File", "scripts/bootstrap/Grant-LocalAdmin.ps1", "-Username", staff]);
    const feed = await (await api.get(base + "/api/feed/latest")).json();
    const fixtures = feed.items.filter(clip => clip.caption.startsWith("Upload integration check"));
    assert(fixtures.length >= 4);
    const fixture = fixtures[0];
    const clips = fixtures.slice(0, 4);
    moderation = base + "/api/videos/admin/videos/" + fixture.id + "/visibility";

    assert.equal((await api.post(base + "/api/videos/upload")).status(), 401);
    await page.goto(base + "/upload");
    await page.getByText("Sign in to upload a clip.", { exact: true }).waitFor();
    assert.equal(await page.locator('input[type="file"]').count(), 0);
    await page.goto(base + "/admin");
    await page.getByText("Sign in with an administrator account.", { exact: true }).waitFor();

    for (const clip of clips.slice(0, 3)) {
      await page.goto(base + "/clips/" + clip.id);
      const player = page.getByLabel("Published clip");
      await player.evaluate(video => { video.muted = true; return video.play(); });
      await page.waitForFunction(id => JSON.parse(sessionStorage.getItem("clipstream.guest-previews") || "[]").includes(id), clip.id);
    }
    await page.getByText("Sign in to keep watching after this preview.", { exact: true }).waitFor();
    await page.goto(base + "/clips/" + clips[3].id);
    await page.getByText("You’ve watched three previews. Sign in to keep watching.", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Published clip").count(), 0);
    await page.getByRole("region", { name: "Sign-in required" }).getByRole("link", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Username or email").fill(member);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Published clip").waitFor();
    assert(page.url().endsWith("/clips/" + clips[3].id));
    await page.goto(base + "/admin");
    await page.getByText("Administrator access is required.", { exact: true }).waitFor();

    const staffPage = await browser.newPage();
    await staffPage.goto(base + "/admin");
    await staffPage.getByLabel("Username", { exact: true }).fill(staff);
    await staffPage.getByLabel("Password", { exact: true }).fill(password);
    const login = staffPage.waitForResponse(result => result.url().endsWith("/api/auth/admin/login") && result.status() === 200);
    await staffPage.getByRole("button", { name: "Sign in", exact: true }).click();
    staffHeaders = { Authorization: "Bearer " + (await (await login).json()).accessToken };
    await staffPage.getByRole("heading", { name: "Admin panel" }).waitFor();
    await page.goto(base + "/clips/" + fixture.id);
    await page.getByRole("button", { name: "Report clip", exact: true }).click();
    await page.getByLabel("Why are you reporting this clip?").fill("Local QA report " + suffix);
    await page.getByRole("button", { name: "Submit report", exact: true }).click();
    await page.getByText("Report received.", { exact: true }).waitFor();
    await staffPage.getByRole("button", { name: "Reports", exact: true }).click();
    const report = staffPage.getByRole("listitem").filter({ hasText: "Local QA report " + suffix });
    await staffPage.getByRole("button", { name: "Gateway health", exact: true }).click();
    await staffPage.getByText("Gateway connected.", { exact: true }).waitFor();
    assert(staffPage.url().endsWith("/admin"));
    await staffPage.getByRole("button", { name: "Gateway health", exact: true }).click();
    await report.getByRole("button", { name: "Review clip", exact: true }).click();
    await report.getByLabel("Published clip").waitFor();
    assert(staffPage.url().endsWith("/admin"));
    await report.getByRole("button", { name: "Dismiss report", exact: true }).click();
    await staffPage.getByLabel("Moderation reason").fill("Close local QA report");
    await staffPage.getByRole("button", { name: "Confirm action", exact: true }).click();
    await report.waitFor({ state: "hidden" });
    await staffPage.getByRole("button", { name: "Users", exact: true }).click();
    await staffPage.getByLabel("Filter users").fill(member);
    await staffPage.getByRole("button", { name: "Search", exact: true }).click();
    const row = staffPage.getByRole("listitem").filter({ hasText: "@" + member });
    await row.getByRole("button", { name: "Suspend user" }).click();
    await staffPage.getByLabel("Moderation reason").fill("Local QA suspension");
    await staffPage.getByRole("button", { name: "Confirm action", exact: true }).click();
    await row.getByRole("button", { name: "Reactivate user" }).click();
    await staffPage.getByLabel("Moderation reason").fill("Restore local QA account");
    await staffPage.getByRole("button", { name: "Confirm action", exact: true }).click();
    await row.getByRole("button", { name: "Suspend user" }).waitFor();
    await staffPage.getByRole("button", { name: "Clips and jobs" }).click();
    await staffPage.getByLabel("Filter clips and jobs").fill(fixture.id);
    await staffPage.getByRole("button", { name: "Search", exact: true }).click();
    const job = staffPage.getByRole("listitem").filter({ hasText: fixture.id });
    await job.getByRole("button", { name: "Remove clip", exact: true }).click();
    await staffPage.getByLabel("Moderation reason").fill("Local QA removal");
    await staffPage.getByRole("button", { name: "Confirm action", exact: true }).click();
    await job.getByRole("button", { name: "Restore clip", exact: true }).waitFor();
    const manifest = base + "/api/media/" + fixture.id + "/master.m3u8";
    assert.equal((await api.get(manifest)).status(), 404);

    async function waitForFeed(visible) {
      for (let tries = 0; tries < 20; tries++) {
        const result = await (await api.get(base + "/api/feed/latest?limit=30")).json();
        if (result.items.some(item => item.id === fixture.id) === visible) return;
        await new Promise(resolve => setTimeout(resolve, 700));
      }
      throw Error("Feed did not reflect moderation change");
    }
    await waitForFeed(false);
    await job.getByRole("button", { name: "Restore clip", exact: true }).click();
    await staffPage.getByLabel("Moderation reason").fill("Restore local QA clip");
    await staffPage.getByRole("button", { name: "Confirm action", exact: true }).click();
    await job.getByRole("button", { name: "Remove clip", exact: true }).waitFor();
    assert.equal((await api.get(manifest)).status(), 200);
    await waitForFeed(true);
    await staffPage.getByRole("button", { name: "Users", exact: true }).click();
    await staffPage.getByLabel("Filter users").fill(member);
    await staffPage.getByRole("button", { name: "Search", exact: true }).click();
    await row.getByRole("button", { name: "Delete user", exact: true }).click();
    await staffPage.getByLabel("Moderation reason").fill("Delete local QA account");
    await staffPage.getByLabel("Type DELETE to confirm").fill("DELETE");
    await staffPage.getByRole("button", { name: "Confirm action", exact: true }).click();
    await staffPage.getByText("User account deleted.", { exact: true }).waitFor();
    await row.waitFor({ state: "hidden" });
    const deletedLogin = await api.post(base + "/api/auth/login", {
      headers: { Origin: base }, data: { identifier: member, password },
    });
    assert.equal(deletedLogin.status(), 401);
    assert.equal((await api.post(base + "/api/auth/register", {
      data: { username: member, email: member + "@example.test", password },
    })).status(), 201);
    console.log("PASS account deletion, username reuse, and in-admin health and clip review.");
    console.log("PASS guest upload gate, three previews, sign-in return, admin denial, user suspension/reactivation, and clip removal/restoration.");
  } finally {
    if (staffHeaders && moderation) {
      await api.patch(moderation, { headers: staffHeaders, data: { removed: false, reason: "Restore QA fixture" } });
      if (memberId) await api.patch(base + "/api/users/admin/" + memberId + "/status", {
        headers: staffHeaders, data: { status: "ACTIVE", reason: "Restore QA account" },
      });
    }
    {
      const query = "UPDATE user_db.users SET role='USER' WHERE username='" + staff + "'";
      const mysql = 'MYSQL_PWD="$USER_DB_PASSWORD" mysql -u user_app -h 127.0.0.1 "$@"';
      execFileSync("docker", ["compose", "exec", "-T", "mysql", "sh", "-ec", mysql, "sh", "-e", query]);
    }
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
