// A part that is asked for again with every change of the whole app, and says the same almost every time: the bar, the strip of a page. It is
// drawn again only when what it says changed. Its ways to call back are always the latest ones. Not for a part that reads a function while it
// is being drawn: that one would not be asked again.
import React from "react";
import { calmAlike, calmed } from "./calmProps";

export function calm<P extends object>(Part: React.ComponentType<P>): React.ComponentType<P> {
  return class Calm extends React.Component<P> {
    static displayName = `Calm(${Part.displayName || Part.name})`;
    shouldComponentUpdate(next: P) { return !calmAlike(this.props, next); }
    render() {
      const props = calmed(this.props as P, () => this.props, (from, own) => React.cloneElement(from as React.ReactElement, own));
      return <Part {...props} />;
    }
  };
}
