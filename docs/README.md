# Using AevumFlow

This is the guide for people using the site. Install and server setup are in the [project README](../README.md).

Open the site at `http://localhost:3000` unless it is hosted somewhere else. The account menu is your avatar at the right of the bar.

## First visit

If nobody has finished setup, the site opens the setup wizard.

1. Create the super admin email and password. This account is already verified, so you can sign in before mail works. The password must be at least 8 characters.
2. Add SMTP if you want verification and account-change emails. You can skip this and turn mail on later from Admin.
3. Choose what an Explore thumbnail does on hover: zoom, a short GIF, or a muted video.

There is one super admin. After that account exists, `/setup` returns you to the landing page.

## Sign in and accounts

Signed-out visitors see **Sign in** and **Sign up**. Registration asks for a name, an email, and a password. If email verification is on, the new account cannot sign in until the link in that email is opened.

Five wrong passwords (or wrong two-factor codes) for one account within 15 minutes lock that account's sign-in for 15 minutes, and 20 failures from one IP address lock that address for 15 minutes. A locked sign-in is refused even with the right password, and the page says "Too many failed sign-ins. Try again in 15 minutes." Unknown emails and usernames lock the same way, so a lockout does not reveal whether an account exists. Resetting the password with **Forgot password?** lifts the account lock. The IP limit relies on nginx seeing the real client address: behind a reverse proxy or Cloudflare Tunnel (`cloudflared`), set `TRUSTED_PROXIES` (for example `172.18.0.0/16`) and `REAL_IP_HEADER` (`CF-Connecting-IP` for Cloudflare / `cloudflared`, or `X-Forwarded-For` for Traefik/Caddy/nginx) in `.env` and restart the `video` container. Otherwise every visitor shares one IP and 20 failures lock everyone out. Creating an account (20 per 15 minutes), resending a verification email (10), requesting a password reset (10), and the setup SMTP test (5) are limited per IP the same way; the request over the limit says "Too many requests from this network. Try again in 15 minutes."

**Forgot password?** appears on the sign-in page when SMTP is on and configured. It sends a one-hour link to the address on the account. The page says a link was sent even when that address has no account. The link opens a page to choose a new password and works once. Completing a reset signs out every signed-in device. Changing a password while signed in stays on **Settings**, and it signs out your other devices.

The account menu has, from top to bottom:

- Your name, which opens your profile, then **Account settings** (your name, email, and password), **API keys** (playback in another player), and **Your statistics** (your own uploads)
- **Workspace** section, labelled with the current workspace's name: **Settings** (workspace name, members, invites, leave/delete), **Folders**, **Trash**, and **Statistics** (for workspace Owners and Admins)
- **Admin** section (staff only): **Admin panel** and site-wide **Statistics**
- **Theme** and **Sign out**

## Roles

| | Signed out | Viewer | User | Admin | Super admin |
| --- | --- | --- | --- | --- | --- |
| Watch a public video on its page | Yes, unless a key is required | Yes | Yes | Yes | Yes |
| Upload | | | Yes | Yes | Yes |
| Create a folder | | | Yes | Yes | Yes |
| Delete a folder you own | | | Yes | Yes | Yes |
| Personal statistics | | | Yes | In the account menu | In the account menu |
| Admin and site-wide statistics | | | | Yes | Yes |
| Change a lower role | | | | Up to admin | Up to super admin |
| Edit any video, folder, or account from Admin | | | | | Yes |
| Disable another person's API key | | | | | Yes |

A viewer (such as the seeded guest account) can sign in and watch. Viewers do not get Upload, folder creation, or Statistics. Opening `/statistics` sends a viewer to Explore.

A user works with their own videos and folders. An admin can see every account and the whole library, and can raise a guest or user as far as admin. The super admin can change content and accounts from the admin tables, and can hand the super admin role to someone else. That handoff demotes the current super admin to admin. The site keeps exactly one super admin.

Staff means admin and super admin. Both can open **Admin** and the site-wide **Statistics** link in the bar.

## Landing page, Home, and Explore

