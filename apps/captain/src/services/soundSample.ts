import { createAudioPlayer, type AudioPlayer } from "expo-audio";

let player: AudioPlayer | null = null;
/** The sound of a charge that arrived, once: he hears it where he turns the sounds on. A silent phone stays silent. */
export function playDelivered() {
  try {
    player?.remove();
    player = createAudioPlayer(require("../../../marketer/assets/sounds/zumurrud/delivered.m4a"));
    player.volume = 0.44;
    player.play();
  } catch { /* Nothing to hear on this phone. */ }
}
