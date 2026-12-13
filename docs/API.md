# API reference

Use the origin serving the app, for example `http://127.0.0.1:4173`. Nginx forwards `/api` requests to the gateway. Protected endpoints use `Authorization: Bearer <access-token>`. Administrator routes require an administrator session with the appropriate role. Paths containing `{id}` take the applicable clip, user, comment, or report ID.

## Identity and creators

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/register` | Create an account. |
| `POST /api/auth/login` | Obtain a member session. |
| `POST /api/auth/admin/login` | Obtain an administrator session. |
| `POST /api/auth/refresh`, `POST /api/auth/logout` | Rotate or revoke a session using its refresh cookie and an allowed origin. |
| `GET /api/users/me`, `PATCH /api/users/me` | Read or update your profile. |
| `PUT /api/users/me/interests` | Replace your interests. |
| `GET /api/users/{id}` | Read a public creator profile. |
| `GET /api/users/{id}/followers`, `GET /api/users/{id}/following` | List social connections. |
| `GET /api/users/{id}/follow`, `PUT /api/users/{id}/follow`, `DELETE /api/users/{id}/follow` | Check, follow, or unfollow a creator. |

See the [identity contract](api/IDENTITY.md) for payloads and session details.

## Upload, discovery, and media

| Method and path | Purpose |
| --- | --- |
| `POST /api/videos/upload` | Submit a multipart upload as a member. Returns HTTP 202 and the queued job. |
| `GET /api/videos/{id}/status` | Read processing status as the creator or an administrator. |
| `POST /api/videos/{id}/retry` | Retry an eligible failed job as the creator or an administrator. |
| `GET /api/videos/{id}` | Read published clip details. |
| `GET /api/feed/latest`, `GET /api/search` | List or search public clips. |
| `GET /api/media/{id}/master.m3u8` | Read the adaptive HLS master playlist. |
| `GET /api/media/{id}/thumbnail.jpg` | Read the video thumbnail. |
| `GET /api/media/{id}/{quality}/playlist.m3u8` | Read a quality-specific media playlist. Follow its relative segment URLs. |

Compose upload example using curl. Replace the token, category, and local file path with values for your account and installation. The upload UI lists accepted categories.

```bash
curl --fail-with-body http://127.0.0.1:4173/api/videos/upload \
  -H "Authorization: Bearer ${ACCESS_TOKEN}" \
  -F 'file=@clip.mp4' \
  -F 'caption=Behind the scenes' \
  -F "category=${CLIP_CATEGORY}" \
  -F 'hashtags=behindthescenes'
```

Multipart fields `trimStartMs` and `trimEndMs` are optional. Omit both for the full source. The source can be up to 120 seconds by default, and the selected clip must run between 3 and 60 seconds. Use the returned `videoId` for status and detail requests.

Feed and search accept `q`, `creator`, `limit`, and `cursor`. Page size defaults to 12 and accepts 1 through 30. Queries are limited to 100 characters and eight space-separated terms. All terms must match. A term starting with `#` targets an exact hashtag. Treat `nextCursor` as opaque and pass it back with the same search and creator filters.

## Engagement and reporting

| Method and path | Purpose |
| --- | --- |
| `GET /api/engagement/videos/{id}/like` | Read like count and viewer state. |
| `PUT /api/engagement/videos/{id}/like`, `DELETE /api/engagement/videos/{id}/like` | Like or unlike as a member. |
| `GET /api/engagement/videos/{id}/comments`, `POST /api/engagement/videos/{id}/comments` | List comments or add a comment as a member. |
| `DELETE /api/engagement/comments/{id}` | Delete your comment or moderate it as an administrator. |
| `GET /api/engagement/videos/{id}/save`, `PUT /api/engagement/videos/{id}/save`, `DELETE /api/engagement/videos/{id}/save` | Check or update private saved state. |
| `GET /api/engagement/saved` | List your saved clips. |
| `GET /api/engagement/recommendations/{accountId}` | Read up to 150 recent recommendation signals for the signed-in account, including watch, like, and save activity from the past 30 days. |
| `PUT /api/engagement/recommendations/{accountId}/watches` | Submit up to 150 watch records for the signed-in account. Each record contains `videoId`, `progressPercent` and optionally `watchedAt` as Unix milliseconds. |
| `POST /api/videos/{id}/report` | Report a clip as a member. Send a JSON `reason`. |

## Administration

| Method and path | Purpose |
| --- | --- |
| `GET /api/users/admin/summary` | Get account totals. |
| `GET /api/users/admin/users` | List accounts with `q`, `state`, `role`, and `after` filters. |
| `GET /api/users/admin/users/{id}` | Get account details. |
| `PATCH /api/users/admin/{id}/status` | Suspend or reactivate an account. |
| `POST /api/users/admin/users/{id}/delete` | Anonymize an account and revoke its refresh sessions. |
| `GET /api/videos/admin/summary` | Get clip, job, and storage totals. |
| `GET /api/videos/admin/jobs` | List jobs with `q`, `jobState`, and `after` filters. |
| `GET /api/videos/admin/videos/{id}/storage` | Read original-file and rendition metadata. |
| `PATCH /api/videos/admin/videos/{id}/visibility` | Remove or restore a clip using JSON `removed` and `reason`. |
| `GET /api/videos/admin/reports` | List pending reports with optional `q`. |
| `PATCH /api/videos/admin/reports/{id}` | Review a report using JSON `status` and `reason`. |

Supply a reason when recording an administrative moderation decision.
