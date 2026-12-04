ALTER TABLE "intent" ADD COLUMN "last_change_summary" text;--> statement-breakpoint
ALTER TABLE "intent" ADD COLUMN "last_change_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "intent" ADD COLUMN "next_step_summary" text;