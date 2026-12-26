import { Canvas, Circle, Group, Path } from "@shopify/react-native-skia";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type TextProps } from "react-native";
import { color, font } from "./theme";

/** Text grows with the system's text size, but only as far as the layout can hold. */
export function Words({ style, ...props }: TextProps) {
  return <Text maxFontSizeMultiplier={1.3} style={[styles.words, style]} {...props} />;
}

export function Button({ label, onPress, disabled, main, selected }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  main?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.button, main && styles.main, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Words style={[styles.label, main && styles.mainLabel]}>{label}</Words>
    </Pressable>
  );
}

export function Card({ width, tight, children }: { width: number; tight: boolean; children: ReactNode }) {
  return (
    <View style={[styles.card, { width }]}>
      <View style={[styles.cardInside, tight && styles.tight]}>{children}</View>
    </View>
  );
}

const LIFE = 34;
export function Lives({ count }: { count: number }) {
  const shown = Math.min(count, 5);
  return (
    <View accessible accessibilityLabel={`${count} ${count === 1 ? "life" : "lives"} left`} style={styles.lives}>
      <Canvas style={{ width: LIFE * 5, height: LIFE }}>
        {Array.from({ length: shown }, (_, i) => (
          <Group key={i} transform={[{ translateX: LIFE * (i + 0.5) }, { translateY: LIFE / 2 }, { rotate: 0.66 }, { scale: 1.05 }, { translateX: -16 }, { translateY: -16 }]}>
            <Path path={BODY} color="#fff8ea" />
            <Path path={BODY} color={color.ink} style="stroke" strokeWidth={1.5} strokeJoin="round" />
            <Circle cx={16} cy={9} r={3.2} color={color.koi} />
            <Path path="M11.7 17c3-2 6-1 8.700 1.5L18.5 23c-3 0-6-2-6.8-6z" color={color.koi} />
          </Group>
        ))}
      </Canvas>
    </View>
  );
}
const BODY = "M16 3c5 3 6 9 4.5 15-.8 3-2 5-2.5 6.5L23 29l-7-1.5L9 29l5-4.500C13.5 23 12.3 21 11.5 18 10 12 11 6 16 3z";

const styles = StyleSheet.create({
  words: { color: color.ink, fontFamily: font.body, fontSize: 16, lineHeight: 23 },
  button: {
    minHeight: 44,
    paddingHorizontal: 15,
    justifyContent: "center",
    borderWidth: 2,
    borderColor: color.ink,
    borderRadius: 22,
    backgroundColor: color.stone,
  },
  main: { backgroundColor: color.ink, paddingHorizontal: 24 },
  pressed: { transform: [{ translateY: 1 }], opacity: 0.8 },
  disabled: { opacity: 0.5 },
  label: { fontFamily: font.bold },
  mainLabel: { color: color.stone },
  card: { borderWidth: 3, borderColor: color.ink, borderRadius: 22, backgroundColor: color.stone, padding: 5 },
  cardInside: { backgroundColor: color.sand, borderRadius: 14, padding: 17, gap: 16, alignItems: "flex-start" },
  tight: { gap: 9, padding: 11 },
  lives: { height: LIFE },
});
