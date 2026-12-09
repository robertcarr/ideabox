# Ideaboard

A place to collect, organize and work on ideas, with an AI assistant that can read and suggest.
Each idea gets its own tab with a free-form **desk** (notes, sticky notes, to-dos, goals, reminders, spreadsheets, links, folders, images), and **Home** shows what needs attention across all of them.

"Ideaboard" is a working name: the public name is a setting ([docs/DEPLOY.md](docs/DEPLOY.md)).

**Current state and how to pick up: [docs/STATUS.md](docs/STATUS.md).**

| Part | Stack | Docs |
|---|---|---|
| `frontend/` | React 19, TypeScript, MUI, Vite | [frontend/README.md](frontend/README.md) |
| `backend/` | Python 3.12 Lambdas, shared `ideaboard_core` layer, DynamoDB, Claude on Amazon Bedrock | [docs/PLUGINS.md](docs/PLUGINS.md) |
| `infra/` | Pulumi (Python): Cognito, API Gateway, Lambda, DynamoDB, KMS, Amplify | [docs/DEPLOY.md](docs/DEPLOY.md) |
| `scripts/` | `check.sh` (all checks), `deploy.sh`, `deploy_frontend.sh`, `build_backend.sh` | [docs/DEPLOY.md](docs/DEPLOY.md) |

Product spec: [CLAUDE.md](CLAUDE.md) and [ARCHITECTURE.md](ARCHITECTURE.md). Plan and decisions: [docs/MVP_PLAN.md](docs/MVP_PLAN.md).

```bash
cd frontend && npm install && npm run dev   # the app on its own, data in the browser
scripts/check.sh                            # lint, types, tests and builds for everything
```
