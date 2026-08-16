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
| 9b | **Invoice authorisation** | **BIR-printed booklets** → `MANUAL_ATP` |
| 9c | **Document issued today** (2026-08-16) | **Acknowledgement Receipt**, until the business is registered to issue BIR invoices — see the warning below |
| 11 | Filing frequency | **Quarterly and annual** |
| 14 | Registered address | **P2 Bañadero, Daraga, Albay** |

> **An acknowledgement receipt is not a BIR sales invoice.** It is a
> *supplementary* document under RR 7-2024: it records that money changed
> hands, it does not discharge the obligation to issue an invoice, and a
> customer cannot claim input tax against it. The system therefore numbers it
> from its own `AR-` series (no Authority to Print applies), never from the
> invoice series, and labels it as supplementary on the dashboard and in
> Settings. This is a stopgap the business chose while it gets registered —
> confirm with the accountant what is owed for the period it covers.
>
> Switching is one action: Settings → *Document issued to customers* →
> **Sales Invoice**, from a chosen date. It supersedes rather than edits, so a
> past period still reports what was genuinely issued then.

The business also asked that the **3% be changeable to another rate later**.
That is why rates are effective-dated rather than a constant: Settings →
*Change the rate* closes the current rate on the day the new one starts, so a
past quarter still reports at the rate that applied then.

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
| 10 | **Authority to Print number, date and authorised serial range** (the first and last invoice numbers printed on the booklets) | Document numbering | **Not blocking today**, because acknowledgement receipts are being issued instead. Required before switching to sales invoices — enter in Settings → *Invoice booklet range*. Until then, issuing an *invoice* number deliberately fails rather than inventing a serial |
| 9d | **Which registration is being pursued** — an Authority to Print for booklets, or a CAS/POS permit for a system-generated series ("BIR digital receipt") | Which numbering path to enable | No; both are already modelled (`MANUAL_ATP` / `LOOSE_LEAF` vs `CAS` / `POS`) |
| 7 | **Income tax regime — graduated, or the 8% option?** | Whether percentage tax is due at all | **Yes, for reporting.** Electing 8% means no 2551Q is filed. Currently unset, which correctly defaults to "percentage tax applies" |
| 2b | RDO code | Report headers, returns | No; field is nullable |
| 3 | Taxpayer classification (sole proprietor / corporation / …) | Tax configuration | No |
| 12 | Whether withholding tax applies (as agent or subject) | Payments, expenses | No |
| 13 | Zero-rated or exempt sales categories that apply in practice | Tax categories | No |
| 14b | Postal code for the registered address | Invoice header completeness | No |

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
| 2026-08-16 | Under RR 7-2024 the **Sales Invoice is the primary sales document**. An **Acknowledgement Receipt is a supplementary document**: it is not a substitute for an invoice, and a buyer cannot use it to claim input tax | [Taxumo — from ORs to Invoices](https://taxumo.com/blog/frequently-asked-questions-on-rr-7-2024/), [Taxumo — transitioning to invoices](https://taxumo.com/blog/bir-rules-on-receipts-transitioning-to-invoices/), [MPM on RR 11-2024](https://mpm.ph/rr-11-2024/) | The business issues acknowledgement receipts until it is registered to issue invoices. `SalesDocumentType` records which, effective-dated |
| 2026-08-16 | A supplementary document in use must carry **"THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX"** on its face | [Taxumo — transitioning to invoices](https://taxumo.com/blog/bir-rules-on-receipts-transitioning-to-invoices/), [Grant Thornton](https://www.grantthornton.com.ph/insights/articles-and-updates1/tax-notes/clarification-on-the-invoicing-requirements-per-rr-no-7-2024-as-amended-by-rr-no-11-2024/) | Same wording already stored as `invoiceNotice`; it now covers both cases |
| 2026-08-16 | 2551Q Schedule 1 uses **ATC `PT 010`** for percentage tax under NIRC Sec. 116, at either the 3% or the 1% rate | [MPM 2551Q guide](https://mpm.ph/bir-form-2551q-guide-to-nonvat-taxpayer/) | `ATC_SECTION_116` in `src/lib/bir/return-2551q.ts` |
| 2026-08-16 | The return works **Taxable Amount × Tax Rate = Tax Due**, less **Creditable Percentage Tax Withheld** (BIR Form 2307) and tax credits, giving **Tax Still Payable**; surcharge, interest and compromise are added to give **Total Amount Payable** | [MPM 2551Q guide](https://mpm.ph/bir-form-2551q-guide-to-nonvat-taxpayer/), [Taxumo computation help](http://help.taxumo.com/en/articles/8869220-how-do-i-compute-the-percentage-tax-for-bir-form-2551q), [BIR guidelines PDF](https://bir-cdn.bir.gov.ph/local/pdf/2551Q_%20Jan%202018%20Guide.pdf) | `compute2551Q`. **The BIR PDF could not be parsed**, so the line names come from secondary sources — re-check against the form itself before filing |
| 2026-08-16 | The tax base is **gross sales, receipts or earnings** for the quarter | [Taxumo computation help](http://help.taxumo.com/en/articles/8869220-how-do-i-compute-the-percentage-tax-for-bir-form-2551q) | Taken as documents issued in the quarter, voided excluded — the same basis as the sales figure on `/reports` |
| 2026-08-13 | Exceeding **₱3,000,000** annual gross sales requires VAT registration | [Orkids guide](https://orkids.ph/guides/percentage-tax-philippines), [Emerhub](https://emerhub.com/philippines/philippines-vat-calculator/) | Not yet implemented — see follow-ups in DEVELOPMENT_PLAN.md |

## What the 2551Q worksheet does and does not do

`/bir` prepares the figures BIR Form 2551Q asks for, from this system's own
records, so they can be checked and keyed into eBIRForms or handed to the
accountant. It is **not** a filing system: nothing is transmitted to the BIR,
and the page says so on every visit.

What it deliberately refuses to do:

- **Compute anything for a period with no configuration in force.** The seeded
  configuration starts 2026-01-01; ask for 2022 and the page explains rather
  than guessing a regime that never applied.
- **Compute anything under the 8% income tax option**, which is in lieu of
  percentage tax — a business on 8% files no 2551Q at all.
- **Assume the income tax regime.** It is unrecorded, so every figure carries a
  warning that electing 8% would remove the obligation entirely.
- **Track creditable withholding.** Nothing in the system records a BIR Form
  2307, so that line shows nil and says it must be entered on the return itself.
- **Account for declared holidays.** Weekend deadlines are shifted; holidays are
  not tracked, and the page says so rather than implying a date it cannot know.

## Before implementing any specific BIR form

1. Verify the current official requirement from an authoritative BIR source.
2. Record it in the verification log above with the source and date.
3. Only then implement, and label management estimates distinctly from formal
   accounting figures.
