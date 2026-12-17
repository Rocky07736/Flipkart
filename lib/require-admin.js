const { timingSafeEqual } = require("crypto");
function matchesSecret(actual, expected) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

function requireAdmin(req, res, next) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    return res.status(503).send("Admin is disabled. Set ADMIN_USERNAME and ADMIN_PASSWORD in the server environment, then restart the app.");
  }

  const authorization = req.get("authorization") || "";
  const [scheme, encodedCredentials] = authorization.split(" ");
  let username = "";
  let providedPassword = "";
  if (scheme === "Basic" && encodedCredentials) {
    const credentials = Buffer.from(encodedCredentials, "base64").toString("utf8");
    const separator = credentials.indexOf(":");
    if (separator >= 0) {
      username = credentials.slice(0, separator);
      providedPassword = credentials.slice(separator + 1);
    }
  }

  const expectedUsername = process.env.ADMIN_USERNAME || "admin";
  if (!matchesSecret(username, expectedUsername) || !matchesSecret(providedPassword, password)) {
    res.set("WWW-Authenticate", 'Basic realm="Rocky Kumar Admin", charset="UTF-8"');
    return res.status(401).send("Admin sign-in required.");
  }
  next();
}

module.exports = requireAdmin;
