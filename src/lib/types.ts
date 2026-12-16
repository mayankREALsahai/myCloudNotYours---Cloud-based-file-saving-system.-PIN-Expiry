export type ExpiryPreset = "never" | "1h" | "1d" | "3d" | "7d";

export type Expiry =
  | { preset: ExpiryPreset }
  | { custom: { value: number; unit: "minutes" | "hours" | "days" } };

export type FileItem = {
  id: string;
  name: string;
  mime: string;
  size: number;
  href: string; // goes through /api/files, which checks the PIN token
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
  // Only present when the post is unlocked (or not protected):
  body?: string | null;
  link?: LinkItem | null;
  files?: FileItem[];
};
