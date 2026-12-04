import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseWebpInfo, readWebpChunks } from "wa-sound-sticker/webp";
import { convert } from "./media.mjs";

test("source formats, native audio, linked metadata, animation and missing audio", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "studio-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ff = (...args) =>
    execFileSync("ffmpeg", ["-v", "error", "-y", ...args], {
      cwd: dir,
      windowsHide: true,
    });
  ff(
    "-f",
    "lavfi",
    "-i",
    "testsrc2=s=96x64:r=10",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440",
    "-t",
    "1.5",
    "clip.mp4",
  );
  for (const ext of [
    "webm",
    "gif",
    "webp",
    "png",
    "jpg",
    "mp3",
    "wav",
    "ogg",
  ]) {
    ff(
      "-i",
      "clip.mp4",
      ...(["png", "jpg"].includes(ext) ? ["-frames:v", "1"] : []),
      ...(ext === "webp" ? ["-c:v", "libwebp_anim"] : []),
      "clip." + ext,
    );
  }
  const file = async (ext) =>
    new File([await readFile(join(dir, "clip." + ext))], "source." + ext);
  for (const [visual, audio] of [
    ["mp4"],
    ["webm"],
    ["mp4", "wav"],
    ["gif", "wav"],
    ["webp", "ogg"],
    ["png", "mp3"],
    ["jpg", "wav"],
  ]) {
    await t.test(visual, async () => {
      const form = new FormData();
      for (const [k, v] of Object.entries({
        mode: ["mp4", "webm"].includes(visual) ? "video" : "image-audio",
        audioStart: "0.4",
        start: "0.2",
        duration: "0.8",
        volume: "0.6",
        fit: "contain",
        fps: "12",
      }))
        form.set(k, v);
      form.set("visual", await file(visual));
      if (audio) form.set("audio", await file(audio));
      const media = await convert(form);
      const info = parseWebpInfo(media.webpBuffer);
      assert.equal(info.width, 512);
      assert.equal(info.height, 512);
      assert.equal(info.exifMeta["sound-sha256"], media.soundSha256);
      assert.ok(media.audioBuffer.includes(Buffer.from("OpusHead")));
      const frames = readWebpChunks(media.webpBuffer).filter(
        (c) => c.fourcc === "ANMF",
      );
      assert.ok(frames.length >= (["png", "jpg"].includes(visual) ? 1 : 2));
    });
  }
  ff("-i", "clip.mp4", "-an", "mute.mp4");
  const form = new FormData();
  for (const [k, v] of Object.entries({
    mode: "video",
    start: "0",
    duration: "1",
    volume: "1",
    fit: "cover",
    fps: "10",
  }))
    form.set(k, v);
  form.set(
    "visual",
    new File([await readFile(join(dir, "mute.mp4"))], "mute.mp4"),
  );
  await assert.rejects(convert(form), /audio/);
});
