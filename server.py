#!/usr/bin/env python3
import json, os, re, secrets, shutil, threading, time, urllib.parse, urllib.request, hashlib
from collections import Counter, defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "8790"))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
WWW = os.path.join(BASE_DIR, "www")
_pd = "/opt/data"
if os.path.isdir(_pd):
    DB = os.path.join(_pd, "db.json")
    _leg = os.path.join(BASE_DIR, "db.json")
    if not os.path.exists(DB) and os.path.exists(_leg):
        try: shutil.move(_leg, DB)
        except OSError: pass
else:
    DB = os.path.join(BASE_DIR, "db.json")

TTL, ONLINE = 120, 15
MAXQ, MAXCODE, MAXPUB, MAXSCRIPTS, MAXSAVES = 8, 200000, 100000, 1000, 60
L = threading.Lock()
KEYS, BYID, SCRIPTS, BANS, SAVES, IPBANS = {}, {}, [], {}, {}, {}
Q, SEEN, REP, UC, RL = {}, {}, {}, {}, {}
OWNER_ID = None
DIRTY = [False]
REJECT_LOG = []
GIST_TOKEN = os.environ.get("GITHUB_TOKEN", "")
GIST_ID = os.environ.get("GIST_ID", "")
GIST_DESC = "nuke-db"
ADMIN_KEY = os.environ.get("ADMIN_KEY", "")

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