`/` introduces the site. Signing in without another destination opens `/home`, which lists the current workspace's videos you can watch, grouped by folder. `/workspace/content` (linked from **Workspace settings**) is a dedicated page for the current workspace's accessible videos and folders, with a folder shelf to filter the video list. **Explore** (`/explore`) lists only **Public** videos from every workspace, with each video's workspace name. Clicking a video's `#tag` or visiting `/explore?tag=<tag>` filters Explore to Public videos with that tag.

### Search

Explore, Home, `/workspace/content`, and the admin **Videos** tab have a search bar. Everything lives in the URL, so a search can be bookmarked or shared:

- `q`: words to find. Every plain word must appear in the title or description (case-insensitive for ASCII letters). The admin Videos tab also matches the uploader's name, username, or email. `%` and `_` split words and are never wildcards.
- `#tag` in `q`, or `?tag=<tag>` (repeatable): every tag must be on the video.
- `from` and `to`: an inclusive upload date range in `YYYY-MM-DD`, set by the bar's **Upload date** menu (Today, Past 7 days, Past 30 days, and Past year set only `from`; Custom range sets either end). The bar adds `tz` (the browser's `getTimezoneOffset()` in minutes), so a day is the searcher's local day.

Search only narrows what the page already shows: Explore stays Public-only, Home and workspace content keep the usual watch checks, and admin keeps trashed videos out. Results page with `?page=` (50 rows and **Load more** in admin). Home shows one flat list with a result count while a search is active. The query is parsed on the server in `src/lib/video-search.ts` (`parseVideoSearch`, `videoSearchWhere`).

Explore, Home, and folder pages show 24 videos at a time, with Next and Previous links (`?page=2`, and so on). Home shows the loose videos one page at a time, and each folder section previews its 12 newest videos with the folder's full count; **Open folder** shows the rest.

## Explore and a video

A new upload shows a placeholder thumbnail while it is processing, then its own thumbnail. Hover follows the style chosen in setup or Admin → Settings. A video that does not have a GIF or muted preview yet keeps the zoom.

Open a video to play it. The page shows the title, description, view count, folder, available resolutions, and the playback URL.

While a video is processing, the player waits and the page says **Processing video**. Refresh after the renditions finish.

On your own video (while your workspace role is Owner, Admin, or Member; a removed member or a Viewer loses this) or on any video in a workspace where your role is Owner or Admin, you can change the title and description, move it to Trash, and set who can watch it. The title needs at least 2 characters. A blank description is cleared. Outside `/admin`, workspace roles decide who manages videos; inside `/admin`, only the super admin edits or deletes videos.

Videos have four privacy scopes:

- **Public**: visible to everyone and listed on `/explore`.
- **Workspace**: visible to members of the video's workspace.
- **Folder**: visible to users who have access to the video's folder (only available when the video is in a folder).
- **Private**: visible only to the uploader, plus any account IDs added to **Also allow these user IDs**.

A direct link does not open the page or stream for anyone outside the video's scope.

If **Require an API key for public videos** is on, a signed-out visitor sees the page but not the player. Signing in plays it on the page. The copied `master.m3u8` link still needs `?key=` and a valid API key.

A view is one start of `master.m3u8` for a viewer. The same viewer counts again after 30 minutes. Requests for individual HLS segments are not views.

## Upload

**Upload** is in the bar for users and staff.

- Drop a video onto the frame or click it to choose one. It must be a video, such as MP4, MOV, or WebM, within the max upload size configured in Admin → Settings (10–8000 MB, default 100 MB). Any aspect ratio is supported (16:9, 9:16 vertical, 1:1 square, 4:3, 21:9 ultrawide, etc.) and preserved across all encoded renditions. The frame previews the file before you upload it, and the title starts as the file name.
- The title must be 2 to 50 characters.
- Description, tags, and folder are optional. Up to 10 tags (`#tag`, space- or comma-separated, letters/digits/`_`/`-`, up to 30 characters) can be entered in the tags field or written as `#hashtags` in the description. **New folder**, next to the folder field, creates a folder with its privacy setting and selects it.
- **Who can watch** sets the video's scope (defaults to **Workspace**). **Also allow these user IDs** is available when **Private** is selected.

