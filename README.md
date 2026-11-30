# Surgical Log Book

A personal, offline logbook for **Plastic, Reconstructive & Burns Surgery and Wound Care**. It covers invasive, minimally invasive and non-invasive procedures that you performed, assisted or supervised. It produces:

- **Dashboard:** totals, role split, activity over time (monthly/yearly with a cumulative curve), case mix by domain and role, approach and complexity, top procedures, a domain × year heat-map, 12-month domain trends, and Clavien–Dindo complication rates with 95% confidence intervals.
- **Privileging report:** counts per domain and procedure, split by role (P / PS / ST / SU / A / O), with the last date each procedure was done, for any period or facility. An optional appendix lists every case with patient name, NRIC and HRN for verification. Prints to PDF with a declaration and HOD sign-off block, or downloads as CSV.
- **Yearly report (2026, 2027, …):** an A4 landscape report for each registry year.
  - Part A is the case register with 14 columns: Date, Name, NRIC/ID, Age, Sex, Diagnosis, Procedure, Domain, Registry, Complexity, Role, Urgency, Anaesthesia and Remark. It is split across pages with the column headings repeated, never splits a row, and numbers every page.
  - Part B is the annual summary and analysis: key figures, factual analysis, monthly activity, case mix by domain and role, complexity, urgency, anaesthesia, patient demographics, top procedures, outcomes, comparison with the previous year, and data completeness. A declaration and HOD sign-off close the report.
  - Print it to PDF, or download the register as CSV for Excel.
- **Yearly hospital registry import:** load the hospital registry Excel export (`.xlsx`) directly. Cases with your name in a doctor column are added automatically, with domain and procedure suggested and flagged for checking. Cases already in the log book are skipped, so your corrections are kept.
- **CV / portfolio summary:** plain-text operative experience statement you can paste into a CV or appraisal.
- **Records:** search, sort, edit and delete. Export any filtered view to CSV.
- **Import / export:** full JSON backup, CSV/Excel export, and bulk CSV import from existing spreadsheets.

## Two ways to use it
- **Google Workspace (recommended for daily use):** a master Google Sheet in your institutional Drive.
  - Enter cases from a phone form.
  - Live summaries update as you go.
  - One-click A4 reports for Jan–Jun, Jul–Dec and the full year, with optional automatic generation.
  - See [docs/GOOGLE-SHEETS.md](docs/GOOGLE-SHEETS.md).
- **Offline web app (this folder's `index.html`):** the same data model and reports, running entirely in one browser. Useful as an offline backup or a viewer.

## Privacy first
This repository is public, so it contains **code only**. Your records stay in your own browser (IndexedDB) and are never uploaded anywhere. Entries can hold patient name, NRIC and HRN for verification by credentialing authorities, so backups and exports are confidential medical data. Read [docs/PRIVACY.md](docs/PRIVACY.md) before your first entry.

## How to use
**Option A: open locally.** Download the repository (Code → Download ZIP), unzip it, and open `index.html` in Chrome, Edge, Firefox or Safari. No installation or internet connection is needed.

**Option B: GitHub Pages.** In the repo, go to Settings → Pages → Deploy from branch → `main` / root. Open the resulting URL on your phone or PC. Records are still stored only in the browser of the device you use.

First steps:
1. Go to **Data & settings** and enter your name, MMC number and position. These appear on reports.
2. Optional: **Load demo data** to explore the dashboards, then **Remove demo entries**.
3. To migrate an existing logbook, copy your spreadsheet into the columns of [`templates/import-template.csv`](templates/import-template.csv) (delete the example rows) and import it. Each rejected row is listed with the reason.
4. Log new cases under **+ New entry**. **Save & add similar** keeps the date, facility, domain and role for a quick run of cases from the same list.
5. Each year, enter your name spellings once under **Data & settings → Registry name matching**. Then use **Import yearly hospital registry (.xlsx)** with the new year's file, review the flagged entries in **Records**, and print the year from **Yearly report**.
6. Export a **JSON backup** regularly, for example monthly.

## Data model
See [docs/DATA-DICTIONARY.md](docs/DATA-DICTIONARY.md) for the fields, role definitions, domains and how each statistic is calculated. To extend the procedure list, edit [`js/taxonomy.js`](js/taxonomy.js).

## Project structure
```
index.html            app shell
css/styles.css        styles (light/dark, print layout for the privileging report)
js/taxonomy.js        domains, procedures, roles, Clavien–Dindo, options
js/io.js              schema, validation, CSV/JSON import & export
js/analytics.js       filtering, series, cross-tabs, trends, Wilson CI, summaries
js/charts.js          dependency-free SVG charts
js/store.js           IndexedDB persistence (localStorage fallback)
js/demo.js            synthetic demo data generator
js/registry.js        yearly hospital registry (.xlsx) reader, role mapping and auto-classification
js/app.js             UI
tests/                node tests/analytics.test.js
templates/            CSV import template
```

## Development
No build step and no dependencies. Run the tests with `node tests/analytics.test.js`. GitHub Actions runs them on every push.

## Limitations (stated plainly)
- Data is per browser and per device. There is no automatic sync between devices, which is deliberate so that patient data never touches a server. Move data between devices with JSON export and import.
- Counts are self-reported. Credentialing committees may require verification against hospital OT registers.
- The complexity grading and procedure list are pragmatic defaults. They do not represent an official MOH, MMC or College classification. Match role and procedure definitions to your credentialing committee's requirements.
