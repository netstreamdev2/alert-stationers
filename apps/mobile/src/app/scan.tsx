import { View } from "react-native";
import { ScreenHeader } from "@/components/chrome";
import { ComingNext } from "@/components/coming-next";

export default function Scan() {
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Scan a list" back />
      <ComingNext
        label="In a later build"
        title="Scan your school list"
        body="Point the camera at your child's school list and we'll fill your bag with everything on it."
      />
    </View>
  );
}
