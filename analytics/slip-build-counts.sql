CREATE TABLE IF NOT EXISTS slip_build_counts (
  utc_day TEXT PRIMARY KEY,
  total INTEGER NOT NULL CHECK(total >= 0)
);

CREATE TABLE IF NOT EXISTS slip_destination_counts (
  utc_day TEXT NOT NULL,
  destination TEXT NOT NULL CHECK(destination IN ('draftkings','pikkit')),
  total INTEGER NOT NULL CHECK(total >= 0),
  PRIMARY KEY (utc_day,destination)
);

CREATE VIEW IF NOT EXISTS slip_counter_summary AS SELECT
  (SELECT COALESCE(SUM(total),0) FROM slip_build_counts) AS slips_started,
  (SELECT COALESCE(SUM(total),0) FROM slip_destination_counts WHERE destination='draftkings') AS draftkings_opens,
  (SELECT COALESCE(SUM(total),0) FROM slip_destination_counts WHERE destination='pikkit') AS pikkit_opens;
