CREATE TABLE investment_fund_watchlist (
  code TEXT PRIMARY KEY,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE investor_profile (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  answers JSONB NOT NULL CHECK (jsonb_typeof(answers) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE investment_prices (
  code TEXT NOT NULL,
  observed_on DATE NOT NULL,
  price NUMERIC(24,8) NOT NULL CHECK (price > 0),
  source_url TEXT NOT NULL CHECK (length(source_url) <= 2048),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (code, observed_on)
);

CREATE TABLE investment_transactions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE,
  occurred_on DATE NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('BUY','SELL','DIVIDEND','DEPOSIT','WITHDRAWAL','FEE')),
  asset TEXT,
  currency TEXT NOT NULL CHECK (currency IN ('THB','USD')),
  platform TEXT NOT NULL CHECK (platform IN ('SCB_EASY','FUND_CLICK','OTHER')),
  amount NUMERIC(24,8) NOT NULL CHECK (amount > 0),
  units NUMERIC(24,8) CHECK (units > 0),
  thb_per_usd NUMERIC(24,8) CHECK (thb_per_usd > 0),
  funding TEXT NOT NULL CHECK (funding IN ('EXTERNAL','CASH')),
  reference TEXT NOT NULL DEFAULT '',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((currency = 'USD') = (thb_per_usd IS NOT NULL)),
  CHECK ((kind IN ('BUY','SELL')) = (units IS NOT NULL)),
  CHECK ((kind IN ('BUY','SELL','DIVIDEND')) = (asset IS NOT NULL)),
  CHECK (kind NOT IN ('DEPOSIT','WITHDRAWAL') OR funding = 'CASH')
);
CREATE INDEX investment_transactions_chronology ON investment_transactions (occurred_on, id);

CREATE TABLE investment_audit (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event TEXT NOT NULL,
  record_count INTEGER NOT NULL CHECK (record_count >= 0),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
