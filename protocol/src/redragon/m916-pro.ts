/**
 * Redragon King M916 Pro 4K — UNVERIFIED scaffold, not a working driver.
 *
 * Display name is "King", not "K1ng": the owner wrote King several times
 * (2026-12-04) and wants no "1" replacing the "i", even though the retail
 * stylisation is "K1ng". The upstream supported-devices list still says
 * "K1ng M916 Pro 4K"; the app's hardware-test crosscheck normalises
 * "k1ng" to "king" so the renamed driver name still matches that entry.
 *
 * What is known (user-reported Windows Device Manager ids, 2026-12-04):
 * - `HID\VID_258A&PID_0049&MI_01&COL07` — a SinoWealth (`0x258a`) control
 *   interface, the same vendor id as the Redragon M690 PRO (`0x258a:0x002e`
 *   wired / `0x002f` receiver).
 * - `HID\VID_3554&PID_F54F&MI_01&COL08` and `HID\VID_3554&PID_F54F&MI_02` —
 *   the 4K dongle under CompX's shared vendor id (`0x3554`). A second id,
 *   `0x3554:0xf54d`, is the wired PID: the cable-only hardware-test log
 *   (below) shows it, so it is a separate wired PID, not the same dongle
 *   seen differently.
 *
 * What the two OpenMouse hardware-test logs proved (2026-12-04, BETA
 * v2.0.fe3, transport WebHID, both verdict pass):
 * - Cable-only (`workspace/user/files/3-ModeMousehardwaretest.json`,
 *   20:40:13Z, 17.9 s): the mouse appears as `0x3554:0xf54d`, so `0xf54d`
 *   is the WIRED pid. Reported polling 1000 Hz, supported rates
 *   125/250/500/1000, DPI 3100, battery 95% Charging, firmware
 *   "Mouse v2.18", lift-off Low, collections `0xFF05:0x0000`,
 *   `0xFF03:0x0000`, `0x000C:0x0001`, `0xFF02:0x0002`, `0xFF04:0x0002`.
 *   Flash write round-trip passed and restored 3100 DPI / 1000 Hz / Low.
 *   Sampling was skipped at avg 479 Hz vs reported 1000 Hz.
 * - Dongle-only (`workspace/user/files/24GWirelessReceiverhardwaretest.json`,
 *   20:42:18Z, 18.1 s): the receiver appears as `0x3554:0xf54f`, so
 *   `0xf54f` is the DONGLE pid. Reported polling 1000 Hz, supported rates
 *   125/250/500/1000/2000/4000, DPI 3100, battery 100% Discharging,
 *   firmware "Mouse v2.18", lift-off Low, the same five collections plus
 *   `0xFF06:0x0002`. Flash write round-trip passed, including a 2000 Hz
 *   write read back before restoring 1000 Hz. Sampling was skipped at avg
 *   142 Hz vs reported 1000 Hz.
 * - Neither log contains `0x258a:0x0049`: that id appears in Windows Device
 *   Manager only, not in either WebHID log.
 *
 * What the two Windows HID dumps proved (2026-12-04, PowerShell
 * `Get-PnpDevice`, read-only, no vendor software):
 * - Cable (`workspace/user/files/m916-hid-dump-20261204-185650.txt`,
 *   18:56:50, 24 matching entries): `USB VID_258A PID_0049 REV_0104`
 *   and `USB VID_3554 PID_F54D REV_0218` are BOTH present.
 * - Dongle (`workspace/user/files/m916-hid-dump-20261204-185824.txt`,
 *   18:58:24, 26 matching entries): `USB VID_258A PID_0049 REV_0104`
 *   and `USB VID_3554 PID_F54F REV_0215` are BOTH present. The dongle
 *   run is dongle-only: a photo (`workspace/user/media_library/image/
 *   IMG_8940.jpeg`) shows the mouse wireless with no cable attached and
 *   the dongle on its extension cable. An earlier doubt that the dongle
 *   run was not cable-free was wrong and is corrected here.
 * - Corrected conclusion: `0x258a:0x0049` REV_0104 is present on BOTH
 *   cable and dongle, with identical instance IDs in both dumps. It is
 *   not cable-only, not dongle-only, and not a cable/dongle switch: the
 *   `0x3554` PID is what changes with the mode (`0xf54d` wired,
 *   `0xf54f` dongle).
 * - `0x258a:0x0049` MI_01 has FOUR vendor collections, all usage
 *   `0xff00:0x01`: COL03, COL05, COL06 and COL08, plus COL07 mouse
 *   (`0x0001:0x0002`), COL01 system controller (`0x0001:0x0080`),
 *   COL02 consumer (`0x000c:0x0001`) and COL04 keyboard
 *   (`0x0001:0x0006`). MI_00 is a keyboard (`0x0001:0x0006`). The
 *   dumps give usage pages but NOT report ids, so which of the four
 *   `0xff00:0x01` collections carries feature reports 5, 7 and 8 is
 *   still unknown. Note `hasVendorReports` in
 *   `src/drivers/redragon/m916-pro-hid.ts` aggregates report ids
 *   across all four collections, so it can claim the device even if
 *   reports 5 and 8 live on different collections; that aggregation
 *   is a known limitation, not a verified single-collection shape.
 * - `0x3554` MI_01 on the dongle adds COL07 `0xff06:0x0002` and COL08
 *   mouse (`0x0001:0x0002`) over the cable's COL01-COL06; the cable
 *   has no COL07/COL08 on MI_01. Cable REV is `0218`, dongle REV is
 *   `0215`.
 * - The cable dump's script count line ("Matching devices found: 1")
 *   was wrong: `$matches` is a reserved PowerShell variable. The list
 *   itself shows 24 matching entries on cable and 26 on dongle; the
 *   script was fixed after the cable dump.
 *
 * What those values are: Pulsar report-8 decodes. The Pulsar driver read
 * DPI, polling, battery, firmware and lift-off on both paths and its flash
 * write round-trip passed on both, so the `0x3554` device speaks the
 * Pulsar report-8 protocol well enough for that driver to work — but the
 * values are still Pulsar decodes that survived a round-trip, not
 * independently verified Redragon facts. DPI 3100, firmware "Mouse v2.18"
 * and the polling values must not be quoted as Redragon-verified, and the
 * sampling skips mean 1000 Hz was NOT confirmed by measurement on either
 * path (479 Hz cable, 142 Hz dongle). No DPI stage list, no button map,
 * no lighting layout and no dongle firmware string are known; do not
 * invent any of them.
 *
 * What is NOT known: everything else. No USBPcap capture, no report
 * descriptor for `0x258a:0x0049`, no identify reply, no settings block
 * for that interface, no DPI table, no battery behaviour beyond the two
 * log snapshots. The `0x258a:0x0049` interface is assumed to share the
 * SinoWealth bank framing of the M690 PRO (libratbag's
 * `driver-sinowealth.c`, MIT: a short command on feature report 5 selects
 * what feature report 8 answers) ONLY because the vendor id and the
 * `0xff00:0x01` collection shape match that family; that assumption is
 * unconfirmed, and the driver in `src/drivers/redragon/m916-pro-hid.ts`
 * refuses to read or write any settings block until a capture proves the
 * layout. No byte in this file is a guess at the M916's own protocol.
 *
 * Do not set `verified: true` on any product below until the exact PID
 * and connection path have been exercised on hardware beyond these two
 * logs (see `docs/redragon-m916-pro-testing.md`).
 */

