# Router #2 (`OpenWrt-Node2`) — Mesh, Wireless Extender & Wired LAN Extender Guide

> **Generalized, privacy-safe guide** for adding a secondary **`JioRouter AX6000`** (`JIDU6J01` / `6101` on **Official OpenWrt `25.12.7`**, or `JIDU6J11` on **Official OpenWrt `SNAPSHOT`**) as a **Wireless Extender**, **Wired LAN Extender (Dumb AP)**, or **True `802.11s` SAE Mesh Node**.  
> Replace placeholders such as `<MAIN_IP>` (`192.168.1.1` or `192.168.0.1`), `<NODE2_IP>` (`192.168.1.2` or `192.168.0.2`), `<HOME_5G_SSID>`, `<HOME_2G_SSID>`, and `<WIFI_PASSWORD>` with your own values.

![Router 2 Topology Comparison: Wireless Extender vs Wired Dumb AP vs True 802.11s Mesh](./assets/diagrams/router2-modes-mesh-vs-extender.svg)

---

## 1. Hardware & Firmware Parity (`JIDU6J01` vs `JIDU6J11`) & Identity

| Item | MediaTek `JIDU6J01` / `6101` *(Audited Live)* | Qualcomm Snapdragon `JIDU6J11` (`6111–6911`) |
| :--- | :--- | :--- |
| **Firmware & Kernel** | **Official Stable [`OpenWrt 25.12.7`](https://github.com/openwrt/openwrt/releases/tag/v25.12.7)** (`r33553-be3d18fc70`, Kernel `6.12.122`, LuCI included) | **Official [`SNAPSHOT`](https://downloads.openwrt.org/snapshots/targets/qualcommbe/ipq95xx/)** ([PR #26498](https://github.com/openwrt/openwrt/pull/26498); bundle `luci luci-ssl owut` in Firmware Selector) |
| **SoC / Wi-Fi Driver** | `MT7986A` · `mt76` / `mt7915` (`mediatek/filogic`) | `IPQ9554` + `QCN9074` · `ath11k` (`qualcommbe/ipq95xx`) |
| **Serial UART Safety** | `3.3V` UART | `6111/6411/6611` = `3.3V` · **`6711/6811/6911` = `1.8V` UART ONLY** |
| **AQL Tuning (`aql_txq_limit`)** | **Apply** (`2500/2500 µs` on `phy0` / `phy1`) | **Skip** (`mt76`-specific debugfs knob; not used on `ath11k`) |
| **Mesh / Extender Stack** | `wpad-mesh-openssl`, `usteer`, `relayd`, `kmod-batman-adv`, `batctl-full`, `node2-mode` | Same OpenWrt packages (bundle `wpad-mesh-openssl` in Firmware Selector or `apk add`) |
| **LuCI UI & Credits** | **[Carbon Edge](https://github.com/Biraj2004/luci-theme-carbon-edge)** (`v1.0.0-r23`, OLED Black, `0%` idle CPU; upstream: [`mrjoechen/luci-theme-carbon`](https://github.com/mrjoechen/luci-theme-carbon)) | Identical Carbon Edge support once `luci` + `luci-ssl` are installed |

- **Hostname:** `OpenWrt-Node2`
- **Primary Management IP:** `https://<NODE2_IP>` · `ssh root@<NODE2_IP>` *(e.g. `192.168.1.2` or `192.168.0.2`)*
- **Offline / Foreign-Wi-Fi Fallback IP:** **`192.168.10.2`** (active on `br-lan` / `LAN1–4` in `extender` mode so you never lose access if the upstream Wi-Fi is away or DHCP-assigned)
- **Live Verified Baseline (`JIDU 6401`, `OpenWrt 25.12.7`):** Load `0.00, 0.00, 0.00` · RAM `77.8 MiB` used / `375.5 MiB` free (`247,804 KiB` `zram-swap`) · `/overlay` **`10.8 MiB / 108.9 MiB` (`10%`, `93.4 MiB` free across `242` pkgs)** · Thermals `38.7 °C` CPU / `49.0 °C` 2.4G / `58.0 °C` 5G · NAND **`99.97%`** · 5 GHz backhaul **`-43 dBm` (`1147.0 MBit/s`, `1.18 ms` RTT to Router #1)** · LED **`green_solid`**.

---

## 2. Common-Ground Optimizations Inherited from Router #1 (and Why)

Router #2 starts from the same optimized base as Router #1 (see [ROUTER-SETUP-GUIDE.md](./ROUTER-SETUP-GUIDE.md)) so it performs cleanly as a node **and** can step in as an instant emergency spare for Router #1:

| Optimization Carried Over | Why We Considered & Applied It on Router #2 |
| :--- | :--- |
| **`wpad-mesh-openssl`** *(replaces `wpad-basic-mbedtls`)* | Stock `wpad-basic` lacks `802.11s` SAE mesh and full `802.11r/k/v` roaming. Swapping once unlocks every mode (`extender`, `lan-ap`, `mesh`) without re-flashing. |
| **`usteer` + `luci-app-usteer` (`ieee80211k='1'`)** | Helps phones/laptops discover neighbor APs (`802.11k`) and steer cleanly off weak `5 GHz`/`2.4 GHz` nodes instead of clinging to a distant router. |
| **`packet_steering='2'` + `AQL 2500/2500 µs` (`6J01`)** | Spreads packet interrupts across all 4 Cortex-A53 cores (`rps_cpus=f`) and prevents Wi-Fi driver bufferbloat on the node's own radios. |
| **`disassoc_low_ack='0'` & `uapsd='0'` (`HE20`/`HE40`)** | Stops mobile phones from disconnecting during idle sleep (`disassoc_low_ack`) and removes power-save latency spikes (`uapsd`). |
| **`zram-swap` (`~242 MiB`) + `strictorder='1'` DNS** | Protects `483 MiB` RAM during package upgrades/mesh bursts and keeps local DNS fallback deterministic if Router #2 ever acts standalone. |
| **USB Phone Tethering (`tether` / `usb0`) + `linkdown` ignore** | Lets Router #2 act as a drop-in backup Router #1 with Android/iPhone/MBIM USB tethering ready out of the box. |
| **`jio-led-monitor` (`/etc/init.d/jio-led`)** | Replaces OpenWrt's static boot-red LED with RAM-cached live uplink status (`Solid GREEN` online, `Solid BLUE` USB tether, `Blinking RED` link-up/no-net, `Solid RED` disconnected). |
| **`Carbon Edge` + `owut` + `/etc/sysupgrade.conf`** | Preserves `node2-mode`, `jio-led`, `99-aql-limit`, and `carbon_edge` across future `25.12.8+` Attended Sysupgrades (`0%` idle CPU overhead). |

---

## 3. Why Choose Wireless Extender vs Wired Extender vs True `802.11s` Mesh?

Choosing the wrong mode is the #1 source of Wi-Fi speed loss and loops. Use this decision guide:

| Mode | Command (`node2-mode`) | Main Router Changes Needed? | Real-World Speed & Latency | Best Use Case |
| :--- | :--- | :--- | :--- | :--- |
| **Mode A: Wireless Extender (`relayd`)** | `node2-mode extender` | **None** *(works with any router or hotspot)* | ~50% of 5 GHz backhaul (~`350–550 Mbps` real on `HE40` `1147 MBit/s` link; `~1–2 ms` extra hop) | **2 routers total** with no Ethernet cable and an untouched main router |
| **Mode B: Wired LAN Extender (`Dumb AP`)** | `node2-mode lan-ap` | **None** *(just plug Ethernet LAN→LAN/WAN)* | **Full 1 Gbps full-duplex** (~`0.3 ms` hop, zero wireless backhaul penalty) | **Always #1 choice** whenever an Ethernet cable can reach Router #2 |
| **Mode C: True `802.11s` SAE Mesh (`+ batman-adv`)** | `node2-mode mesh` | **Yes** *(all nodes need `wpad-mesh-openssl` + matching `mesh_id`)* | Multi-hop dynamic mesh (`~300–500 Mbps` single hop; auto-reroutes if a node drops) | **3+ wireless routers** (more than 2 nodes) covering multiple floors/buildings |

### Why True `802.11s` Mesh Is Strictly Better When You Have **More Than 2 Routers (`3+` Nodes)**

A `relayd` wireless extender works great for **1 secondary node (`Router #1 ← Router #2`)**, **but breaks down as soon as you add a 3rd+ wireless router:**

1. **Multi-Hop & Self-Healing Routing:** `relayd` only proxies a single wireless client link (`wwan`) to one upstream AP. If you try chaining `Router #3 → Router #2 → Router #1` with `relayd`, Proxy-ARP tables conflict and fail. **True `802.11s` (`mesh_fwding='1'`)**—or **`batman-adv`** on top of `802.11s`—automatically discovers neighbors, routes `R3 ↔ R2 ↔ R1` dynamically, and heals around a rebooting node without manual reconfiguration.
2. **True Layer-2 MAC Transparency:** `relayd` rewrites client MAC addresses behind the extender (`arp` shows Router #2's STA MAC for downstream devices). `802.11s` / `batman-adv` preserves every client's real MAC end-to-end across all nodes—so DHCP static leases, Wake-on-LAN, mDNS/AirPlay, and Carbon Edge device identification work identically everywhere.
3. **Encrypted Peer-to-Peer Mesh (`SAE` / WPA3):** Instead of mixing client-mode (`STA`) and AP-mode hops, every mesh node peers directly over encrypted `802.11s` SAE frames on a dedicated mesh interface (`mesh0`).
4. **Unified Roaming Domain (`usteer` + `802.11k/r`):** All 3+ nodes sit inside a single `br-lan` broadcast domain so clients roam smoothly across floors. *(Note: Even with 3+ routers, if **any** node can be wired with Ethernet, **Wired `Dumb AP` (`Mode B`)** is still faster than wireless mesh—and `batman-adv` can even combine wired + wireless links automatically!)*

---

## 4. Install & Use `node2-mode` (1-Command Role Switcher)

The generalized script is included in this repository at **[`scripts/node2-mode`](./scripts/node2-mode)**.

### Install on Router #2 (`ssh root@<NODE2_IP>`)

```sh
# 1. Ensure required packages are installed (OpenWrt 25.12 apk)
apk update
apk add '!wpad-openssl' wpad-mesh-openssl usteer luci-app-usteer relayd luci-proto-relay kmod-batman-adv batctl-full luci-proto-batman-adv

# 2. Copy scripts/node2-mode to /usr/sbin/node2-mode (or download from GitHub), make executable, and protect across upgrades
chmod +x /usr/sbin/node2-mode
grep -qxF "/usr/sbin/node2-mode" /etc/sysupgrade.conf || echo "/usr/sbin/node2-mode" >> /etc/sysupgrade.conf
```

*(Edit the top 6 variables in `/usr/sbin/node2-mode`—`NODE_IP`, `MAIN_GW`, `HOME_5G_SSID`, `HOME_2G_SSID`, `HOME_KEY`, `COUNTRY`—or pass them via flags below.)*

---

### Mode A — Wireless Extender (`relayd` → Home Router, Another Wi-Fi, or Hotspot)

```sh
# 1. Connect wirelessly to your main home 5 GHz Wi-Fi (static management IP)
node2-mode extender --ssid "<HOME_5G_SSID>" --key "<WIFI_PASSWORD>" --band 5g --static --node-ip 192.168.1.2 --gw 192.168.1.1

# 2. Connect to ANY external 5 GHz / 2.4 GHz Wi-Fi or mobile hotspot (auto DHCP from upstream)
node2-mode extender --ssid "<OTHER_WIFI>" --key "<OTHER_PASS>" --band 5g --dhcp
node2-mode extender --ssid "<PHONE_HOTSPOT>" --key "<HOTSPOT_PASS>" --band 2g --dhcp

# 3. Extend an external Wi-Fi while broadcasting your own local SSID/password:
node2-mode extender --ssid "<UPSTREAM_WIFI>" --key "<UPSTREAM_PASS>" --band 5g --dhcp \
  --ap-ssid "<LOCAL_5G_SSID>" --ap-2g "<LOCAL_2G_SSID>" --ap-key "<LOCAL_PASS>"
```

> **Offline / Foreign-Wi-Fi Access Tip (`192.168.10.2`):** When using `--dhcp` on a foreign Wi-Fi (or if the upstream router is unreachable), plug a laptop into `LAN1`–`LAN4` with static IP `192.168.10.50` / mask `255.255.255.0` and open **`https://192.168.10.2`**.

---

### Mode B — Wired LAN Extender (`Dumb AP`, Full Gigabit Backhaul)

1. Switch Router #2 to `lan-ap` (staggering channels away from Router #1, e.g., Router #1 on `Ch 60`/`Ch 1` and Router #2 on `Ch 36`/`Ch 6` or `Ch 11`):
   ```sh
   node2-mode lan-ap --ch5g 36 --ch2g 6 --node-ip 192.168.1.2 --gw 192.168.1.1
   ```
2. Plug an Ethernet cable from **Router #1 (`LAN1`–`LAN4`)** into **ANY port on Router #2 (`WAN` or `LAN1`–`LAN4`)**—`node2-mode lan-ap` bridges all 5 gigabit ports into `br-lan` and disables Router #2's DHCP server.

---

### Mode C — True `802.11s` Encrypted Mesh (`3+` Nodes)

1. **On Main Router #1 (and any additional node):**
   ```sh
   apk update && apk add '!wpad-openssl' wpad-mesh-openssl usteer luci-app-usteer
   uci set wireless.mesh0=wifi-iface
   uci set wireless.mesh0.device='radio1'
   uci set wireless.mesh0.network='lan'
   uci set wireless.mesh0.mode='mesh'
   uci set wireless.mesh0.mesh_id='<MESH_ID>'
   uci set wireless.mesh0.encryption='sae'
   uci set wireless.mesh0.key='<MESH_KEY>'
   uci set wireless.mesh0.mesh_fwding='1'
   uci commit wireless && wifi reload
   ```
2. **On Router #2 (and Node #3, #4... with unique `--node-ip` like `.2`, `.3`, `.4`):**
   ```sh
   node2-mode mesh --mesh-id "<MESH_ID>" --mesh-key "<MESH_KEY>" --band 5g --channel 36 --node-ip 192.168.1.2 --gw 192.168.1.1
   ```
3. **Verify Mesh Peers & Roaming:**
   ```sh
   iw dev mesh0 station dump
   ubus call usteer get_clients
   ```

---

## 5. What More Can We Do on Router #2? (Advanced Upgrades & Commands)

Since `wpad-mesh-openssl`, `usteer`, `kmod-batman-adv`, `batctl-full`, `nlbwmon`, and USB 3.0 are already on Router #2, here are **6 high-value upgrades** you can enable anytime:

### 5A. Enable `802.11r` Fast Transition (`FT`) Roaming *(for `lan-ap` or `mesh` mode)*
Cuts Wi-Fi handoff time between Router #1 and Router #2 to `< 50 ms` (zero voice/video call drops when walking between rooms). Run on **both** Router #1 and Router #2 (using identical `mobility_domain` and `psk2`, while keeping each router's unique BSSID):
```sh
for iface in default_radio0 default_radio1; do
  uci set wireless.$iface.ieee80211r='1'
  uci set wireless.$iface.mobility_domain='4f57'
  uci set wireless.$iface.ft_over_ds='0'
  uci set wireless.$iface.ft_psk_generate_local='1'
  uci set wireless.$iface.ieee80211k='1'
  uci set wireless.$iface.ieee80211v='1'
done
uci commit wireless && wifi reload
```

### 5B. Tune `usteer` for Snappier Sticky-Client Handoff
By default, phones hold onto a weak router until `-80 dBm`. Nudging `usteer` encourages roaming around `-70` to `-72 dBm`:
```sh
uci set usteer.@usteer[0].roam_scan_snr='-68'
uci set usteer.@usteer[0].roam_trigger_snr='-72'
uci set usteer.@usteer[0].signal_diff_threshold='8'
uci set usteer.@usteer[0].band_steering='1'
uci commit usteer && /etc/init.d/usteer restart
```

### 5C. Hybrid Wired + Wireless Failover with `B.A.T.M.A.N. Advanced` (`batman-adv`)
With `kmod-batman-adv` + `batctl-full` already installed, you can add a `bat0` mesh interface across *both* an `802.11s` radio and a `batadv_hardif` Ethernet port—if someone unplugs the Ethernet cable, traffic fails over seamlessly to the `802.11s` wireless link (and vice versa):
```sh
# Check installed batman-adv kernel module & CLI:
batctl -v && lsmod | grep batman
# Add bat0 (proto='batadv') in Network -> Interfaces and attach mesh0 + eth/vlan hardifs (proto='batadv_hardif')
```

### 5D. Stagger Channels in `lan-ap` Mode (Zero Co-Channel Contention)
When Router #2 is wired (`node2-mode lan-ap`), never leave both routers on the same channel—stagger them so neighboring rooms don't fight for airtime:
```sh
# Example: Router #1 on 5G Ch 60 / 2.4G Ch 1  -->  Router #2 on 5G Ch 36 (or 149) / 2.4G Ch 6 (or 11)
node2-mode lan-ap --ch5g 36 --ch2g 6
```

### 5E. Isolate Guest / IoT Devices onto a Separate VLAN (`lan-ap` / `mesh` mode)
Keep smart bulbs, cameras, or guests separated from your main LAN on Router #2 (`guest` bridge/firewall zone) without touching Router #1's radios.

### 5F. Repurpose Router #2's USB 3.0 Port (`xhci-mtk`)
Plug a USB 3.0 SSD/flash drive into Router #2 for a local network share (`apk add kmod-fs-ext4 block-mount samba4-server luci-app-samba4`), or plug a 4G/5G phone in **offline emergency spare** mode (`tether` / `usb0` is already pre-configured!).

---

## 6. How to Inspect Router #2 & Clients from Router #1 (`https://<MAIN_IP>`)

1. **In Router #1 LuCI (`Carbon Edge`):**
   - **Overview → `Discovered devices` (or `Show detailed status → Clients`):** Router #2 appears at `<NODE2_IP>` under its 5 GHz backhaul MAC (`<NODE2_5G_STA_MAC>`, renameable in Carbon Edge without affecting routing).
   - **`Network → Wireless` → Associated Stations:** Shows Router #2's live link RSSI (`~-40` to `-45 dBm`) and Wi-Fi 6 rate (`~917–1147 MBit/s`).
   - *Note:* In `relayd` extender mode, Router #2 rewrites client ARP MACs behind it (`Proxy-ARP`), so use static IPs (outside Router #1's DHCP range) for fixed servers/cameras behind `relayd`, or switch to **Wired `Dumb AP` / `802.11s` Mesh** for full L2 MAC transparency.
2. **Via SSH on Router #1 (`ssh root@<MAIN_IP>`):**
   ```sh
   iw dev phy1-ap0 station dump | grep -A 15 "<NODE2_5G_STA_MAC>"
   ip -4 neigh show dev br-lan
   cat /tmp/dhcp.leases
   ```
