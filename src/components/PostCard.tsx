"use client";

import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/client";
import { formatBytes, timeAgo, timeLeft } from "@/lib/format";
import type { FileItem, Post } from "@/lib/types";

type Props = {
  index: number;
  post: Post;
  token?: string;
  onUnlock: (post: Post, token: string) => void;
  onAuthLost: () => void;
  onChanged: () => void;
};

const BORDER_COLORS = [
  "border-red-500 dark:border-red-500",
  "border-blue-500 dark:border-blue-500",
  "border-green-500 dark:border-green-500",
];

const btn =
  "rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

// Shows http(s) links inside text as clickable anchors.
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"']+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-blue-600 underline dark:text-blue-400"
          >
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function FileTile({ file, onCopy }: { file: FileItem; onCopy: (text: string) => void }) {
  const isImage = file.mime.startsWith("image/");
  const isVideo = file.mime.startsWith("video/");
  const isAudio = file.mime.startsWith("audio/");
  const downloadHref = `${file.href}${file.href.includes("?") ? "&" : "?"}dl=1`;

  return (
    <div className="rounded-xl border border-zinc-200 p-2 dark:border-zinc-800">
      {isImage && (
        <img src={file.href} alt={file.name} loading="lazy" className="max-h-96 w-full rounded-lg object-contain" />
      )}
      {isVideo && <video src={file.href} controls preload="metadata" className="w-full rounded-lg" />}
      {isAudio && <audio src={file.href} controls className="w-full" />}
      <div className="mt-2 flex items-baseline gap-2 text-sm">
        <span className="min-w-0 truncate font-medium">{file.name}</span>
        <span className="shrink-0 text-xs text-zinc-500">{formatBytes(file.size)}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <a href={file.href} target="_blank" rel="noopener noreferrer" className={btn}>
          Open
        </a>
        <a href={downloadHref} className={btn}>
          Download
        </a>
        <button
          type="button"
          onClick={() => onCopy(new URL(file.href, window.location.origin).toString())}
          className={btn}
        >
          Copy link
        </button>
      </div>
    </div>
  );
}

export default function PostCard({ index, post, token, onUnlock, onAuthLost, onChanged }: Props) {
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

  function flash(label: string) {
    setCopied(label);
    setTimeout(() => setCopied(null), 1500);
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      flash(label);
    } catch {
      setError("Could not copy. Select the text and copy it manually.");
    }
  }

  function failure(e: unknown) {
    if (e instanceof ApiError && e.status === 401 && post.locked) {
      onAuthLost();
      setError("Session expired. Enter the PIN again.");
      return;
    }
    setError(e instanceof Error ? e.message : "Something went wrong");
  }

  async function unlock(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ post: Post; token: string }>(`/api/posts/${post.id}/unlock`, { body: { pin } });
      setPin("");
      onUnlock(res.post, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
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
    } catch (err) {
      failure(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("Delete this post and its files?")) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/posts/${post.id}`, { method: "DELETE", body: authPayload });
      onChanged();
    } catch (err) {
      failure(err);
    } finally {
      setBusy(false);
    }
  }

  function startEdit() {
    setDraftTitle(post.title);
    setDraftBody(post.body ?? "");
    setError(null);
    setEditing(true);
  }

  const borderClass = BORDER_COLORS[index % BORDER_COLORS.length];

  return (
    <article
      className={`my-3 rounded-2xl border-2 bg-white p-5 shadow-sm dark:bg-zinc-900 ${borderClass}`}
    >
      <header className="min-w-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 flex-1 truncate font-semibold">
            {post.locked && <span className="mr-1" aria-label="Protected">🔒</span>}
            {post.title}
          </h2>
          <button
            type="button"
            onClick={() => copy(post.title, "Title copied")}
            className="shrink-0 rounded-md border border-zinc-200 px-2 py-0.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {copied === "Title copied" ? "Copied ✓" : "Copy"}
          </button>
        </div>
        <p className="text-xs text-zinc-500">
          {timeAgo(post.createdAt)}
          {post.editedAt ? " · edited" : ""}
          {" · "}
          {post.expiresAt ? `expires in ${timeLeft(post.expiresAt)}` : "never expires"}
        </p>
      </header>

      {hidden ? (
        <form onSubmit={unlock} className="mt-3 flex gap-2">
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter PIN"
            autoComplete="off"
            disabled={busy}
            className="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-zinc-400 dark:border-zinc-700"
          />
          <button
            type="submit"
            disabled={busy || !pin}
            className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            Unlock
          </button>
        </form>
      ) : editing ? (
        <div className="mt-3 space-y-2">
          <input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            maxLength={120}
            disabled={busy}
            className="w-full rounded-xl border border-zinc-200 bg-transparent px-3 py-2 text-sm font-medium outline-none focus:border-zinc-400 dark:border-zinc-700"
          />
          <textarea
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
            rows={4}
            disabled={busy}
            className="w-full rounded-xl border border-zinc-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-zinc-400 dark:border-zinc-700"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError(null);
              }}
              disabled={busy}
              className={btn}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {post.body && (
            <p className="whitespace-pre-wrap break-words text-sm">
              <Linkified text={post.body} />
            </p>
          )}

          {post.link && (
            <a
              href={post.link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex gap-3 rounded-xl border border-zinc-200 p-3 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50"
            >
              {post.link.image && (
                <img
                  src={post.link.image}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="h-16 w-24 shrink-0 rounded-lg object-cover"
                />
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{post.link.title ?? post.link.url}</div>
                <div className="truncate text-xs text-zinc-500">{post.link.host}</div>
              </div>
            </a>
          )}

          {post.files?.map((f) => (
            <FileTile key={f.id} file={f} onCopy={(text) => copy(text, "Link copied")} />
          ))}
        </div>
      )}

      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}

      {!hidden && !editing && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {copyText && (
            <button type="button" onClick={() => copy(copyText, "Copied")} className={btn}>
              {copied === "Copied" ? "Copied ✓" : "Copy"}
            </button>
          )}
          {copied === "Link copied" && <span className="text-xs text-green-600 dark:text-green-400">Link copied ✓</span>}
          <button type="button" onClick={startEdit} disabled={busy} className={btn}>
            Edit
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className={`${btn} text-red-600 dark:text-red-400`}
          >
            Delete
          </button>
        </div>
      )}
    </article>
  );
}
