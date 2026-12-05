#!/usr/bin/env python3
import json, os, re, socket, subprocess, sys, time, urllib.request, urllib.error, py_compile, shutil
BASE = os.path.dirname(os.path.abspath(__file__))
SRV = os.path.join(BASE, "server.py")
IDX = os.path.join(BASE, "www", "index.html")
LIVE = "https://direct-script-site-by-han-nuke.onrender.com"
fail = []
def ok(m): print("OK   ", m)
def bad(m): print("FAIL ", m); fail.append(m)

try:
    py_compile.compile(SRV, doraise=True); ok("server.py 構文")
except Exception as e:
    bad("server.py 構文: %s" % e)

t = open(IDX, encoding="utf-8").read()
ids = re.findall(r'id="([^"\n]+)"', t)
dup = sorted({i for i in ids if ids.count(i) > 1})
ok("重複ID無し") if not dup else bad("重複ID: %s" % dup)
refs = set(re.findall(r'\$\("([^"\n]+)"\)', t)) | set(re.findall(r'L\$\("([^"\n]+)"\)', t))
miss = sorted(refs - set(ids))
ok("DOM参照すべて存在") if not miss else bad("参照欠落: %s" % miss)
for need in ['$("qBtn").onclick=openUser', '$("haveBtn").onclick=', '$("mkBtn").onclick=',
             'function analyzeLua(', 'function renderLogger(', 'async function api(']:
    ok("存在 " + need) if need in t else bad("欠落 " + need)
ok("公開向けエラー帯なし") if "errBanner" not in t else bad("errBanner残存")
ok("script2分割") if t.count("<script>") == 2 else bad("script数=%d" % t.count("<script>"))

node = shutil.which("node")
scripts = re.findall(r"<script>([\s\S]*?)</script>", t)
if node:
    for i, sc in enumerate(scripts, 1):
        f = os.path.join(BASE, ".chk%d.js" % i)
        open(f, "w", encoding="utf-8").write(sc)
        r = subprocess.run([node, "--check", f], capture_output=True, text=True)
        ok("JS#%d 構文" % i) if r.returncode == 0 else bad("JS#%d 構文: %s" % (i, (r.stderr or "").strip().splitlines()[-1:] ))
        os.remove(f)
else:
    print("SKIP node無し（JSはローカル応答検査で代替）")

env = dict(os.environ); env["PORT"] = "8799"; env["GITHUB_TOKEN"] = ""; env["ADMIN_KEY"] = ""; env["OWNER_ID"] = ""
proc = subprocess.Popen([sys.executable, SRV], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
def wait_port(port, timeout=20):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with socket.create_connection(("127.0.0.1", port), 0.4): return True
        except OSError: time.sleep(0.3)
    return False
def get(url, timeout=16):
    t0 = time.time()
    try:
        with urllib.request.urlopen(url, timeout=timeout) as x:
            return x.status, x.read().decode("utf-8", "replace"), time.time() - t0
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace"), time.time() - t0
    except Exception as e:
        return 0, str(e), time.time() - t0
try:
    if not wait_port(8799):
        bad("ローカル起動失敗")
    else:
        ok("ローカル起動")
        c, b, dt = get("http://127.0.0.1:8799/")
        ok("トップ %d %.2fs" % (c, dt)) if c == 200 and "NUKE" in b else bad("トップ c=%d" % c)
        c, b, dt = get("http://127.0.0.1:8799/client.lua")
        ok("client.lua %d %.2fs" % (c, dt)) if c == 200 and "local BASE" in b else bad("client.lua c=%d" % c)
        c, b, dt = get("http://127.0.0.1:8799/api/user?q=1", 12)
        ok("ID検索(数値) %d %.2fs" % (c, dt)) if c == 200 and '"id"' in b and dt < 9 else bad("ID検索 c=%d %.2fs %s" % (c, dt, b[:120]))
        c, b, dt = get("http://127.0.0.1:8799/api/user?q=Roblox", 16)
        ok("名前検索 %d %.2fs" % (c, dt)) if c in (200, 404) and dt < 15 else bad("名前検索 c=%d %.2fs" % (c, dt))
        c, b, dt = get("http://127.0.0.1:8799/api/status?key=bad")
        ok("不正キー404") if c == 404 else bad("不正キー c=%d" % c)
        c, b, dt = get("http://127.0.0.1:8799/api/scripts")
        ok("公開一覧 %d" % c) if c == 200 and '"scripts"' in b else bad("公開一覧 c=%d" % c)
finally:
    proc.terminate()
    try: proc.wait(5)
    except Exception: proc.kill()

for path, label in [("/", "本番トップ"), ("/api/user?q=1", "本番ID検索")]:
    c, b, dt = get(LIVE + path, 30)
    print("LIVE %s c=%d %.2fs" % (label, c, dt))

print("\n==== 結果:", "問題なし" if not fail else "%d件" % len(fail), "====")
for f in fail: print(" -", f)
