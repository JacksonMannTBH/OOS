import assert from "node:assert/strict";
import test from "node:test";
import { shareRideImage } from "./ride-image-share";

const image = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" });

test("the iPhone transport shares exactly the preview image and respects cancellation", async () => {
  let downloaded = false;
  const transport = {
    nativeShare: async (base64: string) => {
      assert.deepEqual(Buffer.from(base64, "base64"), Buffer.from(await image.arrayBuffer()));
      return { completed: true };
    },
    download: () => { downloaded = true; },
  };
  assert.equal(await shareRideImage(image, "ride.png", transport), "shared");
  assert.equal(await shareRideImage(image, "ride.png", { ...transport, nativeShare: async () => ({ completed: false }) }), "cancelled");
  assert.equal(downloaded, false);
});

test("browser file sharing uses a PNG file and never downloads after cancellation or a share error", async () => {
  let downloads = 0;
  const transport = {
    canShare: () => true,
    share: async (data: ShareData) => {
      const file = data.files![0]!;
      assert.equal(file.type, "image/png");
      assert.equal(file.name, "ride.png");
      assert.deepEqual(await file.arrayBuffer(), await image.arrayBuffer());
    },
    download: () => { downloads++; },
  };
  assert.equal(await shareRideImage(image, "ride.png", transport), "shared");
  assert.equal(await shareRideImage(image, "ride.png", { ...transport,
    share: async () => { throw new DOMException("Cancelled", "AbortError"); } }), "cancelled");
  await assert.rejects(shareRideImage(image, "ride.png", { ...transport,
    share: async () => { throw new Error("Failure"); } }), /Could not share/);
  assert.equal(downloads, 0);
});

test("unsupported browsers can download, but malformed images and unavailable phone sharing fail without side effects", async () => {
  let downloads = 0;
  const transport = { canShare: () => false, download: () => { downloads++; } };
  assert.equal(await shareRideImage(image, "ride.png", transport), "saved");
  assert.equal(downloads, 1);
  for (const blob of [new Blob([], { type: "image/png" }), new Blob(["svg"], { type: "image/svg+xml" }), new Blob([new Uint8Array(8_000_001)], { type: "image/png" })]) {
    await assert.rejects(shareRideImage(blob, "ride.png", transport), /Could not share/);
  }
  assert.equal(downloads, 1);
  await assert.rejects(shareRideImage(image, "ride.png", {}), /updated version/);
});
