import type { ImageSourcePropType } from "react-native";
export type ProductMedia =
  | { id: string; type: "image"; label: string; source: ImageSourcePropType }
  | {
      id: string;
      type: "video";
      label: string;
      source: number | { uri: string };
      poster: ImageSourcePropType;
    }
  | { id: string; type: "spin"; label: string; frames: ImageSourcePropType[] }
  | {
      id: string;
      type: "panorama";
      label: string;
      source: number | { uri: string };
    };
