import { useCallback, useEffect, useState } from "react";
import { AppState, FlatList, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { api, errorMessage } from "./src/api";
import Composer from "./src/components/Composer";
import PostCard from "./src/components/PostCard";
import { POLL_MS, REPO_URL } from "./src/config";
import { useTheme } from "./src/theme";
import type { Post } from "./src/types";

type Unlocked = Record<string, { token: string; post: Post }>;

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const t = useTheme();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [unlocked, setUnlocked] = useState<Unlocked>({});
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ posts: Post[] }>("/api/posts");
      setPosts(data.posts);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  // Refresh every few seconds, and whenever the app comes back to the foreground.
  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (AppState.currentState === "active") load();
    }, POLL_MS);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [load]);

  const onUnlock = useCallback((post: Post, token: string) => {
    if (!post.locked) return;
    setUnlocked((u) => ({ ...u, [post.id]: { token, post } }));
  }, []);

  const onAuthLost = useCallback((id: string) => {
    setUnlocked((u) => {
      const next = { ...u };
      delete next[id];
      return next;
    });
  }, []);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const visible = (posts ?? []).map((p) => (unlocked[p.id] ? { ...p, ...unlocked[p.id].post } : p));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg }]} edges={["top", "bottom"]}>
      <StatusBar style={t.dark ? "light" : "dark"} />

      <View style={[styles.header, { borderBottomColor: t.border }]}>
        <View>
          <Text style={[styles.title, { color: t.text }]}>myCloudNotYours</Text>
          <Text style={[styles.sub, { color: t.muted }]}>Made by Mayank</Text>
        </View>
        <Pressable onPress={() => Linking.openURL(REPO_URL)} hitSlop={8}>
          <Text style={{ color: t.link, fontSize: 14, fontWeight: "500" }}>Repo ↗</Text>
        </Pressable>
      </View>

      {error && <Text style={[styles.error, { color: t.danger }]}>{error}</Text>}

      <FlatList
        data={visible}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.composerWrap}>
            <Pressable
              onPress={() => setComposerOpen((v) => !v)}
              style={[
                styles.postFab,
                { backgroundColor: t.primary, borderColor: t.border },
              ]}
            >
              <Text style={[styles.postFabText, { color: t.primaryText }]}>
                {composerOpen ? "CLOSE" : "POST"}
              </Text>
            </Pressable>
            {composerOpen && (
              <Composer
                onPosted={() => {
                  setComposerOpen(false);
                  load();
                }}
              />
            )}
          </View>
        }
        ListEmptyComponent={
          posts === null ? (
            <Text style={[styles.empty, { color: t.muted }]}>Loading...</Text>
          ) : (
            <Text style={[styles.empty, { color: t.muted }]}>Nothing here yet. Tap POST above to drop something.</Text>
          )
        }
        renderItem={({ item, index }) => (
          <PostCard
            index={index}
            post={item}
            token={unlocked[item.id]?.token}
            onUnlock={onUnlock}
            onAuthLost={() => onAuthLost(item.id)}
            onChanged={load}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.muted} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 18, fontWeight: "700" },
  sub: { fontSize: 12, marginTop: 2 },
  error: { paddingHorizontal: 16, paddingTop: 8, fontSize: 13 },
  list: { padding: 16 },
  composerWrap: { gap: 14, marginBottom: 14 },
  postFab: {
    alignSelf: "center",
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  postFabText: { fontSize: 12, fontWeight: "700", letterSpacing: 0.6 },
  empty: { textAlign: "center", paddingVertical: 24, fontSize: 14 },
});
