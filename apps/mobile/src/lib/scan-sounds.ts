import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from "expo-audio";
import { useEffect } from "react";

export type ScanSound = "scan" | "done" | "error";

/**
 * The picker's till sounds: a beep for each unit counted, two rising notes when a line is
 * finished, a low buzz when a scan is refused. Made by scripts/make-sounds.mjs. They mix with
 * whatever else is playing and follow the phone's silent switch.
 */
export function useScanSounds(enabled: boolean) {
  const scan = useAudioPlayer(require("@/assets/sounds/scan.wav"));
  const done = useAudioPlayer(require("@/assets/sounds/done.wav"));
  const error = useAudioPlayer(require("@/assets/sounds/error.wav"));

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }).catch(() => {
      // The sound is a nicety: scanning works the same without it.
    });
  }, []);

  return (sound: ScanSound) => {
    if (!enabled) return;
    const player: AudioPlayer = sound === "scan" ? scan : sound === "done" ? done : error;
    player
      .seekTo(0)
      .then(() => player.play())
      .catch(() => {});
  };
}
