# HemaLIS — PGICH Department of Pathology (Hematology LIS)

HemaLIS is a clinical Laboratory Information System built for the Department of Pathology (Hematology & Clinical Pathology Division) at the Post Graduate Institute of Child Health (PGICH), Noida. It streamlines end-to-end pediatric and adult hematology workflows—from patient registration, barcode specimen accessioning, and live TAT monitoring to multi-panel result entry, pathologist verification, and print-ready clinical report generation.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> All core functional, storage, reporting, and visual design decisions have been confirmed below. Upon your approval, Firebase provisioning (Firestore database + Google Authentication) will prompt you once to accept Firebase terms before writing code.

- **Confirmed — Hematology Panels & Workflows**: CBC with age- and sex-specific pediatric/adult reference ranges, Peripheral Blood Smear (PBS) & morphology review, Coagulation Profile (PT, INR, APTT, Fibrinogen, D-Dimer), Reticulocyte Count / ESR / Special Hematology, and Sample Tracking with Barcode Labels & live TAT Alerts.
- **Confirmed — Persistence & Staff Access**: Cloud database (Firebase Firestore) with Google Sign-In authentication and role-based access control (`Admin / HOD`, `Pathologist`, `Lab Technician`).
- **Confirmed — Report Generation**: Print-ready A4 reports on official PGICH Department of Pathology letterhead featuring Code-128 sample barcodes, verification QR codes, flagged abnormal/critical values, and pathologist sign-off blocks, plus printable specimen tube barcode stickers.
- **Confirmed — Visual Aesthetic**: Crisp clinical light mode engineered for high-density hospital workstations.
- **Default Choice — Role Onboarding**: The first authenticated staff member (and the workspace owner) is automatically assigned the `Admin / HOD` role so all workflows—including verification, sign-off, and staff role assignment—are immediately accessible; additional staff members sign in via Google and can be promoted between `Lab Technician`, `Pathologist`, and `Admin / HOD` from the Staff Directory.

---

## 1. Overview & Core Concept

- **What It Does**: Provides a unified pathology workbench covering five clinical stages:
  1. **Patient Registry & Order Entry**: Register pediatric and adult patients with UHID, exact age (days/months/years for neonatal and pediatric reference intervals), sex, ward/unit (NICU, PICU, Pediatric Hem-Onc, Thalassemia Daycare, BMT Unit, General OPD/IPD), and referring clinician.
  2. **Accessioning & Sample Tracking**: Generate unique Lab Accession IDs, Code-128 tube barcodes with vacutainer color tags (EDTA Lavender, Citrate Blue, ESR Black), specimen collection/receipt timestamps, rejection logging, and real-time STAT (60 min) vs. Routine (4 hr) TAT alerts.
  3. **Hematology Workbench (Result Entry & Auto-Calculation)**: Structured entry for CBC (auto-calculating MCV, MCH, MCHC, differential sum = 100%, and pediatric age-adjusted Low/High/Critical flags), Peripheral Blood Smear morphology checklists & quick templates, Coagulation Profile (auto-calculated INR from PT/Control/ISI), and Reticulocyte / ESR / Special Hematology (auto-calculated Corrected Retic Count & Reticulocyte Production Index).
  4. **Pathologist Verification & Critical Value Escalation**: Dedicated verification queue for Pathologists/HODs to review abnormal flags, document critical value clinical call-backs (who was notified and when), add final pathology impressions, and digitally sign off reports.
  5. **Print-Ready Report & Barcode Studio**: Generates clean, hospital-grade A4 PGICH Pathology reports with embedded sample Code-128 barcodes, verification QR codes, reference range columns, abnormality flags, and digital signatures, alongside a thermal-style tube barcode label sheet and CSV worklist export.
