CREATE TABLE IF NOT EXISTS youpi_preview.intent_trial (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  reference uuid NOT NULL UNIQUE,
  amount_paise integer NOT NULL CHECK(amount_paise=100),
  vpa text NOT NULL, qr_name text NOT NULL, mcc text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  launched_at timestamptz,
  bank_utr text UNIQUE CHECK(bank_utr ~ '^[0-9]{12}$'),
  confirmed_at timestamptz,
  CHECK ((bank_utr IS NULL)=(confirmed_at IS NULL))
);
GRANT SELECT,INSERT(reference,amount_paise,vpa,qr_name,mcc),UPDATE(launched_at)
 ON youpi_preview.intent_trial TO youpi_preview_app;
