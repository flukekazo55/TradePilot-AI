CREATE TABLE investment_stock_filings (
  code TEXT NOT NULL,
  period_end DATE NOT NULL,
  filed_on DATE NOT NULL CHECK (filed_on >= period_end),
  source_url TEXT NOT NULL CHECK (length(source_url) <= 2048),
  statement_values JSONB NOT NULL CHECK (jsonb_typeof(statement_values) = 'object'),
  PRIMARY KEY (code, period_end, filed_on)
);