def _greq(method, url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    r = urllib.request.Request(url, data=data, method=method,
        headers={"User-Agent": "nuke", "Authorization": "token " + GIST_TOKEN,
                 "Content-Type": "application/json", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(r, timeout=15) as x:
        return json.loads(x.read().decode())

def _gid():
    global GIST_ID
    if GIST_ID or not GIST_TOKEN: return GIST_ID
    try:
        for g in _greq("GET", "https://api.github.com/gists?per_page=100"):
            if g.get("description") == GIST_DESC:
                GIST_ID = g["id"]; return GIST_ID
        r = _greq("POST", "https://api.github.com/gists",
                  {"description": GIST_DESC, "public": False, "files": {"db.json": {"content": "{}"}}})
        GIST_ID = r["id"]
    except Exception: pass
    return GIST_ID

def gist_load():
    gid = _gid()
    if not gid: return None
    try:
        g = _greq("GET", "https://api.github.com/gists/" + gid)
        f = g.get("files", {}).get("db.json")
        if f and f.get("content"): return json.loads(f["content"])
    except Exception: pass
    return None

def gist_save(data):
    gid = _gid()
    if not gid: return
    try:
        _greq("PATCH", "https://api.github.com/gists/" + gid,
              {"files": {"db.json": {"content": json.dumps(data)}}})
    except Exception: pass

def snapshot():
    return {"keys": KEYS, "scripts": SCRIPTS, "queue": Q, "bans": BANS, "saves": SAVES, "ipbans": IPBANS, "owner": OWNER_ID, "bc2": True}

def load():
    global KEYS, BYID, SCRIPTS, BANS, SAVES, IPBANS, OWNER_ID, Q
    d = gist_load()
    if d is None:
        try:
            with open(DB) as f: d = json.load(f)
        except Exception: d = {}
    KEYS = d.get("keys", {}); SCRIPTS = d.get("scripts", []); BANS = d.get("bans", {})
    SAVES = d.get("saves", {}); IPBANS = d.get("ipbans", {}); OWNER_ID = d.get("owner")
    if not d.get("bc2"): BANS = {}; IPBANS = {}
    BYID = {v["id"]: k for k, v in KEYS.items()}
    now = time.time()
    Q = {k: [(t, c) for t, c in v if now - t < TTL] for k, v in d.get("queue", {}).items() if k in KEYS}

def save():
    os.makedirs(os.path.dirname(DB), exist_ok=True)
    tmp = DB + ".tmp"
    with open(tmp, "w") as f: json.dump(snapshot(), f)
    os.replace(tmp, DB)
    DIRTY[0] = True

HATE = ["nigger","nigga","faggot","kys","kill yourself","kill urself","chink","gook","spic","tranny","rape",
        "死ね","殺す","氏ね","シネ","レイプ","れいぷ","強姦"]
INSULT = ["fuck","shit","bitch","asshole","cunt","retard","whore","slut","bastard","dickhead","idiot","moron",
          "stupid","scum","trash","garbage","loser","dumbass","motherfucker",
          "くそ","クソ","糞","きもい","キモい","きしょ","キショ","うざい","ウザい","ばか","バカ","あほ","アホ",
          "ぶす","ブス","ださい","ダサい","くず","クズ","ゴミ","ごみ","カス","かす","ざこ","ザコ","雑魚",
          "きえろ","消えろ","失せろ","うせろ","脳筋","無能","役立たず","くたばれ","クタバレ",
          "きちがい","キチガイ","基地外","気違い","うんこ","ウンコ","ちんこ","チンコ","まんこ","マンコ",
          "くそったれ","クソッタレ","このやろ","このやろう","コノヤロウ","てめえ","テメエ","貴様","きさま","キサマ"]
RUN = r"([a-zA-Z0-9ぁ-んァ-ン一-龯])\1{9,}"
RUNLONG = r"([a-zA-Z0-9ぁ-んァ-ン一-龯])\1{19,}"
ZERO = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]")
LEET = str.maketrans({"1":"i","3":"e","0":"o","@":"a","$":"s","5":"s","7":"t","!":"i"})
JP = r"[ぁ-んァ-ン一-龯]"

def norm(t):
    t = ZERO.sub("", t or "").lower().translate(LEET)
    return re.sub(r"[\s\W_]+", "", t, flags=re.UNICODE)

def _hits(t, words):
    n = norm(t)
    out = []
    for w in words:
        if re.search(JP, w):
            if re.search(r"(?<!" + JP + r")" + re.escape(w) + r"(?!" + JP + r")", n):
                out.append(w)
        elif w in n:
            out.append(w)
    return out

def _strip_lua(code):
    code = re.sub(r"--\[(=*)\[.*?\]\1\]", " ", code, flags=re.S)
    code = re.sub(r"--[^\n]*", " ", code)
    code = re.sub(r"\[(=*)\[.*?\]\1\]", " ", code, flags=re.S)
    code = re.sub(r'"(?:\\.|[^"\\])*"', '""', code, flags=re.S)
    code = re.sub(r"'(?:\\.|[^'\\])*'", "''", code, flags=re.S)
    return code

LUA_KW = re.compile(r"\b(local|function|end|if|then|else|elseif|for|while|do|repeat|until|return|break|and|or|not|nil|true|false|in)\b")

def lua_coherence(code):
    if not code or not code.strip(): return False
    t = _strip_lua(code)
    for a, b in [("(", ")"), ("{", "}"), ("[", "]")]:
        if t.count(a) != t.count(b): return False
    letters = len(re.findall(r"[A-Za-z]", t))
    if letters == 0: return False
    kw = len(LUA_KW.findall(t))
    ident = len(re.findall(r"[A-Za-z_][A-Za-z0-9_]*", t))
    if kw >= 2 and ident >= 3: return True
    if ident >= 2 and re.search(r"[A-Za-z_][A-Za-z0-9_]*\s*\(", t): return True
    return False

AI_CACHE = {}
def ai_verdict(title, name, code):
    if not GIST_TOKEN: return None
    h = hashlib.sha1((title + "|" + name + "|" + code[:2000]).encode()).hexdigest()
    if h in AI_CACHE: return AI_CACHE[h]
    prompt = ("You moderate a Roblox Lua script sharing site. Decide if this submission is a legitimate Lua script or spam/abuse/hate. Reply ONLY OK or BAD.\nTitle: " + title + "\nName: " + name + "\nCode:\n" + code[:1500])
    v = None
    try:
        r = urllib.request.Request("https://models.inference.ai.azure.com/chat/completions",
            data=json.dumps({"model": "gpt-4o-mini", "messages": [{"role": "user", "content": prompt}], "max_tokens": 5, "temperature": 0}).encode(),
            headers={"Authorization": "Bearer " + GIST_TOKEN, "Content-Type": "application/json"})
        with urllib.request.urlopen(r, timeout=8) as x:
            d = json.loads(x.read().decode())
        t = d["choices"][0]["message"]["content"].strip().upper()
        v = "OK" if t.startswith("OK") else ("BAD" if t.startswith("BAD") else None)
    except Exception:
        v = None
    AI_CACHE[h] = v
    return v

def moderate(title, name, code):
    text = (title or "") + " " + (name or "")
    hate = _hits(text, HATE) + _hits(code or "", HATE)
    if hate: return True, "hate", "temp"
    ins = _hits(text, INSULT)
    if len(ins) >= 2: return True, "insult", "temp"
    if ins: return True, "insult", "reject"
    sc = 0
    if re.search(RUN, title or ""): sc += 2
    if re.search(RUN, name or ""): sc += 2
    if len(title or "") > 12:
        toks = re.findall(r"\S+", title)
        if toks and Counter(toks).most_common(1)[0][1] >= max(4, len(toks) * 0.6): sc += 2
    if code:
        if lua_coherence(code):
            if re.search(r"(.)\1{199,}", code): sc += 2
        else:
            if re.search(RUNLONG, code): sc += 2
            if len(code) > 40 and not re.search(r"[A-Za-z]", code): sc += 2
            lines = [l.strip() for l in code.splitlines() if len(l.strip()) >= 8 and re.search(r"[a-zA-Zぁ-んァ-ン一-龯]", l)]
            if len(lines) >= 6 and Counter(lines).most_common(1)[0][1] >= max(5, len(lines) * 0.7): sc += 2
    if sc >= 4: return True, "spam", "temp"
    if sc >= 3: return True, "spam", "temp"
    if sc >= 2: return True, "spam", "reject"
    return False, "", ""

def is_owner(uid):
    return OWNER_ID is not None and uid == OWNER_ID

def _banned(uid):
    b = BANS.get(uid)
    if not b: return False
    u = b.get("until", 0)
    return u == 0 or u > time.time()

def banned(uid):
    with L: return _banned(uid)

def ban(uid, reason, sev):
    if is_owner(uid): return
    with L:
        prev = BANS.get(uid)
        until = time.time() + 86400
        BANS[uid] = {"until": until, "reason": reason, "t": time.time()}
        save()

def ip_banned(ip):
    with L:
        u = IPBANS.get(ip, 0)
        return u == 0 or u > time.time()

def ip_ban(ip, secs):
    with L:
        IPBANS[ip] = (time.time() + secs) if secs else 0
        save()

def count(key, bucket, window):
    now = time.time()
    with L:
        kk = (key, bucket); h = [t for t in RL.get(kk, []) if now - t < window]
        h.append(now); RL[kk] = h
        return len(h)

def jreq(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    r = urllib.request.Request(url, data=data, headers={"User-Agent": "Mozilla/5.0", "Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=10) as x:
        return json.loads(x.read().decode())

def resolve(q):
    q = q.strip()
    if re.fullmatch(r"\d{1,12}", q): uid = int(q)
    else:
        d = jreq("https://users.roblox.com/v1/usernames/users", {"usernames": [q], "excludeBannedUsers": False})
        if not d.get("data"): return None
        uid = d["data"][0]["id"]
    c = UC.get(uid)
    if c and time.time() - c["t"] < 600: return c
    u = jreq("https://users.roblox.com/v1/users/%d" % uid)
    icon = ""
    try:
        t = jreq("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=%d&size=420x420&format=Png&isCircular=false" % uid)
        icon = t["data"][0].get("imageUrl") or ""
    except Exception: pass
    info = {"id": uid, "name": u["name"], "display": u.get("displayName") or u["name"], "icon": icon, "t": time.time()}
    UC[uid] = info
    return info

def new_key():
    while True:
        k = "-".join("%04d" % secrets.randbelow(10000) for _ in range(4))
        if k not in KEYS: return k

def rate(ip, bucket, n):
    now = time.time()
    with L:
        if len(RL) > 3000:
            for k in [k for k, v in RL.items() if not v or now - v[-1] > 60]: RL.pop(k, None)
        kk = (ip, bucket); h = [t for t in RL.get(kk, []) if now - t < 60]
        if len(h) >= n:
            RL[kk] = h; return False
        h.append(now); RL[kk] = h; return True

def user_flood(uid, bucket, n):
    now = time.time()
    with L:
        kk = ("u%d" % uid, bucket); h = [t for t in RL.get(kk, []) if now - t < 60]
        h.append(now); RL[kk] = h
        return len(h) > n

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _j(self, obj, code=200):
        b = json.dumps(obj).encode(); self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def _file(self, path, ctype):
        b = open(path, "rb").read(); self.send_response(200)
        self.send_header("Content-Type", ctype); self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 1000000: raise ValueError
        return json.loads(self.rfile.read(n).decode() or "{}")
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query); p = u.path
        if p in ("/", "/index.html"): self._file(os.path.join(WWW, "index.html"), "text/html; charset=utf-8")
        elif p == "/client.lua":
            host = self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or ("127.0.0.1:%d" % PORT)
            proto = self.headers.get("X-Forwarded-Proto") or ("http" if host.startswith("127.0.0.1") or host.startswith("localhost") else "https")
            b = LUA.replace("__BASE__", proto + "://" + host).encode()
            self.send_response(200); self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Cache-Control", "no-store"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
        elif p == "/icon-180.png": self._file(os.path.join(WWW, "icon-180.png"), "image/png")
        elif p == "/icon-192.png": self._file(os.path.join(WWW, "icon-192.png"), "image/png")
        elif p == "/icon-512.png": self._file(os.path.join(WWW, "icon-512.png"), "image/png")
        elif p == "/manifest.json": self._file(os.path.join(WWW, "manifest.json"), "application/manifest+json")
        elif p == "/bg.jpg": self._file(os.path.join(WWW, "bg.jpg"), "image/jpeg")
        elif p == "/api/user":
            try:
                info = resolve(q.get("q", [""])[0])
                if not info: return self._j({"err": "見つからない"}, 404)
                self._j({k: info[k] for k in ("id", "name", "display", "icon")})
            except Exception: self._j({"err": "取得失敗"}, 502)
        elif p == "/api/status":
            k = q.get("key", [""])[0]
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"err": "キーが違う"}, 404)
                on = time.time() - SEEN.get(k, 0) < ONLINE
            if banned(v["id"]) and not is_owner(v["id"]): return self._j({"err": "利用停止: 規約違反", "banned": True}, 403)
            self._j({"id": v["id"], "name": v["name"], "display": v["display"], "icon": v["icon"], "online": on, "owner": is_owner(v["id"])})
        elif p == "/api/poll":
            k = q.get("key", [""])[0]
            try: uid = int(q.get("id", ["0"])[0])
            except ValueError: return self._j({"err": "id不正"}, 400)
            now = time.time()
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"err": "キーが違う"}, 404)
                if v["id"] != uid: return self._j({"err": "IDが違う"}, 403)
                if _banned(uid) and not is_owner(uid): return self._j({"err": "利用停止"}, 403)
                SEEN[k] = now
                codes = [c for t, c in Q.get(k, []) if now - t < TTL]
                if codes: Q[k] = []; save()
            self._j({"codes": codes})
        elif p == "/api/report":
            k = q.get("key", [""])[0]
            with L: r = REP.get(k)
            self._j(r or {"t": 0})
        elif p == "/api/scripts":
            k = q.get("key", [""])[0]
            with L:
                v = KEYS.get(k); uid = v["id"] if v else None
                out = [{"sid": s["sid"], "title": s["title"], "author": s["author"],
                        "mine": bool(uid is not None and s.get("owner") == uid),
                        "ts": s["ts"], "execs": s["execs"], "size": len(s["code"])} for s in reversed(SCRIPTS)]
            self._j({"scripts": out, "owner": is_owner(uid) if uid else False})
        elif p == "/api/script":
            sid = q.get("sid", [""])[0]
            with L: s = next((x for x in SCRIPTS if x["sid"] == sid), None)
            if not s: return self._j({"err": "無い"}, 404)
            self._j({"title": s["title"], "code": s["code"], "author": s["author"]})
        elif p == "/api/saved":
            k = q.get("key", [""])[0]
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            if banned(v["id"]) and not is_owner(v["id"]): return self._j({"err": "利用停止"}, 403)
            with L: lst = SAVES.get(str(v["id"]), [])
            self._j({"saves": lst})
        elif p == "/api/admin":
            if not ADMIN_KEY or q.get("key", [""])[0] != ADMIN_KEY: return self._j({"err": "no"}, 403)
            act = q.get("act", [""])[0]
            with L:
                if act == "bans": self._j({"bans": BANS, "ipbans": IPBANS, "owner": OWNER_ID, "bc2": True})
                elif act == "rejects": self._j({"rejects": REJECT_LOG[-50:]})
                elif act == "posts": self._j({"posts": [{"sid": s["sid"], "title": s["title"], "owner": s.get("owner")} for s in SCRIPTS]})
                elif act == "sync": save(); self._j({"ok": True})
                else: self._j({"keys": len(KEYS), "posts": len(SCRIPTS), "bans": len(BANS), "owner": OWNER_ID})
        else: self._j({"err": "not found"}, 404)
    def do_POST(self):
        global OWNER_ID
        p = urllib.parse.urlparse(self.path).path
        ip = self.headers.get("X-Forwarded-For", self.client_address[0]).split(",")[0].strip()
        try: d = self._body()
        except Exception: return self._j({"err": "bad body"}, 400)
        if p == "/api/admin":
            if not ADMIN_KEY or str(d.get("key") or "") != ADMIN_KEY: return self._j({"err": "no"}, 403)
            act = str(d.get("act") or "")
            if act == "unban":
                try: uid = int(d.get("id"))
                except (TypeError, ValueError): return self._j({"err": "id"}, 400)
                with L: BANS.pop(uid, None); save()
                return self._j({"ok": True})
            if act == "unbanip":
                with L: IPBANS.pop(str(d.get("ip") or ""), None); save()
                return self._j({"ok": True})
            if act == "clearbans":
                with L: BANS.clear(); IPBANS.clear(); save()
                return self._j({"ok": True})
            return self._j({"err": "act"}, 400)
        owner_req = False
        with L: v0 = KEYS.get(str(d.get("key") or ""))
        if v0 and is_owner(v0["id"]): owner_req = True
        if p == "/api/key":
            try: uid0 = int(d.get("id"))
            except (TypeError, ValueError): uid0 = None
            if uid0 is not None and is_owner(uid0): owner_req = True
        if p == "/api/owner":
            if not ADMIN_KEY or str(d.get("admin") or "") != ADMIN_KEY: return self._j({"err": "no"}, 403)
            with L: v = KEYS.get(str(d.get("key") or ""))
            if not v: return self._j({"err": "キーが違う"}, 404)
            with L: OWNER_ID = v["id"]; save()
            return self._j({"ok": True, "owner": OWNER_ID})
        if not owner_req and ip_banned(ip): return self._j({"err": "利用停止: スパムIP", "banned": True}, 403)
        if p == "/api/key":
            if not owner_req and not rate(ip, "key", 20): return self._j({"err": "レート制限"}, 429)
            try: uid = int(d.get("id"))
            except (TypeError, ValueError): return self._j({"err": "id不正"}, 400)
            if not 0 < uid < 10**12: return self._j({"err": "id不正"}, 400)
            if banned(uid) and not is_owner(uid): return self._j({"err": "利用停止: 規約違反", "banned": True}, 403)
            with L: oldk = BYID.get(uid)
            if oldk and str(d.get("key") or "") != oldk:
                return self._j({"err": "キーが必要: 現在のキーで再発行か「キーを持ってる」で参加"}, 403)
            regen = bool(d.get("regen"))
            try: info = resolve(str(uid))
            except Exception: info = None
            if not info: return self._j({"err": "ユーザー取得失敗"}, 502)
            with L:
                old = BYID.get(uid)
                if old and not regen: k = old
                else:
                    if old: KEYS.pop(old, None); Q.pop(old, None); SEEN.pop(old, None); REP.pop(old, None)
                    k = new_key()
                    KEYS[k] = {"id": uid, "name": info["name"], "display": info["display"], "icon": info["icon"], "created": time.time()}
                    BYID[uid] = k; save()
            self._j({"key": k, "id": uid, "name": info["name"], "display": info["display"], "icon": info["icon"]})
        elif p == "/api/send":
            if not owner_req and not rate(ip, "send", 30): return self._j({"err": "レート制限"}, 429)
            k = str(d.get("key") or ""); code = d.get("code") or ""
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            if banned(v["id"]) and not owner_req: return self._j({"err": "利用停止"}, 403)
            if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
            if len(code) > MAXCODE: return self._j({"err": "デカすぎ"}, 413)
            if not owner_req and user_flood(v["id"], "send", 40):
                ban(v["id"], "flood-send", "temp"); return self._j({"err": "利用停止: スパム", "banned": True}, 403)
            now = time.time()
            with L:
                dq = [x for x in Q.get(k, []) if now - x[0] < TTL]
                if len(dq) >= MAXQ: return self._j({"err": "キュー満杯"}, 429)
                dq.append((now, code)); Q[k] = dq; save()
                on = now - SEEN.get(k, 0) < ONLINE
            self._j({"ok": True, "online": on, "t": now})
        elif p == "/api/report":
            k = str(d.get("key") or "")
            with L:
                if k not in KEYS: return self._j({"err": "キーが違う"}, 404)
                REP[k] = {"t": time.time(), "ok": bool(d.get("ok")), "err": str(d.get("err") or "")[:300]}
            self._j({"ok": True})
        elif p == "/api/scripts":
            if not owner_req and not rate(ip, "post", 6): return self._j({"err": "レート制限"}, 429)
            k = str(d.get("key") or "")
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "先にリンクしろ"}, 401)
            uid = v["id"]
            if banned(uid) and not owner_req: return self._j({"err": "利用停止: 規約違反", "banned": True}, 403)
            title = str(d.get("title") or "").strip(); code = d.get("code") or ""
            name = str(d.get("name") or "").strip()
            if not title or len(title) > 60: return self._j({"err": "タイトル不正"}, 400)
            if len(name) > 20: return self._j({"err": "名前長すぎ（20文字まで）"}, 400)
            if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
            if len(code) > MAXPUB: return self._j({"err": "デカすぎ"}, 413)
            author = name or "匿名"
            if not owner_req:
                flag, reason, sev = moderate(title, author, code)
                if flag and reason == "spam" and lua_coherence(code):
                    if ai_verdict(title, author, code) == "OK":
                        flag = False
                if flag:
                    if sev == "reject":
                        REJECT_LOG.append({"ts": time.time(), "uid": uid, "title": title, "author": author, "reason": reason, "code": code[:500]}); del REJECT_LOG[:-100]; return self._j({"err": "投稿拒否: 規約違反 (" + reason + ")"}, 400)
                    ban(uid, reason, sev)
                    if sev == "perm" and count(ip, "flag", 600) >= 6: ip_ban(ip, 600)
                    return self._j({"err": "利用停止: 規約違反 (" + reason + ")", "banned": True}, 403)
                if user_flood(uid, "post", 8):
                    ban(uid, "flood-post", "temp"); return self._j({"err": "利用停止: スパム", "banned": True}, 403)
                h = hashlib.sha1(code.encode()).hexdigest()
                with L:
                    same = [s for s in SCRIPTS if hashlib.sha1(s["code"].encode()).hexdigest() == h]
                    dup = len([s for s in same if s.get("owner") == uid]) >= 3 or len(same) >= 5
                if dup:
                    ban(uid, "dup-spam", "temp"); return self._j({"err": "利用停止: 重複スパム", "banned": True}, 403)
            with L:
                sid = secrets.token_hex(4)
                SCRIPTS.append({"sid": sid, "title": title, "author": author, "owner": uid, "code": code, "ts": time.time(), "execs": 0})
                del SCRIPTS[:-MAXSCRIPTS]; save()
            self._j({"ok": True, "sid": sid})
        elif p == "/api/delete":
            if not owner_req and not rate(ip, "delete", 30): return self._j({"err": "レート制限"}, 429)
            sid = str(d.get("sid") or ""); k = str(d.get("key") or "")
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"err": "キーが違う"}, 404)
                s = next((x for x in SCRIPTS if x["sid"] == sid), None)
                if not s: return self._j({"err": "スクリプトが無い"}, 404)
                if s.get("owner", 0) != v["id"] and not is_owner(v["id"]): return self._j({"err": "自分のじゃない"}, 403)
                SCRIPTS.remove(s); save()
            self._j({"ok": True})
        elif p == "/api/edit":
            if not owner_req: return self._j({"err": "オーナーのみ"}, 403)
            sid = str(d.get("sid") or "")
            with L: s = next((x for x in SCRIPTS if x["sid"] == sid), None)
            if not s: return self._j({"err": "無い"}, 404)
            title = str(d.get("title") or s["title"]).strip()
            author = str(d.get("author") or s["author"]).strip()
            code = d.get("code")
            if not title or len(title) > 60: return self._j({"err": "タイトル不正"}, 400)
            if len(author) > 20: return self._j({"err": "名前不正"}, 400)
            if code is not None:
                if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
                if len(code) > MAXPUB: return self._j({"err": "デカすぎ"}, 413)
                s["code"] = code
            s["title"] = title; s["author"] = author
            with L: save()
            self._j({"ok": True})
        elif p == "/api/exec":
            if not owner_req and not rate(ip, "send", 30): return self._j({"err": "レート制限"}, 429)
            sid = str(d.get("sid") or ""); k = str(d.get("key") or "")
            now = time.time()
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"err": "キーが違う"}, 404)
                if _banned(v["id"]) and not is_owner(v["id"]): return self._j({"err": "利用停止"}, 403)
                s = next((x for x in SCRIPTS if x["sid"] == sid), None)
                if not s: return self._j({"err": "スクリプトが無い"}, 404)
                dq = [x for x in Q.get(k, []) if now - x[0] < TTL]
                if len(dq) >= MAXQ: return self._j({"err": "キュー満杯"}, 429)
                dq.append((now, s["code"])); Q[k] = dq; s["execs"] += 1; save()
                on = now - SEEN.get(k, 0) < ONLINE
            if not owner_req and user_flood(v["id"], "exec", 40):
                ban(v["id"], "flood-exec", "temp"); return self._j({"err": "利用停止: スパム", "banned": True}, 403)
            self._j({"ok": True, "online": on, "t": now})
        elif p in ("/api/saved", "/api/saved/update", "/api/saved/delete"):
            if not owner_req and not rate(ip, "save", 60): return self._j({"err": "レート制限"}, 429)
            k = str(d.get("key") or "")
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            uid = v["id"]
            if banned(uid) and not owner_req: return self._j({"err": "利用停止"}, 403)
            uk = str(uid)
            if p == "/api/saved":
                name = str(d.get("name") or "").strip(); code = d.get("code") or ""
                if not name or len(name) > 40: return self._j({"err": "名前不正（40文字まで）"}, 400)
                if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
                if len(code) > MAXCODE: return self._j({"err": "デカすぎ"}, 413)
                with L:
                    lst = SAVES.setdefault(uk, [])
                    if len(lst) >= MAXSAVES: return self._j({"err": "セーブ上限"}, 429)
                    eid = secrets.token_hex(4)
                    lst.append({"id": eid, "name": name, "code": code, "ts": time.time()})
                    save()
                return self._j({"ok": True, "id": eid})
            if p == "/api/saved/update":
                eid = str(d.get("id") or ""); name = str(d.get("name") or "").strip(); code = d.get("code") or ""
                if len(name) > 40: return self._j({"err": "名前不正"}, 400)
                if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
                if len(code) > MAXCODE: return self._j({"err": "デカすぎ"}, 413)
                with L:
                    e = next((x for x in SAVES.get(uk, []) if x["id"] == eid), None)
                    if not e: return self._j({"err": "無い"}, 404)
                    if name: e["name"] = name
                    e["code"] = code; e["ts"] = time.time(); save()
                return self._j({"ok": True})
            eid = str(d.get("id") or "")
            with L:
                lst = SAVES.get(uk, [])
                e = next((x for x in lst if x["id"] == eid), None)
                if not e: return self._j({"err": "無い"}, 404)
                lst.remove(e); save()
            return self._j({"ok": True})
        else: self._j({"err": "not found"}, 404)

