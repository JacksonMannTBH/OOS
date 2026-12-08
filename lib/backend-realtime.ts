import { RealtimeClient } from "@supabase/realtime-js";
import backend from "../mobile/backend.json";
import { usesAppleBackend } from "./apple-backend";

export function createBackendRealtimeClient(): RealtimeClient | null {
  if (usesAppleBackend()) return null;
  return new RealtimeClient(`${new URL(backend.url).origin}/realtime/v1`, {
    params: { apikey: backend.publishableKey },
    accessToken: async () => null,
  });
}
