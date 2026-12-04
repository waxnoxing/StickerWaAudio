import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildSquareVideoFilter,
  buildWhatsAppShareUrl,
  clampTrimRange,
  formatBytes,
  formatErrorMessage,
  formatSeconds,
  getFileExtension,
  normalizeWhatsAppPhone,
  sanitizeBaseName,
  updateTrimBounds,
} from "./sticker-utils.ts";

describe("sticker-utils", () => {
  it("clamps trim range within media duration and max 10s", () => {
    assert.deepEqual(clampTrimRange(2, 20, 30), { start: 2, duration: 10 });
    assert.deepEqual(clampTrimRange(-3, 4, 15), { start: 0, duration: 4 });
    assert.deepEqual(clampTrimRange(8, 12, 9.5), { start: 8, duration: 1.5 });
  });

  it("updates start/end trim bounds cleanly within 0.5s–10s window", () => {
    assert.deepEqual(updateTrimBounds([0, 6], "start", 12, 30), [12, 12.5]);
    assert.deepEqual(updateTrimBounds([5, 11], "end", 20, 30), [10, 20]);
    assert.deepEqual(updateTrimBounds([10, 15], "start", 2, 30), [2, 12]);
  });

  it("builds square 512x512 filters for cover and contain", () => {
    const coverWebp = buildSquareVideoFilter("cover", true, 12);
    assert.match(coverWebp, /^fps=12,scale=512:512.*crop=512:512.*format=yuva420p$/);

    const containMp4 = buildSquareVideoFilter("contain", false);
    assert.match(containMp4, /scale=512:512:force_original_aspect_ratio=decrease,pad=512:512.*color=black.*format=yuv420p$/);
  });

  it("sanitizes filenames and formats units", () => {
    assert.equal(sanitizeBaseName("Meme Lucu (2026)!.MP4"), "meme-lucu-2026");
    assert.equal(sanitizeBaseName("..."), "sticker-wa");
    assert.equal(getFileExtension("clip.MOV", "mp4"), "mov");
    assert.equal(formatBytes(1536), "1.5 KB");
    assert.equal(formatSeconds(65.4), "1:05.4");
  });

  it("normalizes WhatsApp numbers and builds contact share URLs", () => {
    assert.equal(normalizeWhatsAppPhone("0812-3456-7890"), "6281234567890");
    assert.equal(normalizeWhatsAppPhone("+62 812 3456"), "628123456");
    assert.equal(
      buildWhatsAppShareUrl("0812345678", "Nih stikernya!"),
      "https://wa.me/62812345678?text=Nih+stikernya%21"
    );
    assert.equal(
      buildWhatsAppShareUrl("", "Halo"),
      "https://api.whatsapp.com/send?text=Halo"
    );
  });

  it("extracts readable error messages from non-Error values", () => {
    assert.equal(formatErrorMessage(new Error("boom")), "boom");
    assert.equal(formatErrorMessage("worker failed"), "worker failed");
    assert.equal(formatErrorMessage({ message: "memfs error" }), "memfs error");
  });
});
