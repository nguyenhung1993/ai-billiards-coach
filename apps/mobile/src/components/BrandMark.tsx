import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { THEME } from "@/constants/theme";

export function BrandMark() {
  return (
    <View style={styles.row}>
      <View style={styles.crest}>
        <View style={styles.innerBall}>
          <Text style={styles.ballNumber}>8</Text>
        </View>
      </View>
      <View style={styles.textBlock}>
        <Text style={styles.title}>AI Billiards Coach</Text>
        <Text style={styles.subtitle}>Phân tích thế bi Pool & Điều bi</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: THEME.spacing.md,
  },
  crest: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: THEME.colors.bgFeltDeep,
    borderWidth: 1.5,
    borderColor: THEME.colors.neonGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  innerBall: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: THEME.colors.textPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  ballNumber: {
    fontSize: 13,
    fontWeight: "800",
    color: THEME.colors.bgPrimary,
  },
  textBlock: {
    flex: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: "500",
    color: THEME.colors.neonGreen,
    marginTop: 2,
  },
});