export interface RedragonM916ProProduct {
  name: string;
  /**
   * Which physical path this PID is. `0x258a:0x0049` is "Both": the two
   * Windows HID dumps (2026-12-04) show it present on cable and on
   * dongle, with identical instance IDs.
   */
  connection: "Wired" | "Wireless" | "Both" | "Unknown";
  /** True only after the exact PID and path were exercised on hardware. */
  verified: boolean;
  /** Highest DPI the mouse offers. TBD: do not invent. */
  maxDpi: number | null;
  /** Highest polling rate the mouse offers. TBD: do not invent. */
  maxPollingHz: number | null;
  /**
   * Polling rates the hardware-test log reported for this PID, if any.
   * Empty for the SinoWealth control interface: no log has shown it.
   */
  pollingRates?: readonly number[];
}

export const REDRAGON_M916_PRO_VENDOR_ID = 0x258a; // SinoWealth
export const REDRAGON_M916_PRO_CONTROL_PRODUCT_ID = 0x0049;
/**
 * USB revision from both Windows HID dumps (2026-12-04): `0x258a:0x0049`
 * is REV_0104 on cable and on dongle, with identical instance IDs.
 */
export const REDRAGON_M916_PRO_CONTROL_REVISION = 0x0104;
/** Cable dump: `0x3554:0xf54d` is REV_0218. Dongle dump: `0x3554:0xf54f` is REV_0215. */
export const REDRAGON_M916_PRO_WIRED_REVISION = 0x0218;
export const REDRAGON_M916_PRO_DONGLE_REVISION = 0x0215;

