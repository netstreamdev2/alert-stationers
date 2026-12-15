/**
 * The app's only door to the server. Every response is checked against the shared
 * schemas before the app uses it, every request has a timeout, and release builds
 * talk to the API over HTTPS only.
 */
import { catalogueResponseSchema, type CatalogueResponse } from "@alert/core/public";
import { storesResponseSchema } from "@alert/core/stores";
import Constants from "expo-constants";
import type { z } from "zod";

type StoresResponse = z.infer<typeof storesResponseSchema>;

const REQUEST_TIMEOUT_MS = 12_000;
/** The storefront's port on the dev machine (apps/web: `next dev`). */
const DEV_WEB_PORT = 3000;

export class ApiError extends Error {
  constructor(
    readonly kind: "offline" | "timeout" | "server" | "bad-data" | "update-required",
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Where the API lives. Release builds must set EXPO_PUBLIC_API_URL to an https
 * origin; development falls back to the storefront on the machine running Metro.
 */
function resolveApiOrigin(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) {
    const url = new URL(configured);
    if (!__DEV__ && url.protocol !== "https:") throw new Error("EXPO_PUBLIC_API_URL must be https in release builds");
    return url.origin;
  }
  if (!__DEV__) throw new Error("EXPO_PUBLIC_API_URL is required in release builds");
  // hostUri is "<dev machine>:<metro port>", e.g. "localhost:8081" over adb reverse.
  const host = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";
  return `http://${host}:${DEV_WEB_PORT}`;
}

export const API_ORIGIN = resolveApiOrigin();

/** Product photos are root-relative paths on our own origin (the schema enforces it). */
export function imageUrl(path: string): string {
  return `${API_ORIGIN}${path}`;
}

async function getJson<S extends z.ZodType>(path: string, schema: S, signal?: AbortSignal): Promise<z.infer<S>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);

  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}${path}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new ApiError("timeout", "The server took too long to answer");
    throw new ApiError("offline", error instanceof Error ? error.message : "Network request failed");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }

  if (response.status === 426) throw new ApiError("update-required", "This version of the app is too old");
  if (!response.ok) throw new ApiError("server", `Server answered ${response.status}`);
  if (!response.headers.get("content-type")?.includes("application/json")) throw new ApiError("bad-data", "Unexpected response type");

  const parsed = schema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) {
    // A different contract version means this app is out of date, not that the data is bad.
    const outdated = parsed.error.issues.some((issue) => issue.path[0] === "version");
    throw new ApiError(outdated ? "update-required" : "bad-data", "The server sent data this app can't read");
  }
  return parsed.data;
}

export function fetchCatalogue(signal?: AbortSignal): Promise<CatalogueResponse> {
  return getJson("/api/v1/catalogue", catalogueResponseSchema, signal);
}

export function fetchStores(signal?: AbortSignal): Promise<StoresResponse> {
  return getJson("/api/v1/stores", storesResponseSchema, signal);
}
