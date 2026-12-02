# Data dictionary

One row = one procedure episode in which you took part. CSV import and export use these column names, in this order. **Bold** fields are required.

The first 14 columns are the **core register**, shown in this order on the entry form, phone form and reports: Date of operation, Name, NRIC/ID, HRN/MRN, Age, Sex, Diagnosis, Procedure, Domain, Complexity, Role, Urgency, Anaesthesia, Remark. Every other field is optional.

| Field | Type / allowed values | Notes |
|---|---|---|
| id | text | Created automatically. If an import row has an id that already exists, that record is updated. |
| **date** | `YYYY-MM-DD` (import also accepts `DD/MM/YYYY`) | Date of procedure. Future dates are rejected. |
| facility | from the hospital list | Drop-down. Add hospitals in the Google Sheet's Lists tab (column H), or in the offline app's Settings. |
| setting | Main OT · Daycare OT · Burns unit / burns OT · Procedure room / clinic · Ward / bedside · Emergency department · ICU · Outreach / visiting · Wound care clinic | |
| patientRef | text | Case reference, for example `SR-<registry SurgID>`. |
| patientName | text, CAPITAL LETTERS | Converted to capitals automatically. Symbols such as @ / . , ' ( ) - are allowed. Identifiable: see PRIVACY.md. |
| patientId | text | NRIC or passport number. Identifiable. |
| mrn | text | Hospital registration number (HRN/MRN). Identifiable. |
| age | text | A plain number is years (45). Units are allowed: `8m` months, `3w` weeks, `12d` days, or combined such as `1y 3m`. Analyses convert to years. |
| sex | M · F | |
| diagnosis | text | Indication. |
| icd10 | text | Optional ICD-10 diagnosis code. |
| **domain** | one or more domain codes or names | Separate several with commas (names) or `;` (codes). A case counts once in each of its domains in per-domain tables, so those totals can exceed the number of cases. |
| **procedure** | text | Pick from the list or type your own. Use consistent wording so counts group correctly. |
| remark | text | Outcome and/or complication in your own words. The yearly report's Remark column also shows the Clavien–Dindo grade, if one is set. |
| additional | text | Secondary procedures in the same sitting. They are not counted separately. Log a second entry if you need them counted. |
| complexity | 1 Minor · 2 Intermediate · 3 Major · 4 Complex major | A local, pragmatic grading. It is **not** a national tariff or coding scheme. Defaults are suggestions. |
| **role** | `P` · `S` · `A` · `O` | P = Performed, S = Supervise trainee, A = Assist, O = Observe. Older codes are converted (PS→P, ST/SU→S). |
| supervisorTrainee | text | Name of the supervisor (for PS) or the trainee (for ST/SU). |
| urgency | Elective · Emergency · Urgent / semi-elective | |
| anaesthesia | GA · Regional block · Spinal / epidural · Local (LA) · WALANT · Sedation · Topical · None | |
| laterality | Left · Right · Bilateral · Midline / N/A | |
| durationMin | number | Knife-to-skin to closure, or procedure time. |
| tbsa | 0–100 | % total body surface area, for burns. |
| complication | `NONE` · `CD-I` · `CD-II` · `CD-IIIa` · `CD-IIIb` · `CD-IVa` · `CD-IVb` · `CD-V` · `UNK` | Clavien–Dindo grade (Dindo D, Demartines N, Clavien PA. *Ann Surg* 2004;240:205–213). `UNK` = not yet followed up. It is left out of rate denominators. |
| tags | comma-separated text | Free labels such as teaching, outreach or audit cohort. `demo` marks synthetic entries. |
| notes | text | Reflection or learning points. |
| createdAt / updatedAt | ISO timestamp | Set automatically. |

## Roles
| Code | Meaning | Counted as |
|---|---|---|
| P | Performed | Performed |
| S | Supervise trainee | Supervised |
| A | Assist | Assisted |
| O | Observe | Observed |

These categories follow the general pattern used by surgical training e-logbooks (performed / supervised / assisted / observed). Check the exact definitions your credentialing committee requires before you submit counts.

## Domains
`BURN-AC` Burns — acute · `BURN-RC` Burns — reconstruction & scar · `HAND` Hand & upper limb · `MICRO` Microsurgery & free tissue transfer · `LYMPH` Lymphatic & supermicrosurgery · `NERVE` Peripheral nerve & brachial plexus · `HN` Head & neck reconstruction · `CRANIO` Cleft & craniofacial · `FTRAUMA` Facial trauma · `SKINONC` Skin oncology & soft-tissue tumours · `BREAST` Breast surgery · `LOWLIMB` Lower limb & orthoplastic reconstruction · `TRUNK` Trunk / perineum / pressure injury (renamed from "Trunk, perineum & pressure injury", because a comma in a name would clash with multi-domain lists; the old name is still recognised) · `AESTH` Aesthetic surgery & procedures · `GENITO` Genital & hypospadias · `VASCANOM` Vascular anomalies & paediatric plastics · `WOUND` Wound care · `GENRECON` General reconstruction & minor procedures · `OTHER`

To add or rename procedures or domains, edit `js/taxonomy.js`. Records that already exist keep the values they were saved with.

## How the analytics are calculated
- **Trends:** the last 12 months are compared with the 12 months before them. The slope is an ordinary least-squares fit over the 24 monthly counts. When the two windows hold fewer than 10 cases combined, the trend reads "Too few to judge". Changes of ±20% or more are labelled Rising or Falling. These labels describe the counts only. They are not tests of statistical significance.
- **Complication rates:** the denominator is entries with a recorded outcome. Each rate has a 95% Wilson score interval. Self-reported logbook complications are known to under-count compared with prospective audit, so do not benchmark against published series.
- **Privileging summary:** counts by procedure and role within the selected period, plus the most recent date for each procedure. Counts are self-reported. Committees may ask you to verify them against operating-theatre records.
