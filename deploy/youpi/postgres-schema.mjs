import { readFileSync } from "node:fs";

// Only for the pinned preview revision. Never edit the upstream checkout.
export function postgresSchema() {
  const original = readFileSync(new URL("./upstream/packages/db/src/schema.sql",import.meta.url),"utf8");
  const schema = original.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', "").replace("DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
    "DEFAULT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')")
    .replace(/CREATE TRIGGER IF NOT EXISTS trg_terminal_payment_webhook_outbox[\s\S]*?END;/, ()=>`
CREATE OR REPLACE FUNCTION queue_payment_event() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  INSERT INTO payment_webhook_outbox(payment_id,event_type) VALUES (NEW.id,NEW.status)
  ON CONFLICT (payment_id,event_type) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER trg_terminal_payment_webhook_outbox
AFTER UPDATE OF status ON payment_sessions FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN
('SUCCESS','FAILED','EXPIRED','CANCELLED','OBSERVED_SUCCESS','MANUAL_REVIEW','RECONCILED'))
EXECUTE FUNCTION queue_payment_event();`);
  if (!schema.includes("EXECUTE FUNCTION queue_payment_event()") || /strftime|INSERT OR IGNORE/i.test(schema))
    throw Error("Review upstream SQL before proceeding");
  return schema;
}
