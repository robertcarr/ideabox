# Deploying Ideaboard

Only the **dev** stage exists so far, and it may only deploy to AWS account **`476474658599`** in **`us-west-2`** (ARCHITECTURE.md, decision D5 in [MVP_PLAN.md](MVP_PLAN.md)).

That rule is enforced in three places:
1. Every script in `scripts/` calls `require_account` (`scripts/lib/aws_guard.sh`) before doing anything, and stops if the credentials are for any other account.
2. The Pulumi program checks the caller's account against `ideaboard_infra/guard.py` before defining a single resource.
3. The dev stack's AWS provider is pinned with `aws:allowedAccountIds` in `infra/Pulumi.dev.yaml`.

## What gets created

| Resource | Notes |
|---|---|
| KMS key `alias/ideaboard-dev` | Rotating; encrypts the table, logs and Lambda environment |
| DynamoDB table `ideaboard-dev` | Single table with GSI1, GSI2 and TTL; on-demand; point-in-time recovery |
| Cognito user pool, web client, managed-login domain and branding, `platform-admins` group | Email sign-in; PKCE client; Google sign-in once configured; the sign-in pages' style is code (see *Sign-in page style*) |
| Lambda layer `ideaboard-dev-core` and function `ideaboard-dev-api` | Python 3.12, arm64, X-Ray tracing, JSON logs; the API |
| Lambda function `ideaboard-dev-assistant` | Answers assistant questions with the configured model, Amazon Ergo 1.0 on Bedrock for now (2-minute timeout); started only by the API |
| API Gateway HTTP API | `GET /health` is public; every other route (`/me`, `/dashboard`, ideas, items, moves, assistant questions) needs a Cognito JWT; CORS for the app and `localhost:5173`; throttling; access logs. The route list is `ROUTES` in `infra/ideaboard_infra/api.py` |
| Amplify app `ideaboard-dev-web`, branch `dev` | SPA hosting with security headers (HSTS, CSP, no framing) |

Pulumi state lives in an S3 bucket in the same account (`ideaboard-pulumi-state-476474658599`), with secrets encrypted by `alias/ideaboard-pulumi-secrets`.

## Prerequisites

- AWS CLI v2, Pulumi CLI, `uv`, Node 22+, `zip`
- Credentials for account `476474658599` (the **ideabox-dev** account in the organization). Two profiles are set up in `~/.aws/config`:

  | Profile | How it signs in | Use |
  |---|---|---|
  | `ideabox-dev` | IAM Identity Center (`ideabox` session), permission set `AWSAdministratorAccess` | Everyday |
  | `ideabox-dev-via-nradmin` | `nradmin` access keys assume `OrganizationAccountAccessRole` | Break-glass, when SSO is unavailable |

  ```bash
  aws sso login --sso-session ideabox      # opens the browser
  export AWS_PROFILE=ideabox-dev
  ```

## First deployment

```bash
scripts/bootstrap_state.sh     # once: state bucket + secrets key (only creates what is missing)
scripts/deploy.sh              # build the backend and preview; changes nothing
scripts/deploy.sh up           # apply, then smoke-test GET /health
scripts/deploy_frontend.sh     # build the SPA and publish it to Amplify
```

The scripts set `PULUMI_BACKEND_URL` only for their own process, so a `pulumi login` you use for other projects is not changed.

## Google sign-in

**Enabled on dev since 2026-12-10**: Google Cloud project `ideabox-517316`, OAuth client `202310758758-svvn8q4q70nidq69qvdgmoasplcj0ugo.apps.googleusercontent.com`, consent screen in *Testing* (only listed test users can sign in with Google until it is published).

Google signs people in and returns them to Cognito, so Google only knows the Cognito domain (`authDomain`, from `pulumi stack output authDomain`):

| Google Cloud Console field | Value (dev) |
|---|---|
| Client type | Web application |
| Authorized JavaScript origin | `https://ideaboard-dev-658599.auth.us-west-2.amazoncognito.com` |
| Authorized redirect URI | `https://ideaboard-dev-658599.auth.us-west-2.amazoncognito.com/oauth2/idpresponse` (exact: https, no trailing slash) |
| Scopes | `openid`, `userinfo.email`, `userinfo.profile` (non-sensitive) |
| Authorized domain | `amazoncognito.com` |

