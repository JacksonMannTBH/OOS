import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const mobile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backend = JSON.parse(fs.readFileSync(path.join(mobile, "ios-backend.json"), "utf8"));
if (new URL(backend.url).protocol !== "https:") throw new Error("Use an HTTPS iOS backend endpoint.");
const swift = fs.readFileSync(new URL("./AppBackend.swift.template", import.meta.url), "utf8")
    .replace("__BACKEND_URL__", JSON.stringify(backend.url));
const target = path.join(mobile, "ios/App/Shared/AppBackend.swift");
if (process.argv.includes("--check")) {
    if (fs.readFileSync(target, "utf8") !== swift) throw new Error("Run node scripts/generate-backend-config.mjs before building iOS.");
} else fs.writeFileSync(target, swift);
