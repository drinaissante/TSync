# Changelog

All notable changes to TSync are listed here. The newest version is at the top.
The top version must match `version` in `package.json`, since the app footer reads it from there.

## [0.5.5]

### Fixed
- React hydration/runtime warning “A component is changing an uncontrolled input to be controlled” when switching the paper version composer between **Upload file** and **Paste link**. The two conditional inputs now have distinct keys so React mounts separate controlled/uncontrolled elements instead of reusing one DOM input.

## [0.5.4]

### Fixed
- Channel pages showing “Could not load this channel. Check your connection and try again.”: `fetchChannel` threw when embedded member/consultant profiles were hidden by `profiles` RLS (`profiles(full_name)` returned null). Added `15_group_profile_visibility.sql` so group participants can see other participants' profiles, and made `fetchChannel` fall back to stable placeholders/ids if an embedded profile is still unavailable.

## [0.5.3]

### Fixed
- Browser `Invalid option : option` crash in `<LocalTime>` / `Date.toLocaleString`: schedule and consultation badges passed `dateStyle`/`timeStyle` together with `weekday`, which `Intl.DateTimeFormat` rejects. Replaced those options with valid explicit components and added a safe fallback in `LocalTime` so invalid option combinations degrade instead of crashing the workspace tree.

## [0.5.2]

### Fixed
- `npm run seed` aborting with “A user with this email address has already been registered” after an interrupted run: the seed now checks profile lookup errors, falls back to searching existing auth users via `auth.admin.listUsers`, repairs/creates the missing profile, keeps demo roles/names deterministic, and upserts capabilities.
- Added `supabase/14_service_role_grants.sql` to grant `service_role` explicit access to all public tables, sequences, functions and default privileges, preventing permission-denied failures in service-role tooling.

## [0.5.1]

### Fixed
- `npm run seed` failed with `permission denied for table faculty_capabilities` because `12` revoked public privileges without granting `service_role`. Added `supabase/13_faculty_service_role_grants.sql` granting `service_role` full table access on `faculty_capabilities` and `faculty_role_requests`, plus execute on the faculty helper/approval RPCs.

## [0.5.0]

### Added
- Binary account identities: signup and admin account type are **Faculty** or **Student** (`profiles.role` = `faculty` | `advisee`). Signup uses an accessible radio-card group with helper copy; invite signups lock the base identity to the invite target.
- Faculty capability system (`faculty_capabilities` table, `has_faculty_capability`): approved `adviser`, `co_adviser`, and `consultant` roles unlock tools independently, and the same faculty member can hold different roles in different groups.
- Superadmin approval flow: `faculty_role_requests` table (pending/approved/rejected, notes, decision metadata, pending-duplicate guard) plus `submit_faculty_role_request` and `decide_faculty_role_request` RPCs with RLS and realtime publication.
- Faculty dashboard **Role requests** card: approved capability indicators, request form for unheld roles with optional note, optimistic pending rows, status/decision history and realtime updates.
- Superadmin `/admin/requests` page with nav item, pending/approved/rejected filters, requester details, optional decision note, optimistic approve/reject, rollback and realtime sync; `/admin/requests` added to proxy protection and shell route parsing.
- Per-group single-role enforcement: triggers on `groups` and `group_consultants` prevent one profile appearing in any combination of adviser/co-adviser/consultant for the same group and require the matching approved capability for each assignment.
- Migrations `11_faculty_role_enum.sql` and `12_faculty_identity_and_approvals.sql` with legacy staff migration to `faculty` + backfilled capabilities, binary `handle_new_user`, capability-gated public requests, invites, consultant code requests, booking host/directory/slot functions, dashboard stats and admin role changes; realtime publication for the new tables.
- Demo seed script now creates faculty accounts with capabilities.

### Changed
- `WorkspaceUser`/`CurrentUser` carry `capabilities`; role-aware navigation, command palette, dashboard, requests (inbox + consultant sections with scoped query keys), schedule, invites, channel view and guide adapt to account identity + capabilities.
- Admin directory now switches account type between Faculty and Student; `setUserRoleAction` validates the binary role and no longer calls `revalidatePath`.
- Timetable scan/apply actions require an approved faculty capability; availability writes are capability-gated in RLS.
- Invite links for staff roles require the redeeming faculty account to hold the matching approved capability.

### Fixed
- `redeem_invite` and consultant code requests now enforce capability and per-group single-role rules with clear errors; legacy `request_group_consultant` aligned.

## [0.4.0]

