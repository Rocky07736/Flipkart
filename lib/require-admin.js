const { timingSafeEqual } = require("crypto");
const fs = require("node:fs");

function credential(name) {
  if (process.env[name] !== undefined) return process.env[name];
  if (process.env.RENDER !== "true") return "";
  try {
    return fs.readFileSync("/etc/secrets/" + name, "utf8").replace(/\r?\n$/, "");
  } catch {
    return "";
  }
}

const password = credential("ADMIN_PASSWORD");
const expectedUsername = credential("ADMIN_USERNAME") || (process.env.RENDER === "true" ? "" : "admin");

function matchesSecret(actual, expected) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

function requireAdmin(req, res, next) {
  if (!password.trim() || !expectedUsername.trim() || expectedUsername.includes(":") ||
      /[\r\n]/.test(password + expectedUsername)) {
    return res.status(503).send("Admin is disabled. Check the server credentials.");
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

  if (!matchesSecret(username, expectedUsername) || !matchesSecret(providedPassword, password)) {
    res.set("WWW-Authenticate", 'Basic realm="Rocky Kumar Admin", charset="UTF-8"');
    return res.status(401).send("Admin sign-in required.");
  }
  next();
}

module.exports = requireAdmin;
