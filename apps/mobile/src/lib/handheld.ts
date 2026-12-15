/**
 * A handheld shared by the store's staff (Alert Picker). Each person signs in on it once, in full:
 * emailed code, then authenticator. After that their name is on the device's list and a 4-digit PIN
 * opens their own session, so every scan is still recorded as them and the database still checks
 * their role on each one.
 *
 * The PIN isn't a password for the account. It opens one verified session, kept in this device's
 * keystore, and it's worth nothing anywhere else. Five wrong tries delete that session from the
 * device, and once a week the full sign-in is asked for again. The names listed are only those who
 * set themselves up here: the server never hands a staff list to someone who hasn't signed in.
 *
 * Nobody takes themselves off. An owner does that in the admin, which ends the session this device
 * holds for them; the device hears at once if they're using it, or at the next PIN if they aren't.
 */
import { handheldOpenedSchema } from "@alert/db/handheld";
import { useQueryClient } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { clearStoredSession, db, liveChannel, setSessionSlot, storedSession } from "./supabase";
import { isPickerApp } from "./variant";

export const AVATARS = ["pencil", "paper", "pin", "eraser", "notebook", "tape"] as const;
export type Avatar = (typeof AVATARS)[number];
export type Person = { id: string; name: string; avatar: Avatar; verifiedAt: number };

export const PIN_LENGTH = 4;
const MAX_MISSES = 5;
const FULL_SIGN_IN_EVERY_MS = 7 * 24 * 60 * 60_000;

// ─── What the device remembers (all of it in the keystore) ─────────────────────────────────────

const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const IDS = "handheld.ids";
const personKey = (id: string) => `handheld.person.${id}`;
const pinKey = (id: string) => `handheld.pin.${id}`;
const slotOf = (id: string) => `staff.${id}.`;
const SETUP_SLOT = "setup.";
const DEVICE = "handheld.device";
const UUID = /^[0-9a-f-]{36}$/;

async function readJson(key: string): Promise<unknown> {
  try {
    return JSON.parse((await SecureStore.getItemAsync(key, options)) ?? "null");
  } catch {
    return null;
  }
}
const writeJson = (key: string, value: unknown) => SecureStore.setItemAsync(key, JSON.stringify(value), options);

async function readIds(): Promise<string[]> {
  const ids = await readJson(IDS);
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && UUID.test(id)) : [];
}

async function readPeople(): Promise<Person[]> {
  const people: Person[] = [];
  for (const id of await readIds()) {
    const p = (await readJson(personKey(id))) as Partial<Person> | null;
    if (!p || typeof p.name !== "string" || typeof p.verifiedAt !== "number") continue;
    people.push({ id, name: p.name, avatar: AVATARS.find((a) => a === p.avatar) ?? "pencil", verifiedAt: p.verifiedAt });
  }
  return people.sort((a, b) => a.name.localeCompare(b.name));
}

type PinRecord = { salt: string; hash: string; misses: number };

async function readPin(id: string): Promise<PinRecord | null> {
  const r = (await readJson(pinKey(id))) as Partial<PinRecord> | null;
  return r && typeof r.salt === "string" && typeof r.hash === "string" && typeof r.misses === "number" ? (r as PinRecord) : null;
}

// Loaded when first needed: the shop app shares this file but has no PINs.
const loadCrypto = () => import("expo-crypto");
async function hashPin(salt: string, pin: string): Promise<string> {
  const { CryptoDigestAlgorithm, digestStringAsync } = await loadCrypto();
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);
}

/** This handheld, as the admin knows it: an id it made up once, and its model for a name. */
async function thisDevice(): Promise<{ p_device: string; p_name: string }> {
  let id = await SecureStore.getItemAsync(DEVICE, options);
  if (!id || !UUID.test(id)) {
    id = (await loadCrypto()).randomUUID();
    await SecureStore.setItemAsync(DEVICE, id, options);
  }
  const { Manufacturer = "", Model = "" } = Platform.constants as { Manufacturer?: string; Model?: string };
  const name = Model.toLowerCase().startsWith(Manufacturer.toLowerCase()) ? Model : `${Manufacturer} ${Model}`;
  return { p_device: id, p_name: name.trim().slice(0, 60) || "Handheld" };
}

/** The PINs a stranger would try first: 0000, 1234, 4321. */
export function isWeakPin(pin: string): boolean {
  const steps = [...pin].slice(1).map((d, i) => Number(d) - Number(pin[i]));
  return steps.every((s) => s === steps[0]) && Math.abs(steps[0] ?? 0) <= 1;
}

// ─── Who has the device now ────────────────────────────────────────────────────────────────────

