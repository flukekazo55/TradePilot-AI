CREATE TABLE symbols (
  id SERIAL PRIMARY KEY,
  ticker VARCHAR(10) NOT NULL UNIQUE,
  name TEXT NOT NULL,
  exchange TEXT NOT NULL CHECK (exchange IN ('NASDAQ', 'NYSE')),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE watchlist_items (
  id BIGSERIAL PRIMARY KEY,
  symbol_id INTEGER NOT NULL UNIQUE REFERENCES symbols(id),
  notes VARCHAR(2000) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ohlcv_bars (
  id BIGSERIAL PRIMARY KEY,
  symbol_id INTEGER NOT NULL REFERENCES symbols(id),
  timeframe TEXT NOT NULL CHECK (timeframe = '1d'),
  session_date DATE NOT NULL,
  bar_time TIMESTAMPTZ NOT NULL,
  open NUMERIC(20,8) NOT NULL CHECK (open > 0),
  high NUMERIC(20,8) NOT NULL CHECK (high > 0),
  low NUMERIC(20,8) NOT NULL CHECK (low > 0),
  close NUMERIC(20,8) NOT NULL CHECK (close > 0),
  volume BIGINT NOT NULL CHECK (volume >= 0),
  provider TEXT NOT NULL,
  feed TEXT NOT NULL,
  adjustment TEXT NOT NULL CHECK (adjustment = 'unadjusted'),
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (low <= open AND low <= close AND high >= open AND high >= close AND low <= high),
  UNIQUE (symbol_id, timeframe, session_date, provider, feed, adjustment)
);

CREATE TABLE market_data_sync_runs (
  id BIGSERIAL PRIMARY KEY,
  symbol_id INTEGER NOT NULL REFERENCES symbols(id),
  timeframe TEXT NOT NULL CHECK (timeframe = '1d'),
  provider TEXT NOT NULL,
  feed TEXT NOT NULL,
  adjustment TEXT NOT NULL,
  from_date DATE NOT NULL,
  to_date DATE NOT NULL CHECK (to_date >= from_date),
  status TEXT NOT NULL CHECK (status IN ('RUNNING', 'SUCCEEDED', 'FAILED')),
  bar_count INTEGER NOT NULL DEFAULT 0 CHECK (bar_count >= 0),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  data_timestamp TIMESTAMPTZ,
  error_code TEXT,
  error_message TEXT,
  retry_after_seconds INTEGER,
  CHECK ((status = 'RUNNING') = (completed_at IS NULL))
);

CREATE UNIQUE INDEX one_running_sync ON market_data_sync_runs
  (symbol_id, timeframe, provider, feed, adjustment) WHERE status = 'RUNNING';
CREATE INDEX sync_history ON market_data_sync_runs (symbol_id, started_at DESC, id DESC);
