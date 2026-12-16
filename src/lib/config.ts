// Shared between server and browser. Keep this file free of server-only imports.

export const BUCKET = "drops";
export const MAX_FILE_BYTES = 50 * 1024 * 1024; // Supabase free-tier per-file cap
export const MAX_FILES_PER_POST = 20;
export const MAX_TITLE = 120;
export const MAX_BODY = 20_000;
export const MAX_PIN = 64;
export const MAX_EXPIRY_DAYS = 365;

export const TOKEN_TTL_SECONDS = 2 * 60 * 60; // how long an unlocked post stays unlocked
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MS = 5 * 60 * 1000;
