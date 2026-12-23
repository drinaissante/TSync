# TSync design

This document describes how TSync is built: the roles and what each can do, the data model, the theme system, the mobile navigation, and the free-tier rules.

## Accounts, capabilities and permissions

Accounts have one of two base identities in `profiles.role`:

- `faculty` — requests capability approvals (`adviser`, `co_adviser`, `consultant`) from the dashboard; superadmins approve or reject each request.
- `advisee` (Student) — joins thesis groups through invite links as `leader` or `member`.

Approved capabilities live in `faculty_capabilities` (superadmin-managed only via the approval RPC). Per-group assignment rules are enforced by database triggers: a faculty member may hold different capabilities across different groups, but inside any single group they can appear in only one of `groups.adviser_id`, `groups.co_adviser_id`, or `group_consultants.consultant_id`, and that assignment requires the matching approved capability.

| Capability | Adviser | Co-adviser | Consultant | Student leader | Student member | Superadmin |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| Own dashboard + role requests | ✓ (all faculty) | ✓ | ✓ | | | |
| Accept/reject requests | ✓ | ✓ | | | | |
| Create invite links | ✓ | ✓ | | leader only | member links | |
| Read group channel | assigned group | assigned group | accepted groups | own group | own group | all |
| Post messages | ✓ | ✓ | accepted | ✓ | ✓ | |
| Publish paper versions | ✓ | ✓ | — | ✓ | ✓ | |
| Submit paper for review | ✓ | ✓ | — | ✓ | ✓ | |
| Record paper view receipt | ✓ | ✓ | — | — | — | |
| Manage availability and timetable | ✓ | ✓ | ✓ | — | — | |
| Book consultations | ✓ | ✓ | ✓ | ✓ | ✓ | |
| Cancel a consultation | host or requester | host or requester | host or requester | requester | requester | |
| Request/consult by group code | | | ✓ | | | |
| Approve faculty role requests | | | | | | ✓ |
| Change account type (`faculty`/`advisee`) | | | | | | ✓ |

Notes:
- A capability is global eligibility; the group's assignment (adviser_id, co_adviser_id, accepted consultant) determines where it applies.
- Consultants are view-only on papers and join only after accepting a group-code request; consultant requests still need a superadmin-approved `consultant` capability.
- Superadmin access is set in SQL only. A user cannot change their own account type or grant themselves capabilities.
- Invites targeting co-adviser/consultant are redeemable only when the faculty account already holds that capability; adviser requests require the `adviser` capability.

## Account and sign-in flow

1. Sign-up collects name, email, password, CAPTCHA, and a binary **Faculty / Student** identity radio group (never a staff role). The `handle_new_user` trigger stores `faculty` or `advisee` only; any other metadata value maps to `advisee`.
2. Supabase sends a confirmation email. Sign-in is blocked until the address is confirmed. The login screen explains this and offers a resend button.
3. Login and sign-up forms require a CAPTCHA. The token is passed to Supabase Auth, which verifies it.
4. A new faculty account starts with no approved capabilities; the dashboard shows the **Faculty roles** card to request Adviser, Co-adviser, or Consultant. Superadmins decide requests at `/admin/requests`. `submit_faculty_role_request` and `decide_faculty_role_request` enforce eligibility, duplicate-pending protection and atomic capability grants.
5. Invite links (`/invite/[token]`) work for new and existing accounts. The `redeem_invite` function checks expiry, revocation, max-uses, base identity / capability match, and per-group role exclusivity in one transaction.

## Core data model

