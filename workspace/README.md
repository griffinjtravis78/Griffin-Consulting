# Griffin Consulting Workspace (CRM)

Employee workspace at **https://griffinconsult.solutions/workspace/**, linked in the site footer and, for employees only,
from Griffin Academy. It uses the Academy's Supabase project and sign-in. It costs $0: GitHub Pages, the Supabase free plan
and Google Apps Script.

| File | What |
|---|---|
| `workspace.js`, `workspace.css` | The app and its dark and light themes |
| `api.js` | Every read and write to the database |
| `supabase/001_crm.sql` | Tables, access rules and email functions. Replace the two `__STAFF__` placeholders with the first employees' Academy emails when running it; do not commit real emails, this repository is public |
| `gmail/Code.gs` | Script each employee runs in their own Gmail (Workspace > Settings shows the steps) |
| `../academy/assets/js/workspace-access.js` | "Workspace access" tab in the Academy Console (super admin only) |

## Access
`crm_staff` decides who gets in, checked by the database on every request. Being an Academy learner or organization admin
gives nothing. Removing access takes effect immediately, stops that person's Gmail connection and keeps their name on history.

## Email
Every 10 minutes the script sends queued emails, copies messages to or from CRM addresses, and picks up Formspree
submissions as leads. Other mail is ignored. A mailbox key can only be used for that; only its hash is stored.

## Good to know
- Free plan limits: 500 MB database, 1 GB files. Supabase pauses free projects after about a week with no activity; the Gmail script keeps it active.
- The free plan has no downloadable backups. Use Settings > Save full backup. It holds records and history, not uploaded files.
- Texting and faxing have no free API. Texts open in your own phone and are logged; faxes are uploaded and logged.
- After changing `workspace.js`, `api.js` or `workspace.css`, raise the `?v=` number in `index.html`.
