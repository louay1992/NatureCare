// The picture of a product in a line, and the mark of a product where there is none or it does not come.
import React, { useState } from "react";
import { ViewportImage } from "@naturecare/ui/src/ImageWindow";
import { IconTile, leaf, useLeaf } from "@naturecare/ui";

export function ItemPicture({ photo, size = 48 }: { photo?: { uri: string } | null; size?: number }) {
  const c = useLeaf(), [failed, setFailed] = useState("");
  if (!photo || failed === photo.uri) return <IconTile icon="box" />;
  return <ViewportImage source={photo} onError={() => setFailed(photo.uri)} accessibilityIgnoresInvertColors style={[{ width: size, height: size, backgroundColor: c.tint }, leaf("tile")]} />;
}
