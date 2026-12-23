# TSync — Agent Handoff & Feature Brief

This document is written for an AI agent (or contributor) picking up TSync to understand the whole product, the architecture, the non-negotiable rules, and where to extend it with premium features. Read `AGENTS.md`, `DESIGN.md`, and `README.md` too; this file is the consolidated map.

## 1. What TSync is

TSync is a thesis consultation and channel workspace for advisers, co-advisers, consultants, and students (advisees). Each thesis group gets a private channel with a pinned paper (version history + review receipts), messaging, invite links, weekly availability, AI timetable scanning, and consultation booking with notes. Advisers get a dashboard; superadmins manage roles.

**Current state:** v0.5.4, feature-complete core plus faculty identity/capability approvals (binary Faculty/Student signup, faculty role requests, superadmin `/admin/requests`, per-group single-role enforcement), change summaries, unread states, reschedule + `.ics`, editable profile, command palette, printable defense summary. Deployed on Vercel with Supabase Free, Gemini free tier, and hCaptcha. Agents commit locally only; the owner pushes.

**License:** PolyForm Noncommercial 1.0.0 (no commercial use without permission).

**Stack:** Next.js 16.5.2 (App Router, React 19.3.1) · TypeScript · Tailwind CSS v4 · Supabase (Postgres, Auth, Storage, Realtime, RLS) · TanStack Query v5 · zod v4 · react-icons (`react-icons/lu` only) · Gemini API · hCaptcha · Vercel.

---

## 2. Accounts, capabilities and permissions

`profiles.role` is binary: `faculty` or `advisee` (Student). Faculty eligibility for staff actions comes from `faculty_capabilities` (`adviser`, `co_adviser`, `consultant`), granted only by superadmin approval of a `faculty_role_requests` row. Per-group triggers require the matching capability and prevent one profile from holding more than one of adviser / co-adviser / consultant on the same group. The same faculty account may hold different roles across different groups.

| Capability | Adviser | Co-adviser | Consultant | Student leader | Student member | Superadmin |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| Own dashboard + faculty role requests | ✓ (all faculty) | ✓ | ✓ | | | |
| Accept/reject requests | ✓ | ✓ | | | | |
| Create invite links | ✓ | ✓ | | leader only | member links | |
| Read group channel | assigned group | assigned group | accepted groups | own group | own group | all |
| Post messages | ✓ | ✓ | accepted | ✓ | ✓ | |
| Publish / submit paper versions | ✓ | ✓ | — | ✓ | ✓ | |
| Record paper view receipt | ✓ | ✓ | — | — | — | |
| Manage availability/timetable | ✓ | ✓ | ✓ | — | — | |
| Book consultations / cancel | host/requester | host/requester | host/requester | requester | requester | |
| Request/consult group by code | | | ✓ | | | |
| Approve role requests / change account type | | | | | | ✓ |

- Capabilities are global eligibility; the group assignment determines where they apply.
- Invite links targeting co_adviser/consultant require the redeeming faculty account to already hold that approved capability; adviser requests require the `adviser` capability.
- Superadmin is SQL-promoted only; nobody can change their own account type or grant themselves capabilities.

---

## 3. Feature inventory

### 3.1 Public landing page (`/`)
- Dynamic server page (`await connection()`), reads the session locally with `auth.getClaims()`.
- Signed out: header **Sign in**; hero CTAs **Create account** / **I already have an account**.
- Signed in: header shows the **display name** (`user_metadata.full_name`, fallback email prefix) linking to `/dashboard` with a "Dashboard" cue from `sm` up; hero primary CTA becomes **Open workspace**. No sign-out action runs; cookies and the client cache stay intact.
- Product preview of a group channel, notes, footer showing the version from `package.json`.

### 3.2 Authentication
- `/login`, `/signup`, `/auth/confirm` (route handler). Email/password only; Google is not enabled.
- Email confirmation required; sign-in is blocked until confirmed, and the login screen explains this with a resend button.
- hCaptcha on login, signup, resend; the token is passed to Supabase Auth, which verifies it. Do not also verify it on the server.
- Sign-out is a server action: waits at most 3s, clears Supabase auth cookies locally, redirects.
- Auth error codes are mapped (`invalid_credentials`, `email_not_confirmed`, `captcha_failed`, `over_request_rate_limit`); network failures map to a separate connectivity message; unknown errors get a neutral message. No automatic retries.
- Failed attempt resets the CAPTCHA widget (`resetSignal`) and requires a fresh token.
- `safe-next` sanitizes post-login redirect targets; the proxy preserves `next` on redirect to login.

