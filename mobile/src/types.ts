// Same shapes the website API returns. Keep in sync with src/lib/types.ts in the web app.

export type ExpiryPreset = "never" | "1h" | "1d" | "3d" | "7d";

export type Expiry =
  | { preset: ExpiryPreset }
  | { custom: { value: number; unit: "minutes" | "hours" | "days" } };

export type FileItem = {
  id: string;
  name: string;
  mime: string;
  size: number;
  href: string; // relative path, e.g. /api/files/<id>?t=<token>
};

export type LinkItem = {
  url: string;
  title: string | null;
  image: string | null;
  host: string;
};

export type Post = {
  id: string;
  title: string;
  locked: boolean;
  createdAt: string;
  editedAt: string | null;
  expiresAt: string | null;
  body?: string | null;
  link?: LinkItem | null;
  files?: FileItem[];
};