/** `session` changes on every lock and unlock, so no screen carries over from one person to the next. */
type State = { phase: "loading" | "locked" | "setup" | "open"; people: Person[]; person: Person | null; session: number };

let state: State = { phase: isPickerApp ? "loading" : "open", people: [], person: null, session: 0 };
const listeners = new Set<() => void>();
function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
if (isPickerApp) {
  void readPeople()
    .catch(() => [])
    .then((people) => set({ phase: "locked", people }));
}

export const useHandheldState = () => useSyncExternalStore(subscribe, () => state);

/** Takes the session out of memory. It stays in the keystore, and valid on the server, for next time. */
async function closeSession() {
  await db.auth.stopAutoRefresh();
  // Let a refresh that's under way finish into its own slot before closing it.
  await db.auth.getSession().catch(() => null);
  setSessionSlot(null);
  // With the slot closed this only clears the client and tells the screens; nothing is revoked.
  await db.auth.signOut({ scope: "local" });
}

/** Deletes everything this device keeps for one person. */
async function wipe(id: string) {
  setSessionSlot(slotOf(id));
  await clearStoredSession();
  setSessionSlot(null);
  await SecureStore.deleteItemAsync(pinKey(id), options);
  await SecureStore.deleteItemAsync(personKey(id), options);
  await writeJson(
    IDS,
    (await readIds()).filter((other) => other !== id),
  );
}

/** Deletes one person from this device, ending their session here (and only here) on the server too. */
async function forget(id: string) {
  setSessionSlot(slotOf(id));
  await db.auth.signOut({ scope: "local" }).catch(() => null);
  await wipe(id);
}

/** Why someone can't open it with their PIN any more. */
export type Gone = "misses" | "weekly" | "ended" | "removed";

export type UnlockResult =
  | { ok: true }
  | { ok: false; reason: "wrong"; left: number }
  | { ok: false; reason: "offline" }
  /** They've been taken off this device and need the full sign-in: too many tries, a week gone by, no longer staff, or an owner did it. */
  | { ok: false; reason: Gone };

async function checkPinAndOpen(person: Person, pin: string): Promise<UnlockResult> {
  const gone = async (reason: Gone): Promise<UnlockResult> => {
    await forget(person.id);
    return { ok: false, reason };
  };
  const record = await readPin(person.id);
  if (!record || record.misses >= MAX_MISSES) return gone("misses");
  // Counted before it's checked, so closing the app mid-try never wins a free guess.
  const misses = record.misses + 1;
  await writeJson(pinKey(person.id), { ...record, misses });
  if ((await hashPin(record.salt, pin)) !== record.hash) {
    return misses >= MAX_MISSES ? gone("misses") : { ok: false, reason: "wrong", left: MAX_MISSES - misses };
  }
  await writeJson(pinKey(person.id), { ...record, misses: 0 });
  if (Math.abs(Date.now() - person.verifiedAt) > FULL_SIGN_IN_EVERY_MS) return gone("weekly");

  setSessionSlot(slotOf(person.id));
  const tokens = await storedSession();
  if (!tokens) return gone("ended");
  const { data, error } = await db.auth.setSession(tokens);
  if (error) {
    const rejected = error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 429;
    if (rejected) return gone("ended");
    await closeSession();
    return { ok: false, reason: "offline" };
  }
  const [level, staff] = await Promise.all([db.auth.mfa.getAuthenticatorAssuranceLevel(), db.rpc("am_i_staff")]);
  if (staff.error || level.error) {
    await closeSession();
    return { ok: false, reason: "offline" };
  }
  if (data.user?.id !== person.id || staff.data !== true || level.data.currentLevel !== "aal2") return gone("ended");

  const { data: answer, error: unanswered } = await db.rpc("handheld_open", await thisDevice());
  const opened = handheldOpenedSchema.safeParse(answer);
  if (unanswered || !opened.success) {
    await closeSession();
    return { ok: false, reason: "offline" };
  }
  if (!opened.data.here) return gone("removed");
  // Anyone else an owner has taken off since: their name and PIN go from here too.
  for (const id of await readIds()) if (id !== person.id && opened.data.removed.includes(id)) await wipe(id);
  setSessionSlot(slotOf(person.id));
  await db.auth.startAutoRefresh();
  return { ok: true };
}

export type SetupResult = { ok: true } | { ok: false; error: string };

