# IDEABOARD
Ideaboard is a SaaS website for individuals and groups to collect, organize, document and work on their ideas, inventions and business goals online. The ideas should be deeply integrated with AI, allowing the AI to assist in all aspects of idea documentation. Anything the user can input or add to the page AI should be able to as well with permission.

## Features
- Intuitive UI:
    -- Visual approach to organzing tasks and ideas.
    -- Tabular design: each "idea" should have a separate tab and workspace.
    -- There should be a "home" dashboard that surfaces todos, events, actions for any ideas.
    -- Each "tab" or page for an idea should allow for rich text editor to add free-form notes.
    -- Should have ways to add goals, todos and reminders.
    -- Should be able to cut and paste images into the page as well as the user collects more info.
    -- each page should allow for tags to categorize the page.
    -- Any page should allow for AI to analyze it and make suggestions, add timelines, update categories, etc. Anything an user can enter, the AI should be allowed to as well.
- Collaboration:
    -- Allow pages to be shared and collaborated on.
- Permissions:
    -- Full RBAC with users and groups
    -- User invite system

-- User Accounts
    - Users create an account or use Google oAuth.
    - Users can add standard profile information, including avatar. Use Google if avatar if it exists.
    - Accounts can invite others into their account with read-only or edit permissions. They can revoke access anytime.

-- Subscriptions
    - Users can sign-up and try FREE for 14-days, no credit card needed.
    - We offer monthly or yearly subscriptions.
    - Cancel anytime
 
- Architecture
    -- see `ARCHITECTURE.md`

- Admin Dashboard and Tools.
    - Admin area has tabs for different functionality.
    - Dashboard that surfaces useful user and peformance statistic for the website is the main tab. 
        - How many users, ratio of paid to free, monthly run rate
        - Which areas of website are popular. Which widgets are being used.
    - Abiility to disable user access.
    - Need to have a tab for backend peformance:
        - Lambda activity
        - Recent Errors or events that need attention. Alerts.
        - Email activity
        - 
- LLM:
    - We should be able to use any LLM by changing variables and keys
    - There should be a main context prompt that gets applied to all LLM requests that we can tune as we go. Ideally, this leader prompt should be a business, entrpreneur expert that can guide the user to flesh out new ideas and motivate them to acheive their ideas. We should offer coaching and ideas for success.
    - Users should be able to "tune" their account's personal prompt that combines with the leader prompt. The user could add specific details about how they like to work, what they needed or what their personal goals are. These two prompts would be combined and used for all requests.

User Experience:
    - Users should be able to get email reminders about goals, ideas for them and motivation to complete their idea periodically.
    - In the future, SMS text message reminders and coaching .


New Users:
    - They get a pre-populated desktop with examples of all the most popular widgets so they can see everything. They can just delete the "demo" idea when they are ready.