Cognito maps Google's email, name, picture (the avatar) and id (`infra/ideaboard_infra/auth.py`). The app's own callback addresses are registered with Cognito, not Google.

To configure a stack, give it the client ID, and the secret without it passing through a terminal history or chat (Pulumi prompts, or reads stdin), then deploy:

```bash
source scripts/lib/aws_guard.sh && source scripts/lib/pulumi_env.sh && require_account dev && use_ideaboard_pulumi_backend
cd infra
pulumi config set ideaboard:googleClientId <client-id> --stack dev
pulumi config set --secret ideaboard:googleClientSecret --stack dev     # prompts, hidden
# or from Google's downloaded JSON:
#   python3 -c 'import json,sys; sys.stdout.write(json.load(open(sys.argv[1]))["web"]["client_secret"])' FILE \
#     | pulumi config set --secret ideaboard:googleClientSecret --stack dev
cd .. && scripts/deploy.sh preview && scripts/deploy.sh up
```

The secret is stored in `infra/Pulumi.dev.yaml` only as KMS-encrypted ciphertext (`alias/ideaboard-pulumi-secrets`). **Production** has its own Cognito domain, so it needs its own redirect URI (or its own client); publishing the consent screen out of *Testing* needs a privacy policy, terms, and ideally a custom auth domain.

## Plans and AI allowances

Plans live in `backend/src/ideaboard_core/plans.py` (`PLANS`, `TRIAL_DAYS`); change the numbers there and deploy.

| Plan | AI questions | Price shown |
|---|---|---|
| Free | 30 a month, up to 5 a day | free |
| Pro | 600 a month, up to 50 a day | US$12 a month or US$120 a year |
| Trial | Pro, for 7 days from the first sign-in, no card | |

`ideaboard:aiDailyQuestions` (default 50) caps every plan's day on top of that. People see their plan and use under *Plan & usage* in the account menu, and Home shows how many questions are left. **Online payment is not built yet** (Stripe, M5): until then, set someone's plan by hand:

```bash
AWS_PROFILE=ideabox-dev scripts/set_plan.sh show  person@example.com
AWS_PROFILE=ideabox-dev scripts/set_plan.sh pro   person@example.com   # or: free, trial (back to the trial rule)
AWS_PROFILE=ideabox-dev scripts/set_plan.sh founding person@example.com  # a founding spot (counted)
AWS_PROFILE=ideabox-dev scripts/set_plan.sh founding-count               # spots left
```

**Founding members:** the first 100 subscribers (`FOUNDING_SEATS` in `backend/src/ideaboard_core/plans.py`) get *Founding Pro*: Pro's allowances at half price (US$6 a month, US$60 a year) for as long as they stay subscribed. A spot is counted together with the plan change, so the count never passes the limit or counts anyone twice, and it is not given back if they leave. The homepage shows the real number left (public `GET /founding`) and hides the offer once all are taken.

## Payments (Stripe)

People pay on Stripe's hosted checkout from *Plan & usage* (`POST /billing/checkout`), and manage or cancel on Stripe's billing page (`POST /billing/portal`). Stripe's webhook (`POST /billing/webhook`, public but signature-checked) is the only thing that changes a paid plan: an active subscription puts them on Pro or Founding Pro, a cancelled or unpaid one moves them to Free. Code: `backend/src/ideaboard_core/billing.py`.

Setting up a stage's Stripe account (dev uses **test mode**):

1. Deploy once, so the empty secrets `ideaboard-<stage>/stripe-secret-key` and `ideaboard-<stage>/stripe-webhook-secret` exist.
2. Put the Stripe secret key in its secret:
   ```bash
   read -rs -p "Stripe secret key: " KEY && echo && \
     AWS_PROFILE=ideabox-dev aws secretsmanager put-secret-value --region us-west-2 \
       --secret-id ideaboard-dev/stripe-secret-key --secret-string "$KEY" && unset KEY
   ```
