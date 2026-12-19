import { isUtf8 } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, open, readdir, readlink, unlink } from "node:fs/promises";
import path from "node:path";
import { env } from "./env.js";
import { notebookGit } from "./notebookGit.js";

const maxBytes = 1024 * 1024;

export function notebookFilesEnabled(): boolean {
  return env.LOR_NOTEBOOK_DIR.trim() !== "";
}

// On the Linux host, pin the directory for the whole operation. Resolving a
// string once and opening it again would follow a replacement symlink.
async function inNotebook<T>(action: (directory: string) => Promise<T>) {
  if (!notebookFilesEnabled()) return { error: "disabled" } as const;
  const root = env.LOR_NOTEBOOK_DIR;
  const unavailable = { error: "unavailable" } as const;
  if (!path.isAbsolute(root) || root.split("/").includes("..") || path.resolve(root) === "/") return unavailable;
  try {
    const dir = await open(path.resolve(root), constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      const pinned = `/proc/self/fd/${dir.fd}`;
      if (await readlink(pinned) !== path.resolve(root)) return unavailable;
      return await action(pinned);
    } finally {
      await dir.close();
    }
  } catch (err) {
    // Never send the configured path or system errors to a client.
    if (err instanceof Error && "code" in err) return unavailable;
    throw err;
  }
}

function validName(name: string) {
  return !name.startsWith(".") && !/[\\/\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(name)
    && /\.md$/i.test(name) && Buffer.byteLength(name) <= 255;
}

// Stable file links without note titles or paths in the URL. Reads use only
// names from this directory listing, never a path supplied by the browser.
function fileId(name: string) {
  return createHash("sha256").update(name).digest("base64url");
}

async function listFiles(directory: string) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !validName(entry.name)) continue;
    const stat = await lstat(path.join(directory, entry.name)).catch((err) => {
      if (err.code === "ENOENT") return null;
      throw err;
    });
    if (stat?.isFile() && stat.nlink === 1) {
      files.push({ id: fileId(entry.name), name: entry.name, modified: stat.mtime.toISOString() });
    }
  }
  return files.sort((a, b) => b.modified.localeCompare(a.modified) || a.name.localeCompare(b.name));
}

async function readNote(filename: string) {
  const file = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1) return { error: "missing" } as const;
    if (stat.size > maxBytes) return { error: "large" } as const;
    const chunks: Buffer[] = [];
    // Bound even a file growing after stat. The stream end is inclusive.
    for await (const chunk of file.createReadStream({ end: maxBytes, autoClose: false })) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    if (bytes.length > maxBytes) return { error: "large" } as const;
    if (!isUtf8(bytes) || bytes.includes(0)) return { error: "encoding" } as const;
    return { body: bytes.toString("utf8") };
  } finally {
    await file.close();
  }
}

export function getNotebookFiles(id?: string) {
  return inNotebook(async (directory) => {
    const files = await listFiles(directory);
    const selected = files.find((file) => file.id === id);
    if (!selected) return { files, note: id ? { error: "missing" as const } : null };
    const note = await readNote(path.join(directory, selected.name)).catch((err) => {
      if (err.code) return { error: "missing" } as const;
      throw err;
    });
    return { files, note: { ...selected, ...note } };
  });
}

function captureInput(input: { name: string; body: string }) {
  const base = input.name.trim();
  const name = /\.md$/i.test(base) ? base : `${base}.md`;
  if (!validName(name)) return { error: "name" } as const;
  if (!input.body.trim() || /[\p{Cs}\0]/u.test(input.body)) return { error: "body" } as const;
  if (Buffer.byteLength(input.body) > maxBytes) return { error: "large" } as const;
  return { name };
}

export function createNotebookFile(input: { name: string; body: string }) {
  return inNotebook(async (directory) => {
    const parsed = captureInput(input);
    if (parsed.error) return { error: parsed.error };
    const { name } = parsed;

    // Keep partial writes out of the Markdown namespace. Both names are
    // relative to the same pinned directory. link publishes the complete
    // file only if the name is free, even for a dangling symlink or a race.
    // A crash before unlink can leave a hidden temp name. If both names
    // exist, the reader ignores that inode until the extra link is removed.
    const staged = path.join(directory, `.lor-${randomUUID()}.tmp`);
    const file = await open(staged, "wx", 0o600);
    try {
      try {
        await file.writeFile(input.body);
        await file.sync();
      } finally {
        await file.close();
      }
      try {
        await link(staged, path.join(directory, name));
      } catch (err) {
        if (err instanceof Error && "code" in err && err.code === "EEXIST") return { error: "conflict" } as const;
        throw err;
      }
    } finally {
      await unlink(staged);
    }
    return { id: fileId(name), git: await notebookGit(directory, name, input.body, true) };
  });
}

// An explicit read-only reconciliation after a lost reply. Names are resolved
// from the listing, through the same bounded reader as a normal file read.
export function checkNotebookFile(input: { name: string; body: string }) {
  return inNotebook(async (directory) => {
    const parsed = captureInput(input);
    if (parsed.error) return { error: parsed.error };
    const selected = (await listFiles(directory)).find((file) => file.name === parsed.name);
    if (!selected) {
      const present = (await readdir(directory)).includes(parsed.name);
      return { match: present ? "uncertain" : "missing" } as const;
    }
    const note = await readNote(path.join(directory, selected.name)).catch(() => ({ error: "unreadable" }));
    if ("error" in note) return { match: "uncertain" } as const;
    if (note.body !== input.body) return { match: "mismatch" } as const;
    return { match: "match", id: selected.id, git: await notebookGit(directory, selected.name, input.body, false) } as const;
  });
}
