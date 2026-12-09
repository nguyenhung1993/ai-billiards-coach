import { useCallback, useEffect, useRef, useState } from "react";
import {
  sampleBallsAtPlaybackTime,
  simulateShotLocal,
  type LocalSpinInput,
  type PlaybackFrame,
} from "@/features/physics/localSimulator";
import type { Ball, Table } from "@/types/domain";

export type ShotPlaybackParams = {
  readonly table: Table;
  readonly balls: readonly Ball[];
  readonly cueBallId: string | null;
  readonly targetBallId: string | null;
  readonly targetPocketId: string | null;
  readonly aimAngleRad: number | null;
  readonly speedMmS: number;
  readonly spin: LocalSpinInput;
  readonly rollingDecelerationMmS2?: number;
  readonly cushionRestitution?: number;
};

export type ShotPlaybackState = {
  readonly isPlaying: boolean;
  readonly hasFinished: boolean;
  readonly playbackRate: 0.5 | 1;
  readonly displayBalls: readonly Ball[];
  readonly progress: number; // [0..1]
  readonly togglePlay: () => void;
  readonly stopAndReset: () => void;
  readonly setPlaybackRate: (rate: 0.5 | 1) => void;
};

const TICK_INTERVAL_MS = 33; // ~30 FPS keeps Skia/Android emulator super lightweight

export function useShotPlayback(params: ShotPlaybackParams): ShotPlaybackState {
  const {
    table,
    balls,
    cueBallId,
    targetBallId,
    targetPocketId,
    aimAngleRad,
    speedMmS,
    spin,
    rollingDecelerationMmS2,
    cushionRestitution,
  } = params;

  const [isPlaying, setIsPlaying] = useState(false);
  const [hasFinished, setHasFinished] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState<0.5 | 1>(1);
  const [progress, setProgress] = useState(0);
  const [animatedBalls, setAnimatedBalls] = useState<readonly Ball[] | null>(null);

  const framesRef = useRef<readonly PlaybackFrame[]>([]);
  const durationRef = useRef<number>(0);
  const simTimeRef = useRef<number>(0);
  const rateRef = useRef<0.5 | 1>(1);
  const rafRef = useRef<number | null>(null);
  const lastWallMsRef = useRef<number>(0);
  const lastEmitMsRef = useRef<number>(0);
  const baseBallsRef = useRef<readonly Ball[]>(balls);
  baseBallsRef.current = balls;

  const cancelLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopAndReset = useCallback(() => {
    cancelLoop();
    framesRef.current = [];
    durationRef.current = 0;
    simTimeRef.current = 0;
    setIsPlaying(false);
    setHasFinished(false);
    setProgress(0);
    setAnimatedBalls(null);
  }, [cancelLoop]);

  // Auto-reset whenever the underlying shot geometry/spin/speed changes
  useEffect(() => {
    stopAndReset();
  }, [
    cueBallId,
    targetBallId,
    targetPocketId,
    aimAngleRad,
    speedMmS,
    spin.horizontal,
    spin.vertical,
    stopAndReset,
  ]);

  useEffect(() => () => cancelLoop(), [cancelLoop]);

  const setPlaybackRate = useCallback((rate: 0.5 | 1) => {
    rateRef.current = rate;
    setPlaybackRateState(rate);
  }, []);

  const stepLoop = useCallback(
    (nowMs: number) => {
      if (lastWallMsRef.current === 0) {
        lastWallMsRef.current = nowMs;
      }
      const deltaS = Math.min(0.1, (nowMs - lastWallMsRef.current) / 1000);
      lastWallMsRef.current = nowMs;
      simTimeRef.current += deltaS * rateRef.current;

      const totalDur = Math.max(durationRef.current, 0.15);
      const reachedEnd = simTimeRef.current >= totalDur;
      const clampedT = reachedEnd ? totalDur : simTimeRef.current;

      if (reachedEnd || nowMs - lastEmitMsRef.current >= TICK_INTERVAL_MS) {
        lastEmitMsRef.current = nowMs;
        const sampled = sampleBallsAtPlaybackTime(
          baseBallsRef.current,
          framesRef.current,
          clampedT
        );
        setAnimatedBalls(sampled);
        setProgress(Math.max(0, Math.min(1, clampedT / totalDur)));
      }

      if (reachedEnd) {
        rafRef.current = null;
        setIsPlaying(false);
        setHasFinished(true);
        return;
      }

      rafRef.current = requestAnimationFrame(stepLoop);
    },
    []
  );

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      cancelLoop();
      setIsPlaying(false);
      return;
    }

    if (!cueBallId || !targetBallId || !targetPocketId || aimAngleRad === null) {
      return;
    }

    // Re-record frames if starting fresh or replaying after completion
    if (framesRef.current.length === 0 || hasFinished) {
      const sim = simulateShotLocal({
        table,
        balls,
        cueBallId,
        targetBallId,
        targetPocketId,
        aimAngleRad,
        initialSpeedMmS: speedMmS,
        spin,
        recordFrames: true,
        ...(rollingDecelerationMmS2 !== undefined ? { rollingDecelerationMmS2 } : {}),
        ...(cushionRestitution !== undefined ? { cushionRestitution } : {}),
      });
      const rec = sim.frames ?? [];
      if (rec.length < 2) {
        return;
      }
      framesRef.current = rec;
      durationRef.current = rec[rec.length - 1]!.t;
      simTimeRef.current = 0;
      setHasFinished(false);
      setProgress(0);
    }

    lastWallMsRef.current = 0;
    lastEmitMsRef.current = 0;
    setIsPlaying(true);
    rafRef.current = requestAnimationFrame(stepLoop);
  }, [
    aimAngleRad,
    balls,
    cancelLoop,
    cueBallId,
    hasFinished,
    isPlaying,
    speedMmS,
    spin,
    rollingDecelerationMmS2,
    cushionRestitution,
    stepLoop,
    table,
    targetBallId,
    targetPocketId,
  ]);

  return {
    isPlaying,
    hasFinished,
    playbackRate,
    displayBalls: animatedBalls ?? balls,
    progress,
    togglePlay,
    stopAndReset,
    setPlaybackRate,
  };
}
