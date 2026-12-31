# Griffin Consulting Workspace (CRM)

Employee workspace at **https://griffinconsult.solutions/workspace/**, linked in the site footer and, for employees only,
from Griffin Academy. It uses the Academy's Supabase project and sign-in. It costs $0: GitHub Pages, the Supabase free plan
and Google Apps Script.

| File | What |
|---|---|
| `workspace.js`, `workspace.css` | The app and its dark and light themes |
| `api.js` | Every read and write to the database |
| `supabase/002_documents.sql`, `003_design_document.sql` | Proposals, deliverables (with the design document), invoices, payments, the rate card and their financial controls |
| `supabase/001_crm.sql` | Tables, access rules and email functions. Replace the two `__STAFF__` placeholders with the first employees' Academy emails when running it; do not commit real emails, this repository is public |
| `gmail/Code.gs` | Script each employee runs in their own Gmail (Workspace > Settings shows the steps) |
| `../academy/assets/js/workspace-access.js` | "Workspace access" tab in the Academy Console (super admin only) |

## Access
`crm_staff` decides who gets in, checked by the database on every request. Being an Academy learner or organization admin
gives nothing. Removing access takes effect immediately, stops that person's Gmail connection and keeps their name on history.

## Proposals, deliverables and invoices
Everyone with Workspace access can use them. Each pulls the client organization and contact from the CRM, and saves the client's
details as they were at the moment a proposal is sent or an invoice is issued.

- **Proposals** (GC-P-YYYY-###, shown with a version, v1.0, v2.0 after each revision): fill-in fields and dropdowns; lines are
  hours x hourly rate from the rate card. Draft > In review > Approved > Sent > Accepted, Declined or Expired. A second staff member
  approves before sending; a discount over 10 percent always needs approval. Sent proposals are locked; Revise makes the next version.
- **Deliverables** (D-## per proposal, with a version): document control, content, acceptance criteria and an 11-point quality and
  accessibility checklist that must be complete before submitting. Choosing the type "Learning blueprint / design document" adds the
  full design document form (goals, audience, objectives with Bloom levels, delivery, outline, strategy, evaluation, review and risks).
  The client has 5 business days to review; no response in 10 business days counts as accepted.
- **Invoices** (GC-I-YYYY-###, assigned only when issued so numbers never skip): from an accepted proposal (all or a milestone share)
  or time and materials. Issued invoices are locked; correct one by voiding it with a reason. Billing more than the accepted proposal
  needs a reason. Payments cannot exceed the balance, are never deleted, and are reversed with a reason.
- Every change is in Change history; sending, issuing, payments and client decisions are posted to the client's timeline.
- Print or save PDF gives a letter-size document with the Griffin Consulting letterhead.

## Email
Every 10 minutes the script sends queued emails, copies messages to or from CRM addresses, and picks up Formspree
submissions as leads. Other mail is ignored. A mailbox key can only be used for that; only its hash is stored.

## Good to know
- Free plan limits: 500 MB database, 1 GB files. Supabase pauses free projects after about a week with no activity; the Gmail script keeps it active.
- The free plan has no downloadable backups. Use Settings > Save full backup. It holds records and history, not uploaded files.
- Texting and faxing have no free API. Texts open in your own phone and are logged; faxes are uploaded and logged.
- After changing `workspace.js`, `api.js` or `workspace.css`, raise the `?v=` number in `index.html`.
