import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { dirname, resolve as resolvePath } from "node:path";
import {
  createR2ConditionalObject,
  type ConditionalObject,
  type ConditionalWrite,
  type R2ObjectStoreOptions,
} from "@acme/storage";

export type CopyObject = { readonly body: string; readonly etag: string };
type WriteCondition = ConditionalWrite;

/** Durable storage for the public copy. Writes are conditional, like R2 `If-None-Match` and `If-Match`. */
export type PublicCopyStorage = ConditionalObject;

/** The one object in the private settings bucket that holds the public copy. */
const PUBLIC_SETTINGS_COPY_KEY = "public-settings.json";

/** Hosted storage: the copy in the private settings bucket, written with R2 conditional headers. */
export function createR2CopyStorage(options: R2ObjectStoreOptions): PublicCopyStorage {
  return createR2ConditionalObject({ ...options, key: PUBLIC_SETTINGS_COPY_KEY });
}

function isErrorCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

const etagOf = (body: string) => createHash("sha256").update(body).digest("hex");
const writeQueues = new Map<string, Promise<void>>();

async function serializeWrites<T>(key: string, run: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(key) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  writeQueues.set(key, current);
  await previous;
  try {
    return await run();
  } finally {
    release();
    if (writeQueues.get(key) === current) writeQueues.delete(key);
  }
}

async function writeTemporaryCopy(filePath: string, body: string): Promise<string> {
  await mkdir(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  const handle = await open(tempPath, "wx", 0o600);
  try {
    await handle.writeFile(body, "utf8");
    await handle.sync();
  } catch (error) {
    await handle.close();
    await rm(tempPath, { force: true });
    throw error;
  }
  await handle.close();
  return tempPath;
}

/** Local and CI storage. Conditional writes are atomic within one process; one API process owns the file. */
export function createFileCopyStorage(filePath: string): PublicCopyStorage {
  const key = resolvePath(filePath);
  const get = async (): Promise<CopyObject | undefined> => {
    try {
      const body = await readFile(key, "utf8");
      return { body, etag: etagOf(body) };
    } catch (error) {
      if (isErrorCode(error, "ENOENT")) return undefined;
      throw error;
    }
  };
  const put = (body: string, condition: WriteCondition) =>
    serializeWrites(key, async () => {
      const tempPath = await writeTemporaryCopy(key, body);
      try {
        if ("ifNoneMatch" in condition) {
          await link(tempPath, key);
          return "written" as const;
        }
        if ((await get())?.etag !== condition.ifMatch) return "precondition_failed" as const;
        await rename(tempPath, key);
        return "written" as const;
      } catch (error) {
        if (isErrorCode(error, "EEXIST")) return "precondition_failed" as const;
        throw error;
      } finally {
        await rm(tempPath, { force: true });
      }
    });
  return { get, put };
}
