const MAX_TIKTOK_BYTES = 32 * 1024 * 1024;
const TIKTOK_HOST_RE = /^(?:[a-z0-9-]+\.)?tiktok\.com$/i;

export function validateTikTokUrl(raw) {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) throw Error("Masukkan link TikTok terlebih dahulu.");
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw Error("Format link TikTok tidak valid.");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw Error("Link TikTok harus menggunakan http atau https.");
  }
  if (!TIKTOK_HOST_RE.test(parsed.hostname)) {
    throw Error(
      "Gunakan link dari tiktok.com (contoh: https://www.tiktok.com/... atau https://vt.tiktok.com/...).",
    );
  }
  return parsed.toString();
}

export function isSafePublicHttpUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (!["https:", "http:"].includes(parsed.protocol)) return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^(fc|fd)[0-9a-f]{2}:/i.test(host)
  ) {
    return false;
  }
  return true;
}

async function readBufferWithLimit(response, maxBytes) {
  const headerLen = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(headerLen) && headerLen > maxBytes) {
    throw Error("Ukuran video TikTok melebihi batas 32 MiB.");
  }
  if (!response.body?.getReader) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) throw Error("Ukuran video TikTok melebihi batas 32 MiB.");
    return buf;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw Error("Ukuran video TikTok melebihi batas 32 MiB.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks, total);
}

export async function fetchTikTokVideo(
  rawUrl,
  { fetchImpl = fetch, maxBytes = MAX_TIKTOK_BYTES } = {},
) {
  const validUrl = validateTikTokUrl(rawUrl);
  const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(validUrl)}`;
  let metaRes;
  try {
    metaRes = await fetchImpl(apiUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw Error("Gagal menghubungi layanan pengambil video TikTok. Coba lagi.");
  }
  if (!metaRes.ok) {
    throw Error("Layanan TikTok sedang sibuk. Coba beberapa saat lagi.");
  }
  const payload = await metaRes.json().catch(() => null);
  const data = payload?.data;
  if (!payload || payload.code !== 0 || !data) {
    throw Error(
      "Video TikTok tidak ditemukan. Pastikan akun tidak privat dan link benar.",
    );
  }
  if (Array.isArray(data.images) && data.images.length > 0 && !data.play) {
    throw Error("Link TikTok ini berupa slide foto, bukan video.");
  }
  const mediaRaw = data.play || data.wmplay;
  if (typeof mediaRaw !== "string" || !mediaRaw.trim()) {
    throw Error("Video TikTok tidak memiliki file media yang dapat diunduh.");
  }
  const mediaUrl = mediaRaw.startsWith("/")
    ? `https://www.tikwm.com${mediaRaw}`
    : mediaRaw;
  if (!isSafePublicHttpUrl(mediaUrl)) {
    throw Error("Sumber video TikTok tidak valid.");
  }
  if (Number(data.size) > maxBytes) {
    throw Error("Ukuran video TikTok melebihi batas 32 MiB.");
  }

  let videoRes;
  try {
    videoRes = await fetchImpl(mediaUrl, {
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw Error("Gagal mengunduh video TikTok. Periksa koneksi dan coba lagi.");
  }
  if (!videoRes.ok) {
    throw Error("Video TikTok gagal diunduh dari server sumber.");
  }
  const buffer = await readBufferWithLimit(videoRes, maxBytes);
  if (buffer.length < 1024) {
    throw Error("File video TikTok kosong atau rusak.");
  }
  return {
    buffer,
    title: String(data.title || "").trim() || "tiktok-video",
    duration: Number(data.duration) || 0,
  };
}