| Table | Purpose |
| --- | --- |
| `profiles` | One row per auth user. Binary `role` (`faculty` or `advisee`), name, timezone, booking buffer, accepting-requests flag, superadmin flag |
| `faculty_capabilities` | Approved `adviser`, `co_adviser`, `consultant` roles per faculty profile (superadmin-managed via approval RPC; select own/superadmin RLS) |
| `faculty_role_requests` | Faculty capability requests with pending/approved/rejected status, note, decision note/by/at; partial unique pending index; realtime-published |
| `groups` | Thesis group, adviser, optional co-adviser, share code |
| `group_members` | Leader or member for each group (one leader per group) |
| `group_consultants` | Consultant links, pending or accepted |
| `papers` and `paper_versions` | One paper per group. Versions are a file (storage path) or a link, never both. `change_summary` holds an optional ≤500-char summary; `notes` holds extra context |
| `paper_views` | View receipts for staff |
| `messages` | Channel thread |
| `channel_read_states` | Per-profile last read timestamp for each channel (`group_id`, `profile_id`, `last_read_at`, `updated_at`); own-row RLS and realtime-published |
| `availability_blocks` | Weekly available and busy windows. `source` is `manual` or `ai` |
| `timetable_scans` | Saved AI extraction results |
| `consultations` and `consultation_notes` | Bookings and their notes. `ends_at` is set by a trigger |
| `invite_links` and `invite_redemptions` | Invite tokens (stored as SHA-256 hashes) and their use log |
| `access_requests` | Public adviser requests and consultant requests |

Storage buckets: `papers` (private, one folder per group) and `timetables` (private, one folder per user).

## Paper review

- Members upload a file (PDF or DOCX, 20 MB) or paste a document link (Google Docs, Drive, OneDrive, or Word Online).
- The upload happens first. If saving the version fails, the uploaded file is removed right away.
- The version composer asks for an optional recommended **change summary** (≤500 chars, stored in `change_summary`) and optional additional notes. The change summary appears under the pinned-paper stamp, in version history and in the adviser's updated-papers queue (`adviser_dashboard_stats` returns `changeSummary`).
- A version is "submitted for review" when a member clicks Submit. Turnaround runs from submission to the first staff view.
- The pinned header shows Draft, Unreviewed, or Viewed by a name and time.
- A daily job removes files older than one day that no version references.

## Booking rules

- Durations: 30, 45, or 60 minutes. Bookings open up to 14 days ahead and must be at least 1 hour away.
- A slot is valid only if it fits a host's available window, doesn't overlap a busy block, and keeps the buffer from other bookings (default 10 minutes).
- Face-to-face needs a room. Online needs either a pasted Google Meet or Microsoft Teams link, or an explicitly chosen auto-generated code. Nothing is generated by default.
- Auto-generated codes open `/join/[code]`, which is labeled as auto-generated and contains no video.
- A host or requester can reschedule a booked consultation through the `rescheduleConsultationAction` server action (zod-validated) and the `reschedule_consultation` RPC (`supabase/10_quick_wins.sql`). It reuses the same rules (booked only, participant only, 30/45/60 minutes, 1 hour to 14 days ahead), checks availability with a self-excluding `slot_is_free_excluding` helper, updates `starts_at`/`duration_min` (the trigger recomputes `ends_at`) and appends a reschedule note; slot conflicts return "Selected slot is no longer available".
- Booked consultations can be downloaded as `.ics` client-side (`src/lib/booking/ics.ts`: UTC start/end, escaped/folded lines, room/meeting link or join code) from the detail page and bookings list. No serverless function or external service is involved.

## Mobile-first rules

- Base styles are mobile; larger screens enhance with `sm:`/`md:`/`lg:`. Controls are `h-11` (44px) on phones and can shrink to `h-9`/`h-10` from `sm:` up; icon buttons use `size-11 sm:size-*`; adjacent actions have at least `gap-2` (8px).
- All form controls are 16px on mobile (global CSS rule in `globals.css`, overriding utility text sizes) to stop iOS Safari zoom on focus.
- Headings use `text-2xl sm:text-3xl` for page titles; long names use `break-words` or `truncate` inside `min-w-0` containers.
- The pinned paper is sticky only from `lg` up, so it does not occupy most of a phone viewport. The mobile header keeps name + sign-out within 320px; the More sheet locks body scroll and manages focus (focus Close on open, trap Tab, restore focus to More).
- hCaptcha renders its real `normal` checkbox (303×78) with `hcaptcha.render`; no custom trigger, transform scaling or compact mode. The auth/request cards use `px-1.5 sm:px-4` + `p-4 sm:p-8` and `HcaptchaField` centers the host in a full-width flex wrapper. On phones CSS `zoom` shrinks the real widget (`0.86` ≤639px, `0.82` ≤359px, guarded by `@supports (zoom: 1)`); tablet/desktop keep 303×78. `overflow-x-auto` on the strip is only a sub-320px safety net. hCaptcha's own `h-captcha-response` textarea feeds login/signup actions and `onToken` feeds submit-enable/RequestForm state.
- The mobile dock stays fixed at the bottom with safe-area padding; content reserves bottom space (`pb-28` main, footer `pb-24`) so nothing is hidden behind it.

