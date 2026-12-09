// Apply only to a downloaded, hash-verified AWS Delivery Lambda bundle.
// The original native AWS backend source is outside this repository.
import { buildSync } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const handler = "async function deliver(db, id, send) {";
const oldCopy = '        title: "Aircraft airborne",\n        body: tail + " took flight",';
const newCopy = "        ...OosTakeoffCopy.takeoffNotificationCopy(tail, d6.payload.model),";

export function restoreTakeoffCopy(source) {
  // Fail closed if another release changed the reviewed delivery implementation.
  if (source.split(handler).length !== 2 || source.split(oldCopy).length !== 2 ||
      source.includes("OosTakeoffCopy")) {
    throw new Error("The deployed delivery code differs from the reviewed version; inspect it before patching.");
  }
  const helper = buildSync({
    entryPoints: [fileURLToPath(new URL("../../lib/aircraft-alerts/notification-copy.ts", import.meta.url))],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "OosTakeoffCopy",
    platform: "node",
    target: "node22",
    legalComments: "none",
  }).outputFiles[0].text;
  return source.replace(handler, `// OOS shared takeoff notification copy\n${helper}\n${handler}`).replace(oldCopy, newCopy);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = process.argv[2];
  if (!directory) throw new Error("Usage: node restore-takeoff-copy.mjs <staged-bundle-directory>");
  const file = resolve(directory, "index.cjs");
  await writeFile(file, restoreTakeoffCopy(await readFile(file, "utf8")));
  console.log("Restored aircraft-specific takeoff notification copy.");
}
