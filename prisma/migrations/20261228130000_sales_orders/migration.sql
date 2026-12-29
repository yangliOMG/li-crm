BEGIN;

-- CreateTable
CREATE TABLE "SalesOrder" (
    "id" SERIAL NOT NULL,
    "visitId" TEXT NOT NULL,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "prepaidAmount" DECIMAL(12,2) NOT NULL,
    "salesNotes" TEXT,
    "productionNotes" TEXT,
    "afterSalesNotes" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesOrder_amounts_valid" CHECK ("totalAmount" > 0 AND "prepaidAmount" BETWEEN 0 AND "totalAmount"),
    CONSTRAINT "SalesOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderProduct" (
    "orderId" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT,
    "productionDate" DATE NOT NULL,

    CONSTRAINT "OrderProduct_position_positive" CHECK ("position" > 0),
    CONSTRAINT "OrderProduct_pkey" PRIMARY KEY ("orderId","position")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_visitId_key" ON "SalesOrder"("visitId");

-- CreateIndex
CREATE INDEX "SalesOrder_deliveredAt_idx" ON "SalesOrder"("deliveredAt");

-- CreateIndex
CREATE INDEX "OrderProduct_productionDate_idx" ON "OrderProduct"("productionDate");

-- AddForeignKey
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderProduct" ADD CONSTRAINT "OrderProduct_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
