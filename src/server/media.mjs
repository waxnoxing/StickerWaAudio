import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import {
  buildWhatsAppStickerMeta,
  injectWhatsAppExif,
  parseWebpInfo,
  readWebpChunks,
} from "wa-sound-sticker/webp";

const run = promisify(execFile);
const demux = {
  mp4: "mov",
  mov: "mov",
  webm: "matroska",
  mkv: "matroska",
  gif: "gif",
  png: "png_pipe",
  jpg: "jpeg_pipe",
  jpeg: "jpeg_pipe",
  webp: "webp_pipe",
  ogg: "ogg",
  wav: "wav",
  mp3: "mp3",
  m4a: "mov",
};

function source(file, allowed) {
  const ext = file instanceof File && extname(file.name).slice(1).toLowerCase();
  if (!ext || !allowed.includes(ext) || !file.size)
    throw Error("File kosong atau format tidak didukung.");
  return ext;
}

async function encode(args) {
  try {
    await run("ffmpeg", ["-nostdin", "-v", "error", "-y", ...args], {
      timeout: 60000,
      windowsHide: true,
    });
  } catch (err) {
    if (err.code === "ENOENT") throw Error("FFmpeg belum tersedia di server.");
    throw Error(
      "FFmpeg gagal membaca atau mengonversi media. Periksa format, trek audio, dan rentang potong.",
    );
  }
}

