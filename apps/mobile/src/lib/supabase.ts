/**
 * The app's database client. It acts as the shopper (a guest until they sign in): Row Level
 * Security and the bag functions' own checks apply to everything it does. Only the publishable
 * key ships in the app; it's public by design.
 *
 * Session tokens live in the platform keystore (expo-secure-store), never in AsyncStorage or
 * logs. A session is larger than SecureStore's 2 KB-per-value guidance, so it's split into chunks.
 */
import type { Database } from "@alert/db/types";
import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";
import { isPickerApp } from "./variant";

const CHUNK = 1800;
// Keys may only use letters, digits, ".", "-" and "_".
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, "_");
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

/**
 * Which session the client is using. The shop app has one ("" keeps its keys as they always were).
 * Alert Picker keeps one per staff member, opened by their PIN (lib/handheld.ts); null is locked:
 * nothing can be read, and nothing is written over.
 */
let slot: string | null = isPickerApp ? null : "";

export function setSessionSlot(next: string | null): void {
  slot = next;
}

const keystore = {
  async getItem(key: string): Promise<string | null> {
    if (slot === null) return null;
    const base = safeKey(slot + key);
    const count = Number(await SecureStore.getItemAsync(`${base}.n`, options));
    if (!count) return null;
    const parts: string[] = [];
    for (let i = 0; i < count; i++) {
      const part = await SecureStore.getItemAsync(`${base}.${i}`, options);
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join("");
  },
  async setItem(key: string, value: string): Promise<void> {
    if (slot === null) return;
    const base = safeKey(slot + key);
    const old = Number(await SecureStore.getItemAsync(`${base}.n`, options)) || 0;
    const count = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < count; i++) await SecureStore.setItemAsync(`${base}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK), options);
    for (let i = count; i < old; i++) await SecureStore.deleteItemAsync(`${base}.${i}`, options);
    await SecureStore.setItemAsync(`${base}.n`, String(count), options);
  },
  async removeItem(key: string): Promise<void> {
    if (slot === null) return;
    const base = safeKey(slot + key);
    const count = Number(await SecureStore.getItemAsync(`${base}.n`, options)) || 0;
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${base}.${i}`, options);
    await SecureStore.deleteItemAsync(`${base}.n`, options);
  },
};

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error("EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set");
if (!__DEV__ && !url.startsWith("https://")) throw new Error("The database must be reached over HTTPS in release builds");

/** The client's usual key for this project, named here so a stored session can be found again. */
const SESSION_KEY = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;

/** The tokens stored in the open slot, if there are any. */
export async function storedSession(): Promise<{ access_token: string; refresh_token: string } | null> {
  try {
    const value: unknown = JSON.parse((await keystore.getItem(SESSION_KEY)) ?? "null");
    if (!value || typeof value !== "object") return null;
    const { access_token, refresh_token } = value as Record<string, unknown>;
    return typeof access_token === "string" && typeof refresh_token === "string" ? { access_token, refresh_token } : null;
  } catch {
    return null;
  }
}

/** Deletes whatever the open slot holds from this device. */
export async function clearStoredSession(): Promise<void> {
  for (const key of [SESSION_KEY, `${SESSION_KEY}-code-verifier`, `${SESSION_KEY}-user`]) await keystore.removeItem(key);
}

export const db = createClient<Database>(url, key, {
  auth: {
    storageKey: SESSION_KEY,
    storage: Platform.OS === "web" ? undefined : keystore,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    // Google sign-in returns a one-time code that only this app (holding the PKCE verifier) can use.
    flowType: "pkce",
  },
});

let channels = 0;
/**
 * A live connection of its own. Two screens open at once (an order over the list) may listen to the
 * same thing, and asking the client for a name that's already connected throws.
 */
export const liveChannel = (name: string) => db.channel(`${name}-${++channels}`);

// Refresh tokens only while the app is in front, as Supabase recommends for React Native.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active" && slot !== null) void db.auth.startAutoRefresh();
    else void db.auth.stopAutoRefresh();
  });
}

/**
 * The shopper's session, starting a guest one on their first bag action. A guest is a Supabase
 * anonymous user, so the bag has a real owner from the first tap and keeps it after sign-up.
 */
export async function ensureSession(): Promise<void> {
  const { data } = await db.auth.getSession();
  if (data.session) return;
  const { error } = await db.auth.signInAnonymously();
  if (error) throw new Error("We couldn't start your bag just now. Try again in a minute.");
}

export async function hasSession(): Promise<boolean> {
  const { data } = await db.auth.getSession();
  return data.session !== null;
}
