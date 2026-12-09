import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { THEME } from "@/constants/theme";

export type BadgeTone = "neon" | "warning" | "error" | "info" | "neutral";

export type StatusBadgeProps = {
  readonly label: string;
  readonly tone?: BadgeTone;
};

export function StatusBadge({ label, tone = "neutral" }: StatusBadgeProps) {
  return (
    <View style={[styles.pill, pillTones[tone]]}>
      <Text style={[styles.text, textTones[tone]]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: "flex-start",
    paddingHorizontal: THEME.spacing.sm + 2,
    paddingVertical: THEME.spacing.xs,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});

const pillTones = StyleSheet.create({
  neon: {
    backgroundColor: THEME.colors.neonGreenDim,
    borderColor: THEME.colors.neonGreen,
  },
  warning: {
    backgroundColor: THEME.colors.warningBg,
    borderColor: THEME.colors.warningAmber,
  },
  error: {
    backgroundColor: THEME.colors.errorBg,
    borderColor: THEME.colors.errorRed,
  },
  info: {
    backgroundColor: THEME.colors.infoBg,
    borderColor: THEME.colors.infoBlue,
  },
  neutral: {
    backgroundColor: THEME.colors.bgElevated,
    borderColor: THEME.colors.borderStrong,
  },
});

const textTones = StyleSheet.create({
  neon: { color: THEME.colors.neonGreen },
  warning: { color: THEME.colors.warningAmber },
  error: { color: THEME.colors.errorRed },
  info: { color: THEME.colors.infoBlue },
  neutral: { color: THEME.colors.textSecondary },
});