## Motion and sidebar

- Motion tokens live in `globals.css`: `--ease-out-strong: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out-strong: cubic-bezier(0.77, 0, 0.175, 1)`, `--dur-press: 140ms`, `--dur-view: 180ms`.
- Every enabled `button`/`a[href]` shares one unlayered transition (color, background, border, box-shadow, opacity, transform) at 140ms `--ease-out-strong`, with a subtle `scale(0.98)` press and accent-button hover via `color-mix`. No `transition-all`, no `scale(0)`.
- Switching workspace views animates `.view-enter` (opacity + 4px rise, 180ms); the mobile More sheet uses `.sheet-enter` (fade + 8px rise, 200ms). Both collapse to a 120ms fade under `prefers-reduced-motion`, which also disables press scale and skeleton shimmer.
- The desktop sidebar collapses to a 56px icon rail via the panel toggle (persisted in `localStorage` as `tsync-sidebar-collapsed`). The rail animates `width` and `padding` over 200ms `--ease-out-strong` (`.sidebar-shell`, 1ms under reduced motion); nav labels fade opacity (with `aria-label`/`title` remaining), brand text and the channels/pickers block fade and are marked `inert`/`aria-hidden` when collapsed, and `overflow-x-hidden` clips instead of wrapping text.
- **Animations preference** sits beside Theme in the sidebar and More sheet (`MotionPicker`): `System` follows the OS `prefers-reduced-motion`; `On` sets `data-motion="full"` and bypasses Windows reduced motion; `Off` sets `data-motion="reduced"` and forces reduced behavior. The choice persists in `localStorage["tsync-motion"]` and is applied before hydration by `public/theme-init.js`. CSS reduced-motion rules target `html:not([data-motion="full"])` inside the media query plus `html[data-motion="reduced"]` outside it.
- The TSync wordmark in the workspace sidebar and mobile header is a Next `Link` to `/` (public home). It does not touch the session: cookies stay, the root provider cache survives, and browser Back returns to the workspace still signed in. The landing page checks the session locally with `auth.getClaims()` and shows the signed-in user's **name** in the navbar (linking to `/dashboard`, with a "Dashboard" label from `sm` up) plus the hero **Open workspace** CTA instead of Sign in / Create account, so it never looks logged out after leaving the shell.
- hCaptcha hosts use `.hcaptcha-host` (relative, z-10, `touch-action: manipulation`); its iframe is forced above siblings with `pointer-events: auto` and the hidden response textarea has `pointer-events: none`, so taps reach the widget on phones.

## Mobile navigation

- Below the `md` breakpoint, a fixed bottom dock shows up to three primary items plus a **More** (⋮) button.
- More opens a sheet listing the remaining pages and the theme picker. Escape and the backdrop close it.
- Above `md`, a sidebar replaces the dock.
- Primary items come from the first three entries of each role's list in `src/lib/nav.ts`.

## Visual direction

The interface takes its character from the reading room and the marked-up manuscript: warm-paper neutrals, ink-blue (or theme) accents, serif page and paper titles, sans UI text, and mono version/timestamp/receipt stamps. A 2px margin rule marks document-related blocks (pinned paper, review receipts). Chrome (navigation, buttons, cards) stays quiet; the moments are the pinned-paper folio and the dashboard figures.

