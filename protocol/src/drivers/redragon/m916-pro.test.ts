import assert from "node:assert/strict";
import test from "node:test";

import {
  REDRAGON_M916_PRO_BLOCK_REPORT_ID,
  REDRAGON_M916_PRO_COMMAND_REPORT_ID,
  REDRAGON_M916_PRO_CONTROL_PRODUCT_ID,
  REDRAGON_M916_PRO_CONTROL_REVISION,
  REDRAGON_M916_PRO_DONGLE_PRODUCT_IDS,
  REDRAGON_M916_PRO_DONGLE_REVISION,
  REDRAGON_M916_PRO_WIRED_REVISION,
  REDRAGON_M916_PRO_USAGE,
  REDRAGON_M916_PRO_USAGE_PAGE,
  REDRAGON_M916_PRO_VENDOR_ID,
  redragonM916ProCheckCommandReply,
  redragonM916ProDecodeIdentity,
  redragonM916ProEncodeCommand,
} from "@openmouse/protocol/redragon";
import { RedragonM916ProHidClient } from "./m916-pro-hid.ts";
import { RedragonM916Pro3554HidClient } from "./m916-pro-3554-hid.ts";
import { createSupportedClient, deviceBrand } from "../registry.ts";

function collection(
  usagePage: number,
  usage: number,
  feature: number[],
  children: HIDCollectionInfo[] = [],
): HIDCollectionInfo {
  return {
    usagePage,
    usage,
    children,
    featureReports: feature.map((reportId) => ({ reportId, items: [] })),
    inputReports: [],
    outputReports: [],
  } as unknown as HIDCollectionInfo;
}

/** The vendor collection, as the M690 PRO exposes it on interface 1. */
function vendorCollection(): HIDCollectionInfo {
  return collection(REDRAGON_M916_PRO_USAGE_PAGE, REDRAGON_M916_PRO_USAGE, [
    REDRAGON_M916_PRO_COMMAND_REPORT_ID,
    7,
    REDRAGON_M916_PRO_BLOCK_REPORT_ID,
  ]);
}

function device(vendorId: number, productId: number, collections: HIDCollectionInfo[]): HIDDevice {
  return { vendorId, productId, productName: "Redragon King M916 Pro 4K", collections } as unknown as HIDDevice;
}

function m916Device(): HIDDevice {
  return device(REDRAGON_M916_PRO_VENDOR_ID, REDRAGON_M916_PRO_CONTROL_PRODUCT_ID, [vendorCollection()]);
}

test("the 258A control interface is present on both paths (HID dumps, 2026-12-04)", () => {
  // Cable dump 18:56:50 (24 entries) and dongle dump 18:58:24 (26 entries)
  // both show 0x258a:0x0049 REV_0104 with identical instance IDs; the
  // dongle dump is dongle-only (photo: mouse wireless, no cable attached,
  // dongle on its extension cable). The 0x3554 PID is what changes:
  // F54D REV_0218 wired, F54F REV_0215 dongle.
  const product = new RedragonM916ProHidClient(m916Device()).product();
  assert.equal(product.connection, "Both");
  assert.equal(product.verified, false);
  assert.equal(product.maxDpi, null);
  assert.equal(REDRAGON_M916_PRO_CONTROL_REVISION, 0x0104);
  assert.equal(REDRAGON_M916_PRO_WIRED_REVISION, 0x0218);
  assert.equal(REDRAGON_M916_PRO_DONGLE_REVISION, 0x0215);
});

