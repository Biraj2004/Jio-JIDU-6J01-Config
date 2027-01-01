# OpenWrt Router Replacement & Optimization Guide (`JIDU 6401` / `JIDU6J01` & Filogic `MT7986`)

A generalized, privacy-safe, start-to-finish blueprint for replacing a legacy ISP or consumer router with **OpenWrt 25.12** (tested on **JioRouter AX6000 `JIDU 6401` / `JIDU6J01`**, MediaTek Filogic 830 `MT7986A` quad-core ARMv8, `483 MiB` usable RAM, `256 MiB` SPI-NAND). It covers second-hand hardware health auditing, WSL flashing, zero-downtime **WAN MAC cloning**, Wi-Fi & multi-core latency tuning, **NetPulse 6J01** bufferbloat benchmarking, optional **SQM (`CAKE`)**, and an optional isolated **WireGuard Split-Tunnel VPN** with a fail-closed kill switch.

> **Live Companion Tool:** Run browser-based LAN, Wi-Fi, bufferbloat (`A+`–`F`), and DNS diagnostics anytime at **[NetPulse 6J01](https://biraj2004.github.io/Jio-JIDU-6J01-Config/)**.

> **Important Safety Rule Before Starting:** Never connect both your old router and your new OpenWrt router to the ONU/ONT at the same time once they share the same WAN MAC and IP. Always unplug the old router from the ONU first before plugging the ONU cable into the new router's **WAN** port.

---

## 1. Use Case, Architecture & Core Engineering Rules

![JioRouter AX6000 Multi-Node & Failover Reference Architecture](./assets/diagrams/network-topology.svg)

Replacing a primary home router cleanly means matching what your ISP expects on the **WAN** port while keeping your **LAN** subnet separate from your old router. Putting OpenWrt *behind* your old router causes Double NAT, higher ping, and port issues; swapping it *directly onto the ONT/ONU* eliminates all of that while keeping your old router untouched as an instant physical backup.

### Hardware & Firmware Parity (`JIDU6J01` vs. `JIDU6J11`)

| Hardware Family | Models / SKUs | SoC & Wi-Fi Driver | OpenWrt Version & Notes |
| :--- | :--- | :--- | :--- |
| **MediaTek `JIDU6J01` / `6101`** *(audited live)* | `6101`, `6201`, **`6401`**, `6601`, `6701` | `MT7986A` (`mt76` / `mt7915`, `mediatek/filogic`) | **Official Stable [`25.12.7`](https://github.com/openwrt/openwrt/releases/tag/v25.12.7)** (Kernel `6.12.122`, LuCI included, `AQL 2500/2500 µs` supported, `3.3V` UART) |
| **Snapdragon `JIDU6J11`** *(1 SKU = 1 BDF image)* | `6111/6411/6611` (`3.3V` UART) · `6711/6811/6911` (**`1.8V` UART**) | `IPQ9554` + `QCN9074` (`ath11k`, `qualcommbe/ipq95xx`) | **Official [`SNAPSHOT`](https://downloads.openwrt.org/snapshots/targets/qualcommbe/ipq95xx/)** only ([PR #26498](https://github.com/openwrt/openwrt/pull/26498); pre-bundle `luci luci-ssl owut` in Firmware Selector; skip `mt76` AQL) |

### AI-Agent & Multi-ISP Adaptation Matrix

If you (or an AI agent) are adapting this guide to a different home setup, resolve these 5 variables before applying commands:

| Setup Dimension | Common Options & How to Adapt |
| :--- | :--- |
| **1. WAN Type** | **Static IP** (`proto='static'`, `ipaddr`/`netmask`/`gateway`) · **DHCP** (`proto='dhcp'`) · **PPPoE** (`proto='pppoe'`, `username`/`password`, optional `device='wan.<VLAN_ID>'`) |
| **2. LAN Subnet** | **`192.168.1.1/24`** (default, keeps `192.168.0.1` old router for rollback) · **`192.168.0.1/24`** + split DHCP (`.10–.110`, `.161–.204`, `.211–.254` around static `.111–.160` / `.205–.210` CCTV/NVR; keep old router off) · **`192.168.31.1/24`** (if ISP ONT router uses `192.168.1.1`) |
| **3. ISP IPv6** | **IPv4-only ISP** (`ip -6 route show` has no `::/0` → run **Stage 3C**: `ra/dhcpv6='disabled'`, `filter_aaaa='1'`) · **Native IPv6 ISP** (keep `ra`/`dhcpv6` server & `filter_aaaa='0'`) |
| **4. SQM (`CAKE`)** | **Skip (`enabled='0'`)** below `150 Mbps` or if raw throughput is preferred · **Enable (Stage 6)** on **`150–200 Mbps+`** lines with heavy multi-device download/gaming contention |
| **5. Paid VPN & Nodes** | **Skip Section 5** if no paid VPN subscription · **1 Router** (Main only) · **2 Routers** ([`ROUTER-2-GUIDE.md`](./ROUTER-2-GUIDE.md) `lan-ap` or `relayd`) · **3+ Wireless Routers** (True `802.11s` SAE Mesh) |

**Core Engineering Rules:**

- **Rule 1 — Non-Colliding LAN Subnet (`192.168.1.1/24` vs. Legacy Static-IP `192.168.0.1/24`):** Keep OpenWrt on `192.168.1.1/24` when replacing a `192.168.0.1/24` router on a bridged/static ONT so your old router stays ready for instant cable-swap rollback. *(Exception: if your LAN already has static `192.168.0.x` devices you do not want to re-IP—such as a CCTV NVR + IP cameras—keep OpenWrt on `192.168.0.1/24` while leaving your old router powered off, and narrow OpenWrt's DHCP pool `start`/`limit` below those static IPs.)*
- **Rule 2 — WAN MAC Cloning + Explicit DNS (`peerdns='0'`):** Copy your old router's WAN MAC onto OpenWrt's `wan` device and configure static DNS with `dnsmasq` caching. Satisfies ISP MAC-IP binding immediately without calling support.
- **Rule 3 — Through-Wall RF Balance (`HE40` on 5 GHz, `HE20` on 2.4 GHz):** Use `40 MHz` (`HE40`) on 5 GHz for `100`–`300 Mbps` plans (half the noise pickup of `80 MHz`, better wall penetration) and `20 MHz` (`HE20`) on 2.4 GHz, with `disassoc_low_ack='0'` and `uapsd='0'` to stop phones from dropping during idle sleep.
- **Rule 4 — All-Core Packet Steering + Persistent AQL (`2500/2500 µs`):** Spread receive packet processing across all 4 CPU cores (`rps_cpus=f`) and cap Wi-Fi Airtime Queue Limits (`aql_txq_limit`) so driver transmit queues stay shallow under load.
- **Rule 5 — Optional Paid VPN Isolation (Section 5):** Keep everyday gaming, streaming, and LAN devices on `192.168.1.1/24` (`wan`), and isolate VPN traffic onto its own `192.168.20.1/24` subnet and 5 GHz SSID with a fail-closed firewall kill switch.

### Logical Interface Map

| Logical Layer | Interface / Device | Subnet / Channel / Tuning | Role |
| :--- | :--- | :--- | :--- |
| **Upstream ONT / ISP** | `wan` (`wan@eth0`, `1000Mb/s Full`) | `<ISP_STATIC_IP>/<MASK>`, GW `<ISP_GATEWAY>`, MAC `<OLD_WAN_MAC>` | Cloned MAC + Static/DHCP WAN; zero-ticket cutover |
| **Direct Home LAN** | `lan` (`br-lan`: `lan1`–`lan4` + APs) | `192.168.1.1/24` | Direct ISP path; lowest gaming ping & full speed |
| **Direct 5 GHz Wi-Fi** | `phy1-ap0` (`radio1`) | `<HOME_5G_SSID>` · `HE40` (or `HE80`) | Primary high-speed gaming & daily Wi-Fi |
| **Direct 2.4 GHz Wi-Fi** | `phy0-ap0` (`radio0`) | `<HOME_2G_SSID>` · Ch `1` / `6` / `11` (`HE20`) | Long-range through-wall & IoT coverage |
| **Optional VPN LAN** | `vpnlan` (`br-vpn`, `bridge_empty='1'`) | `192.168.20.1/24`, DHCP DNS `<VPN_DNS_IP>` | Isolated VPN clients only; routed via `<WG_IFACE>` |
| **Optional VPN Wi-Fi** | `phy1-ap1` (`radio1`) | `<VPN_5G_SSID>` · 5 GHz only | 5 GHz only (`2.4 GHz` VPN disabled to save airtime) |
| **Optional WireGuard** | `<WG_IFACE>` (`vpn_wan` zone) | MTU `1420`, MSS `1340`, `route_allowed_ips='0'` | Fail-closed kill switch + watchdog |

---

## 2. Pre-Flight Checklist & Second-Hand Hardware Health Audit

### Step 0A — Gather Your Old Router's Settings (Before Unplugging It)

Log into your existing router's admin page and write down these exact values:

| Setting to Copy | Placeholder Used in This Guide | Where to Find It on Old Router |
| :--- | :--- | :--- |
| **WAN MAC Address** | `<OLD_WAN_MAC>` *(colon format `aa:bb:cc:dd:ee:ff`)* | Status / Internet Status *(copy **WAN MAC**, not LAN MAC)* |
| **WAN Connection Type** | `static` *(or `dhcp` / `pppoe`)* | Internet / WAN Settings |
| **Static IP & Netmask** | `<ISP_STATIC_IP>` / `<ISP_NETMASK>` | Internet / WAN Settings *(only if Static IP)* |
| **Default Gateway** | `<ISP_GATEWAY>` | Internet / WAN Settings *(only if Static IP)* |
| **Primary / Secondary / Tertiary DNS** | `1.1.1.1` *(Cloudflare)*, `8.8.4.4` *(Google)*, `<ISP_DNS>` *(optional)* | Use **Cloudflare (`1.1.1.1`)** as Priority 1, **Google (`8.8.4.4`)** as Priority 2, and your **ISP DNS** *(if available)* as Priority 3 (note your ISP DNS from your old router too) |
| **Old Router LAN IP** | e.g. `192.168.0.1` | LAN Settings *(ensure it differs from OpenWrt's `192.168.1.1`)* |

> **Tip:** Make sure no PC on your LAN is spoofing `<OLD_WAN_MAC>` on its Ethernet adapter (in Windows **Device Manager → Network adapters → Properties → Advanced → Network Address**, keep it set to **Not Present**).

### Step 0B — Understand Second-Hand Hardware Wear & Telemetry Limits

If you bought a used `JIDU 6401` (`JIDU6J01`), OpenWrt telemetry can verify internal wear objectively after flashing:

- **What Telemetry Measures:** SPI-NAND vendor/size, **overall NAND flash health percentage (out of `100%`)**, bad physical erase blocks (`bad_peb_count`), per-block erase counts (`max_ec` / `mean_ec`), ECC failures vs. corrected bitflips across MTD partitions, intact `Factory` RF EEPROM calibration, Wi-Fi `SER` firmware crash registers, SoC/RF thermals (`hwmon`), and Ethernet PHY CRC/FCS/align errors.
- **What Telemetry Cannot Measure:** Neither U-Boot nor OpenWrt stores a factory manufacture date or lifetime power-on hours, and software cannot inspect physical electrolytic capacitors or the external **12V DC power adapter** (often the first part to age on used units).

### Step 0C — Read-Only Hardware Health Audit (Post-Flash SSH)

Once OpenWrt is running and SSH is enabled, paste this read-only audit into `ssh root@192.168.1.1`:

```sh
echo "=== SYSTEM & MEMORY ==="
uptime; free -m; df -h /overlay
echo "=== THERMALS ==="
for h in /sys/class/hwmon/hwmon*; do
  echo "$(cat $h/name 2>/dev/null): $(cat $h/temp1_input 2>/dev/null) (crit=$(cat $h/temp1_crit 2>/dev/null))"
done
echo "=== NAND & UBI WEAR & HEALTH (%) ==="
dmesg | grep -iE "spi-nand|ubi0: good PEBs|ubi0: max/mean"
ECC_FAIL=0
for m in /sys/class/mtd/mtd[0-9]; do
  EF=$(cat "$m/ecc_failures" 2>/dev/null || echo 0)
  ECC_FAIL=$((ECC_FAIL + EF))
  echo "$(basename $m) ($(cat $m/name)): bad=$(cat $m/bad_blocks) ecc_fail=$EF corr_bits=$(cat $m/corrected_bits)"
done
MAX_EC=$(cat /sys/class/ubi/ubi0/max_ec 2>/dev/null || echo 0)
BAD_PEB=$(cat /sys/class/ubi/ubi0/bad_peb_count 2>/dev/null || echo 0)
RES_PEB=$(cat /sys/class/ubi/ubi0/reserved_for_bad 2>/dev/null || echo 38)
[ "$RES_PEB" -le 0 ] 2>/dev/null && RES_PEB=38
awk -v ec="$MAX_EC" -v bad="$BAD_PEB" -v res="$RES_PEB" -v ef="$ECC_FAIL" 'BEGIN {
  eh = (1 - (ec / 100000)) * 100; if (eh < 0) eh = 0;
  sh = (1 - (bad / res)) * 100;   if (sh < 0) sh = 0;
  hp = (ef > 0) ? 0 : (eh < sh ? eh : sh);
  printf "NAND Health: %.2f%% / 100%% (Erase Endurance: %.2f%% [max_ec=%d/100000] | Spare Pool: %.2f%% [bad=%d/%d] | ECC Failures: %d)\n", hp, eh, ec, sh, bad, res, ef;
}'
echo "=== WIFI EEPROM & CRASH REGISTERS ==="
for p in phy0 phy1; do
  echo "--- $p ---"
  cat /sys/kernel/debug/ieee80211/$p/mt76/sys_recovery 2>/dev/null | grep "SER_"
done
iwinfo | grep -E "ESSID|Tx-Power|Noise|offset"
echo "=== ETHERNET PHY & CRC ERRORS ==="
for i in eth0 wan; do
  echo "--- $i ---"
  ethtool "$i" 2>/dev/null | grep -E "Speed:|Duplex:|Link detected:"
  ethtool -S "$i" 2>/dev/null | grep -iE "crc|align|jabber|rx_fcs|rx_overflow|tx_drop|rx_drop"
done
```

Evaluate the results against this rubric:

| Hardware Metric | Healthy (Pass) | Caution (Watch) | Degraded (Avoid / Replace) |
| :--- | :--- | :--- | :--- |
| **`NAND Flash Health (%)`** | `95.00% – 100%` *(`>= 99.5%` near-new)* | `80.00% – 94.99%` | `< 80.00%` or any `ecc_failures > 0` |
| **`ubi0 bad_peb_count`** | `0` bad blocks (`100%` spare pool) | `1`–`5` static marks (`87%`–`97%` pool) | Increasing (`> 10` / `< 74%` pool) |
| **`ubi0 max_ec` / `mean_ec`** | `< 500` erases (`>= 99.50%` SLC life) | `500`–`3,000` (`97.00%`–`99.50%`) | `> 10,000` erases (`< 90.00%`) |
| **`mtd* ecc_failures`** | `0` on all partitions | `0` (rising `corrected_bits`) | Any `ecc_failures > 0` (`0%` health) |
| **`cpu_thermal` (Idle / Load)** | `35`–`55 °C` / `< 75 °C` | `55`–`70 °C` idle | `> 85 °C` sustained |
| **`mt7915_phy0/1` RF Temps** | `45`–`70 °C` (`< 75 °C`) | `75`–`90 °C` | `> 95 °C` (`110 °C` crit) |
| **Wi-Fi `SER` & `eeprom`** | All `0x00000000` + `none` offset | Isolated single recovery | Non-zero / missing caldata |
| **Ethernet `ethtool -S`** | `0` CRC / FCS / Align errors | Rare single drop on unplug | Climbing CRC / FCS / Jabber |

---

## 3. Core Setup Runbook (Flash to Fully Optimized Router)

Execute Stages 1 through 5 in order. **Stage 6 (SQM CAKE)** is optional and intended primarily for `150 Mbps+` plans when multiple devices saturate the line simultaneously.

### Stage 1A — Flash OpenWrt onto MediaTek `JIDU6J01` (`6201 / 6401 / 6601 / 6701`) & `JIDU6101` (Official `25.12.7`)

> **Hardware Warning:** Use images specifically built for the **MediaTek `MT7986` JioRouter AX6000** (`jiorouter_ax6000-jidu6j01` for `6201/6401/6601/6701`, or `jiorouter_ax6000-jidu6101` for `6101`). Official stable releases are hosted at **[downloads.openwrt.org (`25.12.7 mediatek/filogic`)](https://downloads.openwrt.org/releases/25.12.7/targets/mediatek/filogic/)** and **[Firmware Selector (`25.12.7`)](https://firmware-selector.openwrt.org/?version=25.12.7&target=mediatek%2Ffilogic&id=jiorouter_ax6000-jidu6j01)**. **Do NOT** flash `JIDU6J01` images or `flasher.py` onto Snapdragon `JIDU6J11`, and never disconnect Ethernet or power mid-flash.

1. **Install WSL (if not installed):** Open PowerShell as Administrator, run `wsl --install`, reboot if prompted, and open **Ubuntu**.
2. **Install Python & SSH dependencies inside Ubuntu/WSL:**
   ```sh
   sudo apt update
   sudo apt install -y python3 python3-requests openssh-client sshpass
   python3 --version
   ```
3. **Prepare Flashing Files:** Place your `JIDU6J01` flasher package (`flasher.py`, `maxshell.py`, `openwrt-mediatek-filogic-jiorouter_ax6000-jidu6j01-initramfs-factory.ubi`, `openwrt-mediatek-filogic-jiorouter_ax6000-jidu6j01-initramfs-kernel.bin`, `openwrt-mediatek-filogic-jiorouter_ax6000-jidu6j01-squashfs-sysupgrade.bin`) together in one directory.
4. **Connect Hardware:** Plug an Ethernet cable directly from your PC to a **LAN** port on the powered-on `JIDU 6401` (keep the ONT/modem unplugged from the **WAN** port).
5. **Run the Flasher:** Inside that folder, open WSL (`wsl` in PowerShell) and run:
   ```sh
   python3 flasher.py
   ```
6. **Wait 4–5 Minutes:** The script unlocks stock SSH, uploads and boots the temporary `initramfs` image, flashes permanent `squashfs-sysupgrade.bin`, and reboots. An informational disconnect/error at the very end during the final reboot is normal.

**Verify:** Open `http://192.168.1.1` in your browser; the OpenWrt LuCI interface should load.

---

### Stage 1B — Qualcomm Snapdragon `JIDU6J11` Series (`6111 / 6411 / 6611 / 6711 / 6811 / 6911` — Official `SNAPSHOT`)

Unlike MediaTek `JIDU6J01` (which ships on stable OpenWrt `25.12.7`), the **Qualcomm Snapdragon `IPQ9554` `JIDU6J11` family** (`qualcommbe/ipq95xx`, merged in [openwrt/openwrt#26498](https://github.com/openwrt/openwrt/pull/26498)) currently runs **Official OpenWrt `SNAPSHOT` only** ([SNAPSHOT `qualcommbe/ipq95xx`](https://downloads.openwrt.org/snapshots/targets/qualcommbe/ipq95xx/)). Follow these strict hardware rules before flashing:

1. **Match Your Exact SKU Image (Required for Wi-Fi BDF Calibration):** Each `6J11` variant has its own image ID (`jiorouter_ax6000-jidu6111`, `jidu6411`, `jidu6611`, `jidu6711`, `jidu6811`, `jidu6911`). Never flash the wrong SKU.
2. **Check Your Exact UART Serial Voltage Before Connecting TX/RX:**
   - `6111`, `6411`, `6611` → **`3.3 V` UART** (`115200 8N1`)
   - `6711`, `6811`, `6911` → **`1.8 V` UART ONLY** *(connecting a `3.3 V` adapter can permanently damage the SoC UART pins)*
3. **Mandatory Partition Backup Before First `sysupgrade`:** Back up stock `0:ART` (MACs + RF calibration), `MFG`, `0:BDF`, plus `rootfs_1`, `rootfs`, `customfs`, and U-Boot `printenv`. The first OpenWrt `sysupgrade` rewrites U-Boot env (`mtdparts`, `bootcmd`, `bootargs`) and formats `ubi`.
4. **Pre-Bundle LuCI & USB Tethering via Firmware Selector (Strongly Recommended for Snapshot):** Snapshot builds exclude LuCI by default, and kernel `kmod-*` builds change daily (`vermagic`). Open **[OpenWrt Firmware Selector (`SNAPSHOT`)](https://firmware-selector.openwrt.org/?version=SNAPSHOT&target=qualcommbe%2Fipq95xx&id=jiorouter_ax6000-jidu6111)**, pick your **exact** `jidu6x11` SKU, click **Customize installed packages**, add **`luci luci-ssl owut luci-app-attendedsysupgrade mbim-utils kmod-usb-net-cdc-mbim kmod-usb-net-rndis kmod-usb-net-ipheth usbmuxd`** (plus any `kmod-usb3`, `kmod-wireguard`, `wireguard-tools`, `pbr`, `sqm-scripts`, `nlbwmon` you plan to use), wait for the custom build, and download both `-initramfs-uImage.itb` and `-squashfs-sysupgrade.bin`.
5. **TFTP Boot `initramfs` → Flash `sysupgrade` ([PR #26498](https://github.com/openwrt/openwrt/pull/26498)):**
   ```sh
   # At the U-Boot prompt (UART 115200 8N1; use 3.3V or 1.8V matching your SKU):
   setenv ipaddr 192.168.1.1
   setenv serverip 192.168.1.2
   tftpboot 0x44000000 openwrt-qualcommbe-ipq95xx-jiorouter_ax6000-<sku>-initramfs-uImage.itb
   bootm 0x44000000
   # Once OpenWrt initramfs boots, copy sysupgrade to /tmp and flash:
   sysupgrade /tmp/openwrt-qualcommbe-ipq95xx-jiorouter_ax6000-<sku>-squashfs-sysupgrade.bin
   ```
   *(If you flashed a stock raw `SNAPSHOT` without LuCI, configure WAN first over SSH in Stages 2–3, then install `apk update && apk add luci luci-ssl` immediately while your snapshot build is current.)*

---

### Stage 2 — Secure LuCI/SSH & Verify LAN Subnet Separation

1. Open `https://192.168.1.1` (accept the self-signed certificate), log in as `root` (empty password initially), and go to **System → Administration**.
2. Enter a strong `root` password twice and click **Save & Apply** (this secures LuCI and enables Dropbear SSH on port `22`).
- **LAN Collision & Static-Device Subnet Check:**
   - If your upstream ONT is bridged or uses Static IP (and your old router was `192.168.0.1/24`), keep OpenWrt's default **`192.168.1.1/24`** (or move to `192.168.31.1/24` if your upstream ISP box itself sits at `192.168.1.1`).
   - **If you have existing static `192.168.0.x` devices on your LAN (e.g., cameras at `.111`–`.160` and an NVR at `.205`–`.210`):** Leave your old router powered off, move OpenWrt's `lan` to `192.168.0.1/24`, and carve DHCP cleanly around your static blocks (giving `189` total DHCP leases across `.10–.110`, `.161–.204`, and `.211–.254` with zero IP collisions):
     ```sh
     # On OpenWrt 25.12+, 'network.lan.ipaddr' uses CIDR notation (e.g. 192.168.0.1/24)
     uci -q delete network.lan.ipaddr
     uci add_list network.lan.ipaddr='192.168.0.1/24'
     # Pool 1 (.10-.110 = 101 IPs) | Reserves .1-.9 (routers) and .111-.160 (50 cameras)
     uci set dhcp.lan.start='10'
     uci set dhcp.lan.limit='101'
     # Pool 2 (.161-.204 = 44 IPs) | Reserves .205-.210 (NVR block)
     uci set dhcp.lan_mid=dhcp && uci set dhcp.lan_mid.interface='lan' && uci set dhcp.lan_mid.start='161' && uci set dhcp.lan_mid.limit='44' && uci set dhcp.lan_mid.leasetime='12h' && uci set dhcp.lan_mid.dhcpv4='server' && uci set dhcp.lan_mid.dhcpv6='disabled' && uci set dhcp.lan_mid.ra='disabled'
     # Pool 3 (.211-.254 = 44 IPs)
     uci set dhcp.lan_high=dhcp && uci set dhcp.lan_high.interface='lan' && uci set dhcp.lan_high.start='211' && uci set dhcp.lan_high.limit='44' && uci set dhcp.lan_high.leasetime='12h' && uci set dhcp.lan_high.dhcpv4='server' && uci set dhcp.lan_high.dhcpv6='disabled' && uci set dhcp.lan_high.ra='disabled'
     uci commit network && uci commit dhcp
     /etc/init.d/dnsmasq restart && /etc/init.d/network restart
     ```
     > **Downsides & Scaling Past 189 Devices:**
     > - **Old router conflict:** Keep the old `192.168.0.1` router unplugged while OpenWrt uses `192.168.0.1/24`.
     > - **Shorten lease time for busy guests:** `uci set dhcp.lan.leasetime='2h'` (and on `lan_mid` / `lan_high`) releases temporary guest leases 6× faster.
     > - **Need 250+ extra devices:** Add a separate Guest/IoT subnet (`192.168.30.1/24`) instead of blindly switching `lan` to `/23` (`255.255.254.0`), which would require updating subnet masks on static cameras/NVR.

**Verify:** Connect via `ssh root@192.168.1.1` using your new password.

---

### Stage 3 — Clone Old Router WAN MAC & Configure Static ISP WAN (or DHCP)

Cloning `<OLD_WAN_MAC>` makes your ISP's ONU/OLT recognize the new OpenWrt router as your previous router immediately. Setting `peerdns='0'` with explicit resolvers lets `dnsmasq` serve cached lookups locally.

First **unplug the ONT cable from your old router and power the old router off**, then run via SSH (`ssh root@192.168.1.1`):

```sh
# 1. Dynamically detect which @device index is 'wan' (typically 5 on JIDU6J01)
WAN_IDX=$(uci show network | awk -F'[][]' '/\.name=.wan./ {print $2; exit}')
echo "Detected wan device index: $WAN_IDX"

# 2. Clone Old Router WAN MAC & configure Static IP WAN
#    - If your ISP uses DHCP:   uci set network.wan.proto='dhcp' (omit ipaddr/netmask/gateway)
#    - If your ISP uses PPPoE:  uci set network.wan.proto='pppoe'; uci set network.wan.username='<USER>'; uci set network.wan.password='<PASS>'
#      (and if VLAN-tagged, e.g. VLAN 100: uci set network.wan.device='wan.100')
uci set network.@device[$WAN_IDX].macaddr='<OLD_WAN_MAC>'
uci set network.wan.proto='static'
uci set network.wan.ipaddr='<ISP_STATIC_IP>'
uci set network.wan.netmask='<ISP_NETMASK>'
uci set network.wan.gateway='<ISP_GATEWAY>'
uci set network.wan.peerdns='0'
uci -q delete network.wan.dns
uci add_list network.wan.dns='1.1.1.1'        # Priority 1: Cloudflare DNS (or put <ISP_DNS> first for ECS-sensitive CDNs/games)
uci add_list network.wan.dns='8.8.4.4'        # Priority 2: Google Secondary DNS
# Priority 3 (optional): add your ISP's custom DNS below if available
# uci add_list network.wan.dns='<ISP_DNS>'
uci commit network
# Enforce strict Priority 1 -> 2 -> 3 order in dnsmasq (prevents carrier DNS from winning latency races)
uci set dhcp.@dnsmasq[0].strictorder='1'
uci commit dhcp && /etc/init.d/dnsmasq restart
/etc/init.d/network reload
```

> **Choosing Priority 1 DNS (`<ISP_DNS>` vs. `1.1.1.1` / `8.8.4.4`) with `strictorder='1'`:**
> - With `strictorder='1'`, `dnsmasq` **strictly tries your DNS servers top-to-bottom** (Priority 1 first, only falling back to Priority 2/3 if Priority 1 times out—unlike default `dnsmasq`, which races servers).
> - **Cloudflare (`1.1.1.1`)** intentionally strips EDNS Client Subnet (`ECS`) for privacy. On some regional ISPs, `ECS`-sensitive CDNs or mobile games (for example, Supercell's Clash Royale) can stall on `1.1.1.1` or experience higher UDP-53 jitter than your local ISP resolver. If a game/app fails on `1.1.1.1` but works on cellular data, place `<ISP_DNS>` **first** (`<ISP_DNS>` → `1.1.1.1` → `8.8.4.4`) for lowest lookup latency and ISP-local CDN routing while keeping Cloudflare and Google as automatic failbacks.

Now plug the ONT Ethernet cable into the OpenWrt router's **WAN** port.

**Verify:**

```sh
ethtool wan | grep -E "Speed:|Duplex:|Link detected:"
ip -o link show wan
ping -c 4 <ISP_GATEWAY>
ping -c 4 1.1.1.1
```

Expected: `Speed: 1000Mb/s`, `Duplex: Full`, `Link detected: yes`, `<OLD_WAN_MAC>` on `wan`, and `0%` packet loss.

---

### Stage 3B — USB Phone Tethering & Automatic Failover WAN (`tether` / `usb0`)

Both `JIDU6J01` (`xhci-mtk` USB controller) and `JIDU6J11` (`USB 3.0`) support Android **RNDIS**, cellular **MBIM/NCM/ECM**, and iPhone **ipheth** USB tethering so your router, Wi-Fi clients, and Ethernet-connected PCs seamlessly use mobile data as an automatic backup whenever fiber `wan` is unplugged (`linkdown`):

```sh
# 1. Install USB tethering & MBIM packages (Android RNDIS, MBIM modems, iPhone USB, CDC Ether/NCM)
apk update
apk add mbim-utils kmod-usb-net-cdc-mbim kmod-usb-net-rndis kmod-usb-net-ipheth usbmuxd kmod-usb-net-cdc-ether kmod-usb-net-cdc-ncm usbutils

# 2. Configure 'tether' interface on usb0 (metric 20 + peerdns='0' so carrier phone RPZ/censorship DNS never overrides 1.1.1.1 / 8.8.4.4)
uci set network.tether=interface
uci set network.tether.proto='dhcp'
uci set network.tether.device='usb0'
uci set network.tether.metric='20'
uci set network.tether.peerdns='0'
uci -q delete network.tether.dns
uci add_list network.tether.dns='1.1.1.1'
uci add_list network.tether.dns='8.8.4.4'
uci commit network
uci set dhcp.@dnsmasq[0].strictorder='1'
uci commit dhcp
/etc/init.d/dnsmasq restart

# 3. Attach 'tether' to the standard 'wan' firewall zone (NAT masquerade + firewall protection)
WAN_ZONE=$(uci show firewall | awk -F'[][]' '/\.name=.wan./ {print $2; exit}')
uci -q del_list firewall.@zone[$WAN_ZONE].network='tether'
uci add_list firewall.@zone[$WAN_ZONE].network='tether'
uci commit firewall

# 4. Critical for static-IP fiber fallback: ignore linkdown wan default route while fiber cable is unplugged
grep -q "ignore_routes_with_linkdown" /etc/sysctl.conf || printf "\nnet.ipv4.conf.all.ignore_routes_with_linkdown=1\nnet.ipv4.conf.default.ignore_routes_with_linkdown=1\n" >> /etc/sysctl.conf
/etc/init.d/sysctl restart
# Use full 'network restart' (not just 'reload') when newly installing netifd/USB/WireGuard protocol packages so netifd scans /lib/netifd/proto/
/etc/init.d/network restart
/etc/init.d/firewall restart
```

> **Verify & Troubleshooting:** Plug your phone into the router's USB port, enable **USB Tethering**, and confirm `lsusb` shows your phone, `ip addr show dev usb0` receives a phone subnet IP, `ip route show` marks `wan` as `dead linkdown` (forwarding Ethernet & Wi-Fi clients over `usb0`), and `ping -c 3 1.1.1.1` succeeds. When fiber Ethernet is plugged back into `wan`, `wan` (`metric 0`) resumes automatically.
> - **Why Windows Ethernet May Initially Say "No Internet":** If your PC was already plugged in via Ethernet *before* `tether` + `ignore_routes_with_linkdown=1` came up, Windows NCSI caches `LocalNetwork` ("No internet"). Running `/etc/init.d/network restart` (or unplugging/replugging the LAN cable / running `Restart-NetAdapter Ethernet` in PowerShell) forces Windows to re-probe `www.msftconnecttest.com` and immediately flips Ethernet to **`Internet`**.
> - **Why `Interfaces` Can Show `"Unsupported protocol type"` Right After Installing WireGuard/USB Packages:** `netifd` only loads `/lib/netifd/proto/*.sh` on full daemon start. Running `/etc/init.d/network restart && rm -rf /tmp/luci-modulecache /tmp/luci-indexcache*` registers `wireguard.sh` immediately so `wg_pia` and `tether` appear cleanly in LuCI.

---

### Stage 3C — IPv4-Only ISP Cleanup: Disable Dead LAN IPv6 (`RA`/`DHCPv6`) & Filter `AAAA` Records

![IPv4-Only ISP Cleanup & strictorder DNS Flow](./assets/diagrams/ipv4-dns-ipv6-flow.svg)

**What this does (in plain English):**
Think of IPv4 and IPv6 as two separate road systems to the internet. Many fiber ISPs only give you **IPv4** (`ip -6 route show` has no public `::/0` default route). Even when your ISP has no IPv6 internet, OpenWrt by default:
1. Broadcasts a private local-only IPv6 prefix (`fdxx:...`, via **Router Advertisements / `ra`** and **`dhcpv6`**) so phones and laptops think an IPv6 path exists.
2. Returns IPv6 **`AAAA`** DNS records (`filter_aaaa='0'`) alongside IPv4 **`A`** records.

Web browsers handle dead IPv6 quickly, **but mobile games, C++/Unity SDKs, and smart TVs often try the IPv6 `AAAA` address first over `fdxx:...` and hang on the loading screen** instead of falling back cleanly to IPv4.

**Do I need this? (Better ON or OFF?):**
- **Check your WAN first:** Run `ip -6 route show | grep default`.
- **If empty (IPv4-only ISP):** Applying this tweak (**`ra='disabled'`**, **`dhcpv6='disabled'`**, **`filter_aaaa='1'`**) is recommended. Everything on an IPv4-only ISP (including `pbr` with `ipv6_enabled='0'`) runs faster and avoids random app/game loading stalls, with zero downside for normal internet use.
- **If your ISP provides real public IPv6** (or enables it in the future): Skip this step or reverse it anytime.

```sh
# Stop advertising local-only fdxx:... IPv6 addresses and strip IPv6 AAAA records from DNS replies
uci set dhcp.lan.dhcpv6='disabled'
uci set dhcp.lan.ra='disabled'
uci set dhcp.@dnsmasq[0].filter_aaaa='1'
uci commit dhcp
/etc/init.d/odhcpd restart
/etc/init.d/dnsmasq restart
```

**Verify (and toggle Wi-Fi Off/On on phones afterward to drop any old `fdxx:...` IPv6 address):**

```sh
uci show dhcp.lan | grep -E "dhcpv6|ra"
uci get dhcp.@dnsmasq[0].filter_aaaa        # Expect: 1
nslookup game-assets.clashroyaleapp.com 127.0.0.1   # Expect: IPv4 'Address:' lines only, zero IPv6 'AAAA' lines
```

**100% Reversible Anytime (via SSH or LuCI):**
- **LuCI (`Network → Interfaces → Edit lan → DHCP Server → IPv6 Settings` & `Network → DHCP and DNS → Filter`):** Switch `RA-Service` and `DHCPv6-Service` back to `server mode`, and uncheck `Filter IPv6 AAAA records`.
- **SSH Rollback:**
  ```sh
  uci set dhcp.lan.dhcpv6='server'
  uci set dhcp.lan.ra='server'
  uci set dhcp.@dnsmasq[0].filter_aaaa='0'
  uci commit dhcp && /etc/init.d/odhcpd restart && /etc/init.d/dnsmasq restart
  ```

---

### Stage 4 — Wi-Fi Calibration: Country, Bandwidth, Channels & Stability

- **2.4 GHz (`radio0`):** Use **`HE20` (`20 MHz`)** on the cleanest of Channels **`1`, `6`, or `11`** for maximum through-wall range without overlapping neighboring channels.
- **5 GHz (`radio1`):** Use **`HE40`** (ideal for `100`–`350 Mbps` plans and stronger wall penetration) or **`HE80`** (for `500`–`1000 Mbps` plans).
  - **Non-DFS channels** (`36–48` or `149–161`) come up immediately on reboot with zero radar wait.
  - **DFS channels** (e.g. Channel `60` under regulatory codes like `PA`) often have cleaner airspace and lower interference, at the cost of a ~60-second DFS CAC radar scan on Wi-Fi restart. Check allowed channels via `iw reg get`.
- **Keep Clients Connected:** Set `disassoc_low_ack='0'` and `uapsd='0'` on AP interfaces to prevent aggressive idle drops and power-save jitter.

```sh
uci set wireless.radio0.country='<COUNTRY_CODE>'   # e.g., PA, IN, US (check legal regulatory domain)
uci set wireless.radio0.channel='1'                # Cleanest of 1, 6, or 11
uci set wireless.radio0.htmode='HE20'
uci set wireless.default_radio0.ssid='<HOME_2G_SSID>'
uci set wireless.default_radio0.encryption='psk2'
uci set wireless.default_radio0.key='<WIFI_PASSWORD>'

uci set wireless.radio1.country='<COUNTRY_CODE>'
uci set wireless.radio1.channel='36'               # 36/149 for instant boot, or clean DFS channel (e.g. 60)
uci set wireless.radio1.htmode='HE40'
uci -q delete wireless.radio1.txpower
uci set wireless.default_radio1.ssid='<HOME_5G_SSID>'
uci set wireless.default_radio1.encryption='psk2'
uci set wireless.default_radio1.key='<WIFI_PASSWORD>'

for iface in $(uci show wireless | awk -F'[.=]' '$3 == "wifi-iface" {print $2}'); do
  if [ "$(uci -q get wireless.$iface.mode)" = "ap" ]; then
    uci set wireless.$iface.disassoc_low_ack='0'
    uci set wireless.$iface.uapsd='0'
  fi
done
uci commit wireless
wifi reload
```

**Verify:** Run `iwinfo` (wait ~60s first if using a DFS channel) and confirm both `phy0-ap0` and `phy1-ap0` are active at expected channel width and TX power.

---

### Stage 4B (Optional) — Adding a Secondary Consumer Router via 2.4 GHz WDS Without Interference

If you use an older dual-band consumer router (for example, a TP-Link Archer C64) in another room over **2.4 GHz WDS** to feed wired Ethernet devices (such as a PC, smart TV, or CCTV PoE switch/NVR):

1. **Match 2.4 GHz Radio Exactly (Zero Adjacent Bleed):** Set the secondary router's 2.4 GHz channel to the **same fixed channel** as OpenWrt (`1`, `6`, or `11`), **Channel Width = `20 MHz`** (never `Auto` / `40 MHz`), and **Mode = `802.11n only`** (or `802.11g/n mixed` only if legacy IoT needs `802.11g`—never leave `802.11b` enabled).
2. **Configure 2.4 GHz WDS (`Lock to AP`):** Enable WDS Bridging, run **Survey** to select your main OpenWrt 2.4 GHz SSID & BSSID, check **Lock to AP** (prevents hopping onto another extender/node), set `WPA-PSK/WPA2-PSK`, and verify WDS status shows **`Connected` / `Run`**.
3. **Eliminate Extra Beacons & 5 GHz Overlap:**
   - Turn **EasyMesh / OneMesh OFF** on the secondary router (stops extra hidden backhaul beacons on both bands).
   - If you only need wired LAN ports or 2.4 GHz coverage from the secondary router, turn **5 GHz OFF** (eliminates 5 GHz interference). If you enable 5 GHz, pin it to a non-overlapping channel (e.g., `149`/`153` when main is on `36` or `60`).
   - Lower secondary 2.4 GHz **Transmit Power** to `Middle` if positioned close to the main router, and prefer **Ethernet** for clients on the secondary router so 2.4 GHz WDS airtime is not halved by wireless client repeating.
4. **Move Secondary Router Into Main Subnet & Disable DHCP:**
   - Change the secondary router's **LAN IP** to an unused address in OpenWrt's subnet (e.g., `.3` outside OpenWrt's DHCP pool), turn **DHCP Server OFF**, and leave its **WAN port unplugged**.
   - **Static Devices Behind WDS (e.g., NVR / Cameras):** Many consumer WDS bridges translate client MACs via Proxy-ARP (showing wired devices behind the bridge under the bridge's WDS MAC in OpenWrt ARP). Always assign static IPs directly on fixed devices (outside OpenWrt's DHCP range) rather than relying on MAC-based DHCP reservations on OpenWrt.
   - *(Compatibility note: If clients behind a WDS bridge fail DHCP over OpenWrt `mt76`, enable 4-address WDS on OpenWrt via `uci set wireless.default_radio0.wds='1' && uci commit wireless && wifi reload`.)*

---

### Stage 5 — All-Core Packet Steering & Persistent AQL Airtime Limits (`mt76` on `6J01`)

> **Snapdragon `JIDU6J11` Note:** `packet_steering='2'` works on both MediaTek `6J01` and Qualcomm `6J11`, **but `aql_txq_limit` (`mt76`) applies ONLY to MediaTek `JIDU6J01` / `6101`** — skip the `aql_txq_limit` commands and hotplug script on `JIDU6J11` (`ath11k`).

Enabling `packet_steering='2'` spreads receive packet processing (`rps_cpus=f`) across all 4 cores, and capping `aql_txq_limit` to **`2500 2500` µs** keeps MediaTek `mt76` Wi-Fi driver transmit queues shallow under load across reboots, hotplug reloads, and sysupgrades:

```sh
uci set network.globals.packet_steering='2'
uci commit network
[ -x /etc/init.d/packet_steering ] && /etc/init.d/packet_steering restart
INTERFACE=eth0 ACTION=add /sbin/hotplug-call net

for phy in phy0 phy1; do
  for ac in 0 1 2 3; do
    echo "$ac 2500 2500" > "/sys/kernel/debug/ieee80211/$phy/aql_txq_limit" 2>/dev/null
  done
done

sed -i '/aql_txq_limit/d' /etc/rc.local
sed -i '/exit 0/i ( sleep 5; for phy in phy0 phy1; do for ac in 0 1 2 3; do echo $ac 2500 2500 > /sys/kernel/debug/ieee80211/$phy/aql_txq_limit 2>/dev/null; done; done ) &' /etc/rc.local

cat << 'EOF' > /etc/hotplug.d/net/99-aql-limit
case "$INTERFACE" in
  phy0-*|phy1-*) [ "$ACTION" = "add" ] && {
    for phy in phy0 phy1; do
      for ac in 0 1 2 3; do
        echo "$ac 2500 2500" > "/sys/kernel/debug/ieee80211/$phy/aql_txq_limit" 2>/dev/null
      done
    done
  } ;;
esac
EOF
chmod +x /etc/hotplug.d/net/99-aql-limit
grep -q "/etc/hotplug.d/net/99-aql-limit" /etc/sysupgrade.conf || echo "/etc/hotplug.d/net/99-aql-limit" >> /etc/sysupgrade.conf
```

**Verify:** Run `grep . /sys/class/net/*/queues/rx-0/rps_cpus` (confirm `:f` on `eth0`, `phy0-ap0`, `phy1-ap0`) and `cat /sys/kernel/debug/ieee80211/phy*/aql_txq_limit` (confirm `2500 2500`).

---

### Stage 6 (Optional — `150–200 Mbps+` Plans Only) — SQM (`CAKE` on `wan` with `ingress`)

**When to keep SQM disabled vs. enabled (strictly optional):**

- **Keep SQM disabled (`enabled='0'`)** if your plan is below `150–200 Mbps`, if you prefer full raw headline throughput, or if Stage 5 (`AQL 2500/2500` + `packet_steering='2'` + `fq_codel`) already keeps your loaded latency Grade `A`–`B`.
- **Enable CAKE SQM** on **`150–200 Mbps+`** plans when multiple devices stream/download simultaneously while someone games or uses voice calls and you see download bufferbloat Grade `C`–`F` in **[NetPulse 6J01](https://biraj2004.github.io/Jio-JIDU-6J01-Config/)**.

> **Why CAKE shaped throughput reads ~4.6% lower:** `CAKE` (`overhead 18`) shapes Layer-2 Ethernet frames *including* packet headers, so TCP payload speed equals roughly `shaped_kbps × 0.954`. Start around `85%`–`92%` of your measured line speed (for example, `137000` / `137000` kbps or `128000` / `136000` kbps on a `150 Mbps` symmetric fiber plan). Note that SQM requires `flow_offloading='0'`.

```sh
# Install SQM packages if not already present (OpenWrt 25.12 apk)
apk update && apk add sqm-scripts kmod-sched-cake

uci set sqm.eth1.enabled='1'
uci set sqm.eth1.interface='wan'
uci set sqm.eth1.download='<MEASURED_DL_KBPS_85_TO_92PCT>'
uci set sqm.eth1.upload='<MEASURED_UL_KBPS_85_TO_92PCT>'
uci set sqm.eth1.qdisc='cake'
uci set sqm.eth1.script='layer_cake.qos'
uci set sqm.eth1.qdisc_advanced='1'
uci set sqm.eth1.squash_dscp='1'
uci set sqm.eth1.squash_ingress='1'
uci set sqm.eth1.ingress_ecn='ECN'
uci set sqm.eth1.egress_ecn='ECN'
uci set sqm.eth1.qdisc_really_really_advanced='1'
uci set sqm.eth1.iqdisc_opts='nat dual-dsthost ingress'
uci set sqm.eth1.eqdisc_opts='nat dual-srchost'
uci set sqm.eth1.linklayer='ethernet'
uci set sqm.eth1.overhead='18'
uci commit sqm
/etc/init.d/sqm enable
/etc/init.d/sqm restart
```

**Verify & Disable Anytime:**

```sh
tc -s qdisc show dev wan | head -n 4
tc -s qdisc show dev ifb4wan | head -n 4

# Disable SQM anytime without affecting anything else:
# uci set sqm.eth1.enabled='0'; uci commit sqm; /etc/init.d/sqm stop
```

---

## 4. Network & Bufferbloat Benchmarking (`NetPulse 6J01`)

Verify your router under idle, download saturation, upload saturation, and DNS queries using **[NetPulse 6J01](https://biraj2004.github.io/Jio-JIDU-6J01-Config/)** (or [Waveform Bufferbloat Test](https://www.waveform.com/tools/bufferbloat)):

| Bufferbloat Grade | Added Latency Under Load (`+Δ ms`) | Real-World Experience |
| :--- | :--- | :--- |
| **`A+`** | `< +5 ms` | Imperceptible added latency under load |
| **`A`** | `+5 ms` to `< +15 ms` | Excellent for competitive gaming & video calls |
| **`B`** | `+15 ms` to `< +30 ms` | Good; minor delay under full saturation |
| **`C`** | `+30 ms` to `< +60 ms` | Moderate bloat; voice/FPS may jitter during heavy downloads |
| **`D`** | `+60 ms` to `< +200 ms` | High bloat; noticeable lag under load |
| **`F`** | `>= +200 ms` | Severe bloat; enable SQM (`CAKE`) |

*(Note: NetPulse 6J01 / Waveform use the `A+`–`F` scale shown above. When comparing against benchmarks written on a compressed `A`–`E` summary scale, `< +30 ms` maps to `A+`/`A`/`B` and `>= +200 ms` maps to `D`/`F` depending on packet loss.)*

*(Note: When running NetPulse 6J01 from an `https://` origin such as GitHub Pages, browser mixed-content rules block plain `http://192.168.1.1` LAN hop probes; run NetPulse 6J01 locally over `http://` via `npm run preview` inside `web/` to test the local LAN/Wi-Fi hop directly.)*

---

## 5. Optional (Approved Devices & Paid VPN Accounts Only) — Isolated Split-Tunnel WireGuard + Kill Switch

> **100% Optional & Opt-In Only:** Because an active paid VPN subscription is required, VPN routing is **not configured by default** and is **never set as the router's primary WAN gateway**. Only devices that you explicitly approve (either by connecting to the separate VPN SSID `<VPN_5G_SSID>` or by matching an explicit Policy Routing `pbr` rule) ever traverse the tunnel; all normal home devices route directly over your ISP at full speed.

Skip this entire section if you only need direct ISP routing. Follow Stages 5A–5D only if you want an isolated secondary VPN SSID (`192.168.20.1/24`) with a fail-closed kill switch.

### 5A. Install WireGuard & Policy-Based Routing (`pbr`)

Replacing `ip-tiny` with `ip-full` enables `pbr` custom routing tables, and restarting `network` registers the WireGuard protocol handler in `netifd`:

```sh
apk update
apk add '!ip-tiny' ip-full jq curl wireguard-tools luci-proto-wireguard coreutils-stty coreutils-nl pbr luci-app-pbr
/etc/init.d/network restart
```

Provision your WireGuard interface (`<WG_IFACE>`, e.g. `wg0` or `wg_pia`) with **`route_allowed_ips='0'`** so the VPN does not hijack your main LAN's default route. *(If using a provider watchdog script such as `/opt/scripts/pia_wg.sh`, create `/etc/crontabs/root` via `touch /etc/crontabs/root`, persist `/opt/scripts/pia_wg.sh` in `/etc/sysupgrade.conf`, enable `cron`, set `route_allowed_ips='0'`, and restart the tunnel.)*

### 5B. Create Isolated `vpnlan` Subnet (`192.168.20.1/24`) & VPN DNS

```sh
DEV_IDX=$(uci show network | awk -F'[][]' '/\.name=.br-vpn./ {print $2; exit}')
if [ -z "$DEV_IDX" ]; then uci add network device; DEV_IDX="-1"; fi
uci set network.@device[$DEV_IDX].type='bridge'
uci set network.@device[$DEV_IDX].name='br-vpn'
uci set network.@device[$DEV_IDX].bridge_empty='1'

uci set network.vpnlan=interface
uci set network.vpnlan.proto='static'
uci set network.vpnlan.device='br-vpn'
uci set network.vpnlan.ipaddr='192.168.20.1'
uci set network.vpnlan.netmask='255.255.255.0'
uci commit network && /etc/init.d/network reload && ifup vpnlan

uci set dhcp.vpnlan=dhcp
uci set dhcp.vpnlan.interface='vpnlan'
uci set dhcp.vpnlan.start='100'
uci set dhcp.vpnlan.limit='150'
uci set dhcp.vpnlan.leasetime='12h'
uci -q delete dhcp.vpnlan.dhcp_option
uci add_list dhcp.vpnlan.dhcp_option='6,<VPN_DNS_IP>'
uci commit dhcp && /etc/init.d/dnsmasq restart
```

### 5C. Fail-Closed Kill Switch, 1340-Byte MSS Clamp & `pbr`

`flow_offloading` must stay `0` so `fw4` packet marks and MSS clamping are never bypassed. `vpnlan` forwards **only** to `vpn_wan` (never `wan`):

```sh
uci set firewall.@defaults[0].flow_offloading='0'
uci set firewall.@defaults[0].flow_offloading_hw='0'

uci add firewall zone
uci set firewall.@zone[-1].name='vpn_wan'
uci set firewall.@zone[-1].input='REJECT'
uci set firewall.@zone[-1].output='ACCEPT'
uci set firewall.@zone[-1].forward='REJECT'
uci set firewall.@zone[-1].masq='1'
uci set firewall.@zone[-1].mtu_fix='1'
uci add_list firewall.@zone[-1].network='<WG_IFACE>'

uci add firewall zone
uci set firewall.@zone[-1].name='vpnlan'
uci set firewall.@zone[-1].input='ACCEPT'
uci set firewall.@zone[-1].output='ACCEPT'
uci set firewall.@zone[-1].forward='REJECT'
uci set firewall.@zone[-1].mtu_fix='1'
uci add_list firewall.@zone[-1].network='vpnlan'

uci add firewall forwarding
uci set firewall.@forwarding[-1].src='vpnlan'
uci set firewall.@forwarding[-1].dest='vpn_wan'
uci commit firewall

cat << 'EOF' > /etc/nftables.d/99-wg-mss.nft
chain wg_mss_clamp {
    type filter hook forward priority mangle; policy accept;
    oifname "<WG_IFACE>" tcp flags syn tcp option maxseg size set 1340
    iifname "<WG_IFACE>" tcp flags syn tcp option maxseg size set 1340
}
EOF
fw4 reload

uci set pbr.config.enabled='1'
uci set pbr.config.ipv6_enabled='0'
uci set pbr.config.strict_enforcement='1'
uci set pbr.config.uplink_interface='wan'
uci -q del_list pbr.config.ignored_interface='wan'
uci add_list pbr.config.ignored_interface='wan6'
uci add pbr policy
uci set pbr.@policy[-1].name='VPN_LAN_POLICY'
uci set pbr.@policy[-1].src_addr='192.168.20.0/24'
uci set pbr.@policy[-1].interface='<WG_IFACE>'
uci commit pbr && /etc/init.d/pbr enable && /etc/init.d/pbr restart
```

### 5D. Dedicated 5 GHz VPN Wi-Fi SSID

Keeping the VPN SSID on 5 GHz only avoids extra beacon overhead on crowded 2.4 GHz while delivering higher WireGuard throughput:

```sh
uci add wireless wifi-iface
uci set wireless.@wifi-iface[-1].device='radio1'
uci set wireless.@wifi-iface[-1].network='vpnlan'
uci set wireless.@wifi-iface[-1].mode='ap'
uci set wireless.@wifi-iface[-1].ssid='<VPN_5G_SSID>'
uci set wireless.@wifi-iface[-1].encryption='psk2'
uci set wireless.@wifi-iface[-1].key='<VPN_WIFI_PASSWORD>'
uci set wireless.@wifi-iface[-1].disassoc_low_ack='0'
uci set wireless.@wifi-iface[-1].uapsd='0'
uci commit wireless && wifi reload
```

---

## 6. Quick Audit Commands, Backup & Instant Physical Rollback

### Quick Audit & Rollback Summary

```sh
ethtool wan | grep -E "Speed:|Link detected:"
ip -4 addr show | grep -E "wan|br-lan|br-vpn|<WG_IFACE>|inet "
ip route show
iwinfo | grep -E "ESSID|Channel|Tx-Power|Noise"
grep . /sys/class/net/*/queues/rx-0/rps_cpus | grep ":f"
cat /sys/kernel/debug/ieee80211/phy0/aql_txq_limit
cat /sys/kernel/debug/ieee80211/phy1/aql_txq_limit
uci show sqm
tc -s qdisc show dev wan | head -n 4
tc -s qdisc show dev ifb4wan | head -n 4
wg show <WG_IFACE> 2>/dev/null | grep -E "interface:|endpoint:|latest handshake:|transfer:"
nft list chain inet fw4 wg_mss_clamp 2>/dev/null
/etc/init.d/pbr status 2>/dev/null | tail -n 15
uci get luci.main.mediaurlbase
```

- **Save a LuCI Backup Archive:** Once verified, go to **System → Backup / Flash Firmware → Generate archive** in LuCI and store the `.tar.gz` safely offline so you can restore all configs and hotplug scripts in one step.
- **Avoid Duplicate MACs on LAN:** Never assign `<OLD_WAN_MAC>` to a PC/laptop NIC inside your LAN (`Network Address = Not Present` in Windows).
- **Instant Physical Rollback:** Because you cloned `<OLD_WAN_MAC>` without modifying your old router, simply unplug the OpenWrt router from the ONU (and power it off), then plug the ONU cable back into your old router's WAN port. Never connect both routers to the ONU simultaneously.

---

## 7. Final Step (After VPN Setup) — Modern LuCI UI Overhaul (`Carbon Edge`)

Install **[Carbon Edge](https://github.com/Biraj2004/luci-theme-carbon-edge)** (forked with full credit from **[mrjoechen/luci-theme-carbon](https://github.com/mrjoechen/luci-theme-carbon)**) after core routing and optional WireGuard setup are verified. It runs inside an isolated theme namespace (`/luci-static/carbon-edge`, `/etc/config/carbon_edge`, `CarbonEdge`) with zero background daemons, preserves **100% of default LuCI pages and controls** (`Simple` / `Pro` mode switch + `Show detailed status` unexpanded by default), hides **Carbon Edge Settings** in **Pro → System** by default, and lets you switch cleanly between `Bootstrap`, official `Carbon`, and `Carbon Edge` anytime without re-flashing. Heavily tested live on **`JioRouter AX6000 JIDU6J01`** (**OpenWrt `25.12.7` `r33553-be3d18fc70`**, Kernel `6.12.122`, official [OpenWrt Jio Hardware Entry](https://toh.openwrt.org/?view=normal&brand=jio)); other OpenWrt targets use this theme as-is under Apache-2.0 with no liability warranty.

```sh
# 1. Back up your working OpenWrt configuration first
sysupgrade -b /tmp/pre-carbon-edge-backup.tar.gz

# 2. Download & install Carbon Edge (use --files on OpenWrt 25.x apk without custom feeds)
curl -fsSL https://github.com/Biraj2004/luci-theme-carbon-edge/releases/latest/download/carbon-edge-install.sh -o /tmp/carbon-edge-install.sh
sh /tmp/carbon-edge-install.sh --files
rm -rf /tmp/luci-modulecache /tmp/luci-indexcache* /tmp/carbon-edge-install.sh
```

> **Tip:** Open `https://192.168.1.1/cgi-bin/luci/` (HTTPS) so Brave/Chrome offers its Save Password dialog and autofill cleanly, toggle the top-bar **OLED** pill anytime between **OLED Black** (router default) and shipping **Carbon** Light/Dark/Auto, and enable **Privacy** before taking any screenshot.

**Switch Themes, Coexist, or Roll Back Instantly:**

```sh
# Revert immediately to default OpenWrt Bootstrap anytime:
uci set luci.main.mediaurlbase='/luci-static/bootstrap' && uci commit luci

# Or switch to upstream Official Carbon (if installed in /luci-static/carbon):
uci set luci.main.mediaurlbase='/luci-static/carbon' && uci commit luci

# Switch back to Carbon Edge anytime:
uci set luci.main.mediaurlbase='/luci-static/carbon-edge' && uci commit luci

# Full uninstall (removes Carbon Edge only and restores Bootstrap):
curl -fsSL https://github.com/Biraj2004/luci-theme-carbon-edge/releases/latest/download/carbon-edge-install.sh -o /tmp/carbon-edge-install.sh
sh /tmp/carbon-edge-install.sh uninstall
rm -f /tmp/carbon-edge-install.sh
```

---

## 7B. Functional RGB Status LED Mapping (`JIDU6J01` — Optional, Zero VPN Logic)

In official OpenWrt `25.12.7` (and `25.12-SNAPSHOT`) for `jiorouter,ax6000-jidu6j01`, the Device Tree maps `led-boot`, `led-failsafe`, and `led-running` to `led-0` (`red:status`, GPIO `524`, `default-state='on'`), leaving `green:status` (GPIO `525`) and `blue:status` (GPIO `526`) off by default. To make the front RGB status LED reflect real WAN and USB tethering status (with zero VPN LED logic, RAM-cached state to avoid SPI-NAND wear, and `sysupgrade` persistence):

| Scenario | LED Color & Pattern | How It Triggers |
| :--- | :--- | :--- |
| **Fiber Internet Online (`wan`)** | **Solid GREEN** | `wan` link up, primary default route on `wan`, and `1.1.1.1` / `8.8.8.8` ping succeeds via `wan` |
| **USB Phone Tethering Online (`tether` / `usb0`)** | **Solid BLUE** | Active non-`linkdown` default route on `usb0` (when `wan` is down/unplugged) and ping succeeds via `usb0` |
| **Link / Cable Up, No Internet** | **Blinking RED** (`500 ms` on/off) | `wan` or `usb0` carrier is up (or DHCP pending), but upstream ping fails |
| **No Uplink (Unplugged & No USB Tether)** | **Solid RED** | Neither `wan` nor `usb0` has physical carrier |
| **Booting / Failsafe / Sysupgrade** | **Blink RED** / **Fast Blink RED** / **Blink BLUE** | Native OpenWrt `diag.sh` before `S96led` → `S97jio-led` take over |

```sh
# 1. Configure /etc/config/system LED entries (clears boot red at S96led)
while uci -q delete system.@led[0]; do :; done
uci set system.led_red=led && uci set system.led_red.name='Status Red' && uci set system.led_red.sysfs='red:status' && uci set system.led_red.trigger='none' && uci set system.led_red.default='0'
uci set system.led_green=led && uci set system.led_green.name='Status Green' && uci set system.led_green.sysfs='green:status' && uci set system.led_green.trigger='none' && uci set system.led_green.default='0'
uci set system.led_blue=led && uci set system.led_blue.name='Status Blue' && uci set system.led_blue.sysfs='blue:status' && uci set system.led_blue.trigger='none' && uci set system.led_blue.default='0'
uci commit system

# 2. Install /usr/sbin/jio-led-monitor + /etc/init.d/jio-led + hotplugs + /etc/sysupgrade.conf
cat << 'EOF' > /usr/sbin/jio-led-monitor
#!/bin/sh
LED_RED="/sys/class/leds/red:status"
LED_GREEN="/sys/class/leds/green:status"
LED_BLUE="/sys/class/leds/blue:status"
STATE_FILE="/tmp/jio-led.state"
LOCK_FILE="/tmp/jio-led.lock"
INTERVAL=10

set_off() { [ -d "$1" ] || return 0; echo none > "$1/trigger" 2>/dev/null || true; echo 0 > "$1/brightness" 2>/dev/null || true; }
set_solid() { [ -d "$1" ] || return 0; echo none > "$1/trigger" 2>/dev/null || true; echo 1 > "$1/brightness" 2>/dev/null || true; }
set_blink() { [ -d "$1" ] || return 0; echo timer > "$1/trigger" 2>/dev/null || true; echo "$2" > "$1/delay_on" 2>/dev/null || true; echo "$3" > "$1/delay_off" 2>/dev/null || true; }

apply_state() {
	local target="$1" prev=""
	[ -f "$STATE_FILE" ] && prev="$(cat "$STATE_FILE" 2>/dev/null)"
	[ "$target" = "$prev" ] && return 0
	case "$target" in
		green_solid) set_off "$LED_RED"; set_off "$LED_BLUE"; set_solid "$LED_GREEN" ;;
		blue_solid)  set_off "$LED_RED"; set_off "$LED_GREEN"; set_solid "$LED_BLUE" ;;
		red_blink)   set_off "$LED_GREEN"; set_off "$LED_BLUE"; set_blink "$LED_RED" 500 500 ;;
		red_solid|*) set_off "$LED_GREEN"; set_off "$LED_BLUE"; set_solid "$LED_RED" ;;
	esac
	echo "$target" > "$STATE_FILE"
}

check_ping() { ping -I "$1" -c 1 -W 2 1.1.1.1 >/dev/null 2>&1 || ping -I "$1" -c 1 -W 2 8.8.8.8 >/dev/null 2>&1; }

evaluate_once() {
	(
		flock -n 9 || exit 0
		local wan_carrier=0 usb_carrier=0 def_dev=""
		[ -r /sys/class/net/wan/carrier ] && wan_carrier="$(cat /sys/class/net/wan/carrier 2>/dev/null || echo 0)"
		[ -r /sys/class/net/usb0/carrier ] && usb_carrier="$(cat /sys/class/net/usb0/carrier 2>/dev/null || echo 0)"
		def_dev="$(ip -4 route show default 2>/dev/null | awk -v wc="$wan_carrier" '$0 !~ /linkdown/ { for (i=1;i<=NF;i++) if ($i=="dev") { d=$(i+1); if ((d=="wan" && wc=="1") || d~/^usb/ || d~/^wwan/ || d~/^eth1/) { print d; exit } } }')"
		if [ "$def_dev" = "wan" ] && [ "$wan_carrier" = "1" ]; then
			check_ping wan && apply_state "green_solid" || apply_state "red_blink"
			exit 0
		fi
		if [ -n "$def_dev" ] && [ "$def_dev" != "wan" ]; then
			check_ping "$def_dev" && apply_state "blue_solid" || apply_state "red_blink"
			exit 0
		fi
		if [ "$wan_carrier" = "1" ] || [ "$usb_carrier" = "1" ]; then apply_state "red_blink"; else apply_state "red_solid"; fi
	) 9>"$LOCK_FILE"
}

if [ "$1" = "--once" ]; then evaluate_once; exit 0; fi
rm -f "$STATE_FILE"
while true; do evaluate_once; sleep "$INTERVAL"; done
EOF
chmod +x /usr/sbin/jio-led-monitor

cat << 'EOF' > /etc/init.d/jio-led
#!/bin/sh /etc/rc.common
START=97
STOP=10
USE_PROCD=1
start_service() { procd_open_instance; procd_set_param command /usr/sbin/jio-led-monitor; procd_set_param respawn 3600 5 5; procd_close_instance; }
stop_service() { rm -f /tmp/jio-led.state; }
EOF
chmod +x /etc/init.d/jio-led

cat << 'EOF' > /etc/hotplug.d/iface/99-jio-led
case "$INTERFACE" in wan|tether) [ -x /usr/sbin/jio-led-monitor ] && ( sleep 1; /usr/sbin/jio-led-monitor --once ) & ;; esac
EOF
chmod +x /etc/hotplug.d/iface/99-jio-led

cat << 'EOF' > /etc/hotplug.d/net/99-jio-led
case "$INTERFACE" in wan|usb0) [ -x /usr/sbin/jio-led-monitor ] && ( sleep 1; /usr/sbin/jio-led-monitor --once ) & ;; esac
EOF
chmod +x /etc/hotplug.d/net/99-jio-led

for p in /etc/init.d/jio-led /usr/sbin/jio-led-monitor /etc/hotplug.d/iface/99-jio-led /etc/hotplug.d/net/99-jio-led; do
	grep -qxF "$p" /etc/sysupgrade.conf || echo "$p" >> /etc/sysupgrade.conf
done
/etc/init.d/led restart && /etc/init.d/jio-led enable && /etc/init.d/jio-led restart
```

---

## 8. Future OpenWrt Firmware Upgrades Without Headache (`25.12.7+` & `6J11` Snapshot)

Once running official OpenWrt (`25.12.7+` on `6J01` or `SNAPSHOT` on `6J11`), future upgrades (`25.12.8`, newer `SNAPSHOT` builds, or `6J11` Snapshot → Future Official Stable) preserve your WireGuard, PBR, Wi-Fi, SQM, `nlbwmon`, and Carbon Edge configs automatically if you keep custom paths registered:

1. **Protect custom scripts once:** Ensure `/opt/scripts`, `/etc/config/carbon_edge`, `/etc/init.d/jio-led`, `/usr/sbin/jio-led-monitor`, `/etc/hotplug.d/iface/99-jio-led`, `/etc/hotplug.d/net/99-jio-led`, and *(on MediaTek `6J01` only)* `/etc/hotplug.d/net/99-aql-limit` appear in `/etc/sysupgrade.conf` (verify with `sysupgrade -l`).
2. **Back up before upgrading:** `sysupgrade -b /tmp/pre-upgrade-backup.tar.gz` (or **System → Backup / Flash Firmware → Generate archive**).
3. **1-Click Custom Firmware Upgrade (recommended):** Install `luci-app-attendedsysupgrade` + `owut`. Open **System → Attended Sysupgrade** in LuCI (or run `owut upgrade` over SSH) — OpenWrt builds a custom firmware image containing all your installed packages (`wpad-openssl`, `dnsmasq-full`, `wireguard-tools`, `pbr`, `nlbwmon`, `sqm-scripts`, `luci-app-attendedsysupgrade`), verifies SHA-256, flashes cleanly, and keeps all settings intact.
   - **`JIDU6J11` Snapshot Tip:** On `SNAPSHOT`, **always** use **`owut upgrade`** / **Attended Sysupgrade** (or generate a fresh matching image in **[Firmware Selector](https://firmware-selector.openwrt.org/?version=SNAPSHOT&target=qualcommbe%2Fipq95xx&id=jiorouter_ax6000-jidu6111)**) instead of manually upgrading kernel modules after days of snapshot drift; when the next OpenWrt stable branch adds `qualcommbe/ipq95xx`, `owut upgrade --version-to <stable>` migrates `6J11` cleanly off Snapshot onto Stable.
4. **Restore Carbon Edge UI files (only if installed via `--files`):** If Carbon Edge is not registered in `apk`, re-run:
   ```sh
   curl -fsSL https://github.com/Biraj2004/luci-theme-carbon-edge/releases/latest/download/carbon-edge-install.sh -o /tmp/carbon-edge-install.sh
   sh /tmp/carbon-edge-install.sh --files
   rm -rf /tmp/luci-modulecache /tmp/luci-indexcache* /tmp/carbon-edge-install.sh
   ```

---

## 9. Live Measured Baseline, Total Optimization Impact & Edge Cases Covered

### Live Verified Hardware Baseline (`OpenWrt 25.12.7 r33553-be3d18fc70` · Kernel `6.12.122`)

| Live Metric | Router #1 (Main Gateway) | Router #2 (`OpenWrt-Node2` · `relayd`) |
| :--- | :--- | :--- |
| **Load Average (`1m / 5m / 15m`)** | **`0.02 / 0.02 / 0.00`** | **`0.00 / 0.00 / 0.00`** |
| **RAM Used / Available (`Total`)** | `88,696 KiB` / `359,592 KiB` (`495,664 KiB`) | `77,768 KiB` / `375,452 KiB` (`495,664 KiB`) |
| **`zram-swap` (`Swap`)** | `247,804 KiB` (`0` used) | `247,804 KiB` (`0` used) |
| **Flash Storage (`/overlay`)** | **`12.6 MiB / 108.9 MiB` (`12%`, `91.6 MiB` free)** | **`10.8 MiB / 108.9 MiB` (`10%`, `93.4 MiB` free)** |
| **Installed Packages** | `262` packages | `242` packages |
| **Thermals (`cpu_thermal / phy0 / phy1`)** | `38.9 °C` / `53.0 °C` / `62.0 °C` | `38.7 °C` / `49.0 °C` / `58.0 °C` |
| **SPI-NAND Health** | **`99.86% / 100%`** (`0` bad PEBs, `0` ECC fail) | **`99.97% / 100%`** (`0` bad PEBs, `0` ECC fail) |
| **LuCI Theme & Status LED** | `Carbon Edge v1.0.0-r23` (`0%` idle CPU) · `green_solid` | `Carbon Edge v1.0.0-r23` (`0%` idle CPU) · `green_solid` |

### Optimization Matrix & Edge Cases Prevented

| Category | Optimization / Safeguard Applied | Real-World Impact & Edge Case Prevented |
|---|---|---|
| **Official Firmware & Security** | Upgraded `25.12-SNAPSHOT` (`6.12.94`) → **Official [`OpenWrt 25.12.7`](https://github.com/openwrt/openwrt/releases/tag/v25.12.7)** (`6.12.122`), `Attended Sysupgrade` + `owut` enabled | Patches critical `uhttpd` (`CVSS 9.8`), `dnsmasq 2.93`, `odhcpd`, & `nat46` CVEs; separates stable `JIDU6J01` vs `SNAPSHOT` `JIDU6J11` (`3.3V`/`1.8V` UART + SKU BDF) tracks |
| **ISP Cutover & Dual Failover** | Cloned WAN MAC + static `wan` (`metric 0`) + USB `tether` (`usb0`, `metric 20`) + `ignore_routes_with_linkdown=1` + `network restart` + `strictorder='1'` DNS | Zero ISP support ticket cutover; seamless automatic failover to Android/iPhone/MBIM USB tethering whenever fiber `wan` is unplugged (`dead linkdown`); avoids Windows NCSI cached `LocalNetwork` & stale `netifd` `"Unsupported protocol type"`; honors strict DNS order (`<ISP_DNS>` or `1.1.1.1` primary) |
| **IPv4-Only LAN & Secondary WDS** | `dhcp.lan.ra='disabled'`, `dhcp.lan.dhcpv6='disabled'`, `filter_aaaa='1'`, plus interference-free `20 MHz` secondary 2.4 GHz WDS checklist | Prevents mobile games/apps from hanging on non-routable `fdxx:...` ULA IPv6 & `AAAA` records on IPv4-only ISPs (100% reversible); keeps secondary WDS bridges (`DHCP OFF`, `EasyMesh OFF`, `Lock to AP`) free of rogue DHCP leaks and channel bleed |
| **CPU, Wi-Fi & Queue Tuning** | `packet_steering='2'` (`rps_cpus=f`), `AQL 2500/2500 µs` (`phy0/1` + hotplug + `sysupgrade.conf`), `HE20`/`HE40`, `disassoc_low_ack='0'`, `uapsd='0'`, `dnsmasq cachesize=1000`, `flow_offloading='0'` | Eliminates single-core `CPU0` saturation, keeps Wi-Fi queues ultra-shallow (`0.07` CPU load, **Grade A** upload bloat without SQM, `0.35–0.56 ms` warm DNS), prevents mobile sleep drops, and ensures `fw4`/`pbr`/SQM rules are never bypassed |
| **Optional Paid VPN Isolation** | Split-tunnel `wg_pia` (`route_allowed_ips='0'`), `vpnlan` (`192.168.20.1/24`), fail-closed `fw4` zone, `1340` TCP MSS clamp, `pbr 1.2.4-r4`, auto-recovering cron watchdog | 100% opt-in (off by default); zero IP/DNS leaks or MTU blackholes on approved VPN devices (even recovers cleanly over USB tethering) while gaming/home LAN stays low-latency direct |
| **Modern UI (`Carbon Edge r23`)** | Isolated `/luci-static/carbon-edge`, `OLED` default, `Ctrl+K` fuzzy search, Privacy Mask, `650ms` hold-to-confirm, non-duplicated Temperature card, resynced topology wires, centered mobile `Save & Apply` pill, 3-column mobile `Realtime Graphs` summaries, opaque viewport-clamped tooltips, `scrollbar-gutter: stable` zero-shift shell/modals, phone Walk Test | `0%` idle router CPU daemon overhead, `43 / 43` (`100%`) verified routes + `64` 4-viewport layout checks (`0 px` overflow across mobile `390px`, tablet `768px`/`1024px`, & desktop `1440px`), instant rollback to `Bootstrap` / `Carbon` |
