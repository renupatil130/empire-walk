CREATE TABLE job_runs (
  name      text PRIMARY KEY,
  last_run  timestamptz NOT NULL
);
