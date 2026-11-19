CREATE TABLE learning_practice_accounts (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  scenario_id TEXT NOT NULL CHECK (scenario_id = 'first-share-v1'),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  day_index SMALLINT NOT NULL DEFAULT 0 CHECK (day_index BETWEEN 0 AND 5),
  cash NUMERIC(20,8) NOT NULL DEFAULT 1000 CHECK (cash >= 0),
  entry_price NUMERIC(20,8) CHECK (entry_price > 0),
  realized_pnl NUMERIC(20,8) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE learning_practice_trades (
  id BIGSERIAL PRIMARY KEY,
  account_id SMALLINT NOT NULL REFERENCES learning_practice_accounts(id),
  action TEXT NOT NULL CHECK (action IN ('BUY', 'SELL')),
  day_index SMALLINT NOT NULL CHECK (day_index BETWEEN 0 AND 5),
  price NUMERIC(20,8) NOT NULL CHECK (price > 0),
  realized_pnl NUMERIC(20,8),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO learning_practice_accounts (id, scenario_id) VALUES (1, 'first-share-v1');