export async function convert(form, progress = () => {}) {
  const video = form.get("mode") === "video";
  const visual = form.get("visual");
  const sound = form.get("audio");
  const ext = source(
    visual,
    video
      ? ["mp4", "mov", "webm", "mkv"]
      : ["png", "jpg", "jpeg", "gif", "webp"],
  );
  const audioExt = sound ? source(sound, ["mp3", "wav", "ogg", "m4a"]) : ext;
  if (!video && !sound) throw Error("Pilih file audio.");
  const start = Number(form.get("start")),
    duration = Number(form.get("duration"));
  const audioStart =
    video && sound ? Number(form.get("audioStart") ?? 0) : start;
  const volume = Number(form.get("volume")),
    fps = Number(form.get("fps")),
    fit = form.get("fit");
  if (!(
    audioStart >= 0 &&
    Number.isFinite(audioStart) &&
    start >= 0 &&
    Number.isFinite(start) &&
    duration > 0 &&
    duration <= 10 &&
    volume > 0 &&
    volume <= 2 &&
    [10, 12, 15].includes(fps) &&
    ["cover", "contain"].includes(fit)
  ))
    throw Error("Pengaturan konversi tidak valid.");
  const dir = await mkdtemp(join(tmpdir(), "wa-media-"));
  try {
    const input = join(dir, "visual"),
      audio = sound ? join(dir, "audio") : input;
    const visualBytes = Buffer.from(await visual.arrayBuffer());
    await writeFile(input, visualBytes);
    if (sound) await writeFile(audio, Buffer.from(await sound.arrayBuffer()));
    const out = join(dir, "sound.ogg");
    progress(20);
    const local = ["-protocol_whitelist", "file"];
    await encode([
      ...local,
      "-f",
      demux[audioExt],
      "-ss",
      String(audioStart),
      "-i",
      audio,
      "-t",
      String(duration),
      "-vn",
      "-map",
      "0:a:0",
      "-af",
      `volume=${volume}`,
      "-c:a",
      "libopus",
      "-ar",
      "48000",
      "-ac",
      "1",
      "-b:a",
      "32k",
      out,
    ]);
    const audioBuffer = await readFile(out);
    const { stdout } = await run(
      "ffprobe",
      ["-v", "error", "-show_streams", "-show_format", "-of", "json", out],
      { timeout: 10000, windowsHide: true },
    );
    const probe = JSON.parse(stdout);
    const stream = probe.streams[0];
    const seconds = Math.min(duration, Number(probe.format.duration) - 0.0065);
    if (!(
      seconds > 0 &&
      audioBuffer.length <= 950000 &&
      stream?.codec_name === "opus" &&
      stream.channels === 1 &&
      Number(stream.sample_rate) === 48000
    ))
      throw Error("Hasil audio tidak valid.");
    const soundSha256 = createHash("sha256")
      .update(audioBuffer)
      .digest("base64");
    const meta = buildWhatsAppStickerMeta({
      packName: "Sticker WA Audio",
      publisher: "Sticker Studio",
      soundSha256,
    });
    const ratio =
      fit === "cover"
        ? "increase,crop=512:512"
        : "decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black@0";
    const filter = `fps=${fps},format=rgba,scale=512:512:force_original_aspect_ratio=${ratio},setsar=1,format=yuva420p`;
    let visualArgs = [
      ...local,
      "-f",
      demux[ext],
      ...(video
        ? ["-ss", String(start)]
        : ext === "gif"
          ? ["-stream_loop", "-1", "-ignore_loop", "1"]
          : []),
      "-i",
      input,
    ];
    let still = !video && ext !== "gif";
    if (ext === "webp") {
      const info = await sharp(visualBytes, { animated: true }).metadata();
      if ((info.pages ?? 1) > 1) {
        still = false;
        const ends = [];
        let cycle = 0;
        for (const delay of info.delay)
          ends.push((cycle += Math.max(10, delay)));
        const frames = Math.ceil(seconds * fps);
        let previous = -1,
          png;
        for (let i = 0; i < frames; i++) {
          const time = ((i * 1000) / fps) % cycle;
          const page = ends.findIndex((end) => time < end);
          if (page !== previous)
            png = await sharp(visualBytes, { page })
              .resize(512, 512, { fit, background: "#00000000" })
              .png()
              .toBuffer();
          previous = page;
          await writeFile(join(dir, `frame-${i}.png`), png);
        }
        visualArgs = [
          ...local,
          "-framerate",
          String(fps),
          "-i",
          join(dir, "frame-%d.png"),
        ];
      }
    }
    const path = join(dir, "sticker.webp");
    for (const [index, quality] of [75, 55, 35, 18].entries()) {
      progress(45 + index * 12);
      let raw;
      if (still) {
        raw = await sharp(visualBytes)
          .rotate()
          .resize(512, 512, { fit, background: "#00000000" })
          .webp({ quality })
          .toBuffer();
      } else {
        await encode([
          ...visualArgs,
          "-t",
          String(seconds),
          "-an",
          "-map",
          "0:v:0",
          "-vf",
          filter,
          "-c:v",
          "libwebp_anim",
          "-loop",
          "0",
          "-q:v",
          String(quality),
          path,
        ]);
        raw = await readFile(path);
      }
      const webpBuffer = injectWhatsAppExif(raw, meta, {
        forceAnimatedDurationMs: seconds * 1000,
      });
      if (webpBuffer.length > 950000) continue;
      const info = parseWebpInfo(webpBuffer);
      const frames = readWebpChunks(webpBuffer).filter(
        (c) => c.fourcc === "ANMF",
      );
      const visualMs = frames.reduce(
        (sum, c) => sum + c.data.readUIntLE(12, 3),
        0,
      );
      if (
        !info.isAnimated ||
        info.width !== 512 ||
        info.height !== 512 ||
        info.exifMeta?.["sound-sha256"] !== soundSha256 ||
        Math.abs(visualMs - seconds * 1000) > 160
      )
        throw Error(
          "Durasi atau metadata visual tidak sesuai dengan audio. Coba potong klip lebih pendek.",
        );
      return {
        webpBuffer,
        audioBuffer,
        audioSeconds: Math.max(1, Math.round(seconds)),
        soundSha256,
      };
    }
    throw Error("Visual melebihi 950 KB. Kurangi durasi atau FPS.");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
