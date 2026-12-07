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
