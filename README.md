# VIGIZ — School Intelligence

A school analytics app in plain HTML, CSS and JavaScript, connected to Supabase.

## Included
- Supabase email/password sign-in and account creation
- Dashboard with KPI cards, academic trend chart, subject performance and insights
- Student directory with search, add, view, edit and delete
- Attendance register and PDF reports
- Responsive sidebar and placeholder workspaces for teachers, classes, subjects, exams, reports and settings
- Demo preview data when Supabase isn't configured

## Run
No install or build. Open `index.html`, or serve the folder:

    python3 -m http.server 8080

Then open http://localhost:8080. See `CLAUDE.md` for architecture.

## Structure
Multi-page: all markup is in the HTML files, JavaScript is logic only.

- Pages: `index.html` (sign in / sign up), `dashboard.html`, `analytics.html`, `students.html`, `attendance.html`, and placeholders `teachers.html`, `classes.html`, `subjects.html`, `examinations.html`, `reports.html`, `settings.html`
- `css/style.css` — the stylesheet
- `js/config.js` — Supabase URL + publishable key (browser-safe; never put a `service_role` key here)
- `js/supabase.js` — creates the shared client `window.sb` from the CDN build (null => demo mode)
- `js/common.js` — shared logic for every app page: auth guard, workspace + student loading, add-student / create-school, toast, sign-out
- `js/auth.js`, `js/dashboard.js`, `js/students.js`, `js/attendance.js` — one script per page
- `js/chart.js` — dependency-free SVG area chart

Supabase JS, jsPDF and jsPDF-AutoTable are loaded from pinned CDN URLs in each page that needs them.

## First-time setup
1. In Supabase Dashboard → Authentication → URL Configuration, add the origin you serve from (e.g. `http://localhost:8080`) to the Site URL / allowed redirect URLs.
2. Create a user through the VIGIZ sign-up screen. If email confirmation is enabled, confirm the email first.
3. Sign in and use "Set up my school" (calls the `create_school_workspace` RPC), or insert a school row from the SQL editor:

```sql
insert into public.schools (name, code, created_by)
values ('Greenwood Academy', 'GWA', 'YOUR_AUTH_USER_UUID');
```

The database trigger automatically assigns the creator the `school_admin` membership. The SQL schema and RLS policies live in the Supabase project.
