# Identity phase design

Phase 3 implements the User service and gateway behavior after the infrastructure gate. Public browser calls use the frontend origin. The gateway routes public User and Auth prefixes to the User service. Downstream services will validate JWT claims independently as their protected routes are introduced.

## Sessions and claims

- Registration accepts a normalized unique username and email, hashes the password with BCrypt, inserts the profile and writes a `user.created` outbox event in one transaction. Reject passwords over BCrypt's 72-byte input limit.
- Login accepts username or email and returns an access token. Keep access tokens in browser memory. Issue a random refresh token as an HttpOnly SameSite cookie under `/api/auth`, with Secure enabled when deployed over HTTPS.
- Access tokens use RS256 with an issuer, the ClipStream API audience, UUID subject, role and bounded expiry. The private key belongs to User. A Compose-internal public JWKS endpoint allows gateway and business service validation. Persist the signing key across local restarts.
- Store refresh token hashes with family ID, user ID, expiration and revocation records. Refresh locks the family row, revokes the used token, and issues a new token atomically. Reuse of a rotated token revokes the family. The browser shares one refresh request per tab and coordinates cookie refresh across tabs.
- Require an allowed browser Origin on cookie-based mutation requests. Logout revokes the family and expires the cookie. Apply bounded rate limits to authentication attempts.
- Suspension revokes active refresh families. Self-service changes and login/refresh check authoritative account status. Access tokens expire within a short, documented revocation window for independently validating downstream services.

## User schema and contracts

```mermaid
erDiagram
    USERS ||--|| PROFILES : owns
    USERS ||--o{ INTERESTS : chooses
    USERS ||--o{ FOLLOWS : follows
    USERS ||--o{ FOLLOWS : followed_by
    USERS ||--o{ REFRESH_FAMILIES : signs_in
    REFRESH_FAMILIES ||--o{ REFRESH_TOKENS : rotates
```

| Endpoint | Access | Expected behavior |
|---|---|---|
| POST /api/auth/register | Public | 201 and public identity summary |
| POST /api/auth/login | Public | 200, access token and refresh cookie |
| POST /api/auth/refresh | Refresh cookie and allowed Origin | 200 and rotated refresh cookie, 401 on expiry or reuse |
| POST /api/auth/logout | Allowed Origin | 204 and expired cookie, repeatable |
| GET /api/users/me | Authenticated | Own profile and interests |
| PATCH /api/users/me | Authenticated | Allowlisted profile fields only |
| GET /api/users/{id} | Public | Public profile and follow counts |
| PUT /api/users/me/interests | Authenticated | Replace category IDs atomically |
| PUT, DELETE /api/users/{id}/follow | Authenticated | Idempotent follow change, no self-follow |
| GET /api/users/{id}/followers and /following | Public | Bounded stable pages, no private account fields |
| PATCH /api/users/admin/{id}/status | Admin | Suspend or reactivate account with an audit record |

Add tests for invalid and expired JWT, token rotation and reuse, concurrent follow inserts, role enforcement, suspension, and persisted signup from the same-origin application. Do not advance to ingestion until the identity gate passes.

## Implemented registration slice

POST /api/auth/register accepts JSON. Usernames use 3–24 ASCII letters, digits or underscores and are normalized before insertion. Duplicate usernames or emails return HTTP 409 with ACCOUNT_EXISTS. Validation errors return HTTP 400 with INVALID_REGISTRATION or INVALID_PASSWORD. The service returns id, username and displayName after committing the account, profile and outbox record. Registration creates no session.

## Implemented sessions and account preferences

- The User service signs RS256 JWTs with a five-minute lifetime and the ClipStream API audience. The gateway and User service validate JWTs independently. Tokens already issued may remain valid until their expiry plus the verifier clock tolerance. Sign-out revokes the refresh family immediately.
- The private JWK is permission-restricted in the dedicated User service volume. Its public counterpart is served only through the internal User route. Persist the volume through service recreation.
- The refresh cookie is HttpOnly with SameSite=Strict. Its absolute lifetime is 14 days. Refresh rotates the opaque token, and a replay revokes its family. Browser access tokens stay in memory, and Web Locks coordinate cookie changes across tabs when the browser supports them.
- Cookie mutations require an exact allowed Origin. Default origins cover the Compose frontend and Vite defaults on localhost and 127.0.0.1. Set AUTH_ALLOWED_ORIGINS for a different origin and AUTH_SECURE_COOKIE=true when using HTTPS. Local HTTP uses a non-Secure cookie.
- The local User process limits sign-in attempts to eight per normalized identifier and 60 total per UTC minute. The window resets on restart.
- GET /api/users/me returns the active account's display name, bio and category IDs. PATCH /api/users/me accepts displayName and bio. PUT /api/users/me/interests replaces category IDs. Available IDs are outdoors, cinematography, creative-process and technology. Actual profile changes commit with versioned outbox events. Event delivery remains pending.