### Added
- Paper version change summaries (`change_summary`, up to 500 chars): optional/recommended input in the version composer, shown under the pinned-paper stamp, in version history, and in the adviser's updated-papers queue (dashboard RPC includes `changeSummary`).
- Per-user channel read states and unread counts: `channel_read_states` table with RLS, `mark_channel_read` and `channel_unread_summary` RPCs, realtime cache patching for read states and new messages, dot + mono unread counts in sidebar, More sheet and channel cards, and a "New messages" divider when reopening an unread channel.
- In-place consultation rescheduling: validated `rescheduleConsultationAction` wrapping the atomic `reschedule_consultation` RPC, inline reschedule panel on consultation detail (host/requester, duration, free-slot picker reusing `booking_slots`, optional reason) with optimistic cache updates and rollback.
- Client-side `.ics` calendar downloads (`src/lib/booking/ics.ts`) for booked consultations on the detail page and bookings list; no server round trip.
- Editable profile details: display name, manual timezone and booking buffer via `updateProfileAction`, syncing `profiles` + auth metadata and updating the live shell header; role/superadmin remain protected.
- Command palette (`Cmd+K` / `Ctrl+K`) for jumping to role pages and cached channels, with keyboard navigation, focus trap/restore and zero server requests.
- Printable defense readiness summary on channel pages (`Export summary`) with print-only dossier, readiness checklist, paper status and version history, plus print CSS that resets shell chrome and theme tokens to a paper-friendly palette.

### Fixed
- `reschedule_consultation` no longer references a non-existent `consultations.updated_at` column, excludes the consultation being moved from the slot check, guards null start times and maps exclusion conflicts to "Selected slot is no longer available".
- Database run order now includes `supabase/10_quick_wins.sql`.

## [0.3.7]

### Changed
- Native hCaptcha checkbox is visibly smaller on phones via CSS `zoom` on the widget host (`0.86` ≤639px, `0.82` ≤359px, `@supports (zoom: 1)`), keeping the real rectangular widget; tablet/desktop remain 303×78. Removed the negative-margin wrapper.

## [0.3.6]

### Fixed
- hCaptcha uses the real hCaptcha checkbox again (normal 303×78, no custom trigger/invisible/scaling). Auth and request cards reduce mobile padding (`px-1.5`, `p-4`) and the widget wrapper borrows card padding (`-mx-4 sm:mx-0`) so the native widget fits 320–390px phones, tablets and desktop.

### Added
- Landing page navbar shows the signed-in user's name as a link back to `/dashboard` (with a Dashboard cue from `sm` up); hero Open workspace CTA remains.

## [0.3.5]

### Fixed
- hCaptcha mobile rendering: replaced the scaled/compact iframe with hCaptcha `invisible` mode plus a full-width app-styled "I'm human / Verified" checkbox that opens hCaptcha's own challenge overlay. No more tiny cube or clipped widget; token still lands in `h-captcha-response` and via `onToken`.
- Clicking the logo no longer looks like a logout: the public landing page now checks the session locally and shows **Open workspace** instead of Sign in / Create account when signed in.

### Added
- Animated desktop sidebar collapse/expand: 200ms width/padding slide (1ms under reduced motion), labels/brand/pickers fade, hidden content made `inert`/`aria-hidden`, text clipped instead of wrapping.

## [0.3.4]

### Added
- Animations preference beside Theme in the sidebar and mobile More sheet: System (follow OS), On (bypass Windows/OS reduced motion), Off (force reduced motion). Persisted in `localStorage`, applied before hydration via `theme-init.js`, and enforced with `data-motion` CSS selectors so On overrides OS reduced motion.

### Changed
- Clicking the TSync wordmark (desktop sidebar or mobile header) navigates to the public home page `/` without signing out; the session and cached workspace data remain for returning.

## [0.3.3]

### Fixed
- hCaptcha on mobile showed as a tiny unclickable cube because of `size: "compact"`. It now always renders the standard checkbox, scaled to fit the card via `ResizeObserver` (`--hcaptcha-scale`), with the host/iframe kept above siblings and receiving taps.

## [0.3.2]

### Added
- Smooth view transitions between workspace tabs/channels (180ms opacity + 4px rise, reduced-motion fade only).
- Collapsible desktop sidebar rail with persisted preference and accessible icon-only navigation labels.
- Shared motion tokens and global button/link transition + press feedback; accent button hover; More sheet entrance animation; reduced-motion handling for view/sheet/skeleton/active scale.

### Fixed
- hCaptcha not receiving taps on mobile: widget host now establishes a stacking context with `touch-action: manipulation`; iframe pointer events are forced on and the hidden response textarea no longer intercepts taps. Removed a generic `transition` utility on request form option cards.

