# ours — relationship board (prototype)

A responsive, browser-only first version of your shared relationship archive.

## Run it
1. Download and unzip this folder.
2. Open `index.html` in a modern browser. For the map and best local-file behaviour, use a local web server:
   - Install Node.js, then run `npx serve .` inside this folder, or
   - Use VS Code's Live Server extension.
3. The sample timeline, map pin and views are demo content. Add your own memories from **Add memory**.

## What works in this prototype
- Timeline with chronological cards and independent milestone markers.
- Map pins for places/events when latitude and longitude are supplied.
- Media gallery for image/video entries.
- Whiteboard notes.
- Search, tag filtering and year filtering.
- Expand an item; delete an item.
- Local browser persistence via localStorage.

## Important limitations
This is a front-end prototype, not yet the shared/private production app:
- Data is stored only in the browser profile where it was entered.
- It does not sync between you and your girlfriend or between devices.
- Media is embedded in browser storage and limited to 1.5 MB per file in this prototype.
- Do not put intimate/private material into this prototype until authentication, access policies and cloud storage are configured.
- Map tiles are fetched from OpenStreetMap; Leaflet and fonts load from public CDNs.

## Production upgrade plan
Recommended next stack:
- GitHub Pages or Vercel for frontend hosting.
- Supabase Auth + PostgreSQL for users, events, media metadata, locations, markers, comments and whiteboard notes.
- Google Drive API for media file storage, with OAuth authorization and a small trusted backend/serverless function for secure upload handling.
- Never put Google client secrets, service-account keys, or Supabase service-role keys in browser code.

Suggested database entities:
- `profiles`: `id`, `display_name`
- `boards`: `id`, `title`, `created_at`
- `board_members`: `board_id`, `user_id`, `role`
- `events`: `id`, `board_id`, `title`, `description`, `occurred_at`, `location_id`, `created_by`
- `media`: `id`, `board_id`, `title`, `description`, `taken_at`, `location_id`, `drive_file_id`, `mime_type`, `created_by`
- `locations`: `id`, `board_id`, `name`, `latitude`, `longitude`, `description`, `location_type`
- `tags`: `id`, `board_id`, `name`
- `event_tags`, `media_tags`: join tables
- `timeline_markers`: `id`, `board_id`, `title`, `marked_at`, `style`, `description`
- `comments`: `id`, `board_id`, `event_id` nullable, `media_id` nullable, `body`, `created_by`
- `whiteboard_items`: `id`, `board_id`, `kind`, `content`, `x`, `y`, `created_by`

All rows should be scoped to a board, and Supabase Row Level Security should ensure only board members can read or write them.
