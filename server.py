#!/usr/bin/env python3
import json, os, re, socket, secrets, shutil, threading, time, urllib.parse, urllib.request, hashlib, base64
from collections import Counter, defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

socket.setdefaulttimeout(6)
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

TTL, ONLINE, LINK_TTL = 120, 15, 30 * 86400
MAXQ, MAXCODE, MAXPUB, MAXSCRIPTS, MAXSAVES = 8, 31457280, 3145728, 1000, 60
MAXSAVE = 3145728
L = threading.Lock()
KEYS, BYID, SCRIPTS, SAVES, PUBBLOCK, IPBANS, MSGS = {}, {}, [], {}, {}, {}, {}
Q, SEEN, REP, UC, RL = {}, {}, {}, {}, {}
SESSIONS, HIST, GEO_CACHE, REJECT_LOG = {}, {}, {}, []
OWNER_ID = None
NEED_RESTORE = [False]
DIRTY = [False]
PERSIST = {"t": 0}
GIST_TOKEN = os.environ.get("GITHUB_TOKEN", "")
ADMIN_KEY = os.environ.get("ADMIN_KEY", "")
OWNER_ENV = os.environ.get("OWNER_ID", "")
GH_OWNER = None
GH_SHA = None
GH_REPO = "nuke-db"
WARM = [False]
LAST_HOST = [""]
GH_COOLDOWN = [0.0]
SEEN_UID = {}

LUA = r"""
local BASE = "__BASE__"
local key = (getgenv and getgenv().NukeKey) or NukeKey
if type(key) ~= "string" or key == "" then return end

local Players = game:GetService("Players")
local Http = game:GetService("HttpService")
local lp = Players.LocalPlayer
local uid = lp.UserId or 0

local req = (syn and syn.request)
    or (http and http.request)
    or http_request
    or request
    or (fluxus and fluxus.request)
    or (arceusx and arceusx.request)

local function get(p)
    local url = BASE .. p

    if req then
        local ok, r = pcall(req, {
            Url = url,
            Method = "GET",
            Headers = {
                ["ngrok-skip-browser-warning"] = "true",
                ["serveo-skip-browser-warning"] = "true"
            }
        })
        if ok and r then
            local sc = r.StatusCode or r.status_code
            if sc == 403 or sc == 404 then
                return {bad = true}
            end
            if sc == 200 then
                local ok2, d = pcall(Http.JSONDecode, Http, r.Body)
                if ok2 then
                    return d
                end
            end
        end
    end

    local ok, body = pcall(game.HttpGet, game, url)
    if ok and type(body) == "string" then
        local ok2, d = pcall(Http.JSONDecode, Http, body)
        if ok2 then
            return d
        end
    end
end

local function post(p, t)
    local url = BASE .. p
    local body = Http:JSONEncode(t)

    if req then
        pcall(req, {
            Url = url,
            Method = "POST",
            Headers = {
                ["Content-Type"] = "application/json",
                ["ngrok-skip-browser-warning"] = "true",
                ["serveo-skip-browser-warning"] = "true"
            },
            Body = body
        })
    else
        pcall(function()
            Http:PostAsync(url, body, Enum.HttpContentType.ApplicationJson)
        end)
    end
end

local qot = queue_on_teleport or (syn and syn.queue_on_teleport)
if qot then
    pcall(qot, ('(getgenv and getgenv() or _ENV).NukeKey = "%s" loadstring(game:HttpGet("%s/client.lua"))()'):format(key, BASE))
end

task.spawn(function()
    while true do
        local d = get("/api/poll?key=" .. Http:UrlEncode(key) .. "&id=" .. uid)
        if d and d.bad then
            return
        end
        if d and type(d.codes) == "table" then
            for _, code in ipairs(d.codes) do
                task.spawn(function()
                    local f, cerr = loadstring(code)
                    local ok, rerr
                    if f then
                        ok, rerr = pcall(f)
                    else
                        ok = false
                    end
                    post("/api/report", {
                        key = key,
                        ok = ok,
                        err = ok and "" or tostring(rerr or cerr or "")
                    })
                end)
            end
        end
        task.wait(2)
    end
end)
"""

def _ghreq(method, url, payload=None, timeout=15, accept="application/vnd.github+json"):
    data = json.dumps(payload).encode() if payload is not None else None
    r = urllib.request.Request(url, data=data, method=method,
        headers={"User-Agent": "Mozilla/5.0", "Authorization": "token " + GIST_TOKEN,
                 "Content-Type": "application/json", "Accept": accept})
    with urllib.request.urlopen(r, timeout=timeout) as x:
        return json.loads(x.read().decode())

def _ghrepo():
    global GH_OWNER
    if not GIST_TOKEN: return None
    if GH_OWNER: return GH_OWNER
    try:
        GH_OWNER = _ghreq("GET", "https://api.github.com/user")["login"]
    except Exception:
        return None
    try:
        _ghreq("GET", "https://api.github.com/repos/%s/%s" % (GH_OWNER, GH_REPO))
    except Exception:
        try:
            _ghreq("POST", "https://api.github.com/user/repos", {"name": GH_REPO, "private": True, "auto_init": True})
        except Exception:
            return None
    return GH_OWNER

GH_BRANCH = None

def _gh_branch(own):
    global GH_BRANCH
    if GH_BRANCH: return GH_BRANCH
    try:
        GH_BRANCH = _ghreq("GET", "https://api.github.com/repos/%s/%s" % (own, GH_REPO)).get("default_branch") or "main"
    except Exception:
        GH_BRANCH = "main"
    return GH_BRANCH

def _gh_commit_sha(own, branch):
    ref = _ghreq("GET", "https://api.github.com/repos/%s/%s/git/ref/heads/%s" % (own, GH_REPO, branch))
    return ref["object"]["sha"]

