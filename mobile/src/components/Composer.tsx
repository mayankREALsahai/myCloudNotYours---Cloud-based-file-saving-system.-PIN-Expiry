import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { api, errorMessage, uploadFile } from "../api";
import { MAX_BODY, MAX_FILE_BYTES, MAX_FILES_PER_POST, MAX_TITLE } from "../config";
import { formatBytes } from "../format";
import { useTheme } from "../theme";
import type { Expiry } from "../types";

type Picked = { uri: string; name: string; size: number; type: string };
type ExpiryChoice = "never" | "1h" | "1d" | "3d" | "7d" | "custom";
type Unit = "minutes" | "hours" | "days";

const EXPIRY_OPTIONS: { key: ExpiryChoice; label: string }[] = [
  { key: "never", label: "Never" },
  { key: "1h", label: "1 hour" },
  { key: "1d", label: "1 day" },
  { key: "3d", label: "3 days" },
  { key: "7d", label: "7 days" },
  { key: "custom", label: "Custom" },
];
const UNITS: Unit[] = ["minutes", "hours", "days"];

// Runs `worker` over `items` with at most `limit` running at once.
async function runPool<T>(items: T[], limit: number, worker: (item: T, index: number) => Promise<void>) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await worker(items[i], i);
    }
  });
  await Promise.all(runners);
}

