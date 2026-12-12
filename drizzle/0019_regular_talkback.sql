CREATE TABLE "checkin" (
	"id" uuid PRIMARY KEY NOT NULL,
	"t" timestamp with time zone NOT NULL,
	"mood" integer,
	"energy" integer,
	"note" text,
	"via" text DEFAULT 'ui' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkin_something" CHECK ("checkin"."mood" IS NOT NULL OR "checkin"."energy" IS NOT NULL),
	CONSTRAINT "checkin_mood_range" CHECK ("checkin"."mood" BETWEEN 1 AND 5),
	CONSTRAINT "checkin_energy_range" CHECK ("checkin"."energy" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE INDEX "checkin_t_idx" ON "checkin" USING btree ("t");