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
| Lambda function `ideaboard-dev-assistant` | Answers assistant questions with Claude on Bedrock (2-minute timeout); started only by the API |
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

1. In Google Cloud Console, create an OAuth client (type *Web application*).
2. Add this authorized redirect URI: `https://<authDomain>/oauth2/idpresponse`, where `authDomain` comes from `pulumi stack output authDomain`.
3. Configure it on the stack and deploy:
   ```bash
   cd infra
   export PULUMI_BACKEND_URL="s3://ideaboard-pulumi-state-476474658599?region=us-west-2"
   pulumi config set ideaboard:googleClientId <client-id> --stack dev
   pulumi config set --secret ideaboard:googleClientSecret <client-secret> --stack dev
   cd .. && scripts/deploy.sh up
   ```

## Making someone a platform admin

```bash
aws cognito-idp admin-add-user-to-group --user-pool-id <userPoolId> --username <email> --group-name platform-admins
```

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

## The AI assistant (Claude on Amazon Bedrock)

- **Model access:** Anthropic models must be enabled once per AWS account, by the account owner: Bedrock console › Model access › Anthropic (a short use-case form). Until then questions end with "The assistant could not answer just now", and the assistant's log shows an access error.
- **Model:** `ideaboard:aiModel` in `infra/Pulumi.<stage>.yaml` (default `anthropic.claude-haiku-5-5`), with `ideaboard:aiFallbackModel` (default `anthropic.claude-sonnet-5-5`) used when the model declines a request. `ideaboard:aiDailyQuestions` sets the per-person daily limit (default 50). Change them with `pulumi config set` and redeploy.
- **Cost:** every question's token use is logged by the `assistant` Lambda (`"Answered"` lines with `usage`) and stored with the question for 30 days.

