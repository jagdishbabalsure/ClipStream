# Test results

## Discovery and prototype on 12 December 2026

| Check | Result |
|---|---|
| Source brief | Matching SHA-256 hashes for the attached and project copies of CLAUDE.md |
| Docker availability | CLI and Compose detected. The Linux engine pipe was unavailable. |
| JavaScript syntax | PASS · `node --check design/prototype.js` |
| Responsive feed | PASS · Edge 159.0.4402.55 loaded the local file without horizontal document overflow at 1440, 768, 390 and 320 px |
| Feed interactions | PASS · Escape dismissed the dialog, 720p selection updated the control, Following reflected the follow toggle, comments added/deleted and saved clips appeared |
| Creation and moderation | PASS · Trim duration validation, job failure and retry, sample publication and report, removed clip showed unavailable treatment |
| Onboarding | PASS · Sample registration, interests and return to feed |
| Runtime errors | PASS · Zero uncaught page errors during tested flows |
| Static contrast calculations | PASS · Base text on canvas 17.86:1, muted text on panel 6.89:1 and white on violet action 5.70:1 |

Desktop and mobile feed captures were visually inspected. [Desktop capture](figma/feed-1440.png) · [Mobile capture](figma/feed-390.png)

## Re-run the browser checks

The prototype itself has no dependencies. The browser checks use Playwright and a local Microsoft Edge installation. Run the following PowerShell from the project folder. Add `--screenshots` to the last command to refresh the two captures.

```powershell
$clipstreamQa = Join-Path $env:TEMP 'clipstream-prototype-qa'
npm.cmd install --prefix $clipstreamQa --no-audit --no-fund playwright
$env:NODE_PATH = Join-Path $clipstreamQa 'node_modules'
node tests/design/check.cjs
```

The checks exercise simulated UI state only. Local-file codec coverage, full accessibility review and usability sessions remain pending. Application, infrastructure, media pipeline, actual adaptive streaming, load and failure tests belong to later phases.

## Phase 2 React and infrastructure checks

| Check | Result |
|---|---|
| React production build | PASS · npm run build used TypeScript and Vite 8.4.2 |
| React browser offline path | PASS · Edge at 320, 390, 768 and 1440 px, navigation, reload, unavailable gateway status and retry |
| Maven compatibility compile | PASS · all six modules with Spring Boot 3.5.15, Spring Cloud 2025.0.3 and Springdoc 2.8.17 using the temporary host Java 17 override |
| Maven Java 21 container compile | PASS · reactor build in Eclipse Temurin 21 |
| Compose validation | PASS · docker compose config --quiet |
| Local dependencies | PASS · MySQL 8.4.13, Redis 7.4.12 and RabbitMQ 4.1.8 all reached healthy. The five business schemas were present. |
| Full stack startup | PASS · All ten containers healthy after correcting the Video service bean name collision and gateway port binding |
| Same-origin health | PASS · Browser and smoke tested frontend at port 4173 through nginx to API Gateway |
| Business schema isolation | PASS · User account read its own migration history and the cross-schema query was denied |
| RabbitMQ processing topology | PASS · Processing queue and dead-letter queue were declared durable |
| Video toolchain | PASS · FFmpeg 4.4.2 executable in the Video container |

## Phase 3 registration increment

- PASS · The live React form returned HTTP 201 from the User service through nginx and the gateway, and displayed a confirmed account.
- PASS · A duplicate normalized identity returned 409. Invalid identity fields and a password over 72 UTF-8 bytes returned 400 with a problem code.
- PASS · The User schema contained the new account with a BCrypt hash, its profile and a matching transactional user.created outbox record. Publishing and consuming that event are pending.
- Re-run the browser test with the Playwright setup above and node tests/design/registration.cjs. Each run creates a fictional local QA account.
- PASS · docker compose down preserved project volumes. A subsequent docker compose up -d --build --wait returned all ten containers to healthy. The account, BCrypt hash, profile and outbox record survived, and the infrastructure smoke checks passed again.

