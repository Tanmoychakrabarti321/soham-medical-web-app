# Pathoz 4-Service Pathology Upgrade

Finish connecting the four pathology services—**Hematology** (including Bone Marrow Aspirate & Biopsy), **Histopathology**, **Cytopathology**, and **Clinical Pathology** (Urine Routine Microscopy)—end-to-end across every screen, order flow, workbench, and printable A4 report while keeping all existing Pathoz records, authentication, and role restrictions intact.

## User Review & Critical Decisions

> [!IMPORTANT]
> Both scope and data preservation choices have been confirmed from your answers. Review the summary below and click **Proceed** to wire the upgrade, or request any adjustments first.

- **Confirmed Scope**: Finish wiring the 4-service pathology upgrade across the full Pathoz workflow (using the multi-service data model, turnaround rules, barcode label engine, and non-hematology workbench foundation already staged in the workspace).
- **Confirmed Data Handling**: Keep existing Pathoz data and the live Firebase project setup intact. Older Hematology records without an explicit service tag automatically resolve as Hematology so nothing disappears or breaks.
- **Recommended Workflow Split**: Keep **Hematology** (CBC, PBS, Coagulation, Special Hematology, plus newly added **Bone Marrow Aspirate** and **Bone Marrow Biopsy** tabs) inside the dedicated Hematology Workbench, and route **Histopathology**, **Cytopathology**, and **Clinical Pathology** orders to the staged multi-stage Service Workbench.

---

## 1. Overview & Core Concept

- **What It Does**: Evolves Pathoz from a Hematology-focused LIS into a unified **PGICH Department of Pathology LIS** supporting four distinct lab workflows under one patient directory, accessioning desk, sign-off queue, and report dispatch counter:
  - **Hematology (`HEM`)** — CBC, Peripheral Blood Smear, Coagulation (PT/INR/APTT/Fibrinogen/D-Dimer), Reticulocyte/ESR/Special Hem, **Bone Marrow Aspirate (`BMA`)**, and **Bone Marrow Biopsy (`BMB`)**.
  - **Histopathology (`H`)** — Surgical biopsies and resections with structured **Grossing → Staining / Special Stains / IHC → Microscopy & Reporting** stages.
  - **Cytopathology (`CYT`)** — FNAC, body fluids, and Pap smears with **Staining / Special Stains → Cytology Reporting** stages.
  - **Clinical Pathology (`CP`)** — **Urine Routine Microscopy** structured into Physical, Chemical, Microscopic, and Special Test sections.
- **Target Audience / Persona**: Pathoz hospital staff across the 4 role tiers — **Technicians** (Sample Collection & Report Dispatch only), **Junior Residents**, **Senior Residents**, and **Consultants** (full clinical entry, grossing/staining instructions, reporting, and sign-off).
- **Key Value**: Every specimen receives the right container label, accession format, turnaround SLA (1 hr STAT, 12 hrs Urine, 24 hrs Hematology/BMA, 72 hrs Cytopathology, 14 days Histopathology/BMB), guided bench workflow, and print-ready A4 PGICH report without losing historical records.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Multi-Service Order Creation**
   - Staff open **New Sample**, choose a patient (or register a new one), and pick one of the four **Pathology Services**.
   - Selecting a service dynamically displays the matching test panels (including BMA & BMB under Hematology, Histopathology Biopsy/Resection, Cytopathology, and Urine Routine Microscopy), specimen container color dots for all 8 tube/container types, and the true turnaround SLA for that panel.
   - Upon creation, **Technicians** jump straight to printable barcode labels or stay in Sample Collection; **Residents & Consultants** can open the exact matching workbench right away.
2. **Guided Service Filtering & Cross-Workbench Routing**
   - The main **Overview**, **Sample Collection**, **Doctor Sign-Off**, and **Report Dispatch** views gain a lightweight service filter (**All Services**, **Hematology**, **Histopathology**, **Cytopathology**, **Clinical Pathology**) so staff can work either a unified hospital queue or their specific bench.
   - Clicking **Open / Enter Results / Sign Off** on any order automatically routes Hematology orders (including BMA/BMB) to the **Hematology Workbench** and routes Histopathology, Cytopathology, and Clinical Pathology orders to the **Service Workbench**.
