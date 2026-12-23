# Graph Report - TSync  (2026-12-23)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 671 nodes · 1665 edges · 44 communities (22 shown, 22 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 21 edges (avg confidence: 0.95)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `80a4d9cb`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- 01_core.sql
- createClient
- createClient
- package.json
- auth-forms.tsx
- booking-panel.tsx
- react-icons
- scan-actions.ts
- seed.mjs
- compilerOptions
- request/actions.ts
- changelog/page.tsx
- loading.tsx
- vercel.json
- 04_storage_and_grants.sql
- file.svg
- globe.svg
- next.svg
- theme-init.js
- vercel.svg
- window.svg
- 04_storage_and_grants.sql
- 08_realtime.sql
- 09_timezone_auto.sql
- bookings/[id]/page.tsx
- bookings/page.tsx
- changelog/page.tsx
- dashboard/page.tsx
- groups/[id]/page.tsx
- groups/page.tsx
- guide/page.tsx
- invites/page.tsx
- [code]/page.tsx
- profile/page.tsx
- requests/page.tsx
- schedule/page.tsx
- vercel.json

## God Nodes (most connected - your core abstractions)
1. `createClient()` - 47 edges
2. `createClient()` - 31 edges
3. `profiles` - 31 edges
4. `react` - 26 edges
5. `groups` - 25 edges
6. `next` - 24 edges
7. `react-icons` - 23 edges
8. `LocalTime()` - 21 edges
9. `@tanstack/react-query` - 21 edges
10. `queryKeys` - 20 edges

## Surprising Connections (you probably didn't know these)
- `postMessageAction()` --calls--> `createClient()`  [EXTRACTED]
  src/app/(app)/groups/[id]/actions.ts → src/lib/supabase/server.ts
- `ResendForm()` --indirect_call--> `resendConfirmationAction()`  [INFERRED]
  src/components/auth-forms.tsx → src/app/(auth)/actions.ts
- `LoginForm()` --indirect_call--> `signInAction()`  [INFERRED]
  src/components/auth-forms.tsx → src/app/(auth)/actions.ts
- `SignupForm()` --indirect_call--> `signUpAction()`  [INFERRED]
  src/components/auth-forms.tsx → src/app/(auth)/actions.ts
- `InvitePage()` --calls--> `getCurrentUser`  [EXTRACTED]
  src/app/invite/[token]/page.tsx → src/lib/supabase/server.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Public SVG Assets** — public_file, public_globe, public_next, public_vercel, public_window [INFERRED 1.00]

## Communities (44 total, 22 thin omitted)

### Community 0 - "01_core.sql"
Cohesion: 0.05
Nodes (73): access_requests, availability_blocks, availability_owner, book_consultation(), consultations, consultations_set_ends_at, current_app_role(), decide_access_request() (+65 more)

### Community 1 - "createClient"
Cohesion: 0.05
Nodes (61): nextConfig, next, ActionResult, postMessageAction(), uuid, AuthErr, AuthState, captchaFrom() (+53 more)

### Community 2 - "createClient"
Cohesion: 0.07
Nodes (46): input, setUserRoleAction(), AdminDirectory(), AdminUser, RELATION_LABEL, ROLES, UserRow, MyConsultations() (+38 more)

### Community 3 - "package.json"
Cohesion: 0.09
Nodes (44): AppLayout(), BookingsLoader(), ConsultationDetail(), GroupsLive(), DetailLoading(), AdminScreen(), Block, BookingDetailScreen() (+36 more)

### Community 4 - "auth-forms.tsx"
Cohesion: 0.07
Nodes (41): sonner@^2.0.8, react, sonner, addConsultationNoteAction(), bookConsultationAction(), bookingInput, BookingResult, cancelConsultationAction() (+33 more)

### Community 5 - "booking-panel.tsx"
Cohesion: 0.09
Nodes (24): TSync Design, src/app/globals.css, react-icons, ChannelPreview(), Home(), NOTES, AppFooter(), AppShell() (+16 more)

### Community 6 - "react-icons"
Cohesion: 0.13
Nodes (25): zod, ApplyResult, applyTimetableAction(), ScanResult, scanTimetableAction(), DAYS, Stage, TimetableScanner() (+17 more)

### Community 7 - "scan-actions.ts"
Cohesion: 0.18
Nodes (16): AcceptingToggle(), DashboardView(), formatHours(), MetricCard, QueueItem, QueueRow, STAMP, Stats (+8 more)

### Community 8 - "seed.mjs"
Cohesion: 0.14
Nodes (19): devDependencies, babel-plugin-react-compiler@1.0.0, tailwindcss@4.3.3, @tailwindcss/turbopack@4.3.3, @types/node@^20, @types/react@^19, @types/react-dom@^19, typescript@^5 (+11 more)

