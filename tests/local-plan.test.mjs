import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { savePlan } = await loadModule("lib/local-plan.ts");

test("an explicit save waits for the transaction, and an aborted write leaves later saves usable", async (t) => {
  const writes = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "indexedDB", original);
    else delete globalThis.indexedDB;
  });
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: {
      open() {
        const request = {
          result: {
            transaction(_store, _mode, options) {
              const transaction = {
                error: null,
                objectStore: () => ({
                  put(plan, key) {
                    writes.push({ plan, options, transaction });
                    return { result: key };
                  },
                }),
              };
              return transaction;
            },
            close() {},
          },
        };
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    },
  });

  const turn = () => new Promise((resolve) => setImmediate(resolve));
  const older = savePlan({ quote: "previous" });
  let acknowledged = false;
  const explicit = savePlan({ quote: "edited" }, { durability: "strict" }).then(() => { acknowledged = true; });
  await turn();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].plan.quote, "previous");
  writes[0].transaction.oncomplete();
  await older;
  await turn();
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[1].options, { durability: "strict" });
  assert.equal(acknowledged, false);
  writes[1].transaction.oncomplete();
  await explicit;
  assert.equal(acknowledged, true);

  const interrupted = savePlan({ quote: "failed" });
  const failed = assert.rejects(interrupted, { name: "AbortError" });
  const latest = savePlan({ quote: "retry" });
  await turn();
  assert.equal(writes.length, 3);
  writes[2].transaction.onabort();
  await failed;
  await turn();
  assert.equal(writes.length, 4);
  assert.equal(writes[3].plan.quote, "retry");
  writes[3].transaction.oncomplete();
  await latest;
});