## Phase 3 sessions and account preferences

- PASS · Java 21 gateway and User images, React production build, Compose startup and infrastructure smoke. Corrected a startup bean-name collision in the gateway configuration and rebuilt.
- PASS · tests/design/session.cjs through the running frontend. Covered invalid credentials, sign-in, protected profile, reload and cookie rotation, refresh replay and family revocation, invalid JWT, ordinary-user admin denial, foreign Origin rejection, sign-out and revoked-cookie rejection.
- PASS · The session browser test saved display name, bio and interests and saw them again after reload. MySQL contained versioned outbox records for both preference changes.
- PASS · The internal JWKS response contained only a public key. The User container was recreated and retained its key ID. The same internal URL on the gateway returned 404.
- PASS · tests/design/registration.cjs and the schema-isolation smoke also passed after the identity changes.

## Phase 4 video ingestion

- PASS · Java 21 Video service and React production images built.
- PASS · tests/design/upload.cjs submitted a generated four-second H.264 MP4 through React and the gateway. The upload returned 202 and the owner could read its queued status.
- PASS · Anonymous upload returned 401, another account received 404 for job status, a duplicate returned 409, and malformed media and a short trim returned 422.
- Uploads allow MP4, MOV and WebM with supported video codecs. The default source limit is 60 seconds and the default multipart file limit is 100 MB. Jobs remain queued until the processing worker is implemented.
- PASS · The original file and confirmed MySQL job survived Video service recreation. RabbitMQ reported one ready message on the durable processing queue. Infrastructure smoke passed afterwards.

## Phase 5 worker and HLS playback

- The upload screen discloses automatic public publication after processing. Public media routes require a published database record and an allowlisted asset name.
- PASS · A source queued before worker deployment became a 240p HLS clip with no upscale. A new four-second silent 720p upload produced 360p, 480p and 720p manifests and MPEG-TS segments. Edge played the actual clip through nginx and the gateway.
- Worker attempts use database leases, attempt-specific directories and atomic promotion. The API allows explicit retry of failed jobs up to three total attempts. The scheduled scan also recovers expired leases.
- The 1080p, rotation, variable frame rate and crash recovery matrix remains pending, along with per-rendition database metadata, publication events, orphan cleanup and manual quality controls.
- PASS · Published clips reject retries with 409 and unrelated users receive 404. Successful requeue of a failed job remains unverified.
- PASS · After limiting gateway DNS caching, a previously published manifest remained reachable after Video container recreation without restarting the gateway. Infrastructure smoke passed.

### HLS quality selection

- PASS · A 1080×1920 portrait upload yielded four HLS renditions. Edge played the clip, reported switches to 360p and 1080p, and allowed selection of Auto again.
- The player uses hls.js when supported so viewers can choose a rendition. It falls back to native HLS for browsers without hls.js support. Single-rendition clips omit the selector.
- Automatic quality changes under network throttling and the native-only fallback remain unverified for this increment.

### Rendition metadata and publication events

- PASS · A new 1080×1920 clip played in Edge with four quality options. The corresponding MySQL rows matched the master manifest for quality label, dimensions and measured bandwidth. Each row recorded a positive segment count and size.
- PASS · RabbitMQ confirmed the publication event. The durable Feed, Engagement and Analytics queues each received one message.
- MySQL rejected a column-level constraint that referenced another column. After verifying the migration had created no table, the failed history entry was removed and the table-level constraint applied successfully.
- Existing published clips continue to play. Rendition metadata and events are written for new publications. Backfill and downstream event consumers are pending.

### Chronological home feed

- PASS · The Feed service consumed the previously queued publication and persisted a local projection.
- PASS · A fresh upload published from the Video service, appeared at the top of the home feed, and played through the gateway in Edge. The API returned an older clip for the next page and rejected an invalid cursor.
- The feed shows publications in reverse chronological order. Older clips published before events were introduced remain playable by their existing media URLs and await a feed backfill. Ranking and following views remain pending.