### 3.3 Protected workspace shell (`src/app/(app)/layout.tsx`)
- The server layout is the only auth boundary for the workspace: it verifies the session once, loads `{ id, role, fullName, isSuperadmin }`, and mounts the persistent client `WorkspaceShell`.
- `(app)` route pages are thin markers returning `null`; the shell parses the URL with `usePathname()` / `window.location`, swaps views with local state, and syncs the URL via `history.pushState` plus a `popstate` listener. No server navigation between tabs and channels.
- **Desktop sidebar:** collapsible to a 56px icon rail (persisted in `localStorage["tsync-sidebar-collapsed"]`), 200ms width/padding animation, labels/brand/pickers fade, hidden controls `inert` + `aria-hidden`, 1ms under reduced motion. Role-based nav; channel list prefetches on hover/focus/touch; Theme picker and Motion picker.
- **Mobile (< `md`):** fixed bottom dock with the first 3 role nav items plus **More** (⋮). More opens a focus-managed sheet (locks background scroll, focuses Close, traps Tab, restores focus, 44px rows, closes on Escape/backdrop) with remaining pages, Theme, and Motion controls.
- **Header:** mobile wordmark linking to `/`, truncated user name, sign-out.
- The TSync wordmark links to `/` via `Link prefetch={false}`; the session and TanStack cache survive.

### 3.4 Dashboard (`/dashboard`, adviser / co-adviser)
- Heading "This week"; metric cards led by Pending unreviewed and Review turnaround, plus active groups and consultations this week.
- Accepting-requests switch (optimistic toggle) controlling whether the adviser appears in the public request directory and can receive requests.
- Updated-papers queue showing each latest submitted version plus first view / viewer.
- Metrics computed in one RPC `adviser_dashboard_stats(p_tz)` with timezone-aware week boundaries.

### 3.5 Channels / groups (`/groups`, `/groups/[id]`)
- Channels list scoped by role (adviser/co-adviser groups, accepted consultant groups, own group for advisees).
- Channel view:
  - **Pinned paper folio** with margin rule and mono version stamp; status Draft / Unreviewed / Viewed by {name} at {time}; sticky only from `lg` up.
  - **Paper workflow:** members upload PDF/DOCX (≤20 MB) to the private `papers` bucket under `{group_id}/...`, or paste a Google Docs/Drive/OneDrive/Word Online link (never both). Versions are published via a server action; uploads are removed if saving the version fails. "Submit for review" starts turnaround (submission → first staff view). Staff record a view receipt through `record_paper_view(p_version_id)`.
  - **Message thread:** optimistic send, realtime patches.
  - **Members & consultants card**, quick actions.
  - **Invite links panel:** create links for the group (role/sub-role, max uses, 7-day expiry), copy, revoke. Tokens are stored only as SHA-256 hashes; plaintext is shown once. `/invite/[token]` previews with `invite_preview` and redeems with `redeem_invite` after sign-in/sign-up (expiry, revocation, max uses, role match, redemption log checked in one transaction). Works for new and existing accounts. `/invites` lists and manages links.
  - `/join/[code]` handles auto-generated online booking codes.
- Paper view / cleanup: migration `05` checks references; `/api/cron/cleanup-papers` (Bearer `CRON_SECRET`) runs `orphaned_paper_files('1 day')` and deletes orphaned storage objects in batches of 100 via the service-role client.

### 3.6 Invite links page (`/invites`)
- Lists links the user created, revoke action, realtime-updated, status/uses.

### 3.7 Requests inbox (`/requests`)
- For advisers/co-advisers: incoming `access_requests` (public adviser requests and consultant requests). Accept/reject through `decide_access_request(p_id, p_accept, p_note)`. Accepting an adviser request creates the group/channel and adds the requester; accepting a consultant links them to the group.
- For consultants: request to join a group by share code (`request_group_consultant_by_code`) and track their sent requests. Requesters can see their own requests.
- Realtime enabled.
- **Public request page (`/request`):** faculty dropdown via `public_faculty_directory` (only accepting advisers), name, email, group name, thesis title, abstract (≤3000 chars), up to 6 member names, CAPTCHA. A server action verifies the hCaptcha token with `siteverify` (including client IP) and calls `submit_adviser_request`:
  - Target must be an accepting adviser/co-adviser.
  - Rate limits: ≥5 requests per hashed IP per hour → reject; ≥3 per lowercase email per day → reject.
  - Only a SHA-256 hash of the IP is stored.

### 3.8 Schedule & AI timetable scanner (`/schedule`)
- For advisers, co-advisers, consultants.
- **Timezone:** `profiles.timezone` + `profiles.timezone_auto` (migration `09`). On mount, if auto is on and the browser zone differs, the select updates and saves silently. Manual choice turns auto off; "Use browser timezone" turns it back on and saves. Static IANA list in `src/lib/booking/timezones.ts` (never `Intl.supportedValuesOf()` during render).
- **Availability editor:** weekly available and busy windows (`availability_blocks`: `day_of_week`, `start_time`, `end_time`, `label`, `source` = `manual` | `ai`), plus weekly booking buffer (`profiles.booking_buffer_min`, default 10).
- **Timetable scanner:** upload JPG/PNG/WebP/PDF ≤10 MB to the private `timetables` bucket under `{user_id}/...`. Clicking **Scan timetable** calls `scanTimetableAction(path, mime)`:
  - validates ownership prefix, MIME, and size; downloads via the user client; calls Gemini (`src/lib/ai/gemini.ts`) with a JSON response schema and `temperature: 0`; tries `GEMINI_MODELS` (default `gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite`) once each in order, skipping 429/404/503/5xx/timeout/invalid JSON; normalizes blocks; saves the scan to `timetable_scans`; returns blocks, model, and notes.
  - The user reviews blocks before **Apply** (`applyTimetableAction`), which replaces previous `source='ai'` blocks and leaves manual blocks untouched (zod, max 120 blocks).
