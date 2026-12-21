import React, { useMemo, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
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
  "#EAB308",
  "#2563EB",
  "#DC2626",
  "#7C3AED",
  "#EA580C",
  "#16A34A",
  "#991B1B",
] as const;

function getBallFillColor(ball: Ball, index: number): string {
  if (ball.type === "cue") return "#F8FAFC";
  if (ball.type === "eight") return "#111827";
  return SOLID_COLORS[index % SOLID_COLORS.length] ?? "#DC2626";
}

function buildPolylinePointsAttr(points: readonly Point2D[], viewport: TableViewport): string {
  if (points.length < 2) return "";
  return points
    .map((p) => {
      const px = tableMmToScreenPx(p, viewport);
      return `${px.x.toFixed(2)},${px.y.toFixed(2)}`;
    })
    .join(" ");
}

type DragTarget =
  | { readonly kind: "none" }
  | { readonly kind: "ball"; readonly ballId: string }
  | { readonly kind: "goal" }
  | { readonly kind: "aim" }
  | { readonly kind: "pan"; readonly startPanX: number; readonly startPanY: number };

const DRAG_THROTTLE_MS = 24;

function PoolTableCanvasWebComponent({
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

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragTargetRef = useRef<DragTarget>({ kind: "none" });
  const pointerStartPxRef = useRef<Point2D>({ x: 0, y: 0 });
  const lastEmitMsRef = useRef<number>(0);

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

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (Math.abs(width - size.width) > 0.5 || Math.abs(height - size.height) > 0.5) {
      setSize({ width, height });
    }
  };

  const getLocalPxFromPointer = (evt: React.PointerEvent<SVGSVGElement>): Point2D => {
    const rect = evt.currentTarget.getBoundingClientRect();
    return {
      x: evt.clientX - rect.left,
      y: evt.clientY - rect.top,
    };
  };

  const emitDragAtPx = (currentPx: Point2D) => {
    const target = dragTargetRef.current;
    if (target.kind === "aim") {
      const cueBall = balls.find((b) => b.id === cueBallId) ?? balls.find((b) => b.type === "cue");
      if (cueBall) {
        const mm = screenPxToTableMm(currentPx, viewport);
        const dx = mm.x - cueBall.position.x;
        const dy = mm.y - cueBall.position.y;
        if (Math.hypot(dx, dy) > 8) {
          onChangeAimAngle?.(Math.atan2(dy, dx));
        }
      }
    } else if (target.kind === "ball") {
      onMoveBall?.(target.ballId, screenPxToTableMm(currentPx, viewport));
    } else if (target.kind === "goal") {
      onMovePositionGoal?.(screenPxToTableMm(currentPx, viewport));
    } else if (target.kind === "pan") {
      const dx = currentPx.x - pointerStartPxRef.current.x;
      const dy = currentPx.y - pointerStartPxRef.current.y;
      const fullW = viewport.playWidthPx + viewport.railThicknessPx * 2;
      const fullH = viewport.playHeightPx + viewport.railThicknessPx * 2;
      const maxPanX = Math.max(0, (fullW - viewport.canvasWidth) * 0.5 + 16);
      const maxPanY = Math.max(0, (fullH - viewport.canvasHeight) * 0.5 + 16);
      setPan({
        x: Math.max(-maxPanX, Math.min(maxPanX, target.startPanX + dx)),
        y: Math.max(-maxPanY, Math.min(maxPanY, target.startPanY + dy)),
      });
    }
  };

  const handlePointerDown = (evt: React.PointerEvent<SVGSVGElement>) => {
    const canInteract = interactionMode !== "readonly" || zoom > 1.01;
    if (!canInteract) return;

    const touchPx = getLocalPxFromPointer(evt);
    pointerStartPxRef.current = touchPx;
    lastEmitMsRef.current = Date.now();
    try {
      evt.currentTarget.setPointerCapture(evt.pointerId);
    } catch {
      /* ignore capture errors on synthetic events */
    }

    if (zoom > 1.01 && (interactionMode === "readonly" || isPanMode)) {
      dragTargetRef.current = { kind: "pan", startPanX: pan.x, startPanY: pan.y };
      return;
    }

    if (interactionMode === "readonly") {
      dragTargetRef.current = { kind: "none" };
      return;
    }

    if (interactionMode === "aim-shot") {
      const cueBall = balls.find((b) => b.id === cueBallId) ?? balls.find((b) => b.type === "cue");
      if (cueBall) {
        const mm = screenPxToTableMm(touchPx, viewport);
        const dx = mm.x - cueBall.position.x;
        const dy = mm.y - cueBall.position.y;
        if (Math.hypot(dx, dy) > 8) {
          onChangeAimAngle?.(Math.atan2(dy, dx));
        }
        dragTargetRef.current = { kind: "aim" };
      }
      return;
    }

    if (interactionMode === "place-goal") {
      dragTargetRef.current = { kind: "goal" };
      onMovePositionGoal?.(screenPxToTableMm(touchPx, viewport));
      return;
    }

    const hitBall = hitTestBall(touchPx, balls, viewport);
    if (hitBall) {
      onSelectBall?.(hitBall.id);
      onBeginDragBall?.(hitBall.id);
      dragTargetRef.current = { kind: "ball", ballId: hitBall.id };
      return;
    }

    const hitPocket = hitTestPocket(touchPx, table, viewport);
    if (hitPocket) {
      onSelectPocket?.(hitPocket.id);
      dragTargetRef.current = { kind: "none" };
      return;
    }

    if (hitTestPositionGoal(touchPx, positionGoal, viewport)) {
      dragTargetRef.current = { kind: "goal" };
      return;
    }

    onSelectBall?.(null);
    if (zoom > 1.01) {
      dragTargetRef.current = { kind: "pan", startPanX: pan.x, startPanY: pan.y };
    } else {
      dragTargetRef.current = { kind: "none" };
    }
  };

  const handlePointerMove = (evt: React.PointerEvent<SVGSVGElement>) => {
    if (dragTargetRef.current.kind === "none") return;
    const now = Date.now();
    if (now - lastEmitMsRef.current < DRAG_THROTTLE_MS) return;
    lastEmitMsRef.current = now;
    emitDragAtPx(getLocalPxFromPointer(evt));
  };

  const handlePointerUp = (evt: React.PointerEvent<SVGSVGElement>) => {
    if (dragTargetRef.current.kind !== "none") {
      emitDragAtPx(getLocalPxFromPointer(evt));
      dragTargetRef.current = { kind: "none" };
    }
    try {
      if (evt.currentTarget.hasPointerCapture(evt.pointerId)) {
        evt.currentTarget.releasePointerCapture(evt.pointerId);
      }
    } catch {
      /* ignore */
    }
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

  const rail = viewport.railThicknessPx;
  const outerX = viewport.playOriginX - rail;
  const outerY = viewport.playOriginY - rail;
  const outerW = viewport.playWidthPx + rail * 2;
  const outerH = viewport.playHeightPx + rail * 2;

  const baulkX = viewport.playOriginX + viewport.playWidthPx * 0.25;
  const footSpotPx = tableMmToScreenPx({ x: table.width * 0.75, y: table.height * 0.5 }, viewport);
  const centerSpotPx = tableMmToScreenPx({ x: table.width * 0.5, y: table.height * 0.5 }, viewport);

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

  const cuePtsAttr = useMemo(
    () =>
      trajectories?.cueTrajectory && trajectories.cueTrajectory.length >= 2
        ? buildPolylinePointsAttr(trajectories.cueTrajectory, viewport)
        : "",
    [trajectories?.cueTrajectory, viewport]
  );
  const objPtsAttr = useMemo(
    () =>
      trajectories?.objectTrajectory && trajectories.objectTrajectory.length >= 2
        ? buildPolylinePointsAttr(trajectories.objectTrajectory, viewport)
        : "",
    [trajectories?.objectTrajectory, viewport]
  );
  const tangentPtsAttr = useMemo(
    () =>
      trajectories?.tangentLine && trajectories.tangentLine.length >= 2
        ? buildPolylinePointsAttr(trajectories.tangentLine, viewport)
        : "",
    [trajectories?.tangentLine, viewport]
  );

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

  const interactiveCursor =
    zoom > 1.01 && (interactionMode === "readonly" || isPanMode)
      ? "grab"
      : interactionMode !== "readonly"
        ? "crosshair"
        : "default";

  return (
    <View style={styles.outerStack}>
      <View testID="pool-table-canvas-container" style={styles.wrapper} onLayout={handleLayout}>
        {size.width > 0 && size.height > 0 ? (
          <svg
            ref={svgRef}
            width={size.width}
            height={size.height}
            viewBox={`0 0 ${size.width} ${size.height}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              display: "block",
              width: size.width,
              height: size.height,
              touchAction: "none",
              userSelect: "none",
              cursor: interactiveCursor,
            }}
          >
            {/* Outer hardwood / charcoal rail frame */}
            <rect
              x={outerX}
              y={outerY}
              width={outerW}
              height={outerH}
              rx={14}
              ry={14}
              fill="#2A1F18"
            />
            <rect
              x={outerX + 2}
              y={outerY + 2}
              width={Math.max(outerW - 4, 1)}
              height={Math.max(outerH - 4, 1)}
              rx={12}
              ry={12}
              fill="none"
              stroke="#3D2B1F"
              strokeWidth={1.5}
            />

            {/* Cushion inner bevel */}
            <rect
              x={viewport.playOriginX - 3}
              y={viewport.playOriginY - 3}
              width={viewport.playWidthPx + 6}
              height={viewport.playHeightPx + 6}
              fill="#08301E"
            />

            {/* Playing felt */}
            <rect
              x={viewport.playOriginX}
              y={viewport.playOriginY}
              width={viewport.playWidthPx}
              height={viewport.playHeightPx}
              fill={THEME.colors.bgFeltMid}
            />

            {/* Baulk line, center spot & foot spot */}
            <line
              x1={baulkX}
              y1={viewport.playOriginY}
              x2={baulkX}
              y2={viewport.playOriginY + viewport.playHeightPx}
              stroke="rgba(255, 255, 255, 0.16)"
              strokeWidth={1}
            />
            <circle cx={centerSpotPx.x} cy={centerSpotPx.y} r={2.5} fill="rgba(255, 255, 255, 0.25)" />
            <circle cx={footSpotPx.x} cy={footSpotPx.y} r={3} fill="rgba(255, 255, 255, 0.35)" />

            {/* 18 WPA diamond sights & labels */}
            {railDiamonds.map((d, idx) => {
              const labelX = d.rail === "left" ? d.x - 7 : d.rail === "right" ? d.x + 7 : d.x;
              const labelY = d.rail === "top" ? d.y - 4.5 : d.rail === "bottom" ? d.y + 9 : d.y + 2.5;
              return (
                <g key={`d-${idx}`}>
                  <circle cx={d.x} cy={d.y} r={2.2} fill="rgba(245, 230, 196, 0.88)" />
                  <text
                    x={labelX}
                    y={labelY}
                    textAnchor="middle"
                    fontSize={7}
                    fontWeight="700"
                    fill="rgba(245, 230, 196, 0.8)"
                    style={{ pointerEvents: "none" }}
                  >
                    {d.label}
                  </text>
                </g>
              );
            })}

            {/* Position goal landing zone */}
            {positionGoal ? (() => {
              const gc = tableMmToScreenPx(positionGoal.center, viewport);
              const gr = Math.max(positionGoal.radius * viewport.scalePxPerMm, 14);
              return (
                <g>
                  <circle cx={gc.x} cy={gc.y} r={gr} fill="rgba(34, 255, 136, 0.16)" />
                  <circle
                    cx={gc.x}
                    cy={gc.y}
                    r={gr}
                    fill="none"
                    stroke={THEME.colors.landingZone}
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                  <line x1={gc.x - 6} y1={gc.y} x2={gc.x + 6} y2={gc.y} stroke={THEME.colors.landingZone} strokeWidth={1.5} />
                  <line x1={gc.x} y1={gc.y - 6} x2={gc.x} y2={gc.y + 6} stroke={THEME.colors.landingZone} strokeWidth={1.5} />
                </g>
              );
            })() : null}

            {/* Six pockets */}
            {table.pockets.map((pocket) => {
              const pPx = tableMmToScreenPx(pocket.position, viewport);
              const pRad = Math.max(pocket.radius * viewport.scalePxPerMm, 5.5);
              const isSelectedPocket = pocket.id === targetPocketId;
              return (
                <g key={pocket.id}>
                  <circle cx={pPx.x} cy={pPx.y} r={pRad + 1.8} fill="#18120E" />
                  <circle cx={pPx.x} cy={pPx.y} r={pRad} fill="#060807" />
                  {isSelectedPocket ? (
                    <circle
                      cx={pPx.x}
                      cy={pPx.y}
                      r={pRad + 3.8}
                      fill="none"
                      stroke={THEME.colors.neonGreen}
                      strokeWidth={2.2}
                    />
                  ) : null}
                </g>
              );
            })}

            {/* Alternative trajectories */}
            {trajectories?.alternativeTrajectories
              ?.filter((pts) => pts.length >= 2)
              .map((pts, idx) => (
                <polyline
                  key={`alt-${idx}`}
                  points={buildPolylinePointsAttr(pts, viewport)}
                  fill="none"
                  stroke={THEME.colors.alternativeShot}
                  strokeWidth={2}
                  strokeDasharray="5 5"
                />
              ))}

            {/* Object ball trajectory */}
            {objPtsAttr ? (
              <polyline
                points={objPtsAttr}
                fill="none"
                stroke={THEME.colors.trajectoryObject}
                strokeWidth={1.8}
              />
            ) : null}

            {/* Cue ball swept 57.15mm physical corridor + center path */}
            {cuePtsAttr ? (
              <g>
                <polyline
                  points={cuePtsAttr}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.16)"
                  strokeWidth={Math.max(table.ballRadius * 2 * viewport.scalePxPerMm, 6.4)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={cuePtsAttr}
                  fill="none"
                  stroke={THEME.colors.trajectoryCue}
                  strokeWidth={1.6}
                />
              </g>
            ) : null}

            {/* Stun tangent line */}
            {tangentPtsAttr ? (
              <polyline
                points={tangentPtsAttr}
                fill="none"
                stroke="rgba(250, 204, 21, 0.72)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
              />
            ) : null}

            {/* Rail contact dots & C1-C4 badges */}
            {trajectories?.railContactPoints?.map((rcPt, idx) => {
              const ptPx = tableMmToScreenPx(rcPt, viewport);
              const badgeY = Math.max(14, ptPx.y - 11);
              return (
                <g key={`rc-${idx}`}>
                  <circle cx={ptPx.x} cy={ptPx.y} r={5} fill="#FACC15" stroke="#0D1110" strokeWidth={1.2} />
                  <rect
                    x={ptPx.x - 11}
                    y={badgeY - 9}
                    width={22}
                    height={13}
                    rx={3}
                    fill="rgba(13, 17, 16, 0.88)"
                    stroke="#FACC15"
                    strokeWidth={0.9}
                  />
                  <text
                    x={ptPx.x}
                    y={badgeY}
                    textAnchor="middle"
                    fontSize={8.5}
                    fontWeight="800"
                    fill="#FACC15"
                    style={{ pointerEvents: "none" }}
                  >
                    C{idx + 1}
                  </text>
                </g>
              );
            })}

            {/* Ghost Ball */}
            {trajectories?.ghostBallPosition ? (() => {
              const gb = tableMmToScreenPx(trajectories.ghostBallPosition, viewport);
              const rPx = Math.max(table.ballRadius * viewport.scalePxPerMm, 3.2);
              return (
                <circle
                  cx={gb.x}
                  cy={gb.y}
                  r={rPx}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.85)"
                  strokeWidth={1.4}
                  strokeDasharray="3 2"
                />
              );
            })() : null}

            {/* Sandbox Live Aim Ray & Handle */}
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
                <g>
                  <line
                    x1={startPx.x}
                    y1={startPx.y}
                    x2={handlePx.x}
                    y2={handlePx.y}
                    stroke="#22FF88"
                    strokeWidth={2.2}
                    strokeDasharray="5 4"
                  />
                  <circle cx={handlePx.x} cy={handlePx.y} r={8} fill="rgba(34, 255, 136, 0.28)" stroke="#22FF88" strokeWidth={2} />
                  <circle cx={handlePx.x} cy={handlePx.y} r={2.6} fill="#FFFFFF" />
                </g>
              );
            })()}

            {/* Collision warning ring */}
            {trajectories?.collisionWarningPoint ? (() => {
              const cw = tableMmToScreenPx(trajectories.collisionWarningPoint, viewport);
              return (
                <circle
                  cx={cw.x}
                  cy={cw.y}
                  r={10}
                  fill="none"
                  stroke={THEME.colors.collisionWarning}
                  strokeWidth={2.5}
                />
              );
            })() : null}

            {/* Balls */}
            {balls.map((ball, idx) => {
              const center = tableMmToScreenPx(ball.position, viewport);
              const rPx = Math.max(ball.radius * viewport.scalePxPerMm, 3.2);
              const fill = getBallFillColor(ball, idx);
              const isSelected = ball.id === selectedBallId;
              const isCue = ball.id === cueBallId;
              const isTarget = ball.id === targetBallId;
              const isLowConf = lowConfSet.has(ball.id);
              const badgeText =
                ball.id === cueBallId
                  ? "A"
                  : ball.id === targetBallId
                    ? "B"
                    : ball.label ?? "";
              const isLightBall = ball.type === "cue" || ball.type === "stripe";
              const floatingLabel = rPx < 5.5;

              return (
                <g key={ball.id}>
                  <circle cx={center.x + 1} cy={center.y + 1.2} r={rPx} fill="rgba(0, 0, 0, 0.36)" />
                  {isLowConf ? (
                    <circle
                      cx={center.x}
                      cy={center.y}
                      r={rPx + 2.8}
                      fill="none"
                      stroke={THEME.colors.warningAmber}
                      strokeWidth={1.5}
                      strokeDasharray="3 2"
                    />
                  ) : null}
                  {isCue ? (
                    <circle cx={center.x} cy={center.y} r={rPx + 2} fill="none" stroke={THEME.colors.neonGreen} strokeWidth={1.5} />
                  ) : null}
                  {isTarget ? (
                    <circle cx={center.x} cy={center.y} r={rPx + 2} fill="none" stroke={THEME.colors.trajectoryObject} strokeWidth={1.5} />
                  ) : null}
                  {isSelected ? (
                    <circle cx={center.x} cy={center.y} r={rPx + 3.8} fill="none" stroke="#FFFFFF" strokeWidth={1.2} />
                  ) : null}

                  {ball.type === "stripe" ? (
                    <>
                      <circle cx={center.x} cy={center.y} r={rPx} fill="#F8FAFC" />
                      <rect
                        x={center.x - rPx * 0.85}
                        y={center.y - rPx * 0.42}
                        width={rPx * 1.7}
                        height={rPx * 0.84}
                        fill={fill}
                      />
                    </>
                  ) : (
                    <circle cx={center.x} cy={center.y} r={rPx} fill={fill} />
                  )}

                  <circle
                    cx={center.x - rPx * 0.28}
                    cy={center.y - rPx * 0.28}
                    r={Math.max(rPx * 0.22, 1.8)}
                    fill="rgba(255, 255, 255, 0.45)"
                  />

                  {badgeText ? (
                    <text
                      x={center.x}
                      y={floatingLabel ? center.y - rPx - 3 : center.y + 2.8}
                      textAnchor="middle"
                      fontSize={floatingLabel ? 8.5 : 7.5}
                      fontWeight="900"
                      fill={floatingLabel ? "#F8FAFC" : isLightBall ? "#0D1110" : "#FFFFFF"}
                      style={{ pointerEvents: "none" }}
                    >
                      {badgeText}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        ) : null}
      </View>

      {/* External Zoom Toolbar */}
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

export const PoolTableCanvas = React.memo(PoolTableCanvasWebComponent);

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
