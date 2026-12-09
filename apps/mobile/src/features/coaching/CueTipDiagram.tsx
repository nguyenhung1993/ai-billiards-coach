import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { THEME } from "@/constants/theme";

export type CueTipDiagramProps = {
  readonly horizontal: number; // [-0.65, +0.65] (- left, + right)
  readonly vertical: number;   // [-0.65, +0.65] (- draw/bottom, + follow/top)
  readonly size?: number;
};

/**
 * Visual white cue-ball diagram showing where the cue tip should strike.
 * Positive vertical (+1) is above center (topspin/follow); negative (-1) is below center (draw).
 */
export function CueTipDiagram({
  horizontal,
  vertical,
  size = 74,
}: CueTipDiagramProps) {
  const radius = size / 2;
  const clampedH = Math.max(-0.75, Math.min(0.75, horizontal));
  const clampedV = Math.max(-0.75, Math.min(0.75, vertical));

  const dotSize = 10;
  const dotX = radius + clampedH * (radius - 6) - dotSize / 2;
  const dotY = radius - clampedV * (radius - 6) - dotSize / 2;
  const safeRingSize = size * 0.65;

  return (
    <View style={styles.wrap}>
      <View
        testID="cue-tip-diagram"
        style={[
          styles.ball,
          { width: size, height: size, borderRadius: radius },
        ]}
      >
        {/* Center crosshairs */}
        <View style={[styles.crossH, { top: radius - 0.5, width: size }]} />
        <View style={[styles.crossV, { left: radius - 0.5, height: size }]} />

        {/* Miscue-safe inner ring (65% radius) */}
        <View
          style={[
            styles.safeRing,
            {
              width: safeRingSize,
              height: safeRingSize,
              borderRadius: safeRingSize / 2,
              left: (size - safeRingSize) / 2,
              top: (size - safeRingSize) / 2,
            },
          ]}
        />

        {/* Recommended tip contact dot */}
        <View
          testID="cue-tip-dot"
          style={[
            styles.tipDot,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              left: dotX,
              top: dotY,
            },
          ]}
        />
      </View>
      <Text style={styles.caption}>Điểm chạm cơ</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    gap: 4,
  },
  ball: {
    backgroundColor: "#F8FAFC",
    borderWidth: 2,
    borderColor: THEME.colors.borderStrong,
    position: "relative",
    overflow: "hidden",
  },
  crossH: {
    position: "absolute",
    height: 1,
    backgroundColor: "rgba(15, 23, 42, 0.2)",
  },
  crossV: {
    position: "absolute",
    width: 1,
    backgroundColor: "rgba(15, 23, 42, 0.2)",
  },
  safeRing: {
    position: "absolute",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(15, 81, 50, 0.45)",
  },
  tipDot: {
    position: "absolute",
    backgroundColor: THEME.colors.errorRed,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  caption: {
    fontSize: 10,
    fontWeight: "600",
    color: THEME.colors.textMuted,
  },
});
