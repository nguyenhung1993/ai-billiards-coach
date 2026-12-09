import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import {
  Canvas,
  Circle,
  DashPathEffect,
  Line,
  Path,
  Rect,
  RoundedRect,
  vec,
} from "@shopify/react-native-skia";
import { THEME } from "@/constants/theme";
import {
  computeTableViewport,
  hitTestBall,
  hitTestPocket,
  hitTestPositionGoal,
  screenPxToTableMm,
  tableMmToScreenPx,
  type TableViewport,
} from "@/features/table/tableGeometry";
import type { Ball, Point2D, PositionGoal, Table } from "@/types/domain";

export type TrajectoryOverlayData = {
  readonly cueTrajectory?: readonly Point2D[];
  readonly objectTrajectory?: readonly Point2D[];
  readonly alternativeTrajectories?: readonly (readonly Point2D[])[];
  readonly ghostBallPosition?: Point2D;
  readonly railContactPoints?: readonly Point2D[];
  readonly tangentLine?: readonly Point2D[];
  readonly collisionWarningPoint?: Point2D;
};

export type CanvasInteractionMode = "edit-balls" | "place-goal" | "aim-shot" | "readonly";

export type PoolTableCanvasProps = {
  readonly table: Table;
  readonly balls: readonly Ball[];
  readonly lowConfidenceIds?: readonly string[];
  readonly selectedBallId?: string | null;
  readonly cueBallId?: string | null;
  readonly targetBallId?: string | null;
  readonly targetPocketId?: string | null;
  readonly positionGoal?: PositionGoal | null;
  readonly trajectories?: TrajectoryOverlayData;
  readonly interactionMode?: CanvasInteractionMode;
  readonly isActive?: boolean;
  readonly aimAngleRad?: number | null;
  readonly onChangeAimAngle?: (nextAngleRad: number) => void;
  readonly onSelectBall?: (ballId: string | null) => void;
  readonly onBeginDragBall?: (ballId: string) => void;
  readonly onMoveBall?: (ballId: string, nextPositionMm: Point2D) => void;
  readonly onSelectPocket?: (pocketId: string) => void;
  readonly onMovePositionGoal?: (nextCenterMm: Point2D) => void;
};

const SOLID_COLORS = [
  "#EAB308", // 1 yellow
  "#2563EB", // 2 blue
  "#DC2626", // 3 red
  "#7C3AED", // 4 purple
  "#EA580C", // 5 orange
  "#16A34A", // 6 green
  "#991B1B", // 7 maroon
] as const;

function getBallFillColor(ball: Ball, index: number): string {
  if (ball.type === "cue") return "#F8FAFC";
  if (ball.type === "eight") return "#111827";
  return SOLID_COLORS[index % SOLID_COLORS.length] ?? "#DC2626";
}

function buildPolylinePath(points: readonly Point2D[], viewport: TableViewport): string {
  if (points.length < 2) return "";
  const first = tableMmToScreenPx(points[0]!, viewport);
  const segments: string[] = [`M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`];
  for (let i = 1; i < points.length; i += 1) {
    const pt = tableMmToScreenPx(points[i]!, viewport);
    segments.push(`L ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`);
  }
  return segments.join(" ");
}

type DragTarget =
  | { readonly kind: "none" }
  | { readonly kind: "ball"; readonly ballId: string }
  | { readonly kind: "goal" }
  | { readonly kind: "aim" }
  | { readonly kind: "pan"; readonly startPanX: number; readonly startPanY: number };

const DRAG_THROTTLE_MS = 33; // ~30 FPS cap prevents Skia/JS bridge flooding during rapid drag

