import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { THEME } from "@/constants/theme";
import { AppButton } from "@/components/AppButton";

export type EmptyStateProps = {
  readonly iconName: keyof typeof Ionicons.glyphMap;
  readonly title: string;
  readonly description: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
};

export function EmptyState({
  iconName,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <View style={styles.container}>
      <View style={styles.iconCircle}>
        <Ionicons name={iconName} size={30} color={THEME.colors.neonGreen} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {actionLabel && onAction ? (
        <AppButton
          label={actionLabel}
          onPress={onAction}
          variant="primary"
          style={styles.button}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: THEME.spacing.xxxl,
    paddingHorizontal: THEME.spacing.xl,
    backgroundColor: THEME.colors.bgSurface,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: THEME.colors.bgFeltDeep,
    borderWidth: 1,
    borderColor: THEME.colors.bgFeltLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: THEME.spacing.md,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
    textAlign: "center",
    marginBottom: THEME.spacing.xs,
  },
  description: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 300,
  },
  button: {
    marginTop: THEME.spacing.lg,
  },
});
