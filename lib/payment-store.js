const env = process.env;

function selectStore() {
  if (env.ORDER_DATABASE_URL) {
    try { return require("./postgres-orders").connect(env.ORDER_DATABASE_URL); }
    catch { throw Error("Invalid ORDER_DATABASE_URL. Check the server configuration."); }
  }
  const local = require("./order-store");
  const hosted = env.RENDER==="true" || env.NODE_ENV==="production";
  const disk = env.ORDERS_PATH?.startsWith("/var/data/");
  return {
    storage:hosted && !disk ? "Temporary storage. Connect PostgreSQL before accepting payments." :
      env.ORDERS_PATH?.endsWith(".sqlite") ? "Local SQLite" : "Local order file",
    create:local.create, readOrders:local.readOrders,
    find:id=>local.readOrders().find(o=>o.id===id),
    change(id,edit) {
      const rows=local.readOrders();
      const order=rows.find(o=>o.id===id);
      if (!order) throw Object.assign(Error("Unknown order"),{status:409});
      edit(order,rows);
      local.writeOrders(rows);
      return order;
    }
  };
}
module.exports=selectStore();