3. Make the products, prices, webhook endpoint and portal settings (safe to run again; refuses live keys without `--live`; stores the webhook signing secret itself):
   ```bash
   cd backend && AWS_PROFILE=ideabox-dev uv run python ../scripts/stripe_setup.py
   ```
4. The API reads the keys when a Lambda instance starts: after step 2 or 3, deploy again (or wait for new instances).

Prices come from `PLANS` in `plans.py`, under lookup keys `floatyard_<plan>_<interval>`; change an amount there and run step 3 again. Test cards: `4242 4242 4242 4242`, any future date and CVC.

## The admin area (/admin)

Members of the `platform-admins` Cognito group see **Admin** in the account menu, which opens `/admin`:
- **Overview:** sign-ups, ARR (list prices), paid vs. free, sign-ins, active people, model calls and tokens, errors, support messages, plan mix and widgets in use.
- **Backend:** alerts, API and Lambda performance, DynamoDB, email (SES), recent error lines, and requests per route.
- **People:** every account with its plan and usage. Give or remove comped Pro, turn sign-in off or on (signs them out everywhere; an open session can last up to an hour), and add or remove admins.
- **Support:** messages sent with the feedback button.

It is served by its own `admin` Lambda (`backend/functions/admin`). Only that function may scan the table, manage users in Cognito and read CloudWatch, and it checks the group on every request.

Where the numbers come from:
- **Active people and AI tokens per day:** counted from the deploy that added them on (`usage_stats.py`).
- **Sign-ins:** Cognito's own CloudWatch metrics.
- **People, plans, revenue and widgets:** a scan of the table, cached for 5 minutes. Fine while the table is small.

Adding an admin (they must have signed in once; they see the change after signing in again):

```bash
AWS_PROFILE=ideabox-dev scripts/set_admin.sh add someone@example.com
IDEABOARD_STAGE=prod AWS_PROFILE=ideabox-prod scripts/set_admin.sh add someone@example.com
scripts/set_admin.sh list     # remove: scripts/set_admin.sh remove EMAIL
```

## Analytics (Google Tag Manager)

The site loads Google Tag Manager when the stack has a container id: `ideaboard:gtmId` (prod: `GTM-5WJ9J93W`; dev has none, so dev traffic is not counted). `scripts/deploy_frontend.sh` builds it into the site as `VITE_GTM_ID`. The same setting adds GTM's and Google's tag hosts to the site's CSP. To change it, update `infra/Pulumi.<stage>.yaml`, then deploy the infrastructure and then the frontend.

The site pushes these events to the data layer (`frontend/src/lib/analytics.ts`):

| Event | When | Data |
|---|---|---|
| `page_view` | Homepage, Home or an idea desk shown | `page_path` (`/`, `/app/home`, `/app/idea`), `page_title`, `page_location` (campaign tags kept, sign-in codes removed) |
| `sign_in_start` | A sign-in or sign-up button pressed | `cta_location` (`google` or `email`) |
| `login` | Back from sign-in | none |
| `sign_up` | A new account was set up (once per account; the API says when) | none |
| `begin_checkout`, `purchase` | Stripe checkout started, and paid | GA4 `ecommerce` (USD list price, `item_id` such as `pro_month`) |

No names, emails, user ids or idea content are sent. The admin area never loads GTM.

What to set up in Tag Manager:
- **Google tag (GA4), trigger Initialization – All Pages.** Set the configuration parameter `send_page_view` to `false`, so the site's own `page_view` events are the only page views.
- **GA4 Event tag `page_view`.** Trigger: Custom Event `page_view`. Parameters `page_location`, `page_path` and `page_title` from Data Layer Variables.
- **GA4 Event tags for `sign_up`, `login`, `sign_in_start`, `begin_checkout` and `purchase`.** Use a Custom Event trigger with the same name. For checkout and purchase, tick "Send Ecommerce data" (Data Layer).
- **Google Ads (optional).** Add conversion tags on `sign_up` and `purchase`, or import those GA4 key events into Google Ads.

Use Google's built-in tag types only: the CSP blocks "Custom HTML" tags and third-party scripts that are not Google's.

## Checks that run without AWS

There is no hosted CI (decision D9). Run the checks locally before committing:

