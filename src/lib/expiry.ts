import { MAX_EXPIRY_DAYS } from "./config";
import { HttpError } from "./http";
import type { Expiry } from "./types";

// Server-only helper. Turns the expiry choice into an absolute timestamp.

const PRESET_MS: Record<string, number> = {
  "1h": 3_600_000,
  "1d": 86_400_000,
  "3d": 3 * 86_400_000,
  "7d": 7 * 86_400_000,
};

const UNIT_MS: Record<string, number> = {
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000,
};

export function expiryToDate(expiry: Expiry | undefined): string | null {
  if (!expiry) return null;
  if ("preset" in expiry) {
    if (expiry.preset === "never") return null;
    const ms = PRESET_MS[expiry.preset];
    if (!ms) throw new HttpError(400, "Invalid expiry");
    return new Date(Date.now() + ms).toISOString();
  }

  const { value, unit } = expiry.custom;
  const unitMs = UNIT_MS[unit];
  if (!unitMs || !Number.isInteger(value) || value < 1) {
    throw new HttpError(400, "Custom expiry needs a whole number of at least 1");
  }
  const ms = value * unitMs;
  if (ms > MAX_EXPIRY_DAYS * 86_400_000) {
    throw new HttpError(400, `Custom expiry can be at most ${MAX_EXPIRY_DAYS} days`);
  }
  return new Date(Date.now() + ms).toISOString();
}
