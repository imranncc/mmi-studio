CREATE TABLE coach_jobs (
 id text PRIMARY KEY NOT NULL, user_id text NOT NULL, request text NOT NULL,
 payload text, fingerprint text NOT NULL, state_revision integer NOT NULL,
 status text NOT NULL, created_at integer NOT NULL, updated_at integer NOT NULL,
 lease text, completion_key text, result text, error text
);
--> statement-breakpoint
CREATE UNIQUE INDEX coach_one_active ON coach_jobs(user_id) WHERE status IN ('queued','running');
--> statement-breakpoint
CREATE TABLE bridge_hosts (id integer PRIMARY KEY NOT NULL, seen_at integer NOT NULL, status text NOT NULL);
