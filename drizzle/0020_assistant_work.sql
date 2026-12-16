CREATE TABLE "assistant_work" (
	"id" uuid PRIMARY KEY NOT NULL,
	"origin_key" text NOT NULL,
	"source_thread" text,
	"source_link" text,
	"project" text,
	"title" text NOT NULL,
	"why" text NOT NULL,
	"priority" text NOT NULL,
	"state" text NOT NULL,
	"automatic" boolean DEFAULT false NOT NULL,
	"worker_thread" text,
	"result" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "assistant_work_origin_key_unique" UNIQUE("origin_key"),
	CONSTRAINT "work_state" CHECK ("assistant_work"."state" in ('proposed','ready','needs_you','later','running','done','dismissed')),
	CONSTRAINT "work_priority" CHECK ("assistant_work"."priority" in ('high','normal','low'))
);
--> statement-breakpoint
CREATE INDEX "work_dispatch" ON "assistant_work" USING btree ("state","priority","created_at");
--> statement-breakpoint
-- A task handed off from Goals or Quick Capture keeps its original task ID.
-- All existing writers (including take-back and completion) participate in
-- the same transaction. Unassigned personal tasks never enter the work list.
CREATE FUNCTION lor_task_work() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE assistant_work SET state = 'dismissed', updated_at = now(), version = version + 1,
      history = history || jsonb_build_array(jsonb_build_object('action','task-deleted','at',now(),'from',state))
    WHERE id = OLD.id AND origin_key = 'task:' || OLD.id AND state NOT IN ('done','dismissed');
    RETURN OLD;
  END IF;
  IF NEW.type <> 'task' THEN RETURN NEW; END IF;
  IF NEW.queued_at IS NOT NULL AND NEW.assignee = 'agent' AND NEW.status IN ('active','waiting') THEN
    INSERT INTO assistant_work (id, origin_key, title, why, priority, state, created_at)
    VALUES (NEW.id, 'task:' || NEW.id, NEW.title, coalesce(NEW.description, 'Requested in LoR'), 'normal', 'ready', NEW.queued_at)
    ON CONFLICT (id) DO UPDATE SET title = NEW.title, why = excluded.why, state = 'ready',
      worker_thread = NULL, updated_at = now(), version = assistant_work.version + 1
      WHERE assistant_work.state <> 'running';
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.thread_ref IS NOT NULL AND NEW.assignee='agent' AND NEW.status IN ('active','waiting') AND EXISTS (
      SELECT 1 FROM assistant_work WHERE id=NEW.id AND state='running' AND worker_thread=NEW.thread_ref
    ) THEN RETURN NEW; END IF;
    UPDATE assistant_work SET
      state = CASE WHEN NEW.status = 'done' THEN 'done'
                   WHEN NEW.status = 'later' THEN 'later'
                   WHEN NEW.assignee = 'agent' AND NEW.thread_ref IS NOT NULL AND NEW.status IN ('active','waiting') THEN 'running'
                   ELSE 'dismissed' END,
      worker_thread = NEW.thread_ref, updated_at = now(), version = version + 1,
      result = CASE WHEN NEW.status = 'done' THEN
        (SELECT memo FROM commitment WHERE intent_id = NEW.id AND kind = 'task_done' LIMIT 1)
        ELSE result END
    WHERE id = NEW.id AND (state IN ('ready','running','later')
      OR (state = 'needs_you' AND NEW.status NOT IN ('active','waiting','later')));
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER lor_task_work_change AFTER INSERT OR DELETE OR UPDATE OF queued_at, assignee, status, thread_ref, title, description
ON intent FOR EACH ROW EXECUTE FUNCTION lor_task_work();
--> statement-breakpoint
INSERT INTO assistant_work (id, origin_key, title, why, priority, state, created_at)
SELECT id, 'task:' || id, title, coalesce(description, 'Requested in LoR'), 'normal', 'ready', queued_at
FROM intent WHERE type = 'task' AND assignee = 'agent' AND status IN ('active','waiting') AND queued_at IS NOT NULL;
