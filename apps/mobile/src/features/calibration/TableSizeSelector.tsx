import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { THEME } from "@/constants/theme";
import { POOL_TABLE_PRESETS, type TableSizeKey } from "@/types/domain";

const SIZE_OPTIONS: readonly TableSizeKey[] = ["7ft", "8ft", "9ft"];

export type TableSizeSelectorProps = {
  readonly selectedSize: TableSizeKey;
  readonly onSelect: (size: TableSizeKey) => void;
};

export function TableSizeSelector({
  selectedSize,
  onSelect,
}: TableSizeSelectorProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Chọn kích thước bàn Pool</Text>
      <View style={styles.row}>
        {SIZE_OPTIONS.map((key) => {
          const preset = POOL_TABLE_PRESETS[key];
          const active = selectedSize === key;
          return (
            <Pressable
              key={key}
              testID={`table-size-${key}`}
              onPress={() => onSelect(key)}
              style={[styles.chip, active ? styles.chipActive : undefined]}
            >
              <Text style={[styles.chipTitle, active ? styles.chipTitleActive : undefined]}>
                {preset.displayName}
              </Text>
              <Text style={styles.chipDims}>
                {preset.widthMm}×{preset.heightMm} mm
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: THEME.spacing.sm,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  row: {
    flexDirection: "row",
    gap: THEME.spacing.sm,
  },
  chip: {
    flex: 1,
    paddingVertical: THEME.spacing.md,
    paddingHorizontal: THEME.spacing.sm,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    alignItems: "center",
    gap: 2,
  },
  chipActive: {
    backgroundColor: THEME.colors.bgFeltDeep,
    borderColor: THEME.colors.neonGreen,
  },
  chipTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  chipTitleActive: {
    color: THEME.colors.neonGreen,
  },
  chipDims: {
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
});
