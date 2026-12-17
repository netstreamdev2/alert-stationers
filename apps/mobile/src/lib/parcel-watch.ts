/**
 * Keeps a parcel fresh while someone is looking at it: asks our server to ask the courier, now and
 * then on its own and whenever they pull down or press refresh. The server asks the courier at most
 * every two minutes, and what's new arrives through the order's live channel (useOrder).
 */
import { COURIER_NAME } from "@alert/core/courier";
import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { z } from "zod";
import { API_ORIGIN } from "./api";
import { db } from "./supabase";

const EVERY_MS = 125_000;
/** The courier can be slow to answer, and our server waits for it. */
const TIMEOUT_MS = 25_000;
const answerSchema = z.object({ result: z.enum(["asked", "recent", "nothing", "failed"]) });
type Answer = z.infer<typeof answerSchema>["result"];

async function askServer(number: string): Promise<Answer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const { data } = await db.auth.getSession();
    const response = await fetch(`${API_ORIGIN}/api/v1/orders/${encodeURIComponent(number)}/tracking`, {
      method: "POST",
      headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, Accept: "application/json" },
      signal: controller.signal,
    });
    const answer = response.ok ? answerSchema.safeParse(await response.json()) : null;
    return answer?.success ? answer.data.result : "failed";
  } catch {
    return "failed";
  } finally {
    clearTimeout(timer);
  }
}

export function useParcelWatch(number: string, dbId: string | undefined, active: boolean) {
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  /** Only theirs turns the pull-down spinner: the quiet checks don't move the page. */
  const [pulled, setPulled] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const ask = useCallback(
    async (pressed: boolean) => {
      setAsking(true);
      setPulled(pressed);
      // A quick answer still shows it looked.
      const turn = new Promise((done) => setTimeout(done, pressed ? 700 : 0));
      const answer = await askServer(number);
      if (answer !== "failed") await client.invalidateQueries({ queryKey: ["shipment", dbId] });
      await turn;
      setAsking(false);
      setPulled(false);
      setSaid(answer === "failed" ? `We couldn't reach ${COURIER_NAME} just now. We'll keep trying.` : pressed ? "That's the latest." : null);
    },
    [number, dbId, client],
  );

  useFocusEffect(
    useCallback(() => {
      if (!active || !dbId) return;
      const look = () => {
        if (AppState.currentState === "active") void ask(false);
      };
      const first = setTimeout(look, 400);
      const again = setInterval(look, EVERY_MS);
      const back = AppState.addEventListener("change", (s) => s === "active" && look());
      return () => {
        clearTimeout(first);
        clearInterval(again);
        back.remove();
      };
    }, [active, dbId, ask]),
  );

  return { asking, pulled, said, ask };
}