### Community 9 - "compilerOptions"
Cohesion: 0.21
Nodes (17): @supabase/supabase-js@^2.120.1, @supabase/supabase-js, admin, at(), ensureAvailability(), ensureConsultations(), ensureGroup(), ensureMessages() (+9 more)

### Community 10 - "request/actions.ts"
Cohesion: 0.19
Nodes (17): addPaperVersionAction(), PaperVersion, patchPaper(), PinnedPaper, Props, STAMP, StatusLine(), VersionComposer() (+9 more)

### Community 11 - "changelog/page.tsx"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 12 - "loading.tsx"
Cohesion: 0.21
Nodes (13): @tanstack/react-query, AvailabilityCard, AvailabilityRow, browserTimeZone(), HostedBooking, HostedList, ScheduleEditor(), SettingsCard (+5 more)

### Community 13 - "vercel.json"
Cohesion: 0.27
Nodes (13): ChannelLoading(), ChannelView(), ChannelMember, ChannelRow, fetchChannel(), fetchMessages(), fetchPaper(), prefetchChannel() (+5 more)

### Community 14 - "04_storage_and_grants.sql"
Cohesion: 0.17
Nodes (12): dependencies, clsx@^2.1.1, @fontsource/instrument-sans@^5.3.1, next@16.5.2, react@19.3.1, react-dom@19.3.1, react-icons@^5.7.0, @tanstack/react-query@^5.108.7 (+4 more)

### Community 15 - "file.svg"
Cohesion: 0.24
Nodes (9): ChannelMessage, Composer, mergeMessage(), MessageBubble, MessageThread, Props, STAMP, GROUPS_QUERY_KEY (+1 more)

### Community 16 - "globe.svg"
Cohesion: 0.23
Nodes (10): fetchConsultation(), resolveName(), resolveProfile(), sortMessages(), upsertById(), apply(), useChannelRealtime(), useConsultationDetailRealtime() (+2 more)

### Community 17 - "next.svg"
Cohesion: 0.20
Nodes (9): @fontsource/jetbrains-mono@^5.3.1, @fontsource/source-serif-4@^5.3.2, @fontsource/jetbrains-mono, @fontsource/source-serif-4, metadata, RootLayout(), viewport, makeQueryClient() (+1 more)

### Community 18 - "theme-init.js"
Cohesion: 0.24
Nodes (8): ALL_TARGETS, InviteLinksPanel(), create(), LEADER_TARGETS, randomToken(), sha256Hex(), TargetOption, InviteRow

### Community 19 - "vercel.svg"
Cohesion: 0.28
Nodes (7): @supabase/ssr@^0.12.7, @supabase/ssr, buildCsp(), config, PROTECTED, proxy(), supabaseOrigins()

### Community 20 - "window.svg"
Cohesion: 0.33
Nodes (5): eslintConfig, eslint@^10, eslint-config-next@16.5.2, eslint, eslint-config-next

### Community 21 - "04_storage_and_grants.sql"
Cohesion: 0.33
Nodes (6): scripts, build, dev, lint, seed, start

## Knowledge Gaps
- **1 isolated node(s):** `src/app/globals.css`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 180 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **22 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `TSync Design` connect `booking-panel.tsx` to `01_core.sql`, `createClient`, `loading.tsx`, `file.svg`, `next.svg`, `vercel.svg`?**
  _High betweenness centrality (0.236) - this node is a cross-community bridge._
- **What connects `src/app/globals.css` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `01_core.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.05039193729003359 - nodes in this community are weakly interconnected._
- **Why does `next` connect `createClient` to `createClient`, `package.json`, `booking-panel.tsx`, `seed.mjs`, `compilerOptions`, `04_storage_and_grants.sql`, `next.svg`, `vercel.svg`, `08_realtime.sql`?**
  _High betweenness centrality (0.109) - this node is a cross-community bridge._
- **Should `createClient` be split into smaller, more focused modules?**
  _Cohesion score 0.05198358413132695 - nodes in this community are weakly interconnected._
- **Why does `react` connect `auth-forms.tsx` to `createClient`, `createClient`, `package.json`, `booking-panel.tsx`, `react-icons`, `scan-actions.ts`, `seed.mjs`, `request/actions.ts`, `loading.tsx`, `04_storage_and_grants.sql`, `file.svg`, `theme-init.js`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._
- **Should `createClient` be split into smaller, more focused modules?**
  _Cohesion score 0.07058001397624039 - nodes in this community are weakly interconnected._