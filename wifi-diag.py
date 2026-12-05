#!/usr/bin/env python3
# wifi-diag v2 — 単発完結型 Wi-Fi/回線診断 (Python3 stdlibのみ / Termux想定)
import json, os, re, shutil, socket, statistics, struct, subprocess, time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {"User-Agent": "Mozilla/5.0 (Linux; Android 14) wifi-diag/2.0"}
CF = "https://speed.cloudflare.com/__down?bytes={}"
MIRRORS = ["https://proof.ovh.net/files/100Mb.dat", "https://fsn1-speed.hetzner.com/100MB.bin"]
HOME = os.path.expanduser("~")
R = {"ts": time.strftime("%Y-%m-%d %H:%M:%S"), "hour": time.localtime().tm_hour,
     "findings": [], "notes": []}

def sh(cmd, timeout=15):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return (p.stdout or "") + (p.stderr or "")
    except Exception:
        return ""

def sec(t): print("\n== " + t + " ==")
def note(m): R["notes"].append(m); print("  - " + m)
def finding(fid, msg, fix): R["findings"].append({"id": fid, "msg": msg, "fix": fix})
def med(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 2) if xs else None

def ensure_api():
    have = shutil.which("termux-wifi-connectioninfo") is not None
    if not have:
        note("termux-api未導入 → 自動インストール試行")
        try:
            subprocess.run(["pkg", "install", "-y", "termux-api"], capture_output=True, timeout=180)
        except Exception:
            pass
        have = shutil.which("termux-wifi-connectioninfo") is not None
    if have and shutil.which("pm") and "com.termux.api" not in sh(["pm", "list", "packages", "com.termux.api"], 8):
        note("Termux:APIアプリが無い → ストアを開いた。インストール+位置情報許可で再実行すれば無線情報も全部出る")
        sh(["am", "start", "-a", "android.intent.action.VIEW", "-d",
            "https://play.google.com/store/apps/details?id=com.termux.api"], 8)
        return False
    return have

def wifi_info():
    if not shutil.which("termux-wifi-connectioninfo"):
        R["wifi"] = None; R["scan"] = None
        return
    info = None
    try:
        j = json.loads(sh(["termux-wifi-connectioninfo"], 8))
        if isinstance(j, dict): info = j
    except Exception: pass
    if not info:
        R["wifi"] = None; R["scan"] = None
        note("Wi-Fi情報取得失敗(Termux:APIアプリ/位置情報許可を確認)")
        return
    freq, rssi, link = info.get("frequency_mhz"), info.get("rssi"), info.get("link_speed_mbps")
    ssid, bssid = info.get("ssid", ""), info.get("bssid", "")
    if freq:
        band = "2.4GHz" if freq < 3000 else ("5GHz" if freq < 5925 else "6GHz")
        ch = (freq - 2407) // 5 if freq < 2500 else ((freq - 5000) // 5 if freq < 5925 else (freq - 5950) // 5)
    else:
        band, ch = "?", None
    R["wifi"] = {"ssid": ssid, "bssid": bssid, "freq_mhz": freq, "channel": ch, "band": band,
                 "rssi": rssi, "link_mbps": link, "ip": info.get("ip_address")}
    if info.get("supplicant_state") not in (None, "COMPLETED"):
        note("Wi-Fi未接続状態: " + str(info.get("supplicant_state")))
    aps = None
    try:
        j = json.loads(sh(["termux-wifi-scaninfo"], 20))
        if isinstance(j, list): aps = j
    except Exception: pass
    if aps is None:
        R["scan"] = None
        note("スキャン失敗(位置情報許可/ONを確認)")
        return
    norm = [{"bssid": a.get("bssid", ""), "ssid": a.get("ssid", ""),
             "freq": a.get("frequency_mhz") or a.get("frequency"),
             "level": a.get("level", a.get("rssi"))} for a in aps]
    R["scan"] = norm
    if freq:
        span = 22 if freq < 3000 else 5
        R["cochannel"] = len([a for a in norm if a["freq"] and abs(a["freq"] - freq) <= span
                              and a["bssid"] != bssid and a["level"] is not None and a["level"] > -85])
    same = [a for a in norm if a["ssid"] == ssid and a["level"] is not None]
    if same and bssid:
        best = max(same, key=lambda a: a["level"])
        cur = next((a for a in same if a["bssid"] == bssid), None)
        if cur and best["bssid"] != bssid and best["level"] - cur["level"] >= 10:
            R["sticky"] = True

