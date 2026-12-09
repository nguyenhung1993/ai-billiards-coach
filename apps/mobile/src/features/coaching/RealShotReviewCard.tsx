import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import type { TablePhysicsProfile } from "@/constants/tableProfiles";

export type RealShotErrorKind =
  | "success"
  | "miss_thick"
  | "miss_thin"
  | "under_hit"
  | "over_hit"
  | "rail_short"
  | "rail_long";

export type RealShotDiagnosis = {
  readonly kind: RealShotErrorKind;
  readonly severity: "success" | "warning" | "info";
  readonly headlineVi: string;
  readonly rootCauseVi: string;
  readonly fixActionVi: string;
  readonly suggestedAiQuestion: string;
};

const ERROR_OPTIONS: readonly {
  readonly kind: RealShotErrorKind;
  readonly label: string;
}[] = [
  { kind: "success", label: "Đạt chuẩn" },
  { kind: "miss_thick", label: "Đánh dày quá" },
  { kind: "miss_thin", label: "Đánh mỏng quá" },
  { kind: "under_hit", label: "Thiếu lực" },
  { kind: "over_hit", label: "Dư lực" },
  { kind: "rail_short", label: "Bật băng bị ngắn" },
  { kind: "rail_long", label: "Bật băng bị rộng" },
];

export function diagnoseRealShotError(params: {
  readonly kind: RealShotErrorKind;
  readonly isIndirectRail: boolean;
  readonly usesEnglish: boolean;
  readonly tableProfile: TablePhysicsProfile;
}): RealShotDiagnosis {
  const { kind, isIndirectRail, usesEnglish, tableProfile } = params;

  switch (kind) {
    case "success":
      return {
        kind,
        severity: "success",
        headlineVi: "Cú đánh thực tế khớp mô phỏng!",
        rootCauseVi: `Thông số bàn "${tableProfile.labelVi}" đang bám rất sát nỉ và băng thực tế của bạn.`,
        fixActionVi: "Ghi nhớ nhịp tay và điểm chạm cơ này để lặp lại ổn định trong trận đấu.",
        suggestedAiQuestion:
          "Mình vừa đánh trúng đẹp cú này ngoài bàn thật — nên giữ nhịp tay hay nâng cấp điều bi thế nào cho cú tiếp theo?",
      };
    case "miss_thick":
      return {
        kind,
        severity: "warning",
        headlineVi: "Lệch dày (bi A ăn nhiều vào bi B hơn dự kiến)",
        rootCauseVi: usesEnglish
          ? "Có thể đầu cơ bị lệch ngang (squirt/deflection) do ép phê, hoặc bạn ngắm hơi lệch vào trong tâm bi B."
          : "Thường do nhìn nhầm điểm Ghost Ball hoặc xoay cổ tay nhẹ khi ra ngọn.",
        fixActionVi: usesEnglish
          ? "Bù nhẹ hướng ngắm ra ngoài ~1–1.5° (hoặc giảm 20% lượng ép phê) và giữ mũi cơ đi thẳng sau chạm bi."
          : "Dời điểm ngắm ra phía ngoài mỏng hơn khoảng 1/8 bi và kiểm tra mắt đặt thẳng hàng với trục cơ.",
        suggestedAiQuestion:
          "Đánh thực tế bị dày hơn mô phỏng (trượt về phía trong) — mình cần bù góc ngắm hay giảm phê bao nhiêu?",
      };
    case "miss_thin":
      return {
        kind,
        severity: "warning",
        headlineVi: "Lệch mỏng (bi A chỉ sượt mép bi B)",
        rootCauseVi: isIndirectRail
          ? "Khi đánh A băng, góc bật thực tế hơi mở rộng hơn góc ngắm, hoặc lực mạnh làm nén băng."
          : "Có thể lực đánh hơi nhẹ làm bi bị lệch đường (throw) hoặc đặt cầu tay lệch nhẹ ra ngoài.",
        fixActionVi: isIndirectRail
          ? "Dời điểm chạm băng C1 vào trong khoảng 0.2–0.3 nút và giữ lực đánh đều tay (tránh giật cơ)."
          : "Ngắm dày thêm 1/8 bi vào tâm Ghost Ball, đánh dứt khoát hơn để giảm hiệu ứng trượt nỉ.",
        suggestedAiQuestion:
          "Mình đánh thực tế bị mỏng hơn mô phỏng (chỉ sượt bi B) — nên chỉnh điểm ngắm hay lực đánh thế nào?",
      };
    case "under_hit":
      return {
        kind,
        severity: "info",
        headlineVi: "Thiếu lực — bi cái dừng non / không đủ lực tới đích",
        rootCauseVi: `Mặt nỉ thực tế có thể lì hơn cấu hình hiện tại (${tableProfile.rollingDecelerationMmS2} mm/s²), hoặc vung tay sau (follow-through) bị hãm sớm.`,
        fixActionVi:
          "Vào tab Hồ sơ chọn cấu hình 'Bàn quán nỉ lì' (hoặc tăng ma sát nỉ +60 mm/s²) và đẩy mũi cơ đi xuyên qua tâm bi cái thêm 10–15 cm.",
        suggestedAiQuestion:
          "Cú đánh thật bị non lực hơn mô phỏng — mình nên tăng lực đánh hay đổi sang cu-lê để bi chạy đủ đường?",
      };
    case "over_hit":
      return {
        kind,
        severity: "info",
        headlineVi: "Dư lực — bi cái chạy lố khỏi vùng điều bi",
        rootCauseVi: `Mặt nỉ thực tế trơn nhanh hơn cấu hình hiện tại (${tableProfile.rollingDecelerationMmS2} mm/s²), hoặc đánh hơi gồng tay.`,
        fixActionVi:
          "Vào tab Hồ sơ chọn 'Bàn thi đấu nhanh' (giảm ma sát nỉ) và hạ tốc độ ra ngọn khoảng 15–20% để kiểm soát vùng dừng tốt hơn.",
        suggestedAiQuestion:
          "Cú đánh thật bị dư lực làm bi cái chạy lố vùng xanh — cách hãm lực và điều bi lại chuẩn nhất là gì?",
      };
    case "rail_short":
      return {
        kind,
        severity: "warning",
        headlineVi: "Bật băng bị ngắn (góc ra hẹp hơn mô phỏng)",
        rootCauseVi:
          "Băng cao su bàn thật đàn hồi cao hơn hoặc lực đánh quá mạnh làm bi bị nén sâu vào băng, hoặc vô tình dính ép phê nghịch.",
        fixActionVi:
          "Giảm nhẹ lực đánh về mức Trung bình, kiểm tra điểm chạm cơ không bị lệch sang phía phê nghịch, hoặc tăng Độ nảy băng (+4%) trong tab Hồ sơ.",
        suggestedAiQuestion:
          "Khi đánh A băng thực tế bi bật bị ngắn hơn đường vẽ — mình nên dời điểm chạm C1 mấy nút hay thêm phê thuận?",
      };
    case "rail_long":
      return {
        kind,
        severity: "warning",
        headlineVi: "Bật băng bị rộng/dài hơn mô phỏng",
        rootCauseVi:
          "Băng cao su bàn quán hơi lì (giảm nảy) nên góc phản xạ bị mở bẹt ra, hoặc vô tình tạo thêm ép phê thuận.",
        fixActionVi:
          "Dời điểm ngắm C1 ngắn lại khoảng 0.25–0.4 nút, hoặc vào tab Hồ sơ giảm Độ nảy băng (−4%) để khớp bàn quán thực tế.",
        suggestedAiQuestion:
          "Đánh A băng thật bị bật rộng hơn mô phỏng (băng lì) — cần chỉnh nút ngắm C1 và độ phê ra sao?",
      };
  }
}