### Legacy feed backfill

- PASS · Flyway V5 added publication events for seven previously published clips. The Feed consumer projected all seven and a database check found one publication event per clip.
- PASS · All seven legacy master manifests remained reachable. The earliest upload fixture appeared on Home and played in Edge after backfill. Infrastructure smoke passed.
- The migration preserves original publication timestamps. It backfills publication events only. Older per-rendition database metadata remains pending.

### Likes and unlikes

- PASS · In Edge, a signed-in viewer liked a published clip, reloaded Home, and removed the like. Two concurrent repeat requests left the count unchanged. Anonymous viewers could read the total and received HTTP 401 on mutation.
- PASS · The database contained one like event and one unlike event for the test. These events are recorded in the Engagement outbox. Delivery to other services remains pending.

### Comments

- PASS · Edge posted a comment on Home, displayed markup as literal text, and deleted the comment after reload. Anonymous viewers could read comments and received 401 on posting. A different signed-in viewer received 403 on deletion.
- PASS · The next-page cursor returned the older comment. Blank text returned 400. Like regression and infrastructure smoke checks passed.
- Comment authorship is enforced by account ID. Public display names and comment notifications are pending.

### Saved clips, public sharing, search and creators

- PASS · Edge saved a clip from Home, reopened it from Saved after reload and removed it. Anonymous saved reads and writes returned 401.
- PASS · A guest opened the clip in a separate browser context and played HLS from its direct link.
- PASS · Caption search found the published clip and displayed an empty result for an unknown phrase. Search currently matches captions and categories.
- PASS · A guest could open the public creator profile. A signed-in viewer followed it from Home, reloaded the profile, and unfollowed it. Follower counts reflected both changes.
- PASS · Updated Java 21 and React images built and deployed. Comments regression, responsive shell and infrastructure smoke checks passed.

### Administrator panel and guest rules

- PASS · Viewers without a session saw a sign-in prompt instead of the upload form. An anonymous upload request returned 401 at the gateway.
- PASS · Three distinct guest clips counted after two seconds of playback each. The third displayed a prompt, the fourth showed the sign-in gate, and sign-in returned the viewer to that fourth clip.
- PASS · Edge denied the panel to ordinary accounts. An administrator reviewed a submitted report, suspended and reactivated a QA account, inspected its test clip job, and removed and restored the clip.
- PASS · A removed clip returned 404 for its public HLS manifest and disappeared from the feed. Restoration re-enabled both media access and feed listing.
- PASS · Saved clips, direct guest playback, search, and infrastructure regression checks passed.
- Local administrator provisioning grants an explicitly selected account. Guest preview accounting is per browser tab. Analytics and QoE dashboards remain pending.

### Dedicated admin workspace and storage inventory

- PASS · At the separate admin URL, Edge rejected an incorrect password and accepted the configured local admin alias. Session reload and sign-out passed. Ordinary-user denial and moderation flows also passed.
- PASS · The overview displayed current user and post counts. The storage view displayed the source container and HLS output details for a real clip. The next jobs page excluded the previous cursor row.
- PASS · No horizontal overflow at 320, 390, 768, or 1440 px in Edge. Infrastructure smoke passed after the final deployment.
- The ordinary account named admin was preserved. The admin alias points to a separate local administrator account. HLS totals include recorded segment bytes. Earlier rendition metadata, analytics and QoE remain pending. A successful retry of a failed job is still unverified.

### Viewer UI and clip attribution

- PASS · A fresh upload showed its creator and linked profile, actual publication timestamp, hashtags and source resolution in clip details. The linked creator page showed the newly published clip.
- PASS · Clip details fit 320, 390, 768 and 1440 px without horizontal overflow. Upload, feed playback and manual quality switching passed in the same Edge run.
- Publication time is stored in UTC and shown in the viewer's local time. The clip page displays the public creator profile only.
