CREATE TABLE IF NOT EXISTS youpi_preview.intent_profile(
  merchant_id text PRIMARY KEY REFERENCES youpi_preview.merchants(id) CHECK(merchant_id='preview'),
  vpa text NOT NULL, qr_name text NOT NULL, mcc text NOT NULL CHECK(mcc ~ '^[0-9]{4}$')
);
GRANT SELECT ON youpi_preview.intent_profile TO youpi_preview_app;
