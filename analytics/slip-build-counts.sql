CREATE TABLE IF NOT EXISTS slip_build_counts (
  utc_day TEXT PRIMARY KEY,
  total INTEGER NOT NULL CHECK(total >= 0)
);
