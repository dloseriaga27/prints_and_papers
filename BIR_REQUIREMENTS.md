# BIR / Philippine Tax Requirements

> **Status: nothing here is verified yet.**
>
> This file exists to record tax and reporting requirements **together with the
> authoritative source and the date it was checked**. Per
> [CLAUDE.md](CLAUDE.md), the system must not assume a VAT status, tax rate,
> filing form or invoice regime, and must not hard-code a tax regime without
> confirming the business configuration.
>
> No requirements have been researched or confirmed as of 2026-08-13. Nothing
> below should be treated as fact until it has a source and a date.

## Scope boundary

This application produces **BIR-ready records and reports**. It is **not** a
government filing system, and it must not claim automatic BIR filing unless an
official, verified integration is actually implemented.

## Open questions — needed from the business

These block Phase 3 (business/tax configuration) and Phase 12 (BIR-ready
reporting). They cannot be guessed:

| # | Question | Needed for |
| --- | --- | --- |
| 1 | Registered business name and trade name | Business profile, report headers |
| 2 | TIN and RDO code | Business profile, report headers |
| 3 | Taxpayer classification (e.g. sole proprietor / corporation) | Tax configuration |
| 4 | **VAT status** — VAT-registered or Non-VAT / percentage tax? | Every price, invoice and report |
| 5 | If VAT-registered: applicable rate(s) and effective dates | Tax rates table |
| 6 | If Non-VAT: applicable percentage tax treatment | Tax rates table |
| 7 | Income tax regime (e.g. graduated vs 8% option, if applicable) | Reporting |
| 8 | Accounting period (calendar or fiscal, and start month) | Tax periods |
| 9 | Invoice/receipt regime currently authorised (manual, loose-leaf, CAS/POS) | Document numbering, invoice design |
| 10 | Any existing Authority to Print / permit details and serial ranges | Document numbering |
| 11 | Which returns the business actually files, and at what frequency | Quarterly/annual reports |
| 12 | Whether withholding tax applies (as agent or subject) | Payments, expenses |
| 13 | Zero-rated or exempt sales categories that apply in practice | Tax categories |

## Design constraints already committed to

Independent of the answers above, the schema and reporting must satisfy:

- **Tax settings are configurable, never hard-coded.**
- **Tax settings are historically reproducible** — a report for a past period
  must use the rates and configuration that were in force *then*, not today's.
  This implies effective-dated tax rates, not a single mutable value.
- **Every report total is traceable** to source transactions:
  `Annual → Quarter → Invoice → Invoice Item → Payment/Adjustment`.
- **Tax periods have `OPEN` / `UNDER_REVIEW` / `LOCKED` states**; locked periods
  require an authorised adjustment or reversal procedure rather than edits.
- **Finalised records are never silently edited** — voids, cancellations,
  refunds, reversals and adjustments are separate audited records.
- **Tax setting changes are audited** (`TAX_SETTING_CHANGED`).

## Verification log

Record every requirement here as it is confirmed. Do not add a row without a
source and a date.

| Date checked | Requirement | Source (official) | Notes |
| --- | --- | --- | --- |
| _(none yet)_ | | | |

## Before implementing any specific BIR form

1. Verify the current official requirement from an authoritative BIR source.
2. Record it in the verification log above with the source and date.
3. Only then implement, and label management estimates distinctly from formal
   accounting figures.
