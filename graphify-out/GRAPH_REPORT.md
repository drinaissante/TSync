# Graph Report - TSync  (2026-12-16)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 472 nodes · 1127 edges · 15 communities (12 shown, 3 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 4 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a07d51da`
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
- vercel.json

## God Nodes (most connected - your core abstractions)
1. `createClient()` - 50 edges
2. `next` - 47 edges
3. `getCurrentUser` - 33 edges
4. `profiles` - 31 edges
5. `createClient()` - 26 edges
6. `react-icons` - 23 edges
7. `groups` - 21 edges
8. `react` - 20 edges
9. `sonner` - 17 edges
10. `compilerOptions` - 16 edges

## Surprising Connections (you probably didn't know these)
- `ConsultationPage()` --calls--> `ConsultationDetail()`  [EXTRACTED]
  src/app/(app)/bookings/[id]/page.tsx → src/components/bookings/consultation-detail.tsx
- `BookingsPage()` --calls--> `BookingPanel()`  [EXTRACTED]
  src/app/(app)/bookings/page.tsx → src/components/bookings/booking-panel.tsx
- `BookingsPage()` --calls--> `ConsultationList()`  [EXTRACTED]
  src/app/(app)/bookings/page.tsx → src/components/bookings/consultation-list.tsx
- `DashboardPage()` --calls--> `DashboardView()`  [EXTRACTED]
  src/app/(app)/dashboard/page.tsx → src/components/dashboard/dashboard-view.tsx
- `GroupChannelPage()` --calls--> `InviteLinksPanel()`  [EXTRACTED]
  src/app/(app)/groups/[id]/page.tsx → src/components/channel/invite-links-panel.tsx

## Import Cycles
- None detected.

## Communities (15 total, 3 thin omitted)

### Community 0 - "01_core.sql"
Cohesion: 0.07
Nodes (54): access_requests, availability_blocks, availability_owner, book_consultation(), consultations, consultations_set_ends_at, current_app_role(), decide_access_request() (+46 more)

### Community 1 - "createClient"
Cohesion: 0.06
Nodes (52): nextConfig, next, input, setUserRoleAction(), AdminPage(), metadata, ConsultationPage(), metadata (+44 more)

### Community 2 - "createClient"
Cohesion: 0.06
Nodes (52): sonner, ActionResult, addPaperVersionAction(), postMessageAction(), uuid, metadata, Params, ALL_TARGETS (+44 more)

### Community 3 - "package.json"
Cohesion: 0.05
Nodes (44): eslintConfig, dependencies, clsx@^2.1.1, next@16.5.2, react@19.3.1, react-dom@19.3.1, react-icons@^5.7.0, sonner@^2.0.8 (+36 more)

### Community 4 - "auth-forms.tsx"
Cohesion: 0.11
Nodes (33): react, AuthState, captchaFrom(), emailSchema, origin(), passwordSchema, resendConfirmationAction(), signInAction() (+25 more)

### Community 5 - "booking-panel.tsx"
Cohesion: 0.10
Nodes (30): @tanstack/react-query@^5.108.7, @tanstack/react-query, addConsultationNoteAction(), bookConsultationAction(), bookingInput, BookingResult, cancelConsultationAction(), PlainResult (+22 more)

### Community 6 - "react-icons"
Cohesion: 0.11
Nodes (27): react-icons, metadata, RootLayout(), viewport, FEATURES, Home(), AppFooter(), AppShell() (+19 more)

### Community 7 - "scan-actions.ts"
Cohesion: 0.13
Nodes (24): zod, ApplyResult, applyTimetableAction(), ScanResult, scanTimetableAction(), DAYS, Stage, TimetableScanner() (+16 more)

### Community 8 - "seed.mjs"
Cohesion: 0.21
Nodes (17): @supabase/supabase-js@^2.120.1, @supabase/supabase-js, admin, at(), ensureAvailability(), ensureConsultations(), ensureGroup(), ensureMessages() (+9 more)

### Community 9 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 10 - "request/actions.ts"
Cohesion: 0.22
Nodes (11): clientIp(), schema, submitAdviserRequestAction(), SubmitResult, verifyCaptcha(), metadata, RequestPage(), FacultyOption (+3 more)

### Community 11 - "changelog/page.tsx"
Cohesion: 0.29
Nodes (5): Block, ChangelogPage(), metadata, parse(), APP_VERSION

## Knowledge Gaps
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `next` connect `createClient` to `createClient`, `package.json`, `auth-forms.tsx`, `booking-panel.tsx`, `react-icons`, `scan-actions.ts`, `seed.mjs`, `request/actions.ts`?**
  _High betweenness centrality (0.205) - this node is a cross-community bridge._
- **Should `01_core.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.06594594594594595 - nodes in this community are weakly interconnected._
- **Why does `createClient()` connect `createClient` to `createClient`, `auth-forms.tsx`, `booking-panel.tsx`, `scan-actions.ts`, `request/actions.ts`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **Should `createClient` be split into smaller, more focused modules?**
  _Cohesion score 0.06486486486486487 - nodes in this community are weakly interconnected._
- **Why does `react-icons` connect `react-icons` to `createClient`, `createClient`, `package.json`, `auth-forms.tsx`, `booking-panel.tsx`, `scan-actions.ts`, `request/actions.ts`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Should `createClient` be split into smaller, more focused modules?**
  _Cohesion score 0.06451612903225806 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.05319148936170213 - nodes in this community are weakly interconnected._