test("encodeCommand builds the 7-byte SinoWealth command frame", () => {
  assert.deepEqual([...redragonM916ProEncodeCommand(0x01)], [0x05, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
});

test("checkCommandReply accepts the matching reply and rejects anything else", () => {
  assert.doesNotThrow(() => redragonM916ProCheckCommandReply(Uint8Array.of(0x05, 0x01, 0x00, 0x00), 0x01));
  assert.throws(() => redragonM916ProCheckCommandReply(Uint8Array.of(0x05, 0x02, 0x00, 0x00), 0x01));
  assert.throws(() => redragonM916ProCheckCommandReply(Uint8Array.of(0x08, 0x01, 0x00, 0x00), 0x01));
  assert.throws(() => redragonM916ProCheckCommandReply(Uint8Array.of(0x05, 0x01), 0x01));
});

test("decodeIdentity reads the ASCII answer without knowing the expected value", () => {
  // Fixture bytes only: no capture has recorded what this mouse answers.
  const reply = Uint8Array.of(0x05, 0x01, 0x31, 0x32, 0x33, 0x34, 0x00, 0x00);
  assert.equal(redragonM916ProDecodeIdentity(reply), "1234");
});

test("isSupported claims only 258a:0049 with the vendor collection's reports 5 and 8", () => {
  assert.equal(RedragonM916ProHidClient.isSupported(m916Device()), true);
  // A nested vendor collection counts, as WebHID nests collections.
  const nested = device(REDRAGON_M916_PRO_VENDOR_ID, REDRAGON_M916_PRO_CONTROL_PRODUCT_ID, [
    collection(0x01, 0x02, [], [vendorCollection()]),
  ]);
  assert.equal(RedragonM916ProHidClient.isSupported(nested), true);
  // The M690 PRO's own ids belong to its driver, not this one.
  assert.equal(RedragonM916ProHidClient.isSupported(device(0x258a, 0x002e, [vendorCollection()])), false);
  assert.equal(RedragonM916ProHidClient.isSupported(device(0x258a, 0x002f, [vendorCollection()])), false);
  // The dongle ids are not claimed here; their protocol is unknown.
  for (const productId of REDRAGON_M916_PRO_DONGLE_PRODUCT_IDS) {
    assert.equal(RedragonM916ProHidClient.isSupported(device(0x3554, productId, [vendorCollection()])), false);
  }
  // Without either report the shape does not match.
  assert.equal(
    RedragonM916ProHidClient.isSupported(device(
      REDRAGON_M916_PRO_VENDOR_ID,
      REDRAGON_M916_PRO_CONTROL_PRODUCT_ID,
      [collection(REDRAGON_M916_PRO_USAGE_PAGE, REDRAGON_M916_PRO_USAGE, [5, 7])],
    )),
    false,
  );
  assert.equal(
    RedragonM916ProHidClient.isSupported(device(
      REDRAGON_M916_PRO_VENDOR_ID,
      REDRAGON_M916_PRO_CONTROL_PRODUCT_ID,
      [collection(REDRAGON_M916_PRO_USAGE_PAGE, REDRAGON_M916_PRO_USAGE, [7, 8])],
    )),
    false,
  );
  // Same reports on another usage page are not the vendor collection.
  assert.equal(
    RedragonM916ProHidClient.isSupported(device(
      REDRAGON_M916_PRO_VENDOR_ID,
      REDRAGON_M916_PRO_CONTROL_PRODUCT_ID,
      [collection(0xff01, 0x01, [5, 7, 8])],
    )),
    false,
  );
});

test("the registry routes 258a:0049 to the M916 client and the dongle ids to the 3554 client", () => {
  const client = createSupportedClient(m916Device());
  assert.ok(client instanceof RedragonM916ProHidClient);
  assert.equal(deviceBrand(client), "Redragon");
  // The dongle, shaped the way the Pulsar catch-all used to swallow it
  // (one input and one output report 8 on 0xff02:0x0002), is claimed by
  // the M916 3554 client now (v2: the two hardware-test logs proved the
  // Pulsar report-8 driver reads and writes both paths), never by Pulsar.
  for (const productId of REDRAGON_M916_PRO_DONGLE_PRODUCT_IDS) {
    const dongle = {
      vendorId: 0x3554,
      productId,
      productName: "Redragon King M916 Pro 4K",
      collections: [{
        usagePage: 0xff02,
        usage: 2,
        children: [],
        featureReports: [],
        inputReports: [{ reportId: 8, items: [{ reportCount: 16, reportSize: 8 }] }],
        outputReports: [{ reportId: 8, items: [{ reportCount: 16, reportSize: 8 }] }],
      }],
    } as unknown as HIDDevice;
    const dongleClient = createSupportedClient(dongle);
    assert.ok(dongleClient instanceof RedragonM916Pro3554HidClient, `0x${productId.toString(16)}`);
    assert.equal(deviceBrand(dongleClient), "Redragon");
  }
});

/** A fake device that records feature-report traffic and answers identify, or stalls it. */
function fakeDevice(identifyReply: Uint8Array | null): HIDDevice & { sent: Array<{ reportId: number; bytes: number[] }> } {
  const sent: Array<{ reportId: number; bytes: number[] }> = [];
  return {
    vendorId: REDRAGON_M916_PRO_VENDOR_ID,
    productId: REDRAGON_M916_PRO_CONTROL_PRODUCT_ID,
    productName: "Redragon King M916 Pro 4K",
    collections: [vendorCollection()],
    opened: false,
    sent,
    async open() { (this as { opened: boolean }).opened = true; },
    async close() { (this as { opened: boolean }).opened = false; },
    async sendFeatureReport(reportId: number, data: BufferSource) {
      sent.push({ reportId, bytes: [...new Uint8Array(data as ArrayBuffer)] });
    },
    async receiveFeatureReport(_reportId: number) {
      if (identifyReply === null) throw new Error("stall");
      return new DataView(identifyReply.buffer.slice(identifyReply.byteOffset, identifyReply.byteOffset + identifyReply.byteLength));
    },
  } as unknown as HIDDevice & { sent: Array<{ reportId: number; bytes: number[] }> };
}

test("getDpiOptions offers nothing: the DPI table is unconfirmed", () => {
  assert.deepEqual(new RedragonM916ProHidClient(m916Device()).getDpiOptions(), []);
});

test("readStatus is identity-only and never writes when the identify read stalls", async () => {
  const fake = fakeDevice(null);
  const status = await new RedragonM916ProHidClient(fake).readStatus();
  assert.equal(status.brand, "Redragon");
  assert.equal(status.name, "Redragon King M916 Pro 4K");
  assert.equal(status.ui?.settingsReady, false);
  assert.equal(status.ui?.valuesVerified, false);
  assert.equal(status.dpi, 0);
  assert.equal(status.pollingRateHz, 0);
  assert.equal(status.batteryPercent, null);
  assert.equal(status.batteryState, "Unknown");
  assert.match(status.connectionDetail ?? "", /capture is needed/);
  assert.match(status.ui?.statusNote ?? "", /UNVERIFIED/);
  // Exactly one read-only command (identify 0x01 on report 5); no writes.
  // The frame sent is the 7 bytes after the report id, as WebHID wants.
  assert.equal(fake.sent.length, 1);
  assert.equal(fake.sent[0]?.reportId, REDRAGON_M916_PRO_COMMAND_REPORT_ID);
  assert.deepEqual(fake.sent[0]?.bytes, [0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  assert.equal((fake as unknown as { sendReport?: unknown }).sendReport, undefined);
});

test("readStatus reports the identify answer without asserting an expected value", async () => {
  // Fixture bytes only: no capture has recorded what this mouse answers.
  const fake = fakeDevice(Uint8Array.of(0x05, 0x01, 0x41, 0x42, 0x43, 0x44, 0x00, 0x00));
  const status = await new RedragonM916ProHidClient(fake).readStatus();
  assert.match(status.connectionDetail ?? "", /"ABCD"/);
  assert.match(status.connectionDetail ?? "", /not yet known/);
  assert.equal(status.ui?.settingsReady, false);
  assert.equal(fake.sent.length, 1);
});
