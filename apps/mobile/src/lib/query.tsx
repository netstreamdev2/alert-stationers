/**
 * Server state. Online-first: the server is the truth, and this is only a cache of it.
 * Data re-syncs when the app comes back to the foreground and when the connection
 * returns. Nothing is queued while offline.
 */
import NetInfo from "@react-native-community/netinfo";
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { ApiError } from "./api";

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => {
    // isInternetReachable is null until it has been checked: only a definite "no" counts.
    setOnline(state.isConnected !== false && state.isInternetReachable !== false);
  }),
);

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 30 * 60_000,
        // Retry only what might succeed on a second try.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ApiError && (error.kind === "bad-data" || error.kind === "update-required")),
        retryDelay: (attempt) => Math.min(800 * 2 ** attempt, 4_000),
      },
    },
  });
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const subscription = AppState.addEventListener("change", (status) => focusManager.setFocused(status === "active"));
    return () => subscription.remove();
  }, []);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
