import type { MouseStatus } from "../mouse-types.js";
import {
  REDRAGON_M916_PRO_BLOCK_REPORT_ID,
  REDRAGON_M916_PRO_CMD_IDENTIFY,
  REDRAGON_M916_PRO_COMMAND_REPORT_ID,
  REDRAGON_M916_PRO_PRODUCTS,
  REDRAGON_M916_PRO_USAGE,
  REDRAGON_M916_PRO_USAGE_PAGE,
  REDRAGON_M916_PRO_VENDOR_ID,
  redragonM916ProDecodeIdentity,
  redragonM916ProEncodeCommand,
  type RedragonM916ProProduct,
} from "@openmouse/protocol/redragon";

/** The vendor app reads an answer 50-60 ms after sending its command; match it. */
const COMMAND_DELAY_MS = 60;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function hasVendorReports(collections: readonly HIDCollectionInfo[], found = new Set<number>()): Set<number> {
  for (const collection of collections) {
    if (collection.usagePage === REDRAGON_M916_PRO_USAGE_PAGE && collection.usage === REDRAGON_M916_PRO_USAGE) {
      for (const report of collection.featureReports ?? []) found.add(report.reportId);
    }
    hasVendorReports(collection.children ?? [], found);
  }
  return found;
}

/**
 * Redragon King M916 Pro 4K (`258a:0049`) WebHID control — UNVERIFIED
 * scaffold, not a working driver.
 *
 * The evidence so far is the user-reported Windows Device Manager id
 * `HID\VID_258A&PID_0049&MI_01&COL07` plus the two Windows HID dumps
 * (2026-12-04, `m916-hid-dump-20261204-185650.txt` cable, 24 entries,
 * and `m916-hid-dump-20261204-185824.txt` dongle, 26 entries): `0x258a:
 * 0x0049` REV_0104 is present on BOTH cable and dongle, with identical
 * instance IDs, and MI_01 has FOUR vendor collections, all usage
 * `0xff00:0x01` (COL03, COL05, COL06, COL08). The dumps give usage
 * pages but not report ids, so which of the four collections carries
 * feature reports 5, 7 and 8 is still unknown; `hasVendorReports`
 * below aggregates report ids across all four, a stopgap, not a
 * verified single-collection shape.
 *
 * That id shares the SinoWealth vendor id with the Redragon M690 PRO,
 * so this client claims the device ONLY when it also exposes the M690
 * PRO's `0xff00:0x01` vendor collection with feature reports 5 and 8,
 * and it then does exactly one read-only thing: it tries the
 * SinoWealth identify command (`0x01` on feature report 5) and reports
 * whatever ASCII answer comes back, without comparing it against any
 * expected value, because no capture has recorded what this mouse
 * answers. Claim logic is unchanged by the dumps: the client already
 * claimed `0x258a:0x0049` in either mode, and the dumps confirm that
 * is the right shape, present on both paths.
 *
 * It never reads a settings block, never writes anything, and exposes no
 * DPI, polling-rate, lighting or button setters: the block layout, the
 * model byte, the DPI table and the polling table are all unknown, and
 * writing the M690 PRO's layout into a different mouse could corrupt its
 * settings. Until a hardware capture confirms the protocol (see
 * `docs/redragon-m916-pro-testing.md`), `readStatus()` returns an
 * identity-only status with the settings grid hidden.
 *
 * The 4K dongle (`3554:f54f`, also seen as `3554:f54d`) is deliberately NOT
 * claimed here: its protocol is unknown, and the Pulsar catch-all must
 * exclude those ids rather than misreading the dongle as a Pulsar receiver.
 */
export class RedragonM916ProHidClient {
  readonly device: HIDDevice;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(device: HIDDevice) {
    this.device = device;
  }

  static isSupported(device: HIDDevice): boolean {
    if (device.vendorId !== REDRAGON_M916_PRO_VENDOR_ID) return false;
    if (!REDRAGON_M916_PRO_PRODUCTS.has(device.productId)) return false;
    const reports = hasVendorReports(device.collections);
    return reports.has(REDRAGON_M916_PRO_BLOCK_REPORT_ID) && reports.has(REDRAGON_M916_PRO_COMMAND_REPORT_ID);
  }

  product(): RedragonM916ProProduct {
    return REDRAGON_M916_PRO_PRODUCTS.get(this.device.productId)!;
  }

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
  }

  async close(): Promise<void> {
    if (this.device.opened) await this.device.close();
  }

  /**
   * No DPI options are known yet: the DPI table is unconfirmed, so the
   * panel offers none rather than a guessed list.
   */
  getDpiOptions(): number[] {
    return [];
  }

  /**
   * Identity only: the mouse's name and, when readable, its identify
   * answer. No settings are read or written.
   */
  async readStatus(): Promise<MouseStatus> {
    return await this.run(async () => {
      await this.open();
      const identity = await this.identify().catch(() => null);
      const name = `Redragon ${this.product().name}`;
      return {
        brand: "Redragon",
        name,
        ui: {
          family: "redragon-m916-pro",
          settingsReady: false,
          valuesVerified: false,
          hideProcessingCard: true,
          defaultDisplayName: name,
          statusNote: "UNVERIFIED driver scaffold: this mouse is recognised by its USB id only. No DPI, polling rate, battery or lighting values are read yet, and nothing is written to the mouse until a hardware capture confirms its protocol.",
        },
        batteryPercent: null,
        batteryState: "Unknown",
        dpi: 0,
        pollingRateHz: 0,
        activeProfile: null,
        // 0x258a:0x0049 is present on both cable and dongle (Windows
        // HID dumps, 2026-12-04). Which of the four 0xff00:0x01
        // collections carries the identify command is still unknown.
        connectionDetail: identity === null
          ? "Identify answer unreadable here (report-5 reads stall in browsers, as on the M690 PRO); a protocol capture is needed."
          : `SinoWealth identify answer "${identity}" (unverified; the expected value for this mouse is not yet known).`,
        liftOffDistance: null,
        firmware: [],
      };
    });
  }

  /**
   * The SinoWealth identify command on feature report 5, or null when the
   * mouse does not answer it here. Read-only; the answer is reported, never
   * asserted against an expected model id.
   */
  private async identify(): Promise<string | null> {
    await this.device.sendFeatureReport(
      REDRAGON_M916_PRO_COMMAND_REPORT_ID,
      redragonM916ProEncodeCommand(REDRAGON_M916_PRO_CMD_IDENTIFY).slice(1).buffer as ArrayBuffer,
    );
    await sleep(COMMAND_DELAY_MS);
    const view = await this.device.receiveFeatureReport(REDRAGON_M916_PRO_COMMAND_REPORT_ID);
    const bytes = new Uint8Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
    // WebHID keeps or strips the report id depending on platform; normalise to "id first".
    const framed = bytes[0] === REDRAGON_M916_PRO_COMMAND_REPORT_ID
      ? bytes
      : Uint8Array.of(REDRAGON_M916_PRO_COMMAND_REPORT_ID, ...bytes);
    return redragonM916ProDecodeIdentity(framed);
  }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation, operation);
    this.queue = result.then(() => undefined, () => undefined);
    return await result;
  }
}
