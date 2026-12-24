CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  credits INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE logins (
  state TEXT PRIMARY KEY,
  challenge TEXT NOT NULL UNIQUE,
  github_verifier TEXT NOT NULL,
  account_id TEXT REFERENCES accounts(id),
  expires INTEGER NOT NULL
);

CREATE TABLE sessions (
  hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  expires INTEGER NOT NULL
);

CREATE TABLE purchases (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  credits INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  stripe_session TEXT UNIQUE,
  paid_at INTEGER
);

CREATE TRIGGER purchase_paid AFTER UPDATE OF paid_at ON purchases
WHEN OLD.paid_at IS NULL AND NEW.paid_at IS NOT NULL
BEGIN
  UPDATE accounts SET credits = credits + NEW.credits WHERE id = NEW.account_id;
END;

CREATE TABLE completions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  reserved INTEGER NOT NULL,
  charged INTEGER,
  total_tokens INTEGER,
  created INTEGER NOT NULL
);

CREATE TRIGGER completion_reserved AFTER INSERT ON completions
BEGIN
  UPDATE accounts SET credits = credits - NEW.reserved WHERE id = NEW.account_id;
END;

CREATE TRIGGER completion_settled AFTER UPDATE OF charged ON completions
WHEN OLD.charged IS NULL AND NEW.charged IS NOT NULL
BEGIN
  UPDATE accounts SET credits = credits + OLD.reserved - NEW.charged WHERE id = NEW.account_id;
END;

CREATE TABLE rate_limits (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id),
  minute INTEGER NOT NULL,
  requests INTEGER NOT NULL
);
