import { build } from "esbuild";
await build({ entryPoints: ["cloud-backend/src/riders.ts"], outfile: ".local/cloud-functions/riders.js", bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], target: "es2022" });
console.log("Built rider profiles and sharing backend.");
