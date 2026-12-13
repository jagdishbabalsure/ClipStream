# Product guide

## Browse and search

Home shows a **For you** feed. It mixes fresh clips and different creators, then learns from playback, likes, saves, and the interests selected in your account. Watching more of a clip gives its topic a stronger signal. Unseen clips get priority. Signed-in members get recommendations based on recent account activity across devices. Guest signals last for the tab session.

Use the search bar to find clips by caption, category, hashtag, clip ID, or creator ID. On desktop, results appear as a side-by-side thumbnail grid. Selecting a result opens a vertical player where you can scroll through matching clips one at a time. Open **Details** for the clip’s creator and publishing information. Use **Share** to copy its public link.

Guest previews are counted per browser tab. A distinct clip counts after two seconds of playback. The app shows a sign-in prompt on the third preview and gates the fourth. Shared HLS resources remain publicly accessible. Sign in to upload, interact with clips, or view your private saved list.

## Publish a clip

1. Sign in and select **Create** or **Upload**.
2. Choose a source video up to 2 minutes long and within the default 100 MB upload limit. Add a caption and hashtags, and select a category.
3. Use the start and end sliders to select a 3–60 second segment. Select **Preview selection** to play it before posting. Sources over 60 seconds initially select the first minute. Shorter valid sources can be posted in full.
4. Follow processing status on the upload screen. If processing fails and a retry is available, retry there.
5. After processing succeeds, the clip becomes playable. It appears in the feed once the publication event is applied.

Playback chooses a rendition automatically by default. The player’s quality menu lets viewers select an available rendition. Available qualities depend on the uploaded source. Open the creator link to view the creator’s profile and clips.

## Interact with clips

Use the action rail to like, comment, save, share, or open clip details. The comments panel shows the discussion for the current clip and accepts new comments from signed-in members. The **Saved** page shows the signed-in member’s private list. Use a creator profile to follow or unfollow. Report a clip for administrator review when necessary.

## Manage the platform

Open `/admin` with a provisioned administrator account. The overview shows current user, post, processing, report, and storage totals. Use the workspace tabs to find and act on records.

| Workspace | Tasks |
| --- | --- |
| Users | Search and filter accounts, open user details, suspend or reactivate access, or delete the account. |
| Clips and jobs | Find posts and jobs, inspect creator and timing information, review the original and recorded rendition sizes, preview available qualities, and change clip visibility. |
| Reports | Review reported clips and record a disposition. Change clip visibility in the clip review workflow if removal is warranted. |
| Gateway health | Check API connectivity from the administrator interface. |

Suspension can be reversed. Deletion revokes refresh sessions and anonymizes the account record so its original handle and email can be registered again. Review associated clips independently. Removing a clip blocks its public media immediately and removes it from feed and search once the visibility event is applied. Clip removal retains the underlying media.

The original storage total uses stored upload sizes. Recorded HLS storage covers segment sizes where rendition metadata is available. Manifests, thumbnails, and older unrecorded renditions sit outside that total.
