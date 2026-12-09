# Deploying Ideaboard

Only the **dev** stage exists so far, and it may only deploy to AWS account **`476474658599`** in **`us-west-2`** (ARCHITECTURE.md, decision D5 in [MVP_PLAN.md](MVP_PLAN.md)).

That rule is enforced in three places:
1. Every script in `scripts/` calls `require_account` (`scripts/lib/aws_guard.sh`) before doing anything, and stops if the credentials are for any other account.
2. The Pulumi program checks the caller's account against `ideaboard_infra/guard.py` before defining a single resource.
3. The dev stack's AWS provider is pinned with `aws:allowedAccountIds` in `infra/Pulumi.dev.yaml`.

## What gets created (M0)

| Resource | Notes |
|---|---|
| KMS key `alias/ideaboard-dev` | Rotating; encrypts the table, logs and Lambda environment |
| DynamoDB table `ideaboard-dev` | Single table with GSI1, GSI2 and TTL; on-demand; point-in-time recovery |
| Cognito user pool, web client, hosted-UI domain, `platform-admins` group | Email sign-in; PKCE client; Google sign-in once configured |
| Lambda layer `ideaboard-dev-core` and function `ideaboard-dev-api` | Python 3.12, arm64, X-Ray tracing, JSON logs |
| API Gateway HTTP API | `GET /health` (public), `GET /me` (Cognito JWT); CORS for the app and `localhost:5173`; throttling; access logs |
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
