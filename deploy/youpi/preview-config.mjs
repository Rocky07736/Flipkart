import {readFileSync} from "node:fs";

const key="YOUPI_PREVIEW_DATABASE_URL";
export function previewUrl(env,read=readFileSync) {
  let value=env[key]?.trim();
  if (!value) {
    for (const name of [key,"RockyYoupiPreview.env",".env"]) {
      try {
        const raw=read("/etc/secrets/"+name,"utf8").trim();
        value=raw.match(/^YOUPI_PREVIEW_DATABASE_URL\s*=\s*(.*)$/m)?.[1]?.trim();
        if (!value && name===key) value=raw;
        if (value) break;
      } catch (e) {
        if (e.code!=="ENOENT") throw e;
      }
    }
  }
  return (value || "").replace(/^YOUPI_PREVIEW_DATABASE_URL\s*=\s*/,"").replace(/^(['"])(.*)\1$/,"$2").trim();
}

export function issue(error) {
  switch(error.code) {
    case "28P01": case "28000": return "login_rejected";
    case "42501": return "permission_denied";
    case "42P01": case "3F000": return "schema_missing";
    case "ENOTFOUND": case "ECONNREFUSED": case "ETIMEDOUT": return "connection_failed";
    default: return "storage_check_failed";
  }
}
