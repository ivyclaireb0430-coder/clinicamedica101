-- Direct cost per service: supplies and medicines from Inventory used by one service.
-- CreateTable
CREATE TABLE "ServiceCost" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "matchText" TEXT NOT NULL,
    "pricePhp" INTEGER,
    "seniorPricePhp" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceCost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceSupply" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "ServiceSupply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCost_name_key" ON "ServiceCost"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceSupply_serviceId_itemId_key" ON "ServiceSupply"("serviceId", "itemId");

-- AddForeignKey
ALTER TABLE "ServiceSupply" ADD CONSTRAINT "ServiceSupply_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "ServiceCost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceSupply" ADD CONSTRAINT "ServiceSupply_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Services and prices from the owner (Jan 1 2027). The listed amounts are what senior citizens and PWDs pay
-- (VAT-exempt, discount already taken off). Regular price = senior/PWD price / 0.80 x 1.12 (owner: regular UBI is
-- ₱8,400 for ₱6,000 senior/PWD); editable in Accounting → Kada service.
INSERT INTO "ServiceCost" ("id", "name", "matchText", "pricePhp", "seniorPricePhp", "active", "updatedAt") VALUES
  ('svc_ubi_ozone', 'UBI + Ozone', 'UBI + Ozone', 8400, 6000, true, CURRENT_TIMESTAMP),
  ('svc_ilib_laser', 'ILIB laser', 'ILIB laser', 4900, 3500, true, CURRENT_TIMESTAMP),
  ('svc_alkaline', 'Alkaline', 'Alkaline', 3500, 2500, true, CURRENT_TIMESTAMP),
  ('svc_high_dose_vitamin_c', 'High dose Vitamin C', 'High dose Vitamin C', 4900, 3500, true, CURRENT_TIMESTAMP),
  ('svc_amino_acid', 'Amino acid', 'Amino acid', 980, 700, true, CURRENT_TIMESTAMP),
  ('svc_thrombo_clear', 'Thrombo-clear', 'Thrombo-clear', 2100, 1500, true, CURRENT_TIMESTAMP),
  ('svc_kidney_cure', 'Kidney Cure', 'Kidney Cure', 2240, 1600, true, CURRENT_TIMESTAMP),
  ('svc_kidney_care', 'Kidney Care', 'Kidney Care', 2240, 1600, true, CURRENT_TIMESTAMP),
  ('svc_collagen', 'Collagen', 'Collagen', 2100, 1500, true, CURRENT_TIMESTAMP),
  ('svc_liver_cure', 'Liver Cure', 'Liver Cure', 2100, 1500, true, CURRENT_TIMESTAMP),
  ('svc_ozone', 'Ozone', 'Ozone', 2100, 1500, true, CURRENT_TIMESTAMP),
  ('svc_rife', 'Rife', 'Rife', 840, 600, true, CURRENT_TIMESTAMP),
  ('svc_anti_inflammatory_keto_trama_or_dexa', 'Anti-inflammatory (keto, trama or dexa)', 'Anti-inflammatory (keto, trama or dexa)', 350, 250, true, CURRENT_TIMESTAMP),
  ('svc_anti_spasm', 'Anti-spasm', 'Anti-spasm', 350, 250, true, CURRENT_TIMESTAMP),
  ('svc_paracetamol', 'Paracetamol', 'Paracetamol', 350, 250, true, CURRENT_TIMESTAMP),
  ('svc_prp', 'PRP', 'PRP', 11200, 8000, true, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;

-- Vector Scan is a promo: ₱3,000 for everyone, VAT included, no senior/PWD discount (Owner, Jan 1 2027).
INSERT INTO "ServiceCost" ("id", "name", "matchText", "pricePhp", "seniorPricePhp", "active", "notes", "updatedAt") VALUES
  ('svc_vector_scan', 'Vector Scan', 'Vector Scan', 3000, NULL, true, 'Promo: ₱3,000 para sa lahat, kasama ang VAT, walang senior/PWD discount.', CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;
