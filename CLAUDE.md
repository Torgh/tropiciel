# Tropiciel

Personal job-search board (Poland; portal scans are IT, offers from screenshots / links can be any field). Next.js 16 app (`app/`, `components/`) + Bun MCP server (`mcp/server.ts`)
sharing one data folder (`TROPICIEL_HOME`, see `lib/server/store.ts`). UI and tool output are in Polish.
Formerly JobDeck: `JOBDECK_HOME`, `~/.jobdeck` and the old localStorage keys are still read (`dataDirFrom`), so keep them.

- Model: `lib/types.ts`. Board logic (dedupe key, filters, todos, ordering): `lib/jobs.ts`. Salaries: `lib/salary.ts`.
- Portals: `lib/server/sources.ts` (Just Join IT, No Fluff Jobs APIs, Bulldogjob list page; opt-in: LinkedIn guest
  search, Remotive and Himalayas – Remotive's terms: link back, at most a few requests a day).
  Pracuj.pl / theprotocol.it / OLX block automated requests (OLX: CloudFront 403): their offers come from the user's
  screenshots (Claude reads them → `add_jobs`, link optional → `searchLink`) or e-mail alerts. Saved e-mails (.eml,
  alerts or employer replies) → `read_email` (`lib/server/email.ts`, MIME parser, no mailbox access). No
  remote-controlled browser clicking through portals, also not in the user's logged-in session. Pasted links: `add_job_links` → `offerFromLink`
  (LinkedIn guest job page or JSON-LD JobPosting; never fetches `BLOCKED_HOSTS`). Do not add scrapers that work
  around a portal's blocking.
- Scan + merge: `lib/server/ingest.ts`. Every source + phrase has its own cursor (`db.scanCursors`), moved only by a
  search that succeeded. Filtered-out offers go to `skipped.json` (`/skipped`, `list_skipped`) and are tried again on the
  next scan. Target companies (`profile.targetCompanies`): Greenhouse / Lever / Ashby public APIs = source `careers`. Every write goes through `updateDb` / `updateProfile` (cross-process lock).
- UI: `components/App.tsx` (views, onboarding) with the shared header `Nav.tsx` → `Today.tsx` (start screen: todos with
  actions, best new offers, side stats), `Inbox.tsx` (list + detail, keyboard) and `Pipeline.tsx` (stage list or
  kanban); `JobDetail.tsx` (tabs Dopasowanie / Oferta / Firma / Aplikacja) is shared. Icons: `Icon` in `ui.tsx`, no
  emoji in the UI chrome. Data hook with polling + undo: `components/api.ts`.
- Application history (`job.events`, `logEvents` in `lib/server/jobOps.ts`): e-mail events move cards; status
  changes made on the board are recorded too. Tailored docs (`job.documents`) are Markdown (`lib/markdown.ts`),
  rendered in `components/Markdown.tsx`, `/print` (A4 → PDF) and `lib/server/docx.ts`.
- CV check: `lib/cvCheck.ts` (pure, no model): page estimate for the print CSS `.sheet.doc-cv` (change both together), figures missing
  from the user's CV, keywords (`job.keywords` from Claude + skill tags). Shown in `CvCheckBox.tsx`, `/compare`, and returned to Claude on save.
- Planned dates: `lib/steps.ts` (`nextStep` = the nearest, `moreSteps` = later ones; change them only through `setSteps` / `addStep`).
  Events carry their own time: `logEvents` dates the status change by the message, not by when it was logged.
- The scheduled run may happen several times a day: packages and the plan come from the first good one, later ones only tell
  about `hotOffers()` (new, published within 2 days, rated 75+).
- The view and the open offer live in the address (`components/useBoardNav.ts`); `Inbox` and `Pipeline` are controlled by it.
- `dayPlan()` in `lib/plan.ts` is the one order of the day: the start screen shows its first entry, the next three and the rest behind a button.
- `stageLead()` in `lib/stage.ts` decides the one main action on an offer's card at each stage.
- `sendQueue()` in `lib/jobs.ts` = "Wyślij dziś". Moving a card to applied freezes its documents in `job.sent`.
  Fields the user edits in place (`NextStep`, `Notes`, `ContactBox`) keep only a draft while typing: Claude may change the
  card meanwhile, and a stale copy must not overwrite it.
- Windows autostart and the daily run: `scripts/windows/install.ps1` → `skan.cmd` → `scripts/morning.ts` →
  `lib/server/morning.ts`. Its Claude run is opt-in and reads strangers' text unattended: `MORNING_TOOLS` must never include
  a tool that sends, fetches an address from an offer, or deletes.
- `/send` (`components/SendPage.tsx`, `lib/send.ts`): one application on one screen; the user fills in and sends the form, the page only
  copies and records. The LinkedIn people search is a link the user opens, never fetched.
- "Dopasuj CV" on the board: `lib/server/tailor.ts` (in-memory queue, one at a time) → `runClaude` in `lib/server/claude.ts`, shared with the
  morning run. The same rule holds for `TAILOR_TOOLS` and `REVISE_TOOLS` ("Popraw CV", which keeps `job.previousCv`). Its route takes only requests from the board (`fromBoard`).
- `lib/server/alive.ts` asks portals whether offers are still up; "gone" needs a clear answer (status, 404, redirect to the
  list), never a refusal or an unknown page.
- Pay ("na rękę"): `lib/pay.ts` – yearly rules in `PL_2026` (update every January, with sources), user's B2B
  settings in `profile.pay`.
- Market page (`/insights`): numbers from `lib/insights.ts` (pure, tested), charts in `components/Market.tsx`
  (HTML/CSS; palette validated for light + dark, see `.viz-root` in globals.css).
- Stale offers: `staleness()` in `lib/jobs.ts` from `firstPublishedAt` / `refreshCount` (kept by `ingest`).
  Funnel stats: `computeFunnel()` in `lib/insights.ts`.
- Company research (`save_company_research`) is stored per `companyKey()` in `db.companies`.
- Follow-ups: `lib/followup.ts` (when due, max 2 reminders, gender-neutral PL/EN template; `follow_up` event).
  Interview prep is doc kind `prep`. Negotiation figures: `negotiation()` in `lib/insights.ts` (+ `job.offered`).
  Learning plan from Claude (`save_learning_plan`) in `db.learningPlan`, shown on `/insights`.
- `proxy.ts` → `lib/localRequest.ts`: every page and route answers only requests addressed to localhost, and changes only from
  the board's own pages. A new route needs nothing more; one that costs the user something also uses `fromBoard`.
- A link that came with an offer or from the user is fetched only with `fetchPage` (`lib/server/publicPage.ts`): public addresses only, every
  redirect checked. `fetchText` is for the fixed addresses of portals. An offer by an id from outside: `jobIn(db, id)`, never `db.jobs[id]`.
- CI: `.github/workflows/ci.yml` runs the same steps as `bun run check` on every PR and push to main (Bun pinned
  to the local version), the tests on Windows, dependency review and links; `codeql.yml` scans the code. Changes to documents
  only skip the rest. Actions are pinned to a commit SHA (the repo requires it); Dependabot weekly.
  `.githooks` (set by `bun install`) stop secrets from `.env.local`. PRs target `main`; GitHub deletes the branch after merge. The repo is
  public; ruleset `protect-main` (as in TripDeck): `main` only via PR with the CI and CodeQL checks green, no force-push or
  deletion (admins may bypass only in a PR). Job names are required checks: rename one only together with the ruleset.
- `updateDb` / `updateProfile` keep earlier versions in `kopie/` (`snapshot` in `lib/server/store.ts`, `bun run restore`).
- `bun run check` before committing. Personal data (CV, offers) never goes into the repo.
