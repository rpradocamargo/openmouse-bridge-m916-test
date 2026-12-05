import { test } from "node:test";
import assert from "node:assert/strict";

import { selectClient } from "./select-client.mjs";
import { BRAND_DRIVERS } from "./brands.mjs";

function fakeDevice(name) {
  return { productName: name, closed: 0, close: async function () { this.closed += 1; } };
}

const candidate = (exportName) => ({ exportName });
const status = { preferBattery: true };


/** A probe that answers from `replies`, keyed by device name. */
function probeFrom(replies, log = []) {
  return async (device, which) => {
    log.push(device.productName);
    const reply = replies[device.productName];
    if (reply instanceof Error) throw reply;
    return { client: { close: async () => undefined, which }, status: reply };
  };
}

test("an interface with a battery wins over an earlier one without", async () => {
  const consumer = fakeDevice("consumer");
  const vendor = fakeDevice("vendor");
  const result = await selectClient(
    [
      { device: consumer, candidate: candidate("A") },
      { device: vendor, candidate: candidate("A") },
    ],
    probeFrom({ consumer: { batteryPercent: null }, vendor: { batteryPercent: 22 } }),
    status,
  );
  assert.equal(result.status.batteryPercent, 22);
  // The battery-less interface was let go before the next one was read.
  assert.equal(consumer.closed, 1);
});

test("the first answer's status is used when no interface reports a battery", async () => {
  const log = [];
  const result = await selectClient(
    [
      { device: fakeDevice("first"), candidate: candidate("A") },
      { device: fakeDevice("second"), candidate: candidate("A") },
    ],
    probeFrom({ first: { batteryPercent: null, dpi: 800 }, second: { batteryPercent: null, dpi: 1600 } }, log),
    status,
  );
  assert.equal(result.status.dpi, 800);
  // Its status was kept, so it is not read a second time.
  assert.deepEqual(log, ["first", "second"]);
});

test("settings writes take the first mouse that answers, battery or not", async () => {
  const log = [];
  const result = await selectClient(
    [
      { device: fakeDevice("first"), candidate: candidate("A") },
      { device: fakeDevice("second"), candidate: candidate("A") },
    ],
    probeFrom({ first: { batteryPercent: null, dpi: 800 }, second: { batteryPercent: 60, dpi: 1600 } }, log),
  );
  assert.equal(result.status.dpi, 800);
  assert.deepEqual(log, ["first"]);
});

test("the battery search stops at its budget when a sibling interface stalls", async () => {
  const started = Date.now();
  const result = await selectClient(
    [
      { device: fakeDevice("first"), candidate: candidate("A") },
      { device: fakeDevice("stalled"), candidate: candidate("A") },
      { device: fakeDevice("never"), candidate: candidate("A") },
    ],
    async (device) => {
      if (device.productName === "stalled") return new Promise(() => {});
      if (device.productName === "never") throw new Error("must not be reached");
      return { client: { close: async () => undefined }, status: { batteryPercent: null, dpi: 800 } };
    },
    { preferBattery: true, batterySearchMs: 50 },
  );
  assert.ok(Date.now() - started < 1000);
  assert.equal(result.status.dpi, 800);
  assert.match(result.attempts[0], /^A on stalled: no answer within/);
  assert.equal(result.attempts.length, 1);
});

test("after a battery-less answer only that class is tried on other interfaces", async () => {
  const tried = [];
  const first = fakeDevice("first");
  const second = fakeDevice("second");
  const [a, b] = [candidate("A"), candidate("B")];
  const result = await selectClient(
    [
      { device: first, candidate: a },
      { device: first, candidate: b },
      { device: second, candidate: b },
      { device: second, candidate: a },
    ],
    async (device, which) => {
      tried.push(`${which.exportName}@${device.productName}`);
      return { client: { close: async () => undefined }, status: { batteryPercent: device === second ? 40 : null } };
    },
    status,
  );
  assert.equal(result.status.batteryPercent, 40);
  assert.deepEqual(tried, ["A@first", "A@second"]);
});

