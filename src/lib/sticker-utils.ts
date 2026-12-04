export type FitMode = "cover" | "contain";

export interface TrimRange {
  start: number;
  duration: number;
}

export const MAX_STICKER_DURATION = 10;
export const STICKER_SIZE = 512;

export function clampTrimRange(start: number, end: number, mediaDuration: number): TrimRange {
  const safeDuration =
    Number.isFinite(mediaDuration) && mediaDuration > 0 ? mediaDuration : MAX_STICKER_DURATION;
  const clampedStart = Math.max(0, Math.min(start, Math.max(0, safeDuration - 0.5)));
  const rawLen = Math.max(0.5, end - clampedStart);
  const clampedLen = Math.min(
    rawLen,
    MAX_STICKER_DURATION,
    Math.max(0.5, safeDuration - clampedStart)
  );
  return {
    start: Number(clampedStart.toFixed(2)),
    duration: Number(clampedLen.toFixed(2)),
  };
}

export function updateTrimBounds(
  current: [number, number],
  edge: "start" | "end",
  rawValue: number,
  mediaDuration: number
): [number, number] {
  const maxDur =
    Number.isFinite(mediaDuration) && mediaDuration > 0 ? mediaDuration : MAX_STICKER_DURATION;
  const value = Number.isFinite(rawValue) ? rawValue : 0;
  let [start, end] = current;

  if (edge === "start") {
    start = Math.max(0, Math.min(value, Math.max(0, maxDur - 0.5)));
    if (end - start < 0.5) end = Math.min(maxDur, start + 0.5);
    if (end - start > MAX_STICKER_DURATION) end = start + MAX_STICKER_DURATION;
  } else {
    end = Math.min(maxDur, Math.max(value, Math.min(maxDur, 0.5)));
    if (end - start < 0.5) start = Math.max(0, end - 0.5);
    if (end - start > MAX_STICKER_DURATION) start = end - MAX_STICKER_DURATION;
  }

  return [Number(start.toFixed(1)), Number(end.toFixed(1))];
}

export function buildSquareVideoFilter(fit: FitMode, forWebp: boolean, fps?: number): string {
  const fpsPrefix = fps ? `fps=${fps},` : "";
  if (fit === "cover") {
    const pixelFmt = forWebp ? "format=yuva420p" : "format=yuv420p";
    return `${fpsPrefix}scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=increase,crop=${STICKER_SIZE}:${STICKER_SIZE},setsar=1,${pixelFmt}`;
  }
  const padColor = forWebp ? "0x00000000" : "black";
  const pixelFmt = forWebp ? "format=yuva420p" : "format=yuv420p";
  return `${fpsPrefix}scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=decrease,pad=${STICKER_SIZE}:${STICKER_SIZE}:(ow-iw)/2:(oh-ih)/2:color=${padColor},setsar=1,${pixelFmt}`;
}

export function sanitizeBaseName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^/.]+$/, "");
  const cleaned = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "sticker-wa";
}

export function getFileExtension(fileName: string, fallback: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(fileName);
  return match ? match[1].toLowerCase() : fallback;
}

export function normalizeWhatsAppPhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppShareUrl(phone: string, text: string): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const params = new URLSearchParams();
  if (text.trim()) params.set("text", text.trim());
  const query = params.toString();

  if (normalized) {
    return query ? `https://wa.me/${normalized}?${query}` : `https://wa.me/${normalized}`;
  }
  return query
    ? `https://api.whatsapp.com/send?${query}`
    : "https://api.whatsapp.com/send";
}

export function formatErrorMessage(err: unknown, fallback = "Terjadi kesalahan saat mengonversi media."): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  if (err && typeof err === "object") {
    const maybeMsg = (err as { message?: unknown }).message;
    if (typeof maybeMsg === "string" && maybeMsg.trim()) return maybeMsg;
    try {
      const json = JSON.stringify(err);
      if (json && json !== "{}") return json;
    } catch {
      // Ignore non-serializable objects
    }
  }
  return fallback;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatSeconds(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, "0");
  return `${mins}:${rem}`;
}
