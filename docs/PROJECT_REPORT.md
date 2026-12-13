# ClipStream project report

ClipStream is a web platform for publishing and discovering short videos. Creators upload and trim clips, viewers discover them in a personalized vertical feed, and administrators manage accounts, reports, and clip visibility. This report explains the current implementation and how to run and verify the product.

## 1. What people can do

| Role | Main workflow |
| --- | --- |
| Guest | Browse Home, search published clips, open creator profiles, and watch previews. The app prompts for sign-in after three distinct previews and gates the fourth. |
| Member | Create an account, choose interests, follow creators, like or comment on clips, save clips privately, share public links, and report content. |
| Creator | Use the same member account to upload a video, select the portion to publish, track processing, and preview the result. |
| Administrator | Use the dedicated workspace to search users, inspect account and clip details, suspend or delete accounts, review reports, check processing jobs, inspect storage, and preview available playback qualities. |

The main product screens are Home (`/`), Account (`/account`), Registration (`/register`), Upload (`/upload`), Saved (`/saved`), and Administration (`/admin`). Clip and creator pages have shareable paths under `/clips/` and `/creators/`.

## 2. Try the product end to end

1. **Create an account.** Open Registration, then sign in and choose interests in Account.
2. **Post a clip.** Choose a source up to two minutes and within the default 100 MB limit. Add a caption, a category, and optional hashtags. If needed, move the start and end sliders to select 3–60 seconds and preview that selection before uploading.
3. **Watch it publish.** The Upload screen shows job progress. When processing succeeds, open the published clip and try automatic and manual playback quality. A failed job can be retried when eligible.
4. **Find and interact with clips.** Search by caption, category, hashtag, clip ID, or creator ID. Select a thumbnail to enter vertical playback. Like clips, leave comments, and save clips to your private list.
5. **Verify personalization.** Watch and interact with several clips, then open Home in a second browser using the same account. Recommendations use your recent account history.
6. **Try moderation.** Sign in to the separate admin workspace with a provisioned admin account. Open a user or clip record, inspect processing and storage details, and use the reports tab to review reports. Account suspension is reversible. Account deletion anonymizes the account and revokes refresh sessions. Removing a clip blocks its public media and removes it from discovery once the visibility event is applied.

For screen-by-screen detail, see the [Product guide](PRODUCT.md).

## 3. Technology stack and system architecture

```mermaid
flowchart LR
    B[Web browser] --> N[React app served by Nginx]
    N --> G[Spring Cloud Gateway]
    G --> U[User service]
    G --> V[Video service]
    G --> F[Feed service]
    G --> E[Engagement service]
    G --> A[Analytics service foundation]
    U --> D[(MySQL service schemas)]
    V --> D
    F --> D
    E --> D
    A --> D
    V --> M[(Originals and HLS files)]
    V --> Q[RabbitMQ]
    Q -->|Processing jobs| V
    Q -->|Publication and visibility events| F
    Q -->|Publication events| E
    E -->|Clip topic lookup| F
```

| Technology | Responsibility |
| --- | --- |
| React 19, TypeScript, Vite, Nginx | Build and serve the responsive web application and proxy API and media requests on the same origin. |
| Java 21, Spring Boot, Spring Security, Spring Cloud Gateway | Route requests, verify tokens, enforce access, and run the business services. |
| MySQL and Flyway | Store application records in service-owned schemas and apply database migrations. |
| RabbitMQ | Deliver processing jobs and publication events. |
| FFprobe, FFmpeg, HLS, hls.js | Inspect source files, transcode selected portions, serve multiple qualities, and play them in the browser. |
| Docker Compose | Run the entire stack on one host, including the Redis infrastructure container. |

### What each service owns

| Service | Records or responsibilities |
| --- | --- |
| User | Accounts, roles, profiles, interests, follows, signing keys, sessions, and account moderation. |
| Video | Source files, jobs, renditions, thumbnails, publication, reports, and clip visibility. |
| Feed | A searchable projection of published clips and visibility, with cursor-based pagination. |
| Engagement | Likes, comments, private saves, and signed-in watch milestones. |
| Analytics | Service and schema foundation for future dashboards and playback metrics. |

See the [Architecture guide](ARCHITECTURE.md) for the sign-in sequence, processing sequence, and data relationship diagram.