- **Typography:** Source Serif 4 for `h1` and paper/document titles; Instrument Sans for UI; JetBrains Mono for versions, times and codes. All three are self-hosted via `@fontsource/*` imports in `src/app/layout.tsx` (no external font request; CSP `font-src 'self'` holds).
- **Copy:** sentence case, no uppercase tracked eyebrows, no greeting headlines. Section labels are plain muted text. Status is a dot plus text, not a tinted pill.
- **Numbers:** `tabular-nums`; dates and receipt lines use the shared `<LocalTime>` component.

## Theme system

Themes are defined as CSS custom properties in `src/app/globals.css`:

- Presets: `light` (default, warm paper + ink blue), `dark` (indigo-violet graphite with lavender accent), `pink` (neutral warm surfaces + rose accent), `green` (neutral surfaces + forest accent). The theme color lives in the accent, not in full-page washes.
- Each preset sets the same set of variables: `--bg`, `--surface`, `--surface-2`, `--fg`, `--muted`, `--accent`, `--accent-fg`, `--border`, `--ring`, `--danger`, `--success`, `--warning`.
- Tailwind maps these in `@theme inline`, so classes like `bg-surface` and `text-accent` follow the active theme.
- The choice is saved in `localStorage` and applied before hydration by `public/theme-init.js`, loaded with a plain `<script src="/theme-init.js" />` as the first element in `<body>`. It is an external same-origin script, so it needs no nonce and React never compares an inline tag. Do not switch it to `next/script` with `beforeInteractive`: that emits an inline loader carrying the CSP nonce, which browsers strip before hydration. The script's theme list must match `THEMES` in `src/lib/theme.ts`.
- **Time zone auto-detection:** `profiles.timezone_auto` starts `true`. On `/schedule`, after mount, the settings card reads the browser time zone and, when auto is on and it differs from the saved one, updates the select and saves it silently. Picking a zone manually turns auto off; "Use browser timezone" turns it back on and saves. Detection never runs during render, and the option list is static (`src/lib/booking/timezones.ts`).
- Components never format timestamps or read the clock directly during render. `<LocalTime>` renders UTC on the server and switches to the viewer's time zone after mount; `useNow()` returns `0` during SSR and hydration. Both keep server HTML and client markup identical.

To add a theme: add a `[data-theme="name"]` block in `globals.css`, then add its id and label to `THEMES` in `src/lib/theme.ts`.

## Persistent workspace shell and client caching

The authenticated workspace behaves like a client-side SPA without leaving Next.js:

- `(app)/layout.tsx` is the only server boundary. It verifies the session once and mounts `WorkspaceShell` with `{id, role, fullName, isSuperadmin}`. All `(app)` route pages are thin markers so hard refreshes and deep links still resolve.
- The shell keeps the sidebar, channel list, header, mobile dock and footer mounted. It parses `usePathname()`/`window.location` into a view, switches views with local state, and syncs the URL with `history.pushState` plus a `popstate` listener. No server navigation occurs between tabs or channels.
- **Queries:** TanStack Query with keys in `src/lib/query/keys.ts`. Channel list and profile data use 60 s stale times; channel, paper, messages and profile bundles use 5 minutes. Sidebar channel buttons prefetch channel, paper and messages on hover/focus/touch.
- **Realtime patching:** `useRealtimeHandlers` subscribes with `postgres_changes` filters and removes the channel on unmount. `workspace-realtime.ts` patches caches directly with `setQueryData` and id dedupe for messages, paper versions/receipts, members/consultants, groups, requests, invites, bookings, notes and schedule blocks. Channels are cleaned up with `removeChannel`. Dashboard aggregate stats are the only debounced query refresh.
- **Optimistic updates:** message send, request accept/reject, invite revoke, consultation book/cancel, note add, paper submit/publish, availability add/remove, accepting toggle and admin role change patch the cache in `onMutate`, snapshot for rollback in `onError`, and reconcile in `onSuccess`/`onSettled`. Simple writes use the browser Supabase client under RLS; booking, timetable scanning, version publish and role changes stay server actions. Auth cookies, `proxy.ts`, `/api/cron` and `/api/changelog` stay server-side.