3. **Bone Marrow Aspirate & Biopsy Entry (Hematology Workbench)**
   - The Hematology Workbench filters out non-hematology samples and adds dedicated **BM Aspirate** and **BM Biopsy** tabs alongside CBC, PBS, Coagulation, and Special Hematology.
   - **BM Aspirate** captures OPD/IPD status, clinical unit, quick-toggle examination findings (Fever, Pallor, Bleeding, Liver, Spleen, LNs), provisional diagnosis, CBC summary, specimen description, cellularity, microscopic examination, impression, advice, notes, and typist credit.
   - **BM Biopsy** captures OPD/IPD, unit, consultant in charge, core length, gross exam, cellularity %, microscopic exam, impression, advice, correlated BMA reference number, and typist credit.
4. **Stage-Aware Tracking & Sign-Off**
   - **Sample Collection** displays all 8 container types with color-coded dots, adds **Grossing**, **Staining / IHC**, and **Reporting** status filters, and shows stage-aware actions (while keeping Technicians restricted strictly to Register, Print Barcode, Collect, Receive, Reject pre-lab, and Dispatch).
   - **Doctor Sign-Off** previews the relevant clinical summary for every service (e.g., PBS impression, BMA/BMB impression, Histo diagnosis & IHC ref number, Cyto impression & stains, or Urine microscopy highlights) rather than only smear text.
5. **Service-Specific Print-Ready A4 Reports**
   - The A4 Report viewer & print layout renders tailored PGICH templates for **BMA**, **BMB**, **Histopathology** (including Gross, Microscopic, Special Stains, and a structured **IHC Marker / Interpretation Table**), **Cytopathology**, and **Clinical Pathology (4-section Urine Routine Microscopy table)** alongside the existing CBC, PBS, Coagulation, and Special Hematology sheets—all with barcode headers, verification QR code, digital signature block, and dispatch footer.

### Visual Identity & Theme

- **Aesthetic Direction**: Calm, high-clarity clinical light-mode workstation optimized for long hospital shifts and rapid scanning.
- **Color Palette & Mood**: Preserves the established Pathoz palette—neutral canvas (`bg-[#f5f7f8]`), crisp white single-elevation cards with hairline borders (`border-slate-200/90`), primary accent in clinical teal (`teal-700` / `teal-800`), semantic alerts in amber (due soon / staining / sign-off), rose (critical / STAT / overdue / rejected), and emerald (verified / dispatched). Service accents stay restrained on micro-dots, active tabs, and short codes (`HEM`, `H`, `CYT`, `CP`).
- **Typography & Hierarchy**: Keeps **Manrope** for headings/UI, **DM Sans** for clinical prose and report text, and **IBM Plex Mono** with `tabular-nums` for accession IDs, UHIDs, numeric results, turnaround timers, and verification codes.
- **Component Styling & Layout**: Single-line controls (`whitespace-nowrap`), zero decorative pill clutter or pulsing dots, flat bordered surfaces without heavy shadows, consistent rounding across workbench action buttons, and clean horizontal scroll wrappers on dense tables for smaller workstation displays.
- **Interactive Feedback & Motion**: Smooth service-tab switches, disabled busy states during Firestore updates, clear empty states when a service filter has zero orders, inline critical-value callout strips, and concise toast confirmations after stage transitions, saves, sign-offs, and dispatches.

---

## 3. Key Product Decisions & Trade-Offs

- **Dual-Workbench Routing (Hematology + Service Workbench)**
  - *Chosen Approach*: Keep Hematology (extended with BMA & BMB tabs) in its specialized tabular workbench and route Histopathology, Cytopathology, and Clinical Pathology to the staged Service Workbench.
  - *Why*: Hematology requires numeric auto-calculation (MCV/MCH/MCHC, INR, RPI, DLC sum) and age-specific panic-value flagging, while Histo/Cyto/Urine are stage-driven narrative and structured microscopy workflows. Separating them keeps each bench fast and uncluttered.
  - *Alternatives Considered*: Merging all 9 panels into one giant screen would crowd the UI and make routine CBC entry slower for residents.