test("a battery answer stops the search", async () => {
  const log = [];
  await selectClient(
    [
      { device: fakeDevice("first"), candidate: candidate("A") },
      { device: fakeDevice("second"), candidate: candidate("A") },
    ],
    probeFrom({ first: { batteryPercent: 50 }, second: { batteryPercent: 60 } }, log),
    status,
  );
  assert.deepEqual(log, ["first"]);
});

test("failures are reported when nothing answers", async () => {
  const result = await selectClient(
    [{ device: fakeDevice("only"), candidate: candidate("A") }],
    probeFrom({ only: new Error("no reply") }),
  );
  assert.equal(result.client, null);
  assert.deepEqual(result.attempts, ["A on only: no reply"]);
});

test("the redragon entry covers the M916 on both its vendor ids, 258A first", () => {
  // #79 / v2: the 0x258a:0x0049 identify-only client is tried first
  // and the 0x3554 Pulsar-subclass client second, both narrowed to
  // the M916 product ids so no other CompX mouse is ever driven.
  const entry = BRAND_DRIVERS.redragon;
  assert.deepEqual(entry.vendorIds, [0x258a, 0x3554]);
  assert.deepEqual(entry.productIds, [0x0049, 0xf54d, 0xf54f]);
  assert.deepEqual(
    entry.classes.map((entry) => entry.exportName),
    ["RedragonM916ProHidClient", "RedragonM916Pro3554HidClient"],
  );
});

test("a 258A identify-only answer without a battery does not stop the 3554 search", async () => {
  // #79: the 258A client answers readStatus with no battery, so a
  // status read must keep looking until the 3554 client reports one.
  // The two are different USB devices (different vendor:product
  // ids), so the per-device class lock must not skip the second.
  const control = fakeDevice("258a-control");
  control.vendorId = 0x258a;
  control.productId = 0x0049;
  const dongle = fakeDevice("3554-dongle");
  dongle.vendorId = 0x3554;
  dongle.productId = 0xf54f;
  const result = await selectClient(
    [
      { device: control, candidate: candidate("RedragonM916ProHidClient") },
      { device: dongle, candidate: candidate("RedragonM916Pro3554HidClient") },
    ],
    probeFrom({
      "258a-control": { batteryPercent: null, dpi: 0 },
      "3554-dongle": { batteryPercent: 100, dpi: 3100 },
    }),
    status,
  );
  assert.equal(result.status.batteryPercent, 100);
  assert.equal(result.status.dpi, 3100);
});

test("a write skips a client that answers but cannot apply it", async () => {
  // #79: the M916's 258A identify-only client answers readStatus but
  // has no setDpi, so a DPI write must reach the 3554 client instead.
  const log = [];
  const result = await selectClient(
    [
      { device: fakeDevice("258a-control"), candidate: candidate("RedragonM916ProHidClient") },
      { device: fakeDevice("3554-dongle"), candidate: candidate("RedragonM916Pro3554HidClient") },
    ],
    async (device, which) => {
      log.push(device.productName);
      const hasSetters = device.productName === "3554-dongle";
      return {
        client: {
          close: async () => undefined,
          ...(hasSetters ? { setDpi: async () => 800 } : {}),
        },
        status: { batteryPercent: null },
      };
    },
    { requireMethods: ["setDpi"] },
  );
  assert.equal(typeof result.client.setDpi, "function");
  assert.deepEqual(log, ["258a-control", "3554-dongle"]);
  assert.match(result.attempts[0], /RedragonM916ProHidClient on 258a-control: has no setDpi/);
});

test("every driver class a brand names exists in the protocol package", async () => {
  // Some driver modules touch `window` when loaded, as apply.mjs allows for.
  globalThis.window ??= globalThis;
  for (const [brand, entry] of Object.entries(BRAND_DRIVERS)) {
    for (const { module, exportName } of entry.classes) {
      const loaded = await import(module);
      assert.equal(typeof loaded[exportName], "function", `${brand}: ${module} has no ${exportName}`);
    }
  }
});
