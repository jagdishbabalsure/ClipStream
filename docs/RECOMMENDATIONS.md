# For You recommendations

## What members see

Sign in, watch clips, like or save the ones you enjoy, and open Home on another device using the same account. ClipStream uses your recent activity and the interests selected in your account to rank the **For You** feed. A second device can show a different order because discovery is mixed into each feed visit. Search and creator pages keep their existing ordering.

## How the data moves

```mermaid
flowchart LR
    P[Clip player] -->|Watch progress| E[Engagement service]
    A[Like and save actions] --> E
    E --> D[(MySQL engagement schema)]
    H[Home on another device] -->|Authenticated history request| E
    E -->|Resolve categories and creators| F[Feed service]
    F -->|Visible clip metadata| E
    E -->|Recent account signals| H
    U[Account interests] --> H
    F -->|Visible clip candidates| H
    H --> R[Ranked For You feed]
```

1. During playback, the player submits watch milestones after at least two seconds of actual playback in a visible tab. The stored milestones are 15%, 50%, and 100%, with 100% representing at least 90% watched.
2. Engagement stores one watch record per account and clip in `recommendation_watches`. Updates can be replayed safely, and a lower progress update within the same 30-day window preserves the higher milestone. Likes and saves use their existing tables.
3. When Home opens, the browser loads the signed-in profile, visible clip candidates, and account history. Engagement combines watch progress, current likes, and current saves, then asks Feed for category and creator metadata. Removed clips are excluded once their visibility update reaches Feed.
4. The browser ranks each batch of candidates. During a session, new feedback can reorder upcoming clips while keeping the current and next clip in place.

## How clips are ranked

| Signal | Effect |
| --- | --- |
| Selected interests | Give matching categories a boost immediately, including for new accounts. |
| Watch progress | A deeper watch gives the clip’s category and creator more weight. Already watched clips are placed lower so viewers see more unseen clips. |
| Likes and saves | Add stronger preference signals, with saves weighted more heavily than likes. Unliking or unsaving removes that action from subsequent history reads. |
| Freshness and variety | Give recent clips a modest boost, reduce repeated creators and categories, and make room for exploration every fourth position. |

The history response contains up to 150 distinct clips with activity from the past 30 days. Signal weights decay with age. Candidates come from the published feed in batches of up to 30, and the browser ranks within each loaded batch. This keeps pagination stable while changing the order a viewer sees.

## Cross-device behavior and privacy

- Watch progress follows the signed-in account. Existing recent likes and saves are read directly from MySQL.
- Compatible watch history from the earlier browser-only version is submitted when the member next uses that browser. Pending watch updates retry on the next playback milestone or Home visit.
- Guests get variety and session-based recommendations. Guest activity stays in the current tab.
- History endpoints require authentication and check that the requested account ID matches the signed-in account.
- A device loads current history when it opens Home. Other open devices pick up new activity on their next Home visit or refresh.

## Verify it locally

1. In your usual browser, sign in, watch most of a clip, like another, and save a third.
2. In a private window or another browser, sign in with the **same account** and open Home. With several published clips available, look for a mix that favors related topics and puts previously watched clips lower.
3. To check the exact inputs, open the browser’s developer tools and inspect the response to `GET /api/engagement/recommendations/{accountId}`. Recent rows should include the clip IDs and their watch, like, or save signals.
4. Remove one like or save, refresh Home in the second browser, and check that its corresponding flag is cleared or its row is absent if it had no other activity.

The migration runs automatically when Engagement starts. The feature was verified with two isolated browser sessions against MySQL, including a playback milestone reaching the database, replayed watch progress, removal of like and save signals, and denial of access from a different account.

See the [API reference](API.md#engagement-and-reporting), [architecture guide](ARCHITECTURE.md#recommendation-history), and [product guide](PRODUCT.md#browse-and-search).