While an upload is running, a notice stays on screen. Opening another page in this tab keeps the upload going. Refreshing or closing the tab cancels it. After a successful upload, the video appears in your workspace while processing continues. Workers process the oldest uploads first, up to the concurrency limit (1–64) configured in Admin → Settings. A restart continues an unfinished video from the beginning.

## Trash

Deleting a video moves it to **Trash** (`/trash`) for 30 days before permanent deletion of its records and stored files. Trashed videos are hidden from everyone, cannot be played, and still count toward storage (shown as a separate red segment on Statistics). You can restore a trashed video or delete it forever from `/trash` (or `/admin/trash` for the super admin). Expired items are purged automatically every hour and when opening Trash or Admin.

## Folders

**Folders** lists folders you can access in the current workspace, with their privacy setting and video count.

Users with folder permission can create a folder from **New folder** on the Folders page (or inline from **Upload**) and choose one of three privacy settings:

- **Workspace wide**: every member of the workspace can see, open, and upload into the folder.
- **Private**: only the folder creator can access it.
- **Invitation**: only the creator and invited members of the same workspace can access it.

The folder creator can assign workspace members as **folder admins** from the folder's **Access** button on the Folders page. Both the creator and folder admins can change privacy and invite/remove regular workspace members; only the creator can add, demote, or remove folder admins. Those rights also need a workspace role that can create content (Owner, Admin, or Member); a Viewer keeps seeing the folder but cannot change it. The creator and the workspace Owner can delete a folder; deleting a folder moves its videos to the workspace root and turns Folder-scope videos Private.

Renaming a folder is done in Admin, and only the super admin can do it.

## API keys

Any signed-in account, including a guest, can open **API keys** from the account menu. A personal key plays videos that your account is allowed to watch, including public videos when a key is required. Workspace Owners and Admins can also create **Workspace API keys** in **Workspace settings** (`/workspace`) — up to 10 active keys per workspace — which play Public, Workspace, and Workspace-wide Folder videos in that workspace (never Private videos, restricted folders, trashed videos, or other workspaces). Put a key on the playback URL:

```text
http://localhost:3000/video/<workspace-id>/<video-id>.json/master.m3u8?key=<your-key>
```

A folder never appears in the URL, so moving a video out of a folder keeps the same link. Every video uses the `<workspace-id>/<video-id>` URL, including videos uploaded before this layout. Copy the exact URL from the video page.

That URL works in VLC, QuickTime, and other players.

- You can have 10 active keys.
- A new key expires at the end of the day, 3 months ahead. Pick another date, up to 10 years ahead, or turn **Disable expiry** on. The date field stays visible and is disabled while expiry is off.
- The key is shown once. Copy it before you leave the page.
- The pen edits the name and expiry. The trash icon asks you to confirm, then revokes the key.
- An expired key stays in the list, does not play, and does not count toward the 10 active keys.

The super admin can disable someone else's key from site-wide Statistics.

## Your statistics

Users open **Statistics** from the bar or the account menu. Admins and the super admin open their own statistics from the account menu. The bar link for staff is the site-wide page, described below. A personal page shows only your videos, your folders, your storage, your views, and your API keys.

The tables can change page size, sort a column, and sort by more than one column with Shift-click. The refresh icon beside the title reloads the latest rows. Storage counts the local video files, preview files, and manifests. Each video's size is cached when processing finishes, so these pages do not scan the disk on every load.

## Settings

**Settings** changes the signed-in account.

- **Name** is 1 to 80 characters.
- **Email** can require a code to the current address and then a code to the new address, when staff have turned that on and mail works. Otherwise you confirm with your current password.
- **Password** must be 8 to 72 characters, and the confirmation must match. A code can be required first. Otherwise you confirm with your current password.
- **Privacy** lets you mark your account as **Private**, hiding your profile videos and stats from other visitors on `/u/<username>`.
- **Active sessions** lists devices currently signed in to your account (with browser/OS, IP, and activity times). Use the trash icon to revoke a session or **Sign out other devices** to sign out all other sessions.

