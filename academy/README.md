# Griffin Academy by Griffin Consulting

A multi-tenant learning management system served at **https://griffinconsult.solutions/academy/**
(GitHub Pages, this repository's `main` branch). Data, sign-in, files and the user-provisioning
function run on Supabase (project **Griffin Academy**, ref `rblsrptaodcntqzlfkpa`, org Griffin Consulting, region us-east-2).

## Pages

| Page | Who | What |
|---|---|---|
| `index.html` | everyone | Sign in, password reset |
| `catalog.html` | public | Course catalog and self sign-up (Individual Learners) |
| `student.html` | learners | My Courses, lessons (reading, video with captions, PDF, SCORM), access codes, transcript, certificates, profile |
| `admin.html` | organization admins | Their organization's courses, learners, admins, compliance reports, invoices |
| `console.html` | super admin (Griffin Consulting) | Company Console: everything above for all organizations, plus Organizations, Access codes and Financials |
| `legal.html` | public | Terms of Service, Privacy Policy, Cookie Notice, Copyright & IP, Accessibility, Payments & Refunds, Disclaimers, AI disclosure |
| `reset.html` | everyone | Set a new password from an email link |

## How tenant isolation works

Every table has row-level security (`supabase/migrations/001_academy_schema.sql`):

- **super_admin** sees and manages everything.
- **admin** sees only their own organization (`profiles.tenant_id`).
- **student** sees only organizations they belong to (`student_tenants`), and only while the organization is active.
- Paid courses (`price_cents > 0`) open only with a purchase, an override code (`redeem_access_code`), an organization unlock (`tenant_course_access`) or when the course belongs to the learner's organization.
- Course completion is recorded only after every lesson is done.
- New users are created by the `provision-user` Edge Function (service role); admins can't create accounts from the browser.

## Content

- `content/<bundle>/*.md`: course source. `python3 tools/build_courses.py` builds SCORM 1.2 packages (`dist/scorm/*.zip`, usable in any LMS) and seed SQL (`supabase/seed/*.sql`).
- `tools/narrate.py`: interim narrated videos (instructor photo + synthetic voice + WebVTT captions) into `media/`.
- SCORM uploads: in the Console, add a lesson of type SCORM and upload the .zip (Articulate, eXeLearning, iSpring, etc.). The browser unpacks it into storage; `scorm-sw.js` serves it from this site so it can talk to the SCORM 1.2/2004 API.

## Styles and scripts

No third-party CDNs: Tailwind is compiled to `assets/css/tailwind.css`, fonts are in `assets/fonts/`, and
`assets/vendor/` holds bundled supabase-js and JSZip. After changing classes in HTML/JS, rebuild CSS:

```
npx tailwindcss@3 -c academy/tailwind.config.js -i academy/assets/css/tailwind.src.css -o academy/assets/css/tailwind.css --minify
```

## Accessibility

Built to WCAG 2.1 AA / Section 508. Every page and every Console tab was checked with axe-core (0 violations).
Video lessons require a captions file; transcripts show under the player.

## Still to do

- Stripe checkout for card payments (`course_enrollments.source = 'purchase'`, written by a webhook Edge Function).
- In Supabase Auth settings: set Site URL to `https://griffinconsult.solutions/academy/` and add it to Redirect URLs (needed for password-reset and sign-up emails); consider a custom SMTP sender.
- Have an attorney review `legal.html` before launch.
