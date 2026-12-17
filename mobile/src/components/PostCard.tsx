import { useState } from "react";
import { Alert, Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import * as Clipboard from "expo-clipboard";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useVideoPlayer, VideoView } from "expo-video";
import { absoluteUrl, api, ApiError, errorMessage } from "../api";
import { formatBytes, timeAgo, timeLeft } from "../format";
import { useTheme, type Theme } from "../theme";
import type { FileItem, Post } from "../types";

type Props = {
  index: number;
  post: Post;
  token?: string;
  onUnlock: (post: Post, token: string) => void;
  onAuthLost: () => void;
  onChanged: () => void;
};

const BORDER_COLORS = ["#ef4444", "#3b82f6", "#22c55e"];

// Downloads a file to the phone's cache, then opens the share sheet
// so you can save it to Files or open it in another app.
async function downloadAndShare(file: FileItem) {
  const url = absoluteUrl(file.href) + (file.href.includes("?") ? "&" : "?") + "dl=1";
  const dir = new Directory(Paths.cache, "downloads");
  try {
    dir.create();
  } catch {
    // already exists
  }
  const dest = new File(dir, file.name);
  if (dest.exists) dest.delete();
  const saved = await File.downloadFileAsync(url, dest);
  await Sharing.shareAsync(saved.uri, { mimeType: file.mime, dialogTitle: file.name });
}

// Plays audio inline with play/pause and time readout.
function AudioTile({ uri, t }: { uri: string; t: Theme }) {
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);
  const playing = status.playing;

  function toggle() {
    if (playing) {
      player.pause();
    } else {
      if (status.didJustFinish) player.seekTo(0);
      player.play();
    }
  }

  const fmt = (sec: number) => {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        backgroundColor: t.chip,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      <Pressable
        onPress={toggle}
        style={{
          backgroundColor: t.primary,
          borderRadius: 999,
          paddingHorizontal: 14,
          paddingVertical: 6,
        }}
      >
        <Text style={{ color: t.primaryText, fontSize: 13, fontWeight: "600" }}>
          {playing ? "Pause" : "▶ Play"}
        </Text>
      </Pressable>
      <Text style={{ color: t.muted, fontSize: 12 }}>
        {fmt(status.currentTime)} / {fmt(status.duration)}
      </Text>
    </View>
  );
}

// Shows a video inline with native controls.
function VideoTile({ uri, t }: { uri: string; t: Theme }) {
  const player = useVideoPlayer({ uri });
  return (
    <VideoView
      player={player}
      nativeControls
      contentFit="contain"
      style={{ width: "100%", height: 220, borderRadius: 12, backgroundColor: t.chip }}
    />
  );
}

