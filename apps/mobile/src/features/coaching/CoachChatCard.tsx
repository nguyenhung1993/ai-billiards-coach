import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StatusBadge } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import type { ApiErrorInfo } from "@/services/apiClient";
import {
  askBilliardsCoachOnBackend,
  type CoachChatMessage,
  type ShotAnalysisResponseApi,
} from "@/services/shotAnalysisApi";

export type CoachChatCardProps = {
  readonly analysis: ShotAnalysisResponseApi;
  readonly selectedCandidateIndex: number;
  readonly getAnalysisSnapshot?: () => ShotAnalysisResponseApi;
  readonly contextLabel?: string;
  readonly prefillQuestion?: string | null;
};

type ChatEntry = CoachChatMessage & {
  readonly id: string;
  readonly source?: "gemini" | "physics-fallback";
  readonly note?: string | null;
};

const QUICK_QUESTIONS: readonly string[] = [
  "Tại sao nên chọn phương án này?",
  "Đánh lực & phê thế nào để đỡ lỗi?",
  "Thế bi này nên tấn công hay chạy đạn?",
];

function CoachChatCardComponent({
  analysis,
  selectedCandidateIndex,
  getAnalysisSnapshot,
  contextLabel,
  prefillQuestion,
}: CoachChatCardProps) {
  const [question, setQuestion] = useState("");
  const [entries, setEntries] = useState<readonly ChatEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [lastSource, setLastSource] = useState<"gemini" | "physics-fallback" | null>(null);

  useEffect(() => {
    if (prefillQuestion && prefillQuestion.trim().length > 0) {
      setQuestion(prefillQuestion);
    }
  }, [prefillQuestion]);

  const handleAsk = async (rawText?: string) => {
    const text = (rawText ?? question).trim();
    if (text.length < 2 || loading) return;

    const userEntry: ChatEntry = {
      id: `u_${Date.now()}`,
      role: "user",
      content: text,
    };
    const nextHistory: CoachChatMessage[] = entries
      .slice(-4)
      .map((e) => ({ role: e.role, content: e.content }));

    setEntries((prev) => [...prev, userEntry]);
    if (!rawText) setQuestion("");
    setErrorText(null);
    setLoading(true);

    try {
      const activeAnalysis = getAnalysisSnapshot ? getAnalysisSnapshot() : analysis;
      const resp = await askBilliardsCoachOnBackend({
        shotId: activeAnalysis.analysisId,
        question: text,
        selectedCandidateIndex,
        history: nextHistory,
        analysis: activeAnalysis,
      });
      setLastSource(resp.source);
      setEntries((prev) => [
        ...prev,
        {
          id: `c_${Date.now()}`,
          role: "coach",
          content: resp.answer,
          source: resp.source,
          note: resp.note ?? null,
        },
      ]);
    } catch (err: unknown) {
      const apiErr = err as ApiErrorInfo;
      setErrorText(apiErr?.message ?? "Không thể kết nối HLV AI lúc này. Thử lại sau nhé.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SurfaceCard tone="default" style={styles.card} testID="coach-chat-card">
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Ionicons name="sparkles" size={16} color={THEME.colors.neonGreen} />
          <Text style={styles.title}>Hỏi HLV AI (Gemini Coach)</Text>
        </View>
        <StatusBadge
          label={lastSource === "gemini" ? "Gemini AI" : "Vật lý + AI"}
          tone={lastSource === "gemini" ? "neon" : "info"}
        />
      </View>

      <Text style={styles.subtitle}>
        {contextLabel ??
          `Giải đáp chiến thuật bám sát dữ liệu Physics Engine cho PA ${selectedCandidateIndex + 1}`}
      </Text>

      {/* Quick one-tap Vietnamese tactical prompts */}
      <View style={styles.quickRow}>
        {QUICK_QUESTIONS.map((q) => (
          <Pressable
            key={q}
            disabled={loading}
            onPress={() => void handleAsk(q)}
            style={styles.quickChip}
          >
            <Text style={styles.quickChipText}>{q}</Text>
          </Pressable>
        ))}
      </View>

      {/* Chat responses */}
      {entries.length > 0 ? (
        <View style={styles.thread}>
          {entries.map((item) => (
            <View
              key={item.id}
              style={[
                styles.bubble,
                item.role === "user" ? styles.userBubble : styles.coachBubble,
              ]}
            >
              <Text
                style={[
                  styles.bubbleRole,
                  item.role === "user" ? styles.userRole : styles.coachRole,
                ]}
              >
                {item.role === "user"
                  ? "Bạn"
                  : item.source === "gemini"
                    ? "HLV Gemini AI"
                    : "HLV AI Billiards"}
              </Text>
              <Text style={styles.bubbleText}>{item.content}</Text>
              {item.note ? <Text style={styles.noteText}>{item.note}</Text> : null}
            </View>
          ))}
        </View>
      ) : null}

      {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

      {/* Free-text input row */}
      <View style={styles.inputRow}>
        <TextInput
          testID="coach-chat-input"
          value={question}
          onChangeText={setQuestion}
          placeholder="Hỏi thêm về góc ngắm, lực đánh, chạy đạn..."
          placeholderTextColor={THEME.colors.textMuted}
          style={styles.input}
          editable={!loading}
          returnKeyType="send"
          onSubmitEditing={() => void handleAsk()}
        />
        <Pressable
          testID="coach-chat-send-btn"
          onPress={() => void handleAsk()}
          disabled={loading || question.trim().length < 2}
          style={[
            styles.sendBtn,
            (loading || question.trim().length < 2) ? styles.sendBtnDisabled : undefined,
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color={THEME.colors.bgPrimary} />
          ) : (
            <Ionicons name="send" size={16} color={THEME.colors.bgPrimary} />
          )}
        </Pressable>
      </View>
    </SurfaceCard>
  );
}

export const CoachChatCard = React.memo(CoachChatCardComponent);

const styles = StyleSheet.create({
  card: {
    gap: THEME.spacing.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.xs,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  title: {
    color: THEME.colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },
  subtitle: {
    color: THEME.colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  quickRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  quickChip: {
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    borderRadius: THEME.radius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  quickChipText: {
    color: THEME.colors.textPrimary,
    fontSize: 11.5,
    fontWeight: "600",
  },
  thread: {
    gap: THEME.spacing.xs,
    marginTop: 2,
  },
  bubble: {
    borderRadius: THEME.radius.md,
    padding: THEME.spacing.sm,
    gap: 3,
  },
  userBubble: {
    backgroundColor: "rgba(34, 255, 136, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(34, 255, 136, 0.25)",
    alignSelf: "flex-end",
    maxWidth: "92%",
  },
  coachBubble: {
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    alignSelf: "stretch",
  },
  bubbleRole: {
    fontSize: 10.5,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  userRole: {
    color: THEME.colors.neonGreen,
  },
  coachRole: {
    color: "#38BDF8",
  },
  bubbleText: {
    color: THEME.colors.textPrimary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  noteText: {
    color: THEME.colors.textMuted,
    fontSize: 10.5,
    lineHeight: 14,
    marginTop: 3,
    fontStyle: "italic",
  },
  errorText: {
    color: "#F87171",
    fontSize: 12,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: THEME.spacing.xs,
    marginTop: 2,
  },
  input: {
    flex: 1,
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    borderRadius: THEME.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: THEME.colors.textPrimary,
    fontSize: 13,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.neonGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
});
