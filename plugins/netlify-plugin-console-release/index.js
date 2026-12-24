import path from "node:path";
import releases from "../../scripts/console-release.cjs";

// The last step of the site's build: the console's files go in the folder of their release (scripts/console-release.cjs),
// beside the releases before it, which the host's build cache keeps for the consoles still open on them. Previews have a
// store of their own: their console talks to the preview server. Without that cache the console is published all the same, with
// this release alone.
export async function onPostBuild({ constants, utils }) {
  const site = constants.PUBLISH_DIR;
  const release = releases.releaseConsole(site);
  const store = path.join(".console-releases", process.env.CONTEXT || "local");
  try {
    await utils.cache.restore(store);
    releases.keepReleases(site, store, release);
    await utils.cache.save(store);
  } catch (error) {
    console.warn("The console's earlier releases are not published:", error.message);
    releases.onlyRelease(site, release);
  }
}
