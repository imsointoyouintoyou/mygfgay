# Version 6 security migration — checklist

## Before publishing
1. Keep the production branch `main` on v4 until all of the checklist below is ready. Do not delete existing data or replace the folder/Sheet IDs. Download private backups of the Sheet and media.
2. Select the Google Cloud project with the existing OAuth client in [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients). Confirm the project number on [Project settings](https://console.cloud.google.com/iam-admin/settings). The prefixed number in the client ID was used for the initial Picker app ID; explicitly verify it matches.
3. Enable [Google Picker API](https://console.cloud.google.com/apis/library/picker.googleapis.com) in that same project. Keep [Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) and [Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com) enabled.
4. Create a separate API key in [Credentials](https://console.cloud.google.com/apis/credentials). Name it "Ours Picker browser". Under application restrictions select Websites; add both `https://imsointoyouintoyou.github.io/*` and `https://docs.google.com/*`. Under API restrictions select Restrict key → Google Picker API. Save. The browser key is public by design; never use the existing Maps key, OAuth client secret or a service account key instead.
5. On the security branch, set `pickerKey` to the restricted Picker browser key and `pickerAppId` to the verified OAuth project number in `config.js`. Keep the existing Maps key and IDs unchanged. Review the diff.
6. In [Data Access](https://console.cloud.google.com/auth/scopes), add:
   - `https://www.googleapis.com/auth/drive.file`
   - `https://www.googleapis.com/auth/drive.readonly`

   Keep `openid`, `https://www.googleapis.com/auth/userinfo.email`, and `https://www.googleapis.com/auth/userinfo.profile`. **Do not remove the old full Drive/Sheets scope declarations yet**, because v4 still needs them while it is live.
7. Verify [Audience](https://console.cloud.google.com/auth/audience) is External, Testing, with exactly the two intended accounts. Neither Maps nor Picker needs a second OAuth client.
8. In Drive and Sheets, check General access is Restricted and the two users have Editor rights. Check there are no unexpected direct shares on existing media. Enable two-step verification on both Google accounts and GitHub.

## Publish and test after the key is configured
1. Review and merge the security branch PR. Look for a successful GitHub Pages deployment and hard-refresh the site. Close older open site tabs.
2. Both users: remove the old app connection at [Google Account connections](https://myaccount.google.com/connections). This revokes prior consent; it does not delete files. Sign into the updated site. Its requested scopes should allow Drive viewing and management of app-authorized files only, not all Drive or all Sheets editing.
3. On the initial screen, use **Review archive file access** if necessary. Authorize folder, select the existing configured folder in Google Picker; authorize sheet, select the existing configured spreadsheet. Confirm both file authorizations, then Open archive. Do this once per account or again if access is revoked. The page refuses incorrect file selections and checks actual Google access.
4. Two-account acceptance test:
   - view an existing photo uploaded by the other account, open video in Drive;
   - each account adds one test event and one small image, then the other account refreshes to see it;
   - edit an event, verify author/editor labels and comments;
   - pet and feed Vito, refresh on the other account, verify both counts;
   - check both records and Drive files still have Restricted sharing;
   - verify location search, map display and pins (CSP compatibility);
   - confirm blocked access from an unauthorized Gmail / logged-out tab;
   - close and reopen the site, confirm returning authorizations work.
5. Once both accounts pass, remove `https://www.googleapis.com/auth/drive` and `https://www.googleapis.com/auth/spreadsheets` from the consent screen's Data Access page. Do not remove the APIs themselves. Review both users' app connections once more. If a prior broad grant still appears, revoke and reauthorize v6 again.
6. Verify [Google Cloud Billing](https://console.cloud.google.com/billing) and [API dashboard](https://console.cloud.google.com/apis/dashboard). Picker does not require Maps billing; keep the Maps demo key separate, non-billed. No new hosting or compression service has been introduced.

## If something fails
- Picker invalid key: confirm the Picker API is enabled in the OAuth project, both referrer entries are present (Picker's iframe is hosted on docs.google.com), and the API is included in the key restriction. Confirm the project number, not the textual project ID.
- 403 writing: use Review archive file access and re-select both exact files; confirm Editor access. If using a different Gmail, check test users. Never fix this by making the archive public.
- Google consent unexpectedly requests full write access: close old tabs, hard-refresh, revoke old consent and sign into the v6 site. The v6 code rejects a token containing unrequested scopes.
- Preview blocked after a file move: ensure the file is in the designated archive folder or one of its descendants and is an indexed supported image/video. Keep file IDs stable.
- CSP errors: use browser developer console to identify the blocked origin. Do not remove the policy or enable inline scripts casually. The allowlist needs live Google sign-in, Picker and Maps compatibility testing; GitHub Pages cannot set arbitrary response headers through the current deployment.
- Rollback: if the migration cannot complete, revert the PR from GitHub (no data deletion). Restore old scope declarations only if intentionally reverting to v4 and recognize that this restores broader access. Never revoke or change sharing in a way that removes both archive owners' access.

## Design limits
Two-person sharing is enforced by Google Drive/Sheets permissions and Testing
audience, not by hiding the public page or a client-side allowlist. Both
editors can still change or re-share files they own. Google read-only access is
broad; a compromised trusted script or OAuth token can read other Drive files.
`drive.file` limits write permissions to app-authorized files, not literally
one folder. This app uses only the configured IDs and checks media ancestry,
but the app's JS checks are defense-in-depth, not an independent authorization
server. A stricter future design requires per-file selection for every other
user's new file or a trusted backend/storage identity; neither was silently
introduced. The read-only scope remains restricted and subject to Google's
testing/verification rules. The static site shares its origin with other GitHub
Pages projects on the same account, so do not host untrusted pages on that origin.

## Test instructions
From the repository directory, use Node 22+:
```sh
npm install --no-save @napi-rs/canvas sharp
node --check app.js
node --check js/security.js
node --check js/space.js
node tests/integration.cjs
```
Tests simulate two accounts and Picker. Desktop and mobile Chromium checks
with mocked Google services passed; real OAuth, Picker/Maps CSP compatibility,
API grants, and video encoding require live acceptance testing. Do not put
real photos, credentials, test-account addresses or exported records in Git.