def _gh_tree_sha(own, commit_sha):
    c = _ghreq("GET", "https://api.github.com/repos/%s/%s/git/commits/%s" % (own, GH_REPO, commit_sha))
    return c["tree"]["sha"]

def _gh_db_blob_sha(own, branch):
    commit = _gh_commit_sha(own, branch)
    tree = _gh_tree_sha(own, commit)
    t = _ghreq("GET", "https://api.github.com/repos/%s/%s/git/trees/%s?recursive=1" % (own, GH_REPO, tree))
    for e in t.get("tree", []):
        if e.get("path") == "db.json":
            return e.get("sha")
    return None

def _gh_raw_blob(own, sha):
    url = "https://api.github.com/repos/%s/%s/git/blobs/%s" % (own, GH_REPO, sha)
    r = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0",
        "Authorization": "token " + GIST_TOKEN,
        "Accept": "application/vnd.github.raw+json"
    })
    with urllib.request.urlopen(r, timeout=30) as x:
        return x.read().decode()

def _gh_git_save(data):
    own = _ghrepo()
    if not own: return False
    branch = _gh_branch(own)
    payload = json.dumps(data)
    for _ in range(2):
        try:
            commit = _gh_commit_sha(own, branch)
            tree = _gh_tree_sha(own, commit)
            blob = _ghreq("POST", "https://api.github.com/repos/%s/%s/git/blobs" % (own, GH_REPO),
                          {"content": base64.b64encode(payload.encode()).decode(), "encoding": "base64"}, timeout=30)["sha"]
            new_tree = _ghreq("POST", "https://api.github.com/repos/%s/%s/git/trees" % (own, GH_REPO),
                              {"base_tree": tree, "tree": [{"path": "db.json", "mode": "100644", "type": "blob", "sha": blob}]}, timeout=30)["sha"]
            new_commit = _ghreq("POST", "https://api.github.com/repos/%s/%s/git/commits" % (own, GH_REPO),
                                {"message": "nuke db", "tree": new_tree, "parents": [commit]}, timeout=30)["sha"]
            _ghreq("PATCH", "https://api.github.com/repos/%s/%s/git/refs/heads/%s" % (own, GH_REPO, branch),
                   {"sha": new_commit}, timeout=30)
            return True
        except Exception:
            time.sleep(1)
    return False

def db_load():
    global GH_SHA
    own = _ghrepo()
    if not own: return None
    branch = _gh_branch(own)
    try:
        sha = _gh_db_blob_sha(own, branch)
        if sha:
            txt = _gh_raw_blob(own, sha)
            if txt:
                return json.loads(txt)
    except Exception:
        pass
    try:
        f = _ghreq("GET", "https://api.github.com/repos/%s/%s/contents/db.json" % (own, GH_REPO))
        GH_SHA = f.get("sha")
        return json.loads(base64.b64decode(f["content"]).decode())
    except Exception:
        return None

def db_save(data):
    global GH_SHA
    if time.time() < GH_COOLDOWN[0]: return
    if len(json.dumps(data)) > 20 * 1024 * 1024: return
    own = _ghrepo()
    payload = json.dumps(data)
    if own and len(payload) >= 900000:
        if _gh_git_save(data):
            return
    if not own:
        return
    url = "https://api.github.com/repos/%s/%s/contents/db.json" % (own, GH_REPO)
    body = {"message": "nuke db", "content": base64.b64encode(payload.encode()).decode()}
    if GH_SHA: body["sha"] = GH_SHA
    try:
        r = _ghreq("PUT", url, body, timeout=30)
        GH_SHA = r["content"]["sha"]
    except Exception:
        try:
            f = _ghreq("GET", url, timeout=20)
            body["sha"] = f.get("sha")
            r = _ghreq("PUT", url, body, timeout=30)
            GH_SHA = r["content"]["sha"]
        except Exception:
            GH_SHA = None
            GH_COOLDOWN[0] = time.time() + 60
            if len(payload) >= 900000:
                _gh_git_save(data)

def snapshot():
    return {"keys": KEYS, "scripts": SCRIPTS, "saves": SAVES, "pubblock": PUBBLOCK,
            "ipbans": IPBANS, "msgs": MSGS, "owner": OWNER_ID}

def load():
    global KEYS, BYID, SCRIPTS, SAVES, PUBBLOCK, IPBANS, MSGS, OWNER_ID, Q
    try:
        with open(DB) as f: d = json.load(f)
    except Exception: d = {}
    KEYS = d.get("keys", {}) or {}
    SCRIPTS = d.get("scripts", []) or []
    SAVES = d.get("saves", {}) or {}
    MSGS = d.get("msgs", {}) or {}
    PUBBLOCK = {int(k): float(v) for k, v in (d.get("pubblock", {}) or {}).items() if str(k).isdigit()}
    IPBANS = {str(k): float(v) for k, v in (d.get("ipbans", {}) or {}).items()}
    OWNER_ID = int(OWNER_ENV) if OWNER_ENV.strip().isdigit() else d.get("owner")
    IPBANS = {}
    BYID = {v["id"]: k for k, v in KEYS.items()}
    now = time.time()
    Q = {k: [(t, c) for t, c in v if now - t < TTL] for k, v in (d.get("queue", {}) or {}).items() if k in KEYS}
    NEED_RESTORE[0] = bool(GIST_TOKEN)
    WARM[0] = not bool(GIST_TOKEN)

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
    if hate: return True, "hate", "block"
    ins = _hits(text, INSULT)
    if len(ins) >= 2: return True, "insult", "block"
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
    if sc >= 3: return True, "spam", "block"
    if sc >= 2: return True, "spam", "reject"
    return False, "", ""

