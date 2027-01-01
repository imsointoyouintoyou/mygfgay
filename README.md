# ours — Google Drive connected archive

Version 6 makes the archive a personal little universe, with the same storage-saving uploads and shared Google archive at
https://imsointoyouintoyou.github.io/mygfgay/.

## 1. Security upgrade — read before deploying

Version 6 reduces OAuth write access without breaking automatic shared previews.
The app no longer asks for full Drive write or all-Spreadsheets access. It uses
`drive.file` to write app-authorized files, and `drive.readonly` to read media
shared by either partner. Read-only Drive is still a **restricted, broad read**
scope, not folder-only security. File-specific authorization can also cover
files previously selected for this same OAuth client; revoke old consent first.

Before using the updated archive, follow [the migration checklist](docs/security-setup.md).
It requires a Google Picker API browser key from your OAuth project. The
existing Maps key is separate and unchanged. Both people must authorize the
exact existing archive folder and spreadsheet; no data migration is necessary.
Version 6 does not silently fall back to the old write scopes.

## 2. Verify Google setup

- Use the Google Cloud project containing your existing OAuth client.
- Enable Google Drive API, Google Sheets API, and Google Picker API.
- External/Testing; only the two intended Google accounts in Test users.
- Web OAuth client: authorized JavaScript origin
  `https://imsointoyouintoyou.github.io` (no path), redirect URIs empty.
- Data Access scopes: `openid`, `https://www.googleapis.com/auth/userinfo.email`,
  `https://www.googleapis.com/auth/userinfo.profile`,
  `https://www.googleapis.com/auth/drive.file`,
  `https://www.googleapis.com/auth/drive.readonly`.
- Both accounts need Editor access to the existing folder and spreadsheet.
  General access must remain Restricted.
- The tab named `Records` has 23 columns A:W; empty tabs are initialized,
  and old 21-column headers are extended without modifying records.
- No credentials other than restricted browser keys and public identifiers
  belong in the repository. Never commit OAuth secrets or tokens.
- Access tokens live only in memory and old incremental grants are rejected.
  Sign out clears the app, not Google's consent. Revoke previous consent at
  https://myaccount.google.com/connections on both accounts after v6 deploys.
- The app enforces a browser Content Security Policy, checks API paths/methods
  before including credentials, and verifies that previewed media is indexed
  and actually inside the configured Drive folder (including nested subfolders).
  The CSP is a static host allowlist, not a dynamic nonce-based policy; it
  permits styles and eval required by current Maps integration. GitHub Pages
  does not offer custom response headers through this static setup.
- The privacy and terms page describes the scope tradeoff and Maps data use.

## 3. Configure Google Maps

In GitHub, open `config.js` and click Edit. Change:

    mapsKey: "",

to:

    mapsKey: "YOUR_WEBSITE_RESTRICTED_MAPS_KEY",

Use your restricted key only, never the OAuth client secret. A browser Maps
key is visible to visitors by design. In Google Cloud Credentials restrict
the key to Websites, referrer `https://imsointoyouintoyou.github.io/*`, and
Maps JavaScript API and Places API (New). Enable Maps JavaScript API and use an eligible demo key
or a billing-enabled standard key. Review quota/cost controls; Maps may bill
after free allowances. Event/place/media forms support explicit text search with the Maps JavaScript
Places library (Places API (New)). Enable that API if required by your key.
Search runs only when you press Search, not on every keystroke. Searches and
map place details consume the Demo Key's quota or a normal key's usage.
The map is loaded only after you sign into the archive and open the Map view.
If no key is configured, location records and the location list still work.
Click the map to add a standalone pin, enter coordinates manually, or search
for a place in the form. Selecting a Google place stores its Place ID and
your own location label; coordinates/details obtained from Places are not
persisted in the spreadsheet. The map resolves the saved Place IDs when
needed, caching positions only in the active session. Search queries, place
IDs and map rendering information go to Google Maps.

## 4. Test using your own account first

1. Open the published site and choose Continue with Google.
2. Sign in using the Gmail listed as a test user, approve the requested read-only and file-specific scopes. Authorize the two files if prompted.
3. Check the archive shows your name and a synced status.
4. Add a test event with date/location/tags and attach a small JPEG or PNG.
5. Check the original file appears in the configured Drive folder and the
   `Records` sheet has an event row and a media row (with its Drive file ID).
6. Check your author name appears on the website. Open the event and comment.
7. On a second device or private window, open the same URL, authorize your
   Google account and verify the test event, photo and comment are visible.
8. Test standalone media (tag required, date/title/location optional), a
   milestone, a map pin, and the whiteboard. Test the Maps key separately.
9. Test another authorized account only after completing these checks.

If Google shows access_denied or an unverified app warning, check that the
correct Gmail was added in Audience → Test users. If origin_mismatch, use the
domain origin above with no path or trailing slash. If 403, check enabled
APIs, the granted scopes, and folder/sheet Editor permissions. If 404, check
the configured IDs and Google sharing. If the Records tab error appears,
create/rename it exactly. If a photo preview fails, open its original in Drive.
If an upload fails partway through, check the sheet and Drive folder before
retrying; the app reports how many records were saved. Files may have reached
Drive even if their metadata write failed. Do not blindly resubmit all files.

## 5. Invite your girlfriend