export default function Composer({ onPosted }: { onPosted: () => void }) {
  const t = useTheme();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<Picked[]>([]);
  const [expiry, setExpiry] = useState<ExpiryChoice>("never");
  const [customValue, setCustomValue] = useState("2");
  const [customUnit, setCustomUnit] = useState<Unit>("hours");
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);

  async function toggleRecord() {
    setError(null);
    if (recorderState.isRecording) {
      try {
        await audioRecorder.stop();
        const uri = audioRecorder.uri;
        if (uri) {
          let size = 0;
          try {
            size = new File(uri).size ?? 0;
          } catch {
            size = 0;
          }
          addPicked([{ uri, name: `voice-${Date.now()}.m4a`, size, type: "audio/mp4" }]);
        }
      } catch (e) {
        setError(errorMessage(e));
      }
      return;
    }

    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError("Microphone permission denied");
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function addPicked(list: Picked[]) {
    if (files.length + list.length > MAX_FILES_PER_POST) {
      setError(`Max ${MAX_FILES_PER_POST} files per post`);
      return;
    }
    const tooBig = list.find((f) => f.size > MAX_FILE_BYTES);
    if (tooBig) {
      setError(`${tooBig.name} is over 50 MB`);
      return;
    }
    setError(null);
    setFiles((prev) => [...prev, ...list]);
  }

  async function pickMedia() {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"],
        allowsMultipleSelection: true,
        selectionLimit: MAX_FILES_PER_POST,
        quality: 1,
      });
      if (res.canceled) return;
      addPicked(
        res.assets.map((a) => {
          const isVideo = a.type === "video";
          return {
            uri: a.uri,
            name: a.fileName ?? `media-${Date.now()}.${isVideo ? "mp4" : "jpg"}`,
            size: a.fileSize ?? 0,
            type: a.mimeType ?? (isVideo ? "video/mp4" : "image/jpeg"),
          };
        }),
      );
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function pickFiles() {
    try {
      const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: "*/*" });
      if (res.canceled) return;
      addPicked(
        res.assets.map((a) => ({
          uri: a.uri,
          name: a.name,
          size: a.size ?? 0,
          type: a.mimeType ?? "application/octet-stream",
        })),
      );
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function expiryPayload(): Expiry {
    if (expiry !== "custom") return { preset: expiry };
    return { custom: { value: Math.max(1, Math.floor(Number(customValue) || 1)), unit: customUnit } };
  }

  function toggleLock() {
    // Each time Protect is switched on, a new PIN is entered.
    setLocked((v) => !v);
    setPin("");
    setPinConfirm("");
  }

  function reset() {
    setTitle("");
    setBody("");
    setFiles([]);
    setLocked(false);
    setPin("");
    setPinConfirm("");
    setExpiry("never");
  }

  async function submit() {
    setError(null);
    const cleanTitle = title.trim() || "Untitled";
    if (!body.trim() && files.length === 0) return setError("Add some text, a link, or a file");
    if (locked && !pin) return setError("Set a PIN");
    if (locked && pin !== pinConfirm) return setError("PINs don't match");

    setBusy(true);
    setProgress(files.map(() => 0));
    let postId: string | null = null;

    try {
      setStatus("Preparing...");
      const created = await api<{ id: string; uploads: { fileId: string; url: string }[] }>("/api/posts", {
        body: {
          title: cleanTitle,
          body: body.trim() || null,
          locked,
          pin: locked ? pin : undefined,
          expiry: expiryPayload(),
          files: files.map((f) => ({ name: f.name, size: f.size, type: f.type })),
        },
      });
      postId = created.id;

      if (files.length > 0) {
        setStatus(`Uploading ${files.length} file${files.length > 1 ? "s" : ""}...`);
        await runPool(files, 3, (file, i) =>
          uploadFile(created.uploads[i].url, file.uri, file.type, (fraction) =>
            setProgress((prev) => prev.map((v, j) => (j === i ? fraction : v))),
          ),
        );
      }

      setStatus("Finishing...");
      await api(`/api/posts/${created.id}/complete`, { body: {} });

      reset();
      onPosted();
    } catch (e) {
      if (postId) {
        await api(`/api/posts/${postId}`, { method: "DELETE", body: locked ? { pin } : {} }).catch(() => {});
      }
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setStatus(null);
      setProgress([]);
    }
  }

  const s = StyleSheet.create({
    card: { backgroundColor: t.card, borderColor: t.dark ? "#ffffff" : "#000000", borderWidth: 2, borderRadius: 16, padding: 14, gap: 12 },
    input: { borderWidth: 1, borderColor: t.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: t.text, backgroundColor: t.input, fontSize: 15 },
    chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: t.border, backgroundColor: t.chip },
    chipText: { color: t.text, fontSize: 13, fontWeight: "500" },
    chipOn: { backgroundColor: t.primary, borderColor: t.primary },
    chipTextOn: { color: t.primaryText },
    row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
    muted: { color: t.muted, fontSize: 12 },
    error: { color: t.danger, fontSize: 14 },
    submit: { backgroundColor: t.primary, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
    submitText: { color: t.primaryText, fontWeight: "600", fontSize: 15 },
    fileRow: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: t.chip, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
    fileName: { color: t.text, flex: 1, fontSize: 13 },
  });

  return (
    <View style={s.card}>
      <TextInput
        value={title}
        onChangeText={setTitle}
        maxLength={MAX_TITLE}
        placeholder="Title (optional)"
        placeholderTextColor={t.muted}
        editable={!busy}
        style={[s.input, { fontWeight: "600" }]}
      />

      <TextInput
        value={body}
        onChangeText={setBody}
        maxLength={MAX_BODY}
        multiline
        placeholder="What's on your mind? Paste text or a link..."
        placeholderTextColor={t.muted}
        editable={!busy}
        style={[s.input, { minHeight: 80, textAlignVertical: "top" }]}
      />

      {files.length > 0 && (
        <View style={{ gap: 6 }}>
          {files.map((f, i) => (
            <View key={`${f.name}-${i}`} style={s.fileRow}>
              <Text style={s.fileName} numberOfLines={1}>
                {f.name}
              </Text>
              <Text style={s.muted}>{f.size ? formatBytes(f.size) : ""}</Text>
              {busy ? (
                <Text style={[s.muted, { width: 40, textAlign: "right" }]}>{Math.round((progress[i] ?? 0) * 100)}%</Text>
              ) : (
                <Pressable onPress={() => setFiles((prev) => prev.filter((_, j) => j !== i))} hitSlop={10}>
                  <Text style={{ color: t.muted, fontSize: 18 }}>×</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}

      <View style={s.row}>
        <Pressable onPress={pickMedia} disabled={busy} style={s.chip}>
          <Text style={s.chipText}>🖼 Photos & videos</Text>
        </Pressable>
        <Pressable onPress={pickFiles} disabled={busy} style={s.chip}>
          <Text style={s.chipText}>📎 Files</Text>
        </Pressable>
        <Pressable
          onPress={toggleRecord}
          disabled={busy}
          style={[s.chip, recorderState.isRecording && { backgroundColor: "#dc2626", borderColor: "#dc2626" }]}
        >
          <Text style={[s.chipText, recorderState.isRecording && { color: "#ffffff" }]}>
            {recorderState.isRecording
              ? `⏹ Stop (${Math.floor((recorderState.durationMillis ?? 0) / 1000)}s)`
              : "🎤 Record"}
          </Text>
        </Pressable>
        <Pressable onPress={toggleLock} disabled={busy} style={[s.chip, locked && s.chipOn]}>
          <Text style={[s.chipText, locked && s.chipTextOn]}>🔒 Protect {locked ? "on" : "off"}</Text>
        </Pressable>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={s.muted}>Expires</Text>
        <View style={s.row}>
          {EXPIRY_OPTIONS.map((o) => (
            <Pressable
              key={o.key}
              onPress={() => setExpiry(o.key)}
              disabled={busy}
              style={[s.chip, expiry === o.key && s.chipOn]}
            >
              <Text style={[s.chipText, expiry === o.key && s.chipTextOn]}>{o.label}</Text>
            </Pressable>
          ))}
        </View>

        {expiry === "custom" && (
          <View style={s.row}>
            <TextInput
              value={customValue}
              onChangeText={(v) => setCustomValue(v.replace(/[^0-9]/g, ""))}
              keyboardType="number-pad"
              editable={!busy}
              style={[s.input, { width: 80, paddingVertical: 7 }]}
            />
            {UNITS.map((u) => (
              <Pressable key={u} onPress={() => setCustomUnit(u)} style={[s.chip, customUnit === u && s.chipOn]}>
                <Text style={[s.chipText, customUnit === u && s.chipTextOn]}>{u}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {locked && (
        <View style={{ gap: 8 }}>
          <TextInput
            value={pin}
            onChangeText={setPin}
            secureTextEntry
            placeholder="Set PIN"
            placeholderTextColor={t.muted}
            autoComplete="off"
            editable={!busy}
            style={s.input}
          />
          <TextInput
            value={pinConfirm}
            onChangeText={setPinConfirm}
            secureTextEntry
            placeholder="Confirm PIN"
            placeholderTextColor={t.muted}
            autoComplete="off"
            editable={!busy}
            style={s.input}
          />
        </View>
      )}

      {status && <Text style={s.muted}>{status}</Text>}
      {error && <Text style={s.error}>{error}</Text>}

      <Pressable
        onPress={() =>
          submit().catch((e) => {
            setBusy(false);
            Alert.alert("Could not post", errorMessage(e));
          })
        }
        disabled={busy}
        style={[s.submit, busy && { opacity: 0.5 }]}
      >
        <Text style={s.submitText}>{busy ? "Dropping..." : "Drop it"}</Text>
      </Pressable>
    </View>
  );
}
