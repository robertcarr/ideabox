# Status: where things stand and how to pick up

Last updated: **2026-12-16**. `main` is deployed to dev, same code (2026-12-16), including the Project plan card (a Gantt chart with SVAR React Gantt). It has: link cards read their page for a picture and an AI summary; Settings (account menu) with Quick questions and AI coach tabs, and people's own quick questions on cards. Also in `main`: Floatyard name, Claude Haiku 5.5 on Anthropic's API, and the desk assistant bar on the model (desk and item questions checked on dev 2026-12-16).
Update this page whenever a milestone moves or something is deployed.

**2026-12-17:** prod has Google Tag Manager analytics (`GTM-5WJ9J93W`; GA4 `G-TS8TTNXT5G` collecting), now on `main` ([DEPLOY.md](DEPLOY.md), *Analytics*). The admin area is merged to `main` but not yet deployed.

## In one paragraph

The Desk prototype became a deployed app on the dev AWS account.
Ideas and desk items are saved on the server once someone signs in (M1), the sign-in pages are branded, ideas have a description and priority, desk cards roll up to their essentials and can be colored, there is a Sketch item for drawings and simple diagrams, the desk can snap items to its grid, and Home's assistant answers questions with Amazon Ergo 1.0 on Bedrock for now (D12; Claude once AWS enables it), the first slice of M4.
The deployed assistant has answered a test question with Ergo (2026-12-10). Nobody has signed in on dev yet: that check is the next thing to do.

Also on dev and `main` as of 2026-12-10: Google sign-in; a target date per idea with a color-changing countdown; Goal steps with checkboxes; Free and Pro plans with AI allowances and a 7-day Pro trial; a Pricing section on the homepage; desk items named and renamed from their title bar (kinds with a title edit it; sticky notes, images and reminders get an optional `name`); a faint build label in the top bar.

## Milestones

| Milestone | State |
|---|---|
| M0 Foundations | Deployed, Google sign-in included (2026-12-10; consent screen in Testing, so only listed test users can use it) |
| M1 Ideas and desk on the server | Deployed. Open: a signed-in check on dev; e2e for dragging images into and out of file folders |
| M2 Files, images, links | Not started. Folder files still live in the browser (IndexedDB); images are stored inside items (350 KB cap per item) |
| M3 Accounts, sharing, live updates | Not started |
| M4 AI | First slice deployed (Home assistant on Claude). Next: suggestions, desk assistant and item analysis on Claude |
| M5 Subscriptions | Started: Free and Pro plans with AI allowances, a 7-day Pro trial, Plan & usage screen, `scripts/set_plan.sh` ([DEPLOY.md](DEPLOY.md), *Plans and AI allowances*). Open: payment (Stripe) |
| M6 Admin | Built and on `main` (2026-12-17), not deployed: /admin with Overview, Backend, People and Support tabs ([DEPLOY.md](DEPLOY.md), *The admin area*). Admin: carrenator@gmail.com, once added with `scripts/set_admin.sh` |
| M7 Launch | Not started |

Details and checklists: [MVP_PLAN.md](MVP_PLAN.md) section 13, *Progress*. Decisions D1–D12 are in its *Decisions* table.

## Waiting on the user

