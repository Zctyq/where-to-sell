const storeName = "plans";
const planKey = "recent";

function openPlans() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("where-to-sell", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function useStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>, options?: IDBTransactionOptions) {
  const db = await openPlans();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(storeName, mode, options);
      const request = action(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new DOMException("Plan transaction aborted", "AbortError"));
    });
  } finally {
    db.close();
  }
}

export function loadPlan<T>() {
  return useStore("readonly", (store) => store.get(planKey)) as Promise<T | undefined>;
}

let lastWrite: Promise<unknown> = Promise.resolve();

export function savePlan<T>(plan: T, options?: IDBTransactionOptions) {
  // An older autosave must finish before a newer explicit save can commit.
  const write = lastWrite.then(() => useStore("readwrite", (store) => store.put(plan, planKey), options));
  lastWrite = write.catch(() => {});
  return write;
}
