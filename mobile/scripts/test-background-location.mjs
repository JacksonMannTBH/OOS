import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "oos-location-tests-"));
try {
  // Exercise the production service on macOS with fake OS boundaries. No GPS,
  // phone, application container, or real ride history is accessed by this suite.
  const source = fs.readFileSync(path.join(root, "mobile/ios/App/App/SharedLocationService.swift"), "utf8");
  const start = source.indexOf("@MainActor\nfinal class SharedLocationService:");
  const end = source.indexOf("@objc(OOSLocationPlugin)");
  assert(start >= 0 && end > start, "Locate the complete production location service");
  const service = path.join(temporary, "SharedLocationService.swift");
  fs.writeFileSync(service, "import Foundation\n" + source.slice(start, end));
  const suites = [
    ["service", ["mobile/ios/App/App/SharedLocationPolicy.swift", service, "mobile/ios/Tests/SharedLocationServiceTests.swift"]],
    ["policy", ["mobile/ios/App/App/SharedLocationPolicy.swift", "mobile/ios/Tests/SharedLocationPolicyTests.swift"]],
    ["recovery", ["mobile/ios/App/Shared/RideTrackingData.swift", "mobile/ios/App/Shared/LiveTrackingRecovery.swift", "mobile/ios/Tests/LiveTrackingRecoveryTests.swift"]],
    ["ride", ["mobile/ios/App/Shared/RideMotion.swift", "mobile/ios/App/Shared/RideHistory.swift", "mobile/ios/Tests/RideHistoryTests.swift"]],
  ];
  for (const [name, files] of suites) {
    const executable = path.join(temporary, name);
    execFileSync("swiftc", ["-swift-version", "5", ...files, "-o", executable], { cwd: root, stdio: "inherit" });
    execFileSync(executable, [], { cwd: root, stdio: "inherit" });
  }
  execFileSync(process.execPath, ["--import", "tsx", "--test", "lib/device-location.test.ts",
    "lib/shared-native-location.test.ts", "lib/ride-live-tracking.test.ts", "lib/native-alerts.test.ts"],
  { cwd: root, stdio: "inherit" });
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
