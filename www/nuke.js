(function(){
"use strict";
var MAX=10485760;
function D(i){return document.getElementById(i);}
function fmt(n){return n>=1048576?(n/1048576).toFixed(2)+"M":n>=1024?(n/1024).toFixed(1)+"K":n+"B";}
function b64e(buf){var s="",b=new Uint8Array(buf),i;for(i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s);}
function b64d(s){var bin=atob(s),b=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b;}
function hex(b){return Array.prototype.map.call(new Uint8Array(b),function(x){return ("0"+x.toString(16)).slice(-2);}).join("");}
function uuid(k){return (k||"").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");}
function msg(t,k){var e=D("nkMsg");if(e){e.className="msg"+(k?" "+k:"");e.textContent=t||"";}}
function pct(v){var p=D("nkPct"),f=D("nkFill");if(p)p.textContent=(v===null?"—":Math.round(v)+"%");if(f)f.style.width=(v===null?0:Math.max(0,Math.min(100,v)))+"%";}
function stats(){var e=D("nkStats");if(!e)return;e.textContent=S.meta?("入力 "+fmt(S.meta.rawLen)+" → 出力 "+fmt(S.meta.outLen)):("入力 "+fmt(new Blob([S.src]).size));}
function api(p,b){return fetch(p,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json();});}
function copy(t){
 if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(function(){msg("コピーした","ok");}).catch(function(){});return;}
 var ta=document.createElement("textarea");ta.value=t;document.body.appendChild(ta);ta.select();
 try{document.execCommand("copy");msg("コピーした","ok");}catch(e){}
 ta.remove();}

var S={tab:"obf",busy:false,worker:null,items:[],src:"",srcName:"",out:"",meta:null,pid:"",key:""};

function keyStore(){try{return JSON.parse(localStorage.getItem("nk_keys")||"{}");}catch(e){return {};}}
function setKey(pid,o){var m=keyStore();m[pid]=o;localStorage.setItem("nk_keys",JSON.stringify(m));}
function delKey(pid){var m=keyStore();delete m[pid];localStorage.setItem("nk_keys",JSON.stringify(m));}

function secret(){
 var sk=localStorage.getItem("nk_sk");
 if(!sk){var b=new Uint8Array(32);crypto.getRandomValues(b);sk=b64e(b);localStorage.setItem("nk_sk",sk);}
 return crypto.subtle.digest("SHA-256",b64d(sk)).then(function(h){return {sk:sk,vh:hex(h)};});}

// ★保存が必ず通るよう、リンクが無ければ匿名に自動フォールバック（nullを返さない）
function vault(){
 return secret().then(function(s){
  var v=localStorage.getItem("nuke_key")||"";
  if(!v){
   var a=localStorage.getItem("nk_anon_id");
   if(!a){var b=new Uint8Array(12);crypto.getRandomValues(b);a="anon-"+hex(b).slice(0,20);localStorage.setItem("nk_anon_id",a);}
   v=a;
  }
  return {v:v,vh:s.vh,sk:s.sk};
 });}

function key32(sk,salt){
 return crypto.subtle.importKey("raw",b64d(sk),{name:"PBKDF2"},false,["deriveKey"]).then(function(b){
  return crypto.subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:120000,hash:"SHA-256"},b,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);});}
function seal(sk,text){
 var salt=new Uint8Array(16),iv=new Uint8Array(12);
 crypto.getRandomValues(salt);crypto.getRandomValues(iv);
 return key32(sk,salt).then(function(k){return crypto.subtle.encrypt({name:"AES-GCM",iv:iv},k,new TextEncoder().encode(text));})
  .then(function(ct){var o=new Uint8Array(28+ct.byteLength);o.set(salt,0);o.set(iv,16);o.set(new Uint8Array(ct),28);return b64e(o);});}
function unseal(sk,b64){
 var b=b64d(b64);
 return key32(sk,b.subarray(0,16)).then(function(k){return crypto.subtle.decrypt({name:"AES-GCM",iv:b.subarray(16,28)},k,b.subarray(28));})
  .then(function(p){return new TextDecoder().decode(p);});}

function snip(pid,key,locked){
 var u=location.origin+"/s/"+pid;
 if(locked&&key)return 'getgenv().SCRIPT_KEY = "'+uuid(key)+'"\n\nloadstring(game:HttpGet("'+u+"?k="+uuid(key)+'"))()';
 return 'loadstring(game:HttpGet("'+u+'"))()';}

// ★タブ排他（どちらか片方だけ表示）
function switchTab(t){
 S.tab=t;
 var ob=D("nkObf"),mg=D("nkMgr");
 if(ob)ob.style.display=(t==="obf")?"block":"none";
 if(mg)mg.style.display=(t==="mgr")?"block":"none";
 var b1=D("nkTabObf"),b2=D("nkTabMgr");
 if(b1)b1.className="gh"+(t==="obf"?" act":"");
 if(b2)b2.className="gh"+(t==="mgr"?" act":"");
 if(t==="mgr")refresh();}