def parse_ua(ua):
    ua = ua or ""
    dev, osn, model, browser = "PC", "Unknown", "", "Unknown"
    if "Roblox" in ua or "WinInet" in ua or "Hydra" in ua or "Delta" in ua or "Codex" in ua or "Wave" in ua or "Fluxus" in ua:
        dev = "Executor"
    if "Android" in ua:
        osn = "Android"; dev = "Mobile"
        m = re.search(r"Android[^;]*;\s*([^;)]+?)(?:\s+Build|\))", ua)
        if m: model = m.group(1).strip()
    elif "iPhone" in ua:
        osn, dev, model = "iOS", "Mobile", "iPhone"
    elif "iPad" in ua:
        osn, dev, model = "iOS", "Tablet", "iPad"
    elif "Windows" in ua:
        osn = "Windows"
    elif "Mac OS" in ua:
        osn = "macOS"
    elif "Linux" in ua:
        osn = "Linux"
    for b in ["Edg", "Chrome", "Firefox", "Safari"]:
        if b in ua:
            browser = {"Edg": "Edge"}.get(b, b); break
    if dev == "Executor":
        browser = "Roblox/Executor"
    return {"device": dev, "os": osn, "model": model, "browser": browser}

def geo(ip):
    if ip in GEO_CACHE: return GEO_CACHE[ip]
    if not ip or ip.startswith(("127.", "10.", "192.168.", "172.")) or ip == "::1":
        GEO_CACHE[ip] = {"country": "Local"}; return GEO_CACHE[ip]
    try:
        r = urllib.request.Request("http://ip-api.com/json/%s?fields=status,country,regionName,city,isp" % ip, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(r, timeout=5) as x:
            d = json.loads(x.read().decode())
        GEO_CACHE[ip] = d if d.get("status") == "success" else {"country": "?"}
    except Exception:
        GEO_CACHE[ip] = {"country": "?"}
    return GEO_CACHE[ip]

def touch(uid, ip, ua):
    with L:
        prev = SESSIONS.get(uid, {})
        info = parse_ua(ua)
        info.update({"ip": ip, "ua": ua, "t": time.time()})
        SESSIONS[uid] = info
        if not prev or prev.get("ip") != ip or prev.get("ua") != ua:
            hist = HIST.setdefault(uid, [])
            hist.append(info.copy())
            del hist[:-20]

def is_owner(uid):
    return OWNER_ID is not None and uid == OWNER_ID

def _client_ip(h, fallback):
    for k in ("CF-Connecting-IP", "True-Client-IP", "X-Real-IP", "X-Forwarded-For"):
        v = h.get(k)
        if v:
            ip0 = v.split(",")[0].strip()
            if ip0:
                return ip0
    return fallback

ONBOARD_ROUTES = ("/api/health", "/api/user", "/api/key", "/api/status", "/api/report", "/api/inbox")

def ip_blocked(ip, uid, route=""):
    if uid is not None and is_owner(uid): return False
    if route in ONBOARD_ROUTES: return False
    with L:
        e = IPBANS.get(ip)
    if not e: return False
    if isinstance(e, dict):
        until = float(e.get("until") or 0); target = int(e.get("uid") or 0)
    else:
        until = float(e or 0); target = 0
    if until <= time.time(): return False
    if not target: return False
    if uid is None: return False
    return target == uid

def _old_ip_blocked(ip, uid):
    if uid is not None and is_owner(uid): return False
    with L:
        return IPBANS.get(ip, 0) > time.time()

def _admin_ok(ak):
    if ADMIN_KEY and ak == ADMIN_KEY: return True
    if OWNER_ID is None or not ak: return False
    with L:
        v = KEYS.get(ak)
        if v and v.get("id") == OWNER_ID: return True
        return BYID.get(OWNER_ID) == ak

def pubblocked(uid):
    if is_owner(uid): return False
    with L:
        return PUBBLOCK.get(uid, 0) > time.time()

def pub_block(uid, reason):
    if is_owner(uid): return
    with L:
        prev = PUBBLOCK.get(uid, 0)
        PUBBLOCK[uid] = time.time() + (7 if prev > time.time() else 1) * 86400
        save()

def _req_json(url, payload=None, timeout=4.0, tries=1):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"User-Agent": "Mozilla/5.0", "Accept": "application/json"}
    if payload is not None:
        headers["Content-Type"] = "application/json"
    last = None
    for _ in range(max(1, tries)):
        try:
            r = urllib.request.Request(url, data=data, headers=headers)
            with urllib.request.urlopen(r, timeout=timeout) as x:
                return json.loads(x.read().decode())
        except Exception as e:
            last = e
    raise last if last else RuntimeError("request failed")

def jreq(url, payload=None):
    return _req_json(url, payload)

NAME_CACHE = {}
FAIL_CACHE = {}

def _lookup_uid(q):
    lk = q.lower()
    c = NAME_CACHE.get(lk)
    if c and time.time() - c["t"] < 3600:
        return c["id"]
    f = FAIL_CACHE.get(lk)
    if f and time.time() - f < 120:
        return None
    uid = None
    try:
        d = _req_json("https://users.roblox.com/v1/usernames/users",
                      {"usernames": [q], "excludeBannedUsers": False}, timeout=4.0)
        arr = d.get("data") or []
        if arr:
            uid = int(arr[0]["id"])
    except Exception:
        pass
    if uid is None:
        try:
            d = _req_json("https://api.roblox.com/users/get-by-username?username=" + urllib.parse.quote(q), timeout=2.5)
            if d.get("Id"):
                uid = int(d["Id"])
        except Exception:
            pass
    if uid is None:
        FAIL_CACHE[lk] = time.time()
        return None
    NAME_CACHE[lk] = {"id": uid, "t": time.time()}
    return uid

