import type { MouseStatus } from "../mouse-types.js";
import {
  REDRAGON_M916_PRO_3554_CONFIG_REPORT_ID,
  REDRAGON_M916_PRO_3554_CONFIG_USAGE,
  REDRAGON_M916_PRO_3554_CONFIG_USAGE_PAGE,
  REDRAGON_M916_PRO_3554_PRODUCTS,
  REDRAGON_M916_PRO_3554_PRODUCT_IDS,
  REDRAGON_M916_PRO_DONGLE_PRODUCT_ID,
  REDRAGON_M916_PRO_DONGLE_VENDOR_ID,
  type RedragonM916ProProduct,
} from "@openmouse/protocol/redragon";
import { PulsarHidClient } from "../pulsar/pulsar-hid.ts";

/**
 * Redragon King M916 Pro 4K on its `0x3554` paths — a PulsarHidClient
 * subclass, following the GravaStar precedent (a brand riding the shared
 * Pulsar report-8 protocol on CompX's vendor id).
 *
 * Evidence: the two OpenMouse hardware-test logs, 2026-12-04, BETA
 * v2.0.fe3, transport WebHID, both verdict pass.
 * - Cable-only (`3-ModeMousehardwaretest.json`, 20:40:13Z): `0x3554:0xf54d`,
 *   reported polling 1000 Hz, supported rates 125/250/500/1000, DPI 3100,
 *   battery 95% Charging, firmware "Mouse v2.18", lift-off Low. Flash
 *   write round-trip passed and restored 3100 DPI / 1000 Hz / Low.
 * - Dongle-only (`24GWirelessReceiverhardwaretest.json`, 20:42:18Z):
 *   `0x3554:0xf54f`, reported polling 1000 Hz, supported rates
 *   125/250/500/1000/2000/4000, DPI 3100, battery 100% Discharging,
 *   firmware "Mouse v2.18", lift-off Low. Flash write round-trip passed,
 *   including a 2000 Hz write read back before restoring 1000 Hz.
 *
 * The two Windows HID dumps (2026-12-04) add the USB revisions and the
 * full collection lists: cable `0x3554:0xf54d` is REV_0218, dongle
 * `0x3554:0xf54f` is REV_0215, and the dongle's MI_01 adds COL07
 * `0xff06:0x0002` and COL08 mouse (`0x0001:0x0002`) over the cable's
 * COL01-COL06. Claim logic is unchanged: the client already claimed
 * both PIDs with the `0xff02:0x0002` report-8 collection.
 *
 * So the `0x3554` device speaks the Pulsar report-8 protocol well enough
 * that the Pulsar driver read DPI, polling, battery, firmware and lift-off
 * on both paths and wrote them back. This client reuses that driver and
 * only rebrands the result: brand Redragon, name
 * "Redragon King M916 Pro 4K", and the per-PID polling-rate cap from the
 * logs (1000 Hz wired, 4000 Hz dongle). The Pulsar driver's own
 * device-info type byte already maps the two paths to those maxima; the
 * cap here is a second guard so a misreported type byte can never offer
 * 8000 Hz, or 2000/4000 Hz on the cable.
 *
 * What the logs do NOT prove, and this client does not claim:
 * - DPI 3100 and firmware "Mouse v2.18" are Pulsar decodes that survived
 *   a write round-trip, not independently verified Redragon facts. The
 *   status carries that caveat in `ui.statusNote`.
 * - No DPI stage list is known (`dpiStages` was null in both logs), no
 *   button map and no lighting layout are known, and no dongle firmware
 *   string exists ("Dongle firmware unavailable" in both logs). The
 *   inherited Pulsar button mappings, DPI options (the flat 50-step VGN
 *   list, which contains the logged 3100 DPI) and processing toggles are
 *   Pulsar-protocol decodes, offered because the round-trip passed, not
 *   because Redragon's own app was observed using them.
 * - Sampling did not confirm the reported rate on either path: avg 479 Hz
 *   cable and 142 Hz dongle vs reported 1000 Hz, both recorded as a skip.
 *   This client reports the read-back rate; it never claims a sampled rate.
 *
 * The SinoWealth control interface (`0x258a:0x0049`) is a different
 * client (`RedragonM916ProHidClient`, identify-only, unverified): it
 * appeared in Windows Device Manager and in both Windows HID dumps,
 * but in neither WebHID log. The dumps show it present on both cable
 * and dongle (REV_0104, identical instance IDs), with four `0xff00:
 * 0x01` collections (COL03, COL05, COL06, COL08); which of the four
 * carries feature reports 5, 7 and 8 is still unknown, because the
 * dumps give usage pages but not report ids.
 */
export class RedragonM916Pro3554HidClient extends PulsarHidClient {
  static override isSupported(device: HIDDevice): boolean {
    return device.vendorId === REDRAGON_M916_PRO_DONGLE_VENDOR_ID
      && REDRAGON_M916_PRO_3554_PRODUCT_IDS.includes(device.productId)
      && RedragonM916Pro3554HidClient.hasM916ConfigCollection(device)
      && PulsarHidClient.hasConfigCollection(device);
  }

  /** The `0xff02:0x0002` collection carrying input and output report 8, as both logs report it. */
  private static hasM916ConfigCollection(device: HIDDevice): boolean {
    return device.collections.some((collection) =>
      collection.usagePage === REDRAGON_M916_PRO_3554_CONFIG_USAGE_PAGE
      && collection.usage === REDRAGON_M916_PRO_3554_CONFIG_USAGE
      && collection.inputReports.some((report) => report.reportId === REDRAGON_M916_PRO_3554_CONFIG_REPORT_ID)
      && collection.outputReports.some((report) => report.reportId === REDRAGON_M916_PRO_3554_CONFIG_REPORT_ID));
  }

  product(): RedragonM916ProProduct {
    return REDRAGON_M916_PRO_3554_PRODUCTS.get(this.device.productId)!;
  }

  isWireless(): boolean {
    return this.device.productId === REDRAGON_M916_PRO_DONGLE_PRODUCT_ID;
  }

  /** The per-PID polling rates from the two logs: 125-1000 wired, 125-4000 dongle. */
  supportedPollingRates(): readonly number[] {
    return this.product().pollingRates ?? [];
  }

  override async readStatus(): Promise<MouseStatus> {
    const status = await super.readStatus();
    const rates = this.supportedPollingRates();
    return {
      ...status,
      brand: "Redragon",
      name: "Redragon King M916 Pro 4K",
      // Never offer a rate the log for this PID did not report, even if
      // the device-info type byte maps to a higher maximum.
      supportedPollingRates: (status.supportedPollingRates ?? []).filter((rate) => rates.includes(rate)),
      ui: {
        ...status.ui,
        // Keep the inherited family "pulsar": the app's traits map turns
        // the advanced section (sleep, debounce, processing) on for that
        // family, and this client reuses exactly those Pulsar flash fields.
        // GravaStar keeps the same family for the same reason.
        statusNote: "Pulsar-protocol decode: DPI, polling, battery and firmware were read through the Pulsar report-8 driver and survived a flash write round-trip on both paths, but are not independently verified Redragon values. Sampling did not confirm the reported polling rate on either path.",
      },
      connectionDetail: `${this.isWireless() ? "2.4 GHz receiver" : "Wired"} · ${status.connectionDetail}`,
    };
  }

  override async setPollingRate(pollingRateHz: number): Promise<number> {
    const max = this.product().maxPollingHz;
    if (max !== null && pollingRateHz > max) {
      throw new Error(`This connection supports at most ${max} Hz.`);
    }
    return await super.setPollingRate(pollingRateHz);
  }
}
