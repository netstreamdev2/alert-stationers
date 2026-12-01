import { View } from "react-native";
import { ScreenHeader } from "@/components/chrome";
import { ComingNext } from "@/components/coming-next";

export default function Bag() {
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Bag" />
      <ComingNext
        label="In the next build"
        title="Your bag"
        body="The bag will live on our server, so it's the same on the web store and in the app, and every price is worked out there."
      />
    </View>
  );
}
