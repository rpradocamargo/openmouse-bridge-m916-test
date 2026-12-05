# Redragon King M916 Pro 4K testing notes

v2: the two OpenMouse hardware-test logs below settle the `0x3554` paths.
v3: the two Windows HID dumps below settle where `0x258a:0x0049` lives:
present on BOTH cable and dongle. The `0x258a:0x0049` control interface
is still UNVERIFIED: no USBPcap trace, no report descriptor, no identify
reply, no settings block for it. Do not set `verified: true` on any
product until the exact PID and connection path have been exercised on
hardware beyond these logs and dumps.

The official Redragon software for this mouse is reported by the owner to
contain malware, so it must NOT be installed on a main machine. Capture
only with the vendor app inside a disposable VM (or on a spare machine),
or with no vendor app at all: the OpenMouse hardware-test page and Bridge
diagnostics already report the live descriptors, and a USBPcap/Wireshark
trace of the mouse merely being plugged in and moved needs no vendor
software.

## Known

| Item | Value | Source |
| --- | --- | --- |
| Control interface | `HID\VID_258A&PID_0049&MI_01&COL07` | Owner's Windows Device Manager, 2026-12-04 |
| Control interface, both paths | `0x258a:0x0049` REV_0104, present on cable AND dongle, identical instance IDs; MI_01 has four `0xff00:0x0001` collections (COL03, COL05, COL06, COL08) | Windows HID dumps, 2026-12-04 18:56:50 cable and 18:58:24 dongle |
| Wired / dongle revisions | `0x3554:0xf54d` REV_0218 (cable), `0x3554:0xf54f` REV_0215 (dongle); dongle MI_01 adds COL07 `0xff06:0x0002` and COL08 mouse | Windows HID dumps, 2026-12-04 |
| 4K dongle (Device Manager) | `HID\VID_3554&PID_F54F&MI_01&COL08`, `HID\VID_3554&PID_F54F&MI_02` | Owner's Windows Device Manager, 2026-12-04 |
| Wired PID | `0x3554:0xf54d` | Cable-only hardware-test log, 2026-12-04 20:40:13Z |
| Dongle PID | `0x3554:0xf54f` | Dongle-only hardware-test log, 2026-12-04 20:42:18Z |
| Vendor id `0x258a` | SinoWealth, same as the Redragon M690 PRO | M690 PRO captures (`docs/redragon-m690-pro-testing.md`) |
| Vendor id `0x3554` | CompX, shared by Pulsar/VGN/Teevolution/Lamzu/Scyrox/Zaopin/ATK hardware | `src/drivers/pulsar/pulsar-hid.ts` |

## What the two hardware-test logs showed

Both logs (BETA v2.0.fe3, transport WebHID, verdict pass) were read by
the Pulsar report-8 driver, so every value below is a Pulsar decode that
survived a flash write round-trip, not an independently verified
Redragon fact. DPI 3100, firmware "Mouse v2.18" and the polling values
must not be quoted as Redragon-verified, and sampling did not confirm
1000 Hz on either path.

| Item | Cable-only (`3-ModeMousehardwaretest.json`, 20:40:13Z, 17.9 s) | Dongle-only (`24GWirelessReceiverhardwaretest.json`, 20:42:18Z, 18.1 s) |
| --- | --- | --- |
| VID:PID | `0x3554:0xf54d`, "3-Mode Mouse" | `0x3554:0xf54f`, "2.4G Wireless Receiver" |
| Collections | `0xFF05:0x0000`, `0xFF03:0x0000`, `0x000C:0x0001`, `0xFF02:0x0002`, `0xFF04:0x0002` | Same five, plus `0xFF06:0x0002` |
| Reported polling | 1000 Hz | 1000 Hz |
| Supported rates | 125/250/500/1000 | 125/250/500/1000/2000/4000 |
| DPI | 3100 | 3100 |
| Battery | 95% Charging | 100% Discharging |
| Firmware | Mouse v2.18, Dongle firmware unavailable | Mouse v2.18, Dongle firmware unavailable |
| Lift-off | Low | Low |
| Flash write | Passed, restored 3100 DPI / 1000 Hz / Low | Passed, wrote 2000 Hz then restored 1000 Hz, restored 3100 DPI / Low |
| Sampling | Skipped, avg 479 Hz vs reported 1000 Hz | Skipped, avg 142 Hz vs reported 1000 Hz |
| Link / wireless battery | Skipped | Skipped |

Settled by these logs: `0xf54d` is the wired PID, `0xf54f` is the dongle
PID, and 4000 Hz is real on the dongle path only (cable max 1000 Hz).
Neither log contains `0x258a:0x0049`.

## What the two Windows HID dumps showed (v3, 2026-12-04)

Read-only PowerShell `Get-PnpDevice` dumps, no vendor software.

