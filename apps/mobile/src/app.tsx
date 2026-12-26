import { DelaGothicOne_400Regular } from "@expo-google-fonts/dela-gothic-one/400Regular";
import { HankenGrotesk_400Regular } from "@expo-google-fonts/hanken-grotesk/400Regular";
import { HankenGrotesk_700Bold } from "@expo-google-fonts/hanken-grotesk/700Bold";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KoiCanal } from "./koi-canal";
import { font } from "./theme";

void SplashScreen.preventAutoHideAsync();

export function App() {
  const [loaded, failed] = useFonts({
    [font.display]: DelaGothicOne_400Regular,
    [font.body]: HankenGrotesk_400Regular,
    [font.bold]: HankenGrotesk_700Bold,
  });
  const ready = loaded || failed !== null;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <KoiCanal />
    </SafeAreaProvider>
  );
}
