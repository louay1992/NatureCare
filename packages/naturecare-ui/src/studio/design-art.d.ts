export const layouts: string[],
  fonts: string[],
  backgrounds: string[],
  phrases: string[],
  actions: string[],
  formats: { name: string; height: number }[];
export type Artwork = {
  layout: number;
  theme: number;
  font: number;
  images: string[];
  headline: string;
  detail: string;
  badge: string;
  price: string;
  previous: string;
  saving: string;
  cta: string;
  note: string;
  secondary: string;
  signature: string;
  scale: number;
  background?: string | null;
};
type Box = { x: number; y: number; h: number; w: number };
export type Layer = Box &
  (
    | { kind: "text"; color: string; size: number; value: string; font: string; strike: boolean }
    | { kind: "image"; src: string; fit: "cover" | "tile" | "contain"; tile: number }
    | { kind: "panel"; color: string; r: number; outline: number }
  );
export function scene(d: Artwork, height: number): Layer[];
export function paint(
  canvas: HTMLCanvasElement,
  nodes: Layer[],
  height: number,
  scenes: string,
  family?: Record<string, string>,
  ratio?: number,
): Promise<void>;