## [0.3.1]

### Changed
- Mobile-first pass across all pages: form controls render at 16px on phones (no iOS focus zoom), primary and secondary touch targets are 44px on mobile (`h-11 sm:h-*`, icon buttons `size-11`), and action gaps are at least 8px.
- Shell: header truncates the name and keeps the sign-out button 44px on mobile; the More sheet locks background scroll, moves focus to Close, traps Tab, returns focus to More, and uses 44px rows and theme buttons.
- hCaptcha renders in compact size below 420px so auth and public request cards fit 320–360px screens.
- Channel pinned paper is no longer sticky on mobile (sticky from `lg`); headings scale down on phones; bookings shows "Your consultations" before the booking form on mobile; admin role controls stack full-width on phones; long group names wrap.
- Raised buttons, links (back, resend, open/notes, invite panel controls, scanner controls, availability remove, hosted cancel) now meet mobile touch height.

## [0.3.0]

### Changed
- Authenticated workspace now runs inside a persistent client `WorkspaceShell`: sidebar, channel list, header, dock and footer stay mounted, view switches sync the URL with `history.pushState`/`popstate`, and no server route navigation or blocking server data fetch runs between tabs and channels. `(app)` pages are thin route markers; the layout performs the single auth check.
- Added central query keys (`src/lib/query/keys.ts`) and modular query hooks for channels, paper, messages, requests, invites, bookings, schedule, profile, users and notes. Sidebar channel items prefetch channel/paper/messages on hover or focus.
- Realtime now patches the TanStack cache with `setQueryData` (id-deduped) for messages, paper versions and receipts, members/consultants, groups, requests, invites, bookings, consultation notes and schedule blocks. Removed cache invalidations and `router.refresh()` from live handlers.
- Added optimistic `useMutation` flows with rollback and reconciliation for message send, request accept/reject, invite revoke, consultation book/cancel, note add, paper submit/publish, availability add/remove, accepting toggle and admin role change. Simple writes use the RLS-protected browser client; booking, timetable scan, paper publish and role set stay server actions.
- Removed per-route loading skeletons and server view loaders; kept existing auth cookies, proxy, cron route and added a small `/api/changelog` route handler.

## [0.2.0]

### Changed
- Visual direction reset to a manuscript / reading-room style: Source Serif 4 titles, Instrument Sans UI, JetBrains Mono for versions, codes and times (self-hosted via `@fontsource`).
- Retuned all theme presets: warm-paper light with ink-blue accent, indigo-violet dark with lavender accent, neutral pink and green themes with accent-only color. Removed theme washes from app surfaces.
- Replaced the "T" tile with a serif TSync wordmark; quieter sidebar/dock active states; compact footer.
- Home page now shows a flat, minimal product preview of a group channel (pinned-paper folio, thread, members, review receipt) instead of generic icon feature cards.
- Dashboard: context heading "This week", icon-free metric cards led by Pending unreviewed and Review turnaround, quiet dot status lines instead of pills.
- Channel: pinned paper became a manuscript folio with margin rule and mono version stamp; members and quick actions use plain labels instead of tinted pills.
- Removed uppercase tracked labels and greeting copy across all pages; sentence-case section headings; consistent control heights; disabled booking submit explains what is missing.
- Replaced the Sparkles "Scan with AI" icon with the scanner icon and "Scan timetable" wording.
- Removed decorative hover translation on list chevrons.

## [0.1.11]

### Changed
- `/bookings` no longer waits on a server-side groups query. The booking form loads groups on the client through the shared `["groups-list"]` cache (also used by the channels page) with a skeleton and an error state, so the page shell and your consultations list render without blocking on Supabase.

## [0.1.10]

### Fixed
- Sign-in failures caused by dropped network requests (for example while a tab is backgrounded) now say "Could not reach the sign-in service. Check your internet connection and try again." instead of a generic failure. Sign-up and resend get the same connectivity message.
- Server-side Supabase requests are bounded by a 20-second timeout so a stalled connection fails cleanly.

## [0.1.9]

### Added
- Time zone auto-detection on the schedule page: the browser's zone is detected after mount and auto-saved when `timezone_auto` is on. Manual selection turns auto off; "Use browser timezone" turns it back on. Existing non-UTC profiles keep their saved zone as manual (`09_timezone_auto.sql`).

## [0.1.8]