function refresh(){
 return vault().then(function(v){
  return api("/api/obf/stat",{v:v.v,vh:v.vh});
 }).then(function(d){
  S.items=(d&&d.stats)||[];render();
 }).catch(function(e){S.items=[];render();msg("一覧取得失敗: "+e.message,"err");});}

function render(){
 var e=D("nkList");if(!e)return;
 if(!S.items.length){e.innerHTML='<div class="ob2-e">なし</div>';return;}
 e.innerHTML="";
 var ks=keyStore();
 S.items.slice().sort(function(a,b){return (b.ts||0)-(a.ts||0);}).forEach(function(it){
  var meta=ks[it.pid]||{};
  var row=document.createElement("div");row.className="ob2-it";
  var n=document.createElement("div");n.className="ob2-n";
  n.textContent=(it.locked?"🔒 ":"🔓 ")+(meta.name||it.pid.slice(0,8))+(it.on?"":" [停止中]");
  var sz=document.createElement("div");sz.className="ob2-s";sz.textContent=fmt(it.size||0)+" / "+(it.n||0)+"回";
  function mk(l,cls,fn){var b=document.createElement("button");b.className="gh sm"+(cls?" "+cls:"");b.textContent=l;b.onclick=fn;return b;}
  var cp=mk("コピー","",function(){copy(snip(it.pid,meta.k||"",it.locked));});
  var tg=mk(it.on?"停止":"再開","",function(){
   tg.disabled=true;
   vault().then(function(v){return api("/api/obf/toggle",{v:v.v,vh:v.vh,pid:it.pid,on:!it.on});})
    .then(function(r){tg.disabled=false;if(r&&r.ok){msg(r.on?"再開した":"停止した","ok");refresh();}else msg("失敗","err");})
    .catch(function(){tg.disabled=false;});});
  var de=mk("削除","dl",function(){
   de.disabled=true;
   vault().then(function(v){return api("/api/obf/kill",{v:v.v,vh:v.vh,pid:it.pid});})
    .then(function(){delKey(it.pid);msg("削除した","ok");refresh();})
    .catch(function(){de.disabled=false;});});
  row.appendChild(n);row.appendChild(sz);row.appendChild(cp);row.appendChild(tg);row.appendChild(de);
  e.appendChild(row);});}

function issueObf(locked){
 if(S.busy)return;
 var ta=D("nkCode");
 var src=(ta&&ta.value.trim())?ta.value:((D("code")||{}).value||"");
 if(!src.trim()){msg("Luaを入れろ","err");return;}
 if(src.length>MAX){msg("10MBまで","err");return;}
 var nm=((D("nkName")||{}).value||"").trim().replace(/[^\w.\-]/g,"-")||(locked?"keyed":"script");
 S.src=src;S.busy=true;
 var b=D("nkRun"),b2=D("nkKeyed");if(b)b.disabled=true;if(b2)b2.disabled=true;
 msg("生成中…");pct(0);S.out="";S.meta=null;S.pid="";S.key="";stats();
 S.worker=new Worker("/static/obf-worker.js");
 S.worker.onmessage=function(e){
  var d=e.data;
  if(d.t==="p"){pct(d.v);return;}
  if(d.t==="done"){
   S.out=d.text;S.meta=d.meta;S.key=d.key||"";pct(100);stats();
   var t2=D("nkCode");
   if(t2)t2.value=d.text.length>200000?d.text.slice(0,160000)+"\n\n-- 中略 --\n\n"+d.text.slice(-20000):d.text;
   publish(locked,nm);return;}
  if(d.t==="error"){pct(null);msg(d.m,"err");done();}};
 S.worker.onerror=function(ev){pct(null);msg("ワーカー起動失敗","err");done();};
 S.worker.postMessage({cmd:"run",src:src,seed:(Math.random()*2e9)|0,layers:2,effort:24,locked:locked});
 function done(){S.busy=false;if(b)b.disabled=false;if(b2)b2.disabled=false;if(S.worker){S.worker.terminate();S.worker=null;}}}

