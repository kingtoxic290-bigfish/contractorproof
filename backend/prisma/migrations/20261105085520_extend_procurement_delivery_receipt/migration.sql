-- AlterTable
ALTER TABLE "ProcurementDelivery" ADD COLUMN     "damageNotes" TEXT,
ADD COLUMN     "expectedQuantity" DECIMAL(18,6),
ADD COLUMN     "receivedConfirmed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "receivedQuantity" DECIMAL(18,6),
ADD COLUMN     "shortageNotes" TEXT;