1. Google Cloud → Google Auth Platform → Audience → Test users → Add users.
   Add her personal Gmail (the exact account she'll sign in with).
2. In Google Drive, open the configured shared folder → Share → add that Gmail
   as Editor. Keep General access set to Restricted.
3. Share the spreadsheet with that same account as Editor if it does not
   inherit the folder permission. If the Sheet is inside the folder, verify
   the account really has Editor access to it.
4. Send the same website URL. She does not need a GitHub account or Google
   Cloud project. She signs in using her Gmail, grants the new scopes and
   authorizes the two exact archive files in Google Picker.
5. Have her add a small test photo/comment. On your device press Refresh to
   verify the author labels, synchronized data and actual access to the photo.
6. Keep the OAuth app in testing for this two-person setup.

In an ordinary shared My Drive folder, a file uploaded by her is typically
owned by her account and counts against her storage quota; a shared folder
does not automatically unify ownership or storage. Files inherit folder
sharing in the usual My Drive flow, but confirm access from both accounts.
Keep a backup of files and metadata you care about.

## Storage-saving uploads (version 4)
- The website is dark-themed, including forms, timeline, gallery, whiteboard,
  and the normal Google map.
- The form defaults to Storage saver. JPEG and static PNG images above 250 KB
  are decoded and resized to a maximum long edge of 2048 pixels, with JPEG
  quality 0.84 or WebP quality 0.90 (for PNG transparency). They are only
  uploaded in the optimized form if the file is at least 5% smaller. Animated
  images, HEIC and unsupported formats keep their original bytes.
- Choose Original quality to bypass all image/video compression. Optimized
  images can lose EXIF metadata, original resolution, and some detail.
- Optionally enable short-video compression in the form. It uses native
  browser captureStream and MediaRecorder, in real time, only for sufficiently
  large compatible videos of 1–60 seconds. It may re-encode to MP4 or WebM,
  targeting about 1.6 Mbps of video plus 128 kbps audio. If unsupported,
  unable to validate a video/audio track or duration, interrupted, or not at
  least 10% smaller, the original file is uploaded instead. Keep your tab
  visible during processing. This experimental feature has not been tested
  in a real browser/device; choose Original quality for treasured originals.
- Original files on your device and all previously uploaded Drive files are
  untouched. Only the version actually uploaded is stored in Drive (not both
  copies), and its actual size/MIME type/filename are recorded in the Sheet.
- The gallery shows the total known stored bytes for matching media records;
  it is not a Google account-wide storage meter. The upload success notice
  reports actual bytes saved. Compression does not use extra cloud APIs,
  compute services or paid processing.

## Our little universe (version 6)

- The interactive p5.js starfield shifts with pointer movement and scrolling.
  The pinned p5.js 1.11.3 script has Subresource Integrity; the website falls
  back to CSS stars if it is unavailable. Reduced-motion settings are honored.
- The Big Bang begins on 3 September 2026 (edit the origin date and its hero
  label if the year is different). The interactive star and timeline origin
  require no new stored record. The date filter can use this origin or
  user-created milestones.
- Timeline cards scroll horizontally; view tabs, filters and add-memory
  controls sit next to the timeline. Mobile layouts also support touch scroll.
- Vito is an original animated pixel cat. Both accounts can pet and feed him.
  Care counts synchronize as lightweight, author-attributed `vito` rows in
  the existing Records sheet; care actions do not appear as memory cards.
  There is no new storage schema, service, or paid API for the graphics or cat.

## Features and current limitations

- Timeline with chronological event and standalone media cards; dated
  milestones; inclusive before/after filtering at day granularity.
- Multiple images/videos per event, standalone media/text with mandatory tags,
  comments, creation author/date, location pins and whiteboard notes.
- Google Maps place search when configured, manual coordinates or map click as
  a fallback. Search results require a working Places-enabled Maps key.
- Photo gallery; images are read privately with authenticated Drive requests,
  not public share links. Videos can be opened in Drive; modest-size videos
  can be loaded on demand in the app. Unsupported formats may need Drive's
  preview. Larger videos are not streamed in the app.
- Photos/videos upload via Drive resumable sessions and Sheets stores IDs.
  Interrupted transfers may need to be restarted; uploads don't resume
  after closing the browser. Original filenames/formats are preserved when original quality is selected or compression falls back. Optimized files may have a new extension.
- New records and comments are appended using unique IDs and RAW Sheet values.
  Other devices refresh on focus, every ~30 seconds while active, or by
  pressing Refresh. This is shared cloud sync, not real-time push or offline
  sync. Each session reauthorizes with Google.
- Whiteboard uses a scrollable shared surface with draggable note/pinned
  memory cards. Position changes are appended as layout records and the most
  recent saved layout is shown.
- Events can be edited from their timeline card or detail view. The editor
  preserves original event author, ID and comments; revisions append
  `event_edit` rows carrying the editor and timestamp. Title/date/time,
  location, description and tags are editable. New photo/video attachments
  append separate media rows and original files in Drive. Existing files
  remain attached. Attachments originating in an event follow edited event
  date/time and location; independently added media retains its own metadata.
  The new version checks for stale edits before saving, but simultaneous
  edits can still race; the most recently appended revision takes precedence.
  Reload any old open browser tabs. No deletion UI yet. Do not change the
  header or sort only one column. Editors can modify Sheets, so this is not
  a tamper-proof audit log.
- The old browser-only prototype data is not migrated. It remains in its
  original browser localStorage until cleared. Re-enter important prototype
  entries or export them before replacing or removing local data.
- No real Google account actions were performed during development. Syntax,
  structural checks, isolated mock API flows and real synthetic JPEG/PNG encoding
  using a test canvas adapter were tested. Desktop/mobile Chromium tests with
  simulated Google APIs passed, including the authentic p5.js library,
  horizontal timeline, filters, Vito, and sign-out. Real Google consent,
  uploads, Picker and Maps compatibility still need live acceptance testing.

Google documentation:
- https://developers.google.com/identity/oauth2/web/guides/use-token-model
- https://developers.google.com/workspace/drive/api/guides/manage-uploads
- https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/append
- https://developers.google.com/maps/documentation/javascript/load-maps-js-api
- https://developers.google.com/maps/api-security-best-practices