- **Target Audience / Persona**: Lab Technicians/Phlebotomists (accessioning & result entry), Senior Residents & Consultant Pathologists (smear review & sign-off), and Department HOD/Lab Managers (TAT oversight, QC/critical alerts, and staff permissions).
- **Key Value**: Eliminates manual pediatric range lookup errors, prevents missed STAT turnaround deadlines, and ensures every released hematology report carries verifiable accession barcodes and standardized PGICH formatting.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Staff Sign-In & Role Readiness**: Staff sign in via Google Authentication. Unauthenticated visitors see a clean PGICH HemaLIS access screen explaining role-based clinical access. Once signed in, the user lands directly on the live Operations Overview.
2. **Register Patient & Create Lab Order**: From the persistent `+ New Order` primary action in the top bar (or Patients view), staff search an existing patient by UHID/name or register a new patient (specifying age in days/months/years), select hematology panels (`CBC`, `PBS`, `Coagulation`, `Retic / ESR / Special`), mark `Routine` or `STAT`, and generate the accession + printable vacutainer barcode labels immediately.
3. **Track Samples & Monitor TAT**: In the Sample Tracking & Worklist view, staff advance specimens through lifecycle stages (`Registered` → `Collected` → `Received` → `In Analysis` → `Pending Review` → `Verified`) or log sample rejections (hemolyzed, clotted, QNS). Live TAT indicators clearly separate `On Track`, `Due Soon`, and `Overdue` orders without hue-only reliance.
4. **Enter Results & Review Morphology**: Clicking any order opens the focused Hematology Workbench split into panel tabs. Entering hemoglobin, RBC, HCT, or differential counts updates derived indices and age-matched pediatric/adult reference flags instantaneously. Critical panic values (e.g., Hb < 6.0 g/dL, Platelets < 20 × 10³/µL, INR > 5.0) surface a mandatory Critical Call-Back documentation strip.
5. **Verify & Print PGICH Report**: Pathologists/HODs review the completed workbench, enter or refine the Peripheral Smear Impression, and click `Verify & Release`. The released report opens in the Print Preview Studio showing the PGICH Sector 30 Noida letterhead, Code-128 specimen barcode, scannable verification QR code, tabular results, and sign-off block—ready for instant A4 printing or PDF save.

### Visual Identity & Theme

- **Aesthetic Direction**: High-precision clinical instrument clarity—calm, authoritative, zero-clutter light mode designed for long hospital shifts under bright lab lighting.
- **Color Palette & Mood (60-30-10 Clinical Budget)**:
  - *60% Primary Canvas*: `--background` (`#F8FAFC` lab slate canvas) and `--surface` (`#FFFFFF` crisp white working sheets).
  - *30% Structural Surfaces*: `--surface-subtle` (`#F1F5F9` table headers & side rail), `--border` (`#E2E8F0` 1px hairline dividers), `--foreground` (`#0F172A` high-contrast slate ink), `--muted-foreground` (`#475569`).
  - *10% Focused Clinical Accent*: `--primary` (`#1D4ED8` clinical cobalt for primary actions, active navigation, and focus rings).
  - *Semantic Clinical Signals (always paired with explicit text glyphs `L`, `H`, `LL`, `HH`, `Nominal`, `Overdue`)*: Emerald (`#15803D`) for verified/nominal, Amber (`#B45309`) for borderline/approaching TAT, Crimson (`#B91C1C`) for critical panic values/overdue TAT/STAT priority.
- **Typography & Hierarchy**:
  - *Display & Navigation*: `Plus Jakarta Sans` (SemiBold 600 / Bold 700) for crisp section headings and sidebar structure.
  - *Clinical UI Body*: `Public Sans` (Regular 400 / Medium 500) engineered for dense 13px–14px clinical tables and forms.
  - *Numeric & Lab Data*: `JetBrains Mono` with `font-variant-numeric: tabular-nums` enforced on every UHID, Accession ID, test value, reference interval, unit, and TAT timer so decimal points align vertically.
- **Component Styling & Layout**:
  - Fixed `256px` left navigation sidebar (collapsible drawer on narrow screens) paired with a clean 3-zone top bar (`Contextual Breadcrumb` — `Global Quick Search` — `+ New Order` primary action) and full-width 1440px-optimized content canvas.
  - Single-elevation flat containers separated by 1px hairline borders and generous whitespace—no nested cards-within-cards, no thick left accent borders, and zero static pill badge clutter (metadata uses clean typographic separators `·` and `/`; interactive filters use crisp segmented button bars).
- **Interactive Feedback & Motion**:
  - Subtle 150ms transitions for tab switches, drawer reveals, and modal entries; skeleton loading tables matching exact row heights; clean empty states with direct action buttons (plus a one-click `Load Sample PGICH Cases` button for first-time evaluation); toast notifications confirming saves, verification sign-offs, and barcode prints.

