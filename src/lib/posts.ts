import { randomUUID } from "crypto";
import { BUCKET, LOCKOUT_MS, MAX_FAILED_ATTEMPTS, TOKEN_TTL_SECONDS } from "./config";
import { expiryToDate } from "./expiry";
import { HttpError } from "./http";
import { fetchLinkPreview, firstUrl, hostOf } from "./linkPreview";
import { checkToken, hashPin, makeToken, verifyPin } from "./pin";
import { db } from "./supabase";
import type { Post, FileItem } from "./types";
import type { Auth, CreateInput, EditInput } from "./validate";

// Server-only data layer. Every read and write goes through here.

export type PostRow = {
  id: string;
  title: string;
  body: string | null;
  link_url: string | null;
  link_title: string | null;
  link_image: string | null;
  link_host: string | null;
  pin_hash: string | null;
  failed_attempts: number;
  locked_until: string | null;
  ready: boolean;
  expires_at: string | null;
  created_at: string;
  edited_at: string | null;
};

type FileRow = {
  id: string;
  post_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const nowIso = () => new Date().toISOString();

function isExpired(row: PostRow): boolean {
  return !!row.expires_at && new Date(row.expires_at).getTime() < Date.now();
}

async function filesFor(postIds: string[]): Promise<Map<string, FileRow[]>> {
  const map = new Map<string, FileRow[]>();
  if (postIds.length === 0) return map;
  const { data, error } = await db()
    .from("post_files")
    .select("*")
    .in("post_id", postIds)
    .order("created_at", { ascending: true });
  if (error) throw error;
  for (const f of (data ?? []) as FileRow[]) {
    const list = map.get(f.post_id) ?? [];
    list.push(f);
    map.set(f.post_id, list);
  }
  return map;
}

// Builds the object sent to the browser. Locked posts only include their
// content when `reveal` is true, which is after a PIN or token check.
function toPost(row: PostRow, files: FileRow[], reveal: boolean, token?: string): Post {
  const base: Post = {
    id: row.id,
    title: row.title,
    locked: !!row.pin_hash,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    expiresAt: row.expires_at,
  };
  if (base.locked && !reveal) return base;

  const suffix = token ? `?t=${encodeURIComponent(token)}` : "";
  return {
    ...base,
    body: row.body,
    link: row.link_url
      ? { url: row.link_url, title: row.link_title, image: row.link_image, host: row.link_host ?? "" }
      : null,
    files: files.map(
      (f): FileItem => ({
        id: f.id,
        name: f.file_name,
        mime: f.mime_type,
        size: f.size_bytes,
        href: `/api/files/${f.id}${suffix}`,
      }),
    ),
  };
}

export async function listPosts(): Promise<Post[]> {
  const { data, error } = await db()
    .from("posts")
    .select("*")
    .eq("ready", true)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  const rows = ((data ?? []) as PostRow[]).filter((r) => !isExpired(r));
  const files = await filesFor(rows.map((r) => r.id));
  return rows.map((r) => toPost(r, files.get(r.id) ?? [], false));
}

export async function getPostRow(id: string): Promise<PostRow> {
  if (!UUID_RE.test(id)) throw new HttpError(404, "Post not found");
  const { data, error } = await db().from("posts").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data || isExpired(data as PostRow)) throw new HttpError(404, "Post not found");
  return data as PostRow;
}

export async function getReadyPostRow(id: string): Promise<PostRow> {
  const row = await getPostRow(id);
  if (!row.ready) throw new HttpError(404, "Post not found");
  return row;
}

// Checks a PIN or a token. Counts wrong PINs and locks out after several.
export async function requireAuth(row: PostRow, auth: Auth): Promise<void> {
  if (!row.pin_hash) return;

  if (auth.token && checkToken(auth.token, row.id, row.pin_hash)) return;

  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    throw new HttpError(429, "Too many wrong PINs. Wait a few minutes and try again.");
  }
  if (!auth.pin) throw new HttpError(401, "PIN required");

  if (await verifyPin(auth.pin, row.pin_hash)) {
    if (row.failed_attempts || row.locked_until) {
      await db().from("posts").update({ failed_attempts: 0, locked_until: null }).eq("id", row.id);
    }
    return;
  }

  const attempts = row.failed_attempts + 1;
  const patch =
    attempts >= MAX_FAILED_ATTEMPTS
      ? { failed_attempts: 0, locked_until: new Date(Date.now() + LOCKOUT_MS).toISOString() }
      : { failed_attempts: attempts };
  await db().from("posts").update(patch).eq("id", row.id);
  throw new HttpError(401, "Wrong PIN");
}

// Full post with content, plus a fresh token for locked posts.
export async function viewPost(row: PostRow): Promise<{ post: Post; token?: string }> {
  const files = (await filesFor([row.id])).get(row.id) ?? [];
  const token = row.pin_hash ? makeToken(row.id, row.pin_hash, TOKEN_TTL_SECONDS) : undefined;
  return { post: toPost(row, files, true, token), token };
}