- Gemini is only called on explicit click, once per click, and results are saved so reviews cost no additional calls.

### 3.9 Bookings (`/bookings`, `/bookings/[id]`, `/join/[code]`)
- Any signed-in user can book consultations with staff.
- **Booking panel:** group, host (adviser/co-adviser/consultant), duration 30/45/60 min, date up to 14 days ahead and at least 1 hour ahead.
  - `slot_is_free` and `booking_slots(p_host, p_duration)` enforce: fits an available window, doesn't overlap busy blocks (manual or AI), respects booking buffer.
  - `face_to_face` requires a room (≤120 chars). `online` requires either a pasted Google Meet/Microsoft Teams link (validated by `src/lib/booking/meeting-link.ts`) or explicitly choosing an auto-generated code. Nothing is generated by default.
  - `book_consultation` RPC; `ends_at` is set by trigger.
  - Auto-generated codes resolve at `/join/[code]`, labelled auto-generated and containing no video.
  - Server actions validate with zod and call RPCs; cancel allowed for host or requester (`cancel_consultation`).
- **Notes:** `consultation_notes` thread on each consultation; adding a note is an optimistic mutation; realtime.
- `/bookings` shows "Your consultations" and the booking form (list first on mobile); `/bookings/[id]` is the detail view.

### 3.10 Admin (`/admin`, superadmin only)
- `admin_list_users()` RPC, `admin_set_role(p_user, p_role)` RPC; cannot change own role; trigger `protect_profile_fields` guards role/superadmin and protected columns. Controls stack full-width on phones.

### 3.11 Profile (`/profile`)
- Identity card: initials avatar, name, role, leader/member badge, superadmin indicator; thesis groups with teammates and links into channels, plus supervised groups.
- Editable details card: display name, time zone, booking buffer via `updateProfileAction` (zod + `getUser()` in a Server Action). Updates own profile columns only (never role/superadmin), preserves `timezone_auto` unless the zone changes, selects the row back to catch silent RLS no-ops, and calls `auth.updateUser({ data: { full_name } })` when the name changes so the landing header stays in sync; the shell `fullName` state updates live through `WorkspaceContext.setDisplayName`.
- Also: Cmd/Ctrl+K command palette (role nav + cached channels, no requests), unread channel states + "New messages" divider, `.ics` downloads and in-place consultation rescheduling, and a print-only defense readiness summary with **Export summary** on channel pages. Dashboard includes the **Faculty roles** request card; `/admin/requests` is the superadmin approval queue (nav item appended after Admin for superadmins).

### 3.12 Changelog (`/changelog`) & thesis guide (`/guide`)
- `/changelog` displays the project changelog (served from `CHANGELOG.md` via `/api/changelog`). `/guide` is static guidance content rendered in the shell.

### 3.13 Theming & motion
- Themes: `light` (warm paper + ink blue), `dark` (indigo-violet graphite + lavender), `pink` (neutral + rose), `green` (neutral + forest). Tokens live in `src/app/globals.css`: `--bg`, `--surface`, `--surface-2`, `--fg`, `--muted`, `--accent`, `--accent-fg`, `--border`, `--ring`, `--danger`, `--success`, `--warning`, mapped via Tailwind `@theme inline`.
- Persisted in `localStorage["tsync-theme"]`. `public/theme-init.js` is loaded as a plain `<script src="/theme-init.js" />` as the first element in `<body>` and applies `data-theme` and `data-motion` before hydration. Do not move it to `next/script` `beforeInteractive` (inline loader + nonce mismatch) and do not inline it (CSP).
- Motion preference: `System` / `On` (`data-motion="full"`, bypasses OS reduced motion) / `Off` (`data-motion="reduced"`), persisted in `localStorage["tsync-motion"]`.
- Motion tokens: `--ease-out-strong: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out-strong`, `--dur-press: 140ms`, `--dur-view: 180ms`. Global button/link transition (140ms) with press `scale(0.98)`; `.view-enter` (opacity + 4px rise, 180ms); `.sheet-enter`; reduced-motion falls back to 120ms fade and disables press/shimmer; sidebar 1ms.

