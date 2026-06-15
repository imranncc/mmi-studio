DROP INDEX coach_one_active;
--> statement-breakpoint
CREATE UNIQUE INDEX coach_one_running ON coach_jobs(user_id) WHERE status='running';
--> statement-breakpoint
CREATE UNIQUE INDEX coach_one_recording_operation ON coach_jobs(user_id,json_extract(request,'$.action'),json_extract(request,'$.attempt')) WHERE status IN ('queued','running') AND json_extract(request,'$.action') IN ('transcribe','feedback');