## Read states, profile, command palette and print summary

- **Unread counts:** `channel_unread_summary()` returns `last_read_at`, `last_message_at` and `unread_count` for every accessible group in one RPC. `fetchChannels` enriches the `["channels"]` cache with those fields; the sidebar, More sheet and channel cards show a colored dot + mono count. `ChannelView` calls `markChannelRead` when opened/focused and when a new message arrives while visible (database `now()`, never client time), patching the channels cache; failed calls are ignored. The prior `lastReadAt` is snapshotted per channel open so `MessageThread` can render a thin "New messages" divider for that viewing session.
- **Read-state realtime:** `useChannelsListRealtime` also watches `messages` INSERT (RLS-limited, deduped by `lastMessageAt`, increments unread except own messages/already-read) and `channel_read_states` filtered by `profile_id`. Row updates merge into existing cache entries so group/name updates never wipe unread fields.
- **Editable profile:** `/profile` renders a details card (display name, time zone, booking buffer). `updateProfileAction` (`src/app/(app)/profile/actions.ts`) validates with zod, uses `getUser()` in the Server Action, updates only own profile columns (never `role`/`is_superadmin`), preserves `timezone_auto` unless the time zone changed, selects the row back to catch silent RLS no-ops, and calls `auth.updateUser({ data: { full_name } })` when the name changed so the landing header metadata stays synced. The shell keeps a `fullName` state exposed through `WorkspaceContext.setDisplayName` so the header updates live.
- **Command palette:** `Cmd+K` / `Ctrl+K` opens a dialog built from `navForRole()` plus channels read directly from the `["channels"]` query cache — no network requests. Supports ArrowUp/Down/Enter/Escape, backdrop close, focus trap and focus restore, 44px rows, and is styled with theme tokens.
- **Printable defense summary:** `/groups/[id]` has **Export summary** calling `window.print()`. `DefenseDossier` renders a hidden-on-screen (`hidden print:block`) summary: readiness checklist, members/consultants, latest paper status and version history with change summaries. Print CSS resets theme tokens to a paper palette and hides shell chrome (sidebar, header, footer, mobile dock/sheet, interactive channel parts, buttons). Zero server calls.
- **Faculty role requests:** `/dashboard` renders `RoleRequestsCard` for every faculty account: approved capabilities as dot + text, a request selector for unheld/unpending capabilities with optional note, optimistic pending rows, and request history with superadmin decision notes. Realtime hooks watch `faculty_role_requests` (filtered by `profile_id`) and `faculty_capabilities` to patch caches; capability nav changes appear on the next session load.
- **Superadmin approvals:** `/admin/requests` is a thin `(app)` route marker parsed as `admin-requests` by the shell. `FacultyRequestsAdmin` filters Pending/Approved/Rejected, shows requester name/email/role/note/timestamps, and approves/rejects with an optional decision note through a zod-validated Server Action calling `decide_faculty_role_request`. Approval grants the capability atomically; all list updates use optimistic cache patches with rollback plus realtime patching.
- **Admin directory:** `/admin` now switches account type (`faculty` / `advisee`) only; `admin_set_role` blocks changes that would strand group assignments or memberships, and clears capabilities/pending requests when demoting to student. Capabilities themselves are granted through the approval flow.

## Streaming and loading states

Pages and navigation feel instant because every route returns its static frame first and streams the data-dependent parts afterward.

