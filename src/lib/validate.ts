import { MAX_BODY, MAX_FILE_BYTES, MAX_FILES_PER_POST, MAX_PIN, MAX_TITLE } from "./config";
import { HttpError } from "./http";
import type { Expiry } from "./types";

// Server-only. Checks request bodies before anything touches the database.

export type Auth = { pin?: string; token?: string };

export type CreateInput = {
  title: string;
  body: string | null;
  pin: string | null;
  expiry: Expiry | undefined;
  files: { name: string; size: number; type: string }[];
};

export type EditInput = { title?: string; body?: string | null };

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const value = await req.json();
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function readText(value: unknown, max: number, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new HttpError(400, `${field} must be text`);
  if (value.length > max) throw new HttpError(400, `${field} is too long (max ${max})`);
  return value;
}

export function parseAuth(b: Record<string, unknown>): Auth {
  return {
    pin: readText(b.pin, MAX_PIN, "PIN"),
    token: readText(b.token, 500, "Token"),
  };
}

export function sanitizeName(name: string): string {
  const cleaned = name
    .replace(/[^\w.\- ()]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120)
    .trim();
  return cleaned || "file";
}

export function parseCreate(b: Record<string, unknown>): CreateInput {
  const title = (readText(b.title, MAX_TITLE, "Title") ?? "").trim();
  if (!title) throw new HttpError(400, "Title is required");

  const body = (readText(b.body, MAX_BODY, "Text") ?? "").trim() || null;

  const locked = b.locked === true;
  const pin = readText(b.pin, MAX_PIN, "PIN") ?? "";
  if (locked && pin.length === 0) throw new HttpError(400, "Set a PIN to protect this post");

  const rawFiles = Array.isArray(b.files) ? b.files : [];
  if (rawFiles.length > MAX_FILES_PER_POST) {
    throw new HttpError(400, `Max ${MAX_FILES_PER_POST} files per post`);
  }

  const files = rawFiles.map((item) => {
    const f = (item ?? {}) as Record<string, unknown>;
    const size = Number(f.size);
    if (typeof f.name !== "string" || !Number.isFinite(size) || size < 0) {
      throw new HttpError(400, "Invalid file");
    }
    if (size > MAX_FILE_BYTES) {
      throw new HttpError(413, `${f.name} is over 50 MB`);
    }
    return {
      name: sanitizeName(f.name),
      size,
      type: typeof f.type === "string" && f.type ? f.type.slice(0, 120) : "application/octet-stream",
    };
  });

  if (!body && files.length === 0) {
    throw new HttpError(400, "Add some text, a link, or a file");
  }

  return {
    title,
    body,
    pin: locked ? pin : null,
    expiry: b.expiry as Expiry | undefined,
    files,
  };
}

export function parseEdit(b: Record<string, unknown>): EditInput {
  const out: EditInput = {};
  if ("title" in b) {
    const title = (readText(b.title, MAX_TITLE, "Title") ?? "").trim();
    if (!title) throw new HttpError(400, "Title can't be empty");
    out.title = title;
  }
  if ("body" in b) {
    const body = (readText(b.body, MAX_BODY, "Text") ?? "").trim();
    out.body = body || null;
  }
  return out;
}