### 3.14 Visual system (must preserve)
- Manuscript / reading-room direction. Source Serif 4 for `h1` and paper titles; Instrument Sans for UI; JetBrains Mono for versions, timestamps, codes. Self-hosted via `@fontsource/*` imports in `src/app/layout.tsx`; never switch to `next/font/google`.
- Sentence case. No uppercase tracked labels, no greeting headlines, no gradients/glow/icon-filled stat cards. Status is a colored dot + text (not tinted pills). 2px margin rules mark document-related blocks.
- Icons only from `react-icons/lu` (never `lucide-react`).
- Colors only via theme tokens (`bg-surface`, `text-fg`, `text-muted`, `border-border`, `bg-accent`, …). No hardcoded hex in components.
- Mobile-first: base styles are phone; enhance with `sm:` / `md:` / `lg:`. Controls `h-11` on phones (`h-9`/`h-10` from `sm:`), icon buttons `size-11 sm:size-*`, gaps ≥ 8px. Form controls are 16px on mobile (global CSS rule, prevents iOS zoom). Page headings `text-2xl sm:text-3xl`. Long names `break-words`/`truncate` in `min-w-0`. No horizontal page scroll at 360px (body `overflow-x-hidden`). Pinned paper sticky only from `lg`. Reserve dock space with `pb-28` main / `pb-24` footer.

### 3.15 hCaptcha (current implementation)
- `src/components/captcha/hcaptcha-field.tsx` renders the **native** hCaptcha `normal` checkbox (303×78) with `hcaptcha.render(ref, { sitekey, size: "normal", callback, "expired-callback", "error-callback" })`, loading `https://js.hcaptcha.com/1/api.js?render=explicit&onload=...` through `<Script strategy="afterInteractive">`.
- Do NOT reintroduce: custom triggers, invisible mode, compact size, transform scaling, a hidden response input, or ResizeObserver scaling. hCaptcha's own `h-captcha-response` textarea feeds login/signup/resend server actions; `onToken(token)` feeds enable-state and the RequestForm.
- `resetSignal` resets the widget and clears the token after a failed attempt (the first effect run is skipped so mount does not reset).
- On phones the auth/request cards reduce padding (`px-1.5 sm:px-4`, `p-4 sm:p-8`); the captcha host is centered in a `flex w-full justify-center overflow-x-auto` wrapper; CSS `zoom` shrinks `.hcaptcha-host` to `0.86` (≤639px) and `0.82` (≤359px) inside `@supports (zoom: 1)`; tablet/desktop keep 303×78. `overflow-x-auto` is only a sub-320px safety net.

---

## 4. Routes

**Public / auth:** `/`, `/login`, `/signup`, `/request`, `/invite/[token]`, `/auth/confirm`, `/auth/...`.

**Protected workspace routes** (`PROTECTED` in `src/proxy.ts`): `/dashboard`, `/groups`, `/groups/[id]`, `/schedule`, `/bookings`, `/bookings/[id]`, `/requests`, `/profile`, `/invites`, `/join/[code]`, `/admin`. `/guide` and `/changelog` also navigate inside the shell. The `(app)` layout enforces auth even if a route is missing from `PROTECTED`, but add any new protected path there too.

**APIs:** `/api/cron/cleanup-papers` (Bearer `CRON_SECRET`), `/api/changelog`. `vercel.json` schedules cleanup daily at 03:00 UTC.

---

## 5. Architecture

### 5.1 Clients and auth
- `src/lib/supabase/server.ts`: cookie-based server client, `createClient()`, `getCurrentUser()` using `getClaims()` (cached per request); Supabase fetches are bounded by a 20s timeout.
- `src/lib/supabase/client.ts`: browser singleton.
- `src/lib/supabase/admin.ts`: service-role client for cron/seed only.
- `src/proxy.ts`: Next 16 proxy (formerly middleware). Builds the strict per-request nonce CSP for every response; refreshes the Supabase session once per request with `getClaims()` (local JWT verification with asymmetric signing keys, so ordinary requests make no Auth server call); redirects unauthenticated protected requests to `/login?next=...`, carrying any refreshed/cleared cookies onto the redirect; attaches CSP to redirects. Do not insert logic between `createServerClient` and `getClaims()`.
- **Only Server Actions call `getUser()`** because only they can write refreshed cookies. Pages/layouts use `getClaims()`; client components receive the user id as a server-rendered prop rather than calling `getClaims()` in the browser (it can return null mid-refresh).
- `src/lib/captcha/verify.ts`: server-only hCaptcha `siteverify`.

### 5.2 Server actions and validation
- Actions live beside routes (`actions.ts`), start with `"use server"`, validate with zod, and return `{ ok: true, ... } | { ok: false, error }` — never throw for expected failures. Do not `return toast.error(...)` inside `startTransition`; return nothing.
- Actions never call `revalidatePath`; the client cache is updated via TanStack Query optimistic patches/invalidation plus realtime.
- Sensitive/atomic writes use `security definer` RPCs with explicit `search_path`: `redeem_invite`, `invite_preview`, `decide_access_request`, `record_paper_view`, `submit_adviser_request`, `request_group_consultant_by_code`, `public_faculty_directory`, `adviser_dashboard_stats`, `admin_list_users`, `admin_set_role`, `slot_is_free`, `booking_slots`, `book_consultation`, `cancel_consultation`, `booking_directory`, `orphaned_paper_files`.
- Server actions handle: bookings/cancel/notes add, timetable scan/apply, paper publish/submit, role changes, invite redemption, public request submission, and auth. Simple writes use the RLS-protected browser client through `useMutation`.
- Auth actions (`src/app/(auth)/actions.ts`): login/signup/resend/signOut with code-mapped errors and no auto retry.
- Untyped Supabase results should be annotated loosely, e.g. `(x as unknown as { full_name: string })`, rather than widening shared types.