function PoolTableCanvasComponent({
  table,
  balls,
  lowConfidenceIds = [],
  selectedBallId = null,
  cueBallId = null,
  targetBallId = null,
  targetPocketId = null,
  positionGoal = null,
  trajectories,
  interactionMode = "edit-balls",
  isActive = true,
  aimAngleRad = null,
  onChangeAimAngle,
  onSelectBall,
  onBeginDragBall,
  onMoveBall,
  onSelectPocket,
  onMovePositionGoal,
}: PoolTableCanvasProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanMode, setIsPanMode] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const [mountGen, setMountGen] = useState(0);

  // Defer Skia TextureView creation until Android react-native-screens finishes transitioning
  // so the OpenGL surface always binds to the live window and NEVER renders solid black.
  useEffect(() => {
    if (!isActive) {
      setCanvasReady(false);
      return;
    }
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        if (!cancelled) {
          setMountGen((g) => g + 1);
          setCanvasReady(true);
        }
      }, 180);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [isActive]);

  const viewport = useMemo(
    () =>
      computeTableViewport({
        canvasWidth: size.width,
        canvasHeight: size.height,
        table,
        zoom,
        panX: pan.x,
        panY: pan.y,
      }),
    [size.width, size.height, table, zoom, pan.x, pan.y]
  );

  // Refs keep PanResponder fresh without re-creating it on every drag frame
  const latestRef = useRef({
    table,
    balls,
    cueBallId,
    positionGoal,
    viewport,
    zoom,
    pan,
    isPanMode,
    interactionMode,
    onChangeAimAngle,
    onSelectBall,
    onBeginDragBall,
    onMoveBall,
    onSelectPocket,
    onMovePositionGoal,
  });
  latestRef.current = {
    table,
    balls,
    cueBallId,
    positionGoal,
    viewport,
    zoom,
    pan,
    isPanMode,
    interactionMode,
    onChangeAimAngle,
    onSelectBall,
    onBeginDragBall,
    onMoveBall,
    onSelectPocket,
    onMovePositionGoal,
  };

  const dragTargetRef = useRef<DragTarget>({ kind: "none" });
  const touchStartPxRef = useRef<Point2D>({ x: 0, y: 0 });
  const lastMoveEmitMsRef = useRef<number>(0);
  const lastDragPxRef = useRef<Point2D | null>(null);

  const emitDragAtPx = (currentPx: Point2D) => {
    const target = dragTargetRef.current;
    const {
      balls: currBalls,
      cueBallId: currCueId,
      viewport: vp,
      onChangeAimAngle: changeAimCb,
      onMoveBall: moveBallCb,
      onMovePositionGoal: moveGoalCb,
    } = latestRef.current;

    if (target.kind === "aim") {
      const cueBall = currBalls.find((b) => b.id === currCueId) ?? currBalls.find((b) => b.type === "cue");
      if (cueBall) {
        const mm = screenPxToTableMm(currentPx, vp);
        const dx = mm.x - cueBall.position.x;
        const dy = mm.y - cueBall.position.y;
        if (Math.hypot(dx, dy) > 8) {
          changeAimCb?.(Math.atan2(dy, dx));
        }
      }
    } else if (target.kind === "ball") {
      const mm = screenPxToTableMm(currentPx, vp);
      moveBallCb?.(target.ballId, mm);
    } else if (target.kind === "goal") {
      const mm = screenPxToTableMm(currentPx, vp);
      moveGoalCb?.(mm);
    } else if (target.kind === "pan") {
      const dx = currentPx.x - touchStartPxRef.current.x;
      const dy = currentPx.y - touchStartPxRef.current.y;
      const fullW = vp.playWidthPx + vp.railThicknessPx * 2;
      const fullH = vp.playHeightPx + vp.railThicknessPx * 2;
      const maxPanX = Math.max(0, (fullW - vp.canvasWidth) * 0.5 + 16);
      const maxPanY = Math.max(0, (fullH - vp.canvasHeight) * 0.5 + 16);
      const nextX = Math.max(-maxPanX, Math.min(maxPanX, target.startPanX + dx));
      const nextY = Math.max(-maxPanY, Math.min(maxPanY, target.startPanY + dy));
      setPan({ x: nextX, y: nextY });
    }
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () =>
          latestRef.current.interactionMode !== "readonly" || latestRef.current.zoom > 1.01,
        onMoveShouldSetPanResponder: () =>
          latestRef.current.interactionMode !== "readonly" || latestRef.current.zoom > 1.01,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const {
            table: currTable,
            balls: currBalls,
            cueBallId: currCueId,
            positionGoal: currGoal,
            viewport: vp,
            zoom: currZoom,
            pan: currPan,
            isPanMode: currPanMode,
            interactionMode: mode,
            onChangeAimAngle: changeAimCb,
            onSelectBall: selectBallCb,
            onBeginDragBall: beginDragCb,
            onSelectPocket: selectPocketCb,
            onMovePositionGoal: moveGoalCb,
          } = latestRef.current;

          const touchPx: Point2D = {
            x: evt.nativeEvent.locationX,
            y: evt.nativeEvent.locationY,
          };
          touchStartPxRef.current = touchPx;

          // When zoomed in during readonly mode (or explicit Pan mode), dragging pans the zoomed table
          if (currZoom > 1.01 && (mode === "readonly" || currPanMode)) {
            dragTargetRef.current = {
              kind: "pan",
              startPanX: currPan.x,
              startPanY: currPan.y,
            };
            return;
          }

          if (mode === "readonly") {
            dragTargetRef.current = { kind: "none" };
            return;
          }

          if (mode === "aim-shot") {
            const cueBall = currBalls.find((b) => b.id === currCueId) ?? currBalls.find((b) => b.type === "cue");
            if (cueBall) {
              const mm = screenPxToTableMm(touchPx, vp);
              const dx = mm.x - cueBall.position.x;
              const dy = mm.y - cueBall.position.y;
              if (Math.hypot(dx, dy) > 8) {
                changeAimCb?.(Math.atan2(dy, dx));
              }
              dragTargetRef.current = { kind: "aim" };
            }
            return;
          }

          if (mode === "place-goal") {
            const mm = screenPxToTableMm(touchPx, vp);
            dragTargetRef.current = { kind: "goal" };
            moveGoalCb?.(mm);
            return;
          }

          const hitBall = hitTestBall(touchPx, currBalls, vp);
          if (hitBall) {
            selectBallCb?.(hitBall.id);
            beginDragCb?.(hitBall.id);
            dragTargetRef.current = { kind: "ball", ballId: hitBall.id };
            return;
          }

          const hitPocket = hitTestPocket(touchPx, currTable, vp);
          if (hitPocket) {
            selectPocketCb?.(hitPocket.id);
            dragTargetRef.current = { kind: "none" };
            return;
          }

          if (hitTestPositionGoal(touchPx, currGoal, vp)) {
            dragTargetRef.current = { kind: "goal" };
            return;
          }

          selectBallCb?.(null);
          if (currZoom > 1.01) {
            dragTargetRef.current = {
              kind: "pan",
              startPanX: currPan.x,
              startPanY: currPan.y,
            };
          } else {
            dragTargetRef.current = { kind: "none" };
          }
        },
        onPanResponderMove: (_, gestureState) => {
          const currentPx: Point2D = {
            x: touchStartPxRef.current.x + gestureState.dx,
            y: touchStartPxRef.current.y + gestureState.dy,
          };
          lastDragPxRef.current = currentPx;
          const now = Date.now();
          if (now - lastMoveEmitMsRef.current < DRAG_THROTTLE_MS) {
            return;
          }
          lastMoveEmitMsRef.current = now;
          emitDragAtPx(currentPx);
        },
        onPanResponderRelease: () => {
          if (lastDragPxRef.current && dragTargetRef.current.kind !== "none") {
            emitDragAtPx(lastDragPxRef.current);
          }
          lastDragPxRef.current = null;
          dragTargetRef.current = { kind: "none" };
        },
        onPanResponderTerminate: () => {
          lastDragPxRef.current = null;
          dragTargetRef.current = { kind: "none" };
        },
      }),
    []
  );

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize({ width, height });
  };

  const handleZoomIn = () => {
    setZoom((prev) => Math.min(3.0, Number((prev + 0.4).toFixed(2))));
  };

  const handleZoomOut = () => {
    setZoom((prev) => {
      const next = Math.max(1, Number((prev - 0.4).toFixed(2)));
      if (next <= 1.01) {
        setPan({ x: 0, y: 0 });
        setIsPanMode(false);
      } else {
        const nextVp = computeTableViewport({
          canvasWidth: size.width,
          canvasHeight: size.height,
          table,
          zoom: next,
          panX: 0,
          panY: 0,
        });
        const maxPanX = Math.max(0, (nextVp.playWidthPx + nextVp.railThicknessPx * 2 - size.width) * 0.5 + 16);
        const maxPanY = Math.max(0, (nextVp.playHeightPx + nextVp.railThicknessPx * 2 - size.height) * 0.5 + 16);
        setPan((cur) => ({
          x: Math.max(-maxPanX, Math.min(maxPanX, cur.x)),
          y: Math.max(-maxPanY, Math.min(maxPanY, cur.y)),
        }));
      }
      return next;
    });
  };

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsPanMode(false);
  };

  const lowConfSet = useMemo(() => new Set(lowConfidenceIds), [lowConfidenceIds]);

  // Memoize SVG polyline strings so Skia never re-parses identical paths twice per frame
  const altPathStrs = useMemo(
    () =>
      (trajectories?.alternativeTrajectories ?? [])
        .filter((pts) => pts.length >= 2)
        .map((pts) => buildPolylinePath(pts, viewport)),
    [trajectories?.alternativeTrajectories, viewport]
  );
  const objectPathStr = useMemo(
    () =>
      trajectories?.objectTrajectory && trajectories.objectTrajectory.length >= 2
        ? buildPolylinePath(trajectories.objectTrajectory, viewport)
        : "",
    [trajectories?.objectTrajectory, viewport]
  );
  const cuePathStr = useMemo(
    () =>
      trajectories?.cueTrajectory && trajectories.cueTrajectory.length >= 2
        ? buildPolylinePath(trajectories.cueTrajectory, viewport)
        : "",
    [trajectories?.cueTrajectory, viewport]
  );
  const tangentPathStr = useMemo(
    () =>
      trajectories?.tangentLine && trajectories.tangentLine.length >= 2
        ? buildPolylinePath(trajectories.tangentLine, viewport)
        : "",
    [trajectories?.tangentLine, viewport]
  );

  const rail = viewport.railThicknessPx;
  const outerX = viewport.playOriginX - rail;
  const outerY = viewport.playOriginY - rail;
  const outerW = viewport.playWidthPx + rail * 2;
  const outerH = viewport.playHeightPx + rail * 2;

  const baulkX = viewport.playOriginX + viewport.playWidthPx * 0.25;
  const footSpotPx = tableMmToScreenPx(
    { x: table.width * 0.75, y: table.height * 0.5 },
    viewport
  );
  const centerSpotPx = tableMmToScreenPx(
    { x: table.width * 0.5, y: table.height * 0.5 },
    viewport
  );

  // All 18 standard WPA Pool diamond sights:
  // - Top & Bottom long rails: 6 sights each (1/8..3/8 and 5/8..7/8 -> nút 1, 2, 3, 5, 6, 7)
  // - Left & Right short rails: 3 sights each (1/4, 2/4, 3/4 -> nút 1, 2, 3)
  const railDiamonds = useMemo(() => {
    const pts: Array<{
      readonly x: number;
      readonly y: number;
      readonly label: string;
      readonly rail: "top" | "bottom" | "left" | "right";
    }> = [];
    const longSights: readonly [number, string][] = [
      [0.125, "1"],
      [0.25, "2"],
      [0.375, "3"],
      [0.625, "5"],
      [0.75, "6"],
      [0.875, "7"],
    ];
    for (const [f, lbl] of longSights) {
      pts.push({
        x: viewport.playOriginX + viewport.playWidthPx * f,
        y: viewport.playOriginY - rail * 0.52,
        label: lbl,
        rail: "top",
      });
      pts.push({
        x: viewport.playOriginX + viewport.playWidthPx * f,
        y: viewport.playOriginY + viewport.playHeightPx + rail * 0.52,
        label: lbl,
        rail: "bottom",
      });
    }
    const shortSights: readonly [number, string][] = [
      [0.25, "1"],
      [0.5, "2"],
      [0.75, "3"],
    ];
    for (const [f, lbl] of shortSights) {
      pts.push({
        x: viewport.playOriginX - rail * 0.52,
        y: viewport.playOriginY + viewport.playHeightPx * f,
        label: lbl,
        rail: "left",
      });
      pts.push({
        x: viewport.playOriginX + viewport.playWidthPx + rail * 0.52,
        y: viewport.playOriginY + viewport.playHeightPx * f,
        label: lbl,
        rail: "right",
      });
    }
    return pts;
  }, [viewport.playOriginX, viewport.playOriginY, viewport.playWidthPx, viewport.playHeightPx, rail]);

  const toolbarHint =
    zoom > 1.01 && (interactionMode === "readonly" || isPanMode)
      ? "Kéo trực tiếp trên bàn để xem mọi góc"
      : interactionMode === "aim-shot"
        ? "Chạm & kéo trên bàn để xoay hướng bi A"
        : interactionMode === "place-goal"
          ? "Chạm trên bàn để đặt vùng điều bi"
          : zoom > 1.01
            ? "Đang phóng to • Bấm Kéo bàn hoặc kéo vùng trống"
            : "Tỷ lệ 1:1 chuẩn WPA (18 nút băng)";

  return (
    <View style={styles.outerStack}>
      <View testID="pool-table-canvas-container" style={styles.wrapper} onLayout={handleLayout}>
      {/* Lightweight felt fallback during 150ms screen transition (prevents any black flash) */}
      {!canvasReady ? (
        <View pointerEvents="none" style={styles.feltPlaceholder}>
          <View style={styles.feltPlaceholderInner} />
        </View>
      ) : null}

      {isActive && canvasReady && size.width > 0 && size.height > 0 ? (
        <View
          style={StyleSheet.absoluteFill}
          collapsable={false}
          {...panResponder.panHandlers}
        >
          <Canvas
            key={`skia-${mountGen}-${Math.round(size.width)}-${Math.round(size.height)}`}
            style={{ width: size.width, height: size.height }}
          >
            {/* Outer hardwood / charcoal rail frame */}
            <RoundedRect
              x={outerX}
              y={outerY}
              width={outerW}
              height={outerH}
              r={14}
              color="#2A1F18"
            />
            <RoundedRect
              x={outerX + 2}
              y={outerY + 2}
              width={Math.max(outerW - 4, 1)}
              height={Math.max(outerH - 4, 1)}
              r={12}
              color="#3D2B1F"
              style="stroke"
              strokeWidth={1.5}
            />

            {/* Cushion inner rail bevel */}
            <Rect
              x={viewport.playOriginX - 3}
              y={viewport.playOriginY - 3}
              width={viewport.playWidthPx + 6}
              height={viewport.playHeightPx + 6}
              color="#08301E"
            />

            {/* Calibrated playing surface (Deep Billiards Green felt) */}
            <Rect
              x={viewport.playOriginX}
              y={viewport.playOriginY}
              width={viewport.playWidthPx}
              height={viewport.playHeightPx}
              color={THEME.colors.bgFeltMid}
            />

            {/* Head string (baulk line), center spot & foot spot */}
            <Line
              p1={vec(baulkX, viewport.playOriginY)}
              p2={vec(baulkX, viewport.playOriginY + viewport.playHeightPx)}
              color="rgba(255, 255, 255, 0.16)"
              strokeWidth={1}
            />
            <Circle cx={centerSpotPx.x} cy={centerSpotPx.y} r={2.5} color="rgba(255, 255, 255, 0.25)" />
            <Circle cx={footSpotPx.x} cy={footSpotPx.y} r={3} color="rgba(255, 255, 255, 0.35)" />

            {/* All 18 standard WPA rail diamond sights (6 top, 6 bottom, 3 left, 3 right) */}
            {railDiamonds.map((d, idx) => (
              <Circle key={`d-${idx}`} cx={d.x} cy={d.y} r={2.2} color="rgba(245, 230, 196, 0.88)" />
            ))}

            {/* Desired cue-ball landing region (Position Goal) */}
            {positionGoal ? (() => {
              const goalCenter = tableMmToScreenPx(positionGoal.center, viewport);
              const goalRadiusPx = Math.max(positionGoal.radius * viewport.scalePxPerMm, 14);
              return (
                <>
                  <Circle
                    cx={goalCenter.x}
                    cy={goalCenter.y}
                    r={goalRadiusPx}
                    color="rgba(34, 255, 136, 0.16)"
                  />
                  <Circle
                    cx={goalCenter.x}
                    cy={goalCenter.y}
                    r={goalRadiusPx}
                    color={THEME.colors.landingZone}
                    style="stroke"
                    strokeWidth={2}
                  >
                    <DashPathEffect intervals={[6, 4]} />
                  </Circle>
                  <Line
                    p1={vec(goalCenter.x - 6, goalCenter.y)}
                    p2={vec(goalCenter.x + 6, goalCenter.y)}
                    color={THEME.colors.landingZone}
                    strokeWidth={1.5}
                  />
                  <Line
                    p1={vec(goalCenter.x, goalCenter.y - 6)}
                    p2={vec(goalCenter.x, goalCenter.y + 6)}
                    color={THEME.colors.landingZone}
                    strokeWidth={1.5}
                  />
                </>
              );
            })() : null}

            {/* Six pockets (Exact 1:1 WPA scale: corner r=57mm, side r=62mm) */}
            {table.pockets.map((pocket) => {
              const pPx = tableMmToScreenPx(pocket.position, viewport);
              const pRad = Math.max(pocket.radius * viewport.scalePxPerMm, 5.5);
              const isSelectedPocket = pocket.id === targetPocketId;

              return (
                <React.Fragment key={pocket.id}>
                  <Circle cx={pPx.x} cy={pPx.y} r={pRad + 1.8} color="#18120E" />
                  <Circle cx={pPx.x} cy={pPx.y} r={pRad} color="#060807" />
                  {isSelectedPocket ? (
                    <Circle
                      cx={pPx.x}
                      cy={pPx.y}
                      r={pRad + 3.8}
                      color={THEME.colors.neonGreen}
                      style="stroke"
                      strokeWidth={2.2}
                    />
                  ) : null}
                </React.Fragment>
              );
            })}

            {/* Optional trajectory overlays (Phase 9 & 11) */}
            {altPathStrs.map((pathStr, idx) => (
              <Path
                key={`alt-${idx}`}
                path={pathStr}
                color={THEME.colors.alternativeShot}
                style="stroke"
                strokeWidth={2}
              >
                <DashPathEffect intervals={[5, 5]} />
              </Path>
            ))}

            {objectPathStr ? (
              <Path
                path={objectPathStr}
                color={THEME.colors.trajectoryObject}
                style="stroke"
                strokeWidth={1.8}
              />
            ) : null}

            {/* Exact 1:1 swept physical body width (57.15 mm) of Cue Ball A along its path */}
            {cuePathStr ? (
              <>
                <Path
                  path={cuePathStr}
                  color="rgba(255, 255, 255, 0.16)"
                  style="stroke"
                  strokeWidth={Math.max(table.ballRadius * 2 * viewport.scalePxPerMm, 6.4)}
                  strokeCap="round"
                  strokeJoin="round"
                />
                <Path
                  path={cuePathStr}
                  color={THEME.colors.trajectoryCue}
                  style="stroke"
                  strokeWidth={1.6}
                />
              </>
            ) : null}

            {tangentPathStr ? (
              <Path
                path={tangentPathStr}
                color="rgba(250, 204, 21, 0.72)"
                style="stroke"
                strokeWidth={1.5}
              >
                <DashPathEffect intervals={[4, 4]} />
              </Path>
            ) : null}

            {trajectories?.railContactPoints?.map((rcPt, idx) => {
              const ptPx = tableMmToScreenPx(rcPt, viewport);
              return (
                <React.Fragment key={`rc-${idx}`}>
                  <Circle
                    cx={ptPx.x}
                    cy={ptPx.y}
                    r={5}
                    color="#FACC15"
                  />
                  <Circle
                    cx={ptPx.x}
                    cy={ptPx.y}
                    r={5}
                    color="#0D1110"
                    style="stroke"
                    strokeWidth={1.2}
                  />
                </React.Fragment>
              );
            })}

            {trajectories?.ghostBallPosition ? (() => {
              const gb = tableMmToScreenPx(trajectories.ghostBallPosition, viewport);
              const rPx = Math.max(table.ballRadius * viewport.scalePxPerMm, 3.2);
              return (
                <Circle
                  cx={gb.x}
                  cy={gb.y}
                  r={rPx}
                  color="rgba(255, 255, 255, 0.85)"
                  style="stroke"
                  strokeWidth={1.4}
                >
                  <DashPathEffect intervals={[3, 2]} />
                </Circle>
              );
            })() : null}

            {/* Interactive Live Aim Guide Ray & Handle (Sandbox "Tự thử" mode) */}
            {interactionMode === "aim-shot" && aimAngleRad !== null && (() => {
              const cueBall = balls.find((b) => b.id === cueBallId) ?? balls.find((b) => b.type === "cue");
              if (!cueBall) return null;
              const startPx = tableMmToScreenPx(cueBall.position, viewport);
              const handleDistMm = 420;
              const handleMm = {
                x: Math.max(20, Math.min(table.width - 20, cueBall.position.x + Math.cos(aimAngleRad) * handleDistMm)),
                y: Math.max(20, Math.min(table.height - 20, cueBall.position.y + Math.sin(aimAngleRad) * handleDistMm)),
              };
              const handlePx = tableMmToScreenPx(handleMm, viewport);
              return (
                <>
                  <Line
                    p1={vec(startPx.x, startPx.y)}
                    p2={vec(handlePx.x, handlePx.y)}
                    color="#22FF88"
                    strokeWidth={2.2}
                  >
                    <DashPathEffect intervals={[5, 4]} />
                  </Line>
                  <Circle
                    cx={handlePx.x}
                    cy={handlePx.y}
                    r={7.5}
                    color="rgba(34, 255, 136, 0.28)"
                  />
                  <Circle
                    cx={handlePx.x}
                    cy={handlePx.y}
                    r={7.5}
                    color="#22FF88"
                    style="stroke"
                    strokeWidth={2}
                  />
                  <Circle cx={handlePx.x} cy={handlePx.y} r={2.5} color="#FFFFFF" />
                </>
              );
            })()}

            {trajectories?.collisionWarningPoint ? (() => {
              const cw = tableMmToScreenPx(trajectories.collisionWarningPoint, viewport);
              return (
                <Circle
                  cx={cw.x}
                  cy={cw.y}
                  r={10}
                  color={THEME.colors.collisionWarning}
                  style="stroke"
                  strokeWidth={2.5}
                />
              );
            })() : null}

            {/* Balls (Exact 1:1 WPA scale: diameter 57.15 mm, radius 28.575 mm) */}
            {balls.map((ball, idx) => {
              const center = tableMmToScreenPx(ball.position, viewport);
              const rPx = Math.max(ball.radius * viewport.scalePxPerMm, 3.2);
              const fill = getBallFillColor(ball, idx);
              const isSelected = ball.id === selectedBallId;
              const isCue = ball.id === cueBallId;
              const isTarget = ball.id === targetBallId;
              const isLowConf = lowConfSet.has(ball.id);

              return (
                <React.Fragment key={ball.id}>
                  {/* Contact drop shadow */}
                  <Circle
                    cx={center.x + 1}
                    cy={center.y + 1.2}
                    r={rPx}
                    color="rgba(0, 0, 0, 0.36)"
                  />

                  {/* Low-confidence warning halo */}
                  {isLowConf ? (
                    <Circle
                      cx={center.x}
                      cy={center.y}
                      r={rPx + 2.8}
                      color={THEME.colors.warningAmber}
                      style="stroke"
                      strokeWidth={1.5}
                    >
                      <DashPathEffect intervals={[3, 2]} />
                    </Circle>
                  ) : null}

                  {/* Cue / Target / Selected rings */}
                  {isCue ? (
                    <Circle
                      cx={center.x}
                      cy={center.y}
                      r={rPx + 2}
                      color={THEME.colors.neonGreen}
                      style="stroke"
                      strokeWidth={1.5}
                    />
                  ) : null}
                  {isTarget ? (
                    <Circle
                      cx={center.x}
                      cy={center.y}
                      r={rPx + 2}
                      color={THEME.colors.trajectoryObject}
                      style="stroke"
                      strokeWidth={1.5}
                    />
                  ) : null}
                  {isSelected ? (
                    <Circle
                      cx={center.x}
                      cy={center.y}
                      r={rPx + 3.8}
                      color="#FFFFFF"
                      style="stroke"
                      strokeWidth={1.2}
                    />
                  ) : null}

                  {/* Ball sphere body */}
                  {ball.type === "stripe" ? (
                    <>
                      <Circle cx={center.x} cy={center.y} r={rPx} color="#F8FAFC" />
                      <Rect
                        x={center.x - rPx * 0.85}
                        y={center.y - rPx * 0.42}
                        width={rPx * 1.7}
                        height={rPx * 0.84}
                        color={fill}
                      />
                    </>
                  ) : (
                    <Circle cx={center.x} cy={center.y} r={rPx} color={fill} />
                  )}

                  {/* Specular highlight */}
                  <Circle
                    cx={center.x - rPx * 0.28}
                    cy={center.y - rPx * 0.28}
                    r={Math.max(rPx * 0.22, 1.8)}
                    color="rgba(255, 255, 255, 0.45)"
                  />
                </React.Fragment>
              );
            })}
          </Canvas>

          {/* Crisp diamond numbers, ball & rail contact (C1–C4) labels overlay */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {railDiamonds.map((d, idx) => {
              const offsetX =
                d.rail === "left" ? -11 : d.rail === "right" ? 3 : -5;
              const offsetY =
                d.rail === "top" ? -11 : d.rail === "bottom" ? 2 : -5;
              return (
                <Text
                  key={`dlbl-${idx}`}
                  style={[
                    styles.diamondLabelText,
                    { left: d.x + offsetX, top: d.y + offsetY },
                  ]}
                >
                  {d.label}
                </Text>
              );
            })}
            {trajectories?.railContactPoints?.map((rcPt, idx) => {
              const ptPx = tableMmToScreenPx(rcPt, viewport);
              return (
                <View
                  key={`rclbl-${idx}`}
                  style={[
                    styles.railBadgeWrap,
                    { left: ptPx.x - 12, top: ptPx.y - 20 },
                  ]}
                >
                  <Text style={styles.railBadgeText}>C{idx + 1}</Text>
                </View>
              );
            })}
            {balls.map((ball) => {
              const center = tableMmToScreenPx(ball.position, viewport);
              const rPx = Math.max(ball.radius * viewport.scalePxPerMm, 3.2);
              const badgeText =
                ball.id === cueBallId
                  ? "A"
                  : ball.id === targetBallId
                    ? "B"
                    : ball.label ?? "";
              if (!badgeText) return null;

              const isLightBall = ball.type === "cue" || ball.type === "stripe";
              const labelOffsetY = rPx < 5.5 ? -(rPx + 11) : -7;
              return (
                <View
                  key={`lbl-${ball.id}`}
                  style={[
                    styles.ballLabelWrap,
                    { left: center.x - 9, top: center.y + labelOffsetY },
                  ]}
                >
                  <Text
                    style={[
                      styles.ballLabelText,
                      rPx < 5.5
                        ? styles.ballLabelFloating
                        : isLightBall
                          ? styles.ballLabelDark
                          : styles.ballLabelLight,
                    ]}
                  >
                    {badgeText}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
      </View>

      {/* External Zoom Toolbar below the table — NEVER covers pockets, balls, or C1–C4 labels */}
      <View style={styles.toolbarRow}>
        <Text numberOfLines={1} style={styles.toolbarHint}>
          {toolbarHint}
        </Text>
        <View style={styles.toolbarRight}>
          {zoom > 1.01 && interactionMode !== "readonly" ? (
            <Pressable
              testID="toggle-pan-mode-btn"
              onPress={() => setIsPanMode((prev) => !prev)}
              style={[
                styles.panModeBtn,
                isPanMode ? styles.panModeBtnActive : undefined,
              ]}
            >
              <Text
                style={[
                  styles.panModeBtnText,
                  isPanMode ? styles.panModeBtnTextActive : undefined,
                ]}
              >
                {isPanMode ? "Đang kéo bàn" : "Kéo bàn"}
              </Text>
            </Pressable>
          ) : null}
          <View style={styles.zoomControls}>
            <Pressable testID="zoom-out-btn" style={styles.zoomBtn} onPress={handleZoomOut}>
              <Text style={styles.zoomBtnText}>−</Text>
            </Pressable>
            <Pressable testID="zoom-reset-btn" style={styles.zoomValueBtn} onPress={handleResetView}>
              <Text style={styles.zoomValueText}>{zoom.toFixed(1)}×</Text>
            </Pressable>
            <Pressable testID="zoom-in-btn" style={styles.zoomBtn} onPress={handleZoomIn}>
              <Text style={styles.zoomBtnText}>+</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

export const PoolTableCanvas = React.memo(PoolTableCanvasComponent);

const styles = StyleSheet.create({
  outerStack: {
    width: "100%",
    gap: 5,
  },
  wrapper: {
    width: "100%",
    aspectRatio: 1.82,
    backgroundColor: "#0A0E0D",
    borderRadius: THEME.radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    position: "relative",
  },
  feltPlaceholder: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    padding: 12,
    backgroundColor: "#2A1F18",
  },
  feltPlaceholderInner: {
    flex: 1,
    borderRadius: 6,
    backgroundColor: THEME.colors.bgFeltMid,
    borderWidth: 2,
    borderColor: "#08301E",
  },
  ballLabelWrap: {
    position: "absolute",
    width: 18,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  ballLabelText: {
    fontSize: 7.5,
    fontWeight: "900",
    textAlign: "center",
  },
  ballLabelDark: {
    color: "#0D1110",
  },
  ballLabelLight: {
    color: "#FFFFFF",
  },
  ballLabelFloating: {
    color: "#F8FAFC",
    fontSize: 8,
    textShadowColor: "rgba(0, 0, 0, 0.9)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  railBadgeWrap: {
    position: "absolute",
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: "rgba(13, 17, 16, 0.85)",
    borderWidth: 1,
    borderColor: "#FACC15",
  },
  railBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#FACC15",
  },
  diamondLabelText: {
    position: "absolute",
    width: 10,
    fontSize: 6.5,
    fontWeight: "700",
    color: "rgba(245, 230, 196, 0.78)",
    textAlign: "center",
  },
  toolbarRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 2,
  },
  toolbarHint: {
    flex: 1,
    fontSize: 10.5,
    fontWeight: "600",
    color: THEME.colors.textMuted,
  },
  toolbarRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  panModeBtn: {
    paddingHorizontal: 8,
    height: 26,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    backgroundColor: THEME.colors.bgSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  panModeBtnActive: {
    borderColor: THEME.colors.neonGreen,
    backgroundColor: "rgba(34, 255, 136, 0.16)",
  },
  panModeBtnText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: THEME.colors.textSecondary,
  },
  panModeBtnTextActive: {
    color: THEME.colors.neonGreen,
  },
  zoomControls: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: THEME.colors.bgSurface,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    paddingHorizontal: 3,
    paddingVertical: 1,
    gap: 2,
  },
  zoomBtn: {
    width: 26,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomBtnText: {
    color: THEME.colors.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  zoomValueBtn: {
    paddingHorizontal: 6,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomValueText: {
    color: THEME.colors.neonGreen,
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