---

## 3. Key Product Decisions & Trade-Offs

- **Pediatric-First Reference Range Engine**
  - *Chosen Approach*: Built-in structured hematology reference range matrix keyed by exact age brackets (`Neonate 0–28d`, `Infant 1–12m`, `Child 1–6y`, `Child 6–12y`, `Adolescent/Adult Male`, `Adolescent/Adult Female`) with Low, High, Critical Low, and Critical High thresholds.
  - *Why*: PGICH is a tertiary pediatric institute; adult-only normal ranges cause false anemia/leukocytosis flags in neonates and infants.
  - *Alternatives Considered*: Static single-range adult table (rejected as clinically inaccurate for PGICH).
- **Client-Side Vector Barcodes & QR Verification Codes**
  - *Chosen Approach*: Pure deterministic SVG Code-128 barcode generator and scannable QR matrix generator rendered natively in the DOM and preserved at infinite vector sharpness during A4 browser printing / PDF export.
  - *Why*: Zero external image API dependencies, works offline/instantly in print stylesheets, and guarantees crisp scannable bars on both laser printers and thermal label printers.
  - *Alternatives Considered*: Third-party external barcode image URLs (rejected due to latency, network failure risks, and blurry raster print output).
- **Cloud Persistence & Role-Based Security (Firebase)**
  - *Chosen Approach*: Firebase Firestore (Enterprise edition) with Google Authentication, normalized top-level collections (`staffProfiles`, `patients`, `labOrders`), bounded queries, and strict role-validated `firestore.rules` (only `pathologist` or `admin` can transition an order to `verified` or set `verifiedBy`).
  - *Why*: Satisfies multi-user hospital workstation persistence, real-time worklist sync across technician and pathologist desks, and auditable role separation without managing custom backend auth servers.
  - *Alternatives Considered*: Local browser storage (rejected because user requested cloud database with staff login and roles).
- **Print-Dedicated Report Layer (`@media print`)**
  - *Chosen Approach*: Dedicated print stylesheet that hides application navigation chrome and formats either the PGICH A4 Clinical Report or the Specimen Barcode Label Sheet cleanly at exact A4/label proportions.
  - *Why*: Delivers reliable, zero-distortion hospital reports using native browser Print / Save as PDF without brittle canvas-to-PDF screenshot clipping.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Architecture & Component Hierarchy

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                         Firebase Cloud Platform                           │
│  ┌──────────────────────────┐        ┌─────────────────────────────────┐  │
│  │  Firebase Google Auth    │        │  Cloud Firestore (Hardened RBAC)│  │
│  │  (signInWithPopup +      │        │  • /staffProfiles/{uid}         │  │
│  │   Auth Readiness Gate)   │        │  • /patients/{patientId}        │  │
│  └────────────┬─────────────┘        │  • /labOrders/{orderId}         │  │
│               │                      │  • /auditLogs/{logId}           │  │
│               └──────────┬───────────┴───────────────┬─────────────────┘  │
└──────────────────────────┼───────────────────────────┼────────────────────┘
                           ▼                           ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                        HemaLIS React Application                          │
