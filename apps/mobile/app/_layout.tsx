import React, { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Provider } from "react-redux";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { THEME } from "@/constants/theme";
import { store } from "@/store";
import { loadSavedSessions } from "@/store/historySlice";

function HeaderBackButton() {
  const router = useRouter();
  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };
  return (
    <Pressable
      testID="header-back-btn"
      onPress={handleBack}
      style={styles.headerBackBtn}
      hitSlop={8}
    >
      <Ionicons name="arrow-back" size={20} color={THEME.colors.textPrimary} />
    </Pressable>
  );
}

function HeaderHomeButton() {
  const router = useRouter();
  return (
    <Pressable
      testID="header-home-btn"
      onPress={() => router.replace("/(tabs)")}
      style={styles.headerHomeBtn}
      hitSlop={8}
    >
      <Ionicons name="home-outline" size={15} color={THEME.colors.neonGreen} />
      <Text style={styles.headerHomeText}>Trang chủ</Text>
    </Pressable>
  );
}

function AppBootstrap() {
  useEffect(() => {
    void store.dispatch(loadSavedSessions());
  }, []);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: THEME.colors.bgPrimary },
        headerTintColor: THEME.colors.textPrimary,
        headerTitleStyle: { fontWeight: "700", fontSize: 16 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: THEME.colors.bgPrimary, flex: 1, minHeight: 0 },
        headerLeft: () => <HeaderBackButton />,
        headerRight: () => <HeaderHomeButton />,
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="capture/index"
        options={{
          title: "Chụp ảnh bàn bi-a",
          headerBackTitle: "Quay lại",
        }}
      />
      <Stack.Screen
        name="calibration/index"
        options={{
          title: "Hiệu chuẩn 4 góc bàn",
          headerBackTitle: "Ảnh chụp",
        }}
      />
      <Stack.Screen
        name="table-editor/index"
        options={{
          title: "Chỉnh sửa bàn & vị trí bi",
          headerBackTitle: "Hiệu chuẩn",
        }}
      />
      <Stack.Screen
        name="analysis/index"
        options={{
          title: "Phân tích cú đánh",
          headerBackTitle: "Bàn bi-a",
        }}
      />
      <Stack.Screen
        name="result/[id]"
        options={{
          title: "Kết quả phân tích",
          headerBackTitle: "Quay lại",
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  const isWeb = Platform.OS === "web";
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider style={styles.root}>
        <Provider store={store}>
          <StatusBar style="light" />
          {isWeb ? (
            <View style={styles.webOuter}>
              <View style={styles.webShell}>
                <AppBootstrap />
              </View>
            </View>
          ) : (
            <AppBootstrap />
          )}
        </Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    backgroundColor: THEME.colors.bgPrimary,
  },
  webOuter: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    height: "100%",
    backgroundColor: "#070A09",
    alignItems: "center",
    overflow: "hidden",
  },
  webShell: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    maxWidth: 560,
    height: "100%",
    backgroundColor: THEME.colors.bgPrimary,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "#18221D",
    overflow: "hidden",
  },
  headerBackBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 6,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
  },
  headerHomeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: THEME.radius.full,
    backgroundColor: "rgba(34, 255, 136, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(34, 255, 136, 0.35)",
  },
  headerHomeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: THEME.colors.neonGreen,
  },
});
