import React, { useMemo, useRef } from "react";
import { PanResponder, Platform, StyleSheet, Text, View } from "react-native";
import { THEME } from "@/constants/theme";

export type CueTipDiagramProps = {
  readonly horizontal: number; // [-0.65, +0.65] (- left, + right)
  readonly vertical: number;   // [-0.65, +0.65] (- draw/bottom, + follow/top)
  readonly size?: number;
  readonly interactive?: boolean;
  readonly caption?: string;
  readonly onChangeTip?: (horizontal: number, vertical: number) => void;
  readonly onDragStateChange?: (dragging: boolean) => void;
};

const MAX_SAFE_TIP_RADIUS = 0.65;
const TIP_DRAG_THROTTLE_MS = 33;

/**
 * Visual white cue-ball diagram showing where the cue tip should strike.
 * Positive vertical (+1) is above center (topspin/follow); negative (-1) is below center (draw).
 * Supports direct finger touch/drag when `interactive={true}` (clamped inside miscue-safe 0.65R circle).
 */
function CueTipDiagramComponent({
  horizontal,
  vertical,
  size = 74,
  interactive = false,
  caption = "Điểm chạm cơ",
  onChangeTip,
  onDragStateChange,
}: CueTipDiagramProps) {
  const radius = size / 2;
  const clampedH = Math.max(-0.75, Math.min(0.75, horizontal));
  const clampedV = Math.max(-0.75, Math.min(0.75, vertical));

  const latestRef = useRef({ interactive, radius, onChangeTip, onDragStateChange });
  latestRef.current = { interactive, radius, onChangeTip, onDragStateChange };
  const touchStartRef = useRef({ x: radius, y: radius });
  const lastEmitMsRef = useRef(0);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const emitFromLocalPoint = (lx: number, ly: number) => {
    const { radius: r, onChangeTip: cb } = latestRef.current;
    if (!cb || r <= 8) return;
    const usable = r - 6;
    let normH = (lx - r) / usable;
    let normV = -(ly - r) / usable;
    const mag = Math.hypot(normH, normV);
    if (mag > MAX_SAFE_TIP_RADIUS) {
      normH = (normH / mag) * MAX_SAFE_TIP_RADIUS;
      normV = (normV / mag) * MAX_SAFE_TIP_RADIUS;
    }
    cb(Number(normH.toFixed(3)), Number(normV.toFixed(3)));
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => latestRef.current.interactive,
        onMoveShouldSetPanResponder: () => latestRef.current.interactive,
        onPanResponderGrant: (evt) => {
          const lx = evt.nativeEvent.locationX;
          const ly = evt.nativeEvent.locationY;
          touchStartRef.current = { x: lx, y: ly };
          lastPointRef.current = { x: lx, y: ly };
          lastEmitMsRef.current = Date.now();
          latestRef.current.onDragStateChange?.(true);
          emitFromLocalPoint(lx, ly);
        },
        onPanResponderMove: (_, gestureState) => {
          const lx = touchStartRef.current.x + gestureState.dx;
          const ly = touchStartRef.current.y + gestureState.dy;
          lastPointRef.current = { x: lx, y: ly };
          const now = Date.now();
          if (now - lastEmitMsRef.current < TIP_DRAG_THROTTLE_MS) {
            return;
          }
          lastEmitMsRef.current = now;
          emitFromLocalPoint(lx, ly);
        },
        onPanResponderRelease: () => {
          if (lastPointRef.current) {
            emitFromLocalPoint(lastPointRef.current.x, lastPointRef.current.y);
            lastPointRef.current = null;
          }
          latestRef.current.onDragStateChange?.(false);
        },
        onPanResponderTerminate: () => {
          lastPointRef.current = null;
          latestRef.current.onDragStateChange?.(false);
        },
        onPanResponderTerminationRequest: () => false,
      }),
    []
  );

  const dotSize = interactive ? 14 : 10;
  const dotX = radius + clampedH * (radius - 6) - dotSize / 2;
  const dotY = radius - clampedV * (radius - 6) - dotSize / 2;
  const safeRingSize = size * 0.65;

  return (
    <View style={styles.wrap}>
      <View
        testID="cue-tip-diagram"
        {...(interactive ? panResponder.panHandlers : {})}
        style={[
          styles.ball,
          interactive ? styles.ballInteractive : undefined,
          interactive && Platform.OS === "web" ? ({ touchAction: "none", userSelect: "none", cursor: "pointer" } as object) : undefined,
          { width: size, height: size, borderRadius: radius },
        ]}
      >
        {/* Center crosshairs */}
        <View pointerEvents="none" style={[styles.crossH, { top: radius - 0.5, width: size }]} />
        <View pointerEvents="none" style={[styles.crossV, { left: radius - 0.5, height: size }]} />

        {/* Miscue-safe inner ring (65% radius) */}
        <View
          pointerEvents="none"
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

        {/* Recommended or user-dragged tip contact dot */}
        <View
          pointerEvents="none"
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
      <Text style={styles.caption}>{caption}</Text>
    </View>
  );
}

export const CueTipDiagram = React.memo(CueTipDiagramComponent);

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
  ballInteractive: {
    borderColor: THEME.colors.neonGreen,
    borderWidth: 2.5,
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
