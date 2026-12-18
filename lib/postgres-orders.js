const {isDeepStrictEqual} = require("node:util");

function connect(value) {
  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.password)
    throw Error("Invalid order database configuration");
  const {Pool} = require("pg");
  // Parse only connection fields. URL options cannot weaken certificate verification.
  const pool = new Pool({
    host:url.hostname, port:Number(url.port || 5432),
    user:decodeURIComponent(url.username), password:decodeURIComponent(url.password),
    database:decodeURIComponent(url.pathname.slice(1)), ssl:{rejectUnauthorized:true},
    enableChannelBinding:true, max:4, connectionTimeoutMillis:25000, query_timeout:20000
  });
  pool.on("error",()=>console.error("Order database connection interrupted"));
  return postgresOrders(pool);
}

function postgresOrders(db) {
  let ready;
  async function query(sql, values) {
    try {
      ready ||= db.query(`
        CREATE TABLE IF NOT EXISTS store_orders (
          id text PRIMARY KEY, checkout_key text UNIQUE NOT NULL,
          reference text UNIQUE NOT NULL, bank_reference text UNIQUE,
          payment_id text UNIQUE, body jsonb NOT NULL,
          revision integer NOT NULL DEFAULT 1,
          created_at timestamptz NOT NULL DEFAULT now()
        )`).catch(error=>{ ready=undefined; throw error; });
      await ready;
      return (await db.query(sql,values)).rows.map(r=>({...r.body,revision:r.revision}));
    } catch (error) {
      throw Object.assign(Error("Order storage unavailable"),{status:error.code==="23505"?409:503});
    }
  }
  function conflict() {
    throw Object.assign(Error("Checkout changed. Reload before continuing."),{status:409});
  }
  async function create(order) {
    if (!order.checkoutKey) conflict();
    const [saved]=await query(`INSERT INTO store_orders(id,checkout_key,reference,payment_id,body)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(checkout_key) DO UPDATE
      SET checkout_key=EXCLUDED.checkout_key RETURNING body,revision`,
      [order.id,order.checkoutKey,order.reference,order.paymentId || null,JSON.stringify(order)]);
    if (saved.amount!==order.amount || !isDeepStrictEqual(saved.items,order.items) ||
        !isDeepStrictEqual(saved.delivery,order.delivery) || saved.customer !== order.customer) conflict();
    return saved;
  }
  async function find(id) {
    if (typeof id !== "string") return undefined;
    return (await query("SELECT body,revision FROM store_orders WHERE id=$1",[id]))[0];
  }
  async function change(id, edit) {
    const row=await find(id);
    if (!row) conflict();
    const {revision,...order}=row;
    const original=JSON.stringify(order);
    edit(order,[order]);
    if (original===JSON.stringify(order)) return row;
    const [updated]=await query(`UPDATE store_orders SET body=$1, bank_reference=$2, payment_id=$3,
      revision=revision+1 WHERE id=$4 AND revision=$5 RETURNING body,revision`,
      [JSON.stringify(order),order.utr||order.claim||null,order.paymentId||null,id,revision]);
    if (!updated) conflict();
    return updated;
  }
  return {create,find,change,storage:"PostgreSQL",
    byKey:async key=>(await query("SELECT body,revision FROM store_orders WHERE checkout_key=$1",[key]))[0],
    readOrders:()=>query("SELECT body,revision FROM store_orders ORDER BY created_at")};
}

module.exports = {connect,postgresOrders};
