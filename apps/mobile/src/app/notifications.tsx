import { View } from "react-native";
import { ScreenHeader } from "@/components/chrome";
import { ComingNext } from "@/components/coming-next";

export default function Notifications() {
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Notifications" back />
      <ComingNext
        label="In a coming build"
        title="Your updates"
        body="Order updates, back-in-stock alerts and specials you asked about will show here. You choose which ones you get."
      />
    </View>
  );
}
