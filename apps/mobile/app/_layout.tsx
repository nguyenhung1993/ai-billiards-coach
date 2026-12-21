import React, { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { Stack } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Provider } from "react-redux";
import { Platform, StyleSheet, View } from "react-native";
import { THEME } from "@/constants/theme";
import { store } from "@/store";
import { loadSavedSessions } from "@/store/historySlice";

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
        contentStyle: { backgroundColor: THEME.colors.bgPrimary },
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
      <SafeAreaProvider>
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
    backgroundColor: THEME.colors.bgPrimary,
  },
  webOuter: {
    flex: 1,
    backgroundColor: "#070A09",
    alignItems: "center",
  },
  webShell: {
    flex: 1,
    width: "100%",
    maxWidth: 520,
    backgroundColor: THEME.colors.bgPrimary,
  },
});
