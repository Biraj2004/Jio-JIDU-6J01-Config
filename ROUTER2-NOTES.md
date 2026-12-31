# Router #2 Setup & Audit Notes (`JIDU 6401` / `OpenWrt-Node2`)

> Standalone documentation for the second **`JioRouter AX6000 JIDU6401`** (`board_name`: `jiorouter,ax6000-jidu6j01`), kept separate from [ROUTER-SETUP-GUIDE.md](./ROUTER-SETUP-GUIDE.md) (Router #1 / Main) until final mesh/extender topology is chosen.

---

## 1. Current Access & Identity

- **Hostname:** `OpenWrt-Node2`
- **Management IP / LuCI URL:** [`https://192.168.1.2`](https://192.168.1.2) (`192.168.1.2/24` on `br-lan` — does not collide with Main Router #1 at `192.168.1.1`)
- **Firmware:** Official [`OpenWrt 25.12.7`](https://github.com/openwrt/openwrt/releases/tag/v25.12.7) (`r33553-be3d18fc70`, Kernel `6.12.122`, SHA-256 `c2792d7071bfc94512d43771676e73b42f4522c6a03de70ed05c8db44e288ddb`)
- **LuCI UI:** [`Carbon Edge v1.0.0-r23`](https://github.com/Biraj2004/luci-theme-carbon-edge) (`/luci-static/carbon-edge`, `OLED Black` default)
- **VPN Status:** **Not installed** (PIA WireGuard VPN remains strictly on Main Router #1)

> **Important Standalone Note:** DHCP on Router #2's `br-lan` is temporarily left enabled while it sits standalone on the bench for independent access (`192.168.1.2`). **Do not plug a LAN cable between Router #1 (`192.168.1.1`) and Router #2 (`192.168.1.2`)** until final role setup disables `dhcp.lan.ignore='1'` on Router #2.

---

## 2. Hardware Telemetry & Router #1 vs. Router #2 Verdict

Collected directly from Router #2 into gitignored [`router2-hardware-baseline.txt`](./router2-hardware-baseline.txt) alongside [`router1-hardware-baseline.txt`](./router1-hardware-baseline.txt):

| Telemetry Metric | Router #1 (`192.168.1.1` · Main) | Router #2 (`192.168.1.2` · `OpenWrt-Node2`) |
|---|---|---|
| **SoC / RAM / Flash Size** | `MT7986A` · `495,664 KiB` RAM · `256 MiB` SPI-NAND | `MT7986A` · `495,664 KiB` RAM · `256 MiB` SPI-NAND |
| **SPI-NAND Vendor** | Micron SPI NAND | Winbond SPI NAND |
| **NAND Health Score** | **`99.86% / 100%`** (`max_ec=136/100000`, `mean=72`) | **`99.97% / 100%`** (`max_ec=33/100000`, `mean=14`) |
| **Bad PEBs / ECC Fail / Corr Bits** | `0 / 38` · `0` · `0` | `0 / 38` · `0` · `0` |
| **Thermals (`CPU / Wi-Fi 0 / Wi-Fi 1`)** | `39.0 / 53.0 / 62.0 °C` (warmed) | `34.8 / 46.0 / 55.0 °C` (idle) |
| **Wi-Fi `SER` Crashes & PHY Errors** | `0x0` · `0` CRC / FCS / drops | `0x0` · `0` CRC / FCS / drops |
| **Installed Packages & `/overlay`** | `262` pkgs · `13.0M / 108.9M` (`13%`, `91.1M` free) | `234` pkgs · `10.5M / 108.9M` (`10%`, `93.6M` free) |

**Verdict:** Both boards have `0` bad blocks, `0` ECC failures, and tier-1 SLC NAND (`99.86%` vs. `99.97%` — a negligible `0.11%` erase difference). Keeping **Router #1 as Main** avoids redoing WAN/DNS/PIA provisioning, while **Router #2 (`OpenWrt-Node2`)** is primed with common packages/tuning to act as your **Mesh / Extender** node (or clean drop-in Main spare).

---

## 3. Common-Ground Packages & Tuning Already Applied

- **Wireless & Mesh Readiness (`wpad-openssl`):** Swapped `wpad-basic-mbedtls` → `wpad-openssl` (supports `802.11r` fast roaming, `WDS` 4-addr bridge, `802.11s` mesh, and `WPA3`). Radio hardware tuned (`country='IN'`, `radio0` `HE20` Ch `1`, `radio1` `HE40` Ch `36`, `disassoc_low_ack='0'`, `uapsd='0'`); wireless interfaces remain `disabled='1'` until you choose your role.
- **USB Phone Tethering Ready:** `mbim-utils`, `kmod-usb-net-cdc-mbim`, `kmod-usb-net-rndis`, `kmod-usb-net-ipheth`, `usbmuxd`, `kmod-usb-net-cdc-ether`, `kmod-usb-net-cdc-ncm`, `tether` (`usb0`, `metric='20'`, `peerdns='0'`), `firewall` `wan` zone membership, and `net.ipv4.conf.all.ignore_routes_with_linkdown=1` persisted in `/etc/sysctl.conf`.
- **Performance, Memory & Upgrade Readiness:**
  - `network.globals.packet_steering='2'` (all 4 Cortex-A53 cores)
  - Persistent `aql_txq_limit 2500/2500 µs` (`/etc/rc.local` + `/etc/hotplug.d/net/99-aql-limit` + `/etc/sysupgrade.conf`)
  - **`zram-swap`** enabled (`247,804 KiB` / `242 MiB` active)
  - **`dhcp.@dnsmasq[0].strictorder='1'`** + Cloudflare (`1.1.1.1`) / Google (`8.8.4.4`) DNS
  - Diagnostics & QoL utilities: `ethtool-full`, `iperf3`, `nlbwmon`, `luci-app-nlbwmon`, `sqm-scripts`, `luci-app-sqm` (disabled), `owut`, `luci-app-attendedsysupgrade`, `curl`, `ca-bundle`, `flock`, `bash`, `jq`
  - Sysupgrade backup protection (`/etc/sysupgrade.conf` includes `/etc/hotplug.d/net/99-aql-limit` and `/etc/config/carbon_edge`)

---

## 4. Next Decision Options (Pending Choice)

1. **Option A — Wired `Dumb AP` + `802.11r` Fast Roaming (Best Speed & Latency):** Connect `Router #1 LAN` ↔ `Router #2 LAN` via Ethernet cable, set `dhcp.lan.ignore='1'` + `network.lan.gateway='192.168.1.1'`, enable identical `BIRAJ HOME` SSIDs with unique BSSIDs (`28:A9:...`) + `802.11r` mobility domain.
2. **Option B — 5 GHz `WDS` Wireless Bridge / Extender (Best Cable-Free 2-Node Setup):** Enable WDS (`wds='1'`) between Router #1 (`radio1` AP+WDS) and Router #2 (`radio1` STA+WDS bridged into `br-lan`), disable Router #2 DHCP (`ignore='1'`), and broadcast `BIRAJ HOME` seamlessly without double-NAT.
3. **Option C — `802.11s` Multi-Node Mesh:** Useful only if adding a 3rd+ node later.
4. **MAC Address Safety:** Never copy Router #1's LAN/Wi-Fi MAC onto Router #2 when both are on the same network (`802.11r` and `WDS` require unique BSSIDs per node).