Do not use **Send code** unless you intend to email that account.

## Activity and audit logs

AevumFlow keeps a record of sign-ins and changes for 180 days. Each entry reads as a sentence, such as "You moved Holiday to Trash", grouped by day with the time in your local time zone. Entries that need a second look (wrong passwords, bans, permanent deletes, workspace deletes, and disabled API keys) are marked in red.

There are three views, and each one shows only what that person may see:

- **Settings → Recent activity** (`/settings`) shows your own actions: sign-ins and sign-outs, wrong passwords entered for your account, email verification and resends, password reset requests, sign-in codes emailed to you, email and password codes requested or entered, cancelled changes, authenticator app setup, profile, privacy, password, email, and two-step sign-in changes, signed-out devices, personal API keys created, changed, or revoked, the workspace you switched to, and what you did to videos, folders, and workspaces.
- **Workspace audit log** (`/workspace/audit`) is for the workspace Owner and Admins, linked from **Workspace settings**. It shows the workspace being created, videos removed from Trash automatically after 30 days, renames, invites (link and email), members joining, leaving, being removed, or changing role, folder creation, privacy, membership, and deletion, video uploads, edits, audience changes, Trash, restores, and permanent deletes, workspace API keys created, changed, revoked, or disabled by staff, and any changes the super admin made to the workspace's videos and folders. It never shows IP addresses. A folder's name appears only to the workspace Owner, the person who made the change, and members who can open that folder. Everyone else sees "a folder you can't open".
- **Admin → Audit log** (`/admin/audit`) is for staff and shows every event, with **All**, **Admin**, **Workspace**, and **User** filters. Staff also see the email saved at the time for accounts that have since been deleted, and the IP address of each sign-in.

Admin events cover first-run setup, SMTP test emails (delivered or not), role changes and handovers, bans and unbans, account edits by the super admin (which fields changed), disabled API keys, queue retries, the placeholder thumbnail, edits, Trash, restores, and permanent deletes of single videos, folder renames and deletes, bulk actions, site settings (only the settings that actually changed), the email server (host and port, never the password), and turning email on or off. Passwords, codes, invite links, API key secrets, and the SMTP password are never stored in the log.

## Cookies

The site uses only essential cookies: the sign-in session and its related NextAuth cookies, the current workspace, and the interface language. There are no advertising or analytics cookies. A notice at the bottom of the page explains this until you choose **Got it**, and that choice is remembered in the browser. The user guide lists each cookie and how long it lasts.

## Language

The **EN / BM** switch changes the interface between English and Bahasa Melayu. Signed-out visitors find it in the top bar. Signed-in users find it in the account menu. The choice is remembered in the browser and carries over to the sign-in page, which has no top bar of its own.

BM covers every page: sign-in, registration and password reset, first-run setup, invites, Home, Explore, Upload, the video page and player controls, Folders, Trash, profiles, Settings, Workspace Settings, API keys, Statistics, and the Admin panel, plus browser tab titles, form-rule messages (for example password length), and the messages returned after an action. A few things stay in English: emails, raw errors from the mail server, and your own content such as video titles and workspace names.

## Admin

Admins and the super admin open **Admin** from the bar. The page summarizes the library and has deep-linkable tabs at `/admin/videos`, `/admin/folders`, `/admin/users`, `/admin/banned`, `/admin/queue`, `/admin/trash`, `/admin/audit`, and `/admin/settings`. Each table has a refresh icon on the same line as its title.

### Queue

Uploads are processed oldest first, up to the worker concurrency limit (1–64) set in Admin → Settings. This tab lists the videos being encoded and the ones waiting behind them. The running row starts with Thumbnail, then names each resolution, and ends with Preview. The list updates on its own. A video whose encode failed shows as a red **Failed** row with the stage that failed. Super admins and admins can **Retry** it while its upload is still on disk. Retrying a ready video re-runs only the failed thumbnail and keeps the video watchable. A failed encode deletes its partial files, and a job whose worker crashes three times is marked failed instead of retried forever.

