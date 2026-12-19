-- Apply only in the isolated preview schema.
CREATE UNIQUE INDEX IF NOT EXISTS preview_claim
 ON youpi_preview.payment_sessions (merchant_id,customer_utr)
 WHERE customer_utr IS NOT NULL;
GRANT UPDATE(customer_utr,utr_submitted_at)
 ON youpi_preview.payment_sessions TO youpi_preview_app;
