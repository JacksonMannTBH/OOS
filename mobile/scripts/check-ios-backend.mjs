import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mobile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const iosBackend = JSON.parse(fs.readFileSync(path.join(mobile, "ios-backend.json"), "utf8"));

export function checkIosBackend(directory) {
  const info = JSON.parse(fs.readFileSync(path.join(directory, "bundle-info.json"), "utf8"));
  if (info.platform !== "ios" || info.backend !== iosBackend.url || info.iosBackend !== iosBackend.url) {
    throw new Error("Build the iPhone interface with build:web:ios or build:web:ios:membership-preview.");
  }
  for (const entry of fs.readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:js|json|html)$/.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    if (/supabase|sb_publishable_|\/realtime\/v1/i.test(fs.readFileSync(file, "utf8"))) {
      throw new Error("Supabase code or configuration entered the iPhone package: " + file);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  checkIosBackend(path.resolve(process.argv[2] ?? path.join(mobile, "www")));
  console.log("Verified AWS-only iPhone backend package.");
}