function FileTile({ file, onCopy }: { file: FileItem; onCopy: (text: string) => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const uri = absoluteUrl(file.href);
  const s = fileStyles(t);

  async function open() {
    setBusy(true);
    try {
      await downloadAndShare(file);
    } catch (e) {
      Alert.alert("Could not open file", errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.box}>
      {file.mime.startsWith("image/") && (
        <Image source={{ uri }} resizeMode="contain" style={s.image} />
      )}
      {file.mime.startsWith("video/") && <VideoTile uri={uri} t={t} />}
      {file.mime.startsWith("audio/") && <AudioTile uri={uri} t={t} />}

      <View style={s.meta}>
        <Text style={s.name} numberOfLines={1}>
          {file.name}
        </Text>
        <Text style={s.size}>{formatBytes(file.size)}</Text>
      </View>

      <View style={s.actions}>
        <Pressable onPress={open} disabled={busy} style={s.btn}>
          <Text style={s.btnText}>{busy ? "Preparing..." : "Open / Save"}</Text>
        </Pressable>
        <Pressable onPress={() => onCopy(uri)} style={s.btn}>
          <Text style={s.btnText}>Copy link</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function PostCard({ index, post, token, onUnlock, onAuthLost, onChanged }: Props) {
  const t = useTheme();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(post.title);
  const [draftBody, setDraftBody] = useState(post.body ?? "");

  const hidden = post.locked && !post.files; // locked and not unlocked yet
  const authPayload = post.locked ? { token } : {};
  const copyText = post.body ?? post.link?.url ?? null;
  const s = postStyles(t);

  function flash(label: string) {
    setCopied(label);
    setTimeout(() => setCopied(null), 1500);
  }

  async function copy(text: string, label: string) {
    await Clipboard.setStringAsync(text);
    flash(label);
  }

  function failure(e: unknown) {
    if (e instanceof ApiError && e.status === 401 && post.locked) {
      onAuthLost();
      setError("Session expired. Enter the PIN again.");
      return;
    }
    setError(errorMessage(e));
  }

  async function unlock() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ post: Post; token: string }>(`/api/posts/${post.id}/unlock`, { body: { pin } });
      setPin("");
      onUnlock(res.post, res.token);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ post: Post; token?: string }>(`/api/posts/${post.id}`, {
        method: "PATCH",
        body: { title: draftTitle, body: draftBody, ...authPayload },
      });
      onUnlock(res.post, res.token ?? token ?? "");
      setEditing(false);
      onChanged();
    } catch (e) {
      failure(e);
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    Alert.alert("Delete post?", "This removes the post and its files.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          setError(null);
          try {
            await api(`/api/posts/${post.id}`, { method: "DELETE", body: authPayload });
            onChanged();
          } catch (e) {
            failure(e);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  function startEdit() {
    setDraftTitle(post.title);
    setDraftBody(post.body ?? "");
    setError(null);
    setEditing(true);
  }

  const borderColor = BORDER_COLORS[index % BORDER_COLORS.length];

  return (
    <View style={[s.card, { borderColor }]}>
      <View>
        <View style={s.titleRow}>
          <Text style={s.title} numberOfLines={2}>
            {post.locked ? "🔒 " : ""}
            {post.title}
          </Text>
          <Pressable onPress={() => copy(post.title, "Title copied")} style={s.titleCopyBtn}>
            <Text style={s.titleCopyText}>{copied === "Title copied" ? "Copied ✓" : "Copy"}</Text>
          </Pressable>
        </View>
        <Text style={s.meta}>
          {timeAgo(post.createdAt)}
          {post.editedAt ? " · edited" : ""}
          {" · "}
          {post.expiresAt ? `expires in ${timeLeft(post.expiresAt)}` : "never expires"}
        </Text>
      </View>

      {hidden ? (
        <View style={s.pinRow}>
          <TextInput
            value={pin}
            onChangeText={setPin}
            secureTextEntry
            placeholder="Enter PIN"
            placeholderTextColor={t.muted}
            autoComplete="off"
            editable={!busy}
            style={[s.input, { flex: 1 }]}
          />
          <Pressable onPress={unlock} disabled={busy || !pin} style={[s.primary, (busy || !pin) && { opacity: 0.5 }]}>
            <Text style={s.primaryText}>Unlock</Text>
          </Pressable>
        </View>
      ) : editing ? (
        <View style={{ gap: 8 }}>
          <TextInput
            value={draftTitle}
            onChangeText={setDraftTitle}
            maxLength={120}
            editable={!busy}
            style={[s.input, { fontWeight: "600" }]}
          />
          <TextInput
            value={draftBody}
            onChangeText={setDraftBody}
            multiline
            editable={!busy}
            style={[s.input, { minHeight: 80, textAlignVertical: "top" }]}
          />
          <View style={s.actions}>
            <Pressable onPress={save} disabled={busy} style={s.primary}>
              <Text style={s.primaryText}>Save</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setEditing(false);
                setError(null);
              }}
              disabled={busy}
              style={s.btn}
            >
              <Text style={s.btnText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {!!post.body && (
            <Text selectable style={s.body}>
              {post.body}
            </Text>
          )}

          {post.link && (
            <Pressable onPress={() => Linking.openURL(post.link!.url)} style={s.linkCard}>
              {post.link.image && <Image source={{ uri: post.link.image }} style={s.linkImage} />}
              <View style={{ flex: 1 }}>
                <Text style={s.linkTitle} numberOfLines={2}>
                  {post.link.title ?? post.link.url}
                </Text>
                <Text style={s.meta} numberOfLines={1}>
                  {post.link.host}
                </Text>
              </View>
            </Pressable>
          )}

          {post.files?.map((f) => (
            <FileTile
              key={f.id}
              file={f}
              onCopy={(text) => copy(text, "Link copied")}
            />
          ))}
        </View>
      )}

      {error && <Text style={s.error}>{error}</Text>}

      {!hidden && !editing && (
        <View style={s.actions}>
          {copyText && (
            <Pressable onPress={() => copy(copyText, "Copied")} style={s.btn}>
              <Text style={s.btnText}>{copied === "Copied" ? "Copied ✓" : "Copy"}</Text>
            </Pressable>
          )}
          {copied === "Link copied" && <Text style={s.ok}>Link copied ✓</Text>}
          <Pressable onPress={startEdit} disabled={busy} style={s.btn}>
            <Text style={s.btnText}>Edit</Text>
          </Pressable>
          <Pressable onPress={remove} disabled={busy} style={s.btn}>
            <Text style={[s.btnText, { color: t.danger }]}>Delete</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function postStyles(t: Theme) {
  return StyleSheet.create({
    card: {
      backgroundColor: t.card,
      borderColor: t.border,
      borderWidth: 2,
      borderRadius: 16,
      padding: 16,
      marginVertical: 4,
      gap: 10,
    },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    title: { color: t.text, fontWeight: "600", fontSize: 16, flex: 1 },
    titleCopyBtn: { borderWidth: 1, borderColor: t.border, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
    titleCopyText: { color: t.muted, fontSize: 11, fontWeight: "500" },
    meta: { color: t.muted, fontSize: 12, marginTop: 2 },
    body: { color: t.text, fontSize: 15, lineHeight: 21 },
    input: { borderWidth: 1, borderColor: t.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: t.text, backgroundColor: t.input, fontSize: 15 },
    pinRow: { flexDirection: "row", gap: 8 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
    btn: { borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
    btnText: { color: t.text, fontSize: 13, fontWeight: "500" },
    primary: { backgroundColor: t.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, justifyContent: "center" },
    primaryText: { color: t.primaryText, fontWeight: "600" },
    error: { color: t.danger, fontSize: 13 },
    ok: { color: "#16a34a", fontSize: 12 },
    linkCard: { flexDirection: "row", gap: 10, borderWidth: 1, borderColor: t.border, borderRadius: 12, padding: 10, alignItems: "center" },
    linkImage: { width: 64, height: 48, borderRadius: 8 },
    linkTitle: { color: t.text, fontSize: 14, fontWeight: "500" },
  });
}

function fileStyles(t: Theme) {
  return StyleSheet.create({
    box: { borderWidth: 1, borderColor: t.border, borderRadius: 12, padding: 8, gap: 8 },
    image: { width: "100%", height: 220, borderRadius: 10, backgroundColor: t.chip },
    meta: { flexDirection: "row", alignItems: "center", gap: 8 },
    name: { color: t.text, fontSize: 13, fontWeight: "500", flex: 1 },
    size: { color: t.muted, fontSize: 12 },
    actions: { flexDirection: "row", gap: 8 },
    btn: { borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
    btnText: { color: t.text, fontSize: 13, fontWeight: "500" },
  });
}
