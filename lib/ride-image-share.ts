import { Capacitor, registerPlugin } from "@capacitor/core";

const nativeShare = registerPlugin<{
  shareImage(options: { base64: string }): Promise<{ completed: boolean }>;
}>("OOSRideShare");

export type RideImageShareTransport = {
  nativeShare?: (base64: string) => Promise<{ completed: boolean }>;
  canShare?: (data: ShareData) => boolean;
  share?: (data: ShareData) => Promise<void>;
  download?: (file: File) => void;
};

function defaultTransport(): RideImageShareTransport {
  return {
    nativeShare: Capacitor.isPluginAvailable("OOSRideShare")
      ? base64 => nativeShare.shareImage({ base64 }) : undefined,
    canShare: typeof navigator !== "undefined" && navigator.canShare ? data => navigator.canShare(data) : undefined,
    share: typeof navigator !== "undefined" && navigator.share ? data => navigator.share(data) : undefined,
    download: Capacitor.isNativePlatform() ? undefined : file => {
      const url = URL.createObjectURL(file);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = file.name;
      document.body.append(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    },
  };
}

export async function shareRideImage(blob: Blob, filename: string, transport = defaultTransport()): Promise<"shared" | "cancelled" | "saved"> {
  if (blob.type !== "image/png" || blob.size === 0 || blob.size > 8_000_000) {
    throw new Error("Could not share this image. Please create it again.");
  }
  if (transport.nativeShare) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    const result = await transport.nativeShare(btoa(binary));
    return result.completed ? "shared" : "cancelled";
  }
  const file = new File([blob], filename, { type: "image/png" });
  const data: ShareData = { files: [file], title: "Out Of Sight · Ride summary" };
  let supported = false;
  try { supported = Boolean(transport.share && transport.canShare?.(data)); } catch { /* Offer download instead. */ }
  if (supported && transport.share) {
    try { await transport.share(data); return "shared"; }
    catch (error) {
      if (error instanceof Error && error.name === "AbortError") return "cancelled";
      throw new Error("Could not share the image. Please try again.");
    }
  }
  if (transport.download) { transport.download(file); return "saved"; }
  throw new Error("Image sharing needs an updated version of the iPhone app.");
}