export type RealShotReviewCardProps = {
  readonly isIndirectRail: boolean;
  readonly usesEnglish: boolean;
  readonly tableProfile: TablePhysicsProfile;
  readonly onAskCoachWithError?: (question: string) => void;
};

function RealShotReviewCardComponent({
  isIndirectRail,
  usesEnglish,
  tableProfile,
  onAskCoachWithError,
}: RealShotReviewCardProps) {
  const [selectedKind, setSelectedKind] = useState<RealShotErrorKind | null>(null);

  const diagnosis = selectedKind
    ? diagnoseRealShotError({
        kind: selectedKind,
        isIndirectRail,
        usesEnglish,
        tableProfile,
      })
    : null;

  return (
    <SurfaceCard tone="default" style={styles.card} testID="real-shot-review-card">
      <View style={styles.headerRow}>
        <Ionicons name="analytics-outline" size={16} color={THEME.colors.neonGreen} />
        <Text style={styles.title}>Đánh giá sai số sau cú đánh thật</Text>
      </View>
      <Text style={styles.subtitle}>
        Đánh thử ngoài bàn rồi chạm kết quả thực tế để nhận chẩn đoán nguyên nhân & cách chỉnh ngay:
      </Text>

      <View style={styles.chipWrap}>
        {ERROR_OPTIONS.map((opt) => {
          const active = selectedKind === opt.kind;
          return (
            <Pressable
              key={opt.kind}
              testID={`real-error-${opt.kind}`}
              onPress={() => setSelectedKind(opt.kind)}
              style={[styles.chip, active ? styles.chipActive : undefined]}
            >
              <Text style={[styles.chipText, active ? styles.chipTextActive : undefined]}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {diagnosis ? (
        <View style={styles.diagBox}>
          <FeedbackBanner
            severity={diagnosis.severity}
            title={diagnosis.headlineVi}
            description={`Nguyên nhân: ${diagnosis.rootCauseVi}\nCách sửa: ${diagnosis.fixActionVi}`}
          />
          {onAskCoachWithError ? (
            <Pressable
              testID="send-error-to-gemini-btn"
              onPress={() => onAskCoachWithError(diagnosis.suggestedAiQuestion)}
              style={styles.askAiBtn}
            >
              <Ionicons name="sparkles" size={13} color={THEME.colors.neonGreen} />
              <Text style={styles.askAiBtnText}>Gửi sai số này cho HLV Gemini AI tư vấn thêm</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </SurfaceCard>
  );
}

export const RealShotReviewCard = React.memo(RealShotReviewCardComponent);

const styles = StyleSheet.create({
  card: {
    gap: THEME.spacing.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  title: {
    fontSize: 14,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 17,
    color: THEME.colors.textSecondary,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    backgroundColor: THEME.colors.bgElevated,
  },
  chipActive: {
    borderColor: THEME.colors.neonGreen,
    backgroundColor: "rgba(34, 255, 136, 0.14)",
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: THEME.colors.textSecondary,
  },
  chipTextActive: {
    color: THEME.colors.neonGreen,
  },
  diagBox: {
    gap: THEME.spacing.xs + 2,
    marginTop: 2,
  },
  askAiBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: "rgba(34, 255, 136, 0.45)",
    backgroundColor: "rgba(34, 255, 136, 0.08)",
  },
  askAiBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: THEME.colors.neonGreen,
  },
});
