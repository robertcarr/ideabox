# Running costs, pricing and profitability

A rough estimate of what Ideaboard costs to run per user, what it could charge, and whether it can be profitable.
Written **2026-12-10**. Prices change: check the sources before relying on a number.

**In short:** each subscriber costs very little to serve, so it can be profitable. At $12 a month, a typical user costs about $0.90 to $1.80 to serve, a gross margin of about 85 to 92%. What decides profit is finding paying users and keeping them, not what the servers cost.

## Costs per active user per month

### The AI (the only cost that grows meaningfully with use)

| Model | Input / output, per million tokens | Per question* | Typical user (100 questions) | Heaviest user (50 a day, about 1,500) |
|---|---|---|---|---|
| **Amazon Ergo 1.0** (live on dev since 2026-12-10, D12) | $1.00 / $3.00 | ~$0.010 | ~$1.05 | ~$16 |
| Claude Haiku 5.5 | $0.10 / $0.50 | ~$0.001 | ~$0.12 | ~$1.80 |
| Claude Sonnet 5.5 | $2.00 / $10.00 | ~$0.024 | ~$2.40 | ~$36 |

\* Assumes a real desk of about 8,000 input tokens and 800 output tokens per question.
Measured on the small demo desk: a Home question used about 1,600 in and 870 out (three lookups); an item question about 870 in and 590 out (one).
Ergo's output count includes its reasoning, which is why short answers still come to several hundred tokens.

How to recompute: cost per question = input tokens × input price + output tokens × output price.
For example, Ergo: 8,000 × $1.00 / 1M + 800 × $3.00 / 1M ≈ $0.0104.

### Everything else

| Item | Rough cost per active user per month |
|---|---|
| Lambda, API Gateway, DynamoDB, CloudWatch logs (about 2,000 requests) | under $0.05 |
| Sign-in (Cognito) | free for the first 10,000 monthly active users, then about $0.015 each (depends on the tier; branded sign-in pages may need Essentials) |
| Reminder and coaching emails (SES) | $0.10 per 1,000 emails: negligible |
| Files and images in S3 (after M2) | a few cents |
| Card fees (Stripe: about 2.9% + 30¢, plus about 0.7% for Billing) | about $0.73 on a $12 monthly payment (6%); about $4.70 on a $120 yearly one (3.9%) |

### Fixed costs

- **Per environment (dev, prod), about $10 to $30 a month:** encryption key ($1), the API key secret ($0.40), Amplify hosting, domain and DNS, monitoring and alarms.
- **The real fixed costs are not servers:** founder time, marketing, support, accounting, and legal (terms of service and a privacy policy, since the app stores people's ideas and sends them to an AI model).

## What to charge

Comparable tools, from memory (check current prices):
- Notion, Miro, Milanote, ClickUp, Taskade: about $8 to $20 per user per month.
- ChatGPT Plus and Claude Pro: about $20.

What sets Ideaboard apart is the coach: the leader prompt, the personal prompt, and later reminders and coaching emails. Price on coaching rather than storage.

| Plan | Price | What it adds |
|---|---|---|
| Pro | $12 a month, or $120 a year (two months free) | Everything for one person; a daily question allowance |
| Coach (later) | $25 to $29 a month | Bigger question allowance, weekly coaching emails, SMS when built |
| Teams (with M3) | about $10 per person per month, minimum 2 or 3 | Shared desks, roles, invites |

Push yearly billing: it roughly halves the card-fee share and reduces cancellations.

## Can it be profitable?

- **Margin:** at $12 a month, a typical user costs about $0.90 (on Haiku) to $1.80 (on Ergo) to serve.
- **Break-even on servers:** a handful of subscribers.
- **A living takes volume.** For example, 500 paying users at $12 is about $6,000 a month in revenue. Getting there is a funnel problem:
  - Trials that don't ask for a card are often said to convert at around 5 to 15% (benchmarks vary widely). That means 3,000 to 10,000 trial sign-ups for 500 paying users.
  - Prosumer tools often lose 3 to 8% of subscribers a month. At 5%, staying at 500 users takes about 25 new paying users a month.
- **Free trials cost little:** a 14-day trial user asking 50 questions costs about $0.50 on Ergo, or $0.06 on Haiku.

## What to do to protect the margin

1. **Go back to Claude Haiku 5.5 when Bedrock approves it.** At list price it's about one-ninth the cost of Ergo for this work. Check Bedrock's own price for Haiku 5.5 first: AWS's price list did not include it yet on 2026-12-10.
2. **Set question limits per plan.** Today's single limit of 50 a day (`ideaboard:aiDailyQuestions`) lets one heavy user cost about $16 a month on Ergo, more than a $12 plan brings in. Use something like 20 a day for Pro, or a monthly allowance, and a lower limit during trials.
3. **Keep large desks in check.** The assistant reads a whole desk per lookup (`get_idea`, up to 60,000 characters per tool result, up to six rounds). A desk with big spreadsheets or long notes could cost 5 to 8× the estimate. Prompt caching (Claude, and Converse cache points for Ergo) and trimming what it reads would help.
4. **Show cost per user in the admin area (M6).** Every question already stores its token use (`usage` on the question record, `assistant_store.py`), so the "monthly run rate" in CLAUDE.md can come from real data.

## Sources and assumptions

- **Ergo 1.0:** AWS Price List API, `AmazonBedrock`, us-west-2, queried 2026-12-10. Global standard tier: input $0.001 per 1K tokens, output $0.003 per 1K, cache reads $0.00003 per 1K. The app uses the `us.` profile, which may be priced slightly differently.
- **Claude:** Anthropic's first-party list prices. Bedrock sets its own prices for Claude.
- **AWS services and Stripe:** published list prices as remembered on 2026-12-10, not looked up. Verify on each pricing page.
- **Usage assumptions:**
  - A typical paying user asks about 100 questions a month and makes about 2,000 API requests.
  - A heavy user hits the daily limit every day.
- **Conversion and churn:** commonly quoted ranges, not measured. Replace them with real numbers once there are users.
