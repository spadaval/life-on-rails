ALTER TABLE "time_block" ADD COLUMN "rule_id" uuid;--> statement-breakpoint
ALTER TABLE "time_block" ADD CONSTRAINT "time_block_rule_id_attribution_rule_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."attribution_rule"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- An uncommitted block keeps the rule that labelled it, which the pending proposal used to carry.
UPDATE "time_block" b SET "rule_id" = r."id"
FROM "proposal" p JOIN "attribution_rule" r ON r."id"::text = p."payload"->>'rule_id'
WHERE p."time_block_id" = b."id" AND p."status" = 'pending' AND NOT b."committed";
--> statement-breakpoint
-- Tasks imported from Google Tasks stop syncing (lor-00gq), so they leave the lists. The rows and their commitments stay.
UPDATE "intent" SET "status" = 'archived', "archived_at" = now(), "updated_at" = now() WHERE "google_task_id" IS NOT NULL AND "status" <> 'archived';
