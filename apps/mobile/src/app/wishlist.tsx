import { View } from "react-native";
import { ScreenHeader } from "@/components/chrome";
import { ComingNext } from "@/components/coming-next";

export default function Wishlist() {
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Wishlist" back />
      <ComingNext
        label="In a coming build"
        title="Your wishlist"
        body="Save things for later and we'll tell you when they're back in stock or on special. You'll sign in with an emailed code, so it's the same on the website."
      />
    </View>
  );
}
