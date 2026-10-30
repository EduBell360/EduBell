-- Event ownership no longer routes solely through childId: childId becomes
-- nullable (an AI-extracted event the deterministic child-matcher couldn't
-- confidently assign lands here instead of being silently dropped), so a
-- new accountId column carries ownership directly. Backfilled from each
-- existing row's child before the NOT NULL constraint is added.

-- AlterTable: add account_id nullable first (existing rows need a value
-- before it can be required), and drop the NOT NULL on child_id.
ALTER TABLE "events" ADD COLUMN "account_id" UUID,
ALTER COLUMN "child_id" DROP NOT NULL;

-- Backfill: every existing event has a child_id today, so this covers all
-- 19 current rows.
UPDATE "events" SET "account_id" = "children"."account_id"
FROM "children"
WHERE "events"."child_id" = "children"."id";

-- Now safe to require it going forward.
ALTER TABLE "events" ALTER COLUMN "account_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "events_account_id_idx" ON "events"("account_id");

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
