#!/usr/bin/env python3
import json, os, re, shutil, secrets, threading, time, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
PORT = 8790
WWW = os.path.join(os.path.dirname(os.path.abspath(__file__)), "www")
_base = os.path.dirname(os.path.abspath(__file__))
_pd = "/opt/data"
if os.path.isdir(_pd):
    DB = os.path.join(_pd, "db.json")
    _legacy = os.path.join(_base, "db.json")
    if not os.path.exists(DB) and os.path.exists(_legacy):
        try:
            shutil.move(_legacy, DB)
        except OSError:
            pass
else:
    DB = os.path.join(_base, "db.json")
TTL, ONLINE = 120, 15
MAXQ, MAXCODE, MAXPUB, MAXSCRIPTS = 5, 200000, 100000, 300
L = threading.Lock()
KEYS, BYID, SCRIPTS = {}, {}, []
Q, SEEN, REP, UC, RL = {}, {}, {}, {}, {}
LUA = r"""-- NUKE / ワセ・ヌケ
local BASE = "__BASE__"
local key = (getgenv and getgenv().NukeKey) or NukeKey
if type(key) ~= "string" or key == "" then warn("[NUKE] NukeKeyが無い") return end
local Players = game:GetService("Players")
local Http = game:GetService("HttpService")
local lp = Players.LocalPlayer
local req = (syn and syn.request) or (http and http.request) or http_request or request or (fluxus and fluxus.request)
if not req then warn("[NUKE] HTTP非対応のexecutor") return end
local function get(p)
    local ok, r = pcall(req, {Url = BASE .. p, Method = "GET", Headers = {["ngrok-skip-browser-warning"] = "true", ["serveo-skip-browser-warning"] = "true"}})
    if not ok or not r then return end
    local sc = r.StatusCode or r.status_code
    if sc == 403 or sc == 404 then return {bad = true} end
    if sc == 200 then
        local ok2, d = pcall(Http.JSONDecode, Http, r.Body)
        if ok2 then return d end
    end
end
local function post(p, t)
    pcall(req, {Url = BASE .. p, Method = "POST", Headers = {["Content-Type"] = "application/json", ["ngrok-skip-browser-warning"] = "true", ["serveo-skip-browser-warning"] = "true"}, Body = Http:JSONEncode(t)})
end
local qot = queue_on_teleport or (syn and syn.queue_on_teleport)
if qot then
    pcall(qot, ('getgenv().NukeKey = "%s" loadstring(game:HttpGet("%s/client.lua"))()'):format(key, BASE))
end
print("[NUKE] linked: " .. lp.Name .. " [" .. lp.UserId .. "]")
task.spawn(function()
    while true do
        local d = get("/api/poll?key=" .. Http:UrlEncode(key) .. "&id=" .. lp.UserId)
        if d and d.bad then warn("[NUKE] キーが無効かIDが違う") break end
        if d and type(d.codes) == "table" then
            for _, code in ipairs(d.codes) do
                task.spawn(function()
                    local f, cerr = loadstring(code)
                    local ok, rerr
                    if f then ok, rerr = pcall(f) else ok = false end
                    post("/api/report", {key = key, ok = ok, err = ok and "" or tostring(rerr or cerr or "")})
                end)
            end
        end
        task.wait(2)
    end
end)
"""
def load():
    global KEYS, BYID, SCRIPTS, Q
    try:
        with open(DB) as f:
            d = json.load(f)
        KEYS = d.get("keys", {})
        SCRIPTS = d.get("scripts", [])
        BYID = {v["id"]: k for k, v in KEYS.items()}
        now = time.time()
        Q = {k: [(t, c) for t, c in v if now - t < TTL]
             for k, v in d.get("queue", {}).items() if k in KEYS}
    except Exception:
        pass
def save():
    os.makedirs(os.path.dirname(DB), exist_ok=True)
    tmp = DB + ".tmp"
    with open(tmp, "w") as f:
        json.dump({"keys": KEYS, "scripts": SCRIPTS, "queue": Q}, f)
    os.replace(tmp, DB)
