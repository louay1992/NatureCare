// The pictures of the approved design (branch claude/captain-redesign, docs/design/captain-redesign/art): the leaf in every colour it can take, and
// the logo's flower, closed, pale and leaf by leaf. A box is where a leaf stands in the flower: left, top, width and height as shares of its side.
import type { LeafArt } from "@naturecare/ui";

export const leafArt: LeafArt = {
  ground: {
    leaf: require("../../assets/leaf/ground-cedar.webp"),
    coast: require("../../assets/leaf/ground-coast.webp"),
    stop: require("../../assets/leaf/ground-stop.webp"),
    wait: require("../../assets/leaf/ground-wait.webp"),
    free: require("../../assets/leaf/ground-free.webp"),
    off: require("../../assets/leaf/ground-off.webp"),
    done: require("../../assets/leaf/ground-done.webp"),
  },
  closed: require("../../assets/leaf/closed.webp"),
  ghost: require("../../assets/leaf/ghost.webp"),
  petals: [
    { image: require("../../assets/leaf/petal-00.webp"), box: [0.269, 0.3929, 0.2119, 0.1048] },
    { image: require("../../assets/leaf/petal-01.webp"), box: [0.3976, 0.2738, 0.1024, 0.2238] },
    { image: require("../../assets/leaf/petal-02.webp"), box: [0.4905, 0.2738, 0.1048, 0.2238] },
    { image: require("../../assets/leaf/petal-03.webp"), box: [0.5024, 0.3929, 0.2143, 0.1048] },
    { image: require("../../assets/leaf/petal-04.webp"), box: [0.4929, 0.4905, 0.219, 0.1] },
    { image: require("../../assets/leaf/petal-05.webp"), box: [0.4905, 0.5048, 0.1024, 0.2071] },
    { image: require("../../assets/leaf/petal-06.webp"), box: [0.3952, 0.4881, 0.1048, 0.2238] },
    { image: require("../../assets/leaf/petal-07.webp"), box: [0.2762, 0.4881, 0.2071, 0.1024] },
    { image: require("../../assets/leaf/petal-08.webp"), box: [0.1, 0.4048, 0.2976, 0.1881] },
    { image: require("../../assets/leaf/petal-09.webp"), box: [0.2119, 0.2071, 0.2167, 0.219] },
    { image: require("../../assets/leaf/petal-10.webp"), box: [0.4, 0.0976, 0.1929, 0.3024] },
    { image: require("../../assets/leaf/petal-11.webp"), box: [0.5595, 0.2143, 0.2238, 0.2119] },
    { image: require("../../assets/leaf/petal-12.webp"), box: [0.5881, 0.3952, 0.3095, 0.1976] },
    { image: require("../../assets/leaf/petal-13.webp"), box: [0.5595, 0.5595, 0.2238, 0.2238] },
    { image: require("../../assets/leaf/petal-14.webp"), box: [0.3952, 0.5881, 0.2, 0.3095] },
    { image: require("../../assets/leaf/petal-15.webp"), box: [0.2119, 0.5595, 0.2167, 0.2262] },
    { image: require("../../assets/leaf/petal-16.webp"), box: [0.0262, 0.2143, 0.2548, 0.2833] },
    { image: require("../../assets/leaf/petal-17.webp"), box: [0.2214, 0.0262, 0.281, 0.2524] },
    { image: require("../../assets/leaf/petal-18.webp"), box: [0.4976, 0.0238, 0.2905, 0.2524] },
    { image: require("../../assets/leaf/petal-19.webp"), box: [0.7214, 0.2119, 0.2619, 0.2905] },
    { image: require("../../assets/leaf/petal-20.webp"), box: [0.7167, 0.4976, 0.269, 0.2905] },
    { image: require("../../assets/leaf/petal-21.webp"), box: [0.4952, 0.7167, 0.2905, 0.269] },
    { image: require("../../assets/leaf/petal-22.webp"), box: [0.2167, 0.719, 0.2857, 0.2643] },
    { image: require("../../assets/leaf/petal-23.webp"), box: [0.0214, 0.5, 0.2571, 0.2881] },
  ],
};
