# Operations guide

## Configure a local installation

Follow the [README quick start](../README.md#run-locally). Generate `.env` once and keep it private. Compose uses the stored values when it creates the database accounts and RabbitMQ credentials.

| Setting | Purpose |
| --- | --- |
| `FRONTEND_PORT` | Web app listener on loopback. Default 4173. |
| `GATEWAY_PORT` | API gateway listener on loopback. Default 18080. |
| `RABBITMQ_MANAGEMENT_PORT` | RabbitMQ UI listener on loopback. Default 15672. |
| `MYSQL_ROOT_PASSWORD`, `*_DB_PASSWORD` | MySQL root and service account credentials. |
| `RABBITMQ_PASSWORD` | Credential for the `clipstream` RabbitMQ account. |
| `AUTH_ALLOWED_ORIGINS` | Comma-separated origins allowed for browser session operations. |
| `AUTH_SECURE_COOKIE` | Set to `true` when serving over HTTPS. |
| `CLIPSTREAM_ADMIN_ALIAS_ACCOUNT` | Optional installation-specific mapping for the local admin alias. |

## Administrator access

Register a dedicated account through ClipStream. With Compose running, grant the role from the repository root using PowerShell 7.

```powershell
pwsh -File scripts/bootstrap/Grant-LocalAdmin.ps1 -Username your_username
```

Open [the administrator workspace](http://127.0.0.1:4173/admin) and sign in again to receive the administrator role in a new access token. Use the provisioned account’s own credentials for each deployed instance.

## Deploy on one EC2 instance

This layout hosts Compose and a TLS reverse proxy on a single Linux host. Capacity and recovery depend on that host and its attached storage.

1. Provision a Linux EC2 instance and size its persistent EBS storage for uploaded sources, generated renditions, MySQL, and backups. FFmpeg workloads determine the CPU allocation you need.
2. Install Docker Engine and the Compose plugin. Copy the repository to the instance, generate `.env` locally on the instance, and keep the credentials private.
3. Point a DNS record at the instance. Allow public TCP 80 and 443 in the security group for HTTPS and certificate handling. Limit shell access to your administration path.
4. Set `AUTH_ALLOWED_ORIGINS` to the HTTPS frontend origin and `AUTH_SECURE_COOKIE=true`. Keep the gateway and management listeners bound to loopback.
5. Run `docker compose config --quiet` followed by `docker compose up -d --build --wait`. Configure a host-level TLS reverse proxy to forward the public hostname to `127.0.0.1:4173`. Set its upload request size and timeouts to accommodate the application’s upload limit.
6. Provision an administrator. Verify refresh, upload, playback, search, and administrator access through the public HTTPS origin.
7. Schedule backups to separate storage and run a restore rehearsal. Monitor disk space, worker failures, queue depth, and HTTP health.

## Persistence and backups

| Named volume | What it stores |
| --- | --- |
| `mysql-data` | Accounts, profiles, video and job records, engagement, reports, and feed projections |
| `video-media` | Accepted originals, thumbnails, HLS playlists, and segments |
| `rabbit-data` | RabbitMQ durable state |
| `identity-keys` | Identity token signing keys |

`docker compose restart`, `docker compose down`, and rebuilding containers preserve these volumes. Run from the same Compose project when bringing the stack back. `docker compose down -v` removes the project’s named volumes and their data. Redis has no named volume in this stack.

For a consistent disaster-recovery backup, use a maintenance window. Stop application writes and workers before capturing data. Take a MySQL logical backup or a coordinated storage snapshot and capture the media, RabbitMQ, and identity key volumes from the same recovery point. Keep an encrypted copy of `.env` and the deployed repository revision with the backups. On EC2, keep a copy outside the instance and protect the EBS volume against accidental deletion.

Rehearse restores in an isolated Compose project with unique host ports. Restore the database and files from the same backup set before opening the frontend. Confirm account access, feed entries, original and HLS media, and administrator access.

## Verify and troubleshoot

```sh
docker compose ps
docker compose logs --tail 100
```

On Windows, run `pwsh -File scripts/smoke/Test-Infrastructure.ps1` to check the infrastructure, application health, and database access boundaries.

| Symptom | Check |
| --- | --- |
| Frontend won’t open | Confirm the frontend container is healthy and that `FRONTEND_PORT` is free. |
| Login works but refresh fails | Check the exact HTTPS origin, expected cookie settings, and User service logs. |
| An accepted clip stays queued | Check the Video and RabbitMQ logs, broker queue state, and free space on the media volume. |
| The clip plays but is missing in search | Check the Feed projection and RabbitMQ delivery. |
| HLS fails or disappears | Confirm current clip visibility, media files, and the master and variant requests. |
| MySQL reports access denied after a redeploy | Check that the current credentials match those used to initialize the existing data volume. |
