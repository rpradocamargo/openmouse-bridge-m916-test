import assert from "node:assert/strict";
import test from "node:test";

import { PULSAR_COMMAND, PULSAR_FLASH as FLASH, pulsarVgnEncodeDpi } from "@openmouse/protocol/pulsar";
import {
  REDRAGON_M916_PRO_3554_CONFIG_USAGE,
  REDRAGON_M916_PRO_3554_CONFIG_USAGE_PAGE,
  REDRAGON_M916_PRO_DONGLE_POLLING_RATES,
  REDRAGON_M916_PRO_DONGLE_PRODUCT_ID,
  REDRAGON_M916_PRO_WIRED_POLLING_RATES,
  REDRAGON_M916_PRO_WIRED_PRODUCT_ID,
} from "@openmouse/protocol/redragon";
import { RedragonM916Pro3554HidClient } from "./m916-pro-3554-hid.ts";
import { PulsarHidClient } from "../pulsar/pulsar-hid.ts";
import { createSupportedClient, deviceBrand } from "../registry.ts";

if (typeof (globalThis as { window?: unknown }).window === "undefined") {
  Object.defineProperty(globalThis, "window", { value: globalThis, configurable: true });
}

/**
 * The collections from the two hardware-test logs (2026-12-04, BETA
 * v2.0.fe3): cable `3-ModeMousehardwaretest.json` has five, dongle
 * `24GWirelessReceiverhardwaretest.json` adds `0xff06:0x0002`.
 */
function logCollections(dongle: boolean): HIDCollectionInfo[] {
  const usage = (usagePage: number, usageValue: number, report8 = false): HIDCollectionInfo => ({
    usagePage,
    usage: usageValue,
    children: [],
    featureReports: [],
    inputReports: report8 ? [{ reportId: 8, items: [{ reportCount: 16, reportSize: 8 }] }] : [],
    outputReports: report8 ? [{ reportId: 8, items: [{ reportCount: 16, reportSize: 8 }] }] : [],
  }) as unknown as HIDCollectionInfo;
  const collections = [
    usage(0xff05, 0x0000),
    usage(0xff03, 0x0000),
    usage(0x000c, 0x0001),
    usage(0xff02, 0x0002, true),
    usage(0xff04, 0x0002),
  ];
  if (dongle) collections.push(usage(0xff06, 0x0002));
  return collections;
}

function device(productId: number, collections: HIDCollectionInfo[] = logCollections(productId === REDRAGON_M916_PRO_DONGLE_PRODUCT_ID)): HIDDevice {
  return {
    vendorId: 0x3554,
    productId,
    productName: productId === REDRAGON_M916_PRO_DONGLE_PRODUCT_ID ? "2.4G Wireless Receiver" : "3-Mode Mouse",
    collections,
  } as unknown as HIDDevice;
}

