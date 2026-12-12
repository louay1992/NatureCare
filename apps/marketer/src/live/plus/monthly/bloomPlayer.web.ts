import { Asset } from "expo-asset";
import { bloomClips, type BloomClip } from "./bloomClips";
import type { BloomPlayer } from "./bloomPlayer";

// AudioBufferSourceNode lets two grains overlap without seeking an HTML media
// element on each move. Only fetch the chosen clips from the local web export.
export function createBloomPlayer(): BloomPlayer {
  let context: AudioContext | undefined;
  const clips = new Map<BloomClip, Promise<AudioBuffer>>();
  const voices = new Map<AudioBufferSourceNode, { paper: boolean; gain: GainNode }>();
  let generation = 0;
  let stroke = 0;

  function audio() {
    context ??= new AudioContext({ latencyHint: "interactive" });
    return context;
  }

  function clip(ctx: AudioContext, key: BloomClip) {
    const cached = clips.get(key);
    if (cached) return cached;
    const source = Asset.fromModule(bloomClips[key]);
    const pending = fetch(source.localUri ?? source.uri)
      .then((response) => response.arrayBuffer())
      .then((bytes) => ctx.decodeAudioData(bytes))
      .catch((error) => {
        if (clips.get(key) === pending) clips.delete(key);
        throw error;
      });
    clips.set(key, pending);
    return pending;
  }

  function stop(paperOnly = false) {
    if (!paperOnly) generation++;
    stroke++;
    if (!context) return;
    const t = context.currentTime;
    for (const [voice, { paper, gain }] of voices) {
      if (paperOnly && !paper) continue;
      voices.delete(voice);
      gain.gain.setTargetAtTime(0, t, 0.006);
      voice.stop(t + 0.024);
    }
  }

  async function play(key: BloomClip, volume: number, rate: number) {
    const ctx = audio();
    const paper = key.startsWith("paper");
    const at = performance.now(), token = generation, finger = stroke;
    const [buffer] = await Promise.all([clip(ctx, key), ctx.state === "running" ? undefined : ctx.resume()]);
    // A discarded request, a late network response or a blocked autoplay must
    // never replay an old interaction the next time the user touches the page.
    if (token !== generation || (paper && finger !== stroke) || document.hidden || ctx.state !== "running" ||
        performance.now() - at > (paper || key === "notch" ? 110 : 800)) return;
    const voice = ctx.createBufferSource(), gain = ctx.createGain();
    voice.buffer = buffer;
    voice.playbackRate.value = rate;
    gain.gain.value = volume;
    voice.connect(gain);
    gain.connect(ctx.destination);
    voices.set(voice, { paper, gain });
    voice.onended = () => { voices.delete(voice); voice.disconnect(); gain.disconnect(); };
    voice.start();
  }

  return {
    warm() {
      try {
        const ctx = audio();
        for (const key of ["notch", "paper0", "paper1", "paper2", "paper3"] as const) void clip(ctx, key).catch(() => {});
      } catch { /* Web Audio may be disabled. */ }
    },
    play(key, volume, rate = 1) { void play(key, volume, rate).catch(() => {}); },
    stop,
    dispose() {
      stop();
      clips.clear();
      if (context) void context.close().catch(() => {});
      context = undefined;
    },
  };
}