│  ┌─────────────────────────────────────────────────────────────────────┐  │
│  │  App Shell: Auth Gate · ErrorBoundary · Toast Bus · Print Router    │  │
│  └───────────────┬─────────────────────────────────────┬───────────────┘  │
│                  ▼                                     ▼                  │
│  ┌───────────────────────────┐   ┌─────────────────────────────────────┐  │
│  │  Left Navigation Rail     │   │  Active Clinical Workspace          │  │
│  │  • Overview & TAT Monitor │   │  1. Dashboard KPIs & TAT Alert List │  │
│  │  • Patient Registry       │   │  2. Patient Directory & History     │  │
│  │  • Sample Tracking Queue  │   │  3. Accessioning & Barcode Tracker  │  │
│  │  • Hematology Workbench   │   │  4. Multi-Panel Result Entry & PBS  │  │
│  │  • Verification Queue     │   │  5. Pathologist Sign-Off & Call-Back│  │
│  │  • Reports Archive        │   │  6. PGICH A4 Report + QR/Barcode UI │  │
│  │  • Reference Ranges & RBAC│   │  7. Pediatric Ranges & Staff Roles  │  │
│  └───────────────────────────┘   └─────────────────────────────────────┘  │
│                                                                           │
│  ┌─────────────────────────────────────────────────────────────────────┐  │
│  │  Domain Engines (Pure Client Modules)                               │  │
│  │  • Pediatric/Adult Reference Range & Flagging Engine                │  │
│  │  • Auto-Calculation Engine (MCV/MCH/MCHC, INR, RPI, Diff Sum)       │  │
│  │  • TAT SLA Calculator (STAT 60m / Routine 240m)                     │  │
│  │  • Vector Code-128 Barcode & QR Code SVG Generators                 │  │
│  └─────────────────────────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **`staffProfiles` (`/staffProfiles/{uid}`)**: Stores authenticated staff member `uid`, `displayName`, `email`, `role` (`admin` | `pathologist` | `technician`), `designation` (e.g., Consultant Pathologist, Senior Lab Technologist), `medicalRegNo` (for pathologist report signatures), and `active` flag.
- **`patients` (`/patients/{patientId}`)**: Stores `uhid` (unique PGICH Hospital ID, e.g., `PGICH-26-04182`), `fullName`, `ageValue`, `ageUnit` (`days` | `months` | `years`), computed `ageGroup`, `sex` (`Male` | `Female` | `Other`), `ward` (NICU, PICU, Hem-Onc, Thalassemia Daycare, BMT, Pediatric OPD/IPD, External), `referringDoctor`, `phone`, and `createdAt`.
- **`labOrders` (`/labOrders/{orderId}`)**: Stores `accessionId` (e.g., `HEM-2026-00412`), `patientId`, denormalized patient snapshot (for fast worklist queries without per-row reads), `priority` (`routine` | `stat`), `requestedPanels` (`cbc`, `pbs`, `coag`, `special`), `specimenTypes` (`EDTA`, `Citrate`, `ESR`), `status` (`registered` | `collected` | `received` | `in_analysis` | `pending_verification` | `verified` | `rejected`), `rejectionReason`, timestamps (`orderedAt`, `collectedAt`, `receivedAt`, `completedAt`, `verifiedAt`), structured `results` object per panel, `criticalAlert` (`hasCritical`, `flaggedParams`, `notifiedTo`, `notifiedAt`, `notes`), `verifiedBy` metadata, and deterministic `verificationCode` for QR validation.
- **`auditLogs` (`/auditLogs/{logId}`)**: Append-only clinical trail recording sample status changes, result submissions, critical value call-backs, and report sign-offs for departmental accountability.

### Interactive Component & State Mapping

- **Order Creation Modal**: Validates patient selection or inline patient creation, age bracket calculation, required panels, and priority; generates the next accession ID, writes to `labOrders`, and immediately offers `Print Barcode Labels` or `Open Workbench`.
- **Sample Tracking & TAT Board**: Subscribes to bounded `labOrders` queries (ordered by `orderedAt`, capped via `limit`) with client-side filters for status, priority (`STAT` / `Routine`), ward, and search by UHID/Accession/Name. Status transition buttons perform targeted `updateDoc` mutations with optimistic toast feedback and TAT recalculation every 30 seconds on the client clock (zero Firestore polling).
- **Hematology Result Workbench**: Keeps edits in local React state (zero writes on keystroke). Automatically computes MCV/MCH/MCHC (when user clicks Auto-Calc or leaves blank), INR from PT/Control/ISI, Corrected Retic/RPI from Retic % & HCT, and Differential % total check. Evaluates every parameter live against the patient's exact age/sex bracket to render `L`, `H`, `LL`, `HH` flags. Submitting saves via a single `updateDoc` call and routes to `Pending Verification`.
- **Verification & Report Print Studio**: Pathologists and Admins inspect the complete clinical picture, complete any required Critical Call-Back log, click `Verify & Release Report` (enforced both in UI and in `firestore.rules`), and launch the A4 PGICH Print Preview or Specimen Barcode Sticker sheet with `window.print()`. Includes a one-click `Load Sample PGICH Cases` demo seeder (guarded to seed a compact set of realistic pediatric/adult hematology cases only when explicitly triggered by the user) and a QR Verification Lookup drawer where scanning/entering a report's verification code confirms authenticity against Firestore.
