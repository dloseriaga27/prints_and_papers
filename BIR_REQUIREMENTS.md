# BIR / Philippine Tax Requirements

> **Status: registration confirmed by the business; supporting rules checked
> against published secondary sources, not against BIR issuances directly.**
>
> This file exists to record tax and reporting requirements **together with the
> authoritative source and the date it was checked**. Per
> [CLAUDE.md](CLAUDE.md), the system must not assume a VAT status, tax rate,
> filing form or invoice regime, and must not hard-code a tax regime without
> confirming the business configuration.
>
> Everything in the verification log below was checked on 2026-08-13 against
> published guidance (accounting firms, tax advisories) and, where linked, a BIR
> circular digest. **Before the first real filing, each row must be re-checked
> against the BIR issuance itself.** Nothing here is a substitute for the
> business's accountant.

## Scope boundary

This application produces **BIR-ready records and reports**. It is **not** a
government filing system, and it must not claim automatic BIR filing unless an
official, verified integration is actually implemented.

## Answers from the business — 2026-08-13

| # | Question | Answer |
| --- | --- | --- |
| 1 | Registered business name and trade name | **Prints and Papers By Kris**; trade name **P&P by K** |
| 2 | TIN | **669-891-847-00000** (branch code `00000`, head office) |
| 4 | **VAT status** | **Non-VAT, 3% percentage tax** |
| 9 | Sales document | **Sales Invoice** |
| 11 | Filing frequency | **Quarterly and annual** |

Assumption applied where an answer was partial, each one visible in
[src/config/business-defaults.ts](src/config/business-defaults.ts):

- **Calendar accounting period.** "Quarterly and annual" does not by itself fix
  the year start; calendar is assumed, so quarters are Jan–Mar, Apr–Jun, Jul–Sep,
  Oct–Dec.
- **Configuration effective from 2026-01-01**, so the current year's periods
  resolve. This should be the actual BIR registration date. A period before the
  effective date deliberately fails to resolve rather than guessing.

## Still open — needed from the business

| # | Question | Needed for | Blocking? |
| --- | --- | --- | --- |
| 2b | **RDO code** | Report headers, returns | Not blocking; field is nullable |
| 3 | Taxpayer classification (sole proprietor / corporation / …) | Tax configuration | No |
| 7 | **Income tax regime — graduated, or the 8% option?** | Whether percentage tax is due at all | **Yes, for reporting.** Electing 8% means no 2551Q is filed |
| 9b | **Invoice authorisation — manual BIR-printed booklets (ATP), loose-leaf, CAS, or POS?** | Document numbering | **Yes.** Decides whether the system generates invoice numbers or records pre-printed serials |
| 10 | Authority to Print number, date and authorised serial range | Document numbering | **Yes, if manual/loose-leaf** |
| 12 | Whether withholding tax applies (as agent or subject) | Payments, expenses | No |
| 13 | Zero-rated or exempt sales categories that apply in practice | Tax categories | No |
| 14 | Registered business address | **Every invoice** — required by RR 7-2024 | **Yes.** No invoice can be issued without it |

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

| Date checked | Requirement | Source | Notes |
| --- | --- | --- | --- |
| 2026-08-13 | Percentage tax under NIRC Sec. 116 is **3%** of quarterly gross sales for a non-VAT taxpayer under the ₱3M threshold | [Orkids guide](https://orkids.ph/guides/percentage-tax-philippines), [Tax and Accounting Center](https://taxacctgcenter.ph/overview-of-other-percentage-taxes-in-the-philippines/) | Seeded as an effective-dated rate, not a constant |
| 2026-08-13 | The rate was **1%** from 1 July 2020 to 30 June 2023 (CREATE / RA 11534), reverting to 3% on 1 July 2023 | as above | Both rows seeded so a pre-2023 period reproduces correctly |
| 2026-08-13 | Percentage tax is filed on **BIR Form 2551Q**, due the **25th day of the month following the close of the quarter** | [MPM](https://mpm.ph/bir-form-2551q-guide-to-nonvat-taxpayer/), [Taxumo](https://www.taxumo.com/blog/free-tax-guide-everything-about-bir-form-2551q/) | Implemented in `percentageTaxDeadline` |
| 2026-08-13 | A deadline on a Saturday, Sunday or declared holiday moves to the next working day | [BIR Online Tools 2026 calendar](https://bir-online-tools.com/blog/posts/bir-tax-filing-deadlines-calendar-2026/) | `nextWorkingDay` shifts weekends only — **holidays are not tracked** |
| 2026-08-13 | Electing the **8% income tax on gross sales replaces percentage tax** — no 2551Q is filed | [Respicio](https://www.respicio.ph/commentaries/how-to-file-percentage-tax-using-bir-form-2551q-for-newly-registered-self-employed-taxpayers), [Taxumo](https://www.taxumo.com/blog/free-tax-guide-everything-about-bir-form-2551q/) | Encoded in `percentageTaxApplies`. **Open question 7** |
| 2026-08-13 | Percentage tax is the **seller's** tax on gross receipts; a non-VAT seller must **not** charge VAT or add a tax line to an invoice | [PwC Tax Summaries](https://taxsummaries.pwc.com/philippines/corporate/other-taxes), [Triple i Consulting](https://www.tripleiconsulting.com/non-vat-vs-vat-key-differences-philippine-businesses/) | Encoded in `resolveLineTax`: every line is `NON_TAXABLE` |
| 2026-08-13 | A non-VAT invoice must show **"THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX"** in bold on its face (RR 7-2024, RMC 77-2024) | [BIR RMC 77-2024 digest](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024%20Digest.pdf), [Grant Thornton](https://www.grantthornton.com.ph/insights/articles-and-updates1/tax-notes/clarification-on-the-invoicing-requirements-per-rr-no-7-2024-as-amended-by-rr-no-11-2024/) | Stored as configuration, not hard-coded |
| 2026-08-13 | An invoice must carry a **prominent serial number, registered name, TIN, business address**, date, quantity, unit cost and description | as above | Drives the required fields on `BusinessProfile` |
| 2026-08-13 | A non-VAT seller must issue an invoice when a single transaction **exceeds ₱500**, on buyer request at any amount, or once accumulated smaller sales pass ₱500 | [Taxumo RR 7-2024 FAQ](https://taxumo.com/blog/frequently-asked-questions-on-rr-7-2024/) | Stored as `invoiceThreshold` |
| 2026-08-13 | An **Authority to Print must be secured** before an accredited printer prints invoices | [LegalClarity ATP guide](https://legalclarity.org/bir-authority-to-print-atp-requirements-and-how-to-apply/) | `DocumentSequence` records the ATP number and serial range; numbering refuses to run past it |
| 2026-08-13 | Exceeding **₱3,000,000** annual gross sales requires VAT registration | [Orkids guide](https://orkids.ph/guides/percentage-tax-philippines), [Emerhub](https://emerhub.com/philippines/philippines-vat-calculator/) | Not yet implemented — see follow-ups in DEVELOPMENT_PLAN.md |

## Before implementing any specific BIR form

1. Verify the current official requirement from an authoritative BIR source.
2. Record it in the verification log above with the source and date.
3. Only then implement, and label management estimates distinctly from formal
   accounting figures.