## 4. Three important flows

### Sign-in and access

The User service checks credentials and issues a signed access token plus an HttpOnly refresh cookie. Protected operations authenticate the caller and check the required role or ownership. Anyone can browse published clips, while posting and engagement writes require an account. Administrator actions require an administrator token. On HTTPS deployments, the allowed browser origin and Secure refresh-cookie settings must match the deployed URL.

### Video upload and playback

```mermaid
flowchart LR
    S[Select source and trim range] --> U[Validate and store original]
    U --> J[Commit job and processing request]
    J --> Q[RabbitMQ]
    Q --> W[FFmpeg worker]
    W --> H[Thumbnail and HLS variants]
    H --> P[Publish clip and update discovery]
    P --> B[Browser plays the selected quality]
```

The upload request returns a queued job. Processing runs in the background and generates a master playlist, quality-specific playlists and segments, and a thumbnail. Source dimensions determine which qualities are available from the standard 360p, 480p, 720p, and 1080p ladder. The original file, which can be longer than the published selection, stays in the media volume.

### Recommendations across devices

The Engagement service stores watch milestones in MySQL and combines them with existing likes and saves. When a signed-in user opens Home, the browser combines those signals with account interests to rank visible clips. Recommendations favor unseen clips, related categories and creators, and some variety. The history request uses up to 150 clips from the past 30 days and is restricted to the signed-in account. Guests use tab-local signals. Search and creator listings keep their existing order.

See the [For You guide](RECOMMENDATIONS.md) for ranking rules, the cross-device data flow, and a two-browser verification walkthrough.

## 5. Setup, deployment, and persistence

For local development, install Docker with Compose. On Windows, Docker Desktop must use Linux containers. From the repository root, generate configuration once.

```powershell
& scripts/bootstrap/New-LocalEnv.ps1
```

On Linux or macOS, use `sh scripts/bootstrap/new-local-env.sh`. Then start and check the stack.

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

Open [ClipStream](http://127.0.0.1:4173/). For the admin workspace, register a dedicated account and use the procedure in the [Operations guide](OPERATIONS.md#administrator-access).

| Docker volume | Persistent contents |
| --- | --- |
| `mysql-data` | Accounts, posts, watch history, engagement, reports, and feed records |
| `video-media` | Originals, thumbnails, HLS playlists and segments |
| `rabbit-data` | Durable broker state |
| `identity-keys` | Token signing keys |

Normal restarts and `docker compose down` preserve the volumes when the same Compose project is used. Removing volumes with `docker compose down -v` erases those stored contents.

For a hosted installation, run the same Compose stack on one Linux VM. Put an HTTPS reverse proxy in front of Nginx, configure the exact HTTPS origin and Secure cookies, and keep internal listeners private. A fresh deployment starts with its own database and files. To move users and clips from an existing installation, restore a coordinated backup of its database, media, broker state, and signing keys. See [deployment instructions](OPERATIONS.md#deploy-on-one-ec2-instance) and the [backup guide](OPERATIONS.md#persistence-and-backups).

## 6. Verification and current scope

| Check | What it establishes |
| --- | --- |
| Infrastructure smoke check | The frontend reaches the gateway, the Spring services answer health checks, and database access is isolated by schema. |
| Upload and processing verification | A 74-second source was trimmed to a playable 3.4-second HLS clip. |
| Recommendation verification | Two isolated browser sessions used the same account history from MySQL. A different account was denied access. Watch replay and removal of like and save signals were also checked. |

Operational checks and browser verification history are in [Test results](TEST_RESULTS.md). Following and trending feeds, notifications, analytics dashboards, and expanded recovery verification are tracked in [Implementation status](PROGRESS.md).

## 7. Repository and reference map

| Location | What to read |
| --- | --- |
| `frontend/src/` | React application, screens, media player, and feed ranking |
| `backend/` | Gateway and Spring services, including service-owned migrations |
| `docker-compose.yml` | Runtime wiring, service ports, health checks, and volumes |
| `scripts/` | Local configuration, admin provisioning, and infrastructure smoke checks |
| `tests/design/` | Browser verification scripts |
| [API reference](API.md) | HTTP routes, access rules, and upload and history contracts |
| [Operations guide](OPERATIONS.md) | Configuration, admin access, deployment, and troubleshooting |
