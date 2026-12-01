import { View } from "react-native";
import { ScreenHeader } from "@/components/chrome";
import { ComingNext } from "@/components/coming-next";

export default function Account() {
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Account" />
      <ComingNext
        label="In a later build"
        title="Your account"
        body="Sign in without a password, see your orders and track deliveries. It arrives with the secure backend."
      />
    </View>
  );
}
