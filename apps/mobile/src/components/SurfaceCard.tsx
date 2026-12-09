import React from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { THEME } from "@/constants/theme";

export type SurfaceCardTone = "default" | "felt" | "elevated";

export type SurfaceCardProps = {
  readonly children: React.ReactNode;
  readonly tone?: SurfaceCardTone;
  readonly style?: ViewStyle;
  readonly testID?: string;
};

export function SurfaceCard({
  children,
  tone = "default",
  style,
  testID,
}: SurfaceCardProps) {
  return (
    <View testID={testID} style={[styles.base, toneStyles[tone], style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: THEME.radius.lg,
    padding: THEME.spacing.lg,
    borderWidth: 1,
  },
});

const toneStyles = StyleSheet.create({
  default: {
    backgroundColor: THEME.colors.bgSurface,
    borderColor: THEME.colors.borderSubtle,
  },
  elevated: {
    backgroundColor: THEME.colors.bgElevated,
    borderColor: THEME.colors.borderStrong,
  },
  felt: {
    backgroundColor: THEME.colors.bgFeltDeep,
    borderColor: THEME.colors.bgFeltLight,
  },
});
