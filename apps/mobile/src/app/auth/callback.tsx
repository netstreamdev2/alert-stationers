import { LoadingState } from "@/components/chrome";

/**
 * Where Google sign-in returns to (alertstationers://auth/callback). The sign-in screen finishes the
 * sign-in itself; this only gives the incoming link a screen while that happens.
 */
export default function AuthCallback() {
  return <LoadingState label="Signing you in" />;
}
