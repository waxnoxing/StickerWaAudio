import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fetchTikTokVideo,
  isSafePublicHttpUrl,
  validateTikTokUrl,
} from "./tiktok.mjs";

describe("tiktok resolver", () => {
  it("validates TikTok hostnames and rejects non-TikTok URLs", () => {
    assert.equal(
      validateTikTokUrl("https://www.tiktok.com/@user/video/123"),
      "https://www.tiktok.com/@user/video/123",
    );
    assert.equal(
      validateTikTokUrl("vt.tiktok.com/ZS12345/"),
      "https://vt.tiktok.com/ZS12345/",
    );
    assert.throws(() => validateTikTokUrl(""), /Masukkan link TikTok/);
    assert.throws(() => validateTikTokUrl("https://youtube.com/watch?v=1"), /tiktok\.com/);
    assert.throws(() => validateTikTokUrl("http://127.0.0.1/video"), /tiktok\.com/);
  });

  it("blocks private/loopback media URLs", () => {
    assert.equal(isSafePublicHttpUrl("https://v16m.tiktokcdn.com/video.mp4"), true);
    assert.equal(isSafePublicHttpUrl("http://127.0.0.1/video.mp4"), false);
    assert.equal(isSafePublicHttpUrl("https://192.168.1.5/video.mp4"), false);
    assert.equal(isSafePublicHttpUrl("https://localhost/video.mp4"), false);
  });

  it("downloads and returns TikTok video buffer from API payload", async () => {
    const fakeMp4 = Buffer.alloc(2048, 0x41);
    const mockFetch = async (url) => {
      if (url.startsWith("https://www.tikwm.com/api/")) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              play: "https://cdn.example.com/clip.mp4",
              title: "Sound Viral",
              duration: 18,
              size: fakeMp4.length,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(fakeMp4, {
        status: 200,
        headers: { "Content-Length": String(fakeMp4.length) },
      });
    };

    const result = await fetchTikTokVideo(
      "https://vt.tiktok.com/ZS12345/",
      { fetchImpl: mockFetch },
    );
    assert.equal(result.title, "Sound Viral");
    assert.equal(result.duration, 18);
    assert.equal(result.buffer.length, 2048);
  });

  it("rejects photo slideshows and oversized streams", async () => {
    const slideshowFetch = async () =>
      new Response(
        JSON.stringify({
          code: 0,
          data: { images: ["https://cdn.example.com/1.jpg"] },
        }),
        { status: 200 },
      );
    await assert.rejects(
      fetchTikTokVideo("https://www.tiktok.com/@a/video/1", { fetchImpl: slideshowFetch }),
      /slide foto/,
    );

    const bigBuffer = Buffer.alloc(4096, 1);
    const oversizeFetch = async (url) => {
      if (url.startsWith("https://www.tikwm.com/api/")) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: { play: "https://cdn.example.com/big.mp4", duration: 10 },
          }),
          { status: 200 },
        );
      }
      return new Response(bigBuffer, { status: 200 });
    };
    await assert.rejects(
      fetchTikTokVideo("https://www.tiktok.com/@a/video/1", {
        fetchImpl: oversizeFetch,
        maxBytes: 1024,
      }),
      /melebihi batas/,
    );
  });
});