def get_netinfo():
    # Android 12+ はルートダンプ拒否。単一宛先 get なら通る
    for cmd in (["ip", "route", "get", "1.1.1.1"], ["ip", "route"]):
        out = sh(cmd, 5)
        m = re.search(r"via (\d+\.\d+\.\d+\.\d+)", out)
        if m:
            R["gateway"] = m.group(1)
            d = re.search(r"dev (\S+)", out)
            s = re.search(r"src (\d+\.\d+\.\d+\.\d+)", out)
            if d: R["ifname"] = d.group(1)
            if s: R["local_ip"] = s.group(1)
            return m.group(1)
    ip = (R.get("wifi") or {}).get("ip")
    if ip and ip.count(".") == 3:
        R["gateway"] = ip.rsplit(".", 1)[0] + ".1"
        R["gateway_guess"] = True
        return R["gateway"]
    R["gateway"] = None
    return None

def parse_ping(out):
    times = [float(x) for x in re.findall(r"time[=<]([\d.]+)\s*ms", out)]
    if not times: return None
    m = re.search(r"([\d.]+)% packet loss", out)
    return {"min": round(min(times), 1), "avg": round(statistics.mean(times), 1),
            "max": round(max(times), 1), "loss_pct": float(m.group(1)) if m else None, "n": len(times)}

def ping(host, count, interval=None):
    if interval:
        st = parse_ping(sh(["ping", "-i", str(interval), "-c", str(count), "-W", "2", host],
                           timeout=int(count * interval) + 10))
        if st: st["host"] = host; return st
    st = parse_ping(sh(["ping", "-c", str(count), "-W", "2", host], timeout=count + 10))
    if st: st["host"] = host
    return st

def dns_probe(server, name="www.google.com", tries=3):
    import random
    ts = []
    for _ in range(tries):
        tid = random.randint(0, 65535)
        q = struct.pack(">HHHHHH", tid, 0x0100, 1, 0, 0, 0)
        for p in name.split("."):
            q += bytes([len(p)]) + p.encode()
        q += b"\x00" + struct.pack(">HH", 1, 1)
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.settimeout(1.5)
        t0 = time.perf_counter()
        try:
            s.sendto(q, (server, 53))
            data, _ = s.recvfrom(4096)
            ts.append((time.perf_counter() - t0) * 1000 if data[:2] == struct.pack(">H", tid) else None)
        except Exception:
            ts.append(None)
        finally:
            s.close()
    return {"server": server, "median_ms": med(ts), "fail": ts.count(None), "tries": tries}

def sys_dns(names=("www.google.com", "www.youtube.com", "example.com")):
    ts = []
    for n in names:
        t0 = time.perf_counter()
        try:
            socket.getaddrinfo(n, 443)
            ts.append((time.perf_counter() - t0) * 1000)
        except Exception:
            pass
    return med(ts)

def tcp_rtt(host, port=443, fam=socket.AF_INET, n=3):
    ts = []
    for _ in range(n):
        s = socket.socket(fam, socket.SOCK_STREAM); s.settimeout(2)
        t0 = time.perf_counter()
        try:
            s.connect((host, port))
            ts.append((time.perf_counter() - t0) * 1000)
        except Exception:
            pass
        finally:
            s.close()
    return med(ts)

def http_download(url, deadline, cap):
    req = urllib.request.Request(url, headers=UA)
    t0 = time.perf_counter(); total = 0
    try:
        with urllib.request.urlopen(req, timeout=6) as r:
            while total < cap and time.perf_counter() - t0 < deadline:
                c = r.read(262144)
                if not c: break
                total += len(c)
    except Exception:
        if total < 200000: return None
    dt = time.perf_counter() - t0
    if total < 200000 or dt <= 0: return None
    return {"mbps": round(total * 8 / dt / 1e6, 1), "bytes": total, "secs": round(dt, 2)}

