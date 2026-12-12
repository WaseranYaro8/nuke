#!/usr/bin/env python3
import json, os, re, secrets, threading, time, urllib.parse, urllib.request, hashlib, base64, gzip, hmac, socket, ipaddress, concurrent.futures
from collections import Counter, defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "8790"))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
WWW = os.path.join(BASE_DIR, "www")
DB = os.path.join("/opt/data", "db.json") if os.path.isdir("/opt/data") else os.path.join(BASE_DIR, "db.json")

TTL, ONLINE = 120, 20
MAXQ, MAXCODE, MAXPUB, MAXSCRIPTS, MAXSAVES, MAXSAVE = 8, 31457280, 3145728, 1000, 60, 3145728
L = threading.RLock()
KEYS, BYID, SCRIPTS, SAVES, PUBBLOCK, IPBANS = {}, {}, [], {}, {}, {}
Q, SEEN, SEEN_UID, REP, UC, RL = {}, {}, {}, {}, {}, {}
SESSIONS, GEO_CACHE, REJECT_LOG, MSGS = {}, {}, [], {}
OWNER_ID = None
NEED_RESTORE=[False]; DIRTY=[False]; WARM=[False]; LAST_HOST=[""]; GH_COOLDOWN=[0.0]; RESTORED=[False]
PERSIST={"t":0}; STATIC={}; CONN=[0]; ABUSE={}; OFAIL={}; OWNER_TOKENS={}
GIST_TOKEN=os.environ.get("GITHUB_TOKEN","")
ADMIN_KEY=os.environ.get("ADMIN_KEY","")
OWNER_ENV=os.environ.get("OWNER_ID","")
GH_OWNER=None; GH_SHA=None; GH_BRANCH=None; GH_REPO="nuke-db"
NAME_CACHE={}; FAIL_CACHE={}; MEDIA={}
INSPECT_CACHE={}; INSPECT_SEM=threading.Semaphore(12)
ONBOARD=("/api/health","/api/user","/api/key","/api/status","/api/report","/api/inbox","/api/oauth")

OWNER_UID = int(os.environ.get("OWNER_UID", "4065867585"))
OWNER_SALT = bytes.fromhex("7c1f9a2e4b8d6053a1c2e7f09b3d5a68")
OWNER_HASH = bytes.fromhex("97ea63f1006acd6211b1e76bdd7fffa6cd12dde4f016a0488c90663352cd1750")
OWNER_PASS_ENV = os.environ.get("OWNER_PASS", "")
OPASS = {}
OTOK_TTL = 30*86400
BUILD = str(int(time.time()))

