import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { webkit } = await import(process.env.OOS_PLAYWRIGHT_MODULE ?? "@playwright/test");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const { outputFiles } = await build({
  bundle: true, write: false, platform: "browser", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_OOS_PLATFORM": '"ios"' },
  alias: { "@": root },
  plugins: [{ name: "mock-profile", setup(build) {
    build.onResolve({ filter: /^@\/lib\/rider-profile-client$/ }, () => ({ path: "profile", namespace: "fixture" }));
    build.onLoad({ filter: /profile/, namespace: "fixture" }, () => ({ contents: `
      export const hasNativeRiderSharing = () => false;
      export const loadRiderProfile = async () => ({ ...window.mapSetup.profile });
      export async function updateRiderProfile(changes) {
        window.mapSetup.writes.push(changes);
        Object.assign(window.mapSetup.profile, changes);
        return { ...window.mapSetup.profile };
      }
    ` }));
  } }],
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import { EliteSettings } from "./components/EliteSettings";
    const existing = new URLSearchParams(location.search).has("existing");
    const fixture = window.mapSetup = { writes: [], profile: {
      id: existing ? "named-profile" : "new-profile", username: existing ? "PrivateRider" : "",
      icon: "eye", elite: true, visible: false, shareSpeed: false,
    } };
    const root = createRoot(document.getElementById("root"));
    let visit = 0;
    fixture.reopen = () => root.render(<EliteSettings key={++visit} />);
    fixture.reopen();
  ` },
});

const server = createServer((request, response) => {
  if (request.url === "/fixture.js") {
    response.setHeader("Content-Type", "application/javascript");
    response.end(outputFiles[0].text);
  } else {
    response.setHeader("Content-Type", "text/html");
    response.end('<!doctype html><div id="root"></div><script src="/fixture.js"></script>');
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = await webkit.launch();
try {
  const page = await browser.newPage();
  await page.goto(url);
  const visibility = page.getByRole("switch", { name: /Visible to other riders/ });
  const speed = page.getByRole("switch", { name: /Share current speed/ });
  const username = page.getByRole("textbox", { name: "Username" });
  await page.waitForFunction(() => {
    const switches = [...document.querySelectorAll('[role="switch"]')];
    return switches.length === 2 && switches.every(input => input.checked);
  });
  assert.deepEqual(await page.getByRole("heading").allTextContents(), ["Your map icon", "Username", "On the map"]);
  assert.match(await page.locator("#elite-sharing-setup").textContent(), /precise location.*current speed/);
  assert.deepEqual(await page.evaluate(() => window.mapSetup.writes), []);

  await speed.uncheck();
  await page.waitForFunction(() => localStorage.getItem("oos_rider_map_setup")?.includes('"shareSpeed":false'));
  await page.evaluate(() => window.mapSetup.reopen());
  await page.waitForFunction(() => document.querySelector('input[aria-label="Username"]:enabled'));
  assert(await visibility.isChecked());
  assert.equal(await speed.isChecked(), false);
  assert.deepEqual(await page.evaluate(() => window.mapSetup.writes), []);
  await username.fill("NewRider");
  await page.getByRole("button", { name: "Save and share", exact: true }).click();
  await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.mapSetup.writes), [{ username: "NewRider", visible: true, shareSpeed: false }]);
  await visibility.uncheck();
  await speed.check();
  assert.deepEqual(await page.evaluate(() => window.mapSetup.writes.slice(1)), [{ visible: false }, { shareSpeed: true }]);
  assert.equal(await visibility.isChecked(), false);
  await page.close();

  const defaults = await browser.newPage();
  await defaults.goto(url);
  await defaults.getByRole("textbox", { name: "Username" }).fill("DefaultRider");
  await defaults.getByRole("button", { name: "Save and share", exact: true }).click();
  await defaults.getByRole("button", { name: "Saved", exact: true }).waitFor();
  assert.deepEqual(await defaults.evaluate(() => window.mapSetup.writes), [{ username: "DefaultRider", visible: true, shareSpeed: true }]);
  await defaults.close();

  const privateSetup = await browser.newPage();
  await privateSetup.goto(url);
  await privateSetup.getByRole("switch", { name: /Visible to other riders/ }).uncheck();
  assert(await privateSetup.getByRole("switch", { name: /Share current speed/ }).isChecked());
  await privateSetup.getByRole("textbox", { name: "Username" }).fill("HiddenRider");
  await privateSetup.getByRole("button", { name: "Save", exact: true }).click();
  await privateSetup.getByRole("button", { name: "Saved", exact: true }).waitFor();
  assert.deepEqual(await privateSetup.evaluate(() => window.mapSetup.writes), [{ username: "HiddenRider", visible: false, shareSpeed: true }]);
  await privateSetup.close();

  const existing = await browser.newPage();
  await existing.goto(`${url}/?existing=1`);
  await existing.waitForFunction(() => document.querySelector('input[aria-label="Username"]')?.value === "PrivateRider");
  assert.deepEqual(await existing.getByRole("switch").evaluateAll(inputs => inputs.map(input => input.checked)), [false, false]);
  assert.deepEqual(await existing.evaluate(() => window.mapSetup.writes), []);
  console.log("PASS Elite map setup defaults, consent, saved opt-outs, independent switches, and settings order");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
