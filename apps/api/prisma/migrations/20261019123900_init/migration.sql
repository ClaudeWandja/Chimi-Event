-- CreateTable
CREATE TABLE "BusinessSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "businessName" TEXT NOT NULL DEFAULT 'Chimi Events',
    "legalName" TEXT,
    "addressLines" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "legalIdentifiers" TEXT,
    "currency" CHAR(3) NOT NULL DEFAULT 'EUR',
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Paris',
    "defaultTaxRateBps" INTEGER NOT NULL DEFAULT 2000,
    "taxLabel" TEXT NOT NULL DEFAULT 'TVA',
    "quoteValidityDays" INTEGER NOT NULL DEFAULT 30,
    "invoicePaymentTermsDays" INTEGER NOT NULL DEFAULT 30,
    "quoteTerms" TEXT,
    "invoiceFooter" TEXT,
    "notifyEmail" TEXT,
    "demoMode" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BusinessSettings_pkey" PRIMARY KEY ("id")
);
