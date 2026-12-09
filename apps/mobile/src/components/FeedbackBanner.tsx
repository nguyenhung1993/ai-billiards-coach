import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { THEME } from "@/constants/theme";

export type BannerSeverity = "warning" | "error" | "info" | "success";

export type FeedbackBannerProps = {
  readonly severity: BannerSeverity;
  readonly title: string;
  readonly description?: string;
  readonly testID?: string;
};

const ICON_MAP: Record<BannerSeverity, keyof typeof Ionicons.glyphMap> = {
  warning: "warning-outline",
  error: "alert-circle-outline",
  info: "information-circle-outline",
  success: "checkmark-circle-outline",
};

const COLOR_MAP: Record<BannerSeverity, string> = {
  warning: THEME.colors.warningAmber,
  error: THEME.colors.errorRed,
  info: THEME.colors.infoBlue,
  success: THEME.colors.neonGreen,
};

const BG_MAP: Record<BannerSeverity, string> = {
  warning: THEME.colors.warningBg,
  error: THEME.colors.errorBg,
  info: THEME.colors.infoBg,
  success: THEME.colors.neonGreenDim,
};

export function FeedbackBanner({
  severity,
  title,
  description,
  testID,
}: FeedbackBannerProps) {
  const accent = COLOR_MAP[severity];

  return (
    <View
      testID={testID}
      style={[
        styles.container,
        { backgroundColor: BG_MAP[severity], borderColor: accent },
      ]}
    >
      <Ionicons name={ICON_MAP[severity]} size={20} color={accent} style={styles.icon} />
      <View style={styles.textWrap}>
        <Text style={[styles.title, { color: accent }]}>{title}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: THEME.spacing.md,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
  },
  icon: {
    marginRight: THEME.spacing.sm + 2,
    marginTop: 1,
  },
  textWrap: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
  },
  description: {
    fontSize: 13,
    color: THEME.colors.textPrimary,
    lineHeight: 18,
  },
});
