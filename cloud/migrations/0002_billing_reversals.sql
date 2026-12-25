-- Billing reversal support for full refunds and disputes.
-- Apply after 0001_cloud.sql. Purchases created before this migration keep a
-- NULL payment intent: a later checkout.session.completed replay does not
-- backfill it because fulfillment only updates rows with paid_at IS NULL, so
-- refunds and disputes for those purchases stay manual operator reconciliation
-- (see cloud/README.md). Unmatched and partial refunds also stay manual.

ALTER TABLE purchases ADD COLUMN stripe_payment_intent TEXT;
ALTER TABLE purchases ADD COLUMN reversed_at INTEGER;
ALTER TABLE purchases ADD COLUMN reversal_kind TEXT;

CREATE INDEX purchases_payment_intent ON purchases(stripe_payment_intent);

-- Subtract the purchase credits once, and only for a paid purchase whose
-- reversed_at changes from NULL to a timestamp. Unpaid rows never subtract.
CREATE TRIGGER purchase_reversed AFTER UPDATE OF reversed_at ON purchases
WHEN OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL AND NEW.paid_at IS NOT NULL
BEGIN
  UPDATE accounts SET credits = credits - NEW.credits WHERE id = NEW.account_id;
END;
