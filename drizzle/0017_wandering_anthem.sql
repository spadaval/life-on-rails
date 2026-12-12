ALTER TYPE "public"."block_origin" ADD VALUE 'inferred';--> statement-breakpoint
CREATE TABLE "reconstruct_queue" (
	"day" text PRIMARY KEY NOT NULL,
	"generation" integer DEFAULT 1 NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "time_exclusion" (
	"id" uuid PRIMARY KEY NOT NULL,
	"t_start" timestamp with time zone NOT NULL,
	"t_end" timestamp with time zone NOT NULL,
	"note" text,
	"via" text DEFAULT 'ui' NOT NULL,
	"source_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_exclusion_order" CHECK ("time_exclusion"."t_end" > "time_exclusion"."t_start")
);
--> statement-breakpoint
CREATE TABLE "time_inference" (
	"block_id" uuid PRIMARY KEY NOT NULL,
	"commitment_id" uuid NOT NULL,
	"intent_id" uuid NOT NULL,
	"t_start" timestamp with time zone NOT NULL,
	"t_end" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"reason" text NOT NULL,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "time_inference" ADD CONSTRAINT "time_inference_block_id_time_block_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."time_block"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "time_exclusion_span_idx" ON "time_exclusion" USING btree ("t_start","t_end");