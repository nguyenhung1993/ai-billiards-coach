import React, { useMemo, useRef, useState } from "react";
import {
  Image,
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { THEME } from "@/constants/theme";
import type {
  CalibrationCornerKey,
  CalibrationCorners,
  Point2D,
} from "@/types/domain";

export type CalibrationOverlayCanvasProps = {
  readonly imageUri: string;
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly corners: CalibrationCorners;
  readonly onChangeCorner: (key: CalibrationCornerKey, nextImagePoint: Point2D) => void;
};

type FittedRect = {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly renderWidth: number;
  readonly renderHeight: number;
};

const CORNER_META: readonly {
  readonly key: CalibrationCornerKey;
  readonly shortLabel: string;
  readonly fullLabel: string;
}[] = [
  { key: "topLeft", shortLabel: "1", fullLabel: "Trên-Trái" },
  { key: "topRight", shortLabel: "2", fullLabel: "Trên-Phải" },
  { key: "bottomRight", shortLabel: "3", fullLabel: "Dưới-Phải" },
  { key: "bottomLeft", shortLabel: "4", fullLabel: "Dưới-Trái" },
];

const HANDLE_SIZE = 34;

export function computeContainedImageRect(
  containerWidth: number,
  containerHeight: number,
  imageWidth: number,
  imageHeight: number
): FittedRect {
  if (containerWidth <= 0 || containerHeight <= 0 || imageWidth <= 0 || imageHeight <= 0) {
    return { offsetX: 0, offsetY: 0, renderWidth: 1, renderHeight: 1 };
  }
  const containerRatio = containerWidth / containerHeight;
  const imageRatio = imageWidth / imageHeight;

  if (imageRatio > containerRatio) {
    const renderWidth = containerWidth;
    const renderHeight = containerWidth / imageRatio;
    return {
      offsetX: 0,
      offsetY: (containerHeight - renderHeight) / 2,
      renderWidth,
      renderHeight,
    };
  }
  const renderHeight = containerHeight;
  const renderWidth = containerHeight * imageRatio;
  return {
    offsetX: (containerWidth - renderWidth) / 2,
    offsetY: 0,
    renderWidth,
    renderHeight,
  };
}

function EdgeLine({ from, to }: { readonly from: Point2D; readonly to: Point2D }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const angleRad = Math.atan2(dy, dx);
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;

  return (
    <View
      pointerEvents="none"
      style={[
        styles.edgeLine,
        {
          width: length,
          left: midX - length / 2,
          top: midY - 1.25,
          transform: [{ rotate: `${angleRad}rad` }],
        },
      ]}
    />
  );
}

type DraggableHandleProps = {
  readonly cornerKey: CalibrationCornerKey;
  readonly shortLabel: string;
  readonly screenPoint: Point2D;
  readonly imagePoint: Point2D;
  readonly rect: FittedRect;
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly onMove: (key: CalibrationCornerKey, nextImagePoint: Point2D) => void;
};

function DraggableCornerHandle({
  cornerKey,
  shortLabel,
  screenPoint,
  imagePoint,
  rect,
  imageWidth,
  imageHeight,
  onMove,
}: DraggableHandleProps) {
  const [dragging, setDragging] = useState(false);
  const startImagePtRef = useRef<Point2D>(imagePoint);
  const latestImagePtRef = useRef<Point2D>(imagePoint);
  latestImagePtRef.current = imagePoint;

  const rectRef = useRef<FittedRect>(rect);
  rectRef.current = rect;

  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startImagePtRef.current = latestImagePtRef.current;
          setDragging(true);
        },
        onPanResponderMove: (_, gestureState) => {
          const r = rectRef.current;
          const scaleX = imageWidth / Math.max(r.renderWidth, 1);
          const scaleY = imageHeight / Math.max(r.renderHeight, 1);

          const rawX = startImagePtRef.current.x + gestureState.dx * scaleX;
          const rawY = startImagePtRef.current.y + gestureState.dy * scaleY;

          const clampedX = Math.max(0, Math.min(imageWidth, Math.round(rawX)));
          const clampedY = Math.max(0, Math.min(imageHeight, Math.round(rawY)));

          onMoveRef.current(cornerKey, { x: clampedX, y: clampedY });
        },
        onPanResponderRelease: () => setDragging(false),
        onPanResponderTerminate: () => setDragging(false),
      }),
    [cornerKey, imageHeight, imageWidth]
  );

  return (
    <View
      testID={`calibration-handle-${cornerKey}`}
      {...panResponder.panHandlers}
      style={[
        styles.handleOuter,
        dragging ? styles.handleDragging : undefined,
        {
          left: screenPoint.x - HANDLE_SIZE / 2,
          top: screenPoint.y - HANDLE_SIZE / 2,
        },
      ]}
    >
      <View style={styles.handleInner}>
        <Text style={styles.handleLabel}>{shortLabel}</Text>
      </View>
    </View>
  );
}