### Videos

Every upload is listed, including ones still processing. The super admin uses the pen to change the title, description, and visibility scope (Public, Workspace, Folder, or Private), and the trash icon to delete the video. The title must be 2 to 120 characters. The description can be up to 2000 characters. The super admin can also select multiple videos (up to 100 at a time, skipping ones still processing) and move them to Trash in bulk; in **Trash** (`/admin/trash`), the super admin can select multiple trashed videos to restore or delete forever in bulk.

### Folders

The super admin uses the pen to rename a folder and the trash icon to delete it. Deleting a folder does not delete its videos. They remain available outside the folder.

### Users

Passwords are not shown. The pen edits the name and email, and that edit is limited to the super admin. The role control changes what the account can do.

An admin can set a guest or a user to guest, user, or admin. An admin cannot change another admin or the super admin.

The super admin can set lower accounts and can hand over the super admin role. Confirm that dialog only when you mean to become an admin and give the other account full control. Staff can also select multiple accounts below their own role (up to 100 at a time) and change their role in bulk; handing over the super admin role is never offered in bulk and stays one account at a time.

Admin tables load 50 rows at a time. Use **Load more** under a table for the next 50, and the totals above each tab are counted in the database, not from the rows on screen.

Staff can also **ban** or **unban** accounts strictly below their own role (never themselves or the super admin), with an optional reason and either a permanent ban or a temporary duration (**1 hour**, **24 hours**, **7 days**, or **30 days**). Banning immediately revokes all active sessions (including video playback on devices that were already signed in), blocks sign-in, and disables the user's personal API keys while leaving workspace API keys intact. Active bans are listed on the **Banned** tab (`/admin/banned`), where staff can also unban accounts.

When SMTP is on and the account has a verified email, the ban and unban dialogs show **Email <name> about this** (on by default). The notice is sent in English after the change is saved: a ban notice includes a temporary ban's end time in UTC and the reason, if one was given, and an unban notice links to sign in. If sending fails, the ban or unban still stands and staff see a warning. A temporary ban that simply runs out sends no email. The messages are built in `src/lib/ban-notice.ts`.

### Settings

Admins and the super admin can save these:

- **Require email verification** for new signups
- **Email a code to change email**
- **Email a code to change password**
- **Require an API key for public videos**
- **Explore hover**: zoom, animated GIF, or muted video
**Email** (SMTP) is for the super admin only. Other staff see a notice instead. The super admin can use **Enable SMTP** to turn mail on or off without clearing the saved server. Off stops forgot password, verification emails, account-change codes, and the test email. **Email name** is the name people see, and **From** is the address. The host, port, account, name, and From address stay saved, and the password is not shown again. If you change the host or port, enter the password again; a saved password is only reused for the same server. Use the test send when SMTP is on and you want to check that mail works. During first-run setup a failed test shows one generic message; the connection details are written to the server log only.

A GIF or muted preview is created for new uploads. An older video that does not have one keeps the zoom.

## Workspace & site-wide statistics

Workspace Owners and Admins can open **Workspace statistics** (`/statistics/workspace`) from the account menu to see every video, folder, and member in the current workspace, regardless of video scope (without API keys).

**Site-wide statistics** (`/admin/statistics`) is for staff and covers the whole site, including an Accounts tab, a Workspaces tab, and the ability for the super admin to disable an API key. A Personal / Workspace / Admin switch links the pages each user can open. Storage totals include trashed videos, shown as a separate red segment.

## Backup & restore

Persistent data lives in `.env`, `data/sqlite/data.db`, `data/vod`, `data/json`, `data/previews`, and `data/minio`. Stop `app`, `worker-encode`, and `worker-thumbnail` (or use `sqlite3 data/sqlite/data.db ".backup ..."` for an online DB snapshot), archive those paths together, and restore them with `docker compose down` before bringing the stack back up. See the **Backup & Restore** section in the Developer Guide (`/docs/developer`) for exact commands.