1. **Claude, when wanted:** the assistant runs on Amazon Ergo for now (D12). AWS is reviewing the account before enabling Anthropic models on Bedrock (as of 2026-12-10); once approved, set `ideaboard:aiProvider` to `bedrock` and deploy. Or use Anthropic's API (key command in [DEPLOY.md](DEPLOY.md), *The AI assistant*).
2. **Sign in on dev** (https://dev.dfrrn4m9hdfjd.amplifyapp.com) and check: the *Demo: Solar backpack* idea appears; edits, description, priority and rolling up survive a reload; deleting an idea works.
3. **Ask Home's assistant a real question** (e.g. "What's due this week?"). If it fails, read the assistant's log (below).
4. Delete `~/Downloads/ideabox_google_oath_secrets.json` (already in Pulumi config, encrypted).
5. Optionally put your own account on Pro: `AWS_PROFILE=ideabox-dev scripts/set_plan.sh pro EMAIL`.
6. Choose a web search provider for the research tools (`SEARCH_PROVIDER`, placeholder `none` for now; see [AGENTS.md](AGENTS.md)).
7. Try **Continue with Google** on dev with an account listed as a test user in the Google consent screen ([DEPLOY.md](DEPLOY.md), *Google sign-in*).

## Environment

| What | Value |
|---|---|
| AWS account (dev only, D5) | `476474658599`, region `us-west-2`. Every script, the Pulumi program and the provider refuse any other account |
| AWS profile | `ideabox-dev` (SSO session `ideabox`; run `aws sso login --sso-session ideabox` when expired). Break-glass: `ideabox-dev-via-nradmin` |
| Prod account | `895130880733` (`ideabox_prod`), profile `ideabox-prod`. **Deployed 2026-12-16** (from `main`): https://floatyard.net (www redirects), API `https://co8wiavoi2.execute-api.us-west-2.amazonaws.com`, Amplify app `d22abnhve5gp79`, sign-in at `auth.floatyard.net` (Cognito custom domain; `ideaboard-prod-880733.auth.us-west-2.amazoncognito.com` still works); Google redirect URI `https://auth.floatyard.net/oauth2/idpresponse`. Claude Haiku 5.5 (same Anthropic key as dev). New-account emails to info@nullrabbit.com from notifications@floatyard.net (SES, sandbox; both identities verified). Payments **live** (restricted key `rk_live_…`; products, prices, webhook and portal made 2026-12-16; key permissions checked, no real payment yet). Deploy with `IDEABOARD_STAGE=prod AWS_PROFILE=ideabox-prod scripts/deploy.sh` (preview first) |
| Payments | Stripe **test mode** on dev: products, prices (`floatyard_<plan>_<interval>`), webhook and portal made by `scripts/stripe_setup.py`; keys in `ideaboard-dev/stripe-*` secrets. Checked end to end on 2026-12-16 ([DEPLOY.md](DEPLOY.md), *Payments*) |
| Other AWS profiles on this machine | Belong to other projects. Do not use or probe them |
| App | https://dev.dfrrn4m9hdfjd.amplifyapp.com (Amplify app `dfrrn4m9hdfjd`, branch `dev`) |
| API | https://w5b4ovdj23.execute-api.us-west-2.amazonaws.com |
| Cognito | pool `us-west-2_recZISA9V`, client `1r7hutlv4g0l2l2er4agdo88nm`, domain `ideaboard-dev-658599.auth.us-west-2.amazoncognito.com` (managed login v2) |
| DynamoDB | table `ideaboard-dev` |
| Lambdas | `ideaboard-dev-api`, `ideaboard-dev-assistant` (`mcp` is built, not deployed) |
| Logs | CloudWatch `/aws/lambda/ideaboard-dev-api`, `/aws/lambda/ideaboard-dev-assistant`, `/aws/apigateway/ideaboard-dev-http` |
| Pulumi | stack `dev`; state `s3://ideaboard-pulumi-state-476474658599`; secrets `alias/ideaboard-pulumi-secrets`. Scripts set `PULUMI_BACKEND_URL` themselves |
| AI | Provider `anthropic` (set 2026-12-16): Claude Haiku 5.5 on Anthropic's API, Sonnet 5.5 as fallback, key in `ideaboard-dev/anthropic-api-key`. Alternatives: `bedrock-converse` (Amazon Ergo 1.0) or `bedrock` (`ideaboard:aiProvider`); 50 questions per person per day. Anthropic API key secret `ideaboard-dev/anthropic-api-key`. Leader prompt: `scripts/set_leader_prompt.sh` |
| Product name | **Floatyard** (renamed from Ideaboard on 2026-12-16), a setting everywhere (D6): `VITE_APP_NAME`, `APP_NAME`, `ideaboard:appName`. Internal names (repo, `ideaboard_core`, AWS resources such as `ideaboard-dev`, Pulumi keys `ideaboard:*`, browser storage `ideaboard:v1:*`) stay as they are: renaming them would replace live resources or lose saved data |

## How to resume

```bash
aws sso login --sso-session ideabox                      # if the session expired
cd frontend && npm install && npm run dev                 # local app, data in the browser: http://localhost:5173
scripts/check.sh                                          # lint, types, tests, builds (frontend, backend, infra)
CHROMIUM_PATH=/usr/bin/chromium scripts/check.sh e2e      # browser drag tests (Playwright)
AWS_PROFILE=ideabox-dev scripts/deploy.sh preview         # what a deploy would change
AWS_PROFILE=ideabox-dev scripts/deploy.sh up --yes        # deploy backend and infrastructure
AWS_PROFILE=ideabox-dev scripts/deploy_frontend.sh        # build and publish the frontend
```

Working agreements (from the user):
- Deploy only to the dev account, and only after showing `deploy.sh preview` and getting an OK.
- No GitHub Actions: checks run locally with `scripts/check.sh` (D9).
- Work on a branch, then merge to `main` and push when asked. Merged branches still present locally (safe to delete): `m1/server-desk`, `m4/claude-assistant`, `mvp/m0-foundation`, `feature/*` merged into `main`.
- The AI only suggests; it never changes a desk directly (D3).

Reading the assistant's log after a failed question:

```bash
AWS_PROFILE=ideabox-dev aws logs tail /aws/lambda/ideaboard-dev-assistant --since 30m --region us-west-2
```

## Known risks and loose ends

- **Bedrock permission not yet proven.** The assistant calls Bedrock's Messages endpoint (`bedrock-mantle`), allowed by `bedrock-mantle:CreateInference` on `arn:aws:bedrock-mantle:us-west-2:476474658599:*` (`infra/ideaboard_infra/api.py`). The action name comes from AWS's policy list; the resource pattern is a best guess. An `AccessDenied` in the assistant's log means widening the resource.
- **Refusal fallback on Bedrock.** The Anthropic SDK's `BetaRefusalFallbackMiddleware` retries a declined question on the fallback model and sends a beta header by default. If Bedrock rejects that header, remove the middleware in `make_client` (`backend/src/ideaboard_core/assistant.py`).
- **Not tried with real users:** sign-in, the demo idea, saving and conflicts on dev have only been tested automatically.
- **Folder files** are stored in the browser that added them, even when signed in, until M2. **Images** larger than about 350 KB are refused by the server until M2.
- **Bundle size** is about 1.3 MB (not code-split yet).
- **The Amplify preview diff** (custom headers) shows on every deploy and is cosmetic.

## Desk placement

- **Toolbar gutter:** no item is placed left of `desk.toolbarGutter` (84 px), so the toolbar floating over the desk's left edge never hides a handle. Items saved further left are shown at the gutter and saved there when next moved (`clampToDesk` in `frontend/src/hooks/useDesk.ts`).
- **Resizing:** drag a card's right edge, or focus that edge and use Left/Right (Shift for bigger steps, Home to reset); "Reset width" is in the ⋯ menu. Saved as the item's `width` (160 to 1200 px; on the grid when snapping). Long to-dos also wrap now instead of being cut off.
- **Snap to grid:** the grid button at the bottom of the desk toolbar. When on, dragging, arrow keys (one grid square, four with Shift) and new items line up with the desk's dots. Remembered per browser (`ideaboard:v1:gridSnap`); turning it on does not move existing items.

## Product feedback

People send feedback with the round button at the bottom right (rating, topic, note). It is stored in the table under `FEEDBACK#<YYYY-MM>` (newest last), with the sender's user id, the page (home or idea) and the app version. Until the admin area exists (M6), read a month with `FeedbackStore(table).list_month("2026-12")` (`backend/src/ideaboard_core/feedback_store.py`) or a DynamoDB query on that partition. Locally (no backend) it is kept in the browser under `ideaboard:v1:feedback`.

## Next steps, in order

Offered and not yet requested: wire the otter logo set (`feature/logos`, in `main`) into the favicon, headers, Cognito and an OG card; Stripe payments (rest of M5); a Home "due soon" list.

1. Finish the M1 and M4 checks above with the user.
2. M4: done on dev: suggestions, the desk assistant bar and item questions all use the model when signed in (signed out, the rule-based stand-ins in `frontend/src/lib/assistant.ts` and `analyze.ts` answer). Per-item analysis (the sparkle button) already uses the model when signed in (`about` on `POST /assistant/questions`); signed out it keeps the stand-in (`analyze.ts`).
3. M2: files and images in S3 (presigned uploads), our own link snapshots.
4. M3: sharing, invites, live updates (WebSockets), which also allows streaming AI answers.

## Where things are

| Area | Start here |
|---|---|
| Product spec | `CLAUDE.md`, `ARCHITECTURE.md` (the user's documents) |
| Plan, milestones, decisions | [MVP_PLAN.md](MVP_PLAN.md) |
| Deploying, settings, sign-in style, AI settings | [DEPLOY.md](DEPLOY.md) |
| Adding widgets and AI tools (plugins), MCP | [PLUGINS.md](PLUGINS.md) |
| Other design directions | [POSSIBILITIES.md](POSSIBILITIES.md) |
| Running costs, pricing, profitability (estimate, 2026-12-10) | [COSTS_AND_PRICING.md](COSTS_AND_PRICING.md) |
| Agent tasks: the assistant doing things (proposal) | [AGENTS.md](AGENTS.md) |
| Frontend | `frontend/README.md`; data layer `src/lib/dataApi.ts` (local) and `src/lib/remoteApi.ts` (API) |
| Backend | `backend/src/ideaboard_core/`: `desk_store.py` (data), `items.py` (validation), `assistant.py` (Claude loop), `assistant_store.py`, `onboarding.py` (demo idea), `plugins/`; Lambdas in `backend/functions/` |
| Infrastructure | `infra/ideaboard_infra/` (Pulumi, Python); routes in `api.py` |
