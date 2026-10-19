/*
  Warnings:

  - You are about to drop the column `defaultTaxRateBps` on the `BusinessSettings` table. All the data in the column will be lost.
  - You are about to drop the column `taxLabel` on the `BusinessSettings` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "BusinessSettings" DROP COLUMN "defaultTaxRateBps",
DROP COLUMN "taxLabel",
ALTER COLUMN "currency" SET DEFAULT 'CAD',
ALTER COLUMN "timezone" SET DEFAULT 'America/Toronto';

-- CreateTable
CREATE TABLE "TaxRate" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "ratePerMillion" INTEGER NOT NULL,
    "registrationNumber" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TaxRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TaxRate_code_key" ON "TaxRate"("code");

-- Un taux est compris entre 0 % et 100 % (en millionièmes).
ALTER TABLE "TaxRate" ADD CONSTRAINT "TaxRate_ratePerMillion_range"
  CHECK ("ratePerMillion" >= 0 AND "ratePerMillion" <= 1000000);

-- Données de référence : taxes de vente applicables au Québec (à confirmer avec le
-- comptable de l'entreprise ; numéros d'inscription à renseigner dans Paramètres).
INSERT INTO "TaxRate" ("id", "code", "label", "ratePerMillion", "sortOrder", "updatedAt") VALUES
  ('tax_tps', 'TPS', 'TPS', 50000, 1, CURRENT_TIMESTAMP),
  ('tax_tvq', 'TVQ', 'TVQ', 99750, 2, CURRENT_TIMESTAMP);