/** Answers the Pulsar report-8 protocol from an in-memory flash, seeded like the logs. */
function flashDevice(productId: number): HIDDevice & { flash: Uint8Array } {
  const dongle = productId === REDRAGON_M916_PRO_DONGLE_PRODUCT_ID;
  const flash = new Uint8Array(256);
  // Log values: DPI 3100 (VGN 50-step encoding), polling 1000 Hz (encoded 1), lift-off Low (code 3).
  flash.set(pulsarVgnEncodeDpi(3100), FLASH.dpiValues);
  flash[FLASH.reportRate] = 1;
  flash[FLASH.currentDpi] = 0;
  flash[FLASH.liftOffDistance] = 3;
  let listener: ((event: HIDInputReportEvent) => void) | null = null;
  const fake = {
    ...device(productId),
    flash,
    opened: true,
    addEventListener: (_: string, fn: (event: HIDInputReportEvent) => void) => { listener = fn; },
    removeEventListener: () => { listener = null; },
    async sendReport(_: number, data: BufferSource) {
      const packet = new Uint8Array(data as Uint8Array);
      const reply = new Uint8Array(16);
      reply.set(packet.subarray(0, 5));
      reply[1] = 0;
      if (packet[0] === PULSAR_COMMAND.encryptionData) {
        // type 2 = wired, max 1000 Hz; type 1 = wireless, max 4000 Hz.
        reply[9] = 0; // CID unknown: the logs carry no CID/MID.
        reply[10] = 0;
        reply[11] = dongle ? 1 : 2;
        reply[12] = 0xff; // No dongle LED type: the logs report no LED.
      }
      if (packet[0] === PULSAR_COMMAND.deviceOnline) reply[5] = 1;
      if (packet[0] === PULSAR_COMMAND.batteryLevel) {
        // Cable log: 95% Charging. Dongle log: 100% Discharging.
        reply[5] = dongle ? 100 : 95;
        reply[6] = dongle ? 0 : 1;
      }
      if (packet[0] === PULSAR_COMMAND.readVersionId) {
        // "Mouse v2.18": major 2, minor byte 0x18.
        reply[5] = 2;
        reply[6] = 0x18;
      }
      if (packet[0] === PULSAR_COMMAND.getDongleVersion) {
        // Both logs: "Dongle firmware unavailable".
        reply[1] = 1;
      }
      if (packet[0] === PULSAR_COMMAND.getCurrentConfig) reply[5] = 0;
      const address = (packet[2]! << 8) | packet[3]!;
      if (packet[0] === PULSAR_COMMAND.readFlashData) reply.set(flash.subarray(address, address + packet[4]!), 5);
      if (packet[0] === PULSAR_COMMAND.writeFlashData) flash.set(packet.subarray(5, 5 + packet[4]!), address);
      queueMicrotask(() => listener?.({ reportId: 8, data: new DataView(reply.buffer) } as HIDInputReportEvent));
    },
  };
  return fake as unknown as HIDDevice & { flash: Uint8Array };
}

test("claims only 3554:f54d (wired) and 3554:f54f (dongle) with the 0xff02 report-8 collection", () => {
  assert.equal(RedragonM916Pro3554HidClient.isSupported(device(REDRAGON_M916_PRO_WIRED_PRODUCT_ID)), true);
  assert.equal(RedragonM916Pro3554HidClient.isSupported(device(REDRAGON_M916_PRO_DONGLE_PRODUCT_ID)), true);
  // Other 0x3554 PIDs are left alone, including Pulsar's own 4K receiver.
  for (const productId of [0x0002, 0xf509, 0xf515, 0xf520, 0xf54b, 0xf58f]) {
    assert.equal(RedragonM916Pro3554HidClient.isSupported(device(productId)), false);
  }
  // The 258A control id belongs to the identify-only client, not this one.
  assert.equal(
    RedragonM916Pro3554HidClient.isSupported({ vendorId: 0x258a, productId: 0x0049, collections: logCollections(false) } as unknown as HIDDevice),
    false,
  );
  // Without the 0xff02:0x0002 report-8 collection the shape does not match.
  const noConfig = device(REDRAGON_M916_PRO_WIRED_PRODUCT_ID, [logCollections(false)[0]!]);
  assert.equal(RedragonM916Pro3554HidClient.isSupported(noConfig), false);
  assert.equal(RedragonM916Pro3554HidClient.isSupported(device(REDRAGON_M916_PRO_WIRED_PRODUCT_ID, [])), false);
});

test("the registry routes both 3554 PIDs to the Redragon client, ahead of Pulsar", () => {
  for (const productId of [REDRAGON_M916_PRO_WIRED_PRODUCT_ID, REDRAGON_M916_PRO_DONGLE_PRODUCT_ID]) {
    const client = createSupportedClient(device(productId));
    assert.ok(client instanceof RedragonM916Pro3554HidClient, `0x${productId.toString(16)}`);
    // It is a PulsarHidClient subclass by design (GravaStar precedent), so
    // instanceof PulsarHidClient is true; the registry brand is what differs.
    assert.ok(client instanceof PulsarHidClient);
    assert.equal(deviceBrand(client), "Redragon");
  }
  // Pulsar itself still does not claim either id (excluded in v1).
  assert.equal(PulsarHidClient.isSupported(device(REDRAGON_M916_PRO_WIRED_PRODUCT_ID)), false);
  assert.equal(PulsarHidClient.isSupported(device(REDRAGON_M916_PRO_DONGLE_PRODUCT_ID)), false);
});

