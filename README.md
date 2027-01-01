# OpenWrt `JIDU 6401` (`JIDU6J01` / `6J11`) Router Setup, Mesh & NetPulse 6J01

A generalized, privacy-safe **[OpenWrt 25.12.7](https://github.com/openwrt/openwrt/releases/tag/v25.12.7)** router migration, multi-node Wi-Fi/mesh, and bufferbloat optimization toolkit (tested live on **JioRouter AX6000 `JIDU 6401` / `JIDU6J01`**, MediaTek Filogic 830 `MT7986A`, and documented with full hardware parity for Qualcomm Snapdragon **`JIDU6J11`** on OpenWrt `SNAPSHOT`), paired with **[NetPulse 6J01](https://biraj2004.github.io/Jio-JIDU-6J01-Config/)**—a responsive, read-only browser diagnostics and bufferbloat workbench hosted directly from `/docs` via GitHub Pages.

> **Live Web App (NetPulse 6J01):** **[https://biraj2004.github.io/Jio-JIDU-6J01-Config/](https://biraj2004.github.io/Jio-JIDU-6J01-Config/)**

---

## Architecture Overview

![JioRouter AX6000 Multi-Node & Failover Reference Architecture](./assets/diagrams/network-topology.svg)

---

## Quick Links & Documentation Map

| Guide / Resource | Who It Is For & What It Covers |
| :--- | :--- |
| **[NetPulse 6J01 Live Workbench](https://biraj2004.github.io/Jio-JIDU-6J01-Config/)** | Browser-based LAN/Wi-Fi hop, unloaded latency, download/upload bufferbloat (`A+`–`F`), DNS-over-HTTPS, and SQM reference lab. |
| **[Router #1 Guide (`ROUTER-SETUP-GUIDE.md`)](./ROUTER-SETUP-GUIDE.md)** | Complete main-router runbook: hardware health audit, `JIDU6J01` (`25.12.7`) vs `JIDU6J11` (`SNAPSHOT`) flashing, WAN MAC cloning, `strictorder` DNS, **IPv4-only IPv6 cleanup (`ra`/`dhcpv6` off + `filter_aaaa`)**, USB tethering failover, RGB LED mapping, RF & `AQL` tuning, secondary 2.4 GHz WDS bridge, **optional** `150–200 Mbps+` SQM (`CAKE`), **optional** paid-VPN split-tunnel WireGuard, clean [`25.12.7` upgrade](./scripts/fetch-and-upgrade-25.12.7.sh), and **Carbon Edge** UI. |
| **[Router #2 Guide (`ROUTER-2-GUIDE.md`)](./ROUTER-2-GUIDE.md)** | Secondary `JIDU6J01` / `6J11` node guide: common-ground optimizations inherited from Router #1, 1-command [`node2-mode`](./scripts/node2-mode) switching (**Wireless Extender `relayd`**, **Wired Dumb AP**, **True `802.11s` SAE Mesh**), why `802.11s` beats extenders at **3+ routers**, and advanced next-step recipes (`802.11r`, `usteer`, `batman-adv`, guest VLAN, USB sharing). |
| **[Router #2 Hardware & Audit Notes (`ROUTER2-NOTES.md`)](./ROUTER2-NOTES.md)** | Live side-by-side Router #1 vs Router #2 telemetry (load, thermals, RAM/zram, `/overlay` flash, NAND health, package counts, `Carbon Edge` parity). |
| **[Carbon Edge LuCI Theme](https://github.com/Biraj2004/luci-theme-carbon-edge)** *(upstream: [mrjoechen/luci-theme-carbon](https://github.com/mrjoechen/luci-theme-carbon))* | Isolated Apache-2.0 LuCI theme (`v1.0.0-r23`, **`0%` idle CPU**, OLED Black default, `Ctrl+K` Quick Search, Privacy Mask, Walk Test, Read-Only WireGuard card, `43/43` routes verified, instant `Bootstrap` / `Carbon` / `Carbon Edge` rollback). |
| **[`docs/`](./docs)** & **[`web/`](./web)** | Static GitHub Pages build (`/docs`) and Vite + React 19 + TypeScript + Tailwind CSS v4 source (`/web`) for **NetPulse 6J01**. |

---

## Supported JioRouter AX6000 Models & Firmware Parity (`JIDU6J01` vs `JIDU6J11`)

Every JioRouter AX6000 model falls into **one of two completely separate hardware families**. **Never cross-flash firmware or flashing scripts between MediaTek (`6J01`/`6101`) and Qualcomm Snapdragon (`6J11`).**

| Hardware Family | Models / SKUs Covered | SoC, Wi-Fi & Target | OpenWrt Release Status & Parity | Official Links & Upgrade Path |
| :--- | :--- | :--- | :--- | :--- |
| **MediaTek Series (`JIDU6J01` / `6101`)** *(Audited live: `JIDU 6401`)* | `JIDU6101` *(own ID)* · `JIDU6J01` (`6201`, **`6401`**, `6601`, `6701`) | MediaTek Filogic 830 (`MT7986A` quad-core ARMv8) · `mt76`/`mt7915` · `mediatek/filogic` *(`1× USB 3.0 xhci-mtk`, `5× 1 GbE`)* | **Official Stable [`25.12.7`](https://github.com/openwrt/openwrt/releases/tag/v25.12.7)** *(Kernel `6.12.122`, LuCI included, `AQL 2500/2500 µs` supported)* | [25.12.7 MediaTek Downloads](https://downloads.openwrt.org/releases/25.12.7/targets/mediatek/filogic/) · [Firmware Selector (`jidu6j01`)](https://firmware-selector.openwrt.org/?version=25.12.7&target=mediatek%2Ffilogic&id=jiorouter_ax6000-jidu6j01) · [Upgrade Helper (`v25.12.7-r1`)](https://github.com/Biraj2004/Jio-JIDU-6J01-Config/releases/tag/v25.12.7-r1) · Upgrade cleanly via **Attended Sysupgrade / `owut`** |
| **Snapdragon Series (`JIDU6J11`)** *(1 SKU = 1 exact BDF image)* | `JIDU6111`, `JIDU6411`, `JIDU6611` *(`3.3V` UART)* · `JIDU6711`, `JIDU6811`, `JIDU6911` *(**`1.8V` UART ONLY**)* | Qualcomm Snapdragon `IPQ9554` + `QCN9074` (`ath11k`) · `qualcommbe/ipq95xx` *(`1× USB 3.0`, `5× 1 GbE`)* | **Official [`SNAPSHOT`](https://downloads.openwrt.org/snapshots/targets/qualcommbe/ipq95xx/)** only *(Kernel `6.18.71`, merged [PR #26498](https://github.com/openwrt/openwrt/pull/26498); **not** in `25.12.7`; no default LuCI; skip `mt76` AQL)* | [SNAPSHOT `qualcommbe/ipq95xx`](https://downloads.openwrt.org/snapshots/targets/qualcommbe/ipq95xx/) · [Firmware Selector (`SNAPSHOT`, e.g. `jidu6111`)](https://firmware-selector.openwrt.org/?version=SNAPSHOT&target=qualcommbe%2Fipq95xx&id=jiorouter_ax6000-jidu6111) · [OpenWrt Jio ToH](https://toh.openwrt.org/?view=normal&brand=jio) · Pre-bundle `luci` + `luci-ssl` + `owut` in Firmware Selector and upgrade via **`owut upgrade`** |

---

## Live Verified Hardware & Optimization Snapshot (`OpenWrt 25.12.7 r33553-be3d18fc70`)

Measured directly via SSH on live `JIDU 6401` (`JIDU6J01`) nodes running **Official OpenWrt `25.12.7`** (`Kernel 6.12.122`) + **`Carbon Edge v1.0.0-r23`**:

| Live Metric | Router #1 (Main Gateway) | Router #2 (`OpenWrt-Node2` · `relayd`) | Why It Matters |
| :--- | :--- | :--- | :--- |
| **Load Average (`1m / 5m / 15m`)** | **`0.02 / 0.02 / 0.00`** | **`0.00 / 0.00 / 0.00`** | Multi-core `packet_steering='2'` + `0%` Carbon Edge daemon CPU |
| **RAM Used / Available (`Total`)** | `88,696 KiB` / `359,592 KiB` (`495,664 KiB`) | `77,768 KiB` / `375,452 KiB` (`495,664 KiB`) | Plenty of headroom (~`73%`–`76%` RAM free) |
| **`zram-swap` (`Swap`)** | `247,804 KiB` (`0` used) | `247,804 KiB` (`0` used) | Safe RAM compression safety net |
| **Flash Storage (`/overlay`)** | **`12.6 MiB` / `108.9 MiB` (`12%`, `91.6 MiB` free)** | **`10.8 MiB` / `108.9 MiB` (`10%`, `93.4 MiB` free)** | Room for all mesh, USB tether, SQM, `nlbwmon` & UI packages |
| **Installed Packages** | `262` packages | `242` packages | Full feature parity minus Router #1-only VPN/PBR on Node 2 |
| **Thermals (`CPU / 2.4G / 5G`)** | `38.9 °C` / `53.0 °C` / `62.0 °C` | `38.7 °C` / `49.0 °C` / `58.0 °C` | Well below `85 °C` CPU / `110 °C` RF limits |
| **SPI-NAND Flash Health** | **`99.86% / 100%`** (`0` bad PEBs, `0` ECC fail) | **`99.97% / 100%`** (`0` bad PEBs, `0` ECC fail) | Tier-1 SLC NAND endurance confirmed |
| **Status LED (`jio-led-monitor`)** | **Solid GREEN** (WAN) / **Solid BLUE** (USB Tether) | **Solid GREEN** (5 GHz `1147 MBit/s` backhaul) | RAM-cached GPIO monitor (`0` flash wear) |

---

## Core vs. Optional Features (Adaptable for Every User & AI Agent)

Use this matrix to decide what to apply based on your ISP, LAN devices, and router count:

| Feature / Scenario | Who Should Use It | Guide Section |
| :--- | :--- | :--- |
| **Static / DHCP / PPPoE WAN + MAC Clone** | Everyone replacing an ISP router | [Stage 3](./ROUTER-SETUP-GUIDE.md#stage-3--clone-old-router-wan-mac--configure-static-isp-wan-or-dhcp) |
| **`192.168.1.1/24` vs `192.168.0.1/24` + Split DHCP** | Keep `192.168.1.1/24` for instant rollback; use `192.168.0.1/24` with split `dnsmasq` pools (e.g., `.10–.110`, `.161–.204`, `.211–.254`) if preserving legacy static `.0.x` cameras/NVR | [Stage 2](./ROUTER-SETUP-GUIDE.md#stage-2--secure-lucissh--verify-lan-subnet-separation) |
| **`strictorder='1'` DNS Priority** | Put `1.1.1.1` → `8.8.4.4` first by default, or put `<ISP_DNS>` **first** if regional CDNs/games (e.g., Clash Royale) stall on `1.1.1.1` | [Stage 3](./ROUTER-SETUP-GUIDE.md#stage-3--clone-old-router-wan-mac--configure-static-isp-wan-or-dhcp) |
| **IPv4-Only ISP Cleanup (`ra`/`dhcpv6` off + `filter_aaaa='1'`)** | Anyone whose ISP WAN has no native IPv6 (`ip -6 route show` has no `::/0`) — prevents dead `fdxx:...` / `AAAA` app stalls (100% reversible) | [Stage 3C](./ROUTER-SETUP-GUIDE.md#stage-3c--ipv4-only-isp-cleanup-disable-dead-lan-ipv6-radhcpv6--filter-aaaa-records) |
| **USB Phone Tethering Backup (`tether` / `usb0`)** | Anyone wanting automatic mobile-data failover when fiber drops | [Stage 3B](./ROUTER-SETUP-GUIDE.md#stage-3b--usb-phone-tethering--automatic-failover-wan-tether--usb0) |
| **Optional SQM (`CAKE` QoS)** | **Optional:** Best for **`150–200 Mbps+`** lines with heavy concurrent downloads/gaming (`Grade C–F` bloat). Skip on lower plans or if you prefer full raw speed | [Stage 6](./ROUTER-SETUP-GUIDE.md#stage-6-optional--150-mbps-plans-only--sqm-cake-on-wan-with-ingress) |
| **Optional WireGuard Split-Tunnel VPN** | **Optional (Paid VPN Only):** Skip completely if you do not have a paid WireGuard VPN subscription; otherwise isolates approved devices onto `vpnlan` (`192.168.20.1/24`) | [Section 5](./ROUTER-SETUP-GUIDE.md#5-optional-approved-devices--paid-vpn-accounts-only--isolated-split-tunnel-wireguard--kill-switch) |
| **2-Router Extender / Wired AP vs 3+ Router `802.11s` Mesh** | Use **Wired Dumb AP** if Ethernet exists; `relayd` for 1 wireless hop without touching R1; **True `802.11s` Mesh** for **3+ wireless nodes** | [Router #2 Guide](./ROUTER-2-GUIDE.md) |
| **Secondary Consumer Router 2.4 GHz WDS Bridge** | Adding a consumer router (e.g., Archer C64) on 2.4 GHz `20 MHz` (`Lock to AP`, `EasyMesh OFF`, `5 GHz OFF`, `DHCP OFF`) | [Stage 4B](./ROUTER-SETUP-GUIDE.md#stage-4b-optional--adding-a-secondary-consumer-router-via-24-ghz-wds-without-interference) |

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

## Host NetPulse 6J01 on GitHub Pages (No Workflows Needed)

1. Push this repository (`main` branch) to GitHub.
2. Open **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select **`main`**, and set the folder to **`/docs`**.

## Local Development & Verification

```sh
cd web
npm install
npm test           # runs unit, regex, and edge-case tests
npm run build      # type-checks and builds static assets into ../docs
npm run preview    # serves ../docs locally over http:// at http://127.0.0.1:4173
```

## Credits, Upstream Attribution & Privacy

- **OpenWrt Project:** Official [`25.12.7`](https://github.com/openwrt/openwrt/releases/tag/v25.12.7) (`mediatek/filogic`) & `SNAPSHOT` (`qualcommbe/ipq95xx`, [PR #26498](https://github.com/openwrt/openwrt/pull/26498)).
- **LuCI UI Theme ([`Carbon Edge`](https://github.com/Biraj2004/luci-theme-carbon-edge)):** Forked with full upstream attribution from **[`mrjoechen/luci-theme-carbon`](https://github.com/mrjoechen/luci-theme-carbon)** under **Apache License 2.0**, isolated cleanly under `/luci-static/carbon-edge`.
- **Optional WireGuard Provisioning Helper:** [`bolemo/pia_wg`](https://github.com/bolemo/pia_wg) (for paid PIA accounts only).
- **Privacy & Security:** All personal router backups (`*.tar.gz`, `backup-*`), ISP credentials, personal setup logs (`JIDU-6J01-OpenWrt-Config-Log.md`), screenshots (`Open-WRT-Setup/`, `Tp-Link-Setup/`), hardware baseline dumps (`router*-hardware-*.txt`), and flashing binaries (`Flash 6J01 - Files/`, `*.ubi`, `*.bin`) are excluded in [`.gitignore`](./.gitignore) so only generalized, privacy-safe blueprints and public web assets are tracked in Git.