| Item | Cable (`m916-hid-dump-20261204-185650.txt`, 18:56:50, 24 matching entries) | Dongle (`m916-hid-dump-20261204-185824.txt`, 18:58:24, 26 matching entries) |
| --- | --- | --- |
| USB composites present | `USB VID_258A PID_0049 REV_0104` and `USB VID_3554 PID_F54D REV_0218` | `USB VID_258A PID_0049 REV_0104` and `USB VID_3554 PID_F54F REV_0215` |
| `0x258a:0x0049` MI_01 | COL01 system controller `0x0001:0x0080`, COL02 consumer `0x000c:0x0001`, COL03 vendor `0xff00:0x0001`, COL04 keyboard `0x0001:0x0006`, COL05 vendor `0xff00:0x0001`, COL06 vendor `0xff00:0x0001`, COL07 mouse `0x0001:0x0002`, COL08 vendor `0xff00:0x0001`; MI_00 keyboard `0x0001:0x0006` | Identical: same instance IDs, same four `0xff00:0x0001` collections (COL03, COL05, COL06, COL08) |
| `0x3554` MI_01 | COL01 `0xff05:0x0000`, COL02 `0xff03:0x0000`, COL03 consumer, COL04 system controller, COL05 `0xff02:0x0002`, COL06 `0xff04:0x0002`; MI_00 keyboard, MI_02 mouse | Same COL01-COL06, plus COL07 `0xff06:0x0002` and COL08 mouse `0x0001:0x0002` |

Corrected conclusion: `0x258a:0x0049` REV_0104 is present on BOTH cable
and dongle, with identical instance IDs in both dumps. It is not
cable-only, not dongle-only, and not a cable/dongle switch: the `0x3554`
PID is what changes with the mode (`0xf54d` wired REV_0218, `0xf54f`
dongle REV_0215). The dongle dump is dongle-only: a photo
(`workspace/user/media_library/image/IMG_8940.jpeg`) shows the mouse
wireless with no cable attached and the dongle on its extension cable.
An earlier doubt that the dongle run was not cable-free was wrong and
is corrected here and in `M916-PRO-4K-REPORT.md`.

Still unknown after the dumps: which of the four `0xff00:0x0001`
collections carries feature reports 5, 7 and 8. The dumps give usage
pages but not report ids. A report-descriptor capture (step 2 below)
must name the collection before the driver's aggregated report-id
check can be narrowed to a single collection.

The cable dump's script count line ("Matching devices found: 1") was
wrong: `$matches` is a reserved PowerShell variable. The list itself
shows 24 matching entries on cable and 26 on dongle; the script was
fixed after the cable dump.

## Hypotheses to confirm or kill (do not build on them)

- `0x258a:0x0049` may share the M690 PRO's SinoWealth bank framing (short
  command on feature report 5, settings block on feature report 8), because
  the vendor id matches. It may equally be a newer SinoWealth generation
  with a different bank layout, different block length, or different
  command ids. The driver only sends the identify command (`0x01`) and
  refuses every settings read/write until a capture proves the layout.
- The Pulsar driver's DPI options (flat 50-step VGN list), button
  mappings and processing toggles are inherited by the M916 3554 client
  because the round-trip passed; they are not Redragon-verified. A DPI
  stage list, a button map and a lighting layout are still unknown.

## Capture plan (safe: no vendor software on a main machine)

1. The cable-only and dongle-only hardware-test logs are done (see the
   table above). Keep both files: `3-ModeMousehardwaretest.json` and
   `24GWirelessReceiverhardwaretest.json`.
2. Expose `0x258a:0x0049` outside Windows Device Manager. It never
   appeared in either WebHID log, but the two Windows HID dumps (v3
   above) now show it in Windows on both paths, with four `0xff00:0x01`
   collections (COL03, COL05, COL06, COL08). The next capture needs the
   report ids: Bridge diagnostics, node-hid enumeration, or a USB
   descriptor dump (USBPcap + Wireshark, or `usbhid-dump` / hidraw on
   Linux). Record its full report descriptor, interface numbers, and
   the report ids on each of the four collections. Confirm or refute
   the `0xff00:0x01` feature-5/8 shape, and name which collection
   carries it.
3. Read-only probe of `0x258a:0x0049` with node-hid or the Bridge
   diagnostics: send feature report 5 command `0x01`, read the reply, and
   record the exact bytes. That is the identify answer the driver reports;
   it is the first protocol fact this mouse can give without the vendor app.
4. Only if the identify answer and a report-8 settings block both match
   the M690 PRO's shape (report 8 answer to the config command, `a5`
   end marker, model byte at offset 9) may the block layout be compared
   against the M690 PRO's. Any difference means a new codec, not an edit
   to the M690 PRO's offsets.
5. If the vendor app must be run at all to learn the settings (DPI table,
   polling table, battery encoding), run it ONLY inside a disposable VM
   with USB passthrough for the mouse, snapshot before install, capture
   with USBPcap while changing one setting per Apply, and roll back the
   VM afterwards. Never install it on the owner's daily machine.
6. Still open, per path (cable / dongle): DPI range and stage list,
   whether the dongle answers while the mouse is off, the dongle
   firmware string, and a sampling run that actually confirms the
   reported polling rate (both logs so far skipped sampling).

## Files

- Codec constants: `src/redragon/m916-pro.ts`
- Driver (identify-only, SinoWealth path): `src/drivers/redragon/m916-pro-hid.ts`
- Driver (Pulsar-subclass, 0x3554 paths): `src/drivers/redragon/m916-pro-3554-hid.ts`
- Tests: `src/drivers/redragon/m916-pro.test.ts`,
  `src/drivers/redragon/m916-pro-3554.test.ts`,
  `src/drivers/pulsar/pulsar-hid.test.ts` (dongle exclusion)
- Registry + picker filter: `src/drivers/registry.ts`,
  `src/drivers/vendors.ts`
