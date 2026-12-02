# Project rules for Claude (persistent)

## Patient identifiers: owner's standing instruction (2026-11-22)
- The owner (consultant plastic surgeon) **authorises recording patient name, NRIC/passport (`patientId`) and HRN/MRN (`mrn`)** in log entries and registry imports. They are needed so credentialing/privileging authorities can verify each case against hospital records.
- Always include these fields when converting hospital registry or OT data into this log book.
- **Hard rule: identifiable patient data must never be committed or pushed to this repository (it is PUBLIC)**, and must never be put in issues, PR text, commit messages, artifacts or any external service. Generated import files go in `data/`, which is git-ignored. Before every commit, check that `git status` shows no data files.
- **Exception authorised by the owner (2026-11-30):** the master register lives in the owner's **institutional Google Workspace** (the owner's own moh.gov.my account, Drive folder "Surgical Log Book (CONFIDENTIAL)", private to the owner). Claude may upload registry data for 2026 and later years there, including identifiers. Before uploading, check that the connected Google account (file owner) is the owner's moh.gov.my account, and never change that folder's sharing. No other external service is allowed.
- Show identifiers in chat replies only when needed. Summaries use counts and case refs (e.g. `SR-6700`).

## Registry import conventions (Year_2026.xlsx, sheet `tbl_sur_reg`)
- Match the owner in doctor columns only (Operating Doctor, Doctor Involve_1..3), never in patient fields. Use the regex `shakir|syakir|bathusha|batusha|badusha|bhatusha`; the owner's full name variants include "Mohd Shakir Batusha/Bathusha Bin Mohd Hussain/Hussin/Husain".
- Roles (owner's scheme, 2026-12): P = Performed, S = Supervise trainee, A = Assist, O = Observe (old PS→P, ST/SU→S). Registry mapping: Operating Doctor + "Surgeon" → P; Operating Doctor + "Supervisor" → S; Involve_1 "Supervisor" → S; Involve_1 "1st Assistant" → A. Where a co-surgeon is listed, log as P and flag it in notes for the owner to review.
- Date = date of Time Started (fall back to Date Entry). `patientRef` = `SR-<SurgID>`. Record id = `reg<year>-<SurgID>`, so re-imports update records instead of duplicating them.
- Blank morbidity → complication `UNK` (never `NONE`). "Type of Operation" is uninformative (all 1), so leave urgency blank.
- Classify domain/procedure from the operation text and keep the original wording in Notes ("Registry wording: …"); there is no Registry or Approach column. The app's built-in importer (`js/registry.js`, Data & settings → Import yearly hospital registry) applies these same rules.

## Register layout (owner's spec, 2026-12)
- Columns: Date of operation (kept sorted), Name (CAPITALS; symbols allowed), NRIC / ID, HRN / MRN, Age (45, 8m, 3w, 12d, 1y 3m), Sex, Diagnosis, Procedure, Domain (one or more, comma-separated), Complexity, Role, Urgency, Anaesthesia, Remark, Facility (drop-down from Lists column H), Case ref, Team, Duration, Notes, Source, Entry ID.
- A case with several domains counts once in each domain table; say so wherever such totals are shown.

## Dev
- No build step. Tests: `node tests/analytics.test.js` and `node tests/apps-script.test.js` (run them with TZ=Asia/Kuala_Lumpur too). Rebuild the Apps Script bundle with `node tools/build-apps-script.js`.