function publish(locked,name){
 var b=D("nkRun"),b2=D("nkKeyed");
 function fin(){S.busy=false;if(b)b.disabled=false;if(b2)b2.disabled=false;if(S.worker){try{S.worker.terminate();}catch(e){}S.worker=null;}}
 if(!S.out){msg("出力が空","err");fin();return;}
 if(!S.key){msg("鍵が未生成","err");fin();return;}
 if(!(window.crypto&&crypto.subtle)){msg("crypto非対応: HTTPSで開いて","err");fin();return;}
 msg("保存中…");
 try{
  vault().then(function(v){
   if(!v)throw new Error("vault未設定");
   msg("保存中…(1/3 公開)");
   return crypto.subtle.digest("SHA-256",new TextEncoder().encode(S.key)).then(function(h){
    return api("/api/obf/pub",{v:v.v,vh:v.vh,data:S.out,kh:hex(h),locked:locked});
   }).then(function(r){
    if(!r||!r.pid)throw new Error("pub失敗: "+((r&&r.err==="auth")?"認証エラー(オーナー鍵または匿名ID)":(r&&r.err)||"不明"));
    var pid=r.pid,key=S.key;
    setKey(pid,{k:key,name:name,lk:locked});
    msg("保存中…(2/3 暗号化)");
    var payload=JSON.stringify({s:S.out,k:key,p:pid,src:(S.src&&S.src.length<3000000?S.src:""),lk:locked});
    return seal(v.sk,payload).then(function(blob){
     msg("保存中…(3/3 保存)");
     return api("/api/obf/put",{v:v.v,vh:v.vh,name:name,data:blob,pid:pid});
    }).then(function(pr){
     if(pr&&pr.err)throw new Error("put失敗: "+pr.err);
     msg((locked?"鍵付き":"公開")+"で保存した","ok");
     copy(snip(pid,key,locked));
     refresh();
     return pid;
    });
   });
  }).then(function(){fin();}).catch(function(e){
   msg("保存失敗: "+(e&&e.message||e),"err");
   try{console.error("[publish]",e);}catch(_){}
   fin();
  });
 }catch(e){
  msg("保存失敗: "+(e&&e.message||e),"err");
  try{console.error("[publish-sync]",e);}catch(_){}
  fin();
 }
}

function open(){
 var lb=D("loggerBox");if(lb)lb.style.display="none";
 var host=D("nkBox");if(!host)return;
 host.style.display="block";
 if(D("nkRoot")){switchTab(S.tab);return;}
 host.innerHTML='<div class="ob2" id="nkRoot">'
 +'<div class="ob2-h"><b>UGeT NUKE</b><span class="sp"></span><span class="ob2-pct" id="nkPct">—</span></div>'
 +'<div style="display:flex;gap:6px;margin:8px 0;">'
 +'<button class="gh act" id="nkTabObf">難読化</button>'
 +'<button class="gh" id="nkTabMgr">Script管理</button></div>'
 +'<div id="nkObf">'
 +'<input class="ob2-nm" id="nkName" placeholder="名前" autocomplete="off">'
 +'<textarea class="ob2-ta" id="nkCode" placeholder="-- Luaを貼るかファイルをドロップ" spellcheck="false"></textarea>'
 +'<div style="display:flex;gap:6px;margin-top:6px;">'
 +'<button class="ob2-run" id="nkRun" style="flex:1;">難読化（公開）</button>'
 +'<button class="gh" id="nkKeyed" style="flex:1;">鍵付き発行</button></div>'
 +'<div class="msg" id="nkMsg"></div>'
 +'<div class="ob2-s" id="nkStats" style="margin-top:6px;"></div>'
 +'<div class="ob2-bar"><span id="nkFill"></span></div>'
 +'</div>'
 +'<div id="nkMgr" style="display:none;">'
 +'<div class="ob2-list" id="nkList"></div></div>'
 +'</div>';
 D("nkTabObf").onclick=function(){switchTab("obf");};
 D("nkTabMgr").onclick=function(){switchTab("mgr");};
 D("nkRun").onclick=function(){issueObf(false);};
 D("nkKeyed").onclick=function(){issueObf(true);};
 var ta=D("nkCode");
 ta.addEventListener("input",function(){if(!S.meta){S.src=ta.value;stats();}});
 ta.addEventListener("dragover",function(e){e.preventDefault();});
 ta.addEventListener("drop",function(e){
  e.preventDefault();
  var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(!f)return;
  if(f.size>MAX){msg("10MBまで","err");return;}
  var r=new FileReader();
  r.onload=function(){ta.value=r.result;S.src=r.result;S.srcName=f.name.replace(/\.(lua|txt)$/i,"");
   var nm=D("nkName");if(nm&&!nm.value.trim())nm.value=S.srcName;stats();msg("読込完了 "+fmt(f.size),"ok");};
  r.readAsText(f);});
 var main=D("code");
 if(main&&main.value.trim()&&!S.src){ta.value=main.value;S.src=main.value;}
 stats();switchTab("obf");}

function ensure(){
 var lb=D("loggerBtn");
 if(lb&&!D("nkBtn")){var b=document.createElement("button");b.id="nkBtn";b.className="gh";b.textContent="難読化ツール";lb.parentNode.insertBefore(b,lb.nextSibling);}
 var pb=D("nkBtn");if(pb)pb.onclick=open;
 var box=D("loggerBox");
 if(box&&!D("nkBox")){var d=document.createElement("div");d.id="nkBox";d.style.display="none";box.parentNode.insertBefore(d,box.nextSibling);}
 if(lb&&!lb.__nk){var o=lb.onclick;lb.onclick=function(){var m=D("nkBox");if(m)m.style.display="none";if(o)o.apply(this,arguments);};lb.__nk=true;}}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){ensure();setTimeout(ensure,600);setTimeout(ensure,1500);});
else{ensure();setTimeout(ensure,600);setTimeout(ensure,1500);}
})();
