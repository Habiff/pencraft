-- Billing reversal support for full refunds and disputes.
-- Apply after 0001_cloud.sql. Existing purchases keep NULL payment intents
-- until their checkout.session.completed event is seen again; unmatched
-- refunds and partial refunds stay manual operator reconciliation.

ALTER TABLE purchases ADD COLUMN stripe_payment_intent TEXT;
ALTER TABLE purchases ADD COLUMN reversed_at INTEGER;
ALTER TABLE purchases ADD COLUMN reversal_kind TEXT;

CREATE INDEX purchases_payment_intent ON purchases(stripe_payment_intent);

CREATE TRIGGER purchase_reversed AFTER UPDATE OF reversed_at ON purchases
WHEN OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL
BEGIN
  UPDATE accounts SET credits = credits - NEW.credits WHERE id = NEW.account_id;
END;
