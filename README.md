# ClipStream

ClipStream is a short-video platform for publishing, discovering, and sharing clips. Viewers can browse a vertical feed, search by topic or hashtag, and open shared clips. Members can publish videos, follow creators, like and comment, and keep a private saved list. Administrators manage accounts, review reports, inspect upload jobs, and preview available video qualities from a dedicated workspace.

## Run locally

Install Docker with Compose support. On Windows, start Docker Desktop with the Linux container engine. From the repository root, generate local configuration once using the command for your shell.

**Windows PowerShell**

```powershell
& scripts/bootstrap/New-LocalEnv.ps1
```

**Linux or macOS**

```bash
sh scripts/bootstrap/new-local-env.sh
```

**Start the stack**

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

Open [ClipStream](http://127.0.0.1:4173/). Register or sign in to upload a clip. Open the [administrator workspace](http://127.0.0.1:4173/admin) with a provisioned administrator account. See the [operations guide](docs/OPERATIONS.md#administrator-access) for provisioning.

**Restart or stop**

```sh
docker compose restart
docker compose down
```

Accounts, posts, comments, and media survive normal restarts and shutdowns through named volumes. A later `docker compose up -d --wait` starts the stack using the same data when run under the same Compose project. The [persistence guide](docs/OPERATIONS.md#persistence-and-backups) explains volume removal and host recovery.

## Technology and architecture

| Layer | Technology and responsibility |
| --- | --- |
| Web application | React 19, TypeScript, Vite, and Nginx serve the responsive application and proxy API and media requests. |
| API | Java 21, Spring Boot, Spring Security, and Spring Cloud Gateway route requests to User, Video, Feed, Engagement, and Analytics services. |
| Storage and messaging | MySQL stores service-owned records, Flyway applies migrations, and RabbitMQ delivers processing and publication events. Redis is provisioned with the stack. |
| Media | FFprobe validates sources, FFmpeg generates adaptive HLS and thumbnails, and hls.js or native HLS plays them. |

The Video service queues processing after upload and publishes a clip once its media is ready. The Feed service builds its searchable listing from publication and visibility events. See the [architecture diagrams](docs/ARCHITECTURE.md) for request routing, publishing, authentication, and data ownership.

## Documentation

| Guide | Covers |
| --- | --- |
| [Complete project report](docs/PROJECT_REPORT.md) | Product walkthrough, technology stack, architecture, deployment, and verification |
| [Downloadable project report (PDF)](output/pdf/ClipStream-Project-Report.pdf) | Formatted report with architecture and workflow diagrams |
| [Product guide](docs/PRODUCT.md) | Viewer, creator, member, and administrator workflows |
| [Architecture](docs/ARCHITECTURE.md) | Service boundaries, diagrams, publishing flow, and persistence model |
| [For You recommendations](docs/RECOMMENDATIONS.md) | Ranking, database history, cross-device behavior, and verification |
| [API reference](docs/API.md) | API routes, access requirements, pagination, and upload example |
| [Operations](docs/OPERATIONS.md) | Setup, admin access, EC2 deployment, backups, and troubleshooting |
| [Implementation status](docs/PROGRESS.md) | Available features and remaining work |
| [Test records](docs/TEST_RESULTS.md) | Verification history |
| [Design specification](docs/figma/DESIGN.md) | Interface design reference |
| [Architecture decisions](docs/DECISIONS.md) | Technology and environment decisions |

## Frontend development

Start the Compose stack first so Vite can access the API gateway. Then run the following from the repository root.

```sh
cd frontend
npm ci
npm run dev
```

Open [the Vite development server](http://127.0.0.1:5173/). Set `CLIPSTREAM_GATEWAY_URL` before starting Vite if the gateway uses a different address. Run `npm run build` for TypeScript checking and the production bundle.