export function CalibrationOverlayCanvas({
  imageUri,
  imageWidth,
  imageHeight,
  corners,
  onChangeCorner,
}: CalibrationOverlayCanvasProps) {
  const [layout, setLayout] = useState({ width: 0, height: 0 });

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setLayout({ width, height });
  };

  const rect = useMemo(
    () => computeContainedImageRect(layout.width, layout.height, imageWidth, imageHeight),
    [layout.width, layout.height, imageWidth, imageHeight]
  );

  const toScreen = (pt: Point2D): Point2D => ({
    x: rect.offsetX + (pt.x / Math.max(imageWidth, 1)) * rect.renderWidth,
    y: rect.offsetY + (pt.y / Math.max(imageHeight, 1)) * rect.renderHeight,
  });

  const sTL = toScreen(corners.topLeft);
  const sTR = toScreen(corners.topRight);
  const sBR = toScreen(corners.bottomRight);
  const sBL = toScreen(corners.bottomLeft);

  const topMid: Point2D = { x: (sTL.x + sTR.x) / 2, y: (sTL.y + sTR.y) / 2 };
  const bottomMid: Point2D = { x: (sBL.x + sBR.x) / 2, y: (sBL.y + sBR.y) / 2 };

  return (
    <View style={styles.canvasBox} onLayout={handleLayout}>
      <Image
        source={{ uri: imageUri }}
        style={StyleSheet.absoluteFill}
        resizeMode="contain"
      />

      {layout.width > 0 && layout.height > 0 ? (
        <View style={StyleSheet.absoluteFill}>
          {/* Four table rail edges */}
          <EdgeLine from={sTL} to={sTR} />
          <EdgeLine from={sTR} to={sBR} />
          <EdgeLine from={sBR} to={sBL} />
          <EdgeLine from={sBL} to={sTL} />

          {/* Side pocket midpoint indicators */}
          <View
            pointerEvents="none"
            style={[styles.midPocketMarker, { left: topMid.x - 5, top: topMid.y - 5 }]}
          />
          <View
            pointerEvents="none"
            style={[styles.midPocketMarker, { left: bottomMid.x - 5, top: bottomMid.y - 5 }]}
          />

          {/* Four draggable corner handles */}
          {CORNER_META.map((item) => {
            const imgPt = corners[item.key];
            const scrPt = toScreen(imgPt);
            return (
              <DraggableCornerHandle
                key={item.key}
                cornerKey={item.key}
                shortLabel={item.shortLabel}
                screenPoint={scrPt}
                imagePoint={imgPt}
                rect={rect}
                imageWidth={imageWidth}
                imageHeight={imageHeight}
                onMove={onChangeCorner}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  canvasBox: {
    width: "100%",
    aspectRatio: 16 / 10,
    backgroundColor: "#000000",
    borderRadius: THEME.radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    position: "relative",
  },
  edgeLine: {
    position: "absolute",
    height: 2.5,
    backgroundColor: THEME.colors.neonGreen,
    opacity: 0.9,
  },
  midPocketMarker: {
    position: "absolute",
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: THEME.colors.warningAmber,
    borderWidth: 1.5,
    borderColor: THEME.colors.bgPrimary,
  },
  handleOuter: {
    position: "absolute",
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    borderRadius: HANDLE_SIZE / 2,
    backgroundColor: "rgba(34, 255, 136, 0.25)",
    borderWidth: 2,
    borderColor: THEME.colors.neonGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  handleDragging: {
    transform: [{ scale: 1.22 }],
    backgroundColor: "rgba(34, 255, 136, 0.45)",
  },
  handleInner: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: THEME.colors.neonGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  handleLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: THEME.colors.textOnNeon,
  },
});
