-- Apply once as the preview schema owner.
UPDATE youpi_preview.merchants SET business_name='Rocky Kumar (simulation)',updated_at=now()
 WHERE id='preview' AND business_name='Simulation';
GRANT SELECT(id,business_name) ON youpi_preview.merchants TO youpi_preview_app;
GRANT SELECT, INSERT, UPDATE(attempt_count,response_status,is_successful,next_retry_at)
 ON youpi_preview.webhook_deliveries TO youpi_preview_app;
CREATE TABLE IF NOT EXISTS youpi_preview.preview_receipts (
  payment_id text PRIMARY KEY REFERENCES youpi_preview.payment_sessions(id),
  delivery_id text UNIQUE NOT NULL,
  status text NOT NULL CHECK(status='MANUAL_REVIEW')
);
GRANT INSERT, SELECT ON youpi_preview.preview_receipts TO youpi_preview_app;
