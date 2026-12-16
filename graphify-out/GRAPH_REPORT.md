# Graph Report - TSync  (2026-12-16)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 591 nodes · 1455 edges · 24 communities (13 shown, 11 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 8 edges (avg confidence: 0.93)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `3a089f1d`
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
- 04_storage_and_grants.sql

## God Nodes (most connected - your core abstractions)
1. `createClient()` - 48 edges
2. `next` - 46 edges
3. `react` - 38 edges
4. `createClient()` - 37 edges
5. `getCurrentUser` - 33 edges
6. `profiles` - 31 edges
7. `groups` - 25 edges
8. `react-icons` - 23 edges
9. `LocalTime()` - 21 edges
10. `useRealtimeSubscriptions()` - 20 edges

## Surprising Connections (you probably didn't know these)
- `GuidePage()` --calls--> `getCurrentUser`  [EXTRACTED]
  src/app/(app)/guide/page.tsx → src/lib/supabase/server.ts
- `Loading()` --calls--> `ListPageSkeleton()`  [EXTRACTED]
  src/app/(app)/admin/loading.tsx → src/components/ui/skeletons.tsx
- `addConsultationNoteAction()` --calls--> `createClient()`  [EXTRACTED]
  src/app/(app)/bookings/actions.ts → src/lib/supabase/server.ts
- `bookConsultationAction()` --calls--> `validateMeetingLink()`  [EXTRACTED]
  src/app/(app)/bookings/actions.ts → src/lib/booking/meeting-link.ts
- `bookConsultationAction()` --calls--> `createClient()`  [EXTRACTED]
  src/app/(app)/bookings/actions.ts → src/lib/supabase/server.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Public SVG Assets** — public_file, public_globe, public_next, public_vercel, public_window [INFERRED 1.00]

## Communities (24 total, 11 thin omitted)

### Community 0 - "01_core.sql"
Cohesion: 0.05
Nodes (73): access_requests, availability_blocks, availability_owner, book_consultation(), consultations, consultations_set_ends_at, current_app_role(), decide_access_request() (+65 more)

### Community 1 - "createClient"
Cohesion: 0.07
Nodes (60): react, @tanstack/react-query, Loading(), addConsultationNoteAction(), bookConsultationAction(), BookingsPage(), metadata, AcceptingToggleLoader() (+52 more)

### Community 2 - "createClient"
Cohesion: 0.05
Nodes (50): react-icons, input, setUserRoleAction(), AdminPage(), AdminUsersLoader(), metadata, Block, ChangelogPage() (+42 more)

### Community 3 - "package.json"
Cohesion: 0.08
Nodes (36): Loading(), ConsultationPage(), DetailLoader(), metadata, Loading(), Loading(), Loading(), GroupsPage() (+28 more)

### Community 4 - "auth-forms.tsx"
Cohesion: 0.05
Nodes (47): eslintConfig, dependencies, clsx@^2.1.1, next@16.5.2, react@19.3.1, react-dom@19.3.1, react-icons@^5.7.0, @supabase/ssr@^0.12.7 (+39 more)

### Community 5 - "booking-panel.tsx"
Cohesion: 0.09
Nodes (34): nextConfig, next, AuthErr, AuthState, captchaFrom(), emailSchema, logAuthError(), mapCaptchaError() (+26 more)

### Community 6 - "react-icons"
Cohesion: 0.08
Nodes (40): sonner@^2.0.8, sonner, ActionResult, addPaperVersionAction(), postMessageAction(), uuid, GroupChannelPage(), MembersCard() (+32 more)

### Community 7 - "scan-actions.ts"
Cohesion: 0.13
Nodes (24): zod, ApplyResult, applyTimetableAction(), ScanResult, scanTimetableAction(), DAYS, Stage, TimetableScanner() (+16 more)

### Community 8 - "seed.mjs"
Cohesion: 0.12
Nodes (21): bookingInput, BookingResult, cancelConsultationAction(), PlainResult, metadata, ScheduleLoader(), SchedulePage(), cancel() (+13 more)

### Community 9 - "compilerOptions"
Cohesion: 0.13
Nodes (17): clientIp(), schema, submitAdviserRequestAction(), SubmitResult, verifyCaptcha(), metadata, RequestFormLoader(), RequestPage() (+9 more)

### Community 10 - "request/actions.ts"
Cohesion: 0.21
Nodes (17): @supabase/supabase-js@^2.120.1, @supabase/supabase-js, admin, at(), ensureAvailability(), ensureConsultations(), ensureGroup(), ensureMessages() (+9 more)

### Community 11 - "changelog/page.tsx"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 12 - "loading.tsx"
Cohesion: 0.31
Nodes (9): decideRequestAction(), RequestActionResult, requestGroupByCodeAction(), ConsultantCodeForm(), submit(), InboxRequest, RequestCard, RequestInbox() (+1 more)

## Knowledge Gaps
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `next` connect `booking-panel.tsx` to `createClient`, `createClient`, `package.json`, `auth-forms.tsx`, `react-icons`, `scan-actions.ts`, `seed.mjs`, `compilerOptions`, `request/actions.ts`, `loading.tsx`?**
  _High betweenness centrality (0.157) - this node is a cross-community bridge._
- **Should `01_core.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.05039193729003359 - nodes in this community are weakly interconnected._
- **Why does `react` connect `createClient` to `createClient`, `package.json`, `auth-forms.tsx`, `booking-panel.tsx`, `react-icons`, `scan-actions.ts`, `seed.mjs`, `compilerOptions`, `loading.tsx`?**
  _High betweenness centrality (0.082) - this node is a cross-community bridge._
- **Should `createClient` be split into smaller, more focused modules?**
  _Cohesion score 0.06554621848739496 - nodes in this community are weakly interconnected._
- **Why does `createClient()` connect `react-icons` to `createClient`, `createClient`, `package.json`, `booking-panel.tsx`, `scan-actions.ts`, `seed.mjs`, `compilerOptions`, `loading.tsx`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Should `createClient` be split into smaller, more focused modules?**
  _Cohesion score 0.0504828797190518 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.07767722473604827 - nodes in this community are weakly interconnected._