/**
 * The `0x3554` paths, settled by the two hardware-test logs (2026-12-04):
 * `0xf54d` is the WIRED pid (cable-only log, 20:40:13Z), `0xf54f` is the
 * DONGLE pid (dongle-only log, 20:42:18Z). Both speak the Pulsar report-8
 * protocol well enough that the Pulsar driver read and wrote them; the
 * driver in `src/drivers/redragon/m916-pro-3554-hid.ts` subclasses it.
 * `verified` stays false: the log values are Pulsar decodes that survived
 * a write round-trip, not independently verified Redragon facts.
 */
export const REDRAGON_M916_PRO_DONGLE_VENDOR_ID = 0x3554;
export const REDRAGON_M916_PRO_WIRED_PRODUCT_ID = 0xf54d;
export const REDRAGON_M916_PRO_DONGLE_PRODUCT_ID = 0xf54f;
export const REDRAGON_M916_PRO_DONGLE_PRODUCT_IDS: readonly number[] = [0xf54f, 0xf54d];

/** Cable log: supported rates 125/250/500/1000. No 2000/4000 on cable. */
export const REDRAGON_M916_PRO_WIRED_POLLING_RATES: readonly number[] = [125, 250, 500, 1000];
/** Dongle log: supported rates 125/250/500/1000/2000/4000. 4000 Hz is real here only. */
export const REDRAGON_M916_PRO_DONGLE_POLLING_RATES: readonly number[] = [125, 250, 500, 1000, 2000, 4000];

export const REDRAGON_M916_PRO_PRODUCTS: ReadonlyMap<number, RedragonM916ProProduct> = new Map([
  [REDRAGON_M916_PRO_CONTROL_PRODUCT_ID, {
    name: "King M916 Pro 4K",
    connection: "Both",
    verified: false,
    maxDpi: null,
    maxPollingHz: null,
    pollingRates: [],
  }],
]);

/** The `0x3554` products, keyed by PID. The SinoWealth map above is separate. */
export const REDRAGON_M916_PRO_3554_PRODUCTS: ReadonlyMap<number, RedragonM916ProProduct> = new Map([
  [REDRAGON_M916_PRO_WIRED_PRODUCT_ID, {
    name: "King M916 Pro 4K",
    connection: "Wired",
    verified: false,
    maxDpi: null,
    maxPollingHz: 1000,
    pollingRates: REDRAGON_M916_PRO_WIRED_POLLING_RATES,
  }],
  [REDRAGON_M916_PRO_DONGLE_PRODUCT_ID, {
    name: "King M916 Pro 4K",
    connection: "Wireless",
    verified: false,
    maxDpi: null,
    maxPollingHz: 4000,
    pollingRates: REDRAGON_M916_PRO_DONGLE_POLLING_RATES,
  }],
]);

