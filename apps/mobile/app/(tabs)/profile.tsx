import React, { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/AppButton";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { SurfaceCard } from "@/components/SurfaceCard";
import {
  TABLE_PHYSICS_PRESETS,
  type TablePhysicsPresetKey,
} from "@/constants/tableProfiles";
import { THEME } from "@/constants/theme";
import { checkBackendHealth } from "@/services/mediaApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  adjustTablePhysicsProfile,
  selectTablePhysicsPreset,
  setDefaultTableSize,
  toggleCameraGuidance,
  toggleOfflineCalibrationFallback,
  updateApiBaseUrl,
} from "@/store/settingsSlice";
import { POOL_TABLE_PRESETS, type TableSizeKey } from "@/types/domain";

const TABLE_SIZE_KEYS: readonly TableSizeKey[] = ["7ft", "8ft", "9ft"];
const PHYSICS_PRESET_KEYS: readonly Exclude<TablePhysicsPresetKey, "custom">[] = [
  "tournament_fast",
  "standard",
  "club_slow",
];

type HealthStatus =
  | { readonly state: "idle" }
  | { readonly state: "checking" }
  | { readonly state: "online"; readonly message: string }
  | { readonly state: "offline"; readonly message: string };

export default function ProfileScreen() {
  const dispatch = useAppDispatch();
  const settings = useAppSelector((state) => state.settings);
  const [urlDraft, setUrlDraft] = useState(settings.apiBaseUrl);
  const [health, setHealth] = useState<HealthStatus>({ state: "idle" });

  const handleSaveAndTestApi = async () => {
    dispatch(updateApiBaseUrl(urlDraft));
    setHealth({ state: "checking" });
    try {
      const res = await checkBackendHealth();
      setHealth({
        state: "online",
        message: `Kết nối thành công (${res.service} — trạng thái: ${res.status}).`,
      });
    } catch {
      setHealth({
        state: "offline",
        message:
          "Chưa kết nối được tới máy chủ API. Ứng dụng vẫn hỗ trợ hiệu chuẩn cục bộ (offline fallback).",
      });
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>Hồ sơ & Cài đặt</Text>
          <Text style={styles.subtitle}>
            Tùy chỉnh kích thước bàn Pool mặc định và kết nối máy chủ phân tích
          </Text>
        </View>

        <SurfaceCard tone="default" style={styles.card}>
          <Text style={styles.cardTitle}>Kích thước bàn Pool mặc định</Text>
          <Text style={styles.cardHint}>
            Hệ tọa độ mặt vải được chuẩn hóa theo đơn vị milimét (mm) dựa trên cỡ bàn bạn chọn.
          </Text>
          <View style={styles.sizeList}>
            {TABLE_SIZE_KEYS.map((key) => {
              const preset = POOL_TABLE_PRESETS[key];
              const isSelected = settings.defaultTableSize === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => dispatch(setDefaultTableSize(key))}
                  style={[styles.sizeItem, isSelected ? styles.sizeItemActive : undefined]}
                >
                  <View style={styles.sizeHeader}>
                    <Text
                      style={[
                        styles.sizeTitle,
                        isSelected ? styles.sizeTitleActive : undefined,
                      ]}
                    >
                      {preset.displayName}
                    </Text>
                    <Text style={styles.sizeDims}>
                      {preset.widthMm} × {preset.heightMm} mm
                    </Text>
                  </View>
                  <Text style={styles.sizeDesc}>{preset.description}</Text>
                </Pressable>
              );
            })}
          </View>
        </SurfaceCard>

        <SurfaceCard tone="default" style={styles.card}>
          <Text style={styles.cardTitle}>Hiệu chuẩn mặt nỉ & độ nảy băng (Bàn thực tế)</Text>
          <Text style={styles.cardHint}>
            Tùy chỉnh theo bàn quán bạn đang chơi — áp dụng đồng bộ cho cả mô phỏng trực tiếp (Tự thử) và máy chủ AI.
          </Text>
          <View style={styles.sizeList}>
            {PHYSICS_PRESET_KEYS.map((pKey) => {
              const preset = TABLE_PHYSICS_PRESETS[pKey];
              const isSelected = settings.tablePhysicsProfile.presetKey === pKey;
              return (
                <Pressable
                  key={pKey}
                  testID={`table-profile-${pKey}`}
                  onPress={() => dispatch(selectTablePhysicsPreset(pKey))}
                  style={[styles.sizeItem, isSelected ? styles.sizeItemActive : undefined]}
                >
                  <View style={styles.sizeHeader}>
                    <Text
                      style={[
                        styles.sizeTitle,
                        isSelected ? styles.sizeTitleActive : undefined,
                      ]}
                    >
                      {preset.labelVi}
                    </Text>
                    <Text style={styles.sizeDims}>
                      Nảy {(preset.cushionRestitution * 100).toFixed(0)}%
                    </Text>
                  </View>
                  <Text style={styles.sizeDesc}>{preset.descriptionVi}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.tunerRow}>
            <View style={styles.tunerInfo}>
              <Text style={styles.switchLabel}>Độ trơn mặt nỉ (ma sát lăn)</Text>
              <Text style={styles.switchHint}>
                {settings.tablePhysicsProfile.rollingDecelerationMmS2} mm/s² (nhỏ hơn = nỉ trơn hơn)
              </Text>
            </View>
            <View style={styles.stepperGroup}>
              <Pressable
                style={styles.stepperBtn}
                onPress={() =>
                  dispatch(
                    adjustTablePhysicsProfile({
                      rollingDecelerationMmS2:
                        settings.tablePhysicsProfile.rollingDecelerationMmS2 - 30,
                    })
                  )
                }
              >
                <Text style={styles.stepperBtnText}>Nhanh</Text>
              </Pressable>
              <Pressable
                style={styles.stepperBtn}
                onPress={() =>
                  dispatch(
                    adjustTablePhysicsProfile({
                      rollingDecelerationMmS2:
                        settings.tablePhysicsProfile.rollingDecelerationMmS2 + 30,
                    })
                  )
                }
              >
                <Text style={styles.stepperBtnText}>Lì hơn</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.tunerRow}>
            <View style={styles.tunerInfo}>
              <Text style={styles.switchLabel}>Độ nảy cao su băng (Restitution)</Text>
              <Text style={styles.switchHint}>
                {(settings.tablePhysicsProfile.cushionRestitution * 100).toFixed(0)}% (bàn mới ~84%, bàn cũ ~70%)
              </Text>
            </View>
            <View style={styles.stepperGroup}>
              <Pressable
                style={styles.stepperBtn}
                onPress={() =>
                  dispatch(
                    adjustTablePhysicsProfile({
                      cushionRestitution: settings.tablePhysicsProfile.cushionRestitution - 0.02,
                    })
                  )
                }
              >
                <Text style={styles.stepperBtnText}>−2%</Text>
              </Pressable>
              <Pressable
                style={styles.stepperBtn}
                onPress={() =>
                  dispatch(
                    adjustTablePhysicsProfile({
                      cushionRestitution: settings.tablePhysicsProfile.cushionRestitution + 0.02,
                    })
                  )
                }
              >
                <Text style={styles.stepperBtnText}>+2%</Text>
              </Pressable>
            </View>
          </View>
        </SurfaceCard>

        <SurfaceCard tone="default" style={styles.card}>
          <Text style={styles.cardTitle}>Kết nối máy chủ Backend (FastAPI)</Text>
          <Text style={styles.cardHint}>
            iOS Simulator: http://localhost:8000/api/v1 • Android Emulator: http://10.0.2.2:8000/api/v1 • Điện thoại thật: dùng IP LAN máy tính.
          </Text>
          <TextInput
            value={urlDraft}
            onChangeText={setUrlDraft}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="http://localhost:8000/api/v1"
            placeholderTextColor={THEME.colors.textMuted}
            style={styles.input}
          />
          <AppButton
            label="Lưu & Kiểm tra kết nối"
            onPress={() => void handleSaveAndTestApi()}
            variant="secondary"
            loading={health.state === "checking"}
          />
          {health.state === "online" ? (
            <FeedbackBanner severity="success" title="Máy chủ đang hoạt động" description={health.message} />
          ) : null}
          {health.state === "offline" ? (
            <FeedbackBanner severity="warning" title="Không kết nối được máy chủ" description={health.message} />
          ) : null}
        </SurfaceCard>

        <SurfaceCard tone="default" style={styles.card}>
          <Text style={styles.cardTitle}>Tùy chọn hỗ trợ chụp & hiệu chuẩn</Text>
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>Hiển thị khung căn 6 lỗ khi chụp</Text>
              <Text style={styles.switchHint}>
                Giúp căn toàn bộ mặt bàn vào khung hình dễ dàng hơn
              </Text>
            </View>
            <Switch
              value={settings.showCameraGuidance}
              onValueChange={() => {
                dispatch(toggleCameraGuidance());
              }}
              trackColor={{ false: THEME.colors.borderStrong, true: THEME.colors.bgFeltLight }}
              thumbColor={settings.showCameraGuidance ? THEME.colors.neonGreen : THEME.colors.textSecondary}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>Tự động dự phòng hiệu chuẩn cục bộ</Text>
              <Text style={styles.switchHint}>
                Tính toán Homography ngay trên máy nếu Backend chưa bật hoặc mất mạng
              </Text>
            </View>
            <Switch
              value={settings.preferOfflineCalibrationFallback}
              onValueChange={() => {
                dispatch(toggleOfflineCalibrationFallback());
              }}
              trackColor={{ false: THEME.colors.borderStrong, true: THEME.colors.bgFeltLight }}
              thumbColor={
                settings.preferOfflineCalibrationFallback
                  ? THEME.colors.neonGreen
                  : THEME.colors.textSecondary
              }
            />
          </View>
        </SurfaceCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    minHeight: 0,
    backgroundColor: THEME.colors.bgPrimary,
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  content: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.lg,
    paddingBottom: THEME.spacing.xxxl,
  },
  header: {
    gap: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  card: {
    gap: THEME.spacing.md,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  cardHint: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    lineHeight: 18,
  },
  sizeList: {
    gap: THEME.spacing.sm,
  },
  sizeItem: {
    padding: THEME.spacing.md,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    gap: 4,
  },
  sizeItemActive: {
    backgroundColor: THEME.colors.bgFeltDeep,
    borderColor: THEME.colors.neonGreen,
  },
  sizeHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sizeTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  sizeTitleActive: {
    color: THEME.colors.neonGreen,
  },
  sizeDims: {
    fontSize: 12,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
  },
  sizeDesc: {
    fontSize: 12,
    color: THEME.colors.textMuted,
  },
  input: {
    backgroundColor: THEME.colors.bgPrimary,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    borderRadius: THEME.radius.md,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.md,
    color: THEME.colors.textPrimary,
    fontSize: 13,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.md,
  },
  switchText: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: THEME.colors.textPrimary,
  },
  switchHint: {
    fontSize: 12,
    color: THEME.colors.textMuted,
  },
  divider: {
    height: 1,
    backgroundColor: THEME.colors.borderSubtle,
  },
  tunerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.sm,
    paddingTop: THEME.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
  },
  tunerInfo: {
    flex: 1,
    gap: 2,
  },
  stepperGroup: {
    flexDirection: "row",
    gap: 6,
  },
  stepperBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: THEME.radius.sm,
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
  },
  stepperBtnText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: THEME.colors.neonGreen,
  },
});
