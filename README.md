# OpenWrt `JIDU 6401` (`JIDU6J01`) Router Setup Guide & NetPulse 6J01

A generalized, privacy-safe **[OpenWrt 25.12.7](https://github.com/openwrt/openwrt/releases/tag/v25.12.7)** router migration and optimization toolkit (officially listed on the [OpenWrt Jio Table of Hardware](https://toh.openwrt.org/?view=normal&brand=jio) for **JioRouter AX6000 `JIDU 6401` / `JIDU6J01`**, MediaTek Filogic 830 `MT7986A`) paired with **NetPulse 6J01**—a responsive, read-only browser diagnostics and bufferbloat benchmarking lab hosted directly from `/docs` via GitHub Pages.

> **Live Web App (NetPulse 6J01):** **[https://biraj2004.github.io/Jio-JIDU-6J01-Config/](https://biraj2004.github.io/Jio-JIDU-6J01-Config/)**

---

## Quick Links

- **[Live Diagnostics Workbench — NetPulse 6J01](https://biraj2004.github.io/Jio-JIDU-6J01-Config/)** — Browser-based LAN/Wi-Fi hop, unloaded latency, download/upload loaded bufferbloat (`A+`–`F`), DNS-over-HTTPS, and SQM reference lab.
- **[Step-by-Step OpenWrt Router Replacement & Optimization Guide](./ROUTER-SETUP-GUIDE.md)** — Complete runbook covering pre-flight checks, second-hand hardware health auditing (NAND wear, ECC, thermals, PHY CRC), WSL flashing, **WAN MAC cloning** (zero ISP re-binding), RF & AQL (`2500/2500 µs`) tuning, optional `150 Mbps+` **SQM (`CAKE`)**, strictly **optional / approved-devices-only WireGuard Split-Tunnel VPN** with fail-closed kill switch (inactive by default; never forced as primary WAN), instant physical rollback, **[OpenWrt `25.12.7`](./scripts/fetch-and-upgrade-25.12.7.sh)** clean upgrade, and final **`Carbon Edge` UI overhaul**.
- **[Carbon Edge LuCI Theme](https://github.com/Biraj2004/luci-theme-carbon-edge)** *(based on [mrjoechen/luci-theme-carbon](https://github.com/mrjoechen/luci-theme-carbon))* — Isolated post-PIA UI theme heavily tested live on **`JioRouter AX6000 JIDU6J01`** (`OpenWrt 25.12`), enabling **OLED Black** by default on the router (with one-click switching to shipping `Carbon` Light/Dark/Auto), hiding **Carbon Edge Settings** from default Simple mode (available in `Pro → System`), keeping `Show detailed status` unexpanded by default, `Ctrl+K` fuzzy search, Privacy Mask, hold-to-confirm red actions, read-only WireGuard card, Wi-Fi Walk Test, and instant `Bootstrap` / `Carbon` / `Carbon Edge` switching *(provided as-is under Apache-2.0 with no warranty/liability for untested hardware)*.
- **[`docs/`](./docs)** — Static production build of **NetPulse 6J01** (served via GitHub Pages with zero Actions workflows).
- **[`web/`](./web)** — Source code (`Vite + React 19 + TypeScript + Tailwind CSS v4 + Motion + Phosphor Icons`).

---

## Supported JioRouter AX6000 Models & Official Firmware Links

Every JioRouter AX6000 model falls into **one of two completely separate hardware families**. **Never cross-flash firmware or flashing scripts between MediaTek (`6J01`/`6101`) and Qualcomm Snapdragon (`6J11`).**

| Hardware Family | Models / SKUs Covered | SoC & Target | OpenWrt Release Status | Official Links & Upgrade Path |
| :--- | :--- | :--- | :--- | :--- |
| **MediaTek Series (`JIDU6J01` / `6101`)** *(Audited in this repo: `JIDU 6401`)* | `JIDU6101` *(own ID)* · `JIDU6J01` (`6201`, **`6401`**, `6601`, `6701`) | MediaTek Filogic 830 (`MT7986A`) · `mediatek/filogic` *(`1× USB 3.0 xhci-mtk`, `5× 1 GbE`)* | **Official Stable [`25.12.7`](https://github.com/openwrt/openwrt/releases/tag/v25.12.7)** *(Kernel `6.12.122`, LuCI included)* | [25.12.7 MediaTek Downloads](https://downloads.openwrt.org/releases/25.12.7/targets/mediatek/filogic/) · [Firmware Selector (`jidu6j01`)](https://firmware-selector.openwrt.org/?version=25.12.7&target=mediatek%2Ffilogic&id=jiorouter_ax6000-jidu6j01) · [Upgrade Helper (`v25.12.7-r1`)](https://github.com/Biraj2004/Jio-JIDU-6J01-Config/releases/tag/v25.12.7-r1) · Upgrade cleanly via **Attended Sysupgrade / `owut`** |
| **Snapdragon Series (`JIDU6J11`)** *(1 SKU = 1 exact BDF image)* | `JIDU6111`, `JIDU6411`, `JIDU6611` *(`3.3V` UART)* · `JIDU6711`, `JIDU6811`, `JIDU6911` *(**`1.8V` UART**)* | Qualcomm Snapdragon `IPQ9554` + `QCN9074` · `qualcommbe/ipq95xx` *(`1× USB 3.0`, `5× 1 GbE`)* | **Official [`SNAPSHOT`](https://downloads.openwrt.org/snapshots/targets/qualcommbe/ipq95xx/)** only *(Kernel `6.18.71`, merged [PR #26498](https://github.com/openwrt/openwrt/pull/26498); **not** in `25.12.7`; no default LuCI)* | [SNAPSHOT `qualcommbe/ipq95xx`](https://downloads.openwrt.org/snapshots/targets/qualcommbe/ipq95xx/) · [Firmware Selector (`SNAPSHOT`, e.g. `jidu6111`)](https://firmware-selector.openwrt.org/?version=SNAPSHOT&target=qualcommbe%2Fipq95xx&id=jiorouter_ax6000-jidu6111) · [OpenWrt Jio ToH](https://toh.openwrt.org/?view=normal&brand=jio) · Pre-bundle `luci` + `luci-ssl` + `owut` in Firmware Selector and upgrade via **`owut upgrade`** |

> **Recommended Best Practice for `JIDU6J11` (Snapdragon) Owners:** Because OpenWrt `SNAPSHOT` omits LuCI by default and kernel `kmod-*` versions rotate daily, open **[Firmware Selector (`SNAPSHOT`)](https://firmware-selector.openwrt.org/)**, select your **exact** model SKU (`jiorouter_ax6000-jidu6111` / `6411` / `6611` / `6711` / `6811` / `6911`), expand **Customize installed packages**, add `luci luci-ssl owut luci-app-attendedsysupgrade mbim-utils kmod-usb-net-cdc-mbim kmod-usb-net-rndis kmod-usb-net-ipheth usbmuxd`, request a custom build, and always keep backups of `0:ART`, `MFG`, `0:BDF`, `rootfs_1`, `rootfs`, `customfs`, and U-Boot `printenv` before flashing. See **[ROUTER-SETUP-GUIDE.md](./ROUTER-SETUP-GUIDE.md)** for full SKU, UART (`3.3V` vs `1.8V`), driver (`ath11k` vs `mt76`), USB tethering, and Carbon Edge details.

---

## What NetPulse 6J01 Measures

| Stage / Feature | What It Tests | Why It Matters |
| :--- | :--- | :--- |
| **1. LAN / Wi-Fi Hop** | 15 local HTTP timing probes to your gateway (`http://192.168.1.1`, `192.168.0.1`, `10.0.0.1`, or custom URL) | Isolates wireless airtime jitter & wall attenuation from ISP issues *(run locally over `http://` via `npm run preview` to bypass browser HTTPS mixed-content blocks)* |
| **2. Unloaded Internet Ping** | 24 uncached probes (`min`, `median`, `avg`, `p95`, `max`, consecutive jitter, RFC-3550 jitter, packet loss %) | Establishes baseline latency stability before bandwidth saturation |
| **3. Download + Loaded Ping** | 3 concurrent `ReadableStream` download streams (`speed.cloudflare.com/__down`) while polling `cloudflare-dns.com` on an isolated HTTP/2 origin | Measures sustained/peak Mbps and download-induced queue bloat |
| **4. Upload + Loaded Ping** | 4 concurrent `XMLHttpRequest` (`4 MiB`) upload streams (`speed.cloudflare.com/__up`) with live `onprogress` + separate-origin ping | Measures upload Mbps and upload bufferbloat critical for gaming & video calls |
| **5. Bufferbloat Grade (`A+`–`F`) & Matrix** | Worst added latency (`+Δ ms = loaded median − idle median`), Gaming/Calls/4K/Web suitability, Speed vs. Bloat (`CAKE`) reference, interactive charts, and 6-point diagnostic matrix | Grades queue health (`< 5 ms` `A+` through `>= 200 ms` `F`) and helps decide whether Stage 6 SQM (`CAKE`) is needed |
| **6. DNS-over-HTTPS** | Uncached DoH queries against Cloudflare (`1.1.1.1`) & Google (`8.8.8.8`) | Verifies fast, consistent name resolution |

---

## Router Guide Highlights (`ROUTER-SETUP-GUIDE.md`)

1. **Pre-Flight & Second-Hand Hardware Health Audit:** Read-only SSH checks for SPI-NAND erase counts (`max_ec` / `mean_ec`), `bad_peb_count`, MTD `ecc_failures`, `hwmon` CPU/RF temperatures, Wi-Fi `SER` crash registers, and Ethernet `ethtool -S` CRC counters.
2. **WSL Flashing (`JIDU 6401` / `JIDU6J01`):** Step-by-step Ubuntu/WSL prerequisites (`python3`, `requests`, `openssh-client`, `sshpass`) and safe Ethernet flashing instructions.
3. **Zero-Ticket Cutover (`WAN MAC Cloning` + Non-Colliding LAN) & USB Phone Tethering Failover (`tether` / `usb0`):** Keeps your previous router untouched on its own subnet so rolling back is a single cable swap. Includes default-ready USB tethering packages (**`mbim-utils`**, **`kmod-usb-net-cdc-mbim`**, **`kmod-usb-net-rndis`**, **`kmod-usb-net-ipheth`**, **`usbmuxd`**, **`kmod-usb-net-cdc-ether`**, **`kmod-usb-net-cdc-ncm`**) + `tether` (`usb0`, `metric='20'`) and persisted `net.ipv4.conf.all.ignore_routes_with_linkdown=1` so Android/iPhone/4G USB tethering automatically supplies internet to LAN/Ethernet/Wi-Fi devices whenever fiber `wan` is unplugged (`linkdown`), verified live (`12.4 MiB / 108.9 MiB` overlay used across `262` packages).
4. **Low-Latency Tuning:** `HE40` (5 GHz) / `HE20` (2.4 GHz), `disassoc_low_ack='0'`, `uapsd='0'`, all-core `packet_steering='2'`, and persistent `aql_txq_limit` (`2500/2500 µs`) via `/etc/rc.local` + hotplug + `/etc/sysupgrade.conf`.
5. **Optional (`100%` Opt-In for Approved Devices Only) `150 Mbps+` SQM (`CAKE`) & Isolated WireGuard VPN:** Opt-in `layer_cake.qos` (`nat dual-dsthost ingress`) for multi-device fairness. WireGuard VPN (`192.168.20.1/24` secondary SSID) is **off by default** (requires an active paid subscription and is only routed for explicitly approved devices via secondary SSID or explicit `pbr` rules; everyday home traffic uses direct ISP routing).
6. **Final Post-PIA Step — `Carbon Edge` LuCI UI Overhaul:** Isolated `/luci-static/carbon-edge` theme install (`OpenWrt 25.12.7` re-audited across **`43 / 43` (`100%`)** native LuCI routes with `0 px` overflow across mobile `390px`, tablet `768px`/`1024px`, and desktop `1440px`, centered mobile action bars, 3-column mobile `Realtime Graphs` summaries, `21` active `Save & Apply` bars, `215` form fields, and `437` interactive controls intact). Keeps 100% of default LuCI (`Simple` / `Pro` + `Show detailed status`), adds OLED-by-default glassmorphism, Privacy Mask, `Ctrl+K` fuzzy search, `650 ms` hold-to-confirm red actions, non-duplicated multi-sensor Temperature tile, synchronized topology wires, and Wi-Fi Walk Test with **`0%` idle CPU overhead** and instant `Bootstrap` / `Carbon` / `Carbon Edge` switching:
   - **Stock LuCI (`Bootstrap`) vs `Carbon Edge` (`v1.0.0-r23`) Footprint:** Stock Bootstrap **`62,179 B` (`60.7 KiB` · `62 KiB` APK)** vs `Carbon Edge` **`267,682 B` (`261.4 KiB`)** `.apk` / **`269,579 B` (`263.3 KiB`)** `.ipk` / **`553,872 B` (`540.9 KiB`)** installer (`9.0 MiB / 108.9 MiB` base router `/overlay` used before adding optional USB tethering `~3.4 MiB` libs; `13.0 MiB` [`13%`] used / `91.1 MiB` free after UBIFS compaction & `262` packages).
7. **Hassle-Free OpenWrt Firmware Upgrades (`25.12.7` + Future Releases):** See [`scripts/fetch-and-upgrade-25.12.7.sh`](./scripts/fetch-and-upgrade-25.12.7.sh) and [`SHA256SUMS.openwrt-25.12.7`](./scripts/SHA256SUMS.openwrt-25.12.7) — downloads directly from the [official OpenWrt portal](https://downloads.openwrt.org/releases/25.12.7/targets/mediatek/filogic/) (verified SHA-256 instead of bundling third-party binary blobs), protects `/etc/sysupgrade.conf` custom paths, and configures `Attended Sysupgrade` / `owut` for 1-click future upgrades (`25.12.8+`).

---

## Host on GitHub Pages (No Workflows Needed)

1. Push this repository (`main` branch) to GitHub.
2. Open **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select **`main`**, and set the folder to **`/docs`**.

---

## Local Development & Verification

```sh
cd web
npm install
npm test           # runs unit, regex, and edge-case tests
npm run build      # type-checks and builds static assets into ../docs
npm run preview    # serves ../docs locally over http:// at http://127.0.0.1:4173
```

---

## Privacy & Security

All personal router backups (`*.tar.gz`, `backup-*`), ISP credentials, personal setup logs (`JIDU-6J01-OpenWrt-Config-Log.md`), screenshots (`Open-WRT-Setup/`, `Tp-Link-Setup/`), and flashing binaries/scripts (`Flash 6J01 - Files/`, `*.ubi`, `*.bin`) are excluded in [`.gitignore`](./.gitignore) so only generalized configuration templates and public web assets are tracked in Git.
