// expo-video's web player starts its <video> elements with HTMLMediaElement.play() and drops the promise it returns
// (expo-video build/VideoPlayer.web.js play), so a missing or unsupported source (a 404, a format the browser cannot read)
// or a refused autoplay rejected unhandled. The viewer starts them here and keeps the refusal: the player's own status
// says what happened. On the phones there are no mounted web elements and the player itself starts.
type Started = Promise<void> | void;
type Playable = { play(): unknown; _mountedVideos?: Iterable<{ play(): Started }> };

export function playVideo(player: Playable) {
  const videos = player._mountedVideos;
  if (!videos) { player.play(); return; }
  for (const video of videos) {
    const started = video.play();
    if (started && typeof started.catch === "function") started.catch(() => {});
  }
}