def resolve(q):
    q = str(q or "").strip()
    if q.startswith("@"):
        q = q[1:].strip()
    if not q:
        return None
    if re.fullmatch(r"\d{1,12}", q):
        uid = int(q)
    else:
        uid = _lookup_uid(q)
        if not uid:
            return None
    c = UC.get(uid)
    if c and time.time() - c["t"] < 3600:
        return c
    name = str(uid)
    display = str(uid)
    try:
        u = _req_json("https://users.roblox.com/v1/users/%d" % uid, timeout=3.0)
        name = u.get("name") or name
        display = u.get("displayName") or name
    except Exception:
        pass
    icon = ""
    try:
        t = _req_json("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=%d&size=420x420&format=Png&isCircular=false" % uid, timeout=2.0)
        icon = (t.get("data") or [{}])[0].get("imageUrl") or ""
    except Exception:
        pass
    info = {"id": uid, "name": name, "display": display, "icon": icon, "t": time.time()}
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

def refresh_persist():
    own = _ghrepo()
    dbok = False
    if own:
        try:
            _ghreq("GET", "https://api.github.com/repos/%s/%s/contents/db.json" % (own, GH_REPO)); dbok = True
        except Exception:
            dbok = False
    with L:
        PERSIST.update({"t": time.time(), "token": bool(GIST_TOKEN), "repo": own, "db": dbok,
                        "keys": len(KEYS), "posts": len(SCRIPTS),
                        "saves": sum(len(v) for v in SAVES.values()),
                        "msgs": sum(len(v) for v in MSGS.values())})

def player_row(k, v):
    uid = v["id"]
    ss = SESSIONS.get(uid, {})
    hist = list(reversed(HIST.get(uid, [])[-8:]))
    msgs = list(reversed(MSGS.get(str(uid), [])[-10:]))
    rep = REP.get(k, {})
    return {
        "id": uid, "name": v.get("name", ""), "display": v.get("display", ""), "icon": v.get("icon", ""),
        "online": time.time() - SEEN.get(k, 0) < ONLINE,
        "last_seen": SEEN.get(k, 0), "created": v.get("created", 0),
        "last_report": rep.get("t", 0), "report_ok": bool(rep.get("ok")), "report_err": str(rep.get("err", ""))[:200],
        "posts": len([x for x in SCRIPTS if x.get("owner") == uid]),
        "saves": len(SAVES.get(str(uid), [])),
        "pub": PUBBLOCK.get(uid, 0),
        "ipban": IPBANS.get(ss.get("ip", ""), 0),
        "ip": ss.get("ip", ""), "ua": ss.get("ua", ""),
        "device": ss.get("device", ""), "model": ss.get("model", ""),
        "os": ss.get("os", ""), "browser": ss.get("browser", ""), "t": ss.get("t", 0),
        "geo": GEO_CACHE.get(ss.get("ip", ""), {}),
        "history": [{"ip": h.get("ip", ""), "ua": h.get("ua", ""), "device": h.get("device", ""),
                     "model": h.get("model", ""), "os": h.get("os", ""), "browser": h.get("browser", ""),
                     "t": h.get("t", 0), "geo": GEO_CACHE.get(h.get("ip", ""), {})} for h in hist],
        "msgs": [{"mid": m.get("mid", ""), "text": m.get("text", ""), "ts": m.get("ts", 0), "by": m.get("by", "owner")} for m in msgs]
    }

