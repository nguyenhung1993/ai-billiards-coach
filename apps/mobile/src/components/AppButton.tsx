import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { THEME } from "@/constants/theme";

export type AppButtonVariant = "primary" | "secondary" | "outline" | "danger" | "ghost";

export type AppButtonProps = {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: AppButtonVariant;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly icon?: React.ReactNode;
  readonly style?: ViewStyle;
  readonly testID?: string;
};

export function AppButton({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  icon,
  style,
  testID,
}: AppButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variantContainerStyles[variant],
        pressed && !isDisabled ? styles.pressed : undefined,
        isDisabled ? styles.disabled : undefined,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === "primary" ? THEME.colors.textOnNeon : THEME.colors.textPrimary}
        />
      ) : (
        <View style={styles.content}>
          {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
          <Text style={[styles.label, variantTextStyles[variant]]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: THEME.spacing.xl,
    paddingVertical: THEME.spacing.md,
    borderRadius: THEME.radius.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrap: {
    marginRight: THEME.spacing.sm,
  },
  label: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.985 }],
  },
  disabled: {
    opacity: 0.45,
  },
});

const variantContainerStyles = StyleSheet.create({
  primary: {
    backgroundColor: THEME.colors.neonGreen,
    borderColor: THEME.colors.neonGreen,
  },
  secondary: {
    backgroundColor: THEME.colors.bgFeltMid,
    borderColor: THEME.colors.bgFeltLight,
  },
  outline: {
    backgroundColor: "transparent",
    borderColor: THEME.colors.borderStrong,
  },
  danger: {
    backgroundColor: THEME.colors.errorBg,
    borderColor: THEME.colors.errorRed,
  },
  ghost: {
    backgroundColor: "transparent",
    borderColor: "transparent",
  },
});

const variantTextStyles = StyleSheet.create({
  primary: {
    color: THEME.colors.textOnNeon,
  },
  secondary: {
    color: THEME.colors.textPrimary,
  },
  outline: {
    color: THEME.colors.textPrimary,
  },
  danger: {
    color: THEME.colors.errorRed,
  },
  ghost: {
    color: THEME.colors.textSecondary,
  },
});
