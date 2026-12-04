import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
} from "@whiskeysockets/baileys";
import QRCode from "qrcode";
import { sendSoundSticker } from "wa-sound-sticker/sender";

import { authStore } from "./auth-store.mjs";

let versionCache;

export async function connect(s) {
  if (s.sock || s.opening) return;
  s.opening = true;
  try {
    clearTimeout(s.retry);
    s.auth ??= authStore().load(s.key);
    s.status = "connecting";
    s.error = "";
    const auth = s.auth;
    try {
      if (!versionCache || Date.now() >= versionCache.expires) {
        const { version, isLatest } = await fetchLatestBaileysVersion();
        versionCache = {
          version,
          expires: Date.now() + (isLatest ? 3600000 : 10000),
        };
      }
      if (auth !== s.auth) return;
    } catch {
      s.status = "disconnected";
      throw Error("Gagal memuat versi protokol WhatsApp.");
    }
    const sock = makeWASocket({
      version: versionCache.version,
      auth: s.auth,
      browser: Browsers.ubuntu("Chrome"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    s.sock = sock;
    sock.ev.on("creds.update", (update) => {
      if (s.sock === sock) {
        Object.assign(s.auth.creds, update);
        authStore().save(s.key, s.auth.creds);
      }
    });
    sock.ev.on(
      "connection.update",
      async ({ connection, qr, lastDisconnect }) => {
        if (s.sock !== sock) return;
        if (qr) {
          try {
            const image = await QRCode.toDataURL(qr);
            if (s.sock === sock && s.status === "connecting") s.qr = image;
          } catch {
            s.error = "Gagal menampilkan kode QR.";
          }
        }
        if (connection === "open") {
          s.status = "connected";
          s.qr = null;
          s.attempt = 0;
        }
        if (connection === "close") {
          s.sock = null;
          s.qr = null;
          if (
            lastDisconnect?.error?.output?.statusCode !==
              DisconnectReason.loggedOut &&
            (++s.attempt <= 3 || s.auth.creds.me?.id)
          ) {
            s.status = "connecting";
            s.retry = setTimeout(
              () =>
                connect(s).catch(() => {
                  s.status = "disconnected";
                  s.error = "Gagal menyambung kembali.";
                }),
              Math.min(30000, 1000 * s.attempt),
            );
          } else {
            authStore().clear(s.key);
            s.auth = null;
            s.status = "disconnected";
            s.error =
              "Koneksi berakhir. Hubungkan kembali untuk mendapatkan QR baru.";
          }
        }
      },
    );
  } finally {
    s.opening = false;
  }
}

export async function disconnect(s) {
  clearTimeout(s.retry);
  const sock = s.sock;
  s.sock = null;
  authStore().clear(s.key);
  s.auth = null;
  s.status = "disconnected";
  s.qr = null;
  s.error = "";
  try {
    if (sock?.user) await sock.logout();
  } finally {
    sock?.end();
  }
}

export async function send(s, phone, id) {
  if (s.status !== "connected" || !s.sock)
    throw Error("Hubungkan WhatsApp terlebih dahulu.");
  if (!s.media || id !== s.mediaId)
    throw Error("Hasil telah berubah. Buat ulang stiker.");
  if (!/^[1-9]\d{6,14}$/.test(phone)) throw Error("Nomor tujuan tidak valid.");
  const dest = await s.sock.onWhatsApp(phone);
  if (!dest?.[0]?.exists)
    throw Error("Nomor tujuan tidak terdaftar di WhatsApp.");
  const result = await sendSoundSticker(s.sock, dest[0].jid, s.media);
  if (!result.hasAudio || !result.messageId)
    throw Error("Relay belum terkonfirmasi.");
  return result.messageId;
}