def http_upload(nbytes=2_000_000):
    data = os.urandom(nbytes)
    req = urllib.request.Request("https://speed.cloudflare.com/__up", data=data, method="POST",
                                 headers={**UA, "Content-Type": "application/octet-stream"})
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=12) as r:
            r.read()
    except Exception:
        return None
    dt = time.perf_counter() - t0
    return {"mbps": round(nbytes * 8 / dt / 1e6, 1), "secs": round(dt, 2)}

def parallel_download(n=4):
    size = 10_000_000
    t0 = time.perf_counter()
    with ThreadPoolExecutor(max_workers=n) as ex:
        res = list(ex.map(lambda _: http_download(CF.format(size), 6, size), range(n)))
    wall = time.perf_counter() - t0
    ok = [x for x in res if x]
    if not ok: return None
    return {"mbps": round(sum(x["bytes"] for x in ok) * 8 / wall / 1e6, 1),
            "flows": len(ok), "secs": round(wall, 2)}

class LoadedPing:
    # 本計測の転送中にpingを走らせ、転送完了で停止 → 追加転送ゼロでバッファブロート測定
    def __init__(self, host):
        self.p = None
        try:
            self.p = subprocess.Popen(["ping", "-i", "0.2", "-c", "300", host],
                                      stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        except Exception:
            pass
    def stop(self):
        if not self.p: return None
        time.sleep(0.25)
        self.p.terminate()
        try:
            out, _ = self.p.communicate(timeout=3)
        except Exception:
            self.p.kill(); out, _ = self.p.communicate()
        return parse_ping(out)

def grade(d):
    if d is None: return "?"
    return "A" if d < 5 else "B" if d < 30 else "C" if d < 60 else "D" if d < 200 else "F"

def mk_bloat(st):
    if not st: return None
    base = (R.get("ping_inet") or {}).get("avg")
    d = round(st["avg"] - base, 1) if base is not None else None
    return {"loaded_avg": st["avg"], "loaded_max": st["max"], "loss_pct": st["loss_pct"],
            "idle_avg": base, "delta_ms": d, "grade": grade(d)}

def history_update():
    vals = [x["mbps"] for x in (R.get("dl_single"), R.get("dl_parallel")) if x]
    best = max(vals) if vals else None
    R["best_down"] = best
    rec = {"ts": R["ts"], "hour": R["hour"], "down": best,
           "up": (R.get("ul") or {}).get("mbps"),
           "rtt": (R.get("ping_inet") or {}).get("avg"),
           "rssi": (R.get("wifi") or {}).get("rssi"),
           "band": (R.get("wifi") or {}).get("band")}
    path = os.path.join(HOME, "wifi-diag-history.jsonl")
    past = []
    try:
        with open(path) as f:
            for line in f:
                try: past.append(json.loads(line))
                except Exception: pass
    except Exception: pass
    try:
        with open(path, "a") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    except Exception: pass
    R["history_n"] = len(past) + 1
    downs = [p["down"] for p in past if p.get("down")]
    if downs and best:
        b = max(downs)
        print(f"  履歴{len(past)+1}回目: 過去最良 {b}Mbps / 今回 {best}Mbps")
        if R["hour"] >= 20 and best < b * 0.5:
            finding("night", f"夜間帯に過去最良の半分以下({best} vs {b}Mbps)。夜間混雑確定",
                    "IPoE化/ISP変更/時間帯回避")

def analyze():
    w = R.get("wifi") or {}
    rssi, freq, link = w.get("rssi"), w.get("freq_mhz"), w.get("link_mbps")
    if rssi is not None:
        if rssi <= -75:
            finding("weak_rssi", f"電波が弱い(RSSI {rssi}dBm)。距離/壁/設置場所が主因",
                    "ルーターを中央の高い位置へ。メッシュ/中継機追加か近いAPへ再接続")
        elif rssi <= -67:
            finding("weak_rssi", f"電波が弱め(RSSI {rssi}dBm)。速度の頭打ち要因",
                    "ルーター設置改善/メッシュ追加。5GHzは壁に弱い")
    if freq and freq < 3000:
        finding("band24", "2.4GHz帯に接続中。近隣AP/電子レンジ/BTと帯域共有",
                "5GHz/6GHzのSSIDへ。同一SSIDならバンドステアリング設定かSSID分離")
    cc = R.get("cochannel")
    if cc is not None and cc >= 6:
        finding("cochannel", f"同一/重複チャネルに強いAPが{cc}個。チャネル混雑が主因クラス",
                "2.4GHzは1/6/11の最も空いてる方へ手動固定。5GHzは36-48/149-165の空きへ")
    if R.get("sticky"):
        finding("sticky", "同SSIDのもっと強いBSSIDがある(メッシュ/中継機)。弱いAPに掴まれたまま",
                "Wi-Fi OFF/ONで再接続。メッシュなら802.11k/v/rを有効化")
    ch = w.get("channel")
    if freq and 5000 < freq < 5925 and ch and 52 <= ch <= 144:
        note(f"ch{ch}はDFS帯。レーダー検知で瞬断/チャネル移動が起きうる")
    gw, inet = R.get("ping_gw"), R.get("ping_inet")
    if gw:
        if gw["avg"] > 15 or gw["max"] - gw["min"] > 40 or (gw["loss_pct"] or 0) > 1:
            finding("wifi_leg", f"ルーターまでのRTTが悪い(avg {gw['avg']}ms max {gw['max']}ms loss {gw['loss_pct']}%)。無線区間が原因",
                    "ルーター再起動/ファーム更新/チャネル変更/設置改善")
    elif R.get("gateway"):
        note("GW ping不可(ルーターがICMP無視の可能性)")
    if gw and inet:
        if inet["avg"] - gw["avg"] > 30:
            finding("wan_latency", f"ルーターまでは速いのにインターネット側で+{round(inet['avg']-gw['avg'],1)}ms。WAN/ISP側",
                    "夜間ならPPPoE混雑 → IPoE(v6プラス等)へ。ルーターWANポート/ケーブルも確認")
        if (inet["loss_pct"] or 0) > 2 and (gw["loss_pct"] or 0) <= 1:
            finding("wan_loss", "インターネット側だけパケットロスあり。回線/ISP側",
                    "ルーター再起動後も続くならISPへ連絡")
    dr, dc = R.get("dns_router"), R.get("dns_cf")
    if dr and dc and dr["median_ms"] and dc["median_ms"]:
        if (dr["median_ms"] > 80 or dr["fail"] >= 2) and (dc["median_ms"] < dr["median_ms"] / 2 or dr["fail"] >= 2):
            finding("dns_slow", f"ルーター経由DNSが遅い/失敗({dr['median_ms']}ms fail{dr['fail']}/{dr['tries']})。1.1.1.1直は{dc['median_ms']}ms",
                    "ルーターDHCPのDNSを1.1.1.1/8.8.8.8へ。AndroidはプライベートDNSに1dot1dot1dot1.cloudflare-dns.com")
    elif dr and (dr["median_ms"] is None or dr["fail"] >= 3):
        finding("dns_slow", "ルーターのDNSがほぼタイムアウト。名前解決が体感速度を殺してる",
                "DNSを1.1.1.1/8.8.8.8へ(ルーターDHCP配布 or 端末設定)")
    sd, dcm = R.get("dns_system_ms"), (dc or {}).get("median_ms")
    if sd and dcm and sd > 80 and sd > dcm * 3:
        finding("dns_slow", f"システムリゾルバが{sd}ms(直{dcm}msの3倍以上)",
                "端末のDNS/プライベートDNS設定を見直し")
    best = R.get("best_down")
    s1, s4 = R.get("dl_single"), R.get("dl_parallel")
    if best is None:
        finding("no_https", "速度計測が全滅。外向けHTTPSが通ってない",
                "DNS/ISP/フィルタリング。テザリング等別回線で同じスクリプトを流して切り分け")
    else:
        if link and best < link * 0.35 and gw and gw["avg"] <= 10 and (rssi is None or rssi > -67):
            finding("wan_cap", f"無線リンク{link}Mbpsに対し実効{best}Mbps。無線は健全。ボトルネックはWAN/ISP側",
                    "ルーターWANポート速度/ONU/ケーブル/契約プランを確認")
        if s1 and s4 and s4["mbps"] > s1["mbps"] * 1.8:
            finding("perflow", f"並列DL({s4['mbps']}Mbps)が単一({s1['mbps']}Mbps)の1.8倍以上。単一フロー制限",
                    "PPPoEならIPoE化で改善が多い。夜間帯に再測定して混雑か確認")
        if 85 <= best <= 97:
            finding("cap100", "実効が90Mbps台で頭打ち。どこかが100Mbpsリンク",
                    "マンションVDSL/ルーターWAN100Mポート/4芯ケーブル/中継機を疑え。CAT5e以上+1Gポートへ")
    up = R.get("ul")
    if up is None and R.get("cf_ok"):
        finding("up_dead", "アップロードがタイムアウト。上りが極端に細い。上り枯渇はACKを詰まらせ下りも殺す",
                "クラウド同期/動画投稿/バックアップを停止。ルーターQoSで上り制御")
    elif up and up["mbps"] < 3:
        finding("up_thin", f"上りが{up['mbps']}Mbpsしか無い",
                "同期/投稿を停止。ルーターQoSで上り制御")
    for tag, b in (("下り", R.get("bloat_down")), ("上り", R.get("bloat_up"))):
        if b and b["grade"] in ("C", "D", "F"):
            finding("bloat", f"{tag}負荷時にRTTが+{b['delta_ms']}ms膨張(グレード{b['grade']})。バッファブロート",
                    "ルーターのSQM/QoS(fq_codel/cake)を有効化。非対応なら帯域制限で回避")
        if b and (b["loss_pct"] or 0) > 2:
            finding("loaded_loss", f"{tag}負荷中に{b['loss_pct']}%ロス。干渉/弱電波で負荷に耐えてない",
                    "チャネル変更と設置改善。5GHzなら距離を詰める")
    v4, v6 = R.get("tcp_v4_ms"), R.get("tcp_v6_ms")
    if v4 and v6 and v4 > v6 + 15:
        finding("pppoe", f"IPv4経路がIPv6より{round(v4-v6,1)}ms遅い(v4 {v4} / v6 {v6}ms)。PPPoE混雑の可能性",
                "IPoE(v6プラス/OCNバーチャルコネクト等)を契約/有効化")
    elif v6 is None:
        note("IPv6到達不可。IPoE未使用の可能性(ルーターの接続方式を確認)")

def main():
    t_start = time.perf_counter()
    print("wifi-diag v2 開始 " + R["ts"])
    ensure_api()
    with ThreadPoolExecutor(max_workers=8) as ex:
        f_wifi = ex.submit(wifi_info)
        f_net = ex.submit(get_netinfo)
        f_sysdns = ex.submit(sys_dns)
        f_v4 = ex.submit(tcp_rtt, "1.1.1.1", 443, socket.AF_INET)
        f_v6 = ex.submit(tcp_rtt, "2606:4700:4700::1111", 443, socket.AF_INET6)
        gw = f_net.result()
        f_pgw = ex.submit(ping, gw, 20, 0.2) if gw else None
        f_pin = ex.submit(ping, "1.1.1.1", 20, 0.2)
        servers = ([gw] if gw else []) + ["1.1.1.1", "8.8.8.8"]
        f_dns = {s: ex.submit(dns_probe, s) for s in servers}
        f_wifi.result()
        R["ping_gw"] = f_pgw.result() if f_pgw else None
        R["ping_inet"] = f_pin.result()
        R["dns_system_ms"] = f_sysdns.result()
        R["tcp_v4_ms"], R["tcp_v6_ms"] = f_v4.result(), f_v6.result()
        if gw: R["dns_router"] = f_dns[gw].result()
        R["dns_cf"], R["dns_google"] = f_dns["1.1.1.1"].result(), f_dns["8.8.8.8"].result()
    sec("Wi-Fi / 経路 / RTT")
    w = R.get("wifi")
    if w:
        print(f"  {w['ssid']} {w['band']} ch{w['channel']} RSSI {w['rssi']}dBm link {w['link_mbps']}Mbps")
        if R.get("scan") is not None:
            print(f"  周辺AP {len(R['scan'])}個 / 同一重複チャネルの強いAP {R.get('cochannel')}個")
    else:
        print("  Wi-Fi情報: 無し(termux-api)")
    gws = R.get("gateway") or "?"
    if R.get("gateway_guess"): gws += "(推定)"
    print(f"  GW {gws} dev {R.get('ifname')} ip {R.get('local_ip')}")
    print(f"  RTT GW: {R['ping_gw']}")
    print(f"  RTT 1.1.1.1: {R['ping_inet']}")
    print(f"  TCP v4 {R['tcp_v4_ms']}ms / v6 {R['tcp_v6_ms']}ms")
    sec("DNS")
    print(f"  system {R['dns_system_ms']}ms")
    print(f"  router {R.get('dns_router')}")
    print(f"  1.1.1.1 {R['dns_cf']['median_ms']}ms / 8.8.8.8 {R['dns_google']['median_ms']}ms")
    sec("スループット + バッファブロート")
    warm = http_download(CF.format(512_000), 3, 512_000)
    R["cf_ok"] = warm is not None
    lp = LoadedPing("1.1.1.1")
    if R["cf_ok"]:
        R["dl_single"] = http_download(CF.format(25_000_000), 6, 25_000_000)
        R["dl_parallel"] = parallel_download()
    else:
        note("Cloudflare到達不可 → ミラーで計測")
        for u in MIRRORS:
            R["dl_single"] = http_download(u, 8, 25_000_000)
            if R["dl_single"]: break
    R["bloat_down"] = mk_bloat(lp.stop())
    print(f"  下り単一: {R['dl_single']}")
    print(f"  下り4並列: {R.get('dl_parallel')}")
    print(f"  下り負荷時: {R['bloat_down']}")
    lp = LoadedPing("1.1.1.1")
    R["ul"] = http_upload() if R["cf_ok"] else None
    R["bloat_up"] = mk_bloat(lp.stop())
    print(f"  上り: {R['ul']}")
    print(f"  上り負荷時: {R['bloat_up']}")
    history_update()
    analyze()
    sec("所見 → 対策")
    if R["findings"]:
        for i, f in enumerate(R["findings"], 1):
            print(f"  [{i}] {f['msg']}")
            print(f"      → {f['fix']}")
    else:
        print("  明白な欠陥なし。回線は健全。")
    if any(f["id"] in ("wan_latency", "wan_cap", "perflow", "cap100", "bloat", "pppoe", "night", "up_dead", "up_thin")
           for f in R["findings"]):
        sec("ルーター管理画面で確認")
        print("  WANリンク速度(100M/1G) / 接続方式(IPoE or PPPoE) / 無線モード・チャネル・帯域幅 / 接続台数 / ファーム版")
    up = (R.get("ul") or {}).get("mbps")
    rtt = (R.get("ping_inet") or {}).get("avg")
    sec("サマリ")
    print(f"  下り {R.get('best_down')}Mbps / 上り {up}Mbps / RTT {rtt}ms / RSSI {(w or {}).get('rssi')} / {(w or {}).get('band')}")
    try:
        with open(os.path.join(HOME, "wifi-diag.json"), "w") as f:
            json.dump(R, f, ensure_ascii=False, indent=1)
        print("  raw: ~/wifi-diag.json / 履歴: ~/wifi-diag-history.jsonl")
    except Exception:
        pass
    print(f"  完了 {round(time.perf_counter()-t_start,1)}s")

if __name__ == "__main__":
    main()
