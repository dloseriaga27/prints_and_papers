-- CreateEnum
CREATE TYPE "SalesDocumentType" AS ENUM ('SALES_INVOICE', 'ACKNOWLEDGEMENT_RECEIPT');

-- AlterEnum
ALTER TYPE "DocumentType" ADD VALUE 'ACKNOWLEDGEMENT_RECEIPT';

-- AlterTable
ALTER TABLE "tax_configurations" ADD COLUMN     "sales_document" "SalesDocumentType";

-- ---------------------------------------------------------------------------
-- Backfill.
--
-- Every existing configuration row is set to ACKNOWLEDGEMENT_RECEIPT, which is
-- what the business has decided to issue until it is registered to issue BIR
-- sales invoices. This is a backfill rather than a superseding row because no
-- sales document has ever been issued by this system — there is no history to
-- preserve. From here on the change goes through `changeSalesDocument`, which
-- closes the current configuration and opens a new one, so a past period keeps
-- the document that was genuinely issued then.
--
-- Safe in this transaction: 'ACKNOWLEDGEMENT_RECEIPT' belongs to
-- "SalesDocumentType", created above. The value added to the pre-existing
-- "DocumentType" enum is deliberately NOT used here — PostgreSQL forbids using
-- a newly added enum value in the transaction that added it. The matching
-- document sequence is created by the seed instead.
-- ---------------------------------------------------------------------------
UPDATE "tax_configurations"
   SET "sales_document" = 'ACKNOWLEDGEMENT_RECEIPT'
 WHERE "sales_document" IS NULL;
