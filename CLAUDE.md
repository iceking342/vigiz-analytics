# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

There is no build step, package manager, test runner or linter. The app is plain multi-page HTML/CSS/JS at the project root.

- Run: serve the folder (`python3 -m http.server 8080`, then http://localhost:8080). Opening `index.html` via `file://` also works (scripts are plain `<script>` tags, not ES modules), but redirects between pages are more reliable over http.
- Syntax check a file: `node --check js/common.js`

## Architecture

VIGIZ is a multi-page school analytics app (vanilla JS, no framework) backed directly by Supabase from the browser. There is no custom backend. It was converted from React + Vite; the React source no longer exists.

**Rule: markup lives in the HTML files; JS is logic only.** Scripts never build HTML strings. They fill text (`textContent`), set values, toggle the `hidden` attribute, and clone `<template>` elements for repeating rows. The only JS-drawn markup is the dashboard SVG chart (`js/chart.js`), built with DOM APIs.

### Pages (one HTML file each)
- `index.html` — sign-in / sign-up (both variants in the markup, toggled via `data-mode`). Redirects to `dashboard.html` when a session exists, or immediately when Supabase isn't configured (demo mode).
- `dashboard.html`, `analytics.html` (same body, different heading), `students.html`, `attendance.html`.
- `teachers.html`, `classes.html`, `subjects.html`, `examinations.html`, `reports.html`, `settings.html` — placeholder workspaces.
- Every app page repeats the same shell: loading screen, sidebar (real `<a href>` nav links; the current page has `class="active"`), topbar, page heading, footer, the Add-student and Create-school modals, and the `#toast`. There is no include mechanism, so a change to the shell must be made in **all 11 app pages** (e.g. with a scripted find/replace). The sidebar's active link is set per file.

### Scripts (`js/`)
Plain scripts, loaded in this order per page: CDN libs → `config.js` → `supabase.js` → `common.js` → page script(s).
- `config.js` — `window.VIGIZ_CONFIG` with the Supabase URL and publishable key.
- `supabase.js` — creates the shared client `window.sb` from the CDN build; `null` if config is missing/placeholder or the CDN failed (demo mode).
- `common.js` — `window.Vigiz`, used by every app page: auth guard (no session → `index.html`), school membership + student loading, chrome painting, the Add-student and Create-school logic, toast, sign-out, mobile nav, and helpers (`fill`, `clone`, `studentRow`, `show/hide`). Pages `await Vigiz.ready` before touching data. Fires a `students:changed` event on `document` whenever `Vigiz.students` changes.
- `auth.js` (index), `dashboard.js` (dashboard + analytics), `students.js`, `attendance.js` (register + PDF reports; extra CDN libs jsPDF + jsPDF-AutoTable only on `attendance.html`).
- `chart.js` — `window.drawTrendChart`, dependency-free SVG area chart.

### Markup/JS contract
- `data-bind="name"` — text filled by `Vigiz.paint()` (`schoolName`, `dbState`, `today`, `greeting`, `userName`, `userInitial`; `studentCount` on the dashboard).
- `data-when="school|no-school|setup"` — element visible only in that workspace state (also start with `hidden`).
- `data-action="..."` — click handlers in `common.js`; `data-notify="msg"` — click shows a toast; `data-backdrop="action"` — modal backdrop click.
- `<template id="tpl-...">` — row blueprints; inside them `data-f="key"` marks the nodes `Vigiz.fill()` sets.
- Forms are plain `<form>` elements read via `form.elements`. Button busy labels use `<span data-idle>` / `<span data-busy hidden>`.
- Initial visibility uses `hidden`; `css/style.css` ends with `[hidden]{display:none!important}`. Don't use inline `display` on elements JS toggles.

### Supabase / data flow
- `.env` files are not used. Credentials live in `js/config.js`. Only the publishable key belongs there — never a `service_role` key.
- Auth: email/password via `sb.auth`. Each app page calls `getSession`; no session → redirect to `index.html`. Supabase must have the serving origin in its auth redirect URLs.
- `Vigiz.loadWorkspace()` looks up the user's `school_memberships` row (joined to `schools(name)`), then loads up to 100 `students` for that `school_id`. No membership → "No school workspace linked" and the setup panel/modal.
- School creation uses the RPC `create_school_workspace(p_name, p_code, p_county)`; a DB trigger assigns the creator `school_admin`.
- Students use `sb.from("students")` for insert/update/delete. Attendance uses `classes`, `student_enrollments` and `attendance` (upsert on `student_id,attendance_date`).
- Schema and RLS policies live in the Supabase project, not in this repo; check there before changing columns or queries. `.mcp.json` configures the Supabase MCP server for that project.
- DB-loaded students get placeholder `class`, `stream`, `score`, `attendance` values (`"—"`/`0`) because those aren't backed by tables yet.

### Status

Dashboard, Analytics (same view as Dashboard), Students and Attendance are functional. Teachers, Classes, Subjects, Examinations, Reports and Settings are placeholder pages.

## Notes

- `temp.txt` and `nodesource_setup.sh` are stray files, not part of the app. `temp.txt` contains an OAuth URL, so don't commit it.
- This directory is not a git repository.