def jreq(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    r = urllib.request.Request(url, data=data, headers={"User-Agent": "Mozilla/5.0", "Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=10) as x:
        return json.loads(x.read().decode())
def resolve(q):
    q = q.strip()
    if re.fullmatch(r"\d{1,12}", q):
        uid = int(q)
    else:
        d = jreq("https://users.roblox.com/v1/usernames/users", {"usernames": [q], "excludeBannedUsers": False})
        if not d.get("data"):
            return None
        uid = d["data"][0]["id"]
    c = UC.get(uid)
    if c and time.time() - c["t"] < 600:
        return c
    u = jreq("https://users.roblox.com/v1/users/%d" % uid)
    icon = ""
    try:
        t = jreq("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=%d&size=420x420&format=Png&isCircular=false" % uid)
        icon = t["data"][0].get("imageUrl") or ""
    except Exception:
        pass
    info = {"id": uid, "name": u["name"], "display": u.get("displayName") or u["name"], "icon": icon, "t": time.time()}
    UC[uid] = info
    return info
def new_key():
    while True:
        k = "-".join("%04d" % secrets.randbelow(10000) for _ in range(4))
        if k not in KEYS:
            return k
def rate(ip, bucket, n):
    now = time.time()
    with L:
        if len(RL) > 1000:
            for k in [k for k, v in RL.items() if not v or now - v[-1] > 60]:
                RL.pop(k, None)
        kk = (ip, bucket)
        h = [t for t in RL.get(kk, []) if now - t < 60]
        if len(h) >= n:
            RL[kk] = h
            return False
        h.append(now)
        RL[kk] = h
        return True
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _j(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)
    def _file(self, path, ctype):
        b = open(path, "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)
    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 1000000: raise ValueError
        return json.loads(self.rfile.read(n).decode() or "{}")
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        p = u.path
        if p in ("/", "/index.html"):
            self._file(os.path.join(WWW, "index.html"), "text/html; charset=utf-8")
        elif p == "/bg.jpg":
            self._file(os.path.join(WWW, "bg.jpg"), "image/jpeg")
        elif p == "/icon-180.png":
            self._file(os.path.join(WWW, "icon-180.png"), "image/png")
        elif p == "/icon-192.png":
            self._file(os.path.join(WWW, "icon-192.png"), "image/png")
        elif p == "/icon-512.png":
            self._file(os.path.join(WWW, "icon-512.png"), "image/png")
        elif p == "/manifest.json":
            self._file(os.path.join(WWW, "manifest.json"), "application/manifest+json")
        elif p == "/client.lua":
            host = self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or ("127.0.0.1:%d" % PORT)
            proto = self.headers.get("X-Forwarded-Proto") or ("http" if host.startswith("127.0.0.1") or host.startswith("localhost") else "https")
            b = LUA.replace("__BASE__", proto + "://" + host).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)
        elif p == "/api/user":
            try:
                info = resolve(q.get("q", [""])[0])
                if not info: return self._j({"err": "見つからない"}, 404)
                self._j({k: info[k] for k in ("id", "name", "display", "icon")})
            except Exception:
                self._j({"err": "取得失敗"}, 502)
        elif p == "/api/status":
            k = q.get("key", [""])[0]
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"err": "キーが違う"}, 404)
                on = time.time() - SEEN.get(k, 0) < ONLINE
            self._j({"id": v["id"], "name": v["name"], "display": v["display"], "icon": v["icon"], "online": on})
        elif p == "/api/poll":
            k = q.get("key", [""])[0]
            try: uid = int(q.get("id", ["0"])[0])
            except ValueError: return self._j({"err": "id不正"}, 400)
            now = time.time()
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"err": "キーが違う"}, 404)
                if v["id"] != uid: return self._j({"err": "IDが違う"}, 403)
                SEEN[k] = now
                codes = [c for t, c in Q.get(k, []) if now - t < TTL]
                if codes:
                    Q[k] = []
                    save()
            self._j({"codes": codes})
        elif p == "/api/report":
            k = q.get("key", [""])[0]
            with L: r = REP.get(k)
            self._j(r or {"t": 0})
        elif p == "/api/scripts":
            with L:
                out = [{"sid": s["sid"], "title": s["title"], "ts": s["ts"], "execs": s["execs"], "size": len(s["code"])} for s in reversed(SCRIPTS)]
            self._j({"scripts": out})
        elif p == "/api/script":
            sid = q.get("sid", [""])[0]
            with L: s = next((x for x in SCRIPTS if x["sid"] == sid), None)
            if not s: return self._j({"err": "無い"}, 404)
            self._j({"title": s["title"], "code": s["code"], "ts": s["ts"], "execs": s["execs"], "size": len(s["code"])})
        else:
            self._j({"err": "not found"}, 404)
    def do_POST(self):
        p = urllib.parse.urlparse(self.path).path
        ip = self.headers.get("X-Forwarded-For", self.client_address[0]).split(",")[0].strip()
        try: d = self._body()
        except Exception: return self._j({"err": "bad body"}, 400)
        if p == "/api/key":
            if not rate(ip, "key", 5): return self._j({"err": "レート制限"}, 429)
            try: uid = int(d.get("id"))
            except (TypeError, ValueError): return self._j({"err": "id不正"}, 400)
            if not 0 < uid < 10**12: return self._j({"err": "id不正"}, 400)
            regen = bool(d.get("regen"))
            try: info = resolve(str(uid))
            except Exception: info = None
            if not info: return self._j({"err": "ユーザー取得失敗"}, 502)
            with L:
                old = BYID.get(uid)
                if old and not regen:
                    k = old
                else:
                    if old:
                        KEYS.pop(old, None); Q.pop(old, None); SEEN.pop(old, None); REP.pop(old, None)
                    k = new_key()
                    KEYS[k] = {"id": uid, "name": info["name"], "display": info["display"], "icon": info["icon"], "created": time.time()}
                    BYID[uid] = k
                    save()
            self._j({"key": k, "id": uid, "name": info["name"], "display": info["display"], "icon": info["icon"]})
        elif p == "/api/send":
            if not rate(ip, "send", 10): return self._j({"err": "レート制限"}, 429)
            k = str(d.get("key") or "")
            code = d.get("code") or ""
            if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
            if len(code) > MAXCODE: return self._j({"err": "デカすぎ"}, 413)
            now = time.time()
            with L:
                if k not in KEYS: return self._j({"err": "キーが違う"}, 404)
                dq = [x for x in Q.get(k, []) if now - x[0] < TTL]
                if len(dq) >= MAXQ: return self._j({"err": "キュー満杯"}, 429)
                dq.append((now, code)); Q[k] = dq
                save()
                on = now - SEEN.get(k, 0) < ONLINE
            self._j({"ok": True, "online": on, "t": now})
        elif p == "/api/report":
            k = str(d.get("key") or "")
            with L:
                if k not in KEYS: return self._j({"err": "キーが違う"}, 404)
                REP[k] = {"t": time.time(), "ok": bool(d.get("ok")), "err": str(d.get("err") or "")[:300]}
            self._j({"ok": True})
        elif p == "/api/scripts":
            if not rate(ip, "post", 3): return self._j({"err": "レート制限"}, 429)
            k = str(d.get("key") or "")
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "先にリンクしろ"}, 401)
            title = str(d.get("title") or "").strip()
            code = d.get("code") or ""
            if not title or len(title) < 3 or len(title) > 30: return self._j({"err": "タイトルは3~30文字"}, 400)
            if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
            if len(code) > MAXPUB: return self._j({"err": "デカすぎ"}, 413)
            with L:
                sid = secrets.token_hex(4)
                SCRIPTS.append({"sid": sid, "title": title, "author": "匿名", "owner": 0, "code": code, "ts": time.time(), "execs": 0})
                del SCRIPTS[:-MAXSCRIPTS]
                save()
            self._j({"ok": True, "sid": sid})
        elif p == "/api/delete":
            if not rate(ip, "delete", 10): return self._j({"err": "レート制限"}, 429)
            sid = str(d.get("sid") or "")
            k = str(d.get("key") or "")
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"err": "キーが違う"}, 404)
                s = next((x for x in SCRIPTS if x["sid"] == sid), None)
                if not s: return self._j({"err": "スクリプトが無い"}, 404)
                SCRIPTS.remove(s)
                save()
            self._j({"ok": True})
        elif p == "/api/exec":
            if not rate(ip, "send", 10): return self._j({"err": "レート制限"}, 429)
            sid = str(d.get("sid") or "")
            k = str(d.get("key") or "")
            now = time.time()
            with L:
                if k not in KEYS: return self._j({"err": "キーが違う"}, 404)
                s = next((x for x in SCRIPTS if x["sid"] == sid), None)
                if not s: return self._j({"err": "スクリプトが無い"}, 404)
                dq = [x for x in Q.get(k, []) if now - x[0] < TTL]
                if len(dq) >= MAXQ: return self._j({"err": "キュー満杯"}, 429)
                dq.append((now, s["code"])); Q[k] = dq
                s["execs"] += 1
                save()
                on = now - SEEN.get(k, 0) < ONLINE
            self._j({"ok": True, "online": on, "t": now})
        else:
            self._j({"err": "not found"}, 404)
def main():
    load()
    print("NUKE http://127.0.0.1:%d" % PORT)
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", str(PORT)))), H).serve_forever()
if __name__ == "__main__":
    main()
