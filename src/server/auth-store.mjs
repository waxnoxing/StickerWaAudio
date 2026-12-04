import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { BufferJSON, initAuthCreds, proto } from "@whiskeysockets/baileys";

// The cookie is a bearer token. Only its digest is stored alongside the keys.
export function sessionKey(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function openAuthStore(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  // Vite denies .env.* files, including SQLite journal files, during development.
  const db = new DatabaseSync(join(directory, ".env.wa-sessions.sqlite"));
  db.exec(
    "CREATE TABLE IF NOT EXISTS auth (session TEXT, kind TEXT, id TEXT, data TEXT NOT NULL, PRIMARY KEY(session,kind,id))",
  );
  const read = db.prepare(
    "SELECT data FROM auth WHERE session=? AND kind=? AND id=?",
  );
  const put = db.prepare("INSERT OR REPLACE INTO auth VALUES (?,?,?,?)");
  const del = db.prepare(
    "DELETE FROM auth WHERE session=? AND kind=? AND id=?",
  );
  const clear = db.prepare("DELETE FROM auth WHERE session=?");
  function get(session, kind, id) {
    const row = read.get(session, kind, id);
    return row && JSON.parse(row.data, BufferJSON.reviver);
  }
  return {
    close: () => db.close(),
    clear: (session) => clear.run(session),
    linked: (session) => Boolean(get(session, "creds", "")?.me?.id),
    save: (session, creds) =>
      put.run(session, "creds", "", JSON.stringify(creds, BufferJSON.replacer)),
    load(session) {
      return {
        creds: get(session, "creds", "") ?? initAuthCreds(),
        keys: {
          async get(type, ids) {
            const result = {};
            for (const id of ids) {
              const value = get(session, type, id);
              if (value)
                result[id] =
                  type === "app-state-sync-key"
                    ? proto.Message.AppStateSyncKeyData.fromObject(value)
                    : value;
            }
            return result;
          },
          async set(updates) {
            db.exec("BEGIN");
            try {
              for (const [type, group] of Object.entries(updates))
                for (const [id, value] of Object.entries(group))
                  if (value == null) del.run(session, type, id);
                  else
                    put.run(
                      session,
                      type,
                      id,
                      JSON.stringify(value, BufferJSON.replacer),
                    );
              db.exec("COMMIT");
            } catch (err) {
              db.exec("ROLLBACK");
              throw err;
            }
          },
        },
      };
    },
  };
}

let store;
export function authStore() {
  return (store ??= openAuthStore(join(process.cwd(), ".wa-sessions")));
}