- **Backward-Compatible Service Resolution**
  - *Chosen Approach*: Infer service category dynamically when older Firestore documents lack an explicit service tag.
  - *Why*: Preserves 100% of existing Pathoz orders and patient records with zero risky data migration.
- **Strict Role Isolation Across New Stages**
  - *Chosen Approach*: Keep Technicians limited to Sample Collection (`registered`, `collected`, `received`, pre-lab rejection) and Report Dispatch (`verified` handover logging) in both UI navigation and Firestore rules. Grossing, staining/IHC instructions, reporting, and sign-off remain exclusive to Junior Residents, Senior Residents, and Consultants.
  - *Why*: Enforces the previously confirmed hospital access policy across all four pathology services.
- **Compact, Flat Firestore Security Rules**
  - *Chosen Approach*: Audit and preserve the flat, compact rule structure (avoiding extra nested helper functions that trigger ruleset compilation complexity limits), ensuring `serviceCategory`, `workflowMeta`, `grossedAt`, `stainedAt`, and the new stages (`grossing`, `staining`, `reporting`) remain locked strictly to full-access roles while Technician updates stay allowlisted to collection/dispatch fields only.
  - *Why*: Guarantees reliable deployment on the live Firestore instance while preventing unauthorized field writes.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                        Firebase Backend (Preserved)                     │
│  Auth (Email+Verify / Phone SMS / Google)  ·  Firestore (PGICH_PATH_HEM)│
│  Collections: staffProfiles (+private), patients, labOrders, auditLogs  │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Real-time listeners + role-gated writes
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    Authenticated App Shell & Routing                    │
│  Global Service Filter: ALL | HEM | H | CYT | CP                        │
│  Role Gate: Technician (Collection + Dispatch) vs Full-Access Doctors   │
└─┬──────────────┬───────────────┬──────────────────┬──────────────────┬──┘
  │              │               │                  │                  │
  ▼              ▼               ▼                  ▼                  ▼
┌──────────┐ ┌───────────┐ ┌─────────────┐ ┌────────────────┐ ┌────────────┐
│ Overview │ │  Sample   │ │  Workbench  │ │ Doctor SignOff │ │   Report   │
│ Workflow │ │Collection │ │   Router    │ │     Queue      │ │  Dispatch  │
└────┬─────┘ └─────┬─────┘ └──────┬──────┘ └────────┬───────┘ └──────┬─────┘
     │             │              │                 │                │
     │             │    ┌─────────┴──────────┐      │                │
     │             │    ▼                    ▼      │                │
     │             │ ┌─────────────┐  ┌───────────────┐              │
     │             │ │ Hematology  │  │   Service     │              │
     │             │ │  Workbench  │  │   Workbench   │              │
     │             │ │ CBC/PBS/Coag│  │ Histo: Gross→ │              │
     │             │ │ Special+BMA │  │  Stain/IHC→Rpt│              │
     │             │ │    +BMB     │  │ Cyto: Stain→  │              │
     │             │ └──────┬──────┘  │  Rpt / Urine  │              │
     │             │        │         └───────┬───────┘              │
     ▼             ▼        ▼                 ▼                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                           Shared Modals                                 │
│  New Sample Order (4 Services, 8 Specimen Types, SLA Preview)           │
│  Barcode Labels (8 Specimen Container Formats + Service Codes)          │
│  A4 Report Print & QR Verify (CBC/PBS/Coag/Spec/BMA/BMB/Histo+IHC/      │
│                               Cyto/Urine RM 4-Section Table)            │
└─────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **Existing Collections Unchanged**: `staffProfiles` (plus isolated `private/info`), `patients`, `labOrders`, and immutable `auditLogs` remain in the same Firestore database with zero destructive schema changes.
- **Extended `labOrders` Fields** (all optional/backward-compatible for legacy records):
  - `serviceCategory`: `'hematology' | 'histopathology' | 'cytopathology' | 'clinical_pathology'`
  - `requestedPanels`: adds `'bma'`, `'bmb'`, `'histo'`, `'cyto'`, `'urine'`
  - `specimenTypes`: adds `'BM_Aspirate'`, `'BM_Biopsy'`, `'Formalin'`, `'Cyto_Smear'`, `'Urine'`
  - `status`: adds `'grossing'`, `'staining'`, `'reporting'`
  - `workflowMeta`: tracks grossing clinician, special stain checklist & instructions, and IHC panel requests/markers
  - `results`: adds structured records for `bma`, `bmb`, `histo` (including IHC marker rows), `cyto`, and `urine`
  - `grossedAt` / `stainedAt`: optional stage timestamps powering audit and turnaround visibility