class H(BaseHTTPRequestHandler):
    server_version = ""
    sys_version = ""
    def send_response(self, code, message=None):
        self.send_response_only(code, message)
    def log_message(self, *a): pass
    def _j(self, obj, code=200):
        b = json.dumps(obj).encode(); self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def _file(self, path, ctype):
        try:
            with open(path, "rb") as f: b = f.read()
        except OSError:
            return self._j({"err": "not found"}, 404)
        self.send_response(200)
        self.send_header("Content-Type", ctype); self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 33 * 1024 * 1024: raise ValueError
        return json.loads(self.rfile.read(n).decode() or "{}")
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query); p = u.path
        ip = _client_ip(self.headers, self.client_address[0])
        ua = self.headers.get("User-Agent", "")
        LAST_HOST[0] = self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or LAST_HOST[0]
        if p.startswith("/api/") and p != "/api/health" and p != "/api/user" and not WARM[0]:
            return self._j({"err": "warming", "retry": True}, 503)
        if p.startswith("/api/"):
            kk = q.get("key", [""])[0]
            with L: vv = KEYS.get(kk)
            uid = vv["id"] if vv else None
            if uid is not None: touch(uid, ip, ua)
            if ip_blocked(ip, uid, p): return self._j({"err": "IP停止中"}, 403)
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
            raw = str(q.get("q", [""])[0]).strip().lstrip("@")
            if re.fullmatch(r"\d{1,12}", raw):
                uid = int(raw)
                c = UC.get(uid)
                if not c:
                    c = _fallback_profile(uid)
                    UC[uid] = c
                    threading.Thread(target=_enrich, args=(uid,), daemon=True).start()
                return self._j({"id": c["id"], "name": c["name"], "display": c["display"],
                                "icon": c.get("icon", ""), "partial": bool(c.get("partial"))})
            try:
                info = resolve(raw)
            except Exception:
                info = None
            if not info:
                return self._j({"err": "見つからない。ID(数字)で試して"}, 404)
            return self._j({"id": info["id"], "name": info["name"], "display": info["display"],
                            "icon": info.get("icon", ""), "partial": bool(info.get("partial"))})
        elif p == "/api/status":
            k = q.get("key", [""])[0]
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"err": "キーが違う"}, 404)
                now = time.time()
                resp = {
                    "id": v["id"], "name": v["name"], "display": v["display"], "icon": v["icon"],
                    "online": now - SEEN.get(k, 0) < ONLINE,
                    "owner": is_owner(v["id"]),
                    "ownerSet": OWNER_ID is not None,
                    "linked": bool(v.get("linked")),
                    "pubblocked": pubblocked(v["id"])
                }
            self._j(resp)
        elif p == "/api/poll":
            k = q.get("key", [""])[0]
            try: uid = int(q.get("id", ["0"])[0])
            except ValueError: return self._j({"err": "id不正"}, 400)
            now = time.time()
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"bad": True})
                # ID mismatch tolerated: key is the credential.
                SEEN[k] = now
                SEEN_UID[v["id"]] = now
                linked = bool(v.get("linked"))
                items = Q.get(k, [])
                codes = [c for t, c in items if linked or now - t < TTL]
                changed = False
                if not linked:
                    v["linked"] = True
                    changed = True
                if codes:
                    Q[k] = []
                    changed = True
                if changed:
                    save()
            self._j({"codes": codes})
        elif p == "/api/report":
            k = q.get("key", [""])[0]
            with L: r = REP.get(k)
            self._j(r or {"t": 0})
        elif p == "/api/inbox":
            k = q.get("key", [""])[0]
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            with L: msgs = MSGS.get(v["id"], [])
            self._j({"messages": msgs})
        elif p == "/api/scripts":
            k = q.get("key", [""])[0]
            with L:
                v = KEYS.get(k); uid = v["id"] if v else None
                out = [{"sid": s["sid"], "title": s["title"], "author": s["author"],
                        "mine": bool(uid is not None and s.get("owner") == uid),
                        "ts": s["ts"], "execs": s["execs"], "size": len(s["code"])} for s in reversed(SCRIPTS)]
            self._j({"scripts": out, "owner": is_owner(uid) if uid else False, "pubblocked": pubblocked(uid) if uid else False})
        elif p == "/api/script":
            sid = q.get("sid", [""])[0]
            with L: s = next((x for x in SCRIPTS if x["sid"] == sid), None)
            if not s: return self._j({"err": "無い"}, 404)
            self._j({"title": s["title"], "code": s["code"], "author": s["author"]})
        elif p == "/api/saved":
            k = q.get("key", [""])[0]
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            with L: lst = SAVES.get(str(v["id"]), [])
            self._j({"saves": lst})
        elif p == "/api/msgs":
            k = q.get("key", [""])[0]
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            with L: msgs = MSGS.get(str(v["id"]), [])
            self._j({"msgs": [{"mid": m.get("mid", ""), "text": m.get("text", ""), "ts": m.get("ts", 0), "by": m.get("by", "owner")} for m in reversed(msgs)]})
        elif p == "/api/admin":
            if not _admin_ok(q.get("key", [""])[0]): return self._j({"err": "オーナーのみ"}, 403)
            act = q.get("act", [""])[0]
            with L:
                if act == "players":
                    self._j({"players": [player_row(k, v) for k, v in KEYS.items()], "ipbans": IPBANS, "owner": OWNER_ID})
                elif act == "saves":
                    try: uid = int(q.get("id", ["0"])[0])
                    except ValueError: return self._j({"err": "id"}, 400)
                    self._j({"saves": SAVES.get(str(uid), [])})
                elif act == "msgs":
                    try: uid = int(q.get("id", ["0"])[0])
                    except ValueError: return self._j({"err": "id"}, 400)
                    self._j({"messages": MSGS.get(uid, [])})
                elif act == "pubblock": self._j({"pubblock": PUBBLOCK, "owner": OWNER_ID, "ipbans": IPBANS})
                elif act == "diag":
                    hist = {}
                    for uid0, ss in SESSIONS.items():
                        ip0 = ss.get("ip") or "?"
                        hist.setdefault(ip0, []).append(uid0)
                    self._j({"ipbans": IPBANS, "keys": len(KEYS), "sessions": len(SESSIONS),
                             "shared_ip": {k: len(v) for k, v in hist.items() if len(v) > 1},
                             "owner": OWNER_ID, "rl_buckets": len(RL),
                             "warm": WARM[0], "host": LAST_HOST[0],
                             "db_bytes": len(json.dumps(snapshot())),
                             "gh_cooldown": max(0, int(GH_COOLDOWN[0] - time.time()))})
                elif act == "persist": self._j(dict(PERSIST))
                elif act == "rejects": self._j({"rejects": REJECT_LOG[-50:]})
                elif act == "posts": self._j({"posts": [{"sid": s["sid"], "title": s["title"], "owner": s.get("owner")} for s in SCRIPTS]})
                elif act == "sync": save(); self._j({"ok": True})
                else: self._j({"keys": len(KEYS), "posts": len(SCRIPTS), "msgs": sum(len(v) for v in MSGS.values()), "owner": OWNER_ID})
        else: self._j({"err": "not found"}, 404)
    def do_POST(self):
        global OWNER_ID
        u = urllib.parse.urlparse(self.path); p = u.path; q = urllib.parse.parse_qs(u.query)
        ip = _client_ip(self.headers, self.client_address[0])
        ua = self.headers.get("User-Agent", "")
        if p == "/api/sendraw":
            k = q.get("key", [""])[0]
            with L: v = KEYS.get(k)
            uid = v["id"] if v else None
            if uid is not None: touch(uid, ip, ua)
            if ip_blocked(ip, uid, p): return self._j({"err": "IP停止中"}, 403)
            if not v: return self._j({"err": "キーが違う"}, 404)
            n = int(self.headers.get("Content-Length") or 0)
            if n > 33 * 1024 * 1024: return self._j({"err": "デカすぎ"}, 413)
            try: code = self.rfile.read(n).decode("utf-8", errors="replace")
            except Exception: return self._j({"err": "読込失敗"}, 400)
            if not code.strip(): return self._j({"err": "空"}, 400)
            if len(code) > MAXCODE: return self._j({"err": "デカすぎ"}, 413)
            now = time.time()
            with L:
                dq = [x for x in Q.get(k, []) if now - x[0] < TTL]
                if len(dq) >= MAXQ: return self._j({"err": "キュー満杯"}, 429)
                if sum(len(c) for _, c in dq) + len(code) > 35 * 1024 * 1024:
                    return self._j({"err": "キュー容量超過"}, 429)
                dq.append((now, code)); Q[k] = dq; save()
                on = now - SEEN.get(k, 0) < ONLINE
            return self._j({"ok": True, "online": on, "t": now})
        try: d = self._body()
        except Exception: return self._j({"err": "bad body"}, 400)
        if p.startswith("/api/") and p != "/api/health" and not WARM[0]:
            return self._j({"err": "warming", "retry": True}, 503)
        if p.startswith("/api/"):
            k0 = str(d.get("key") or "")
            with L: vv = KEYS.get(k0)
            uid0 = vv["id"] if vv else None
            if uid0 is not None: touch(uid0, ip, ua)
            if ip_blocked(ip, uid0, p): return self._j({"err": "IP停止中"}, 403)
        if p == "/api/admin":
            if not rate(ip, "admin", 120): return self._j({"err": "レート制限"}, 429)
            if not _admin_ok(str(d.get("key") or "")): return self._j({"err": "オーナーのみ"}, 403)
            act = str(d.get("act") or "")
            if act in ("unbanpub", "untimeout"):
                try: uid = int(d.get("id"))
                except (TypeError, ValueError): return self._j({"err": "id"}, 400)
                with L: PUBBLOCK.pop(uid, None); save()
                return self._j({"ok": True})
            if act == "clearpub":
                with L: PUBBLOCK.clear(); save()
                return self._j({"ok": True})
            if act == "ipban":
                ip0 = str(d.get("ip") or ""); hrs = float(d.get("hours") or 24)
                try: target = int(d.get("id") or 0)
                except (TypeError, ValueError): target = 0
                if not ip0: return self._j({"err": "ip無し"}, 400)
                if not target: return self._j({"err": "対象プレイヤーを選んでから実行"}, 400)
                if OWNER_ID is not None and target == OWNER_ID: return self._j({"err": "オーナーは対象外"}, 400)
                with L: IPBANS[ip0] = {"until": time.time() + hrs * 3600, "uid": target}; save()
                return self._j({"ok": True})
            if act == "unbanip":
                ip0 = str(d.get("ip") or "")
                with L: IPBANS.pop(ip0, None); save()
                return self._j({"ok": True})
            if act == "clearip":
                with L: IPBANS.clear(); save()
                return self._j({"ok": True})
            if act == "timeout":
                try: uid = int(d.get("id"))
                except (TypeError, ValueError): return self._j({"err": "id"}, 400)
                hrs = float(d.get("hours") or 24)
                with L: PUBBLOCK[uid] = time.time() + hrs * 3600; save()
                return self._j({"ok": True})
            if act == "revoke":
                try: uid = int(d.get("id"))
                except (TypeError, ValueError): return self._j({"err": "id"}, 400)
                with L:
                    k = BYID.get(uid)
                    if k: KEYS.pop(k, None); Q.pop(k, None); SEEN.pop(k, None); REP.pop(k, None)
                    BYID.pop(uid, None); SAVES.pop(str(uid), None); MSGS.pop(str(uid), None); save()
                return self._j({"ok": True})
            if act == "delposts":
                try: uid = int(d.get("id"))
                except (TypeError, ValueError): return self._j({"err": "id"}, 400)
                with L:
                    SCRIPTS[:] = [x for x in SCRIPTS if x.get("owner") != uid]; save()
                return self._j({"ok": True})
            if act == "delsaves":
                try: uid = int(d.get("id"))
                except (TypeError, ValueError): return self._j({"err": "id"}, 400)
                with L: SAVES.pop(str(uid), None); save()
                return self._j({"ok": True})
            if act == "sendmsg":
                try: uid = int(d.get("id"))
                except (TypeError, ValueError): return self._j({"err": "id"}, 400)
                text = str(d.get("text") or "").strip()
                if not text or len(text) > 1000: return self._j({"err": "テキスト不正（1〜1000文字）"}, 400)
                with L:
                    lst = MSGS.setdefault(str(uid), [])
                    if len(lst) >= 50: lst.pop(0)
                    mid = secrets.token_hex(4)
                    lst.append({"mid": mid, "text": text, "ts": time.time(), "by": "owner"})
                    save()
                return self._j({"ok": True, "mid": mid})
            if act == "delmsg":
                try: uid = int(d.get("id"))
                except (TypeError, ValueError): return self._j({"err": "id"}, 400)
                mid = str(d.get("mid") or "")
                with L:
                    lst = MSGS.get(str(uid), [])
                    new = [m for m in lst if m.get("mid") != mid]
                    if len(new) == len(lst): return self._j({"err": "無い"}, 404)
                    if new: MSGS[str(uid)] = new
                    else: MSGS.pop(str(uid), None)
                    save()
                return self._j({"ok": True})
            if act == "clearmsgs":
                try: uid = int(d.get("id"))
                except (TypeError, ValueError): return self._j({"err": "id"}, 400)
                with L:
                    MSGS.pop(uid, None); save()
                return self._j({"ok": True})
            return self._j({"err": "act"}, 400)
        if p == "/api/owner":
            if not rate(ip, "owner", 30): return self._j({"err": "レート制限"}, 429)
            if OWNER_ID is not None: return self._j({"err": "オーナー設定済み（変更不可）"}, 403)
            if not ADMIN_KEY: return self._j({"err": "管理コード未設定"}, 403)
            if str(d.get("admin") or "") != ADMIN_KEY: return self._j({"err": "管理コードが違う"}, 403)
            with L: v = KEYS.get(str(d.get("key") or ""))
            if not v: return self._j({"err": "キーが違う"}, 404)
            with L: OWNER_ID = v["id"]; save()
            globals()["ADMIN_KEY"] = ""
            os.environ.pop("ADMIN_KEY", None)
            return self._j({"ok": True, "owner": OWNER_ID})
        if p == "/api/key":
            if not rate(ip, "key", 120): return self._j({"err": "レート制限"}, 429)
            try: uid = int(d.get("id"))
            except (TypeError, ValueError): return self._j({"err": "id不正"}, 400)
            if not 0 < uid < 10**12: return self._j({"err": "id不正"}, 400)
            with L: oldk = BYID.get(uid)
            provided = str(d.get("key") or "")
            regen = bool(d.get("regen"))
            admin_ok = bool(ADMIN_KEY) and str(d.get("admin") or "") == ADMIN_KEY
            if OWNER_ID is not None and uid == OWNER_ID and oldk and provided != oldk and not admin_ok:
                return self._j({"err": "オーナーは現在のキーか管理コードが必要"}, 403)
            if admin_ok: regen = True
            if oldk and provided != oldk:
                if not rate("uid:%d" % uid, "rotate", 3):
                    return self._j({"err": "再発行が多すぎ。1時間後に試して"}, 429)
                regen = True
            try: info = resolve(str(uid))
            except Exception: info = None
            if not info: return self._j({"err": "ユーザー取得失敗"}, 502)
            with L:
                old = BYID.get(uid)
                if old and not regen: k = old
                else:
                    k = new_key()
                    KEYS[k] = {"id": uid, "name": info["name"], "display": info["display"], "icon": info["icon"], "created": time.time()}
                    BYID[uid] = k; save()
            self._j({"key": k, "id": uid, "name": info["name"], "display": info["display"], "icon": info["icon"]})
        elif p == "/api/info":
            k = str(d.get("key") or "")
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            try: uid = int(d.get("id") or 0)
            except (TypeError, ValueError): uid = 0
            # ID mismatch tolerated: key is the credential.
            now = time.time()
            with L:
                SEEN[k] = now
                SEEN_UID[v["id"]] = now
                v["linked"] = True
                ss = SESSIONS.setdefault(v["id"], {})
                for f in ("name", "display", "place", "job", "gameid", "locale", "character", "executor", "viewport", "touch", "keyboard"):
                    val = d.get(f)
                    if val is not None:
                        ss[f] = str(val)[:160]
                ss["info_t"] = now
            self._j({"ok": True})
        elif p == "/api/inbox/delete":
            k = str(d.get("key") or ""); mid = str(d.get("mid") or "")
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            uid = v["id"]
            with L:
                lst = MSGS.get(uid, [])
                MSGS[uid] = [m for m in lst if m.get("mid") != mid]
                if not MSGS[uid]: MSGS.pop(uid, None)
                save()
            self._j({"ok": True})
        elif p == "/api/send":
            if not rate(ip, "send", 120): return self._j({"err": "レート制限"}, 429)
            k = str(d.get("key") or ""); code = d.get("code") or ""
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
            if len(code) > MAXCODE: return self._j({"err": "デカすぎ"}, 413)
            now = time.time()
            with L:
                dq = [x for x in Q.get(k, []) if now - x[0] < TTL]
                if len(dq) >= MAXQ: return self._j({"err": "キュー満杯"}, 429)
                if sum(len(c) for _, c in dq) + len(code) > 35 * 1024 * 1024:
                    return self._j({"err": "キュー容量超過"}, 429)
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
            if not rate(ip, "post", 30): return self._j({"err": "レート制限"}, 429)
            k = str(d.get("key") or "")
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "先にリンクしろ"}, 401)
            uid = v["id"]
            if pubblocked(uid): return self._j({"err": "公開利用停止中（規約違反）。個人タブは使えます", "pubblocked": True}, 403)
            title = str(d.get("title") or "").strip(); code = d.get("code") or ""
            name = str(d.get("name") or "").strip()
            if not title or len(title) > 60: return self._j({"err": "タイトル不正"}, 400)
            if len(name) > 20: return self._j({"err": "名前長すぎ（20文字まで）"}, 400)
            if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
            if len(code) > MAXPUB: return self._j({"err": "公開は3MBまで"}, 413)
            author = name or "匿名"
            if not is_owner(uid):
                flag, reason, sev = moderate(title, author, code)
                if flag and reason == "spam" and lua_coherence(code):
                    if ai_verdict(title, author, code) == "OK":
                        flag = False
                if flag:
                    REJECT_LOG.append({"ts": time.time(), "uid": uid, "title": title, "reason": reason, "sev": sev})
                    del REJECT_LOG[:-100]
                    if sev == "block":
                        pub_block(uid, reason)
                        return self._j({"err": "公開利用停止: 規約違反 (" + reason + ")", "pubblocked": True}, 403)
                    return self._j({"err": "投稿拒否: 規約違反 (" + reason + ")"}, 400)
                h = hashlib.sha1(code.encode()).hexdigest()
                with L:
                    same = [s for s in SCRIPTS if hashlib.sha1(s["code"].encode()).hexdigest() == h]
                    dup = len([s for s in same if s.get("owner") == uid]) >= 1
                if dup:
                    return self._j({"err": "投稿拒否: 同じコードは既に投稿済み"}, 400)
            with L:
                sid = secrets.token_hex(4)
                SCRIPTS.append({"sid": sid, "title": title, "author": author, "owner": uid, "code": code, "ts": time.time(), "execs": 0})
                del SCRIPTS[:-MAXSCRIPTS]; save()
            self._j({"ok": True, "sid": sid})
        elif p == "/api/delete":
            if not rate(ip, "delete", 120): return self._j({"err": "レート制限"}, 429)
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
            k = str(d.get("key") or "")
            with L: v = KEYS.get(k)
            if not v or not is_owner(v["id"]): return self._j({"err": "オーナーのみ"}, 403)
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
                if len(code) > MAXPUB: return self._j({"err": "公開は3MBまで"}, 413)
                s["code"] = code
            s["title"] = title; s["author"] = author
            with L: save()
            self._j({"ok": True})
        elif p == "/api/exec":
            if not rate(ip, "send", 120): return self._j({"err": "レート制限"}, 429)
            sid = str(d.get("sid") or ""); k = str(d.get("key") or "")
            now = time.time()
            with L:
                v = KEYS.get(k)
                if not v: return self._j({"err": "キーが違う"}, 404)
                if pubblocked(v["id"]): return self._j({"err": "公開利用停止中", "pubblocked": True}, 403)
                s = next((x for x in SCRIPTS if x["sid"] == sid), None)
                if not s: return self._j({"err": "スクリプトが無い"}, 404)
                dq = [x for x in Q.get(k, []) if now - x[0] < TTL]
                if len(dq) >= MAXQ: return self._j({"err": "キュー満杯"}, 429)
                dq.append((now, s["code"])); Q[k] = dq; s["execs"] += 1; save()
                on = now - SEEN.get(k, 0) < ONLINE
            self._j({"ok": True, "online": on, "t": now})
        elif p == "/api/msgs/delete":
            k = str(d.get("key") or ""); mid = str(d.get("mid") or "")
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            uid = str(v["id"])
            with L:
                lst = MSGS.get(uid, [])
                new = [m for m in lst if m.get("mid") != mid]
                if len(new) == len(lst): return self._j({"err": "無い"}, 404)
                if new: MSGS[uid] = new
                else: MSGS.pop(uid, None)
                save()
            self._j({"ok": True})
        elif p in ("/api/saved", "/api/saved/update", "/api/saved/delete"):
            if not rate(ip, "save", 180): return self._j({"err": "レート制限"}, 429)
            k = str(d.get("key") or "")
            with L: v = KEYS.get(k)
            if not v: return self._j({"err": "キーが違う"}, 404)
            uk = str(v["id"])
            if p == "/api/saved":
                name = str(d.get("name") or "").strip(); code = d.get("code") or ""
                if not name or len(name) > 40: return self._j({"err": "名前不正（40文字まで）"}, 400)
                if not isinstance(code, str) or not code.strip(): return self._j({"err": "空"}, 400)
                if len(code) > MAXSAVE: return self._j({"err": "セーブは3MBまで"}, 413)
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
                if len(code) > MAXSAVE: return self._j({"err": "セーブは3MBまで"}, 413)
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
    global OWNER_ID
    last = 0
    lastflush = 0
    lastping = 0
    while True:
        time.sleep(2)
        try:
            now = time.time()
            if LAST_HOST[0] and now - lastping > 600:
                lastping = now
                h0 = LAST_HOST[0]
                u0 = ("http://" if h0.startswith(("127.", "localhost")) else "https://") + h0 + "/api/health"
                try:
                    urllib.request.urlopen(urllib.request.Request(u0, headers={"User-Agent": "Mozilla/5.0"}), timeout=10).read()
                except Exception:
                    pass
            if DIRTY[0] and now - lastflush > 20:
                DIRTY[0] = False
                lastflush = now
                with L: data = snapshot()
                db_save(data)
            if now - last > 30:
                last = now
                with L:
                    for k in list(IPBANS.keys()):
                        e = IPBANS[k]
                        if not isinstance(e, dict) or not int(e.get("uid") or 0):
                            IPBANS.pop(k, None); continue
                        if float(e.get("until") or 0) <= now: IPBANS.pop(k, None)
                if NEED_RESTORE[0]:
                    NEED_RESTORE[0] = False
                    g = db_load()
                    if g:
                        with L:
                            for k, v in (g.get("keys", {}) or {}).items():
                                KEYS.setdefault(k, v)
                            BYID.clear(); BYID.update({v["id"]: k for k, v in KEYS.items()})
                            for uid, lst in (g.get("saves", {}) or {}).items():
                                SAVES.setdefault(str(uid), lst)
                            for uid, lst in (g.get("msgs", {}) or {}).items():
                                MSGS.setdefault(str(uid), lst)
                            for k, v in (g.get("pubblock", {}) or {}).items():
                                try: PUBBLOCK.setdefault(int(k), float(v))
                                except Exception: pass
                            for k, v in (g.get("ipbans", {}) or {}).items():
                                IPBANS.setdefault(str(k), float(v))
                            existing = {s.get("sid") for s in SCRIPTS}
                            for s in (g.get("scripts", []) or []):
                                if s.get("sid") not in existing:
                                    SCRIPTS.append(s); existing.add(s.get("sid"))
                            if OWNER_ID is None: OWNER_ID = g.get("owner")
                            save()
                WARM[0] = True
                refresh_persist()
                with L:
                    ips = list({ss.get("ip") for ss in SESSIONS.values() if ss.get("ip") and ss["ip"] not in GEO_CACHE})
                for ip0 in ips[:20]:
                    geo(ip0)
                with L:
                    bad = []
                    for sc0 in SCRIPTS:
                        if is_owner(sc0.get("owner")): continue
                        f0, r0, sv0 = moderate(sc0["title"], sc0["author"], sc0["code"])
                        if f0: bad.append((sc0, sv0))
                    for s, sv in bad:
                        SCRIPTS.remove(s)
                        o = s.get("owner")
                        if o and sv == "block":
                            prev = PUBBLOCK.get(o, 0)
                            PUBBLOCK[o] = now + (7 if prev > now else 1) * 86400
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
                                if o: PUBBLOCK[o] = now + 86400
                            bad = bad or ss
                    if bad: save()
        except Exception:
            pass

def main():
    try: load()
    except Exception: pass
    threading.Thread(target=watchdog, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", PORT), H).serve_forever()

if __name__ == "__main__":
    main()