test("per-PID polling rates come from the logs: 125-1000 wired, 125-4000 dongle", () => {
  assert.deepEqual([...new RedragonM916Pro3554HidClient(device(REDRAGON_M916_PRO_WIRED_PRODUCT_ID)).supportedPollingRates()], [...REDRAGON_M916_PRO_WIRED_POLLING_RATES]);
  assert.deepEqual([...new RedragonM916Pro3554HidClient(device(REDRAGON_M916_PRO_DONGLE_PRODUCT_ID)).supportedPollingRates()], [...REDRAGON_M916_PRO_DONGLE_POLLING_RATES]);
  assert.equal(new RedragonM916Pro3554HidClient(device(REDRAGON_M916_PRO_WIRED_PRODUCT_ID)).isWireless(), false);
  assert.equal(new RedragonM916Pro3554HidClient(device(REDRAGON_M916_PRO_DONGLE_PRODUCT_ID)).isWireless(), true);
});

test("readStatus returns the log fixture values under the Redragon name", async () => {
  for (const [productId, battery, batteryState] of [
    [REDRAGON_M916_PRO_WIRED_PRODUCT_ID, 95, "Charging"],
    [REDRAGON_M916_PRO_DONGLE_PRODUCT_ID, 100, "Discharging"],
  ] as const) {
    const status = await new RedragonM916Pro3554HidClient(flashDevice(productId)).readStatus();
    assert.equal(status.brand, "Redragon");
    assert.equal(status.name, "Redragon King M916 Pro 4K");
    assert.equal(status.dpi, 3100);
    assert.equal(status.pollingRateHz, 1000);
    assert.equal(status.batteryPercent, battery);
    assert.equal(status.batteryState, batteryState);
    assert.equal(status.liftOffDistance, "Low");
    assert.deepEqual(status.firmware, ["Mouse v2.18", "Dongle firmware unavailable"]);
    assert.match(status.ui?.statusNote ?? "", /Pulsar-protocol decode/);
    assert.match(status.connectionDetail ?? "", productId === REDRAGON_M916_PRO_DONGLE_PRODUCT_ID ? /2\.4 GHz receiver/ : /Wired/);
  }
});

test("readStatus caps supported polling rates per PID, even if the type byte says more", async () => {
  const wired = await new RedragonM916Pro3554HidClient(flashDevice(REDRAGON_M916_PRO_WIRED_PRODUCT_ID)).readStatus();
  assert.deepEqual(wired.supportedPollingRates, [125, 250, 500, 1000]);
  const dongle = await new RedragonM916Pro3554HidClient(flashDevice(REDRAGON_M916_PRO_DONGLE_PRODUCT_ID)).readStatus();
  assert.deepEqual(dongle.supportedPollingRates, [125, 250, 500, 1000, 2000, 4000]);
});

test("setPollingRate enforces the per-PID cap and the log's 2000 Hz dongle write works", async () => {
  const wired = flashDevice(REDRAGON_M916_PRO_WIRED_PRODUCT_ID);
  await assert.rejects(() => new RedragonM916Pro3554HidClient(wired).setPollingRate(2000), /at most 1000 Hz/);
  await assert.rejects(() => new RedragonM916Pro3554HidClient(wired).setPollingRate(4000), /at most 1000 Hz/);
  // The dongle log's own round-trip: wrote 2000 Hz, read back, restored 1000 Hz.
  const dongle = flashDevice(REDRAGON_M916_PRO_DONGLE_PRODUCT_ID);
  const dongleClient = new RedragonM916Pro3554HidClient(dongle);
  assert.equal(await dongleClient.setPollingRate(2000), 2000);
  assert.equal(await dongleClient.setPollingRate(1000), 1000);
  await assert.rejects(() => dongleClient.setPollingRate(8000), /at most 4000 Hz/);
});

test("setDpi round-trips the log's 800 DPI write and restores 3100 DPI", async () => {
  const fake = flashDevice(REDRAGON_M916_PRO_WIRED_PRODUCT_ID);
  const client = new RedragonM916Pro3554HidClient(fake);
  // setDpi does not open the device itself (readStatus/setPollingRate do,
  // via readDeviceInfo); the input-report listener is only attached by
  // open(), so without it the write replies go nowhere and the exchange
  // times out. The app always opens the client before use.
  await client.open();
  assert.equal(await client.setDpi(800), 800);
  assert.equal(await client.setDpi(3100), 3100);
  assert.equal((await client.readStatus()).dpi, 3100);
});