export function useHandheld() {
  const client = useQueryClient();

  const lock = async () => {
    set({ phase: "locked", person: null, session: state.session + 1 });
    await closeSession();
    client.clear();
    set({ people: await readPeople() });
  };

  return {
    lock,

    unlock: async (person: Person, pin: string): Promise<UnlockResult> => {
      const result = await checkPinAndOpen(person, pin);
      client.clear();
      if (result.ok) set({ phase: "open", person, people: await readPeople(), session: state.session + 1 });
      else if (result.reason !== "wrong") set({ people: await readPeople() });
      return result;
    },

    /** Someone new: an empty slot to sign in to. Nothing is kept until they've chosen a PIN. */
    startSetup: async () => {
      setSessionSlot(SETUP_SLOT);
      await db.auth.signOut({ scope: "local" }).catch(() => null);
      await clearStoredSession();
      client.clear();
      set({ phase: "setup", person: null, session: state.session + 1 });
    },

    /** Stops halfway through setting up: the new sign-in is ended, not kept. */
    cancelSetup: async () => {
      set({ phase: "locked", person: null, session: state.session + 1 });
      await db.auth.signOut({ scope: "local" }).catch(() => null);
      await clearStoredSession();
      setSessionSlot(null);
      client.clear();
    },

    finishSetup: async (pin: string, avatar: Avatar): Promise<SetupResult> => {
      if (!/^\d{4}$/.test(pin) || isWeakPin(pin)) return { ok: false, error: "Choose a PIN that's harder to guess." };
      const [{ data }, level] = await Promise.all([db.auth.getSession(), db.auth.mfa.getAuthenticatorAssuranceLevel()]);
      const session = data.session;
      if (!session || level.data?.currentLevel !== "aal2") return { ok: false, error: "Sign in again to finish." };
      const id = session.user.id;
      const { data: staff, error } = await db.from("staff").select("display_name").eq("user_id", id).maybeSingle();
      if (error || !staff) return { ok: false, error: "We couldn't read your name just now. Try again." };
      const joined = await db.rpc("handheld_join", await thisDevice());
      if (joined.error) return { ok: false, error: "That didn't save. Check the connection and try again." };

      setSessionSlot(slotOf(id));
      const moved = await db.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
      if (moved.error) {
        setSessionSlot(SETUP_SLOT);
        return { ok: false, error: "That didn't save. Check the connection and try again." };
      }
      const { getRandomBytes } = await loadCrypto();
      const salt = [...getRandomBytes(16)].map((b) => b.toString(16).padStart(2, "0")).join("");
      const person: Person = { id, name: staff.display_name, avatar, verifiedAt: Date.now() };
      await writeJson(pinKey(id), { salt, hash: await hashPin(salt, pin), misses: 0 } satisfies PinRecord);
      await writeJson(personKey(id), { name: person.name, avatar, verifiedAt: person.verifiedAt });
      await writeJson(IDS, [...new Set([...(await readIds()), id])]);
      // The setup copy goes; the same session now lives under their name.
      setSessionSlot(SETUP_SLOT);
      await clearStoredSession();
      setSessionSlot(slotOf(id));
      set({ phase: "open", person, people: await readPeople(), session: state.session + 1 });
      return { ok: true };
    },

    /** An owner took whoever is using it off this device. */
    removed: async () => {
      const person = state.person;
      set({ phase: "locked", person: null, session: state.session + 1 });
      await db.auth.stopAutoRefresh();
      if (person) await forget(person.id);
      client.clear();
      set({ people: await readPeople() });
    },
  };
}

/** While someone is using it: an owner taking them off in the admin locks it there and then. */
export function useRemovedByOwner(onRemoved: () => void) {
  const { phase, person } = useHandheldState();
  const handle = useEffectEvent(onRemoved);
  const id = phase === "open" ? person?.id : undefined;
  useEffect(() => {
    if (!isPickerApp || !id) return;
    let over = false;
    const check = async () => {
      const { p_device } = await thisDevice();
      const { data } = await db.from("handheld_people").select("removed_at").eq("device_id", p_device).eq("user_id", id).maybeSingle();
      if (over || !data?.removed_at) return;
      over = true;
      handle();
    };
    const change = { event: "UPDATE", schema: "public", table: "handheld_people", filter: `user_id=eq.${id}` } as const;
    const channel = liveChannel(`handheld-${id}`)
      .on("postgres_changes", change, () => void check())
      // Also after every reconnect, in case it happened while the Wi-Fi was away.
      .subscribe((status) => status === "SUBSCRIBED" && void check());
    return () => {
      over = true;
      void db.removeChannel(channel);
    };
  }, [id]);
}

// ─── Left lying around ─────────────────────────────────────────────────────────────────────────

/** A picker with their hands full still scans; this long with neither a touch nor a scan and it locks. */
export const IDLE_LOCK_MS = 10 * 60_000;
let touchedAt = Date.now();
export function stillHere(): void {
  touchedAt = Date.now();
}
export const idleFor = () => Date.now() - touchedAt;