```bash
scripts/check.sh              # frontend, backend and infrastructure: lint, types, tests, builds
scripts/check.sh backend      # or just one part: frontend | backend | infra
```

The infrastructure tests use Pulumi's mock runtime, so no AWS credentials are needed.

## Sign-in page style

The sign-in pages are Cognito **managed login** (domain `managed_login_version = 2`; needs the Essentials feature plan, which the pool has).
Their style is code: `infra/ideaboard_infra/login_branding/`.

- Colours follow `frontend/src/theme/tokens.ts` (keep the two in step). The logo shows the product name (`ideaboard:appName`); the favicon is `frontend/public/favicon.svg`.
- `cognito_default_settings.json` is Cognito's own full default style, read back with `aws cognito-idp describe-managed-login-branding-by-client --return-merged-resources`. Changes are overrides on it, and an override for a key it lacks fails the build, because Cognito silently ignores unknown keys.
- Cognito rules: logos at most 4:1 wide, at most 2 MB per request. Changing the style replaces it (delete first), so the pages show Cognito's default look for a second or two during a deploy.

## The AI assistant

The assistant's model comes from one of three providers, chosen with `ideaboard:aiProvider` (and `ideaboard:aiModel` for a model other than the provider's default):

| Provider | `aiProvider` | Default models | Needs |
|---|---|---|---|
| Any Bedrock model, through the Converse API | `bedrock-converse` (default) | `us.amazon.ergo-1.0` (Amazon Ergo 1.0, US inference profile), no fallback | Nothing for Amazon models. The assistant may call only the configured model (`converse_resources` in `infra/ideaboard_infra/api.py`). The model must support tool use |
| Claude on Amazon Bedrock | `bedrock` | `anthropic.claude-haiku-5-5`, fallback `anthropic.claude-sonnet-5-5` | Anthropic models enabled in Bedrock for the account (Bedrock console › Model access; AWS may review the account first) |
| Anthropic's API | `anthropic` | `claude-haiku-5-5`, fallback `claude-sonnet-5-5` | An API key from the Anthropic Console, stored in Secrets Manager (below) |

Switch, then deploy (`deploy.sh preview`, then `up`):

```bash
cd infra
PULUMI_BACKEND_URL=s3://ideaboard-pulumi-state-476474658599 pulumi config set ideaboard:aiProvider anthropic --stack dev   # or bedrock, once Claude is enabled
```

With `bedrock-converse`, Claude-only features are dropped: prompt caching hints, effort and the refusal fallback (`backend/src/ideaboard_core/ai_converse.py`).

**The Anthropic API key** lives only in the secret `ideaboard-dev/anthropic-api-key` (created empty by the stack, encrypted with the stage key, readable only by the assistant Lambda). Put it in yourself, so it never passes through code, chat, config or Pulumi state:

```bash
read -rs -p "Anthropic API key: " KEY && echo && \
  AWS_PROFILE=ideabox-dev aws secretsmanager put-secret-value --region us-west-2 \
    --secret-id ideaboard-dev/anthropic-api-key --secret-string "$KEY" && unset KEY
```

The assistant reads it when a Lambda instance starts; after replacing a key, the next new instance picks it up (or redeploy).

- **Models:** `ideaboard:aiModel` and `ideaboard:aiFallbackModel` override the provider's defaults (use that provider's names). The fallback answers when the model declines a request.
- **Daily limit:** `ideaboard:aiDailyQuestions` (default 50 per person).
- **Leader prompt** (the coach persona every request starts from): `scripts/set_leader_prompt.sh show | set FILE | reset`. It is stored in the table and applies from the next question; no deploy. The default is in `backend/src/ideaboard_core/ai_prompts.py`.
- **Personal prompts:** each person writes their own in *AI coach settings* (account menu, or *Personalize your coach* on Home). It is added after the leader prompt and the app's rules, and cannot override the rules.
- **Cost:** every question's token use is logged by the `assistant` Lambda (`"Answered"` lines with `usage`) and stored with the question for 30 days.
- **Troubleshooting:** `AWS_PROFILE=ideabox-dev aws logs tail /aws/lambda/ideaboard-dev-assistant --since 30m --region us-west-2`.