LUA = r"""
local BASE = "__BASE__"
local key = (getgenv and getgenv().NukeKey) or NukeKey
if type(key) ~= "string" or key == "" then return end
local Players = game:GetService("Players")
local Http = game:GetService("HttpService")
local lp = Players.LocalPlayer
local uid = lp.UserId or 0
local req = (syn and syn.request) or (http and http.request) or http_request or request or (fluxus and fluxus.request) or (arceusx and arceusx.request)
local function get(p)
    local url = BASE .. p
    if req then
        local ok, r = pcall(req, {Url = url, Method = "GET", Headers = {["ngrok-skip-browser-warning"] = "true", ["serveo-skip-browser-warning"] = "true"}})
        if ok and r then
            local sc = r.StatusCode or r.status_code
            if sc == 403 or sc == 404 then return {bad = true} end
            if sc == 200 then
                local ok2, d = pcall(Http.JSONDecode, Http, r.Body)
                if ok2 then return d end
            end
        end
    end
    local ok, body = pcall(game.HttpGet, game, url)
    if ok and type(body) == "string" then
        local ok2, d = pcall(Http.JSONDecode, Http, body)
        if ok2 then return d end
    end
end
local function post(p, t)
    local url, body = BASE .. p, Http:JSONEncode(t)
    if req then
        pcall(req, {Url = url, Method = "POST", Headers = {["Content-Type"] = "application/json", ["ngrok-skip-browser-warning"] = "true", ["serveo-skip-browser-warning"] = "true"}, Body = body})
    else
        pcall(function() Http:PostAsync(url, body, Enum.HttpContentType.ApplicationJson) end)
    end
end
local qot = queue_on_teleport or (syn and syn.queue_on_teleport)
if qot then
    pcall(qot, ('getgenv().NukeKey = "%s" loadstring(game:HttpGet("%s/client.lua"))()'):format(key, BASE))
end
task.spawn(function()
    while true do
        local d = get("/api/poll?key=" .. Http:UrlEncode(key) .. "&id=" .. uid)
        if d and d.bad then return end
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

def owner_pass_ok(p):
    p = str(p or "")
    if not p: return False
    try:
        if OPASS.get("h") and OPASS.get("s"):
            it = int(OPASS.get("i") or 200000)
            dk = hashlib.pbkdf2_hmac("sha256", p.encode(), bytes.fromhex(OPASS["s"]), it)
            return hmac.compare_digest(dk.hex(), str(OPASS["h"]))
        if OWNER_PASS_ENV:
            return hmac.compare_digest(p, OWNER_PASS_ENV)
        return hmac.compare_digest(hashlib.pbkdf2_hmac("sha256", p.encode(), OWNER_SALT, 200000), OWNER_HASH)
    except Exception:
        return False

def set_owner_pass(new):
    salt = os.urandom(16)
    it = 200000
    dk = hashlib.pbkdf2_hmac("sha256", str(new).encode(), salt, it)
    with L:
        OPASS.clear()
        OPASS.update({"s": salt.hex(), "h": dk.hex(), "i": it, "t": time.time()})
        OWNER_TOKENS.clear()
        save()
    flush_local()
    with L:
        data = snapshot()
    threading.Thread(target=db_save, args=(data,), daemon=True).start()
    return otok_new()

def otok_new():
    t = secrets.token_urlsafe(24)
    with L:
        now = time.time()
        for k in [k for k, v in OWNER_TOKENS.items() if v < now]: OWNER_TOKENS.pop(k, None)
        OWNER_TOKENS[t] = now + OTOK_TTL
    return t

def otok_ok(t):
    if not t: return False
    with L:
        e = OWNER_TOKENS.get(str(t))
        if not e or e <= time.time(): return False
        if e - time.time() < 7*86400:
            OWNER_TOKENS[str(t)] = time.time() + OTOK_TTL
            save()
        return True

def _ghreq(method, url, payload=None, timeout=15):
    data = json.dumps(payload).encode() if payload is not None else None
    r = urllib.request.Request(url, data=data, method=method,
        headers={"User-Agent":"Mozilla/5.0","Authorization":"token "+GIST_TOKEN,
                 "Content-Type":"application/json","Accept":"application/vnd.github+json"})
    with urllib.request.urlopen(r, timeout=timeout) as x:
        return json.loads(x.read().decode())

def _ghrepo():
    global GH_OWNER
    if not GIST_TOKEN: return None
    if GH_OWNER: return GH_OWNER
    try: GH_OWNER = _ghreq("GET","https://api.github.com/user")["login"]
    except Exception: return None
    try: _ghreq("GET","https://api.github.com/repos/%s/%s"%(GH_OWNER,GH_REPO))
    except Exception:
        try: _ghreq("POST","https://api.github.com/user/repos",{"name":GH_REPO,"private":True,"auto_init":True})
        except Exception: return None
    return GH_OWNER

def _gh_branch(own):
    global GH_BRANCH
    if GH_BRANCH: return GH_BRANCH
    try: GH_BRANCH=_ghreq("GET","https://api.github.com/repos/%s/%s"%(own,GH_REPO)).get("default_branch") or "main"
    except Exception: GH_BRANCH="main"
    return GH_BRANCH

def _gh_git_save(data):
    own=_ghrepo()
    if not own: return False
    br=_gh_branch(own); payload=json.dumps(data)
    for _ in range(2):
        try:
            ref=_ghreq("GET","https://api.github.com/repos/%s/%s/git/ref/heads/%s"%(own,GH_REPO,br))
            commit=ref["object"]["sha"]
            tree=_ghreq("GET","https://api.github.com/repos/%s/%s/git/commits/%s"%(own,GH_REPO,commit))["tree"]["sha"]
            blob=_ghreq("POST","https://api.github.com/repos/%s/%s/git/blobs"%(own,GH_REPO),
                        {"content":base64.b64encode(payload.encode()).decode(),"encoding":"base64"},30)["sha"]
            nt=_ghreq("POST","https://api.github.com/repos/%s/%s/git/trees"%(own,GH_REPO),
                      {"base_tree":tree,"tree":[{"path":"db.json","mode":"100644","type":"blob","sha":blob}]},30)["sha"]
            nc=_ghreq("POST","https://api.github.com/repos/%s/%s/git/commits"%(own,GH_REPO),
                      {"message":"nuke db","tree":nt,"parents":[commit]},30)["sha"]
            _ghreq("PATCH","https://api.github.com/repos/%s/%s/git/refs/heads/%s"%(own,GH_REPO,br),{"sha":nc},30)
            return True
        except Exception:
            time.sleep(1)
    return False

def _db_load_base():
    global GH_SHA
    own=_ghrepo()
    if not own: return None
    try:
        f=_ghreq("GET","https://api.github.com/repos/%s/%s/contents/db.json"%(own,GH_REPO),None,20)
        GH_SHA=f.get("sha")
        if f.get("content"): return json.loads(base64.b64decode(f["content"]).decode())
        br=_gh_branch(own)
        ref=_ghreq("GET","https://api.github.com/repos/%s/%s/git/ref/heads/%s"%(own,GH_REPO,br))
        c=_ghreq("GET","https://api.github.com/repos/%s/%s/git/commits/%s"%(own,GH_REPO,ref["object"]["sha"]))
        tr=_ghreq("GET","https://api.github.com/repos/%s/%s/git/trees/%s?recursive=1"%(own,GH_REPO,c["tree"]["sha"]))
        sha=next((e["sha"] for e in tr.get("tree",[]) if e.get("path")=="db.json"),None)
        if sha:
            r=urllib.request.Request("https://api.github.com/repos/%s/%s/git/blobs/%s"%(own,GH_REPO,sha),
                headers={"User-Agent":"Mozilla/5.0","Authorization":"token "+GIST_TOKEN,"Accept":"application/vnd.github.raw+json"})
            with urllib.request.urlopen(r,timeout=30) as x: return json.loads(x.read().decode())
    except Exception:
        return None
    return None

def db_load():
    g=_db_load_base()
    if isinstance(g,dict):
        with L:
            for k,v in (g.get("obf") or {}).items(): OBF.setdefault(str(k),v)
            for k,v in (g.get("obf_vh") or {}).items(): OBF_VH.setdefault(str(k),str(v))
            for k,v in (g.get("obf_pub") or {}).items(): OBF_PUB.setdefault(str(k),v)
            for k,v in (g.get("otok") or {}).items():
                try:
                    if float(v)>time.time(): OWNER_TOKENS.setdefault(str(k),float(v))
                except Exception: pass
    return g

def db_save(data):
    global GH_SHA
    if not (data.get("keys") or data.get("scripts") or data.get("saves")): return
    if time.time()<GH_COOLDOWN[0]: return
    payload=json.dumps(data)
    if len(payload)>20*1024*1024: return
    own=_ghrepo()
    if not own: return
    if len(payload)>=900000:
        if _gh_git_save(data): return
    url="https://api.github.com/repos/%s/%s/contents/db.json"%(own,GH_REPO)
    body={"message":"nuke db","content":base64.b64encode(payload.encode()).decode()}
    if GH_SHA: body["sha"]=GH_SHA
    try: GH_SHA=_ghreq("PUT",url,body,30)["content"]["sha"]
    except Exception:
        try:
            body["sha"]=_ghreq("GET",url,None,20).get("sha")
            GH_SHA=_ghreq("PUT",url,body,30)["content"]["sha"]
        except Exception:
            GH_SHA=None; GH_COOLDOWN[0]=time.time()+60

OBF={}; OBF_VH={}; OBF_PUB={}
OBF_MAX=10485760; OBF_ITEMS=12; OBF_TOTAL=67108864
OBF_QUOTA=120
NUKE_VER="v53"

def pub_dir():
    d=os.path.join(os.path.dirname(DB),"pub")
    os.makedirs(d,exist_ok=True)
    return d

OBF_SESS={}
def _kb_hex(h):
    h=re.sub(r"[^0-9a-f]","",str(h or "").lower())
    if len(h)!=32: return None
    return [int(h[i:i+2],16) for i in range(0,32,2)]
def _sched_py(kb):
    K1=[(kb[i%16]+i*7+13)%256 for i in range(256)]
    K2=[(kb[(i*5+3)%16]*3+i*11+29)%256 for i in range(256)]
    IV=(sum(kb)*7+11)%256
    M=2147483647; s=1
    for x in kb: s=(s*31+x)%M
    s=1+s%(M-1)
    pl=[c for c in range(33,127) if c not in (34,92)]
    for i in range(len(pl)-1,0,-1):
        s=(s*48271)%M; j=s%(i+1); pl[i],pl[j]=pl[j],pl[i]
    return K1,K2,IV,"".join(chr(c) for c in pl[:85])
def _wrap_py(data,keyhex):
    kb=_kb_hex(keyhex)
    if kb is None: return None
    K1,K2,IV,al=_sched_py(kb)
    out=bytearray(); prev=IV
    for i,pv in enumerate(data):
        c=((((pv+K1[i%256])&255)^K2[i%256])^prev)&255
        out.append(c); prev=c
    res=[]
    for i in range(0,len(out),4):
        ch=out[i:i+4]; rem=len(ch); v=0
        for k in range(4): v=v*256+(ch[k] if k<rem else 0)
        d=[0]*5
        for k in range(4,-1,-1): d[k]=v%85; v//=85
        res.append("".join(al[d[k]] for k in range(rem+1)))
    return "".join(res)
LUA_DEC=r"""
local function DEC(enc,key)
local SB,SC,TC,FL=string.byte,string.char,table.concat,math.floor
local function HX(c) if c>=48 and c<=57 then return c-48 elseif c>=97 and c<=102 then return c-87 elseif c>=65 and c<=70 then return c-55 else return -1 end end
local kd=string.gsub(tostring(key or ""),"-","")
if #kd~=32 then return nil end
local kb={}
for i=1,32,2 do local x,y=HX(SB(kd,i)),HX(SB(kd,i+1)) if x<0 or y<0 then return nil end kb[#kb+1]=x*16+y end
local K1={} for i=0,255 do K1[i+1]=(kb[(i%16)+1]+i*7+13)%256 end
local K2={} for i=0,255 do K2[i+1]=(kb[((i*5+3)%16)+1]*3+i*11+29)%256 end
local sm=0 for i=1,16 do sm=sm+kb[i] end
local IV=(sm*7+11)%256
local MM=2147483647
local s=1 for i=1,16 do s=(s*31+kb[i])%MM end s=1+s%(MM-1)
local pl={} for c=33,126 do if c~=34 and c~=92 then pl[#pl+1]=c end end
for i=#pl-1,1,-1 do s=(s*48271)%MM local j=s%(i+1) local t=pl[i+1] pl[i+1]=pl[j+1] pl[j+1]=t end
local rv={} for i=1,85 do rv[pl[i]]=i-1 end
local XM={}
local function BX(a,b) if bit32 and bit32.bxor then return bit32.bxor(a,b) end
local m=XM[a] if not m then m={} XM[a]=m end local v=m[b] if v then return v end
local x,y,s2,p=a,b,0,1 for _=1,8 do local u=x%2 local w=y%2 if u~=w then s2=s2+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end m[b]=s2 return s2 end
local raw={} local n=#enc local i=1
while i<=n do
local rem=n-i+1 local take=rem<5 and rem or 5 local v=0
for k=0,4 do local ix if k<take then ix=rv[SB(enc,i+k)] or 0 else ix=84 end v=v*85+ix end
i=i+take local cnt=take<5 and (take-1) or 4
if cnt>=1 then raw[#raw+1]=FL(v/16777216)%256 end
if cnt>=2 then raw[#raw+1]=FL(v/65536)%256 end
if cnt>=3 then raw[#raw+1]=FL(v/256)%256 end
if cnt>=4 then raw[#raw+1]=v%256 end
end
local out={} local prev=IV
for k=1,#raw do local c=raw[k] out[#out+1]=SC((BX(BX(c,prev),K2[((k-1)%256)+1])-K1[((k-1)%256)+1])%256) prev=c end
return TC(out) end
"""
def _loader_lua(pid,host,sch):
    import random as _r
    def nid():
        return _r.choice("abcdefghijklmnopqrstuvwxyz")+"".join(_r.choice("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_") for _ in range(8))
    def LIT(t):
        return "STR({"+",".join(str(x) for x in t.encode("utf-8"))+"})"
    KICK="pcall(function() game:GetService("+LIT("Players")+").LocalPlayer:Kick("+LIT("Key is missing or invalid.")+") end) "
    V=[nid() for _ in range(14)]
    A,B,C,D,E,F,G,H,I,J,K,LD,STR_,OK=V
    o=[]
    o.append("--- UGeT NUKE Obfuscation")
    o.append("local function "+STR_+"(t) local o={} for i=1,#t do o[i]=string.char(t[i]) end return table.concat(o) end")
    o.append(LUA_DEC)
    o.append("do local ok=pcall(function() local dt=game:GetService("+LIT("RunService")+").Heartbeat:Wait() if type(dt)~="+LIT("number")+" then error(1) end local f=Instance.new("+LIT("Folder")+") if typeof(f)~="+LIT("Instance")+" then error(1) end f:Destroy() end) if not ok then return end end")
    o.append("local "+A+"="+LIT(sch+"://"+host))
    o.append("local "+B+"="+LIT(pid))
    o.append("local "+C+"=(function() local ok,t if getgenv then ok,t=pcall(getgenv) if ok and type(t)=="+LIT("table")+" then return t end end if getfenv then ok,t=pcall(getfenv) if ok and type(t)=="+LIT("table")+" then return t end end if type(_ENV)=="+LIT("table")+" then return _ENV end return _G end)()")
    o.append("local "+D+"=tostring("+C+"["+LIT("SCRIPT_KEY")+"] or "+LIT("")+")")
    o.append("local "+E+"="+LIT(""))
    o.append("do local ok,H=pcall(function() return (gethwid and gethwid()) or (get_hwid and get_hwid()) or game:GetService("+LIT("RbxAnalyticsService")+"):GetClientId() end)")
    o.append("if ok and H then "+E+"=tostring(H):gsub("+LIT("[^%w%-_]")+","+LIT("")+") end end")
    o.append("local "+F+"="+LIT(""))
    o.append("for i=1,16 do "+F+"="+F+"..string.format("+LIT("%02x")+",math.random(0,255)) end")
    o.append("local "+G+"="+LIT(""))
    o.append("do local ok,r=pcall(function() return game:HttpGet("+A+".."+LIT("/api/obf/session?pid=")+".."+B+".."+LIT("&k=")+".."+D+".."+LIT("&h=")+".."+E+".."+LIT("&n=")+".."+F+") end)")
    o.append("if ok and type(r)=="+LIT("string")+" then "+G+"=r:gsub("+LIT("%s")+","+LIT("")+") end end")
    o.append("if "+G+"=="+LIT("")+" or "+G+"=="+LIT("deny")+" then "+KICK+"return end")
    o.append("local "+H+","+I+"="+G+":match("+LIT("^(%w+)%.(%w+)$")+")")
    o.append("if not "+H+" then return end")
    o.append("local "+J+"="+LIT(""))
    o.append("do local ok,r=pcall(function() return game:HttpGet("+A+".."+LIT("/api/obf/payload?sid=")+".."+H+".."+LIT("&h=")+".."+E+") end)")
    o.append("if ok and type(r)=="+LIT("string")+" then "+J+"=r end end")
    o.append("local "+K+"=DEC("+J+","+I+")")
    o.append("if not "+K+" then "+KICK+"return end")
    o.append("local "+LD+"=(loadstring or load)")
    o.append("if not "+LD+" then return end")
    o.append("local ok,fn=pcall("+LD+","+K+")")
    o.append(K+"=nil "+J+"=nil")
    o.append("if not ok or type(fn)~="+LIT("function")+" then return end")
    o.append("return fn()")
    o.append("--- UGeT NUKE Obfuscation")
    return ("\n".join(o)+"\n").encode("utf-8")


# ===== UGeT GET DEFENSE (traps + layers) =====
DEF_BAN={}
DEF_SUS={}
DEF_ST={}
DEF_HONEY={"/api/obf/raw","/api/obf/source","/api/obf/dump","/api/obf/src","/source","/raw","/src","/.env","/backup.sql","/api/script/source"}
DEF_BOTUA=re.compile(r"python-requests|urllib|curl|wget|Go-http-client|node-fetch|axios|okhttp|java|libwww|scrapy|httpx|aiohttp|postman|insomnia|headless|phantom|puppeteer|selenium",re.I)
DEF_EXECUA=re.compile(r"Roblox|WinInet|Delta|Hydra|Codex|Wave|Solara|Xeno|Swift|Krnl|Fluxus|Arceus|Synapse|Ronin|Macsploit|Hydrogen|Cryptic|Vega|Electron|AWP|Trigon|Nezur|Volcano|Seliware|Bunni|Potassium|JJsploit|WeAreDevs",re.I)
DEF_BROWSER_HDR=["Accept-Language","Sec-Fetch-Mode","Sec-Fetch-Site","Sec-Fetch-Dest","Sec-Ch-Ua","Sec-Ch-Ua-Mobile","Sec-Ch-Ua-Platform","Upgrade-Insecure-Requests","Referer","Origin","Cookie","Sec-Gpc","Priority"]
def def_banned(ip):
    e=DEF_BAN.get(ip,0)
    if e>time.time(): return True
    if e: DEF_BAN.pop(ip,None)
    return False
def def_flag(ip,pts):
    DEF_SUS[ip]=DEF_SUS.get(ip,0)+pts
    if DEF_SUS[ip]>=20:
        DEF_BAN[ip]=time.time()+900
        DEF_SUS[ip]=0
def def_score(ip,h,ua,acc):
    bh=0
    for k in DEF_BROWSER_HDR:
        if h.get(k): bh+=1
    sc=bh*5
    if not ua: sc+=6
    if DEF_BOTUA.search(ua or ""): sc+=12
    if bh==0 and DEF_EXECUA.search(ua or ""): sc-=4
    if "text/html" in (acc or ""): sc+=6
    ae=(h.get("Accept-Encoding") or "").lower()
    if not ae: sc+=2
    if "br" in ae or "zstd" in ae: sc+=3
    if (h.get("Connection") or "").lower()=="keep-alive": sc+=2
    try:
        if len(list(h.keys()))>9: sc+=3
    except Exception: pass
    st=DEF_ST.get(ip) or {}
    now=time.time()
    if now-st.get("win",0)>60: st["win"]=now; st["n"]=0
    st["n"]=st.get("n",0)+1
    if st["n"]>30: sc+=6
    if len(st.get("pids",[]))>8: sc+=6
    DEF_ST[ip]=st
    return max(0,sc)
def def_touch(ip,stage,pid=""):
    now=time.time()
    st=DEF_ST.setdefault(ip,{"win":now,"n":0,"pids":[]})
    st[stage]=now
    if pid and pid not in st.get("pids",[]):
        st["pids"]=st.get("pids",[])[-12:]+[pid]
def def_order_ok(ip):
    st=DEF_ST.get(ip) or {}
    t=st.get("s",0)
    return t>0 and time.time()-t<180
def def_poison():
    import random as _r
    A="abcdefghijklmnopqrstuvwxyz"
    B="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_"
    def _id(n=9):
        return _r.choice(A)+"".join(_r.choice(B) for _ in range(n))
    al="!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxyz{|}~"
    a,b,c,d,e=[_id() for _ in range(5)]
    n=_r.randrange(900,2400)
    blob="".join(_r.choice(al) for _ in range(n))
    nums=",".join(str(_r.randrange(256)) for _ in range(96))
    L=[]
    L.append("--- UGeT NUKE Obfuscation")
    L.append("local "+a+"={"+nums+"}")
    L.append("local "+b+'="'+blob+'"')
    L.append("local "+c+"=0")
    L.append("local n=0 for i=1,64 do n=n+i end")
    L.append("local function "+e+"(t,k) local o={} for i=1,#t do o[i]=string.char((t[i]+k) % 256) end return table.concat(o) end")
    L.append("for i=1,#"+a+" do "+c+"=("+c+"+"+a+"[i]) % 256 end")
    L.append("local "+d+"="+e+"("+a+","+c+")")
    L.append("if "+d+" and #"+d+">0 then end")
    L.append("print(n)")
    L.append("--- UGeT NUKE Obfuscation")
    return ("\n".join(L)+"\n").encode("utf-8")
def def_tarpit():
    time.sleep(1.5)

def _kick():
    m="Key is missing or invalid."
    c=",".join(str(ord(x)) for x in m)
    pl=",".join(str(ord(x)) for x in "Players")
    return ("--- UGeT NUKE Obfuscation\npcall(function() game:GetService(string.char("+pl+")).LocalPlayer:Kick(string.char("+c+")) end)\n--- UGeT NUKE Obfuscation\n").encode("utf-8")

def _decoy():
    import random as _r
    def _id(n=9):
        return _r.choice("abcdefghijklmnopqrstuvwxyz")+"%s"%"".join(_r.choice("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_") for _ in range(n))
    a,b2,c=_id(),_id(),_id()
    nums=",".join(str(_r.randrange(256)) for _ in range(72))
    al="!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxyz{|}~"
    blob="".join(_r.choice(al) for _ in range(320))
    return ("--- UGeT NUKE Obfuscation\nlocal %s={%s}\nlocal %s=\"%s\"\nlocal n=0 for i=1,64 do n=n+i end\nlocal %s=0\nfor i=1,#%s do %s=(%s+%s[i])%%256 end\nprint(n)\n--- UGeT NUKE Obfuscation\n"%(a,nums,b2,blob,c,c,a,c,c,a)).encode("utf-8")

def obf_pub(v,vh,data,kh="",locked=False,name="",hwidlock=False):
    print(f"[obf_pub] v={v[:20]} locked={locked} data_len={len(data)}", flush=True)
    kh=re.sub(r"[^0-9a-f]","",str(kh or ""))[:64]
    if locked and len(kh)!=64: return None,"key"
    try: raw=data.encode("utf-8")
    except Exception: return None,"data"
    if len(raw)==0 or len(raw)>OBF_MAX: return None,"size"
    pid=secrets.token_hex(16)
    try:
        with open(os.path.join(pub_dir(),pid+".lua"),"wb") as f: f.write(raw)
    except Exception: return None,"io"
    with L:
        OBF_PUB[pid]={"v":v,"ts":time.time(),"size":len(raw),"kh":kh,"locked":bool(locked),"hwidlock":bool(locked),"hwid":"","name":re.sub(r"[^\w.\-]","-",str(name or ""))[:60],
                      "on":True,"n":0,"hn":0,"hour":0,"last":0,"ua":"","ip":"","deny":0}
        save()
    return pid,None

def obf_unpub(pid):
    with L: OBF_PUB.pop(str(pid),None); save()
    try: os.remove(os.path.join(pub_dir(),str(pid)+".lua"))
    except Exception: pass

def obf_dir():
    d=os.path.join(os.path.dirname(DB),"obf")
    os.makedirs(d,exist_ok=True)
    return d

def obf_ok(v,vh):
    v=str(v or ""); vh=str(vh or "")
    if not v or len(v)>128 or not re.fullmatch(r"[0-9a-f]{64}",vh): return False
    with L:
        cur=OBF_VH.get(v)
        if cur is None or cur!=vh:
            OBF_VH[v]=vh; save()
        return True

def obf_put(v,vh,name,data,d):
    try: raw=base64.b64decode(data)
    except Exception: return None,"data"
    if len(raw)==0 or len(raw)>OBF_MAX: return None,"size"
    with L:
        lst=OBF.setdefault(v,[])
        if len(lst)>=OBF_ITEMS: return None,"count"
        if sum(x["size"] for x in lst)+len(raw)>OBF_TOTAL: return None,"total"
    oid=secrets.token_hex(8)
    try:
        with open(os.path.join(obf_dir(),oid+".bin"),"wb") as f: f.write(raw)
    except Exception: return None,"io"
    nm=re.sub(r"[^\w.\-]","-",str(name or "script"))[:60] or "script"
    with L:
        pid=re.sub(r"[^0-9a-f]","",str(d.get("pid") or ""))[:32]
        OBF[v].append({"id":oid,"name":nm,"size":len(raw),"ts":time.time(),"pid":pid if pid in OBF_PUB else ""})
        save()
    return oid,None

def obf_list(v,vh):
    with L: return list(OBF.get(v,[]))

def obf_get(v,vh,oid):
    with L:
        if not any(x["id"]==oid for x in OBF.get(v,[])): return None
    try:
        with open(os.path.join(obf_dir(),oid+".bin"),"rb") as f: raw=f.read()
    except Exception:
        with L:
            OBF[v]=[x for x in OBF.get(v,[]) if x["id"]!=oid]; save()
        return None
    return base64.b64encode(raw).decode()

def obf_del(v,vh,oid):
    with L:
        it=next((x for x in OBF.get(v,[]) if x["id"]==oid),None)
    if it and it.get("pid"): obf_unpub(it["pid"])
    with L:
        OBF[v]=[x for x in OBF.get(v,[]) if x["id"]!=oid]
        if not OBF[v]: OBF.pop(v,None)
        save()
    try: os.remove(os.path.join(obf_dir(),oid+".bin"))
    except Exception: pass
    return True

def _snapshot_base():
    ss={}
    for u,v in SESSIONS.items():
        w=dict(v); w.pop("ua",None); ss[str(u)]=w
    return {"keys":KEYS,"scripts":SCRIPTS,"saves":SAVES,"pubblock":PUBBLOCK,"ipbans":IPBANS,
            "msgs":MSGS,"owner":OWNER_ID,"sessions":ss,"seen_uid":SEEN_UID,"opass":OPASS}

def snapshot():
    d=_snapshot_base()
    d["obf"]=OBF
    d["obf_vh"]=OBF_VH
    d["otok"]=OWNER_TOKENS
    d["obf_pub"]=OBF_PUB
    return d

def _rebuild_byid():
    newest={}
    for k,v in KEYS.items():
        u=v.get("id")
        if u is None: continue
        c=v.get("created",0)
        if u not in newest or c>=newest[u][1]: newest[u]=(k,c)
    BYID.clear(); BYID.update({u:t[0] for u,t in newest.items()})

def _load_base():
    global KEYS,SCRIPTS,SAVES,PUBBLOCK,IPBANS,MSGS,OWNER_ID
    try:
        with open(DB) as f: d=json.load(f)
    except Exception: d={}
    KEYS=d.get("keys",{}) or {}; SCRIPTS=d.get("scripts",[]) or []; SAVES=d.get("saves",{}) or {}
    MSGS={int(k):v for k,v in (d.get("msgs",{}) or {}).items() if str(k).isdigit()}
    PUBBLOCK={int(k):float(v) for k,v in (d.get("pubblock",{}) or {}).items() if str(k).isdigit()}
    IPBANS={}
    for k,v in (d.get("ipbans",{}) or {}).items():
        if isinstance(v,dict) and int(v.get("uid") or 0) and float(v.get("until") or 0)>time.time():
            IPBANS[str(k)]={"until":float(v["until"]),"uid":int(v["uid"])}
    for k,v in (d.get("sessions",{}) or {}).items():
        if str(k).isdigit(): SESSIONS[int(k)]=v
    for k,v in (d.get("seen_uid",{}) or {}).items():
        if str(k).isdigit(): SEEN_UID[int(k)]=float(v)
    op = d.get("opass") or {}
    if isinstance(op, dict) and op.get("h") and op.get("s"):
        OPASS.clear(); OPASS.update(op)
    OWNER_ID=int(OWNER_ENV) if OWNER_ENV.strip().isdigit() else (d.get("owner") or OWNER_UID)
    _rebuild_byid()
    NEED_RESTORE[0]=bool(GIST_TOKEN); WARM[0]=not bool(GIST_TOKEN); RESTORED[0]=not bool(GIST_TOKEN)

def load():
    _load_base()
    try:
        with open(DB) as f: d=json.load(f)
    except Exception: d={}
    with L:
        for k,v in (d.get("obf") or {}).items(): OBF[str(k)]=v
        for k,v in (d.get("obf_vh") or {}).items(): OBF_VH[str(k)]=str(v)
        for k,v in (d.get("obf_pub") or {}).items(): OBF_PUB[str(k)]=v
        for k,v in (d.get("otok") or {}).items():
            try:
                if float(v)>time.time(): OWNER_TOKENS[str(k)]=float(v)
            except Exception: pass

def save(): DIRTY[0]=True

def flush_local():
    try:
        with L: data=snapshot()
        os.makedirs(os.path.dirname(DB),exist_ok=True)
        tmp=DB+".tmp"
        with open(tmp,"w") as f: json.dump(data,f)
        os.replace(tmp,DB)
    except Exception: pass

HATE=["nigger","nigga","faggot","kys","kill yourself","chink","gook","spic","tranny","rape","死ね","殺す","氏ね","シネ","レイプ","強姦"]
INSULT=["fuck","shit","bitch","asshole","cunt","retard","whore","slut","bastard","dickhead","idiot","moron","stupid","scum","trash","garbage","loser",
        "くそ","クソ","糞","きもい","キモい","うざい","ウザい","ばか","バカ","あほ","アホ","ぶす","ブス","くず","クズ","ゴミ","ごみ","カス","ざこ","ザコ","雑魚",
        "きえろ","消えろ","失せろ","無能","役立たず","くたばれ","きちがい","キチガイ","基地外","うんこ","ウンコ","てめえ","テメエ","貴様","キサマ"]
RUN=r"([a-zA-Z0-9ぁ-んァ-ン一-龯])\1{9,}"
RUNLONG=r"([a-zA-Z0-9ぁ-んァ-ン一-龯])\1{19,}"
ZERO=re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]")
LEET=str.maketrans({"1":"i","3":"e","0":"o","@":"a","$":"s","5":"s","7":"t","!":"i"})
JP=r"[ぁ-んァ-ン一-龯]"

def norm(t):
    t=ZERO.sub("",t or "").lower().translate(LEET)
    def save(): DIRTY[0]=True

def flush_local():
    try:
        with L: data=snapshot()
        os.makedirs(os.path.dirname(DB),exist_ok=True)
        tmp=DB+".tmp"
        with open(tmp,"w") as f: json.dump(data,f)
        os.replace(tmp,DB)
    except Exception: pass

HATE=["nigger","nigga","faggot","kys","kill yourself","chink","gook","spic","tranny","rape","死ね","殺す","氏ね","シネ","レイプ","強姦"]
INSULT=["fuck","shit","bitch","asshole","cunt","retard","whore","slut","bastard","dickhead","idiot","moron","stupid","scum","trash","garbage","loser",
        "くそ","クソ","糞","きもい","キモい","うざい","ウザい","ばか","バカ","あほ","アホ","ぶす","ブス","くず","クズ","ゴミ","ごみ","カス","ざこ","ザコ","雑魚",
        "きえろ","消えろ","失せろ","無能","役立たず","くたばれ","きちがい","キチガイ","基地外","うんこ","ウンコ","てめえ","テメエ","貴様","キサマ"]
RUN=r"([a-zA-Z0-9ぁ-んァ-ン一-龯])\1{9,}"
RUNLONG=r"([a-zA-Z0-9ぁ-んァ-ン一-龯])\1{19,}"
ZERO=re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]")
LEET=str.maketrans({"1":"i","3":"e","0":"o","@":"a","$":"s","5":"s","7":"t","!":"i"})
JP=r"[ぁ-んァ-ン一-龯]"

def norm(t):
    t=ZERO.sub("",t or "").lower().translate(LEET)
    
    return re.sub(r"[\s\W_]+","",t,flags=re.UNICODE)

def _hits(t,words):
    n=norm(t); out=[]
    for w in words:
        if re.search(JP,w):
            if re.search(r"(?<!"+JP+r")"+re.escape(w)+r"(?!"+JP+r")",n): out.append(w)
        elif w in n: out.append(w)
    return out

def _strip_lua(code):
    code=re.sub(r"--\[(=*)\[.*?\]\1\]"," ",code,flags=re.S)
    code=re.sub(r"--[^\n]*"," ",code)
    code=re.sub(r"\[(=*)\[.*?\]\1\]"," ",code,flags=re.S)
    code=re.sub(r'"(?:\\.|[^"\\])*"','""',code,flags=re.S)
    code=re.sub(r"'(?:\\.|[^'\\])*'","''",code,flags=re.S)
    return code

LUA_KW=re.compile(r"\b(local|function|end|if|then|else|elseif|for|while|do|repeat|until|return|break|and|or|not|nil|true|false|in)\b")

def lua_coherence(code):
    if not code or not code.strip(): return False
    t=_strip_lua(code)
    for a,b in [("(",")"),("{","}"),("[","]")]:
        if t.count(a)!=t.count(b): return False
    if not re.search(r"[A-Za-z]",t): return False
    kw=len(LUA_KW.findall(t)); ident=len(re.findall(r"[A-Za-z_][A-Za-z0-9_]*",t))
    if kw>=2 and ident>=3: return True
    if ident>=2 and re.search(r"[A-Za-z_][A-Za-z0-9_]*\s*\(",t): return True
    return False

def moderate(title,name,code):
    text=(title or "")+" "+(name or "")
    if _hits(text,HATE)+_hits(code or "",HATE): return True,"hate","block"
    ins=_hits(text,INSULT)
    if len(ins)>=2: return True,"insult","block"
    if ins: return True,"insult","reject"
    sc=0
    if re.search(RUN,title or ""): sc+=2
    if re.search(RUN,name or ""): sc+=2
    if len(title or "")>12:
        toks=re.findall(r"\S+",title)
        if toks and Counter(toks).most_common(1)[0][1]>=max(4,len(toks)*0.6): sc+=2
    if code:
        if lua_coherence(code):
            if re.search(r"(.)\1{199,}",code): sc+=2
        else:
            if re.search(RUNLONG,code): sc+=2
            if len(code)>40 and not re.search(r"[A-Za-z]",code): sc+=2
            lines=[l.strip() for l in code.splitlines() if len(l.strip())>=8 and re.search(r"[a-zA-Zぁ-んァ-ン一-龯]",l)]
            if len(lines)>=6 and Counter(lines).most_common(1)[0][1]>=max(5,len(lines)*0.7): sc+=2
    if sc>=3: return True,"spam","block"
    if sc>=2: return True,"spam","reject"
    return False,"",""

def parse_ua(ua):
    ua=ua or ""
    dev,osn,model,browser="PC","Unknown","","Unknown"
    if any(x in ua for x in ("Roblox","WinInet","Hydra","Delta","Codex","Wave","Fluxus")): dev="Executor"
    if "Android" in ua:
        osn,dev="Android","Mobile"
        m=re.search(r"Android[^;]*;\s*([^;)]+?)(?:\s+Build|\))",ua)
        if m: model=m.group(1).strip()
    elif "iPhone" in ua: osn,dev,model="iOS","Mobile","iPhone"
    elif "iPad" in ua: osn,dev,model="iOS","Tablet","iPad"
    elif "Windows" in ua: osn="Windows"
    elif "Mac OS" in ua: osn="macOS"
    elif "Linux" in ua: osn="Linux"
    for b in ("Edg","Chrome","Firefox","Safari"):
        if b in ua: browser="Edge" if b=="Edg" else b; break
    if dev=="Executor": browser="Roblox/Executor"
    return {"device":dev,"os":osn,"model":model,"browser":browser}

def geo(ip):
    if ip in GEO_CACHE: return GEO_CACHE[ip]
    if not ip or ip.startswith(("127.","10.","192.168.","172.")) or ip=="::1":
        GEO_CACHE[ip]={"country":"Local"}; return GEO_CACHE[ip]
    try:
        r=urllib.request.Request("http://ip-api.com/json/%s?fields=status,country,regionName,city,isp"%ip,headers={"User-Agent":"Mozilla/5.0"})
        with urllib.request.urlopen(r,timeout=5) as x: d=json.loads(x.read().decode())
        GEO_CACHE[ip]=d if d.get("status")=="success" else {"country":"?"}
    except Exception: GEO_CACHE[ip]={"country":"?"}
    return GEO_CACHE[ip]

def touch(uid,ip,ua):
    with L:
        prev=SESSIONS.get(uid,{})
        info=parse_ua(ua); info.update({"ip":ip,"ua":ua,"t":time.time()})
        if prev.get("ua")==ua and prev.get("ip")==ip:
            prev["t"]=time.time(); SESSIONS[uid]=prev
        else:
            for k in ("place","job","gameid","locale","character","executor","viewport","touch","keyboard","info_t","first"):
                if k in prev: info[k]=prev[k]
            info.setdefault("first",prev.get("first",time.time()))
            ips=prev.get("ips",[])
            if ip and ip not in ips: ips=(ips+[ip])[-6:]
            info["ips"]=ips
            SESSIONS[uid]=info

def is_owner(uid): return OWNER_ID is not None and uid==OWNER_ID

def _admin_ok(ak,otok=""):
    if OWNER_ID is None or not ak: return False
    with L: v=KEYS.get(ak)
    ok = bool(v and v.get("id")==OWNER_ID) or BYID.get(OWNER_ID)==ak
    if not ok: return False
    return otok_ok(otok)

def _client_ip(h,fallback):
    for k in ("CF-Connecting-IP","True-Client-IP","X-Real-IP","X-Forwarded-For"):
        v=h.get(k)
        if v:
            ip=v.split(",")[0].strip()
            if ip: return ip
    return fallback

def ip_blocked(ip,uid,route=""):
    if uid is not None and is_owner(uid): return False
    if route in ONBOARD: return False
    with L: e=IPBANS.get(ip)
    if not isinstance(e,dict): return False
    if float(e.get("until") or 0)<=time.time(): return False
    target=int(e.get("uid") or 0)
    if not target or uid is None: return False
    return target==uid

def _pub_locked(uid):
    if is_owner(uid): return False
    return PUBBLOCK.get(uid,0)>time.time()

def pubblocked(uid):
    with L: return _pub_locked(uid)

def pub_block(uid,reason):
    if is_owner(uid): return
    with L:
        prev=PUBBLOCK.get(uid,0)
        PUBBLOCK[uid]=time.time()+(7 if prev>time.time() else 1)*86400
        save()

def _req_json(url,payload=None,timeout=5):
    data=json.dumps(payload).encode() if payload is not None else None
    h={"User-Agent":"Mozilla/5.0","Accept":"application/json"}
    if payload is not None: h["Content-Type"]="application/json"
    r=urllib.request.Request(url,data=data,headers=h)
    with urllib.request.urlopen(r,timeout=timeout) as x: return json.loads(x.read().decode())

def _fallback_profile(uid):
    return {"id":uid,"name":"user%d"%uid,"display":"Roblox %d"%uid,"icon":"","t":time.time(),"partial":True}

def _enrich(uid):
    try:
        u=_req_json("https://users.roblox.com/v1/users/%d"%uid,None,5)
        icon=""
        try:
            t=_req_json("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=%d&size=420x420&format=Png&isCircular=false"%uid,None,4)
            icon=(t.get("data") or [{}])[0].get("imageUrl") or ""
        except Exception: pass
        with L:
            UC[uid]={"id":uid,"name":u.get("name") or str(uid),"display":u.get("displayName") or u.get("name") or str(uid),"icon":icon,"t":time.time()}
            for k,v in KEYS.items():
                if v.get("id")==uid:
                    v["name"]=UC[uid]["name"]; v["display"]=UC[uid]["display"]; v["icon"]=icon
            save()
    except Exception: pass

def _lookup_uid(q,deadline):
    lk=q.lower()
    c=NAME_CACHE.get(lk)
    if c and time.time()-c["t"]<3600: return c["id"]
    f=FAIL_CACHE.get(lk)
    if f and time.time()-f<60: return None
    uid=None
    try:
        d=_req_json("https://users.roblox.com/v1/usernames/users",{"usernames":[q],"excludeBannedUsers":False},4)
        arr=d.get("data") or []
        if arr: uid=int(arr[0]["id"])
    except Exception: pass
    if uid is None and time.time()<deadline:
        try:
            d=_req_json("https://api.roblox.com/users/get-by-username?username="+urllib.parse.quote(q),None,3)
            if d.get("Id"): uid=int(d["Id"])
        except Exception: pass
    if uid is None:
        FAIL_CACHE[lk]=time.time(); return None
    NAME_CACHE[lk]={"id":uid,"t":time.time()}
    return uid

def resolve(q):
    q=str(q or "").strip().lstrip("@")
    if not q: return None
    deadline=time.time()+8
    if re.fullmatch(r"\d{1,12}",q): uid=int(q)
    else:
        uid=_lookup_uid(q,deadline)
        if not uid: return None
    c=UC.get(uid)
    if c and time.time()-c["t"]<3600 and not c.get("partial"): return c
    info=None
    if time.time()<deadline:
        try:
            u=_req_json("https://users.roblox.com/v1/users/%d"%uid,None,4)
            info={"id":uid,"name":u.get("name") or str(uid),"display":u.get("displayName") or u.get("name") or str(uid),"icon":"","t":time.time()}
        except Exception: info=None
    if info is None: info=_fallback_profile(uid)
    if time.time()<deadline:
        try:
            t=_req_json("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=%d&size=420x420&format=Png&isCircular=false"%uid,None,3)
            info["icon"]=(t.get("data") or [{}])[0].get("imageUrl") or ""
        except Exception: pass
    UC[uid]=info
    return info

def new_key():
    while True:
        k="-".join("%04d"%secrets.randbelow(10000) for _ in range(4))
        if k not in KEYS: return k

def rate(bid,bucket,n,window=60):
    now=time.time()
    with L:
        if len(RL)>8000:
            for k in [k for k,v in RL.items() if not v or now-v[-1]>3600]: RL.pop(k,None)
        kk=(bid,bucket); h=[t for t in RL.get(kk,[]) if now-t<window]
        if len(h)>=n:
            RL[kk]=h; return False
        h.append(now); RL[kk]=h; return True

def flood_guard(ip):
    now=time.time()
    with L:
        j=ABUSE.get(ip)
        if j and j>now: return False
        if j: ABUSE.pop(ip,None)
        if len(ABUSE)>4000:
            for k in [k for k,v in ABUSE.items() if v<=now]: ABUSE.pop(k,None)
        b=[t for t in RL.get((ip,"__flood"),[]) if now-t<10]
        b.append(now)
        RL[(ip,"__flood")]=b[-400:]
        if len(b)>240:
            ABUSE[ip]=now+30
            return False
    return True

def refresh_persist():
    own=_ghrepo(); ok=False
    if own:
        try: _ghreq("GET","https://api.github.com/repos/%s/%s/contents/db.json"%(own,GH_REPO),None,10); ok=True
        except Exception: ok=False
    with L:
        PERSIST.update({"t":time.time(),"token":bool(GIST_TOKEN),"repo":own,"db":ok,
                        "keys":len(KEYS),"posts":len(SCRIPTS),"saves":sum(len(v) for v in SAVES.values())})

class H(BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    server_version=""; sys_version=""
    timeout=20
    def send_response(self,code,message=None): self.send_response_only(code,message)
    def log_message(self,*a): pass
    def handle(self):
        try: super().handle()
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError,TimeoutError,OSError): pass
    def finish(self):
        try: super().finish()
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError,TimeoutError,OSError): pass
    def _j(self,obj,code=200):
        b=json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(b)))
        self.end_headers(); self.wfile.write(b)
    def _file(self,path,ctype):
        ent=STATIC.get(path)
        if ent is None or time.time()-ent[0]>30:
            try:
                with open(path,"rb") as f: raw=f.read()
            except OSError: return self._j({"err":"not found"},404)
            if ctype.startswith("text/html"):
                s=raw.decode("utf-8","replace")
                for a in ("/bg.jpg","/icon-192.png","/icon-180.png","/icon-512.png","/manifest.json"):
                    s=s.replace('"'+a+'"','"'+a+"?v="+BUILD+'"')
                raw=s.encode()
            gz=gzip.compress(raw,6) if ctype.startswith(("text/","application/manifest")) else None
            ent=(time.time(),raw,gz); STATIC[path]=ent
        _,raw,gz=ent
        cc="no-cache" if ctype.startswith("text/html") else "public, max-age=604800, immutable"
        use=gz is not None and "gzip" in (self.headers.get("Accept-Encoding") or "")
        body=gz if use else raw
        self.send_response(200)
        self.send_header("Content-Type",ctype)
        self.send_header("Cache-Control",cc)
        if use: self.send_header("Content-Encoding","gzip")
        self.send_header("Vary","Accept-Encoding")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers(); self.wfile.write(body)
    def _body(self):
        n=int(self.headers.get("Content-Length") or 0)
        if n>33*1024*1024: raise ValueError
        return json.loads(self.rfile.read(n).decode() or "{}")
    def _guard(self,ip):
        if CONN[0]>80:
            self._j({"err":"busy"},503); return False
        if not flood_guard(ip):
            self._j({"err":"rate"},429); return False
        return True
    def do_GET(self):
        CONN[0]+=1
        try: self._get()
        finally: CONN[0]-=1
    def _get(self):
        u=urllib.parse.urlparse(self.path); q=urllib.parse.parse_qs(u.query); p=u.path
        ip=_client_ip(self.headers,self.client_address[0]); ua=self.headers.get("User-Agent","")
        if not self._guard(ip): return
        LAST_HOST[0]=self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or LAST_HOST[0]
        if p.startswith("/api/") and p not in ("/api/health","/api/user") and not WARM[0]:
            return self._j({"err":"warming","retry":True},503)
        if p.startswith("/api/"):
            with L: vv=KEYS.get(q.get("key",[""])[0])
            uid=vv["id"] if vv else None
            if uid is not None: touch(uid,ip,ua)
            if ip_blocked(ip,uid,p): return self._j({"err":"IP停止中"},403)
        if p in ("/","/index.html"): self._file(os.path.join(WWW,"index.html"),"text/html; charset=utf-8")
        elif p=="/client.lua":
            host=LAST_HOST[0] or ("127.0.0.1:%d"%PORT)
            proto=self.headers.get("X-Forwarded-Proto") or ("http" if host.startswith(("127.","localhost")) else "https")
            b=LUA.replace("__BASE__",proto+"://"+host).encode()
            if _poison: def_tarpit()
            self.send_response(200)
            self.send_header("Content-Type","text/plain; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(b)))
            self.end_headers(); self.wfile.write(b)
        elif p=="/icon-180.png": self._file(os.path.join(WWW,"icon-180.png"),"image/png")
        elif p=="/icon-192.png": self._file(os.path.join(WWW,"icon-192.png"),"image/png")
        elif p=="/icon-512.png": self._file(os.path.join(WWW,"icon-512.png"),"image/png")
        elif p=="/manifest.json": self._file(os.path.join(WWW,"manifest.json"),"application/manifest+json")
        elif p=="/bg.jpg": self._file(os.path.join(WWW,"bg.jpg"),"image/jpeg")
        elif p=="/api/obf/session":
            if def_banned(ip) or not rate(ip,"obfsess",40,60):
                bb=b"deny"
                self.send_response(200); self.send_header("Content-Type","text/plain; charset=utf-8")
                self.send_header("Content-Length",str(len(bb))); self.end_headers(); self.wfile.write(bb)
                return
            _pid=re.sub(r"[^0-9a-f]","",q.get("pid",[""])[0])[:32]
            _k=q.get("k",[""])[0]; _h=q.get("h",[""])[0]
            if not def_order_ok(ip): def_flag(ip,6)
            def_touch(ip,"sess",_pid)
            out="deny"
            with L:
                r=OBF_PUB.get(_pid)
                if r and r.get("on",True) and r.get("locked"):
                    sup=re.sub(r"[^0-9a-fA-F\-]","",str(_k))[:40]
                    kh=hashlib.sha256(sup.replace("-","").lower().encode()).hexdigest() if sup else ""
                    hh=re.sub(r"[^A-Za-z0-9\-_]","",str(_h))[:128]
                    if kh==r.get("kh") and len(hh)>=8:
                        if not r.get("hwid"): r["hwid"]=hh; save()
                        if r["hwid"]==hh:
                            now=time.time()
                            for kk in list(OBF_SESS):
                                if OBF_SESS[kk]["exp"]<now: del OBF_SESS[kk]
                            sid=secrets.token_hex(8); sk=secrets.token_hex(16)
                            OBF_SESS[sid]={"pid":_pid,"h":hh,"k":sk,"exp":now+90,"used":False,"ip":ip}
                            out=sid+"."+sk
            bb=out.encode()
            self.send_response(200)
            self.send_header("Content-Type","text/plain; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(bb)))
            self.end_headers(); self.wfile.write(bb)
        elif p=="/api/obf/payload":
            _sid=re.sub(r"[^0-9a-f]","",q.get("sid",[""])[0])[:16]
            _h=re.sub(r"[^A-Za-z0-9\-_]","",str(q.get("h",[""])[0]))[:128]
            bb=None
            with L:
                ss=OBF_SESS.get(_sid)
                if ss and not ss["used"] and ss["exp"]>=time.time() and ss["h"]==_h and ss.get("ip")==ip:
                    ss["used"]=True
                    try:
                        with open(os.path.join(pub_dir(),ss["pid"]+".lua"),"rb") as f: raw=f.read()
                        w=_wrap_py(raw,ss["k"])
                        if w: bb=w.encode("utf-8")
                    except OSError: bb=None
            if bb is None: bb=_decoy()
            self.send_response(200)
            self.send_header("Content-Type","text/plain; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(bb)))
            self.end_headers(); self.wfile.write(bb)
        elif p=="/api/obf/bind":
            _pid=re.sub(r"[^0-9a-f]","",q.get("pid",[""])[0])[:32]
            _k=q.get("k",[""])[0]; _h=q.get("h",[""])[0]
            res="deny"
            with L:
                r=OBF_PUB.get(_pid)
                if r and r.get("on",True):
                    sup=re.sub(r"[^0-9a-fA-F\-]","",str(_k))[:40]
                    kh=hashlib.sha256(sup.replace("-","").lower().encode()).hexdigest() if sup else ""
                    if not r.get("locked"):
                        res="ok"
                    elif kh==r.get("kh"):
                        hh=re.sub(r"[^A-Za-z0-9\-_]","",str(_h))[:128]
                        if len(hh)>=8:
                            if not r.get("hwid"): r["hwid"]=hh; save(); res="ok"
                            elif r["hwid"]==hh: res="ok"
            bb=res.encode()
            self.send_response(200)
            self.send_header("Content-Type","text/plain; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(bb)))
            self.end_headers(); self.wfile.write(bb)
        elif p=="/robots.txt":
            bb=b"User-agent: *\nDisallow: /api/obf/raw\nDisallow: /api/obf/source\nDisallow: /source\nDisallow: /raw\n"
            self.send_response(200)
            self.send_header("Content-Type","text/plain; charset=utf-8")
            self.send_header("Content-Length",str(len(bb)))
            self.end_headers(); self.wfile.write(bb)
        elif p in DEF_HONEY or q.get("raw") or q.get("source") or q.get("src"):
            def_flag(ip,20)
            bb=def_poison(); def_tarpit()
            self.send_response(200)
            self.send_header("Content-Type","text/plain; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(bb)))
            self.end_headers(); self.wfile.write(bb)
        elif p.startswith("/s/"):
            pid=re.sub(r"[^0-9a-f]","",p[3:])[:32]
            ua=self.headers.get("User-Agent") or ""
            acc=(self.headers.get("Accept") or "").lower()
            real=bool(re.search(r"Roblox|WinInet|Hydra|Delta|Codex|Wave|Fluxus|Arceus|Krnl|Synapse|Solara|Xeno|Swift|Ronin|Macsploit|Hydrogen|Cryptic|Vega|Electron|AWP|Trigon|Nezur|Volcano|Seliware|Bunni|Potassium|JJsploit|WeAreDevs",ua,re.I))
            browserish=("text/html" in acc) or ("Mozilla" in ua and not re.search(r"Roblox|WinInet",ua,re.I)) or any(self.headers.get(_k) for _k in ["Accept-Language","Sec-Fetch-Mode","Sec-Fetch-Site","Sec-Fetch-Dest","Sec-Ch-Ua","Sec-Ch-Ua-Mobile","Sec-Ch-Ua-Platform","Upgrade-Insecure-Requests","Referer","Origin","Cookie","Sec-Gpc","Priority"]) or not ua
            ranged=bool(self.headers.get("Range"))
            supplied=self.headers.get("X-Nuke-Key") or q.get("k",[""])[0]
            supplied=re.sub(r"[^0-9a-fA-F\-]","",str(supplied))[:40]
            kh=hashlib.sha256(supplied.replace("-","").lower().encode()).hexdigest() if supplied else ""
            b=None; deny=False
            _poison=False
            _iskick=False
            if def_banned(ip):
                deny=True; _poison=True
            else:
                _ds=def_score(ip,self.headers,ua,acc)
                def_touch(ip,"s",pid)
                if _ds>=10:
                    def_flag(ip,_ds); deny=True; _poison=True
            with L:
                rec=OBF_PUB.get(pid)
                if rec is None:
                    deny=True
                else:
                    hr=int(time.time()//3600)
                    if rec.get("hour")!=hr: rec["hour"]=hr; rec["hn"]=0
                    okkey=(not rec.get("locked")) or (bool(rec.get("kh")) and kh==rec.get("kh"))
                    if not rec.get("on",True) or not okkey or not real or browserish or ranged or len(pid)!=32:
                        rec["deny"]=int(rec.get("deny") or 0)+1
                        rec["last"]=time.time(); rec["ua"]=ua[:60]; rec["ip"]=ip
                        deny=True
                    else:
                        rec["hn"]=int(rec.get("hn") or 0)+1
                        rec["n"]=int(rec.get("n") or 0)+1
                        rec["last"]=time.time(); rec["ua"]=ua[:60]; rec["ip"]=ip
                        if rec["hn"]>OBF_QUOTA: deny=True
                        _now=time.time()
                        _ips=rec.setdefault("ips",{})
                        for _k in list(_ips):
                            if _now-_ips[_k]>3600: del _ips[_k]
                        _ips[ip]=_now
                        if len(_ips)>12: deny=True
                    save()
            _isloader=False
            if not deny:
                _r0=OBF_PUB.get(pid)
                if _r0 and _r0.get("locked"):
                    _host=self.headers.get("Host") or "localhost"
                    _sch=self.headers.get("X-Forwarded-Proto") or "https"
                    b=_loader_lua(pid,_host,_sch); _isloader=True
                else:
                    try:
                        with open(os.path.join(pub_dir(),pid+".lua"),"rb") as f: b=f.read()
                    except OSError:
                        b=None
            if b is None:
                if _poison:
                    b=def_poison()
                elif real and not browserish and not ranged and OBF_PUB.get(pid,{}).get("locked"):
                    b=_kick(); _iskick=True
                else:
                    b=_decoy()
            if b is not None and not _isloader and not _iskick and b"local n=0 for i=1,64" not in b and OBF_PUB.get(pid,{}).get("locked"):
                _host=self.headers.get("Host") or "localhost"
                _sch=self.headers.get("X-Forwarded-Proto") or "https"
                _pro=('do local o,H=pcall(function() return (gethwid and gethwid()) or (get_hwid and get_hwid()) or game:GetService("RbxAnalyticsService"):GetClientId() end)\n'
                      'local I=""\n'
                      'if o and H then I=tostring(H):gsub("[^%w%-_]","") end\n'
                      'local g=(function() local ok,e if getgenv then ok,e=pcall(getgenv) if ok and type(e)=="table" then return e end end if getfenv then ok,e=pcall(getfenv) if ok and type(e)=="table" then return e end end return _G end)()\n'
                      'local ok,r=pcall(function() return game:HttpGet("'+_sch+'://'+_host+'/api/obf/bind?pid='+pid+'&k="..tostring(g.SCRIPT_KEY or "").."&h="..I) end)\n'
                      'if not ok or tostring(r):gsub("%s","")~="ok" then return end\n'
                      'end\n')
                b=_pro.encode("utf-8")+b
            self.send_response(200)
            self.send_header("Content-Type","text/plain; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(b)))
            self.end_headers(); self.wfile.write(b)
        elif p.startswith("/static/"):
            nm=p[8:]
            allowed={"obf.js":"text/javascript; charset=utf-8","obf.css":"text/css; charset=utf-8","obf-worker.js":"text/javascript; charset=utf-8","mgr.js":"text/javascript; charset=utf-8","nuke.js":"text/javascript; charset=utf-8","nuke.css":"text/css; charset=utf-8"}
            if nm not in allowed: return self._j({"err":"not found"},404)
            try:
                with open(os.path.join(WWW,nm),"rb") as f: b=f.read()
            except OSError:
                return self._j({"err":"not found"},404)
            self.send_response(200)
            self.send_header("Content-Type",allowed[nm])
            self.send_header("Cache-Control","no-cache")
            self.send_header("Content-Length",str(len(b)))
            self.end_headers(); self.wfile.write(b)
        elif p=="/api/obf/list":
            if not rate(ip,"obf",180,60): return self._j({"err":"rate"},429)
            lst=obf_list(q.get("v",[""])[0],q.get("vh",[""])[0])
            if lst is None: return self._j({"err":"auth"},403)
            self._j({"items":lst})
        elif p=="/api/obf/get":
            if not rate(ip,"obf",180,60): return self._j({"err":"rate"},429)
            dd=obf_get(q.get("v",[""])[0],q.get("vh",[""])[0],q.get("id",[""])[0])
            if dd is None: return self._j({"err":"none"},404)
            self._j({"data":dd})
        elif p=="/api/health": self._j({"ok":True,"warm":WARM[0],"ver":NUKE_VER,"t":time.time()})
        elif p=="/api/user":
            raw=str(q.get("q",[""])[0]).strip().lstrip("@")
            if re.fullmatch(r"\d{1,12}",raw):
                uid=int(raw)
                with L: c=UC.get(uid)
                if not c:
                    c=_fallback_profile(uid)
                    with L: UC[uid]=c
                    threading.Thread(target=_enrich,args=(uid,),daemon=True).start()
                return self._j({"id":c["id"],"name":c["name"],"display":c["display"],"icon":c.get("icon",""),"partial":bool(c.get("partial")),"guarded":uid==OWNER_UID})
            try: info=resolve(raw)
            except Exception: info=None
            if not info: return self._j({"err":"見つからない。ID(数字)で試して"},404)
            self._j({"id":info["id"],"name":info["name"],"display":info["display"],"icon":info.get("icon",""),"partial":bool(info.get("partial")),"guarded":info["id"]==OWNER_UID})
        elif p=="/api/inspect":
            if not rate(ip,"inspect",400,60): return self._j({"err":"レート制限"},429)
            u=str(q.get("url",[""])[0]).strip()
            if not u: return self._j({"err":"url無し"},400)
            try: depth=max(0,min(2,int(q.get("depth",["1"])[0])))
            except ValueError: depth=1
            counter=[0]
            res=_ins_tree(u,depth,counter)
            res["nodes"]=counter[0]
            return self._j(res)
        elif p=="/api/media":
            if not rate(ip,"media",120,60): return self._j({"err":"レート制限"},429)
            u=str(q.get("url",[""])[0]).strip()
            if u.startswith("rbxassetid://") or u.startswith("rbxasset://"):
                aid=re.sub(r"\D","",u)
                if not aid: return self._j({"err":"asset id不正"},400)
                try:
                    d=_req_json("https://thumbnails.roblox.com/v1/assets?assetIds=%s&size=420x420&format=Png&isCircular=false"%aid,None,6)
                    u=(d.get("data") or [{}])[0].get("imageUrl") or ""
                except Exception:
                    u=""
                if not u: return self._j({"err":"アセット解決失敗"},404)
            if not re.match(r"^https?://",u,re.I): return self._j({"err":"http/httpsのみ"},400)
            try:
                host=urllib.parse.urlparse(u).hostname or ""
                if not host: return self._j({"err":"host不正"},400)
                for it in socket.getaddrinfo(host,None):
                    a=ipaddress.ip_address(it[4][0])
                    if a.is_private or a.is_loopback or a.is_link_local or a.is_reserved or a.is_multicast:
                        return self._j({"err":"内部アドレスは取得不可"},400)
            except Exception:
                return self._j({"err":"名前解決失敗"},400)
            ent=MEDIA.get(u)
            if ent and time.time()-ent[0]<900:
                ct,body=ent[1],ent[2]
            else:
                try:
                    rq=urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0","Accept":"image/*,*/*"})
                    with urllib.request.urlopen(rq,timeout=9) as x:
                        ct=(x.headers.get("Content-Type") or "").split(";")[0].lower()
                        body=x.read(3145728)
                except Exception as e:
                    return self._j({"err":"取得失敗 "+str(e)[:40]},502)
                magic=body[:4] in (b"\xff\xd8\xff\xe0",b"\xff\xd8\xff\xe1",b"\x89PNG",b"GIF8",b"RIFF") or body[:3]==b"\xff\xd8\xff"
                if not (ct.startswith("image/") or magic):
                    return self._j({"err":"画像ではない"},415)
                if ct.startswith("image/")==False: ct="image/jpeg"
                if len(MEDIA)>120: MEDIA.clear()
                MEDIA[u]=(time.time(),ct,body)
            self.send_response(200)
            self.send_header("Content-Type",ct)
            self.send_header("Cache-Control","public, max-age=86400")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers(); self.wfile.write(body)
        elif p=="/api/status":
            k=q.get("key",[""])[0]
            with L:
                v=KEYS.get(k)
                if not v: return self._j({"err":"キーが違う"},404)
                on=time.time()-max(SEEN.get(k,0),SEEN_UID.get(v["id"],0))<ONLINE
                resp={"id":v["id"],"name":v["name"],"display":v["display"],"icon":v.get("icon",""),
                      "online":on,"owner":is_owner(v["id"]),"ownerSet":OWNER_ID is not None,
                      "linked":bool(v.get("linked")),"pubblocked":_pub_locked(v["id"]),
                      "guarded":v["id"]==OWNER_UID,"ounlock":otok_ok(q.get("otok",[""])[0])}
            self._j(resp)
        elif p=="/api/poll":
            k=q.get("key",[""])[0]
            if not rate(k,"poll",40,10): return self._j({"codes":[]})
            now=time.time()
            with L:
                v=KEYS.get(k)
                if not v: return self._j({"bad":True})
                SEEN[k]=now; SEEN_UID[v["id"]]=now
                linked=bool(v.get("linked")); items=Q.get(k,[])
                codes=[c for t,c in items if linked or now-t<TTL]
                ch=False
                if not linked: v["linked"]=True; ch=True
                if codes: Q[k]=[]; ch=True
                if ch: save()
            self._j({"codes":codes})
        elif p=="/api/report":
            with L: r=REP.get(q.get("key",[""])[0])
            self._j(r or {"t":0})
        elif p=="/api/inbox":
            with L:
                v=KEYS.get(q.get("key",[""])[0])
                if not v: return self._j({"err":"キーが違う"},404)
                msgs=list(MSGS.get(v["id"],[]))
            self._j({"messages":msgs})
        elif p=="/api/scripts":
            with L:
                v=KEYS.get(q.get("key",[""])[0]); uid=v["id"] if v else None
                out=[{"sid":s["sid"],"title":s["title"],"author":s["author"],
                      "mine":bool(uid is not None and s.get("owner")==uid),
                      "ts":s["ts"],"execs":s["execs"],"size":len(s["code"])} for s in reversed(SCRIPTS)]
                own=is_owner(uid) if uid else False; pb=_pub_locked(uid) if uid else False
            self._j({"scripts":out,"owner":own,"pubblocked":pb})
        elif p=="/api/script":
            sid=q.get("sid",[""])[0]
            with L: s=next((x for x in SCRIPTS if x["sid"]==sid),None)
            if not s: return self._j({"err":"無い"},404)
            self._j({"title":s["title"],"code":s["code"],"author":s["author"]})
        elif p=="/api/saved":
            with L:
                v=KEYS.get(q.get("key",[""])[0])
                if not v: return self._j({"err":"キーが違う"},404)
                lst=list(SAVES.get(str(v["id"]),[]))
            self._j({"saves":lst})
        elif p=="/api/admin":
            if not _admin_ok(q.get("key",[""])[0],q.get("otok",[""])[0]): return self._j({"err":"オーナー認証が必要"},403)
            act=q.get("act",[""])[0]
            with L:
                if act=="players":
                    now=time.time(); out=[]; seen={}
                    for k,v in KEYS.items():
                        uid=v["id"]; ss=SESSIONS.get(uid,{})
                        rec={"id":uid,"name":v["name"],"display":v["display"],
                             "online":now-max(SEEN.get(k,0),SEEN_UID.get(uid,0))<ONLINE,
                             "pub":PUBBLOCK.get(uid,0),"ip":ss.get("ip",""),"ips":ss.get("ips",[]),
                             "device":ss.get("device",""),"model":ss.get("model",""),"os":ss.get("os",""),
                             "browser":ss.get("browser",""),"t":ss.get("t",0),"info_t":ss.get("info_t",0),
                             "first":ss.get("first",0),"geo":GEO_CACHE.get(ss.get("ip",""),{}),
                             "place":ss.get("place",""),"job":ss.get("job",""),"gameid":ss.get("gameid",""),
                             "locale":ss.get("locale",""),"character":ss.get("character",""),
                             "executor":ss.get("executor",""),"viewport":ss.get("viewport",""),
                             "touch":ss.get("touch",""),"keyboard":ss.get("keyboard",""),
                             "posts":len([x for x in SCRIPTS if x.get("owner")==uid]),
                             "saves":len(SAVES.get(str(uid),[])),
                             "savebytes":sum(len(x["code"]) for x in SAVES.get(str(uid),[])),
                             "msgs":len(MSGS.get(uid,[])),"queue":len(Q.get(k,[])),
                             "keys":len([1 for kk,vv in KEYS.items() if vv.get("id")==uid]),
                             "linked":bool(v.get("linked")),"created":v.get("created",0),
                             "guarded":uid==OWNER_UID}
                        if uid not in seen or rec["online"]: seen[uid]=rec
                    self._j({"players":list(seen.values()),"ipbans":IPBANS})
                elif act=="profile":
                    try: uid=int(q.get("id",["0"])[0])
                    except ValueError: return self._j({"err":"id"},400)
                    ss=SESSIONS.get(uid,{})
                    self._j({"id":uid,"session":{k:v for k,v in ss.items() if k!="ua"},
                             "geo":GEO_CACHE.get(ss.get("ip",""),{}),
                             "keys":[{"key":k,"created":v.get("created",0),"linked":bool(v.get("linked")),
                                      "online":time.time()-SEEN.get(k,0)<ONLINE,"queue":len(Q.get(k,[]))}
                                     for k,v in KEYS.items() if v.get("id")==uid],
                             "saves":[{"id":x["id"],"name":x["name"],"size":len(x["code"]),"ts":x["ts"]} for x in SAVES.get(str(uid),[])],
                             "posts":[{"sid":x["sid"],"title":x["title"],"ts":x["ts"],"execs":x["execs"]} for x in SCRIPTS if x.get("owner")==uid],
                             "messages":MSGS.get(uid,[]),"pub":PUBBLOCK.get(uid,0)})
                elif act=="saves":
                    try: uid=int(q.get("id",["0"])[0])
                    except ValueError: return self._j({"err":"id"},400)
                    self._j({"saves":SAVES.get(str(uid),[])})
                elif act=="msgs":
                    try: uid=int(q.get("id",["0"])[0])
                    except ValueError: return self._j({"err":"id"},400)
                    self._j({"messages":MSGS.get(uid,[])})
                elif act=="pubblock": self._j({"pubblock":PUBBLOCK,"ipbans":IPBANS,"owner":OWNER_ID})
                elif act=="persist": self._j(dict(PERSIST))
                elif act=="diag":
                    hist={}
                    for u0,ss in SESSIONS.items(): hist.setdefault(ss.get("ip") or "?",[]).append(u0)
                    self._j({"warm":WARM[0],"host":LAST_HOST[0],"keys":len(KEYS),"users":len(BYID),
                             "sessions":len(SESSIONS),"db_bytes":len(json.dumps(snapshot())),
                             "gh_cooldown":max(0,int(GH_COOLDOWN[0]-time.time())),
                             "shared_ip":{k:len(v) for k,v in hist.items() if len(v)>1},
                             "ipbans":IPBANS,"owner":OWNER_ID,"conn":CONN[0],
                             "jailed":{k:int(v-time.time()) for k,v in ABUSE.items() if v>time.time()},
                             "build":BUILD})
                elif act=="restore":
                    if not rate("restore","global",2,120): return self._j({"err":"復元は2分に1回まで"},429)
                    try: lim=int(q.get("limit",["60"])[0])
                    except ValueError: lim=60
                    self._j(restore_history(lim))
                elif act=="history":
                    own=_ghrepo()
                    if not own: return self._j({"err":"GITHUB_TOKEN未設定"})
                    try:
                        cs=_ghreq("GET","https://api.github.com/repos/%s/%s/commits?path=db.json&sha=%s&per_page=30"%(own,GH_REPO,_gh_branch(own)),None,25)
                        self._j({"commits":[{"sha":c["sha"][:8],"date":c["commit"]["committer"]["date"],"msg":c["commit"]["message"][:60]} for c in cs]})
                    except Exception:
                        self._j({"err":"履歴取得失敗"})
                elif act=="rejects": self._j({"rejects":REJECT_LOG[-50:]})
                elif act=="posts": self._j({"posts":[{"sid":s["sid"],"title":s["title"],"owner":s.get("owner")} for s in SCRIPTS]})
                elif act=="sync":
                    save(); flush_local()
                    with L: data=snapshot()
                    threading.Thread(target=db_save,args=(data,),daemon=True).start()
                    self._j({"ok":True})
                else: self._j({"keys":len(KEYS),"posts":len(SCRIPTS),"owner":OWNER_ID})
        else: self._j({"err":"not found"},404)
    def do_POST(self):
        CONN[0]+=1
        try: self._post()
        finally: CONN[0]-=1
    def _post(self):
        global OWNER_ID,ADMIN_KEY
        u=urllib.parse.urlparse(self.path); p=u.path; q=urllib.parse.parse_qs(u.query)
        ip=_client_ip(self.headers,self.client_address[0]); ua=self.headers.get("User-Agent","")
        if not self._guard(ip): return
        if p.startswith("/api/") and p!="/api/health" and not WARM[0]:
            return self._j({"err":"warming","retry":True},503)
        if p=="/api/sendraw":
            k=q.get("key",[""])[0]
            with L: v=KEYS.get(k)
            uid=v["id"] if v else None
            if uid is not None: touch(uid,ip,ua)
            if ip_blocked(ip,uid,p): return self._j({"err":"IP停止中"},403)
            if not v: return self._j({"err":"キーが違う"},404)
            if not rate(ip,"send",120): return self._j({"err":"レート制限"},429)
            n=int(self.headers.get("Content-Length") or 0)
            if n>33*1024*1024: return self._j({"err":"デカすぎ"},413)
            try: code=self.rfile.read(n).decode("utf-8",errors="replace")
            except Exception: return self._j({"err":"読込失敗"},400)
            if not code.strip(): return self._j({"err":"空"},400)
            if len(code)>MAXCODE: return self._j({"err":"30MBまで"},413)
            now=time.time()
            with L:
                dq=[x for x in Q.get(k,[]) if now-x[0]<TTL or v.get("linked")]
                if len(dq)>=MAXQ: return self._j({"err":"キュー満杯"},429)
                if sum(len(c) for _,c in dq)+len(code)>35*1024*1024: return self._j({"err":"キュー容量超過"},429)
                dq.append((now,code)); Q[k]=dq
                on=now-max(SEEN.get(k,0),SEEN_UID.get(uid,0))<ONLINE
            return self._j({"ok":True,"online":on,"t":now})
        try: d=self._body()
        except Exception: return self._j({"err":"bad body"},400)
        if p.startswith("/api/"):
            with L: vv=KEYS.get(str(d.get("key") or ""))
            u0=vv["id"] if vv else None
            if u0 is not None: touch(u0,ip,ua)
            if ip_blocked(ip,u0,p): return self._j({"err":"IP停止中"},403)
        if p=="/api/health": return self._j({"ok":True})
        if p=="/api/obf/pub":
            print(f"[PUB] ip={ip} locked={d.get('locked')} kh={str(d.get('kh'))[:16]}...", flush=True)
            if not rate(ip,"obfpub",60,60): return self._j({"err":"rate"},429)
            pid,err=obf_pub(str(d.get("v") or ""),str(d.get("vh") or ""),str(d.get("data") or ""),str(d.get("kh") or ""),bool(d.get("locked")),str(d.get("name") or ""),bool(d.get("hwidlock")))
            if err: return self._j({"err":err},403 if err=="auth" else 400)
            self._j({"ok":True,"pid":pid})
        if p=="/api/obf/stat":
            if not rate(ip,"obf",180,60): return self._j({"err":"rate"},429)
            v=str(d.get("v") or "") or (q.get("v",[""])[0]); vh=str(d.get("vh") or "") or (q.get("vh",[""])[0])
            with L:
                out=[]
                for k,r in OBF_PUB.items():
                    if r.get("v")!=v: continue
                    out.append({"pid":k,"n":r.get("n",0),"hn":r.get("hn",0),
                                "last":r.get("last",0),"ua":r.get("ua",""),"ip":r.get("ip",""),
                                "on":r.get("on",True),"deny":r.get("deny",0),
                                "locked":r.get("locked",False),"size":r.get("size",0),"ts":r.get("ts",0),"name":r.get("name",""),"hwidlock":r.get("hwidlock",False),"hwid":r.get("hwid",""),"name":r.get("name","")})
            self._j({"stats":out,"quota":OBF_QUOTA})
        if p=="/api/obf/unbind":
            if not rate(ip,"obf",180,60): return self._j({"err":"rate"},429)
            _v=str(d.get("v") or ""); _pid=re.sub(r"[^0-9a-f]","",str(d.get("pid") or ""))[:32]
            with L:
                r=OBF_PUB.get(_pid)
                if not r or r.get("v")!=_v: return self._j({"err":"auth"},403)
                r["hwid"]=""; save()
            self._j({"ok":True})
        if p=="/api/obf/kill":
            if not rate(ip,"obf",180,60): return self._j({"err":"rate"},429)
            v=str(d.get("v") or "") or (q.get("v",[""])[0]); vh=str(d.get("vh") or "") or (q.get("vh",[""])[0])
            pid=re.sub(r"[^0-9a-f]","",str(d.get("pid") or ""))[:32]
            with L:
                rec=OBF_PUB.get(pid)
                if not rec or rec.get("v")!=v: return self._j({"err":"none"},404)
            obf_unpub(pid)
            self._j({"ok":True})
        if p=="/api/obf/toggle":
            if not rate(ip,"obf",180,60): return self._j({"err":"rate"},429)
            v=str(d.get("v") or "") or (q.get("v",[""])[0]); vh=str(d.get("vh") or "") or (q.get("vh",[""])[0])
            pid=re.sub(r"[^0-9a-f]","",str(d.get("pid") or ""))[:32]
            with L:
                rec=OBF_PUB.get(pid)
                if not rec or rec.get("v")!=v: return self._j({"err":"none"},404)
                rec["on"]=bool(d.get("on"))
                save()
            self._j({"ok":True,"on":bool(d.get("on"))})
        if p=="/api/obf/put":
            print(f"[PUT] ip={ip} pid={d.get('pid')} name={d.get('name')} size={len(d.get('data') or '')}", flush=True)
            if not rate(ip,"obfput",60,60): return self._j({"err":"rate"},429)
            oid,err=obf_put(str(d.get("v") or ""),str(d.get("vh") or ""),d.get("name"),d.get("data") or "",d)
            if err: return self._j({"err":err},403 if err=="auth" else 400)
            self._j({"ok":True,"id":oid})
        if p=="/api/obf/del":
            if not rate(ip,"obf",180,60): return self._j({"err":"rate"},429)
            if not obf_del(str(d.get("v") or ""),str(d.get("vh") or ""),str(d.get("id") or "")):
                return self._j({"err":"auth"},403)
            self._j({"ok":True})
        if p=="/api/oauth":
            if not rate(ip,"oauth",8,300): return self._j({"err":"試行過多。5分後に"},429)
            try: uid=int(d.get("id") or 0)
            except (TypeError,ValueError): uid=0
            with L: lock=OFAIL.get(ip,0)
            if lock>time.time(): return self._j({"err":"ロック中。15分後に"},429)
            if uid!=OWNER_UID or not owner_pass_ok(d.get("pass")):
                with L:
                    n=OFAIL.get(str(ip)+":n",0)+1; OFAIL[str(ip)+":n"]=n
                    if n>=8: OFAIL[ip]=time.time()+900; OFAIL[str(ip)+":n"]=0
                return self._j({"err":"パスワードが違う"},403)
            with L: OFAIL[str(ip)+":n"]=0
            return self._j({"ok":True,"otok":otok_new(),"exp":int(time.time()+OTOK_TTL)})
        if p=="/api/admin":
            if not rate(ip,"admin",120): return self._j({"err":"レート制限"},429)
            if not _admin_ok(str(d.get("key") or ""),str(d.get("otok") or "")): return self._j({"err":"オーナー認証が必要"},403)
            act=str(d.get("act") or "")
            if act in ("unbanpub","untimeout","clearmsgs","delposts","revoke","timeout","delmsg","sendmsg"):
                try: uid=int(d.get("id"))
                except (TypeError,ValueError): return self._j({"err":"id"},400)
                if act in ("timeout","revoke","delposts") and (is_owner(uid) or uid==OWNER_UID): return self._j({"err":"オーナーは対象外"},400)
                with L:
                    if act in ("unbanpub","untimeout"): PUBBLOCK.pop(uid,None)
                    elif act=="clearmsgs": MSGS.pop(uid,None)
                    elif act=="delposts": SCRIPTS[:]=[x for x in SCRIPTS if x.get("owner")!=uid]
                    elif act=="revoke":
                        for k in [k for k,v in KEYS.items() if v.get("id")==uid]:
                            KEYS.pop(k,None); Q.pop(k,None); SEEN.pop(k,None)
                        BYID.pop(uid,None); SEEN_UID.pop(uid,None)
                    elif act=="timeout": PUBBLOCK[uid]=time.time()+float(d.get("hours") or 24)*3600
                    elif act=="delmsg":
                        mid=str(d.get("mid") or "")
                        MSGS[uid]=[m for m in MSGS.get(uid,[]) if m.get("mid")!=mid]
                        if not MSGS[uid]: MSGS.pop(uid,None)
                    elif act=="sendmsg":
                        text=str(d.get("text") or "").strip()
                        if not text or len(text)>2000: return self._j({"err":"テキスト不正"},400)
                        lst=MSGS.setdefault(uid,[])
                        if len(lst)>=100: lst.pop(0)
                        lst.append({"mid":secrets.token_hex(4),"text":text,"ts":time.time(),"from":"admin"})
                    save()
                return self._j({"ok":True})
            if act=="clearpub":
                with L: PUBBLOCK.clear(); save()
                return self._j({"ok":True})
            if act=="ipban":
                ip0=str(d.get("ip") or "")
                try: target=int(d.get("id") or 0)
                except (TypeError,ValueError): target=0
                if not ip0: return self._j({"err":"ip無し"},400)
                if not target: return self._j({"err":"対象プレイヤーを選んでから実行"},400)
                if is_owner(target) or target==OWNER_UID: return self._j({"err":"オーナーは対象外"},400)
                with L: IPBANS[ip0]={"until":time.time()+float(d.get("hours") or 24)*3600,"uid":target}; save()
                return self._j({"ok":True})
            if act=="unbanip":
                with L: IPBANS.pop(str(d.get("ip") or ""),None); save()
                return self._j({"ok":True})
            if act=="clearip":
                with L: IPBANS.clear(); save()
                return self._j({"ok":True})
            return self._j({"err":"act"},400)
        if p=="/api/opass":
            if not rate(ip,"opass",5,600): return self._j({"err":"変更は10分に5回まで"},429)
            k=str(d.get("key") or "")
            with L: v=KEYS.get(k)
            if not v or not is_owner(v["id"]): return self._j({"err":"オーナーのみ"},403)
            old=str(d.get("old") or ""); new=str(d.get("new") or "")
            if not owner_pass_ok(old): return self._j({"err":"今のパスワードが違う"},403)
            if len(new)<4 or len(new)>128: return self._j({"err":"新パスワードは4〜128文字"},400)
            if new==old: return self._j({"err":"今と同じパスワード"},400)
            tok=set_owner_pass(new)
            return self._j({"ok":True,"otok":tok})
        if p=="/api/owner":
            if not rate(ip,"owner",30): return self._j({"err":"レート制限"},429)
            if OWNER_ID is not None and OWNER_ID!=OWNER_UID: return self._j({"err":"オーナー設定済み"},403)
            if not owner_pass_ok(d.get("pass")) and not (ADMIN_KEY and str(d.get("admin") or "")==ADMIN_KEY):
                return self._j({"err":"パスワードが違う"},403)
            with L:
                v=KEYS.get(str(d.get("key") or ""))
                if not v: return self._j({"err":"キーが違う"},404)
                OWNER_ID=v["id"]; save()
            return self._j({"ok":True,"owner":OWNER_ID,"otok":otok_new()})
        if p=="/api/key":
            if not rate(ip,"key",120): return self._j({"err":"レート制限"},429)
            try: uid=int(d.get("id"))
            except (TypeError,ValueError): return self._j({"err":"id不正"},400)
            if not 0<uid<10**12: return self._j({"err":"id不正"},400)
            provided=str(d.get("key") or ""); otok=str(d.get("otok") or "")
            admin_ok=bool(ADMIN_KEY) and str(d.get("admin") or "")==ADMIN_KEY
            with L: oldk=BYID.get(uid)
            if uid==OWNER_UID:
                if not (otok_ok(otok) or owner_pass_ok(d.get("pass")) or admin_ok or (oldk and provided==oldk)):
                    return self._j({"err":"このアカウントはパスワード保護中","guarded":True},403)
            elif is_owner(uid) and oldk and provided!=oldk and not admin_ok:
                return self._j({"err":"オーナーは現在のキーか管理コードが必要"},403)
            regen=bool(d.get("regen")) or admin_ok
            if oldk and provided!=oldk and not is_owner(uid) and uid!=OWNER_UID:
                if not rate("uid:%d"%uid,"rotate",3): return self._j({"err":"再発行が多すぎ。1時間後に"},429)
                regen=True
            with L: c=UC.get(uid)
            if not c:
                c=_fallback_profile(uid)
                with L: UC[uid]=c
                threading.Thread(target=_enrich,args=(uid,),daemon=True).start()
            with L:
                if oldk and not regen: k=oldk
                else:
                    k=new_key()
                    KEYS[k]={"id":uid,"name":c["name"],"display":c["display"],"icon":c.get("icon",""),
                             "created":time.time(),"linked":bool(KEYS.get(oldk,{}).get("linked"))}
                    BYID[uid]=k; save()
            self._j({"key":k,"id":uid,"name":c["name"],"display":c["display"],"icon":c.get("icon","")})
        if p=="/api/info":
            k=str(d.get("key") or "")
            with L:
                v=KEYS.get(k)
                if not v: return self._j({"err":"キーが違う"},404)
                now=time.time(); SEEN[k]=now; SEEN_UID[v["id"]]=now; v["linked"]=True
                ss=SESSIONS.setdefault(v["id"],{})
                for f in ("name","display","place","job","gameid","locale","character","executor","viewport","touch","keyboard"):
                    val=d.get(f)
                    if val is not None: ss[f]=str(val)[:160]
                ss["info_t"]=now; ss.setdefault("first",now)
            return self._j({"ok":True})
        if p=="/api/inbox/delete":
            with L:
                v=KEYS.get(str(d.get("key") or ""))
                if not v: return self._j({"err":"キーが違う"},404)
                uid=v["id"]; mid=str(d.get("mid") or "")
                MSGS[uid]=[m for m in MSGS.get(uid,[]) if m.get("mid")!=mid]
                if not MSGS[uid]: MSGS.pop(uid,None)
                save()
            return self._j({"ok":True})
        if p=="/api/send":
            if not rate(ip,"send",120): return self._j({"err":"レート制限"},429)
            k=str(d.get("key") or ""); code=d.get("code") or ""
            with L: v=KEYS.get(k)
            if not v: return self._j({"err":"キーが違う"},404)
            if not isinstance(code,str) or not code.strip(): return self._j({"err":"空"},400)
            if len(code)>MAXCODE: return self._j({"err":"30MBまで"},413)
            now=time.time()
            with L:
                dq=[x for x in Q.get(k,[]) if now-x[0]<TTL or v.get("linked")]
                if len(dq)>=MAXQ: return self._j({"err":"キュー満杯"},429)
                if sum(len(c) for _,c in dq)+len(code)>35*1024*1024: return self._j({"err":"キュー容量超過"},429)
                dq.append((now,code)); Q[k]=dq
                on=now-max(SEEN.get(k,0),SEEN_UID.get(v["id"],0))<ONLINE
            return self._j({"ok":True,"online":on,"t":now})
        if p=="/api/report":
            k=str(d.get("key") or "")
            with L:
                if k not in KEYS: return self._j({"err":"キーが違う"},404)
                REP[k]={"t":time.time(),"ok":bool(d.get("ok")),"err":str(d.get("err") or "")[:300]}
            return self._j({"ok":True})
        if p=="/api/scripts":
            if not rate(ip,"post",30): return self._j({"err":"レート制限"},429)
            with L: v=KEYS.get(str(d.get("key") or ""))
            if not v: return self._j({"err":"先にリンクしろ"},401)
            uid=v["id"]
            if pubblocked(uid): return self._j({"err":"公開利用停止中。個人タブは使えます","pubblocked":True},403)
            title=str(d.get("title") or "").strip(); code=d.get("code") or ""; name=str(d.get("name") or "").strip()
            if not title or len(title)>60: return self._j({"err":"タイトル不正"},400)
            if len(name)>20: return self._j({"err":"公開名は20文字まで"},400)
            if not isinstance(code,str) or not code.strip(): return self._j({"err":"空"},400)
            if len(code)>MAXPUB: return self._j({"err":"公開は3MBまで"},413)
            author=name or "匿名"
            if not is_owner(uid):
                flag,reason,sev=moderate(title,author,code)
                if flag:
                    REJECT_LOG.append({"ts":time.time(),"uid":uid,"title":title,"reason":reason,"sev":sev})
                    del REJECT_LOG[:-100]
                    if sev=="block":
                        pub_block(uid,reason)
                        return self._j({"err":"公開利用停止: "+reason,"pubblocked":True},403)
                    return self._j({"err":"投稿拒否: "+reason},400)
                h=hashlib.sha1(code.encode()).hexdigest()
                with L: dup=any(s.get("owner")==uid and hashlib.sha1(s["code"].encode()).hexdigest()==h for s in SCRIPTS)
                if dup: return self._j({"err":"同じコードは既に投稿済み"},400)
            with L:
                sid=secrets.token_hex(4)
                SCRIPTS.append({"sid":sid,"title":title,"author":author,"owner":uid,"code":code,"ts":time.time(),"execs":0})
                del SCRIPTS[:-MAXSCRIPTS]; save()
            return self._j({"ok":True,"sid":sid})
        if p=="/api/delete":
            if not rate(ip,"delete",120): return self._j({"err":"レート制限"},429)
            sid=str(d.get("sid") or "")
            with L:
                v=KEYS.get(str(d.get("key") or ""))
                if not v: return self._j({"err":"キーが違う"},404)
                s=next((x for x in SCRIPTS if x["sid"]==sid),None)
                if not s: return self._j({"err":"スクリプトが無い"},404)
                mine=s.get("owner")==v["id"]
                if not mine:
                    if not (is_owner(v["id"]) and otok_ok(str(d.get("otok") or ""))): return self._j({"err":"オーナー認証が必要"},403)
                SCRIPTS.remove(s); save()
            return self._j({"ok":True})
        if p=="/api/edit":
            with L: v=KEYS.get(str(d.get("key") or ""))
            if not v or not is_owner(v["id"]) or not otok_ok(str(d.get("otok") or "")): return self._j({"err":"オーナー認証が必要"},403)
            sid=str(d.get("sid") or "")
            with L: s=next((x for x in SCRIPTS if x["sid"]==sid),None)
            if not s: return self._j({"err":"無い"},404)
            title=str(d.get("title") or s["title"]).strip(); author=str(d.get("author") or s["author"]).strip(); code=d.get("code")
            if not title or len(title)>60: return self._j({"err":"タイトル不正"},400)
            if len(author)>20: return self._j({"err":"公開名不正"},400)
            if code is not None:
                if not isinstance(code,str) or not code.strip(): return self._j({"err":"空"},400)
                if len(code)>MAXPUB: return self._j({"err":"公開は3MBまで"},413)
                s["code"]=code
            s["title"]=title; s["author"]=author
            with L: save()
            return self._j({"ok":True})
        if p=="/api/exec":
            if not rate(ip,"send",120): return self._j({"err":"レート制限"},429)
            sid=str(d.get("sid") or ""); k=str(d.get("key") or "")
            now=time.time()
            with L:
                v=KEYS.get(k)
                if not v: return self._j({"err":"キーが違う"},404)
                if _pub_locked(v["id"]): return self._j({"err":"公開利用停止中","pubblocked":True},403)
                s=next((x for x in SCRIPTS if x["sid"]==sid),None)
                if not s: return self._j({"err":"スクリプトが無い"},404)
                dq=[x for x in Q.get(k,[]) if now-x[0]<TTL or v.get("linked")]
                if len(dq)>=MAXQ: return self._j({"err":"キュー満杯"},429)
                dq.append((now,s["code"])); Q[k]=dq; s["execs"]+=1; save()
                on=now-max(SEEN.get(k,0),SEEN_UID.get(v["id"],0))<ONLINE
            return self._j({"ok":True,"online":on,"t":now})
        if p in ("/api/saved","/api/saved/update","/api/saved/delete"):
            if not rate(ip,"save",180): return self._j({"err":"レート制限"},429)
            with L: v=KEYS.get(str(d.get("key") or ""))
            if not v: return self._j({"err":"キーが違う"},404)
            uk=str(v["id"])
            if p=="/api/saved":
                name=str(d.get("name") or "").strip(); code=d.get("code") or ""
                if not name or len(name)>40: return self._j({"err":"セーブ名不正"},400)
                if not isinstance(code,str) or not code.strip(): return self._j({"err":"空"},400)
                if len(code)>MAXSAVE: return self._j({"err":"セーブは3MBまで"},413)
                with L:
                    lst=SAVES.setdefault(uk,[])
                    if len(lst)>=MAXSAVES: return self._j({"err":"セーブ上限"},429)
                    eid=secrets.token_hex(4)
                    lst.append({"id":eid,"name":name,"code":code,"ts":time.time()}); save()
                return self._j({"ok":True,"id":eid})
            if p=="/api/saved/update":
                eid=str(d.get("id") or ""); name=str(d.get("name") or "").strip(); code=d.get("code") or ""
                if len(name)>40: return self._j({"err":"セーブ名不正"},400)
                if not isinstance(code,str) or not code.strip(): return self._j({"err":"空"},400)
                if len(code)>MAXSAVE: return self._j({"err":"セーブは3MBまで"},413)
                with L:
                    e=next((x for x in SAVES.get(uk,[]) if x["id"]==eid),None)
                    if not e: return self._j({"err":"無い"},404)
                    if name: e["name"]=name
                    e["code"]=code; e["ts"]=time.time(); save()
                return self._j({"ok":True})
            eid=str(d.get("id") or "")
            with L:
                lst=SAVES.get(uk,[])
                e=next((x for x in lst if x["id"]==eid),None)
                if not e: return self._j({"err":"無い"},404)
                lst.remove(e); save()
            return self._j({"ok":True})
        return self._j({"err":"not found"},404)

def _db_at(own, ref):
    try:
        f = _ghreq("GET", "https://api.github.com/repos/%s/%s/contents/db.json?ref=%s" % (own, GH_REPO, ref), None, 25)
        if f.get("content"):
            return json.loads(base64.b64decode(f["content"]).decode())
        c = _ghreq("GET", "https://api.github.com/repos/%s/%s/git/commits/%s" % (own, GH_REPO, ref), None, 25)
        tr = _ghreq("GET", "https://api.github.com/repos/%s/%s/git/trees/%s?recursive=1" % (own, GH_REPO, c["tree"]["sha"]), None, 25)
        sha = next((e["sha"] for e in tr.get("tree", []) if e.get("path") == "db.json"), None)
        if sha:
            r = urllib.request.Request("https://api.github.com/repos/%s/%s/git/blobs/%s" % (own, GH_REPO, sha),
                headers={"User-Agent": "Mozilla/5.0", "Authorization": "token " + GIST_TOKEN, "Accept": "application/vnd.github.raw+json"})
            with urllib.request.urlopen(r, timeout=30) as x:
                return json.loads(x.read().decode())
    except Exception:
        return None
    return None

def restore_history(limit=60):
    own = _ghrepo()
    if not own: return {"err": "GITHUB_TOKEN未設定"}
    br = _gh_branch(own)
    try:
        commits = _ghreq("GET", "https://api.github.com/repos/%s/%s/commits?path=db.json&sha=%s&per_page=%d" % (own, GH_REPO, br, max(1, min(100, limit))), None, 25)
    except Exception:
        return {"err": "履歴取得失敗"}
    added = {"keys": 0, "saves": 0, "scripts": 0, "msgs": 0, "sessions": 0}
    scanned = 0
    for c in commits:
        d = _db_at(own, c.get("sha"))
        if not isinstance(d, dict): continue
        scanned += 1
        with L:
            for k, v in (d.get("keys") or {}).items():
                if k not in KEYS and isinstance(v, dict) and v.get("id"):
                    KEYS[k] = v; added["keys"] += 1
            for u, lst in (d.get("saves") or {}).items():
                cur = SAVES.setdefault(str(u), [])
                have = {x.get("id") for x in cur}
                for x in lst:
                    if x.get("id") not in have:
                        cur.append(x); have.add(x.get("id")); added["saves"] += 1
            have = {s.get("sid") for s in SCRIPTS}
            for s in (d.get("scripts") or []):
                if s.get("sid") not in have:
                    SCRIPTS.append(s); have.add(s.get("sid")); added["scripts"] += 1
            for u, lst in (d.get("msgs") or {}).items():
                if not str(u).isdigit(): continue
                cur = MSGS.setdefault(int(u), [])
                have = {m.get("mid") for m in cur}
                for m in lst:
                    if m.get("mid") not in have:
                        cur.append(m); have.add(m.get("mid")); added["msgs"] += 1
            for u, ss in (d.get("sessions") or {}).items():
                if str(u).isdigit() and int(u) not in SESSIONS:
                    SESSIONS[int(u)] = ss; added["sessions"] += 1
            for u, tt in (d.get("seen_uid") or {}).items():
                if str(u).isdigit():
                    uu = int(u)
                    SEEN_UID[uu] = max(SEEN_UID.get(uu, 0), float(tt))
            _rebuild_byid()
    with L:
        save()
    flush_local()
    with L:
        data = snapshot()
    threading.Thread(target=db_save, args=(data,), daemon=True).start()
    return {"ok": True, "scanned": scanned, "added": added,
            "totals": {"keys": len(KEYS), "users": len(BYID), "saves": sum(len(v) for v in SAVES.values()), "posts": len(SCRIPTS)}}

def _ins_guard(u):
    try:
        host=urllib.parse.urlparse(u).hostname or ""
        if not host: return False
        for it in socket.getaddrinfo(host,None):
            a=ipaddress.ip_address(it[4][0])
            if a.is_private or a.is_loopback or a.is_link_local or a.is_reserved or a.is_multicast: return False
        return True
    except Exception:
        return False

INS_MEDIA=re.compile(r"\.(png|jpe?g|gif|webp|svg|ico|css|woff2?|ttf|mp4|webm|mp3|ogg|wav)(\?|$)",re.I)
INS_PATS=((r"discord(?:app)?\.com/api/webhooks/","Webhook"),(r"hooks\.slack\.com/services/","Slack"),
          (r"api\.telegram\.org/bot","Telegram"),(r"\bPostAsync\s*\(|\bHttpPost\s*\(","外部送信"),
          (r"\brequest\s*\(\s*\{","HTTPリクエスト"),(r"\bwritefile\s*\(|\bappendfile\s*\(","ファイル書き込み"),
          (r"\breadfile\s*\(","ファイル読取"),(r"\bgetclipboard\s*\(","クリップボード"),
          (r"\bloadstring\s*\(","動的実行"),(r"\bqueue_on_teleport\b","テレポ再実行"),
          (r"ipify|ip-api\.com|ipinfo\.io|icanhazip","IP取得"),(r"Players\.LocalPlayer","プレイヤー情報"),
          (r"\bHttpGet\s*\(|\bGetAsync\s*\(","外部取得"))

def _ins_fetch(u):
    ent=INSPECT_CACHE.get(u)
    if ent and time.time()-ent[0]<300: return dict(ent[1])
    low=u.lower()
    out={"url":u,
         "webhook_endpoint":bool(re.search(r"discord(?:app)?\.com/api/webhooks/|hooks\.slack\.com/services/|api\.telegram\.org/bot",low)),
         "ip_grabber":bool(re.search(r"ipify|ip-api\.com|ipinfo\.io|icanhazip|iplogger|grabify|webhook\.site|2no\.co",low))}
    if not re.match(r"^https?://",u,re.I):
        out.update(kind="非HTTP",role="blocked",status=0,logger=False)
        INSPECT_CACHE[u]=(time.time(),out); return dict(out)
    if not _ins_guard(u):
        out.update(kind="内部/拒否",role="blocked",status=0,logger=False)
        INSPECT_CACHE[u]=(time.time(),out); return dict(out)
    t0=time.time(); raw=b""; ct=""
    with INSPECT_SEM:
        try:
            rq=urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0","Accept":"*/*","Range":"bytes=0-524287"})
            with urllib.request.urlopen(rq,timeout=6) as x:
                ct=(x.headers.get("Content-Type") or "").split(";")[0].lower()
                raw=x.read(524288)
                out["status"]=x.status; out["final"]=x.geturl()
        except urllib.error.HTTPError as e:
            out.update(status=e.code,kind="到達不可",role="unreachable",error="HTTP %d"%e.code,
                       ms=int((time.time()-t0)*1000),logger=bool(out["webhook_endpoint"] or out["ip_grabber"]))
            INSPECT_CACHE[u]=(time.time(),out); return dict(out)
        except Exception as e:
            out.update(status=0,kind="到達不可",role="unreachable",error=str(e)[:50],
                       ms=int((time.time()-t0)*1000),logger=bool(out["webhook_endpoint"] or out["ip_grabber"]))
            INSPECT_CACHE[u]=(time.time(),out); return dict(out)
    out["ms"]=int((time.time()-t0)*1000); out["ctype"]=ct; out["size"]=len(raw)
    if ct.startswith(("image/","audio/","video/","font/")) or raw[:3] in (b"\xff\xd8\xff",b"GIF",b"ID3") or raw[:4] in (b"\x89PNG",b"RIFF",b"OggS"):
        out.update(kind="メディア",role="media",logger=bool(out["webhook_endpoint"] or out["ip_grabber"]),hits=[],nested=[])
        INSPECT_CACHE[u]=(time.time(),out); return dict(out)
    txt=raw.decode("utf-8","replace")
    if not txt or "\x00" in txt[:2000]:
        out.update(kind="バイナリ",role="binary",logger=bool(out["webhook_endpoint"] or out["ip_grabber"]),hits=[],nested=[])
        INSPECT_CACHE[u]=(time.time(),out); return dict(out)
    hits=[]
    for pat,label in INS_PATS:
        n=len(re.findall(pat,txt,re.I))
        if n: hits.append(label+("×"+str(n) if n>1 else ""))
    nested=[]
    for mm in re.finditer(r"https?://[^\s\"'<>)\]]+",txt):
        v=mm.group(0).rstrip("),.;")
        if v!=u and v not in nested: nested.append(v)
        if len(nested)>=24: break
    obf=[]
    for pat,label in ((r"luraph|moonveil|moonsec|ironbrew|obfuscator","難読化署名"),(r"bit32|bxor","bit演算"),
                      (r"[A-Za-z0-9+/]{200,}={0,2}","base64塊"),(r"getfenv","getfenv")):
        if re.search(pat,txt,re.I): obf.append(label)
    joined=" ".join(hits)
    send=("外部送信" in joined) or ("HTTPリクエスト" in joined)
    local_src=any(k in joined for k in ("ファイル読取","クリップボード","IP取得","プレイヤー情報"))
    hooky=("Webhook" in joined) or ("Slack" in joined) or ("Telegram" in joined)
    out["hits"]=hits; out["nested"]=nested; out["obf"]=" · ".join(obf)
    out["logger"]=bool(out["webhook_endpoint"] or out["ip_grabber"] or hooky or (send and local_src))
    out["kind"]="テキスト/スクリプト"
    out["role"]="logger" if out["logger"] else ("webhook" if out["webhook_endpoint"] else ("tracker" if out["ip_grabber"] else ("script" if send or "動的実行" in joined else "text")))
    out["score"]=(40 if out["logger"] else 0)+(15 if send else 0)+(8 if obf else 0)+(6 if "動的実行" in joined else 0)
    if len(INSPECT_CACHE)>400: INSPECT_CACHE.clear()
    INSPECT_CACHE[u]=(time.time(),out)
    return dict(out)

def _ins_tree(u,depth,counter):
    r=_ins_fetch(u); counter[0]+=1
    if depth>0 and r.get("nested") and counter[0]<16:
        kids=[x for x in r["nested"] if not INS_MEDIA.search(x)][:4]
        if kids:
            with concurrent.futures.ThreadPoolExecutor(max_workers=min(4,len(kids))) as ex:
                r["children"]=list(ex.map(lambda k:_ins_tree(k,depth-1,counter),kids))
    return r

def watchdog():
    global OWNER_ID
    last=0; lastflush=0; lastping=0; lastgh=time.time(); lastpersist=0
    ext=os.environ.get("RENDER_EXTERNAL_URL","")
    if ext:
        LAST_HOST[0]=ext.split("://")[-1].rstrip("/")
        try: urllib.request.urlopen(urllib.request.Request(ext.rstrip("/")+"/api/health",headers={"User-Agent":"Mozilla/5.0"}),timeout=10).read()
        except Exception: pass
    while True:
        time.sleep(2)
        try:
            now=time.time()
            if LAST_HOST[0] and now-lastping>600:
                lastping=now; h0=LAST_HOST[0]
                u0=("http://" if h0.startswith(("127.","localhost")) else "https://")+h0+"/api/health"
                try: urllib.request.urlopen(urllib.request.Request(u0,headers={"User-Agent":"Mozilla/5.0"}),timeout=10).read()
                except Exception: pass
            if DIRTY[0] and now-lastflush>5:
                DIRTY[0]=False; lastflush=now; flush_local()
            if RESTORED[0] and now-lastgh>60:
                lastgh=now
                with L: data=snapshot()
                if data.get("keys") or data.get("scripts") or data.get("saves"):
                    db_save(data)
            if now-last>30:
                last=now
                if NEED_RESTORE[0]:
                    NEED_RESTORE[0]=False
                    g=db_load()
                    if g:
                        with L:
                            for k,v in (g.get("keys") or {}).items(): KEYS.setdefault(k,v)
                            _rebuild_byid()
                            for u,lst in (g.get("saves") or {}).items(): SAVES.setdefault(str(u),lst)
                            for k,v in (g.get("msgs") or {}).items():
                                if str(k).isdigit(): MSGS.setdefault(int(k),v)
                            for k,v in (g.get("pubblock") or {}).items():
                                if str(k).isdigit(): PUBBLOCK.setdefault(int(k),float(v))
                            for k,v in (g.get("sessions") or {}).items():
                                if str(k).isdigit(): SESSIONS.setdefault(int(k),v)
                            for k,v in (g.get("seen_uid") or {}).items():
                                if str(k).isdigit(): SEEN_UID.setdefault(int(k),float(v))
                            have={s.get("sid") for s in SCRIPTS}
                            for s in (g.get("scripts") or []):
                                if s.get("sid") not in have: SCRIPTS.append(s); have.add(s.get("sid"))
                            if OWNER_ID is None: OWNER_ID=g.get("owner") or OWNER_UID
                            save()
                WARM[0]=True; RESTORED[0]=True
                flush_local()
                with L:
                    for k in list(IPBANS.keys()):
                        e=IPBANS[k]
                        if not isinstance(e,dict) or not int(e.get("uid") or 0) or float(e.get("until") or 0)<=now: IPBANS.pop(k,None)
                    for k in [k for k,v in OWNER_TOKENS.items() if v<=now]: OWNER_TOKENS.pop(k,None)
                    ips=list({ss.get("ip") for ss in SESSIONS.values() if ss.get("ip") and ss["ip"] not in GEO_CACHE})
                for ip0 in ips[:20]: geo(ip0)
                if now-lastpersist>120:
                    lastpersist=now; refresh_persist()
                with L:
                    bad=[]
                    for s in SCRIPTS:
                        if is_owner(s.get("owner")): continue
                        f0,r0,sv0=moderate(s["title"],s["author"],s["code"])
                        if f0: bad.append((s,sv0))
                    for s,sv in bad:
                        SCRIPTS.remove(s); o=s.get("owner")
                        if o and sv=="block" and not is_owner(o):
                            prev=PUBBLOCK.get(o,0); PUBBLOCK[o]=now+(7 if prev>now else 1)*86400
                    groups=defaultdict(list)
                    for s in SCRIPTS:
                        if is_owner(s.get("owner")): continue
                        groups[hashlib.sha1(s["code"].encode()).hexdigest()].append(s)
                    for h,ss in groups.items():
                        if len({x.get("owner") for x in ss})>=3:
                            for x in ss:
                                SCRIPTS.remove(x); o=x.get("owner")
                                if o and not is_owner(o): PUBBLOCK[o]=now+86400
                            bad=bad or ss
                    if bad: save()
        except Exception:
            WARM[0]=True

def main():
    try: load()
    except Exception: WARM[0]=True
    threading.Thread(target=watchdog,daemon=True).start()
    srv=ThreadingHTTPServer(("0.0.0.0",PORT),H)
    srv.daemon_threads=True
    srv.request_queue_size=128
    srv.serve_forever()

if __name__=="__main__":
    main()
