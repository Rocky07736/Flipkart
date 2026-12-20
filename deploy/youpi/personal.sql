CREATE TABLE IF NOT EXISTS youpi_preview.personal_test(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 vpa text NOT NULL, payee text NOT NULL,
 reference uuid UNIQUE, issued_at timestamptz,
 CHECK ((reference IS NULL)=(issued_at IS NULL))
);
GRANT SELECT, UPDATE(reference,issued_at) ON youpi_preview.personal_test TO youpi_preview_app;