export async function createPost(input: CreateInput): Promise<{
  id: string;
  uploads: { fileId: string; url: string }[];
}> {
  const id = randomUUID();
  const expiresAt = expiryToDate(input.expiry); // validates expiry before any writes

  const link = firstUrl(input.body);
  const preview = link ? await fetchLinkPreview(link) : null;
  const pinHash = input.pin ? await hashPin(input.pin) : null;

  const { error } = await db().from("posts").insert({
    id,
    title: input.title,
    body: input.body,
    link_url: link,
    link_title: preview?.title ?? null,
    link_image: preview?.image ?? null,
    link_host: link ? hostOf(link) : null,
    pin_hash: pinHash,
    expires_at: expiresAt,
    ready: false,
  });
  if (error) throw error;

  const files = input.files.map((f) => {
    const fileId = randomUUID();
    return { id: fileId, name: f.name, mime: f.type, size: f.size, path: `${id}/${fileId}-${f.name}` };
  });

  if (files.length > 0) {
    const { error: fErr } = await db().from("post_files").insert(
      files.map((f) => ({
        id: f.id,
        post_id: id,
        storage_path: f.path,
        file_name: f.name,
        mime_type: f.mime,
        size_bytes: f.size,
      })),
    );
    if (fErr) {
      await removePost(id).catch(() => {});
      throw fErr;
    }
  }

  const uploads: { fileId: string; url: string }[] = [];
  for (const f of files) {
    const { data, error: sErr } = await db().storage.from(BUCKET).createSignedUploadUrl(f.path);
    if (sErr || !data) {
      await removePost(id).catch(() => {});
      throw new HttpError(500, "Could not prepare the upload");
    }
    uploads.push({ fileId: f.id, url: data.signedUrl });
  }

  return { id, uploads };
}

// Marks a post as ready once every file is actually in storage.
export async function completePost(id: string): Promise<void> {
  const row = await getPostRow(id);
  if (row.ready) return;

  const files = (await filesFor([id])).get(id) ?? [];
  const { data: objects, error } = await db().storage.from(BUCKET).list(id, { limit: 100 });
  if (error) throw error;

  const present = new Set((objects ?? []).map((o) => `${id}/${o.name}`));
  const missing = files.filter((f) => !present.has(f.storage_path));
  if (missing.length > 0) {
    throw new HttpError(400, `Upload didn't finish: ${missing.map((m) => m.file_name).join(", ")}`);
  }

  const { error: uErr } = await db().from("posts").update({ ready: true }).eq("id", id);
  if (uErr) throw uErr;
}

export async function updatePost(row: PostRow, edit: EditInput): Promise<void> {
  const patch: Record<string, unknown> = { edited_at: nowIso() };

  if (edit.title !== undefined) patch.title = edit.title;

  if (edit.body !== undefined) {
    patch.body = edit.body;
    const link = firstUrl(edit.body);
    if (link !== row.link_url) {
      const preview = link ? await fetchLinkPreview(link) : null;
      patch.link_url = link;
      patch.link_host = link ? hostOf(link) : null;
      patch.link_title = preview?.title ?? null;
      patch.link_image = preview?.image ?? null;
    }
  }

  const { error } = await db().from("posts").update(patch).eq("id", row.id);
  if (error) throw error;
}

export async function removePost(id: string): Promise<void> {
  const { data, error: fErr } = await db().from("post_files").select("storage_path").eq("post_id", id);
  if (fErr) throw fErr;
  const paths = (data ?? []).map((f) => f.storage_path as string);
  if (paths.length > 0) {
    const { error: rmErr } = await db().storage.from(BUCKET).remove(paths);
    if (rmErr) throw rmErr;
  }
  const { error } = await db().from("posts").delete().eq("id", id);
  if (error) throw error;
}

// Used by the daily cron. Removes expired posts and uploads that never finished.
export async function cleanupExpired(): Promise<number> {
  const now = nowIso();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();

  const { data: expired, error: e1 } = await db()
    .from("posts")
    .select("id")
    .lt("expires_at", now)
    .limit(500);
  const { data: stale, error: e2 } = await db()
    .from("posts")
    .select("id")
    .eq("ready", false)
    .lt("created_at", dayAgo)
    .limit(500);
  if (e1 || e2) throw e1 ?? e2;

  const ids = [...(expired ?? []), ...(stale ?? [])].map((r) => r.id as string);
  for (const id of ids) await removePost(id);
  return ids.length;
}

export async function fileForDownload(fileId: string): Promise<{ row: FileRow; post: PostRow } | null> {
  if (!UUID_RE.test(fileId)) return null;
  const { data, error } = await db().from("post_files").select("*").eq("id", fileId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const file = data as FileRow;
  const post = await getReadyPostRow(file.post_id);
  return { row: file, post };
}

export async function signedDownloadUrl(path: string, fileName: string, asDownload: boolean): Promise<string> {
  const { data, error } = await db()
    .storage.from(BUCKET)
    .createSignedUrl(path, 3600, asDownload ? { download: fileName } : undefined);
  if (error || !data) throw error ?? new Error("Could not sign URL");
  return data.signedUrl;
}