def watchdog():
    last = 0
    while True:
        time.sleep(2)
        try:
            if DIRTY[0]:
                DIRTY[0] = False
                with L: data = snapshot()
                gist_save(data)
            now = time.time()
            if now - last > 30:
                last = now
                with L:
                    bad = []
                    for sc0 in SCRIPTS:
                        if is_owner(sc0.get("owner")): continue
                        f0, r0, sv0 = moderate(sc0["title"], sc0["author"], sc0["code"])
                        if f0 and r0 == "spam" and lua_coherence(sc0["code"]):
                            if ai_verdict(sc0["title"], sc0["author"], sc0["code"]) == "OK":
                                f0 = False
                        if f0: bad.append((sc0, sv0))
                    for s, sv in bad:
                        SCRIPTS.remove(s)
                        o = s.get("owner")
                        if o and sv != "reject": BANS[o] = {"until": now + 86400, "reason": "sweep", "t": now}
                    groups = defaultdict(list)
                    for s in SCRIPTS:
                        if is_owner(s.get("owner")): continue
                        groups[hashlib.sha1(s["code"].encode()).hexdigest()].append(s)
                    for h, ss in groups.items():
                        owners = {x.get("owner") for x in ss}
                        if len(owners) >= 3:
                            for x in ss:
                                SCRIPTS.remove(x)
                                o = x.get("owner")
                                if o: BANS[o] = {"until": now + 86400, "reason": "raid", "t": now}
                            bad = bad or ss
                    if bad: save()
                    if GIST_TOKEN and not SCRIPTS:
                        g = gist_load()
                        if g and g.get("scripts"):
                            SCRIPTS.extend(g["scripts"]); save()
        except Exception:
            pass

def main():
    load()
    threading.Thread(target=watchdog, daemon=True).start()
    print("NUKE http://0.0.0.0:%d" % PORT)
    ThreadingHTTPServer(("0.0.0.0", PORT), H).serve_forever()

if __name__ == "__main__":
    main()