### 5.3 Client data layer and realtime
- `src/lib/query/keys.ts` holds all query keys (`["channels"]`, `["channel", id]`, `["paper", id]`, `["messages", id]`, `["requests", id]`, `["invites", id]`, `["bookings", id]`, `["slots", hostId, duration]`, `["users", search]`, `["groups-list"]`, …).
- `src/lib/query/channels.ts` and `workspace.ts`: query hooks. Stale times: channels list/profile 60s; channel/paper/messages/profile bundles ~5 min; default 3 min. Select only the columns rendered.
- `src/lib/hooks/use-groups-query.ts`: shared `["groups-list"]` cache.
- `src/lib/realtime/subscribe.ts` (`useRealtimeHandlers`): one Supabase channel per mounted feature, `postgres_changes` with filters, unsubscribe/`removeChannel` on unmount.
- `src/lib/realtime/workspace-realtime.ts`: patches caches with `setQueryData` and id dedupe. Never call `invalidateQueries` or `router.refresh()` from realtime handlers (the dashboard aggregate is the one documented debounced exception). Tables are published in `08_realtime.sql`: channel messages, paper versions and view receipts, members/consultants, bookings, slots, consultation notes, schedule blocks, adviser dashboard, requests, invite links, channels list. Event payloads still obey RLS.
- Optimistic updates: `useMutation` with `onMutate` (cancel, snapshot, patch), `onError` rollback, `onSuccess`/`onSettled` reconcile. Used for message send, request decisions, invite revoke, booking cancel, note add, paper submit/publish, availability add/remove, accepting toggle, admin role change.
- Toasts via Sonner. Every list needs a skeleton and an empty state; shared skeletons live in `src/components/ui/skeletons.tsx`.
- If a page needs an initial value from the database for a client component, pass a server-rendered slot inside `<Suspense>` rather than awaiting the query in the page.

### 5.4 Hydration safety
- Never call `Date.now()`, `toLocaleString()`, or `Intl.supportedValuesOf()` during render.
- Timestamps render through `<LocalTime>` (`src/components/ui/local-time.tsx`); time-dependent checks use `useNow()` (`src/lib/hooks/use-now.ts`). Both are SSR/hydration safe.
- Time zone options come from the static list in `src/lib/booking/timezones.ts`.

### 5.5 Streaming and performance
- Server pages await only what a heading/title/action needs and stream data regions in `<Suspense>` with fallbacks sized to match. The `(app)` layout auth check stays blocking because nav depends on role.
- Prefetch channel data on sidebar hover/focus/touch.
- Memoize heavy subtrees; keep typing state in leaf composers (message thread, note composer).
- Slow RLS usually means a missing index; add an index for any new policy or join column.
- Links inside the app use `prefetch={false}` so parallel RSC prefetches don't race on refresh-token rotation.

---

## 6. Database

