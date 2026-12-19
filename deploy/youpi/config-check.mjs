import {previewUrl,issue} from "./preview-config.mjs";
import assert from "node:assert/strict";
const key="YOUPI_PREVIEW_DATABASE_URL";
const fake="postgresql://fixture:sample@db.neon.tech/db?sslmode=require";
const read=files=>path=>{
  if (files[path]) return files[path];
  throw Object.assign(Error(),{code:"ENOENT"});
};
assert.equal(previewUrl({},read({})),"");
assert.equal(previewUrl({[key]:key+"="+fake}),fake);
assert.equal(previewUrl({},read({["/etc/secrets/"+key]:fake})),fake);
assert.equal(previewUrl({},read({"/etc/secrets/RockyYoupiPreview.env":key+'="'+fake+'"'})),fake);
assert.equal(previewUrl({},read({"/etc/secrets/.env":"DATABASE_URL="+fake})),"");
assert.equal(issue({code:"28P01",message:fake}),"login_rejected");
console.log("Configuration checks passed");
