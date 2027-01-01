-- Accounting: non-stock expenses. Stock purchases come from Inventory.
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "payee" TEXT NOT NULL,
    "payeeTin" TEXT,
    "invoiceNo" TEXT,
    "grossCentavos" INTEGER NOT NULL,
    "vatClass" TEXT NOT NULL DEFAULT 'NONE',
    "inputVatCentavos" INTEGER NOT NULL DEFAULT 0,
    "ewtCentavos" INTEGER NOT NULL DEFAULT 0,
    "ewtRate" INTEGER,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Expense_date_idx" ON "Expense"("date");
CREATE INDEX "Expense_category_date_idx" ON "Expense"("category", "date");
