<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# TSync: agent and contributor guide

Read `README.md` for setup and `DESIGN.md` for architecture, roles, and theme tokens. This file covers how to change the code safely.

## Project rules (non-negotiable)

1. **Free-tier discipline.** Supabase Free, Vercel Hobby, and Gemini free tier.
   - Fetch with TanStack Query and a `staleTime`. No `useEffect` fetch loops.
   - Select only needed columns. No polling; realtime only through `useRealtimeSubscriptions` with filters, and unsubscribe on unmount (the hook does this).
   - Gemini is called only from an explicit user click, once per click. The model list is tried once each, in order.
2. **Security lives in the database.** Every table has RLS. Server actions and the browser client call RPCs or RLS-protected tables. Never widen a policy to fix a UI bug.
3. **Never expose secrets.** `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `HCAPTCHA_SECRET_KEY`, and `CRON_SECRET` stay server-only. Only `NEXT_PUBLIC_*` values may reach the browser.
4. **Secrets are never committed.** `.env*` is git-ignored. Only `.env.example` is tracked, with empty values.
5. **Icons come from `react-icons/lu`.** Do not reintroduce `lucide-react`.
6. **Theme colors come from tokens.** Use `bg-surface`, `text-fg`, `text-muted`, `border-border`, `bg-accent`, and so on. Do not hard-code hex colors in components.
   - **Visual direction:** manuscript/reading-room. Serif for `h1` and document titles, sans UI, mono for versions/times/codes. Sentence case; no uppercase tracked labels, no greeting headlines, no gradient/glow, no icon-filled stat cards. Status is a colored dot + text, not a tinted pill. Fonts come from `@fontsource/*` imports in the root layout; do not switch to `next/font/google` (build environment cannot fetch Google Fonts).
7. **Mobile first.** Every screen must work at 360px wide with no horizontal scroll. The mobile dock holds three primary items plus More. Do not add a hamburger menu.

## Layout

| Path | Purpose |
| --- | --- |
| `src/app/(auth)/` | Login, signup, server actions for auth |
| `src/app/(app)/` | Protected pages. The layout checks the session and renders the shell |
| `src/app/request/` | Public adviser request page (CAPTCHA, rate limits) |
| `src/app/invite/[token]/` | Invite landing. Redeems the link after sign-in or registration |
| `src/app/api/cron/` | Scheduled routes. Require `CRON_SECRET` |
| `src/components/` | Feature components. Client components start with `"use client"` |
| `src/lib/supabase/` | `server.ts` (cookies, `getCurrentUser`), `client.ts` (singleton), `admin.ts` (service role) |
| `src/lib/nav.ts` | Navigation per role. First three entries are the mobile dock |
| `src/lib/ai/` | Gemini client with model fallback, timetable prompt and schema |
| `src/lib/booking/` | Meeting-link validation, shared booking types, detail loader |
| `supabase/` | Numbered SQL files. Run order is `01` → `06` |
| `scripts/seed.mjs` | Demo data (`npm run seed`) |

## Conventions

- **Server actions** live beside their route (`actions.ts`). They validate input with `zod`, call Supabase, and return `{ ok, error }`. Do not throw for expected failures.
- **Transitions:** inside `startTransition`, do not `return toast.error(...)`. Return nothing, so the callback type checks.
- **Untyped Supabase results:** annotate loosely typed fields, such as `(x as unknown as { full_name: string })`, rather than widening types.
- **Route protection:** add new protected paths to `PROTECTED` in `src/proxy.ts`. Pages under `(app)` are also gated by the layout.
- **Dynamic pages:** pages that read cookies call `await connection()` first.
- **Toasts** use Sonner. Empty states and skeletons (`.skeleton`) are required for every list.
- **Streaming and skeletons.** Server pages render synchronously and stream data regions:
  1. Await only what a heading, title, or action needs. Never `await` every query before returning JSX.
  2. Wrap each data region in its own `<Suspense>` with a skeleton sized to match the content it replaces (`src/components/ui/skeletons.tsx` is the shared set). Move the query into a small async server component inside the boundary.
  3. Put skeletons only where data will appear. Static text, labels, and buttons that don't depend on a query must render immediately without one.
  4. Client components that fetch with TanStack Query keep their own loading skeleton, keyed on `!data`. They hydrate with the skeleton and fill in on the client.
  5. Add a `loading.tsx` to each route (re-exporting a matching skeleton) so navigation shows the layout while the segment loads.
  6. When a page needs a client component whose initial value comes from the database, pass a server-rendered slot wrapped in `<Suspense>` instead of awaiting the query in the page.
- **Commits** follow Conventional Commits: `feat(scope):`, `fix(scope):`, `refactor:`, `docs:`, `style:`, `chore:`. Keep one logical change per commit.
- **Never push.** Always commit locally only. Do not run `git push`, and do not create or push tags, unless the user explicitly asks you to push in that same message. Let the user push.
- **Versioning:** bump `version` in `package.json` and add a matching top entry to `CHANGELOG.md` for every release. The footer reads the version from `package.json`.

## Database changes

1. Add a new numbered file in `supabase/` (for example `07_feature.sql`). Never edit an earlier file to change behavior that has already shipped.
2. Make the file re-runnable: `create ... if not exists`, `create or replace`, `drop policy if exists` before `create policy`.
3. Grant execute on new functions explicitly, and revoke from `public` first. Table grants must include `authenticated` (see `04_storage_and_grants.sql`).
4. Document the file in `README.md` under the database run order.

## Verifying a change

```bash
npx tsc --noEmit
npm run lint
npm run build
```

All three must pass before committing. For auth or database changes, also test with a real session in a browser. The type checker cannot see RLS or grant problems.

## Known pitfalls

- `permission denied for table` means a missing **table grant**, not an RLS problem. RLS problems return empty results silently.
- Silent no-op updates: an update that matches no rows (for example blocked by RLS) returns no error. Select the row back when the result matters.
- hCaptcha tokens are single-use. Forward them to Supabase; do not also verify them on the server.
- Index and constraint expressions must be `IMMUTABLE`. Timestamp arithmetic with intervals is not. Store `ends_at` instead.
- On Supabase, `pgcrypto` lives in the `extensions` schema. Qualify `extensions.digest(...)` and include `extensions` in a function's `search_path`.
- Next.js: `middleware` is now `proxy.ts`. Cache Components are disabled in `next.config.ts`.
- **Session checks use `getClaims()`, not `getUser()`.** With asymmetric signing keys the JWT is verified locally, so navigation does not call the Auth server. Only call `getUser()` from Server Actions, where refreshed cookies can actually be written.
- **Do not prefetch protected links.** Nav and list links set `prefetch={false}` so a burst of parallel RSC requests does not race on refresh-token rotation and log the user out.
- **Slow pages usually mean a missing index.** RLS helper queries run per row; every column those helpers filter by needs an index (see `07_performance.sql`).
- **Hydration safety:** never call `Date.now()`, `toLocaleString()` or `Intl.supportedValuesOf()` during render (the ICU lists differ between Node and browsers; use a static list such as `src/lib/booking/timezones.ts`). Use `<LocalTime>` (`src/components/ui/local-time.tsx`) for timestamps and `useNow()` (`src/lib/hooks/use-now.ts`) for upcoming/expired checks. Inline theme bootstrapping lives in `public/theme-init.js` and is loaded with a plain `<script src>` in the root layout (not `next/script`, whose `beforeInteractive` inline loader carries a CSP nonce that browsers strip before hydration).
- **Workspace shell:** `(app)/layout.tsx` does the server auth check once and renders the persistent client `WorkspaceShell`. Workspace route pages are thin markers (return `null` with `metadata`). Navigate with the shell's `useWorkspace().navigate()` (uses `history.pushState`) instead of `<Link>` or the Next router; the shell parses the URL and swaps client views. Do not add server data fetches to `(app)` pages again.
- **Query keys** live in `src/lib/query/keys.ts` (`["channels"]`, `["channel", id]`, `["paper", id]`, `["messages", id]`, `["requests", id]`, `["invites", id]`, `["bookings", id]`, `["slots", hostId, duration]`, `["users", search]`, ...). Query functions/hooks are in `src/lib/query/channels.ts` and `src/lib/query/workspace.ts`. Sidebar channel items call `prefetchChannel` on hover/focus.
- **Realtime patches, never refetches:** `src/lib/realtime/subscribe.ts` is the raw handler hook; `src/lib/realtime/workspace-realtime.ts` patches query caches with `setQueryData` (dedupe by id). Do not call `invalidateQueries` or `router.refresh()` from realtime handlers (the dashboard aggregate is the one deliberate debounce exception). No `revalidatePath` in server actions.
- **Optimistic mutations:** use `useMutation` with `onMutate`/`onError`/`onSuccess`/`onSettled`: cancel the key, snapshot previous cache, patch optimistic data, roll back the snapshot in `onError`, reconcile the server row in `onSuccess`. Simple writes use the browser client (RLS enforced); keep booking, timetable scanning, version publish and role changes on server actions.
- **Client components get the user id from the server as a prop**, not from browser `getClaims()`, which can return null during a token refresh and show false "sign in again" errors.
- **Network errors are connectivity, not credentials:** `fetch failed`/status 0/timeout in auth actions maps to "Could not reach the … service. Check your internet connection and try again." Server-side Supabase fetch is bounded by a 20s timeout in `src/lib/supabase/server.ts`.
- **Auth error messages** are mapped by `error.code` (`invalid_credentials`, `email_not_confirmed`, `captcha_failed`, `over_request_rate_limit`), not by string matching alone. Unknown errors get a neutral message; never blame the password for a CAPTCHA or rate-limit failure.
- **CSP:** a strict nonce-based Content Security Policy is built in `src/proxy.ts`. Do not add `'unsafe-inline'` or `'unsafe-eval'` to `script-src`; styles deliberately use `'self' 'unsafe-inline'` **without a nonce** (a nonce in `style-src` disables `'unsafe-inline'` and breaks the dev overlay and hCaptcha). Use `<Script>` for third-party scripts, and avoid inline `<script>` tags or `dangerouslySetInnerHTML`. Any new external origin (API, iframe, image host) must be added to the matching directive in `buildCsp`. Pages must stay dynamic (`await connection()`) so Next.js can attach the nonce.