**Run order (`supabase/`):** `01_core.sql` → `02_requests_dashboard.sql` → `03_superadmin.sql` → `04_storage_and_grants.sql` → `05_paper_collaboration.sql` → `06_booking.sql` → `07_performance.sql` → `08_realtime.sql` → `09_timezone_auto.sql` → `10_quick_wins.sql` → `11_faculty_role_enum.sql` (enum value only) → `12_faculty_identity_and_approvals.sql` (capabilities, requests, backfill, triggers, capability-gated functions/policies, realtime) → `13_faculty_service_role_grants.sql` (faculty table + RPC grants) → `14_service_role_grants.sql` (all public tables/sequences/functions and default privileges for service_role) → `15_group_profile_visibility.sql` (group participants can view each other's profiles for channel members/consultants). The enum is split into its own migration because PostgreSQL cannot use a newly added enum value in the same transaction.

**Tables (all RLS-enabled)**
- `profiles`: one row per auth user; full_name, email, binary role (`faculty` | `advisee`), timezone, timezone_auto, booking_buffer_min, accepting_requests, is_superadmin. Created by `handle_new_user` (accepts only faculty/advisee metadata).
- `faculty_capabilities`: (profile_id, capability) PK; capability in adviser/co_adviser/consultant; RLS select own/superadmin, select grant to authenticated; writes only via approval RPC.
- `faculty_role_requests`: id, profile_id, requested_role, status pending/approved/rejected, note, decision_note, decided_by, decided_at, created_at; partial unique pending index; indexes on profile/status/decided_by; RLS select own/superadmin; realtime-published.
- `groups`: thesis group name, adviser_id, co_adviser_id (nullable), share_slug (consultant join code), created_at.
- `group_members`: group_id, profile_id, member_role (`leader` | `member`); one leader per group.
- `group_consultants`: group_id, consultant_id, status (`pending` | `accepted`), requested_by.
- `papers`: one per group.
- `paper_versions`: paper_id, version_no, storage_path or link (never both), notes, change_summary (≤500 chars), submitted_at, publisher, timestamps.
- `paper_views`: version_id, viewer_id, viewed_at.
- `messages`: group_id, author_id, body, created_at.
- `channel_read_states`: group_id, profile_id, last_read_at, updated_at (composite PK; own-row RLS; realtime-published). `mark_channel_read(p_group_id, p_read_at)` upserts monotonically using the DB clock; `channel_unread_summary()` returns per-group read/message timestamps + unread count for the signed-in user.
- `availability_blocks`: owner_id, kind (`available` | `busy`), day_of_week, start_time, end_time, label, source (`manual` | `ai`).
- `timetable_scans`: owner_id, file_path, model, parsed JSON, created_at.
- `consultations`: group_id, host_id, requester_id, starts_at, ends_at (trigger), duration_min, mode (`face_to_face` | `online`), room, meeting_link, join_code, status (`booked` | `cancelled`), timestamps.
- `consultation_notes`: consultation_id, author_id, body, created_at.
- `invite_links`: token_hash (SHA-256), group_id, role, sub_role, max_uses, uses, expires_at, revoked, created_by.
- `invite_redemptions`: invite_link_id, profile_id, redeemed_at.
- `access_requests`: kind (`adviser_request` | `consultant_request`), target_profile_id, requester_profile_id, group_id, requester_name, requester_email, group_name, thesis_title, abstract, member_names, ip_hash, status, decision note.

**Storage buckets (private):** `papers` under `{group_id}/...`, `timetables` under `{user_id}/...`. Policies and grants are in `04_storage_and_grants.sql` and `05_paper_collaboration.sql`.

**Helper functions used by RLS:** `current_app_role`, `is_group_staff`, `is_group_member`, `is_group_leader`, `is_accepted_consultant`, `can_access_group` (optimized in `07`), `can_view_profile` (`07`), `is_superadmin`, `is_faculty` (capability-aware), `has_faculty_capability`, `is_consult_participant`.

**Migration rules**
1. Add a new numbered file (e.g. `10_feature.sql`); never edit shipped SQL to change behavior.
2. Make it re-runnable: `create ... if not exists`, `create or replace`, `drop policy if exists` before `create policy`.
3. `revoke execute ... from public` then grant execute explicitly (include `authenticated`); table grants must include `authenticated` (and `anon` only where truly public).
4. Add indexes for new policy/join columns (`07_performance.sql` pattern).
5. `pgcrypto` lives in `extensions` on Supabase: qualify `extensions.digest(...)` and include `extensions` in the function's `search_path`.
6. Index/constraint expressions must be `IMMUTABLE`; store `ends_at` instead of interval math.
7. To make new tables live, add them to the `supabase_realtime` publication in the new migration (pattern in `08_realtime.sql`).
8. Document the file in `README.md` under the database run order.

**Security reminders**
- RLS is the boundary; never widen a policy to fix a UI bug.
- Silent empty results = RLS filtering; `permission denied for table` = missing table grant.
- `security definer` functions need explicit `search_path` and input validation. Protect role/superadmin changes with triggers.
- Service role key, Gemini key, hCaptcha secret, and Cron secret never reach the browser. Only `NEXT_PUBLIC_*` values are public.
- `.env*` is git-ignored; only `.env.example` is tracked (empty values).

---

## 7. Content Security Policy

Built in `src/proxy.ts` `buildCsp(nonce, isDev)` on every response:
- `script-src 'self' 'nonce-<random>' 'strict-dynamic' https://js.hcaptcha.com https://hcaptcha.com https://*.hcaptcha.com` (+ `'unsafe-eval'` in dev only).
- `style-src 'self' 'unsafe-inline' https://newassets.hcaptcha.com` — deliberately no nonce, because a nonce disables `'unsafe-inline'` needed by Next's dev overlay inline styles and the hCaptcha widget.
- `img-src 'self' blob: data:`, `font-src 'self'`, `connect-src 'self'` + Supabase https/wss + hCaptcha origins (+ `ws:` in dev), `frame-src` hCaptcha only, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `upgrade-insecure-requests` in production.
- All pages are dynamic (`await connection()`) so every response carries a fresh nonce. Static prerendering would freeze scripts without a valid nonce.
- No inline `<script>` or `dangerouslySetInnerHTML`; third-party scripts go through `<Script>`. Any new external origin must be added to the matching directive in `buildCsp`. Never add `'unsafe-inline'` to `script-src`.

---

## 8. Environment variables and scripts

| Variable | Scope | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | client + server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | client + server | anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | server only | seed + cron; never client |
| `NEXT_PUBLIC_HCAPTCHA_SITE_KEY` | client | public sitekey |
| `HCAPTCHA_SECRET_KEY` | server | request page verification; also configured in Supabase Attack Protection |
| `GEMINI_API_KEY` | server only | timetable scanner |
| `GEMINI_MODELS` | server | optional comma-separated list; default `gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite` |
| `CRON_SECRET` | server | Bearer auth for the cron route and Vercel Cron |
| `NEXT_PUBLIC_SITE_URL` | client + server | links |

Scripts: `npm run dev`, `npm run build`, `npm start`, `npm run lint`, `npm run seed`.

Seed (`scripts/seed.mjs`, loads `.env.local`) creates demo accounts with password `Demo-pass-2026`: faculty with capabilities `adviser@demo.tsync.test` (adviser), `co-adviser@demo.tsync.test` (co_adviser), `consultant@demo.tsync.test` (consultant); students `leader@demo.tsync.test`, `member@demo.tsync.test`. Superadmin is promoted only via SQL:

```sql
update profiles set is_superadmin = true where email = 'you@example.com';
```

Deployment: import the repo into Vercel, add all environment variables for Production and Preview, deploy. `vercel.json` schedules cleanup daily at 03:00 UTC. In Supabase Auth: Email enabled with Confirm email on; site URL and redirect URLs set; Attack Protection CAPTCHA enabled with the hCaptcha secret.

---

## 9. Code map

```
src/app/                 routes: (auth), (app) markers, request, invite/[token], join/[code],
                         api/cron, api/changelog, auth/confirm, layout.tsx, page.tsx, globals.css
src/components/
  workspace/             workspace-shell.tsx (shell, sidebar, dock, More), channel-view.tsx, views.tsx, workspace-context.tsx
  channel/               pinned-paper.tsx, message-thread.tsx, invite-links-panel.tsx
  bookings/              booking-panel.tsx, bookings-loader.tsx, consultation-detail.tsx, consultation-list.tsx, my-consultations.tsx
  schedule/              schedule-editor.tsx, timetable-scanner.tsx
  dashboard/             dashboard-view.tsx, accepting-toggle.tsx
  requests/              request-inbox.tsx, requests-live.tsx
  invites/               invites-list.tsx, invites-live.tsx
  groups/                groups-live.tsx
  admin/                 admin-users.tsx
  captcha/               hcaptcha-field.tsx
  auth-shell.tsx, auth-forms.tsx, app-shell.tsx (public header/footer), providers.tsx
  ui/                    local-time.tsx, skeletons.tsx
src/lib/
  supabase/              server.ts, client.ts, admin.ts
  query/                 keys.ts, channels.ts, workspace.ts
  realtime/              subscribe.ts, workspace-realtime.ts
  ai/                    gemini.ts (server-only), timetable.ts (prompt, schema, normalize)
  booking/               meeting-link.ts, timezones.ts, types.ts
  hooks/                 use-now.ts, use-groups-query.ts
  captcha/verify.ts      server hCaptcha siteverify
  validation/paper.ts    file/link validation
  nav.ts, theme.ts, motion.ts, types.ts, safe-next.ts
supabase/01..09          SQL, run in order
scripts/seed.mjs         demo data
public/theme-init.js     pre-hydration theme + motion attribute
DESIGN.md, AGENTS.md, README.md, CHANGELOG.md, package.json, HANDOFF.md
```

Docs that must stay in sync: `DESIGN.md` (architecture/design decisions), `AGENTS.md` (contributor rules), `README.md` (setup + DB run order), `CHANGELOG.md` (top entry must match `package.json` `version`; footer reads the version from `package.json`).

---

## 10. Conventions for any AI agent working here

- **Never push** unless the user explicitly asks to push in that same message. Commit locally only (no tags unless asked). Conventional Commits (`feat(scope):`, `fix(scope):`, `refactor:`, `docs:`, `style:`, `chore:`), one logical change per commit.
- **Release versioning:** bump `version` in `package.json` and add the matching top `CHANGELOG.md` entry for every release (current `0.5.4`). Update `DESIGN.md` when architecture or design behavior changes.
- **Verification:** `npx tsc --noEmit`, `npx eslint src scripts`, and `npx next build` must all pass. For auth or database changes, also test with a real signed-in browser session; the type checker cannot see RLS or grant problems.
- **Free-tier discipline:** fetch with TanStack Query and `staleTime`; select only needed columns; no polling (realtime through `useRealtimeSubscriptions` with filters, one channel per feature, unsubscribe on unmount); Gemini only from explicit user clicks with saved results, model list tried once each in order; no `useEffect` fetch loops.
- Dynamic pages that read cookies call `await connection()` first.
- Use `prefetch={false}` on links; inside the shell navigate with `useWorkspace().navigate()` / `<Link prefetch={false}>`; do not reintroduce `router.refresh()` between views.
- Follow the visual and mobile rules exactly. Do not add dependencies casually; icons only from `react-icons/lu`.
- Existing intentional non-features (do not add unless requested as a new feature): no DMs, mute, kick, or block; no Google sign-in; no push notifications, email digests, or reminders; no payment/billing system yet.

**Recommended checks before committing a feature:** feature works on 320/360/390px phone widths with no horizontal page scroll; keyboard focus order and `inert` states are correct; loading skeleton and empty state exist; no secrets or extra CSP origins slipped in; RLS covers every new table/column; realtime channels clean up on unmount.

---

## 11. Known limits and gaps (opportunities for premium work)

- No notifications, email digests, or calendar reminders/invites.
- No video hosting; online consultations use pasted links or auto-generated `/join/[code]` codes (no video).
- No recurring consultations, rescheduling flow, waitlists, or group sessions — only book and cancel.
- No file attachments beyond paper versions/timetable scans; no inline PDF viewer, annotations/comments on versions, or version diffing.
- No search across messages/papers/groups; channel unread counts and read markers exist, but not message-level read receipts.
- No richer adviser analytics (beyond the dashboard metrics), exports (other than the browser-print defense summary and `.ics`), or reports.
- No billing, subscription, entitlements, or organization tenancy; superadmin is SQL-promoted only.
- Public requests have per-network/per-email rate limits and CAPTCHA only; no email verification.
- Rate limits are per hashed network IP, so shared Wi-Fi shares a limit.
- hCaptcha layout relies on CSS `zoom` + card padding; re-verify any layout change at 320px.

---

## 12. Adding a premium feature — workflow

This repo currently has **no billing or entitlement layer**. If a premium/paid tier is requested:
- Introduce DB-level entitlements (e.g. `plans` / `subscriptions` / feature flags) enforced in RLS and RPCs, never just hidden UI.
- Keep provider secrets server-only; if adding a payment provider (Stripe, etc.), add webhook/API routes with signature verification and map them to Supabase via the service-role client.
- Preserve existing free-tier constraints and the current feature set for non-premium users.

General implementation steps:

1. **Inspect the relevant existing tables, policies, RPCs, and `DESIGN.md`** before designing. Prefer extending existing tables unless a new table is clearly justified.
2. **Database first:** add `supabase/10_<feature>.sql` (idempotent, explicit grants, RLS policies, helper functions with indexes, realtime publication if needed). Update `README.md` run order. Never edit shipped SQL files.
3. **Data layer:** add query keys in `src/lib/query/keys.ts`; hooks in `src/lib/query/*` selecting only needed columns with sensible `staleTime`; realtime cache patching in `src/lib/realtime/workspace-realtime.ts` (patch by id, no invalidations); optimistic `useMutation` where UX benefits (rollback + reconcile).
4. **Server work:** server actions beside routes using zod and `{ ok, error }` for anything atomic/sensitive; RPCs for transactional logic; pass the user id to client components as a prop from the server layout/shell.
5. **UI:** components under `src/components/<feature>/`; sentence-case copy; theme tokens only; icons from `react-icons/lu`; mobile-first (44px targets, 16px inputs, skeletons + empty states); animations via existing motion tokens and reduced-motion rules.
6. **Navigation and roles:** update `src/lib/nav.ts` for top-level pages (first 3 items = mobile dock; everything after = More sheet). Gate UI by role, and enforce in RLS/RPCs. Add new direct routes to `PROTECTED` in `src/proxy.ts`.
7. **Realtime:** if live updates are needed, publish new tables in the migration (`alter publication supabase_realtime add table ...`), add filtered handlers in `subscribe.ts`, and patch caches in `workspace-realtime.ts`.
8. **Docs and release:** update `DESIGN.md`, `CHANGELOG.md`, bump `package.json`, run `npx tsc --noEmit`, `npx eslint src scripts`, `npx next build`, commit locally only (do not push), and report what was verified plus what still needs real-device or real-browser testing.

### Candidate premium directions (ideas, not commitments)

- **Reminders and digests:** email/push reminders for upcoming consultations and unreviewed submissions — would need a new provider secret, cron route with `CRON_SECRET`, and preference columns on `profiles`.
- **Calendar integration:** `.ics` downloads or Google Calendar sync for booked consultations — build on `booking_directory`/consultations.
- **Paper review depth:** inline version viewing, comment threads on versions, version diff summaries, or AI-generated review checklists (Gemini only on explicit click, saved results).
- **Communication upgrades:** unread markers, mentions, search across channels/papers (index with `tsvector`), message attachments to existing private buckets (must follow bucket path policies).
- **Scheduling upgrades:** recurring consultations, reschedule requests, waitlists, group sessions, time-bound booking links.
- **Analytics and exports:** adviser turnaround trends, consultation volume, CSV/PDF exports.
- **Account and workspace:** editable profile, avatar uploads, department/program tenancy, SSO/Google sign-in (only if explicitly requested; would require enabling provider + CSP review).

---

*Last updated for v0.5.4. Verify details against the source before relying on exact column names or limits — migrations are the source of truth.*