- **Page shell first.** A server page awaits only the minimum needed for its heading or actions, for example the signed-in profile and the group's name. It returns the static text, headings, and buttons immediately.
- **One Suspense boundary per data region.** Queries live in small async server components wrapped in `<Suspense>` with a fallback that matches the final content size. The channel page is the clearest example: the header and quick actions render at once, while the pinned paper, message thread, and members card each stream independently and never wait on each other.
- **Skeletons only where data goes.** Text, labels, and buttons that don't come from Supabase render without a skeleton. A skeleton appears only in the area its query will fill. Shared skeletons live in `src/components/ui/skeletons.tsx`.
- **Client data keeps its own skeleton.** TanStack Query components (dashboard stats, slots, consultation lists) render a skeleton when `!data` and keep their cached results on later visits.
- **Route loading fallbacks.** Each main route has a `loading.tsx` that re-exports a matching skeleton, so navigation shows the layout instantly while the route loads or (in dev) compiles.
- **Initial values from the database** are passed into client components as server-rendered slots inside `<Suspense>` (see the dashboard accepting-requests toggle), not awaited in the page.
- **Layout check stays blocking.** The `(app)` layout waits for the session because navigation items depend on the user's role. Everything else streams.

## Session handling and performance

- The proxy refreshes the session once per request with `getClaims()`. With asymmetric signing keys the JWT is verified locally, so ordinary navigation makes no Auth server call.
- Server components read the user with `getClaims()` too (cached per request), then fetch the profile row. Only Server Actions call `getUser()`, because only they can write refreshed cookies.
- When the proxy redirects to login it copies any cookie updates from the refresh onto the redirect.
- Links inside the app use `prefetch={false}`. Next.js prefetches visible links in parallel, and when the access token is expiring those requests race to refresh the same token, which can invalidate the session.
- Hot RLS helpers (`can_access_group`, `can_view_profile`) are single SQL functions backed by the indexes in `supabase/07_performance.sql`. Add an index whenever a new policy filters on a column.

## Content Security Policy

Every response carries a strict, nonce-based CSP built in `src/proxy.ts`:

- **Fonts:** `font-src 'self'` only; fonts are bundled from `@fontsource`.
- **Scripts:** `'self' 'nonce-{random}' 'strict-dynamic'`, plus hCaptcha's loader hosts. Next.js reads the nonce from the request CSP header and adds it to its own scripts; trusted scripts may load hCaptcha's widget. `'unsafe-eval'` is added only in development.
- **Styles:** `'self' 'unsafe-inline'` and hCaptcha assets, with **no nonce**. A nonce in `style-src` makes browsers ignore `'unsafe-inline'`, which blocks the inline style attributes set by the Next.js dev overlay and the hCaptcha widget. Inline script is never allowed outside the nonce.
- **Connections:** self, the Supabase project (https and wss) and hCaptcha verification origins.
- **Frames:** only hCaptcha assets. `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, and `upgrade-insecure-requests` in production.
- All pages render dynamically (`await connection()`) so each response can carry a fresh nonce. Static prerendering would freeze scripts without a matching nonce.

Adding an external service means adding its origin to the right directive in `buildCsp`. Never weaken `script-src` with `'unsafe-inline'`.

## Free-tier rules

- Data is fetched with TanStack Query. The default `staleTime` is 3 minutes, so switching tabs reuses cached data.
- Heavy subtrees are memoized, and typing stays in leaf components (message composer, note composer).
- Gemini runs only on the "Scan with AI" click. Results are saved, so reloads cost nothing. The model list is tried once each, in order.
- Realtime is used instead of polling. `useRealtimeSubscriptions` opens one Supabase channel per mounted feature, filters events by ids where possible, debounces invalidations, and removes the channel on unmount. Tables are published by `supabase/08_realtime.sql`; event payloads stay subject to RLS.
- Covered live: channel messages, paper versions and view receipts, members/consultants, bookings and slots, consultation notes, schedule availability and hosted bookings, adviser dashboard metrics, requests inbox, invite links, and the channels list.
- Client queries (requests, invite links, bookings list, channels list, dashboard metrics, notes, slots) keep a TanStack cache of 1–3 minutes, so returning to a page renders immediately and refreshes in the background.
- The unread summary is one RPC per channel-list fetch; the command palette reads only cached channels; `.ics` downloads and the print dossier are generated entirely in the browser.
- Queries select only the columns they render.

## Known limits

- No push notifications or email digests.
- Public request rate limits are per network address, so shared Wi-Fi can share a limit.
- Timetable scans are only as good as the photo. Results are always reviewed before saving.
