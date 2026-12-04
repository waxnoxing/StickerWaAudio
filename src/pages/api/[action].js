import { randomUUID } from "node:crypto";
import { convert } from "../../server/media.mjs";
import { fetchTikTokVideo } from "../../server/tiktok.mjs";
import { connect, disconnect, send } from "../../server/whatsapp.mjs";

import { authStore, sessionKey } from "../../server/auth-store.mjs";

export const prerender = false;
const sessions = (globalThis[Symbol.for("wa-studio.sessions")] ??= new Map());
let activeConversions = 0;
const limit = 32 * 1024 * 1024;
const cookie = "wa-studio";
const reply = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const cleanup = setInterval(() => {
  for (const [id, s] of sessions) {
    if (!s.busy && Date.now() - s.touched > 30 * 60_000) {
      s.media = null;
      s.tiktok = null;
      if (s.auth?.creds.me?.id) continue;
      sessions.delete(id);
      disconnect(s).catch(() => {});
    }
  }
}, 60_000).unref();
if (import.meta.hot) import.meta.hot.dispose(() => clearInterval(cleanup));

export async function GET({ request, cookies, params, url }) {
  if (params.action !== "tiktok") return reply({ error: "Aksi tidak dikenal." }, 404);
  const token = cookies.get(cookie)?.value;
  const key = token && sessionKey(token);
  const s = sessions.get(key);
  const id = url.searchParams.get("id");
  if (!s || !s.tiktok || !id || id !== s.tiktok.id) {
    return reply({ error: "Preview TikTok tidak ditemukan." }, 404);
  }
  s.touched = Date.now();
  const buf = s.tiktok.buffer;
  const range = request.headers.get("range");
  const baseHeaders = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
  };
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      return new Response(null, {
        status: 416,
        headers: { ...baseHeaders, "Content-Range": `bytes */${buf.length}` },
      });
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), buf.length - 1) : buf.length - 1;
    if (start > end || start >= buf.length) {
      return new Response(null, {
        status: 416,
        headers: { ...baseHeaders, "Content-Range": `bytes */${buf.length}` },
      });
    }
    return new Response(buf.subarray(start, end + 1), {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${buf.length}`,
        "Content-Length": String(end - start + 1),
      },
    });
  }
  return new Response(buf, {
    status: 200,
    headers: { ...baseHeaders, "Content-Length": String(buf.length) },
  });
}

export async function POST({ request, cookies, params, url }) {
  if (
    request.headers.get("origin") !== url.origin ||
    request.headers.get("x-sticker-studio") !== "1"
  )
    return reply({ error: "Asal permintaan tidak valid." }, 403);
  const action = params.action;
  let token = cookies.get(cookie)?.value;
  let key = token && sessionKey(token);
  let s = sessions.get(key);
  if (action === "init" && !s) {
    if (sessions.size >= 100) return reply({ error: "Server sibuk." }, 503);
    const resume = key && authStore().linked(key);
    if (!resume) {
      token = randomUUID();
      key = sessionKey(token);
    }
    s = {
      key,
      status: "disconnected",
      attempt: 0,
      progress: 0,
      touched: Date.now(),
    };
    sessions.set(key, s);
    if (resume) await connect(s);
  }
  if (action === "init" && s) {
    cookies.set(cookie, token, {
      maxAge: 400 * 24 * 3600,
      path: "/api",
      httpOnly: true,
      sameSite: "strict",
      secure: url.protocol === "https:",
    });
  }
  if (!s) return reply({ error: "Sesi berakhir. Muat ulang halaman." }, 401);
  if (action !== "status") s.touched = Date.now();
  if (action === "status" || action === "init")
    return reply({
      status: s.status,
      qr: s.qr,
      errorText: s.error,
      progress: s.progress,
    });
  if (s.busy) return reply({ error: "Tunggu proses sebelumnya selesai." }, 409);
  s.busy = true;
  try {
    if (action === "connect") {
      s.attempt = 0;
      await connect(s);
    } else if (action === "disconnect") await disconnect(s);
    else if (action === "tiktok") {
      if (Number(request.headers.get("content-length")) > 2048)
        return reply({ error: "Permintaan terlalu besar." }, 413);
      const { url: rawUrl } = await request.json();
      const video = await fetchTikTokVideo(rawUrl);
      s.tiktok = { id: randomUUID(), ...video };
      return reply({
        id: s.tiktok.id,
        title: s.tiktok.title,
        duration: s.tiktok.duration,
        size: s.tiktok.buffer.length,
      });
    } else if (action === "convert") {
      const size = Number(request.headers.get("content-length"));
      if (!(size > 0 && size <= limit))
        return reply({ error: "Ukuran unggahan maksimum 32 MiB." }, 413);
      if (activeConversions >= 3)
        return reply(
          { error: "Server sedang mengonversi media lain. Coba lagi." },
          429,
        );
      activeConversions++;
      s.progress = 5;
      try {
        const form = await request.formData();
        const tiktokId = form.get("tiktokId");
        if (tiktokId) {
          if (!s.tiktok || tiktokId !== s.tiktok.id)
            return reply(
              { error: "Video TikTok sudah kedaluwarsa. Muat ulang link." },
              400,
            );
          form.set(
            "visual",
            new File([s.tiktok.buffer], "tiktok.mp4", { type: "video/mp4" }),
          );
        }
        const result = await convert(form, (p) => {
          s.progress = p;
        });
        s.media = result;
        s.mediaId = randomUUID();
        return reply({
          id: s.mediaId,
          visual: result.webpBuffer.toString("base64"),
          audio: result.audioBuffer.toString("base64"),
        });
      } finally {
        activeConversions--;
        s.progress = 0;
      }
    } else if (action === "send") {
      if (Number(request.headers.get("content-length")) > 1024)
        return reply({ error: "Permintaan terlalu besar." }, 413);
      const { phone, id } = await request.json();
      return reply({ messageId: await send(s, phone, id) });
    } else return reply({ error: "Aksi tidak dikenal." }, 404);
    return reply({ status: s.status });
  } catch (error) {
    return reply(
      { error: error instanceof Error ? error.message : "Proses gagal." },
      400,
    );
  } finally {
    s.busy = false;
  }
}
