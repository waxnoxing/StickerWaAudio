import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAuthStore, sessionKey } from "./auth-store.mjs";

test("linked credentials and Signal keys survive reopening and stay isolated until logout", async () => {
  const dir = await mkdtemp(join(tmpdir(), "studio-auth-test-"));
  let store = openAuthStore(dir);
  try {
    const key = sessionKey("browser-one");
    const auth = store.load(key);
    auth.creds.me = { id: "fixture@s.whatsapp.net" };
    store.save(key, auth.creds);
    await auth.keys.set({ session: { contact: Buffer.from([0, 128, 255]) } });
    store.close();
    store = openAuthStore(dir);
    assert.equal(store.linked(key), true);
    assert.equal(store.linked(sessionKey("browser-two")), false);
    const restored = store.load(key);
    assert.deepEqual(restored.creds.noiseKey, auth.creds.noiseKey);
    assert.deepEqual(await restored.keys.get("session", ["contact"]), {
      contact: Buffer.from([0, 128, 255]),
    });
    store.clear(key);
    assert.equal(store.linked(key), false);
    assert.deepEqual(
      await store.load(key).keys.get("session", ["contact"]),
      {},
    );
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