export const REDRAGON_M916_PRO_3554_PRODUCT_IDS: readonly number[] = [...REDRAGON_M916_PRO_3554_PRODUCTS.keys()];

/**
 * The report-8 command collection on both `0x3554` paths, as the two logs
 * report it: usage `0xff02:0x0002` carrying input and output report 8.
 * The dongle log adds `0xff06:0x0002`; the cable log does not have it.
 */
export const REDRAGON_M916_PRO_3554_CONFIG_USAGE_PAGE = 0xff02;
export const REDRAGON_M916_PRO_3554_CONFIG_USAGE = 0x0002;
export const REDRAGON_M916_PRO_3554_CONFIG_REPORT_ID = 8;

export const REDRAGON_M916_PRO_PRODUCT_IDS: readonly number[] = [...REDRAGON_M916_PRO_PRODUCTS.keys()];

/**
 * Vendor collection the M690 PRO exposes on USB interface 1, carrying
 * feature reports 5, 7 and 8. The M916 driver requires this exact shape on
 * `0x258a:0x0049` before it claims the device; if the collection differs,
 * the device is not this mouse's control interface and is left alone.
 *
 * The M916 has FOUR such collections on MI_01 (COL03, COL05, COL06,
 * COL08, all `0xff00:0x01`, per the two Windows HID dumps, 2026-12-04),
 * and the dumps give usage pages but not report ids, so which of the
 * four carries feature reports 5, 7 and 8 is still unknown. Until a
 * report-descriptor capture names the collection, the driver aggregates
 * report ids across all four (see `hasVendorReports`); that is a
 * deliberate stopgap, not a verified single-collection shape.
 */
export const REDRAGON_M916_PRO_USAGE_PAGE = 0xff00;
export const REDRAGON_M916_PRO_USAGE = 0x01;
/** 7-byte feature report: commands and their short answers. */
export const REDRAGON_M916_PRO_COMMAND_REPORT_ID = 5;
export const REDRAGON_M916_PRO_COMMAND_LENGTH = 8;
/** 519-byte feature report: settings and button blocks, IF the M690 PRO's bank layout holds. */
export const REDRAGON_M916_PRO_BLOCK_REPORT_ID = 8;
export const REDRAGON_M916_PRO_BLOCK_LENGTH = 520;

export const REDRAGON_M916_PRO_CMD_IDENTIFY = 0x01;

/** A 7-byte command frame, report id first: `[05 cmd 00 00 00 00 00 00]`. */
export function redragonM916ProEncodeCommand(command: number): Uint8Array {
  const frame = new Uint8Array(REDRAGON_M916_PRO_COMMAND_LENGTH);
  frame[0] = REDRAGON_M916_PRO_COMMAND_REPORT_ID;
  frame[1] = command;
  return frame;
}

/** Throws unless `reply` is report 5 answering `command`. */
export function redragonM916ProCheckCommandReply(reply: Uint8Array, command: number): void {
  if (reply.length < 4 || reply[0] !== REDRAGON_M916_PRO_COMMAND_REPORT_ID || reply[1] !== command) {
    throw new Error(`The Redragon King M916 Pro 4K answered command 0x${command.toString(16)} with ${hex(reply.subarray(0, 8))}.`);
  }
}

/**
 * `[05 01 .. .. .. .. ..]` -> the ASCII model id, if the mouse answers the
 * identify command at all. The expected value is UNKNOWN: do not compare
 * the answer against any string until a capture records what this mouse
 * actually returns.
 */
export function redragonM916ProDecodeIdentity(reply: Uint8Array): string {
  redragonM916ProCheckCommandReply(reply, REDRAGON_M916_PRO_CMD_IDENTIFY);
  return String.fromCharCode(...reply.subarray(2, 6));
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join(" ");
}
