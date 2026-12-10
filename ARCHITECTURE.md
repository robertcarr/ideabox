# Architecture

AWS Accounts:
 - Dev account: 476474658599
 - Prod Account: No assigned yet
 - Region: us-west-2

## Backend Infrastructure
- Infrastructure Management:
    - use Pulumi to deploy all resources
    - Local bash or python scripts

- AWS:
   -- Always use serverless where possible to reduce costs
   -- Lambda functions where possible. Always used Lambda layers to share code where possible. Lambdas should be kept warm when it improves customer response.
   -- AWS SES for email.
   -- DynamoDB Where possible.
   -- Cognito: 
        -- Allow for Google Oauth authentication
   -- Needs access to both Bedrock and other LLM Models via API
   -- Encryption wherever possible.
   -- AWS S3 for assets
- Billing/Payments
   -- Stripe
- Languages:
    - Python for lambdas and other non UI code
    - ReactJS for FrontEnd, Use SSA
    - MUI for UI framework
    - Bash or python for local scripts
- Web Architecture
    - AWS Amplify for deployment
    - API Gateway

- Implementation Cosiderations
   -- Always use best practice around security.
   -- Always generate viable tests
   -- Document well
   -- Allow for new modules and plugins in the site. 
   -- Allow for agents to connect via MCP
   -- Allow an agent to do things for the user with permission (e.g. research 3 competitors and add a note to the desk): see docs/AGENTS.md



# UI
    - each "idea" should have it's own tab.
    - each tab should allow for text, list, and other rich text formats to be entered. Also an area for a scrapboard drawing area where users can cut & paste images, text, etc and arrange them. Pin up notes, post-it type items. Almost like a visualized desk area.

Hard UI rules
1.  Use design tokens; no inline colours, spacing or font sizes.
2.  Reuse existing components before writing new ones.
3.  Every interactive element is keyboard accessible with a visible focus state.
4.  Images have alt text; decorative images use alt="".
5.  Form fields have labels, not just placeholders; errors are announced to screen readers.
6.  No business logic in components: fetching and mutations live in hooks (usePortraitStudio, useCatalog) and lib/api.ts.
7.  Loading, empty and error states ship with every component.
8.  No layout shift: reserve space for async content (aspect-ratio boxes).
9.  Text colours pass WCAG AA. Lesson: the brand terracotta was darkened slightly in the theme so small text passes.
10.  Keep a folder of reference screenshots (.reference/ui_inspiration*) and design from it.
