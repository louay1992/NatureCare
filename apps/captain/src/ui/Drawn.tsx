// A line of a long list. The list asks for all its lines again whenever one of them found its height, when its end came into view or its page
// took its place; what a line says changes only with the page that says it, and that page hands over a new `draw` (or `also`) then.
import React from "react";

type Props<T> = { draw: (item: T, index: number) => React.ReactNode; item: T; index: number; /** What else the line reads. */ also?: unknown };
function Line<T>({ draw, item, index }: Props<T>) { return <>{draw(item, index)}</>; }
export const Drawn = React.memo(Line) as typeof Line;
