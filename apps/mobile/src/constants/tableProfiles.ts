export type TablePhysicsPresetKey = "tournament_fast" | "standard" | "club_slow" | "custom";

export type TablePhysicsProfile = {
  readonly presetKey: TablePhysicsPresetKey;
  readonly labelVi: string;
  readonly descriptionVi: string;
  readonly rollingDecelerationMmS2: number; // lower = faster cloth (260..680)
  readonly cushionRestitution: number;      // higher = livelier rail bounce (0.66..0.88)
};

export const TABLE_PHYSICS_PRESETS: Record<
  Exclude<TablePhysicsPresetKey, "custom">,
  TablePhysicsProfile
> = {
  tournament_fast: {
    presetKey: "tournament_fast",
    labelVi: "Bàn thi đấu nhanh (Nỉ mới)",
    descriptionVi: "Nỉ Simonis trơn, bi lăn xa, băng căng nảy mạnh.",
    rollingDecelerationMmS2: 320,
    cushionRestitution: 0.84,
  },
  standard: {
    presetKey: "standard",
    labelVi: "Bàn tiêu chuẩn (Cân bằng)",
    descriptionVi: "Thông số chuẩn WPA 9ft, phù hợp đa số CLB hiện đại.",
    rollingDecelerationMmS2: 420,
    cushionRestitution: 0.78,
  },
  club_slow: {
    presetKey: "club_slow",
    labelVi: "Bàn quán nỉ lì (Chậm)",
    descriptionVi: "Nỉ dày ma sát cao, băng giảm nảy — cần đánh chắc lực hơn.",
    rollingDecelerationMmS2: 560,
    cushionRestitution: 0.71,
  },
};

export function clampTablePhysicsProfile(
  rollingDecelerationMmS2: number,
  cushionRestitution: number
): TablePhysicsProfile {
  const decel = Math.round(Math.max(260, Math.min(680, rollingDecelerationMmS2)));
  const cushion = Number(Math.max(0.66, Math.min(0.88, cushionRestitution)).toFixed(2));
  return {
    presetKey: "custom",
    labelVi: "Tùy chỉnh theo bàn quán",
    descriptionVi: `Ma sát nỉ ${decel} mm/s² • Độ nảy băng ${(cushion * 100).toFixed(0)}%.`,
    rollingDecelerationMmS2: decel,
    cushionRestitution: cushion,
  };
}
