import {readFileSync} from "node:fs";

const key="YOUPI_PREVIEW_DATABASE_URL";
export function previewSource(env,read=readFileSync) {
  // Prefer the dedicated file so an older dashboard value cannot shadow it.
  for(const name of ["RockyYoupiPreview.env",key,"environment",".env"]) {
    try {
      const raw=(name==="environment" ? env[key] || "" : read("/etc/secrets/"+name,"utf8")).trim();
      const entry=raw.match(/^YOUPI_PREVIEW_DATABASE_URL[ \t]*=[ \t]*(.*)$/m);
      const value=(entry ? entry[1] : name===".env" ? "" : raw).trim().replace(/^(['"])(.*)\1$/,"$2").trim();
      if(value) return {value,source:name};
    } catch(e) { if(e.code!=="ENOENT") throw e; }
  }
  return {value:"",source:"missing"};
}
export const previewUrl=(env,read)=>previewSource(env,read).value;
export function validate(value) {
  let parsed;
  try { parsed=new URL(value); } catch { return "malformed_url"; }
  if(parsed.protocol!=="postgresql:") return "expected_postgresql_url";
  if(!parsed.hostname.endsWith(".neon.tech")) return "invalid_neon_host";
  if(parsed.username!=="youpi_preview_app") return "wrong_database_user";
  if(!parsed.password) return "missing_database_password";
  if(!parsed.pathname.slice(1)) return "missing_database_name";
  return null;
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
