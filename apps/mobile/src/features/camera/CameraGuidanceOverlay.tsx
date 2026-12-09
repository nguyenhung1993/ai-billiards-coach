import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { THEME } from "@/constants/theme";

export type CameraGuidanceOverlayProps = {
  readonly visible: boolean;
};

export function CameraGuidanceOverlay({ visible }: CameraGuidanceOverlayProps) {
  if (!visible) return null;

  return (
    <View pointerEvents="none" style={styles.overlay}>
      <View style={styles.tipPill}>
        <Text style={styles.tipText}>
          Căn toàn bộ mặt bàn & đủ 6 lỗ nằm trong khung xanh
        </Text>
      </View>

      <View style={styles.frame}>
        {/* 6 pocket markers */}
        <View style={[styles.pocketDot, styles.topLeft]} />
        <View style={[styles.pocketDot, styles.topMid]} />
        <View style={[styles.pocketDot, styles.topRight]} />
        <View style={[styles.pocketDot, styles.bottomLeft]} />
        <View style={[styles.pocketDot, styles.bottomMid]} />
        <View style={[styles.pocketDot, styles.bottomRight]} />

        {/* Center baulk/spot reference */}
        <View style={styles.centerLine} />
      </View>

      <View style={styles.checklistRow}>
        <Text style={styles.checkItem}>• Đủ sáng</Text>
        <Text style={styles.checkItem}>• Giữ chắc tay</Text>
        <Text style={styles.checkItem}>• Thấy rõ 4 góc</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: THEME.spacing.xl,
    paddingHorizontal: THEME.spacing.lg,
  },
  tipPill: {
    backgroundColor: "rgba(13, 17, 16, 0.78)",
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.neonGreen,
  },
  tipText: {
    color: THEME.colors.textPrimary,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  frame: {
    width: "92%",
    aspectRatio: 1.75,
    borderWidth: 2,
    borderColor: "rgba(34, 255, 136, 0.78)",
    borderStyle: "dashed",
    borderRadius: THEME.radius.md,
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  centerLine: {
    width: 1,
    height: "100%",
    backgroundColor: "rgba(34, 255, 136, 0.28)",
  },
  pocketDot: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: THEME.colors.neonGreen,
    borderWidth: 2,
    borderColor: THEME.colors.bgPrimary,
  },
  topLeft: { top: -6, left: -6 },
  topMid: { top: -6, left: "50%", marginLeft: -6 },
  topRight: { top: -6, right: -6 },
  bottomLeft: { bottom: -6, left: -6 },
  bottomMid: { bottom: -6, left: "50%", marginLeft: -6 },
  bottomRight: { bottom: -6, right: -6 },
  checklistRow: {
    flexDirection: "row",
    gap: THEME.spacing.md,
    backgroundColor: "rgba(13, 17, 16, 0.78)",
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.xs + 2,
    borderRadius: THEME.radius.full,
  },
  checkItem: {
    color: THEME.colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
});
