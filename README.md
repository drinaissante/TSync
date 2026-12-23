# TSync

A thesis consultation and channel workspace for advisers, co-advisers, consultants, and students.

- **Channels** per thesis group, with a pinned paper, version history, and view receipts.
- **Invite links** that expire after 7 days and have a use limit.
- **Public adviser requests** with CAPTCHA and rate limits.
- **Scheduling:** weekly availability, an AI timetable scanner (Gemini), and consultation booking with notes.
- **Dashboards** for advisers and a superadmin area for role management.

Licensed under [PolyForm Noncommercial 1.0.0](LICENSE). Commercial use is not permitted.

See [DESIGN.md](DESIGN.md) for architecture and roles, [HANDOFF.md](HANDOFF.md) for the full product and engineering brief for contributors and AI agents, [AGENTS.md](AGENTS.md) for contributor conventions, and [CHANGELOG.md](CHANGELOG.md) for releases.

## Stack

Next.js (App Router) · TypeScript · Tailwind CSS v4 · Supabase (Postgres, Auth, Storage, RLS) · TanStack Query · react-icons · Gemini API · hCaptcha · Vercel.

## Setup

### 1. Install

```bash
npm install
```

### 2. Environment variables

Copy `.env.example` to `.env.local` and fill in:

| Variable | Where it's used | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser and server | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser and server | Same page |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only (seed, cron) | Never expose or commit |
| `NEXT_PUBLIC_HCAPTCHA_SITE_KEY` | Browser | Public. Add your hostnames in hCaptcha |
| `HCAPTCHA_SECRET_KEY` | Server (public request page) | Also set in Supabase Attack Protection for auth |
| `GEMINI_API_KEY` | Server only | Timetable scanner |
| `GEMINI_MODELS` | Server | Order to try, default `gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite` |
| `CRON_SECRET` | Server | Protects the cleanup route. Vercel Cron sends it |
| `NEXT_PUBLIC_SITE_URL` | Browser and server | Used in links |

### 3. Database

Run these files in the Supabase SQL Editor, **in this order**. Each file is safe to re-run.

1. `supabase/01_core.sql`: tables, helpers, triggers, RLS (phases 1–4)
2. `supabase/02_requests_dashboard.sql`: public requests, rate limits, dashboard
3. `supabase/03_superadmin.sql`: superadmin protection and admin functions
4. `supabase/04_storage_and_grants.sql`: storage buckets, storage policies, grants
5. `supabase/05_paper_collaboration.sql`: member publishing, rollback rules, orphan check
6. `supabase/06_booking.sql`: booking rules, notes, cancellation, host directory
7. `supabase/07_performance.sql`: indexes and lighter RLS helpers for hot paths
8. `supabase/08_realtime.sql`: publishes tables for Supabase Realtime (channel, bookings, schedule, requests, invite links, dashboard)
9. `supabase/09_timezone_auto.sql`: adds `profiles.timezone_auto` so the schedule page auto-detects and auto-saves the browser time zone
10. `supabase/10_quick_wins.sql`: paper `change_summary`, `channel_read_states` + `mark_channel_read` (unread counts), self-excluding `reschedule_consultation`, dashboard queue `changeSummary`, `channel_unread_summary`, and realtime publication for read states
11. `supabase/11_faculty_role_enum.sql`: adds the `faculty` base account identity to the `app_role` enum (its own migration because PostgreSQL cannot use a new enum value in the same transaction that adds it)
12. `supabase/12_faculty_identity_and_approvals.sql`: `faculty_capabilities`, `faculty_role_requests` + approval RPCs, legacy staff migration/backfill, per-group single-role triggers, binary signup trigger, capability-gated policies/functions (requests, invites, booking, dashboard, admin), and realtime publication
13. `supabase/13_faculty_service_role_grants.sql`: grants `service_role` table access to the faculty approval tables and execute on the faculty RPCs (needed by `npm run seed` and server-side tooling)
14. `supabase/14_service_role_grants.sql`: grants `service_role` explicit privileges on all public tables, sequences, and functions, plus default privileges for future objects
15. `supabase/15_group_profile_visibility.sql`: lets group participants (staff, members, accepted consultants) view each other's profiles in `can_view_profile`, fixing channel loading when embedded member/consultant profiles were hidden

Then in **Authentication → Providers**, keep Email enabled with "Confirm email" on. Google is not used.

In **Authentication → URL Configuration**, set the site URL and add `http://localhost:3000/auth/confirm` (and your production equivalent).

In **Authentication → Attack Protection**, enable CAPTCHA with the hCaptcha secret key. Supabase checks the token on login, sign-up, and resend.

### 4. Run

```bash
npm run dev        # http://localhost:3000
npm run seed       # optional demo accounts (see below)
npm run lint
npm run build && npm start
```

### Demo accounts

After `npm run seed`, sign in with these (password printed by the script, default `Demo-pass-2026`). Faculty demo accounts are created as `faculty` with their matching approved capabilities:

| Account | Capability | Email |
| --- | --- | --- |
| Faculty | Adviser | `adviser@demo.tsync.test` |
| Faculty | Co-adviser | `co-adviser@demo.tsync.test` |
| Faculty | Consultant | `consultant@demo.tsync.test` |
| Student (leader) | — | `leader@demo.tsync.test` |
| Student (member) | — | `member@demo.tsync.test` |

To make an account a superadmin, run in the SQL Editor:

```sql
update profiles set is_superadmin = true where email = 'you@example.com';
```

### Deploy (Vercel)

1. Import the GitHub repo into Vercel.
2. Add every variable from the table above to the project (Production and Preview).
3. Deploy. `vercel.json` schedules the daily paper cleanup at 03:00 UTC.

## Project layout

```
src/app/            Routes: (auth), (app) protected pages, request, invite, api/cron
src/components/     UI components grouped by feature
src/lib/            Supabase clients, nav, theme, AI, booking, validation helpers
supabase/           Numbered SQL files, run in order
scripts/seed.mjs    Demo data
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build (type-checks) |
| `npm run lint` | ESLint |
| `npm run seed` | Demo accounts and sample data |

## Known limits

- Realtime subscriptions cover channels, bookings, schedule, requests, invite links, and the dashboard. Notifications and email reminders are not included.
- Public request submissions are rate-limited per network, so shared Wi-Fi can hit the limit together.
- Google sign-in is not included.

## Contributing

- Commits follow Conventional Commits (`feat(scope):`, `fix(scope):`, `docs:`, `chore:`, ...), one logical change per commit.
- Never push. Contributors and AI agents commit locally only; the repository owner pushes and tags releases.
- Read [AGENTS.md](AGENTS.md) for conventions and verification steps before changing code.

## License

PolyForm Noncommercial 1.0.0. See [LICENSE](LICENSE).
