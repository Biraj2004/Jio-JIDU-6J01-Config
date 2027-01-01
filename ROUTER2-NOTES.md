# Router #2 Setup, Parity & Hardware Audit Notes (`JIDU 6401` / `OpenWrt-Node2`)

> Generalized, privacy-safe hardware audit and parity notes for a secondary **`JioRouter AX6000`** node (`OpenWrt-Node2`), paired with [ROUTER-2-GUIDE.md](./ROUTER-2-GUIDE.md) (mode switching, `relayd` vs Wired Dumb AP vs True `802.11s` Mesh, and advanced expansions) and [ROUTER-SETUP-GUIDE.md](./ROUTER-SETUP-GUIDE.md) (Main Router #1).

---

## 1. Identity, Firmware Parity & Current Role

- **Hostname:** `OpenWrt-Node2`
- **Management IP / LuCI URL:** `https://<NODE2_IP>` (e.g. `https://192.168.1.2`, or `https://192.168.0.2` if using a legacy `.0.x` subnet; offline/foreign-Wi-Fi fallback on `LAN1–4`: **`192.168.10.2`**)
- **Hardware / Target Parity (`JIDU6J01` vs `JIDU6J11`):**
  - **MediaTek `JIDU6J01` (`6201 / 6401 / 6601 / 6701`) & `JIDU6101` *(audited live)*:** `MT7986A` (`mediatek/filogic`, `mt76`), runs **Official Stable [`OpenWrt 25.12.7`](https://github.com/openwrt/openwrt/releases/tag/v25.12.7)** (`r33553-be3d18fc70`, Kernel `6.12.122`), supports `aql_txq_limit` (`2500/2500 µs`).
  - **Qualcomm Snapdragon `JIDU6J11` (`6111 / 6411 / 6611` `3.3V` UART; `6711 / 6811 / 6911` **`1.8V` UART ONLY**):** `IPQ9554` + `QCN9074` (`qualcommbe/ipq95xx`, `ath11k`), runs **Official `SNAPSHOT` only** (pre-bundle `luci luci-ssl owut wpad-mesh-openssl usteer relayd kmod-batman-adv batctl-full` via Firmware Selector; skip `mt76` `aql_txq_limit`).
- **LuCI UI:** **[`Carbon Edge v1.0.0-r23`](https://github.com/Biraj2004/luci-theme-carbon-edge)** *(forked with full upstream attribution from **[`mrjoechen/luci-theme-carbon`](https://github.com/mrjoechen/luci-theme-carbon)** under Apache-2.0)* — isolated in `/luci-static/carbon-edge`, `OLED Black` default, **`0%` idle CPU overhead**, instant `Bootstrap` / `Carbon` / `Carbon Edge` switching.
- **Active Role:** **Wireless Extender (`relayd`)** over 5 GHz (`HE40`, `~1032–1147 MBit/s` backhaul, `1.18 ms` LAN RTT to Router #1) with `dhcp.lan.ignore='1'`, `usteer` + `802.11k`, and functional RGB LED (`jio-led-monitor`, **Solid GREEN**).
- **VPN Status:** **Not installed** (optional split-tunnel WireGuard stays strictly on Main Router #1 if used).

---

## 2. Live Verified Hardware Telemetry (`OpenWrt 25.12.7` · Router #1 vs Router #2)

Collected directly via SSH on live `JIDU 6401` (`JIDU6J01`) boards (local raw dumps stored in gitignored `router1-hardware-baseline.txt` & `router2-hardware-baseline.txt`):

| Telemetry Metric | Router #1 (Main Gateway) | Router #2 (`OpenWrt-Node2` · `relayd`) |
| :--- | :--- | :--- |
| **Firmware & Kernel** | `OpenWrt 25.12.7 r33553-be3d18fc70` · Kernel `6.12.122` | `OpenWrt 25.12.7 r33553-be3d18fc70` · Kernel `6.12.122` |
| **SoC / RAM / Flash Size** | `MT7986A` · `495,664 KiB` RAM · `256 MiB` Micron SPI-NAND | `MT7986A` · `495,664 KiB` RAM · `256 MiB` Winbond SPI-NAND |
| **Load Average (`1m / 5m / 15m`)** | **`0.02 / 0.02 / 0.00`** | **`0.00 / 0.00 / 0.00`** |
| **RAM Used / Available** | `88,696 KiB` used / `359,592 KiB` available | `77,768 KiB` used / `375,452 KiB` available |
| **`zram-swap` (`Swap`)** | `247,804 KiB` (`0` used) | `247,804 KiB` (`0` used) |
| **Storage (`/overlay`) & Packages** | **`12.6 MiB / 108.9 MiB` (`12%`, `91.6 MiB` free)** · `262` pkgs | **`10.8 MiB / 108.9 MiB` (`10%`, `93.4 MiB` free)** · `242` pkgs |
| **Thermals (`CPU / 2.4G / 5G`)** | `38.9 °C` / `53.0 °C` / `62.0 °C` | `38.7 °C` / `49.0 °C` / `58.0 °C` |
| **SPI-NAND Health Score** | **`99.86% / 100%`** (`max_ec=136/100000`, `mean=72`, `0` bad PEBs) | **`99.97% / 100%`** (`max_ec=33/100000`, `mean=14`, `0` bad PEBs) |
| **ECC Failures / Wi-Fi `SER` / CRC** | `0` ECC fail · `0x0` SER · `0` CRC/FCS drops | `0` ECC fail · `0x0` SER · `0` CRC/FCS drops |
| **Status LED (`jio-led-monitor`)** | `green_solid` (WAN online) | `green_solid` (5 GHz backhaul online) |

**Verdict:** Both units show `0` bad blocks, `0` ECC failures, and `> 99.8%` SLC NAND health. Keeping **Router #1 as Main** avoids re-provisioning WAN/DNS/optional VPN, while **Router #2** carries every core optimization so it works as a dedicated Mesh/Extender node **and** as a ready emergency spare.

---

## 3. Common-Ground Optimizations Inherited from Router #1

Every performance, stability, failover, and upgrade safeguard from Router #1 is also applied on Router #2:

- **Full-Featured Wireless & Mesh Stack (`wpad-mesh-openssl` + `usteer` + `relayd` + `batman-adv`):** Supports WPA2/WPA3, `802.11k/v/r` roaming, `relayd` L2 bridging, `WDS`, `802.11s` SAE mesh, and `B.A.T.M.A.N. Advanced`.
- **Latency & Multi-Core Tuning:** `network.globals.packet_steering='2'` (`rps_cpus=f` across all 4 cores), `disassoc_low_ack='0'`, `uapsd='0'`, and persistent `aql_txq_limit 2500/2500 µs` (`/etc/rc.local` + `/etc/hotplug.d/net/99-aql-limit` on `JIDU6J01`).
- **Memory & DNS Readiness:** `zram-swap` (`247,804 KiB`), `dnsmasq` `strictorder='1'` + `cachesize='1000'`.
- **USB Phone Tethering Failover Ready:** `mbim-utils`, `kmod-usb-net-cdc-mbim`, `kmod-usb-net-rndis`, `kmod-usb-net-ipheth`, `usbmuxd`, `kmod-usb-net-cdc-ether`, `kmod-usb-net-cdc-ncm`, `tether` (`usb0`, `metric='20'`, `peerdns='0'`), firewall `wan` zone membership, and `net.ipv4.conf.all.ignore_routes_with_linkdown=1`.
- **Functional RGB LED & Diagnostics:** `jio-led-monitor`, `ethtool-full`, `iperf3`, `nlbwmon`, `luci-app-nlbwmon`, `sqm-scripts` (ready/disabled), `owut`, `luci-app-attendedsysupgrade`, `curl`, `ca-bundle`, `flock`, `bash`, `jq`.
- **Sysupgrade Persistence (`/etc/sysupgrade.conf`):** Protects `/etc/hotplug.d/net/99-aql-limit`, `/etc/config/carbon_edge`, `/etc/init.d/jio-led`, `/usr/sbin/jio-led-monitor`, `/etc/hotplug.d/iface/99-jio-led`, `/etc/hotplug.d/net/99-jio-led`, and `/usr/sbin/node2-mode`.

---

## 4. Decision & Safety Rules

1. **Wired `Dumb AP` (`node2-mode lan-ap`) Always Beats Wireless Extenders:** If you can run a Cat6 Ethernet cable between Router #1 LAN and Router #2, use `lan-ap` for full 1 Gbps duplex speed, channel staggering, and `802.11r`.
2. **2-Node Wireless (`relayd`) vs 3+ Node Wireless (`802.11s` Mesh):** Use `relayd` (`node2-mode extender`) for a single wireless hop when leaving Main Router #1 untouched; switch to **True `802.11s` SAE Mesh** (`node2-mode mesh`) whenever expanding to **3+ wireless routers** (see [ROUTER-2-GUIDE.md](./ROUTER-2-GUIDE.md) for the full comparison).
3. **Never Clone Router #1's LAN/Wi-Fi MAC onto Router #2:** Both nodes must keep distinct MACs/BSSIDs on the same LAN for `802.11k/v/r`, `WDS`, and `802.11s` to work without ARP/switching loops.
