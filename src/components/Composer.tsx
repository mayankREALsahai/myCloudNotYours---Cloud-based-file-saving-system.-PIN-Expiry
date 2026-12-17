"use client";

import { useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { api } from "@/lib/client";
import { MAX_BODY, MAX_FILE_BYTES, MAX_FILES_PER_POST, MAX_TITLE } from "@/lib/config";
import { formatBytes } from "@/lib/format";
import type { Expiry } from "@/lib/types";

type ExpiryChoice = "never" | "1h" | "1d" | "3d" | "7d" | "custom";
type Unit = "minutes" | "hours" | "days";

const field =
  "w-full rounded-xl border border-zinc-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-zinc-400 disabled:opacity-60 dark:border-zinc-700 dark:focus:border-zinc-500";
const chip =
  "rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

// Uploads straight to Supabase Storage, so big files skip Vercel entirely.
function putFile(url: string, file: File, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(1);
        resolve();
      } else {
        reject(new Error(`Upload failed for ${file.name} (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error(`Network error uploading ${file.name}`));
    xhr.send(file);
  });
}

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
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [expiry, setExpiry] = useState<ExpiryChoice>("never");
  const [customValue, setCustomValue] = useState(2);
  const [customUnit, setCustomUnit] = useState<Unit>("hours");
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const mediaRec = useRef<MediaRecorder | null>(null);
  const recTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recChunks = useRef<Blob[]>([]);

  async function toggleRecord() {
    if (recording) {
      mediaRec.current?.stop();
      return;
    }
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Audio recording is not supported in this browser");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const mr = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recChunks.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunks.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recTimer.current) clearInterval(recTimer.current);
        recTimer.current = null;
        setRecording(false);
        setRecordSec(0);
        const type = mr.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const blob = new Blob(recChunks.current, { type });
        if (blob.size > 0) {
          const audioFile = new File([blob], `voice-${Date.now()}.${ext}`, { type });
          addFiles([audioFile]);
        }
      };
      mediaRec.current = mr;
      mr.start();
      setRecording(true);
      setRecordSec(0);
      recTimer.current = setInterval(() => setRecordSec((s) => s + 1), 1000);
    } catch {
      setError("Microphone permission denied");
    }
  }

  function addFiles(list: FileList | File[] | null | undefined) {
    if (!list || list.length === 0) return;
    // Copy the list first. Clearing the input later would empty a live FileList.
    const incoming = Array.from(list);
    const tooBig = incoming.find((f) => f.size > MAX_FILE_BYTES);
    if (tooBig) {
      setError(`${tooBig.name} is over 50 MB`);
      return;
    }
    if (files.length + incoming.length > MAX_FILES_PER_POST) {
      setError(`Max ${MAX_FILES_PER_POST} files per post`);
      return;
    }
    setError(null);
    setFiles((prev) => [...prev, ...incoming]);
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  function toggleLock() {
    // Each time Protect is switched on, a brand-new PIN is entered.
    setLocked((v) => !v);
    setPin("");
    setPinConfirm("");
  }

  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = Array.from(e.clipboardData.files);
    if (pasted.length > 0) {
      e.preventDefault();
      addFiles(pasted);
    }
  }

  function expiryPayload(): Expiry {
    if (expiry !== "custom") return { preset: expiry };
    return { custom: { value: customValue, unit: customUnit } };
  }

  function reset() {
    setTitle("");
    setBody("");
    setFiles([]);
    setLocked(false);
    setPin("");
    setPinConfirm("");
    setExpiry("never");
    if (fileInput.current) fileInput.current.value = "";
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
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
          putFile(created.uploads[i].url, file, (fraction) =>
            setProgress((prev) => prev.map((v, j) => (j === i ? fraction : v))),
          ),
        );
      }

      setStatus("Finishing...");
      await api(`/api/posts/${created.id}/complete`, { body: {} });

      reset();
      onPosted();
    } catch (err) {
      if (postId) {
        // Remove the half-made post so it doesn't linger.
        await api(`/api/posts/${postId}`, { method: "DELETE", body: locked ? { pin } : {} }).catch(() => {});
      }
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
      setStatus(null);
      setProgress([]);
    }
  }

  return (
    <form
      onSubmit={submit}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        addFiles(e.dataTransfer.files);
      }}
      className={`space-y-3 rounded-2xl border bg-white p-4 shadow-sm transition dark:bg-zinc-900 ${
        dragOver
          ? "border-blue-500 ring-2 ring-blue-500/30"
          : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={MAX_TITLE}
        placeholder="Title (optional)"
        disabled={busy}
        className={`${field} font-medium`}
      />

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onPaste={onPaste}
        rows={3}
        maxLength={MAX_BODY}
        placeholder="What's on your mind? Paste text or a link, or drop files here..."
        disabled={busy}
        className={field}
      />

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${i}`}
              className="flex items-center gap-2 rounded-lg bg-zinc-100 px-3 py-2 text-sm dark:bg-zinc-800"
            >
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="shrink-0 text-xs text-zinc-500">{formatBytes(f.size)}</span>
              {busy ? (
                <span className="w-12 shrink-0 text-right text-xs tabular-nums">
                  {Math.round((progress[i] ?? 0) * 100)}%
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => removeFile(i)}
                  aria-label={`Remove ${f.name}`}
                  className="shrink-0 px-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => fileInput.current?.click()} disabled={busy} className={chip}>
          📎 Add files
        </button>
        <button
          type="button"
          onClick={toggleRecord}
          disabled={busy}
          className={`${chip} ${recording ? "border-red-500 bg-red-600 text-white hover:bg-red-700" : ""}`}
        >
          {recording ? `⏹ Stop (${Math.floor(recordSec / 60)}:${String(recordSec % 60).padStart(2, "0")})` : "🎤 Record"}
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept="*/*"
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <select
          value={expiry}
          onChange={(e) => setExpiry(e.target.value as ExpiryChoice)}
          disabled={busy}
          aria-label="Expires"
          className={chip}
        >
          <option value="never">Never expires</option>
          <option value="1h">1 hour</option>
          <option value="1d">1 day</option>
          <option value="3d">3 days</option>
          <option value="7d">7 days</option>
          <option value="custom">Custom…</option>
        </select>

        {expiry === "custom" && (
          <span className="flex items-center gap-1">
            <input
              type="number"
              min={1}
              value={customValue}
              onChange={(e) => setCustomValue(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
              disabled={busy}
              aria-label="Custom expiry amount"
              className="w-20 rounded-full border border-zinc-200 bg-transparent px-3 py-1.5 text-xs dark:border-zinc-700"
            />
            <select
              value={customUnit}
              onChange={(e) => setCustomUnit(e.target.value as Unit)}
              disabled={busy}
              aria-label="Custom expiry unit"
              className={chip}
            >
              <option value="minutes">minutes</option>
              <option value="hours">hours</option>
              <option value="days">days</option>
            </select>
          </span>
        )}

        <button
          type="button"
          aria-pressed={locked}
          onClick={toggleLock}
          disabled={busy}
          className={`${chip} ${locked ? "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200" : ""}`}
        >
          🔒 Protect {locked ? "on" : "off"}
        </button>
      </div>

      {locked && (
        <div className="grid grid-cols-2 gap-2">
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Set PIN"
            autoComplete="new-password"
            disabled={busy}
            className={field}
          />
          <input
            type="password"
            value={pinConfirm}
            onChange={(e) => setPinConfirm(e.target.value)}
            placeholder="Confirm PIN"
            autoComplete="new-password"
            disabled={busy}
            className={field}
          />
        </div>
      )}

      {status && <p className="text-xs text-zinc-500">{status}</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-xl bg-zinc-900 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        {busy ? "Dropping..." : "Drop it"}
      </button>
    </form>
  );
}
