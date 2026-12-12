import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { bloomClips, type BloomClip } from "./bloomClips";

export type BloomPlayer = {
  warm: () => void;
  play: (key: BloomClip, volume: number, rate?: number) => void;
  stop: (paperOnly?: boolean) => void;
  dispose: () => void;
};

// A small, screen-local pool. Releasing it must never silence a different surface.
export function createBloomPlayer(): BloomPlayer {
  const pool = new Map<BloomClip, AudioPlayer>();
  let configured = false;

  function playerFor(key: BloomClip) {
    if (!configured) {
      configured = true;
      void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers", shouldPlayInBackground: false })
        .catch(() => { configured = false; });
    }
    const cached = pool.get(key);
    if (cached) pool.delete(key);
    if (pool.size >= 8) {
      const idle = [...pool].find(([, player]) => !player.playing);
      if (!idle) return;
      pool.delete(idle[0]);
      idle[1].remove();
    }
    const player = cached ?? createAudioPlayer(bloomClips[key]);
    pool.set(key, player);
    return player;
  }

  return {
    warm() {
      try {
        for (const key of ["notch", "paper0", "paper1", "paper2", "paper3"] as const) playerFor(key);
      } catch { /* The next gesture can retry on demand. */ }
    },
    play(key, volume, rate = 1) {
      try {
        const player = playerFor(key);
        if (!player) return;
        player.volume = volume;
        if (key.startsWith("paper")) player.setPlaybackRate(rate);
        if (player.currentTime > 0) void player.seekTo(0).catch(() => {});
        player.play();
      } catch { /* Playback is optional, even on a confirmed award. */ }
    },
    stop(paperOnly = false) {
      for (const [key, player] of pool) {
        if (paperOnly && !key.startsWith("paper")) continue;
        try { player.pause(); } catch { /* Already released. */ }
      }
    },
    dispose() {
      for (const player of pool.values()) {
        try { player.remove(); } catch { /* Already released. */ }
      }
      pool.clear();
    },
  };
}