### Fixed
- Hydration mismatch on `/schedule`: the timezone select now uses a static IANA list in `src/lib/booking/timezones.ts` instead of `Intl.supportedValuesOf`, which differs between Node and browsers.
- "Sign in again" errors when toggling accepting requests or creating invite links: those client components receive the user id from the server session as a prop instead of calling `getClaims()` in the browser.
- Sign-out no longer hangs on a slow Auth server: it waits at most 3 seconds, clears the Supabase auth cookies locally, and redirects.

## [0.1.7]

### Added
- Realtime updates through Supabase Realtime (`08_realtime.sql`): channel messages, papers and view receipts, members and consultants, bookings and available slots, consultation notes, schedule availability, adviser dashboard, requests inbox, invite links, and the channels list.
- Client-cached queries for channels, requests, invite links, and the bookings list, cached for 1–3 minutes so revisiting is instant.

### Changed
- Server actions no longer call `revalidatePath`; saves invalidate the client cache instead, so actions return without re-rendering the page inside the request.

## [0.1.6]

### Fixed
- Misleading "Email or password is incorrect" on sign-in: auth errors are now mapped by Supabase error code (invalid credentials, email not confirmed, CAPTCHA failed, rate limit) and unknown errors show a neutral message. Development logs the real `[auth-error]` code, status, and message.
- CAPTCHA retries: the widget no longer resets itself on first mount, sign-in and sign-up require a fresh token after a failed attempt, and the submit button stays disabled until that token arrives.

## [0.1.5]

### Fixed
- CSP blocked inline styles because `style-src` carried both a nonce and `'unsafe-inline'`; browsers ignore `'unsafe-inline'` when a nonce is present. Removed the nonce from `style-src`, keeping scripts strictly nonce-based.

## [0.1.4]

### Fixed
- Hydration mismatch from `next/script` `beforeInteractive`: it still injected an inline loader with a CSP nonce. The theme bootstrap now uses a plain `<script src="/theme-init.js" />` with no nonce attribute.

## [0.1.3]

### Fixed
- Hydration mismatch caused by the CSP nonce being hidden by the browser on the inline theme script. The theme bootstrap is now a static external script (`public/theme-init.js`).
- Server/client date differences: timestamps render through `<LocalTime>` (UTC first, local after mount), and time-dependent checks use `useNow()`.

## [0.1.2]

### Security
- Strict nonce-based Content Security Policy on every response: scripts require a per-request nonce with `strict-dynamic`, frames and connections are limited to self, Supabase and hCaptcha, and inline objects and framing are blocked. All pages render dynamically so the nonce is fresh each request.

## [0.1.1]

### Fixed
- Slow authenticated pages (notably `/schedule`): added missing indexes on the columns RLS checks and joins filter by, and replaced nested policy helper calls with single-query helpers (`07_performance.sql`).
- Random sign-outs: session checks now verify JWTs locally with `getClaims()` instead of calling the Auth server on every render, redirects keep refreshed cookies, and navigation links no longer prefetch in parallel.

## [0.1.0]

### Added
- Email and password sign-up with required email confirmation. Sign-in stays locked until the address is confirmed.
- Invite links for groups: reusable until they expire after 7 days, with a max-uses limit set by the inviter. Links can be revoked.
- Four roles (adviser, co-adviser, consultant, advisee with leader or member sub-role), each with role-aware navigation.
- Group channels with a pinned paper: PDF or DOCX uploads, or document links, with version history and view receipts.
- Members publish paper versions and submit them for review. Turnaround time starts at submission.
- Public adviser request page with CAPTCHA and rate limits. Advisers accept or reject, which creates the group and channel.
- Consultants request to join a group with its code. Advisers decide in the request inbox.
- Adviser dashboard: active groups, consultations this week, average turnaround, pending unreviewed papers, and an updated-papers queue. An accepting-requests switch controls visibility.
- Availability editor (weekly windows and busy blocks, buffer, timezone) and an AI timetable scanner that uses Gemini. Scans run only on click.
- Consultation booking: face-to-face (room) or online (pasted Google Meet or Teams link, or an opt-in auto-generated join code). Notes thread on each consultation.
- Superadmin area for listing users and changing roles.
- Light, Dark, Pink, and Green themes, plus a mobile bottom dock with a "More" sheet.
- Profile, invite management, changelog, and thesis guide pages.
- Demo seed script (`npm run seed`) with one account per role.

### Security
- Row-level security on every table. Role changes and superadmin status are protected by a database trigger.
- Supabase Auth verifies CAPTCHA tokens on login, sign-up, and resend.
- Paper uploads roll back if saving the version fails, and a daily job removes orphaned files.
