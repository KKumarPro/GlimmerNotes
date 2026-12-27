ALTER TABLE "pets" ALTER COLUMN "species" SET DEFAULT 'Nuvari';--> statement-breakpoint
UPDATE "pets" SET "species" = 'Nuvari' WHERE "species" = 'Cosmic Fairy';
