CREATE TABLE hosted_workspace_sessions (
  token_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);

CREATE INDEX hosted_workspace_sessions_expiry ON hosted_workspace_sessions (expires_at);
