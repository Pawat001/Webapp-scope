import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { browserFileStore } from "@/services/mock/stores";

type FakeRequest = {
  result: unknown;
  error: DOMException | null;
  onupgradeneeded: (() => void) | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
};

type FakeTransaction = {
  error: DOMException | null;
  oncomplete: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
  objectStore: () => {
    put: () => FakeRequest;
    get: () => FakeRequest;
    delete: () => FakeRequest;
  };
};

function installIndexedDbHarness() {
  let operationRequest: FakeRequest | null = null;
  const createRequest = (): FakeRequest => ({
    result: undefined,
    error: null,
    onupgradeneeded: null,
    onsuccess: null,
    onerror: null,
  });
  const transaction: FakeTransaction = {
    error: null,
    oncomplete: null,
    onerror: null,
    onabort: null,
    objectStore: () => ({
      put: () => (operationRequest = createRequest()),
      get: () => (operationRequest = createRequest()),
      delete: () => (operationRequest = createRequest()),
    }),
  };
  let closeCount = 0;
  const database = {
    transaction: () => transaction,
    close: () => {
      closeCount += 1;
    },
  };
  const openRequest: FakeRequest = {
    result: database,
    error: null,
    onupgradeneeded: null,
    onsuccess: null,
    onerror: null,
  };
  Object.defineProperty(window, "indexedDB", {
    configurable: true,
    value: { open: () => openRequest },
  });

  return {
    database: {
      get closeCount() {
        return closeCount;
      },
    },
    openRequest,
    get operationRequest() {
      return operationRequest;
    },
    transaction,
  };
}

describe("browser FileStore IndexedDB transactions", () => {
  let indexedDbDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    indexedDbDescriptor = Object.getOwnPropertyDescriptor(window, "indexedDB");
  });

  afterEach(() => {
    if (indexedDbDescriptor) {
      Object.defineProperty(window, "indexedDB", indexedDbDescriptor);
    } else {
      Reflect.deleteProperty(window, "indexedDB");
    }
  });

  it("waits for the write transaction to complete before resolving put", async () => {
    const harness = installIndexedDbHarness();
    let resolved = false;
    const operation = browserFileStore()
      .put("cover", new Blob(["cover"]))
      .then(() => {
        resolved = true;
      });

    harness.openRequest.onsuccess?.();
    await Promise.resolve();
    harness.operationRequest?.onsuccess?.();
    await Promise.resolve();
    expect(resolved).toBe(false);

    harness.transaction.oncomplete?.();
    await operation;

    expect(resolved).toBe(true);
    expect(harness.database.closeCount).toBe(1);
  });

  it("rejects put when its IndexedDB transaction aborts", async () => {
    const harness = installIndexedDbHarness();
    const operation = browserFileStore().put("cover", new Blob(["cover"]));

    harness.openRequest.onsuccess?.();
    await Promise.resolve();
    harness.operationRequest?.onsuccess?.();
    harness.transaction.error = new DOMException("transaction aborted", "AbortError");
    const rejection = expect(operation).rejects.toThrow("transaction aborted");
    harness.transaction.onabort?.();

    await rejection;
    expect(harness.database.closeCount).toBe(1);
  });

  it("rejects put when its IndexedDB transaction errors", async () => {
    const harness = installIndexedDbHarness();
    const operation = browserFileStore().put("cover", new Blob(["cover"]));

    harness.openRequest.onsuccess?.();
    await Promise.resolve();
    harness.transaction.error = new DOMException("transaction failed", "UnknownError");
    const rejection = expect(operation).rejects.toThrow("transaction failed");
    harness.transaction.onerror?.();

    await rejection;
    expect(harness.database.closeCount).toBe(1);
  });
});

it("waits for the read transaction to complete before resolving get", async () => {
  const harness = installIndexedDbHarness();
  const file = new Blob(["cover"]);
  const operation = browserFileStore().get("cover");

  harness.openRequest.onsuccess?.();
  await Promise.resolve();

  const request = harness.operationRequest;
  if (!request) throw new Error("missing IndexedDB request");
  request.result = file;
  let resolved = false;
  const result = operation.then((value) => {
    resolved = true;
    return value;
  });

  request.onsuccess?.();
  await Promise.resolve();
  expect(resolved).toBe(false);

  harness.transaction.oncomplete?.();
  await expect(result).resolves.toBe(file);
  expect(harness.database.closeCount).toBe(1);
});

it("waits for the delete transaction to complete before resolving remove", async () => {
  const harness = installIndexedDbHarness();
  let resolved = false;
  const operation = browserFileStore()
    .remove("cover")
    .then(() => {
      resolved = true;
    });

  harness.openRequest.onsuccess?.();
  await Promise.resolve();
  harness.operationRequest?.onsuccess?.();
  await Promise.resolve();
  expect(resolved).toBe(false);

  harness.transaction.oncomplete?.();
  await operation;

  expect(resolved).toBe(true);
  expect(harness.database.closeCount).toBe(1);
});
