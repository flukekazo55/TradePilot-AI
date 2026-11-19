INSERT INTO symbols (ticker, name, exchange) VALUES
  ('F', 'Ford Motor Company', 'NYSE'),
  ('GM', 'General Motors Company', 'NASDAQ'),
  ('TM', 'Toyota Motor Corporation (ADR)', 'NYSE')
ON CONFLICT (ticker) DO UPDATE SET name = EXCLUDED.name, exchange = EXCLUDED.exchange;
