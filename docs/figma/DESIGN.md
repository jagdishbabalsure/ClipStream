# ClipStream local design specification

The editable, offline prototype lives in [design/index.html](../../design/index.html). It uses in-memory sample data for the approval review. Review the feed first, then use its navigation, the creator profile shortcuts or the desktop discovery panel.

## Tokens and components

| Token | Value |
|---|---|
| Canvas, panel and divider | #0B0B10, #18181F, #2C2C38 |
| Action, selected text and focus | #7C3AED, #C4B5FD, #22D3EE |
| Text and muted text | #F4F4F5, #A1A1AA |
| Type | Inter where installed, system sans-serif fallback |
| Rhythm | 4/8 px spacing increments, 44 px minimum interactive height |
| Corners | 8–10 px control, 14 px panel, 18 px media |

Use a sticky sidebar and optional discovery column at desktop widths, sidebar with single content region on tablet, and a safe-area-aware five-item bottom navigation on mobile. Review at 1440, 768, 390 and 320 px. Keep controls labelled, use visible cyan focus, support keyboard dismissal and focus return for dialogs, and respect reduced-motion preferences.

## Review flows

- **Onboarding.** Profile → Settings → Sign in → Create an account → fictional credentials → interests → feed.
- **Creation.** Create → choose a local file and preview → edit trim and metadata → sample processing → inspect retry and ready states → publish sample → clip detail.
- **Engagement.** Feed → quality menu → follow or like → sample comments → save and inspect Profile → Saved → share link or report.
- **Moderation.** Settings → Admin preview → remove the sample → open its detail link → review unavailable treatment → restore from Admin. Inspect Users, Jobs, Health and QoE.
- **Other states.** Following before following a creator, no search matches, empty saved clips, feed Loading/Empty/Error from Settings, camera permission preview and job failure. Notifications offer a sample unread-to-read transition.

## Player implementation handoff

The design uses a still image and a sample quality menu. The application will use vertical snap scrolling, one active muted clip, real play/pause, mute, seek, fullscreen, elapsed time, buffering and retry controls. Place quality and the active rendition near the top of the player. Keep caption/creator text over a dark scrim and engagement actions within reach. For buffering, retain the poster or last frame and show an accessible status indicator. For a playback failure, leave the caption visible and provide Retry. Native HLS shows Auto without manual options. Use actual player events for all runtime states.

## Fixture provenance

`design/assets/river.png` is an original AI-generated forest, mountain and river photograph created for this prototype. All user names, report statuses, counts and metrics in the prototype are fictional. The user-selected local preview file stays in the browser.
