# Identity storage design

Use `user_db` and the User service migration history. Existing outbox migration V1 remains intact. The identity migration defines account tables, session tables and the administrative audit log.

| Table | Key and consistency constraints |
|---|---|
| users | UUID primary key. Unique normalized username and email. BCrypt hash. Enumerated role and status. UTC creation with optimistic version. |
| profiles | One row per user using the user foreign key as primary key. Public display name, bio and optional avatar reference. |
| interests | Primary key on user and category. Replace in a transaction. |
| follows | Primary key on follower and followee. Reverse lookup index on followee, creation and follower. Reject self-follow. |
| refresh_families | UUID primary key with index on user. Absolute expiry and optional revocation time. |
| refresh_tokens | SHA-256 digest of an opaque high-entropy secret, unique. Family foreign key, creation time, expiry and consumed timestamp. |
| moderation actions | Append-only actor, subject, action, optional reason and creation time. |
| outbox_events | Existing table. Identity mutations insert versioned JSON events in the same transaction as their source writes. |

Refresh rotation and account suspension must use a consistent lock order. Persist family revocation for replay before returning the failure response. Avoid deleting consumed token digests until the family expires so the server can recognize reuse. Keep follow status and event creation atomic. Duplicate follows must leave a single row and one state-transition event.
