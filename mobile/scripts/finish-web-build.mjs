import fs from "node:fs";
import { checkIosBackend } from "./check-ios-backend.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const mobile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(mobile, "www");
const iosBuild = process.env.OOS_PLATFORM === "ios";
const iosBackend = JSON.parse(fs.readFileSync(path.join(mobile, "ios-backend.json"), "utf8"));
const manifest = fs.readFileSync(path.join(output, ".vite/manifest.json"));
fs.writeFileSync(path.join(output, "bundle-info.json"), JSON.stringify({
  interface: "bundled", backend: iosBuild ? iosBackend.url : JSON.parse(fs.readFileSync(path.join(mobile, "backend.json"), "utf8")).url,
  platform: iosBuild ? "ios" : "shared",
  iosBackend: iosBackend.url,
  manifestSha256: createHash("sha256").update(manifest).digest("hex"),
  membershipPreview: JSON.parse(fs.readFileSync(path.join(output, "release-features.json"), "utf8")).membershipPreview,
  ...JSON.parse(fs.readFileSync(path.join(output, "release-features.json"), "utf8")),
}, null, 2) + "\n");
if (iosBuild) checkIosBackend(output);
console.log("Packaged OOS screens, Help, and assets. Live data uses the HTTPS backend.");
