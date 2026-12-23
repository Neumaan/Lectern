import type { ObjectCatalog, ObjectKey, ObjectStore, SignedAccess, StoredObject } from "@acme/storage";

export type FakeObjectCatalog = ObjectCatalog & {
  readonly records: ReadonlyMap<ObjectKey, StoredObject>;
};

export function createFakeObjectCatalog(): FakeObjectCatalog {
  const records = new Map<ObjectKey, StoredObject>();
  return {
    records,
    put(record) {
      records.set(record.key, record);
      return Promise.resolve();
    },
    get: (key) => Promise.resolve(records.get(key)),
    list: (tenantId) => Promise.resolve([...records.values()].filter((record) => record.tenantId === tenantId)),
    listAll: () => Promise.resolve([...records.values()]),
    markDeleted(key, atMs) {
      const record = records.get(key);
      if (record) records.set(key, { ...record, deletedAtMs: record.deletedAtMs ?? atMs });
      return Promise.resolve();
    },
    markPhysicallyDeleted(key, atMs) {
      const record = records.get(key);
      if (record)
        records.set(key, { ...record, deletedAtMs: record.deletedAtMs ?? atMs, physicallyDeletedAtMs: atMs });
      return Promise.resolve();
    },
  };
}

export type FakeObjectStore = ObjectStore & {
  readonly signedReads: readonly { key: ObjectKey; expiresInMs: number }[];
  readonly signedWrites: readonly { key: ObjectKey; expiresInMs: number }[];
  readonly objects: ReadonlyMap<ObjectKey, Uint8Array>;
  readonly deleted: readonly ObjectKey[];
  failNextDelete(): void;
};

function signEntry(
  target: {
    entries: { key: ObjectKey; expiresInMs: number }[];
    kind: "read" | "write";
    now: () => number;
  },
  key: ObjectKey,
  expiresInMs: number,
): Promise<SignedAccess> {
  target.entries.push({ key, expiresInMs });
  return Promise.resolve({
    url: `https://fake.invalid/${target.kind}/${key}?expiresInMs=${expiresInMs}`,
    expiresAtMs: target.now() + expiresInMs,
  });
}

export function createFakeObjectStore(now: () => number = Date.now): FakeObjectStore {
  const objects = new Map<ObjectKey, Uint8Array>();
  const signedReads: { key: ObjectKey; expiresInMs: number }[] = [];
  const signedWrites: { key: ObjectKey; expiresInMs: number }[] = [];
  const deleted: ObjectKey[] = [];
  let deleteFailures = 0;

  return {
    signedReads,
    signedWrites,
    objects,
    deleted,
    failNextDelete() {
      deleteFailures += 1;
    },
    signRead: (key, expiresInMs) => signEntry({ entries: signedReads, kind: "read", now }, key, expiresInMs),
    signWrite: (key, expiresInMs) => signEntry({ entries: signedWrites, kind: "write", now }, key, expiresInMs),
    put(key, bytes) {
      objects.set(key, bytes);
      return Promise.resolve();
    },
    delete(key) {
      if (deleteFailures > 0) {
        deleteFailures -= 1;
        return Promise.reject(new Error("Object store temporarily unavailable"));
      }
      objects.delete(key);
      deleted.push(key);
      return Promise.resolve();
    },
    head(key) {
      const bytes = objects.get(key);
      return Promise.resolve(bytes === undefined ? undefined : { sizeBytes: bytes.byteLength });
    },
  };
}
