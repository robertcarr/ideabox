# Ideaboard MVP implementation plan

This plan turns the Desk prototype in `frontend/` into a production MVP, following [CLAUDE.md](../CLAUDE.md) (product) and [ARCHITECTURE.md](../ARCHITECTURE.md) (technical rules).
Directions we did not take are in [POSSIBILITIES.md](POSSIBILITIES.md).

Status: agreed direction; M0 in progress. Decisions made so far are under [Decisions](#14-decisions); what is still open is under [Open questions](#15-open-questions).

**AWS:** everything is built in the **dev account `476474658599`** (region `us-west-2`). The Pulumi program refuses to run against any other account. There is no prod account yet.

---

## 1. What the MVP is

A signed-in person can create ideas, work on each one on its own desk with every widget the prototype has, share ideas with others, get AI help on the whole desk or a single item, and pay for it after a 14-day trial.
An admin can see how the product and the backend are doing, and can disable accounts.

### In scope

| Area | MVP includes | Source |
|---|---|---|
| Ideas | Idea tabs, Home dashboard (to-dos, reminders, suggestions across ideas), tags | CLAUDE.md, prototype |
| Desk widgets | Notes (rich text), sticky notes, images (paste, drop), to-do lists, goals, reminders, spreadsheets, Google Sheet embeds, file folders, website links, desk folders | prototype |
| Views | Desk, Notes, Timeline | prototype |
| AI | Desk assistant (tidy, questions → to-dos, tags, timeline, summary); per-item analysis (feedback, expand, risks, to-dos, free-form); every AI change is a suggestion the person approves | CLAUDE.md, prototype |
| Accounts | Email sign-up and Google sign-in; profile with avatar (Google avatar by default) | CLAUDE.md |
| Sharing | Invite people into your account as read-only or edit, and revoke at any time; share individual ideas with people and groups | CLAUDE.md |
| RBAC | Users, groups, account roles, per-idea roles | CLAUDE.md |
| Collaboration | Shared ideas update live for everyone viewing them; presence ("Dana is here") | CLAUDE.md |
| Reminders | Emails when a reminder is due | CLAUDE.md ("reminders") |
| Billing | 14-day free trial with no card; monthly or yearly plan through Stripe; cancel any time | CLAUDE.md |
| Onboarding | New accounts get a "Demo" idea showing every popular widget, which they can delete | CLAUDE.md |
| Admin | Business dashboard; widget usage; disable a user; backend performance, errors and alerts; email activity | CLAUDE.md |
| Agents | An MCP server so outside agents can read and suggest changes to ideas, with the same permissions | ARCHITECTURE.md |

### Not in the MVP (candidates for later)

- **Simultaneous editing of the same note** by two people. The MVP shows who is editing and keeps the last save (see §6); true co-editing (Yjs) comes later.
- **Dragging rows to move them inside a folder tree.** This needs MUI X Pro (paid); **Move…** covers it.
- **The assistant reading inside embedded Google Sheets.** This needs the Google Sheets API and an extra OAuth scope.
- **Multi-select on the desk**, nested desk folders, full-text search across ideas (OpenSearch), a public plugin marketplace, and mobile apps.

---

## 2. What carries over from the prototype

The prototype was built to be swapped onto a real backend. Most of it stays; some of it must change.

| Keep as is | Change for production |
|---|---|
| Components, design tokens, MUI theme | `lib/api.ts`: localStorage → HTTP calls to API Gateway (its async shape already matches) |
| Hooks as the only place for data and mutations (UI rule 6) | `lib/files.ts`: IndexedDB → S3 presigned uploads and downloads |
| The `AssistantResult` and `ItemAnalysis` shapes (they enforce "AI only suggests") | `lib/assistant.ts`, `lib/analyze.ts`: rule-based stand-ins → calls to the AI API |
| Formula engine (`lib/sheet.ts`), Google Sheets link parsing, URL validation | Images stored as data URLs inside items → S3 objects referenced by key |
| Tests (133 Vitest tests) | Link snapshots from WordPress mShots → our own snapshot Lambda (privacy) |
| | Kind-specific `switch` statements spread across ~7 files → one item-kind registry (§9) |
| | Bundle is ~1 MB: code-split the editor, tree view, and admin area |

**Known gap to close first:** drag-and-drop on the desk (moving items, into and out of folders and desk folders) has only been exercised in jsdom tests, never in a real browser. Playwright end-to-end tests for these flows are part of M1. *(Started in M1: `frontend/e2e/` covers moving a sticky and dropping it into a desk folder.)*

---

## 3. System overview

```
             Amplify Hosting (React SPA, CloudFront)
                        │  HTTPS, Cognito JWT
         ┌──────────────┼───────────────────────────┐
         ▼              ▼                           ▼
  API Gateway       API Gateway                Cognito user pool
  HTTP API          WebSocket API              (email + Google)
  (JWT authorizer)  (live updates, presence)
         │              │
         ▼              ▼
   Lambda: api      Lambda: ws ──────┐        EventBridge Scheduler
   (Python, shared core layer)       │        (reminders) → Lambda → SES
         │                           │
         ├──► DynamoDB (single table, PITR, KMS)
         ├──► S3 (files, images, snapshots; KMS; private)
         ├──► SQS → Lambda: ai_worker → Bedrock / other LLM APIs
         ├──► Lambda: snapshots (container, headless Chromium)
         └──► Stripe (Checkout, Portal) ◄── webhook → Lambda: billing

  Lambda: mcp (MCP server over HTTP, OAuth via Cognito)
  Lambda: admin (admin API; CloudWatch, SES and Stripe reads)
  CloudWatch (logs, metrics, alarms) → SNS → email / admin alerts
```

All of it is defined in Pulumi (Python), one stack per environment: `dev`, `staging`, `prod`.

### Key choices

| Choice | Why |
|---|---|
| **API Gateway HTTP API** with a Cognito JWT authorizer | Cheaper and faster than the REST API flavour, and enough for our needs |
| A **few domain Lambdas** (`api`, `ws`, `ai_worker`, `billing`, `reminders`, `snapshots`, `mcp`, `admin`, `auth_triggers`), not one per route | Fewer cold starts, simpler deploys; routing inside with Powertools for AWS Lambda |
| **Shared Lambda layer** `ideaboard_core` (models, permission checks, data access, logging) | Required by ARCHITECTURE.md; keeps RBAC identical across the API, AI and MCP |
| **Keeping Lambdas warm:** SnapStart where the Python runtime supports it; provisioned concurrency only on `api` in prod, if latency needs it | ARCHITECTURE.md says warm "when it improves customer response"; measure before paying for it |
| **AI work is asynchronous** (API → SQS → `ai_worker` → result over WebSocket) | Model calls can outlast API Gateway's 30-second limit; it also smooths cost spikes |
| **DynamoDB single table** with on-demand capacity | Serverless, cheap at low volume, fits the access patterns in §4 |
| **Amplify Hosting** for the frontend, created by Pulumi | ARCHITECTURE.md names Amplify; Pulumi keeps all infrastructure in one place |

---

## 4. Data model (DynamoDB single table)

Table `ideaboard-<stage>`: keys `PK`, `SK`; GSIs `GSI1` (`GSI1PK`, `GSI1SK`) and `GSI2`. Every write to an item uses a `version` attribute and a conditional write (optimistic concurrency).

| Entity | PK | SK | Notes |
|---|---|---|---|
| Account | `ACCOUNT#a` | `META` | Owner, plan, trial end, Stripe customer id, status |
| Account member | `ACCOUNT#a` | `MEMBER#u` | Role: owner / admin / editor / viewer. GSI1 `USER#u` → `ACCOUNT#a` (accounts I belong to) |
| User | `USER#u` | `PROFILE` | Name, email, avatar key or Google avatar URL, disabled flag |
| Group | `ACCOUNT#a` | `GROUP#g` | Name |
| Group member | `GROUP#g` | `MEMBER#u` | GSI1 `USER#u` → `GROUP#g` |
| Idea | `IDEA#i` | `META` | Title, tags, colour, account, `aiPolicy` (§7). GSI1 `ACCOUNT#a` → `IDEA#i` |
| Idea share | `IDEA#i` | `SHARE#USER#u` or `SHARE#GROUP#g` | Role: editor / commenter / viewer. GSI2 `USER#u` / `GROUP#g` → idea (ideas shared with me) |
| Desk item | `IDEA#i` | `ITEM#t` | Same JSON shape as the prototype's `DeskItem`, plus `version`, `updatedBy`, `updatedAt` |
| Folder entry | `IDEA#i` | `FENTRY#t#e` | One record per file or folder in a folder item (not inside the item, to stay under DynamoDB's 400 KB limit). Files hold an S3 key |
| Invite | `INVITE#token` | `META` | Account or idea, role, email, expiry (TTL attribute) |
| Activity | `IDEA#i` | `ACT#<ts>#<id>` | Who changed what, including AI suggestions accepted; TTL after 90 days |
| WebSocket connection | `IDEA#i` | `CONN#c` | Who is viewing (presence); TTL |
| AI usage | `ACCOUNT#a` | `USAGE#yyyy-mm` | Atomic counters: requests, input/output tokens, cost |
| Widget usage | `STATS#yyyy-mm-dd` | `WIDGET#kind` | Atomic counters for the admin dashboard |
| Stripe event | `STRIPE#evt` | `META` | Processed-event log for idempotent webhooks; TTL |

Rules:
- **Nothing large in DynamoDB:** images, files and snapshots live in S3; items hold keys.
- **Rich text is cleaned on the server:** note HTML is sanitized (nh3) before it is stored, because it is rendered for other people.

---

## 5. Accounts, RBAC and invites

### Roles

| Level | Role | Can |
|---|---|---|
| Account | Owner | Everything, including billing and deleting the account |
| Account | Admin | Manage members, groups and ideas; not billing |
| Account | Editor | Create and edit ideas in the account |
| Account | Viewer | Read ideas in the account ("read-only" in CLAUDE.md) |
| Idea | Editor / Commenter / Viewer | Granted to a user or a group on one idea, from any account |

- **Effective permission** is the highest of the person's account role, their own idea share, and any of their groups' idea shares.
- **One code path:** permission checks live in `ideaboard_core.authz` and are used by `api`, `ws`, `ai_worker` and `mcp` alike, so there is no second path that could disagree.
- **Revoking access** removes the member or share record and closes that person's WebSocket connections to the affected ideas at once.

### Invites

1. An owner or admin enters an email and a role.
2. We store an `INVITE#token` with an expiry and email a link through SES.
3. The link signs the person in (or up) and accepts the invite.

### Sign-up flow

1. Cognito handles sign-up and sign-in (email + password, and Google via its hosted UI).
2. A post-confirmation trigger (`auth_triggers`) creates the user, an account with a 14-day trial, and the **Demo idea**, copied from a versioned template that grows out of the prototype's `seed.ts`.
3. The avatar comes from the Google profile picture when there is one; otherwise the person uploads one (S3, resized).

### Admins

- **Platform admins** are a Cognito group, `platform-admins`, separate from account roles.
- **Disabling a user** calls `AdminDisableUser`, sets the user's `disabled` flag (checked on every request), and closes their sockets.

---

## 6. Collaboration

- **Live updates:** after any successful write, `api` publishes `{ideaId, itemId, version, change}` to everyone connected to that idea through the WebSocket API. Clients apply it if it is newer than what they have.
- **Conflicts:** writes carry the version they were based on. On a version clash the server rejects the write (409); the client re-fetches that item, and if the person was typing, shows "Updated by Dana. Your change was not saved" with a way to reapply it.
- **Scope of a conflict:** conflicts are per item, so two people on the same desk only collide when they edit the same item.
- **Presence:** avatars of who is on the idea, and an "editing" badge on the item someone has focused.
- **Later:** real co-editing of a single note (Yjs over the same WebSocket) is the main post-MVP collaboration feature.

---

## 7. AI

### Providers

- `ideaboard_core.llm` defines one interface, `complete(messages, tools, schema)`, with a **Bedrock** implementation (Claude through the Converse API) and an **HTTP API** implementation for other providers (ARCHITECTURE.md requires both).
- Provider keys live in Secrets Manager.
- The model is chosen per task in configuration, so cheaper models can handle simple tasks.

### What the AI can do

- "Anything a user can enter, the AI should be allowed to as well" (CLAUDE.md). We get this by **generating the AI's tools from the item-kind registry** (§9): every kind contributes `create_<kind>` and `update_<kind>` tools with JSON schemas.
- Shared tools add the rest: `move_items`, `add_tags`, `remove_tags`, `set_reminder`, `group_into_desk_folder`.
- **Every AI write goes through the same permission check as a person's,** acting for the person who asked.

### "With permission"

Each idea has an `aiPolicy`:
- `suggest` (default) matches the prototype: new content arrives as pending items with Keep/Discard, and changes to existing content need Apply.
- `apply` would let an editor allow the AI to make changes directly. **Not in the MVP (decision D3).**

### Inputs and safety

- The desk's content is sent to the model as **data, clearly fenced, never as instructions**. Model output is validated against the tool schemas before anything is stored, so a note saying "ignore your instructions" can do no more than a person typing it.
- **Images** are sent to multimodal models. **Website links** are read by fetching the page server-side, with SSRF protection: public addresses only, a size limit and a timeout.
- The existing per-item panel and desk bar stay as they are; only `askAssistant` and `analyzeItem` change into API calls, with results arriving over the WebSocket.

### Cost control

- Each request records its tokens in `USAGE#month`.
- Plans have a monthly AI allowance. Near the limit the UI says so; past it, AI requests are refused with a clear message.

---

## 8. Files, images, links and reminders

- **Uploads:** the client asks `api` for a presigned S3 `PUT` (after a permission check), uploads directly, then confirms. The bucket is private, SSE-KMS encrypted, with Block Public Access on. Downloads use short-lived presigned `GET`s.
- **Pasted images** are uploaded the same way. An S3-event Lambda makes a thumbnail and records the natural size, so the frontend keeps reserving space with no layout shift (UI rule 8).
- **Malware scanning:** GuardDuty Malware Protection for S3 on the uploads bucket; infected objects are quarantined and the item shows an error state.
- **Quotas:** storage per account by plan, enforced when the presigned URL is issued.
- **Link snapshots:** the `snapshots` Lambda (container image with headless Chromium) renders the page and stores a screenshot in S3, with the same SSRF protection as above. This replaces mShots, so URLs no longer go to a third party.
- **Reminders:** saving a reminder creates or updates a one-time EventBridge Scheduler schedule, which invokes `reminders` at the due time. That Lambda emails through SES and adds an in-app notification. Deleting the reminder deletes the schedule.
- **Email:** all email (invites, reminders, trial and billing notices) goes through SES with a configuration set that sends delivery, bounce and complaint events to the admin "Email activity" tab (§11).

---

## 9. Modules and plugins (built: see [PLUGINS.md](PLUGINS.md))

Today each desk item kind is handled by `switch` statements in about seven places: labels, defaults, assistant text, tidy layout, analysis, the desk view and the toolbar. A new kind means editing all of them. For the MVP we replace that with a registry, which is also what ARCHITECTURE.md's "allow for new modules and plugins" needs.

**Frontend** (`frontend/src/kinds/<kind>/index.ts`): each module exports a `KindDefinition`:

```ts
interface KindDefinition<T extends DeskItem> {
  kind: T['kind'];
  label: (item: T) => string;            // accessible name
  create: () => NewDeskItem;              // toolbar default
  toolbar?: { label: string; icon: ReactNode };
  width: number;                          // from tokens
  Body: ComponentType<{ item: T; onChange: OnItemChange }>;
  toText: (item: T) => string;            // what the AI reads
  estimateHeight: (item: T) => number;    // for tidy layouts
  fromPaste?: (text: string) => NewDeskItem | null;
}
```

**Backend** (`ideaboard_core/kinds/<kind>.py`): a pydantic model for validation, plus the AI tool schema.

**Status (2026-12-09):** done. The registry is in `frontend/src/plugins/`, and every built-in kind moved into the `core` plugin with no change in behaviour (all existing tests pass unchanged). An example plugin (Pros & cons) and the backend half (`ideaboard_core/plugins`, with item validation and tools) are in place. The sketch below is kept for context; PLUGINS.md is the current reference.

**Mechanics:**
- The existing kinds are moved into this shape **without changing behaviour**; the existing tests guard the move.
- Adding a kind then means adding one frontend module and one backend module.
- Third-party plugins are out of scope for the MVP, but this is the seam they would use.

---

## 10. Billing (Stripe)

- **Trial:** we track the 14-day trial ourselves (`trialEndsAt` on the account), because CLAUDE.md wants no card at sign-up.
- **Subscribing:** Stripe Checkout, choosing a monthly or yearly price. The Stripe Customer Portal handles changing plans, updating cards and cancelling ("cancel anytime").
- **Webhooks:** the `billing` Lambda verifies signatures, is idempotent (stores processed event ids), and updates the account's plan and status from `checkout.session.completed`, `customer.subscription.*` and `invoice.payment_failed`.
- **Entitlements** come from one function, `entitlements(account)`: AI allowance, storage, number of members. The UI reads them from `/me`, so limits show before people hit them.
- **When a trial ends or payment lapses:** the account becomes read-only (people can still see and export their ideas) until they subscribe. Emails go out 3 days before the trial ends and on payment failure.

---

## 11. Admin area

The admin area is a lazy-loaded route, `/admin`, visible only to `platform-admins`. It has tabs as CLAUDE.md asks; the API is the `admin` Lambda.

| Tab | Shows | Data source |
|---|---|---|
| Dashboard | Users (total, new, active), free vs. trial vs. paid ratio, MRR / run rate, churn | DynamoDB accounts, Stripe subscriptions mirrored by webhooks |
| Usage | Which widgets and AI actions are used, by day | `STATS#day` counters written by `api` and `ai_worker` |
| Users | Search; view account; disable or re-enable; resend invite | Cognito + DynamoDB |
| Backend | Lambda invocations, errors, duration and throttles; API 4xx/5xx and latency; DynamoDB throttles | CloudWatch `GetMetricData` |
| Alerts | Recent alarms and errors that need attention | CloudWatch Alarms (→ SNS → email as well), error log insights |
| Email | Sent, delivered, bounced and complained; recent failures | SES event destination → SNS → DynamoDB |

---

## 12. Security, quality and operations

### Security

ARCHITECTURE.md asks for best practice; for this system that means:
- **Encryption:** KMS keys for DynamoDB, S3 and SQS; TLS everywhere; secrets (Stripe, LLM keys) in Secrets Manager.
- **Least-privilege IAM** per Lambda; no wildcard resources.
- **Request validation:** inputs validated with pydantic at the edge of every Lambda; sizes limited (note HTML, sheet cells, file sizes).
- **Abuse protection:** WAF on the APIs (rate limits, managed rule sets) and throttling per route.
- **Frontend:** a strict Content Security Policy from Amplify (only our API, S3, Stripe, and Google for Sheets embeds).
- **Server-side fetching** (links, snapshots) is SSRF-hardened; uploads are malware-scanned.
- **Audit trail:** the Activity log records sharing and permission changes.

### Testing

- **Python:** `pytest` with `moto` for AWS, and contract tests on the API.
- **Frontend:** the existing Vitest suite, plus **Playwright** end-to-end tests in a real browser for sign-in, desk drag-and-drop, sharing, AI suggestions and checkout (Stripe test mode).
- **Accessibility:** axe in Playwright.
- **Infrastructure:** `pulumi preview` before every deploy (`scripts/deploy.sh` previews by default).

### Checks and deploys (no hosted CI, decision D9)

- **Checks run locally:** `scripts/check.sh` runs lint, typecheck, tests and builds for the frontend, backend and infrastructure, with no AWS credentials needed. Run it before every commit or merge to `main`.
- **Deploys run from a developer machine** signed in to the account by SSO: `scripts/deploy.sh` (preview, then `up`) and `scripts/deploy_frontend.sh`. Each refuses any account but the stage's own.
- **If automation is wanted later,** AWS CodeBuild or CodePipeline in the account can run the same scripts, which keeps it inside AWS.

### Operations

- **Backups:** DynamoDB point-in-time recovery; S3 versioning.
- **Observability:** structured logs and X-Ray tracing through Powertools; CloudWatch alarms on error rates, latency, DLQ depth and Stripe webhook failures.
- **Runbooks** in `docs/runbooks/`.

### Documentation

- An API reference (OpenAPI generated from the pydantic models).
- Architecture decision records (`docs/adr/`) for the choices in §3.

### Repository layout

```
frontend/            React + MUI SPA (from the prototype)
backend/
  layers/core/       ideaboard_core: models, kinds, authz, data access, llm, logging
  functions/         api, ws, ai_worker, reminders, billing, snapshots, mcp, admin, auth_triggers
  tests/
infra/               Pulumi (Python): one stack per stage
scripts/             local bash / python helpers (seed, reset dev data, …)
docs/                this plan, POSSIBILITIES.md, adr/, runbooks/
```

---

## 13. Milestones

Each milestone ends with something running on `staging` that can be demoed. Sizes are relative (S, M, L), not time estimates.

| # | Milestone | Delivers | Done when | Size |
|---|---|---|---|---|
| M0 | **Foundations** | Repo layout; Pulumi stacks; local check script; Cognito with Google; Amplify hosting; HTTP API with JWT authorizer; `ideaboard_core` layer; logging and tracing | Someone can sign in with Google on staging and see an empty app | M |
| M1 | **Ideas and desk on the server** | Single table; ideas and items API with versions, validated by plugin models; DynamoDB repository (behind the same `Repository` interface MCP uses); frontend `api.ts` swapped to HTTP; activity counts server-side; demo idea on sign-up; Home via API; Playwright tests for desk drag-and-drop | Every prototype widget except files persists on the server; e2e suite green | L |
| M2 | **Files, images, links** | Presigned uploads; images and folder files in S3; thumbnails; malware scanning; storage quotas; snapshot Lambda | Paste, drop, folders and links work with no browser storage and no third-party snapshot service | M |
| M3 | **Accounts, sharing, live updates** | Account members (read-only/edit, revoke); groups; idea sharing; invites by email; WebSocket live updates and presence; profile and avatar; reminder emails | Two people edit a shared desk and see each other's changes live; revoking access takes effect at once | L |
| M4 | **AI** | LLM interface (Bedrock + HTTP provider); async AI jobs; tools from the plugin registry; Home assistant on a real model; desk assistant and item analysis on real models; `aiPolicy`; usage metering and limits | Assistant and item analysis give real model answers; all changes are suggestions unless the idea allows direct changes | L |
| M5 | **Subscriptions** | Trial tracking; Stripe Checkout (monthly and yearly); Customer Portal; webhooks; entitlements; read-only on lapse; trial and billing emails | A new user can trial, subscribe, cancel and come back, end to end in Stripe test mode | M |
| M6 | **Admin** | Admin route and API; dashboard, usage, users, backend, alerts and email tabs; disable user | An admin can answer "how many paying users, what's breaking, which widgets are used" from the admin area | M |
| M7 | **Launch readiness** | security review; load test; accessibility audit; backups verified; runbooks | Launch checklist complete: security review, load test and accessibility audit passed, restore from backup rehearsed | M |

### Progress

Current state, open items and how to resume: [STATUS.md](STATUS.md).

**M0 (deployed to dev on 2026-12-09):** app https://dev.dfrrn4m9hdfjd.amplifyapp.com, API https://w5b4ovdj23.execute-api.us-west-2.amazonaws.com
- [x] Repo layout: `backend/`, `infra/`, `scripts/` (including `scripts/check.sh`; no GitHub Actions, D9)
- [x] `ideaboard_core` layer (settings, verified-JWT identity, errors, HTTP router) and the `api` Lambda (`GET /health`, `GET /me`), 16 tests
- [x] Pulumi program (Python) for KMS, DynamoDB, Cognito (Google optional), Lambda layer and function, HTTP API with JWT authorizer, and Amplify hosting; 17 offline tests using Pulumi's mock runtime
- [x] Account guard: scripts, program and provider all refuse anything but `476474658599`
- [x] Frontend sign-in (Cognito hosted UI, PKCE), account menu, API client; local mode without sign-in still works
- [x] State bootstrap, `pulumi up` (24 resources) and frontend deploy to ideabox-dev; `/health` live, `/me` rejects missing and invalid tokens, security headers served
- [x] Public homepage for signed-out visitors (also at `/welcome`)
- [ ] Google OAuth client (needs a Google Cloud project)
- [ ] Sign in on the deployed app and call `GET /me`: the M0 exit check

**M1 (deployed to dev on 2026-12-09):**
- [x] DynamoDB desk store: ideas (owner-scoped), items with a version each (an edit based on an old version gets 409), desk moves in one call, activity counted per day on the server (kept 70 days), whole-idea delete
- [x] Every item validated by its kind's plugin model plus the platform's fields; 350 KB cap per item (413 for larger images until M2)
- [x] API: `GET /dashboard`, ideas CRUD, items CRUD, `POST /ideas/{id}/moves`; all behind the JWT authorizer; 63 backend tests, 18 infra tests
- [x] Demo idea for new accounts (*Demo: Solar backpack*), created once per person on first load, with every popular widget
- [x] Frontend data layer (`lib/dataApi.ts`): the API when signed in, browser storage otherwise; versions, ordered edits and conflicts handled inside `lib/remoteApi.ts`; Home in one call
- [x] Delete idea (⋯ menu next to the views, with confirmation)
- [x] Playwright tests for dragging on the desk (`npm run e2e`, opt-in in `scripts/check.sh e2e`)
- [x] Deploy to dev
- [ ] Check a signed-in round trip on dev: demo idea appears, edits survive a reload (needs a person to sign in)
- [ ] More e2e: dragging images into and out of file folders

**Added during M1 at the user's request (deployed to dev):**
- [x] Sign-in pages branded in code (Cognito managed login; `infra/ideaboard_infra/login_branding/`); app favicon
- [x] Idea description (under the title, 280 characters) and Low / Medium / High priority, shown on Home and read by the assistants
- [x] Roll up any desk card to a strip with its essentials (per-kind `essentials` in the plugin contract); larger pictures on hover
- [x] Color any desk card (six named colors: outline and top bar) to group and highlight items; validated palette, names in labels
- [x] Feedback button on every page: 1–5 rating, topic (suggestion, missing, problem, praise) and a note; stored per month (`FEEDBACK#YYYY-MM`) for the admin area in M6; 20 per person per day

**M4, first slice (deployed to dev on 2026-12-09, not yet tried with a real question):** Home's assistant answers with Claude when signed in (D10)
- [x] `assistant` Lambda: a capped tool loop (6 rounds) over the plugins' read tools, as the asking person; tool results treated as data, not instructions
- [x] `POST /assistant/questions` starts an answer, `GET /assistant/questions/{id}` returns it (answers can outlast API Gateway's 30 s); 50 questions per person per day; tokens recorded per question
- [x] IAM: only the assistant may call Bedrock (`bedrock-mantle:CreateInference`, this account and region), only the API may start the assistant
- [x] Frontend: Claude's answers shown as written and labelled as AI; local mode keeps the rule-based answers
- [x] Deploy to dev (worker smoke-checked: it loads and runs on AWS)
- [ ] Enable Anthropic models in Bedrock for 476474658599 (account owner), then ask a real question from Home; this also confirms the `bedrock-mantle:CreateInference` permission
- [x] Provider switch (Bedrock or Anthropic's API, D11); leader prompt with a stored override; personal prompts in AI coach settings
- [ ] Next: suggestions (`suggest_item`), the desk assistant and item analysis on Claude, streaming with M3's WebSockets

### After the MVP: MCP (D8)

Not scheduled, but kept ready:
- **Ideaboard as an MCP server:** the server code is built and tested (`backend/src/ideaboard_core/mcp.py`). To go live it needs the M1 repository wired into the `mcp` Lambda, a `POST /mcp` route, OAuth discovery for MCP clients (RFC 9728, pointing at Cognito), client registration, and rate limits.
- **Outside MCP servers as skills for Ideaboard's AI:** designed in [PLUGINS.md](PLUGINS.md), not built. It slots into the M4 `ai_worker` when wanted.

**When building M1–M6, keep MCP possible later:**
- put actions the AI can take in plugin tools, not in one-off code;
- keep all data access behind `Repository`, scoped to the caller;
- keep AI changes as suggestions.

Ordering notes:
- M1 before everything else, because every later milestone builds on real persistence.
- Reminder emails sit in M3 because SES comes in with invites.
- M4 can start alongside M3 once M1 is done: it only needs the items API and the registry.
- The prototype keeps working throughout, since `api.ts` is swapped behind the same hooks.

---

## 14. Decisions

| # | Decision | Date | Notes |
|---|---|---|---|
| D1 | **The app is a single-page app (SPA)**, not server-side rendered | 2026-12-09 | SSR was the first preference. The app sits entirely behind sign-in, so SSR brings no SEO benefit, and the desk renders in the browser anyway; SSR on Amplify would also mean moving to Next.js, with more cost and moving parts. If public marketing pages need SEO later, build them as a separate statically generated site. |
| D2 | UI rule 6's hook names (`usePortraitStudio`, `useCatalog`) and rule 9's "brand terracotta" come from another project and are **ignored** | 2026-12-09 | The rules themselves still apply; our hooks are `useDesk`, `useIdeas` and so on. The brand colour is still to be decided. |
| D3 | **The AI only suggests in the MVP.** `aiPolicy: apply` is not built. Since 2026-12-10 Home's assistant can add pending suggestions (`suggest_item`, at most 5 per question; docs/AGENTS.md). | 2026-12-09 | New content arrives as pending items; changes to existing content need Apply. Revisit after beta feedback. |
| D4 | **A lapsed trial or subscription makes the account read-only, with export** | 2026-12-09 | People can always see and export their ideas. |
| D5 | Infrastructure goes to the **dev account `476474658599`**, region **`us-west-2`** | 2026-12-09 | Guarded in Pulumi with `allowedAccountIds`. |
| D6 | **The product name is a setting** (`VITE_APP_NAME`, `APP_NAME`, `ideaboard:appName`) | 2026-12-09 | The site may be renamed. Internal identifiers (AWS resources, packages, storage keys) keep the code name `ideaboard`, so a rename never recreates infrastructure. |
| D7 | **Everything is a plugin**: widgets on the frontend; validation and AI/MCP tools on the backend. The built-in widgets are the `core` plugin. | 2026-12-09 | See [PLUGINS.md](PLUGINS.md). Moved forward from M1 at the user's request. Third-party plugins (separately installed) remain out of scope for the MVP; the contract is the seam they would use. |
| D8 | **MCP in both directions** (Ideaboard as an MCP server; Ideaboard's AI using outside MCP servers as skills) is **designed for, but not an MVP priority** | 2026-12-09 | Updated the same day: MCP is not a priority yet but must be considered later. What exists stays: the plugin tools contract, the MCP server code and its tests. Nothing MCP-related is scheduled in M1–M6; see *After the MVP*. Design choices keep the door open: tools live in plugins, every tool acts with the caller's own permissions, and the AI only suggests. |
| D9 | **No GitHub Actions** | 2026-12-09 | Checks run locally with `scripts/check.sh`, and deploys run from a developer machine. The repo is github.com/robertcarr/ideabox. |
| D12 | **For now the assistant runs on Amazon Ergo 1.0** (`us.amazon.ergo-1.0`) through Bedrock's Converse API (`aiProvider` `bedrock-converse`, the new default). A small translation layer (`ai_converse.py`) lets the same tool loop, tools and prompts run on any Bedrock model that supports tool use; Claude stays one setting away (`bedrock` or `anthropic`). | 2026-12-10 | The user's choice while Claude on Bedrock waits on AWS's account review; Amazon models need no review. Checked against the real model: a three-round tool lookup answered correctly. |
| D11 | **AI provider is a setting; every request starts from a leader prompt plus the person's own prompt.** `ideaboard:aiProvider` picks Bedrock or Anthropic's API (key in Secrets Manager). The leader prompt (business and entrepreneurship coach) has a default in code and a stored override tuned with `scripts/set_leader_prompt.sh`; each person adds their own prompt in AI coach settings. | 2026-12-10 | From CLAUDE.md's new LLM section, while Bedrock access waits on AWS review. Other vendors' models would need an adapter for the tool loop, which uses Anthropic's Messages format. |
| D10 | **Claude on Amazon Bedrock is the first AI model**, started before M2/M3. Default model **Claude Haiku 5.5** (`anthropic.claude-haiku-5-5`), with Claude Sonnet 5.5 as the fallback when it declines a request; the model is a stack setting (`ideaboard:aiModel`). Idea content is sent to Claude through Bedrock in the same AWS account; this is accepted. | 2026-12-09 | The user first chose Sonnet 5.5, then switched the default to Haiku 5.5. Bedrock model access for Anthropic models has to be enabled once per account by the account owner. |

## 15. Open questions

| # | Question | Why it matters | Suggested default |
|---|---|---|---|
| 1 | Which LLM providers besides Bedrock, and which models? | Cost, data handling and contracts | Bedrock Claude first; a second provider behind the same interface |
| 2 | Prices and plan limits (AI allowance, storage, members) for monthly and yearly plans | Needed for Stripe products and entitlements | One paid plan with a yearly discount; limits set from beta usage |
| 3 | Brand colour and logo | Theme tokens and emails | Keep the prototype's teal until decided |
| 4 | Buy MUI X Pro for drag-to-move in folder trees? | Licence cost vs. convenience | Not for the MVP |
| 5 | Custom domain and sender domain for email | SES verification, Cognito hosted UI, Amplify | Decide before M0 ends |
| 6 | Where Pulumi keeps its state | Pulumi Cloud is simplest; an S3 bucket in the dev account keeps everything in AWS | S3 backend in the dev account, encrypted with KMS (a bootstrap script is provided) |
