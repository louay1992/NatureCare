import { Slot } from "expo-router";
import CaptainApp from "../ui/CaptainApp";
export default function RootLayout() {
  return (
    <CaptainApp>
      <Slot />
    </CaptainApp>
  );
}
