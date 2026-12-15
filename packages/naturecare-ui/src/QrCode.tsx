// A QR code on the share cards (owner's decision Q21, 15 December 2026). Always dark modules on white, with the four-module
// quiet zone the standard asks for, whatever the theme: a phone camera reads it off a screen or a printed card alike.
// The app encodes the text (qrcode-generator in the marketer app) and passes the matrix, so the kit needs no library.
import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { qrPath } from "./qr";

const QUIET = 4;

export function QrCode({ matrix, size, color = "#08341d", label, style, testID }: {
  matrix: readonly (readonly boolean[])[]; size: number; color?: string; label: string; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const span = matrix.length + QUIET * 2;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} testID={testID} style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox={`0 0 ${span} ${span}`}>
        <Rect x={0} y={0} width={span} height={span} fill="#ffffff" />
        <Path d={qrPath(matrix, QUIET)} fill={color} />
      </Svg>
    </View>
  );
}