- **Per-Service Turnaround SLAs**: Automatically computed from service + panel + priority (1 hr STAT Hematology, 12 hrs Clinical Pathology, 24 hrs Routine Hematology/BMA, 72 hrs Cytopathology, 14 days Histopathology/BMB).

### Interactive Component & State Mapping

- **App Shell**: Holds `selectedService` filter state alongside active view, calculates live nav counts including `grossing`, `staining`, and `reporting`, and routes `onOpenWorkbench(order)` dynamically to the Hematology Workbench or the Service Workbench based on the order's resolved service category.
- **Overview Workflow**: Computes workflow ribbon counts across all statuses (`grossing`, `staining`, `reporting` included in Lab Processing rather than dropped), applies the service filter to metrics and priority queue, and displays each order's service code alongside accession ID and turnaround bar.
- **Sample Collection**: Adds service filter pills, extends container color mapping to all 8 specimen types, adds **Grossing / Staining / Reporting** filter tabs, and renders role-aware, service-aware next actions (e.g., **Open Grossing**, **Open Staining**, **Open Reporting**, **Enter Results** for doctors; **In Lab Processing** read-only note for Technicians).
- **New Sample Modal**: Two-step selection (Service Category → Panels for that service) with live container preview, SLA readout, clinical history input, and post-create navigation tailored to role and service. Consistent teal accent styling replaces the remaining blue checkbox accent.
- **Hematology Workbench**: Scopes its internal queue to Hematology orders only, adds **BM Aspirate** and **BM Biopsy** tabs with complete controlled form state, save-draft / submit-for-sign-off / verify-and-release handlers, and quick-toggle exam findings.
- **Service Workbench**: Receives the active `selectedService` filter and selected order from the app shell, persisting grossing notes, stain/IHC orders, microscopic findings, IHC marker rows (including the Hodgkin preset), cytology reports, and normal/custom Urine Routine Microscopy results directly to Firestore.
- **Doctor Sign-Off Queue**: Adds service filtering and tailored clinical summary lines for BMA, BMB, Histopathology (+ IHC reference), Cytopathology (+ stain list), and Urine Routine Microscopy so reviewers can triage without opening every chart first.
- **Report Dispatch & CSV Export**: Adds service filtering and service labels in the dispatch table, keeps QR/verification code lookup working for all 4 services, and extends CSV export to include the service label and key clinical summary/diagnosis across non-CBC panels.
- **A4 Report Print Modal**: Branches cleanly by requested panel to render faithful PGICH print-ready sections for CBC/PBS/Coag/Special, BMA, BMB, Histopathology (with Gross, Microscopic, Special Stains, and IHC Table), Cytopathology, and Urine Routine Microscopy (4-section table).
- **Security Rules Verification**: Audits the existing flat Firestore rules against the new statuses and fields, keeping Technician writes locked strictly to collection/receive/pre-lab rejection and verified dispatch fields, validated via ESLint before deployment if updated.

### Key Sequences & Integrations

- **End-to-End Sample Lifecycle (Histopathology Example)**:
  1. Register & collect Formalin container (`registered` / `collected`) → Print `H-xxx-YYYY` barcode label.
  2. Receive in lab (`received`) → Resident/Consultant opens **Service Workbench → Grossing** (`grossing`), records blocks/gross exam, orders H&E / special stains / IHC.
  3. Advance to **Staining / IHC** (`staining`) → Complete stains and enter microscopy + IHC interpretation (`reporting` → `pending_verification`).
  4. Doctor verifies and digitally releases (`verified`) with verification code & QR → Technician or doctor prints A4 Histopathology + IHC report and logs ward/counter dispatch.
- **Auth & Existing Setup**: Preserves Email/Password (with verification gate), Phone SMS OTP, Google Sign-In, clean duty-free front sign-up page, and Dr. Soham Das's `junior_resident` profile unchanged.
