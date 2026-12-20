-- Keep receipts when a page or historical version is removed or replaced.
-- A code rollback leaves this additive table intact.
CREATE TABLE "note_receipt" (
  "operation_id" uuid PRIMARY KEY NOT NULL,
  "inbox_id" uuid NOT NULL,
  "request_digest" text NOT NULL,
  "accepted_version" integer NOT NULL,
  "accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "note_receipt_digest" CHECK ("request_digest" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "note_receipt_version" CHECK ("accepted_version" > 0)
);
