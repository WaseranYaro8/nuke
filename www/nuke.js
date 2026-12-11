(function(){
"use strict";
var MAX=10485760;
function D(i){return document.getElementById(i);}
function fmt(n){return n>=1048576?(n/1048576).toFixed(2)+"M":n>=1024?(n/1024).toFixed(1)+"K":n+"B";}
function b64e(buf){var s="",b=new Uint8Array(buf),i;for(i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s);}
function b64d(s){var bin=atob(s),b=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b;}
function hex(b){return Array.prototype.map.call(new Uint8Array(b),function(x){return("0"+x.toString(16)).slice(-2);}).join("");}
function uuid(k){return(k||"").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
var S={hw:true,tab:"obf",busy:false,worker:null,items:[],src:"",srcName:"",out:"",meta:null,pid:"",key:"",filter:"all",q:""};
function msg(t,k){var e=D("nkMsg");if(!e)return;e.className="nk-msg"+(k?" "+k:"");e.textContent=t||"";e.style.display=t?"block":"none";}
function pct(v){var p=D("nkPct"),f=D("nkFill");if(p)p.textContent=(v===null?"待機":Math.round(v)+"%");if(f)f.style.width=(v===null?0:Math.max(0,Math.min(100,v)))+"%";}
function stats(){var e=D("nkStats");if(!e)return;
 if(S.meta){e.innerHTML='<span>入力 <b>'+fmt(S.meta.rawLen)+'</b></span><span>→</span><span>出力 <b>'+fmt(S.meta.outLen)+'</b></span>';}
 else{e.innerHTML='<span>入力 <b>'+fmt(new Blob([S.src||""]).size)+'</b></span>';}}
function copy(t,label){
 function done(){msg((label||"コピー")+"した","ok");}
 if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done).catch(function(){fallback();});return;}
 fallback();
 function fallback(){var ta=document.createElement("textarea");ta.value=t;ta.style.position="fixed";ta.style.opacity="0";document.body.appendChild(ta);ta.select();try{document.execCommand("copy");done();}catch(e){msg("コピー非対応","warn");}ta.remove();}}
function api(p,b){return fetch(p,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return{};});});}
function secret(){var sk=localStorage.getItem("nk_sk");
 if(!sk){var b=new Uint8Array(32);crypto.getRandomValues(b);sk=b64e(b);localStorage.setItem("nk_sk",sk);}
 return crypto.subtle.digest("SHA-256",b64d(sk)).then(function(h){return{sk:sk,vh:hex(h)};});}
function vault(){return secret().then(function(s){
 var v=localStorage.getItem("nk_vault");
 if(!v){var b=new Uint8Array(12);crypto.getRandomValues(b);v="v-"+hex(b);localStorage.setItem("nk_vault",v);}
 return{v:v,vh:s.vh,sk:s.sk};});}
function key32(sk,salt){return crypto.subtle.importKey("raw",b64d(sk),{name:"PBKDF2"},false,["deriveKey"]).then(function(b){
 return crypto.subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:100000,hash:"SHA-256"},b,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);});}
function seal(sk,text){var salt=new Uint8Array(16),iv=new Uint8Array(12);
 crypto.getRandomValues(salt);crypto.getRandomValues(iv);
 return key32(sk,salt).then(function(k){return crypto.subtle.encrypt({name:"AES-GCM",iv:iv},k,new TextEncoder().encode(text));})
 .then(function(ct){var o=new Uint8Array(28+ct.byteLength);o.set(salt,0);o.set(iv,16);o.set(new Uint8Array(ct),28);return b64e(o);});}
function unseal(sk,b64){var b=b64d(b64);
 return key32(sk,b.subarray(0,16)).then(function(k){return crypto.subtle.decrypt({name:"AES-GCM",iv:b.subarray(16,28)},k,b.subarray(28));})
 .then(function(p){return new TextDecoder().decode(p);});}
function snip(pid,key,locked,hw){
 var u=location.origin+"/s/"+pid;
 if(!locked||!key)return 'loadstring(game:HttpGet("'+u+'"))()';
 var k=uuid(key);
 if(!hw)return '(getgenv and getgenv() or _G).SCRIPT_KEY = "'+k+'"\n\nloadstring(game:HttpGet("'+u+"?k="+k+'"))()';
 return '(getgenv and getgenv() or _G).SCRIPT_KEY = "'+k+'"\n'
 +'local ok, H = pcall(function() return (gethwid and gethwid()) or (get_hwid and get_hwid()) or game:GetService("RbxAnalyticsService"):GetClientId() end)\n'
 +'local ID = ""\n'
 +'if ok and H then ID = tostring(H):gsub("[^%w%-_]", "") end\n\n'
 +'loadstring(game:HttpGet("'+u+"?k="+k+'&h=" .. ID))()';}
function keyStore(){try{return JSON.parse(localStorage.getItem("nk_keys")||"{}");}catch(e){return{};}}
function setKey(pid,o){var m=keyStore();m[pid]=o;try{localStorage.setItem("nk_keys",JSON.stringify(m));}catch(e){}}
function delKey(pid){var m=keyStore();delete m[pid];try{localStorage.setItem("nk_keys",JSON.stringify(m));}catch(e){}}
function switchTab(t){S.tab=t;
 var a=D("nkPaneObf"),b=D("nkPaneMgr");
 if(a)a.hidden=(t!=="obf");
 if(b)b.hidden=(t!=="mgr");
 var t1=D("nkTabObf"),t2=D("nkTabMgr");
 if(t1)t1.setAttribute("aria-selected",t==="obf"?"true":"false");
 if(t2)t2.setAttribute("aria-selected",t==="mgr"?"true":"false");
 if(t==="mgr")refresh();}
function refresh(){var e=D("nkList");
 if(e)e.innerHTML='<div class="nk-empty">読込中…</div>';
 return vault().then(function(v){return api("/api/obf/stat",{v:v.v,vh:v.vh});})
 .then(function(d){S.items=(d&&d.stats)||[];render();})
 .catch(function(){S.items=[];render();});}
function render(){var e=D("nkList");if(!e)return;
 var ks=keyStore();
 var list=S.items.slice().sort(function(a,b){return(b.ts||0)-(a.ts||0);});
 if(S.filter==="locked")list=list.filter(function(x){return x.locked;});
 if(S.filter==="open")list=list.filter(function(x){return !x.locked;});
 if(S.q){var q=S.q.toLowerCase();list=list.filter(function(x){var m=ks[x.pid]||{};return String(m.name||x.name||x.pid).toLowerCase().indexOf(q)>=0;});}
 var cnt=D("nkCount");if(cnt)cnt.textContent=list.length+"件";
 if(!list.length){e.innerHTML='<div class="nk-empty">該当なし</div>';return;}
 e.innerHTML="";
 list.forEach(function(it){
  var meta=ks[it.pid]||{};
  var name=meta.name||it.name||("script-"+String(it.pid).slice(0,6));
  var row=document.createElement("div");
  row.className="nk-row"+(it.on===false?" is-off":"");
  var badge=it.locked?'<span class="nk-badge locked">鍵付き</span>':'<span class="nk-badge open">公開</span>';
  var hwit=(it.hwidlock&&it.hwid)?'<span class="nk-badge locked">端末固定</span>':(it.hwidlock?'<span class="nk-badge">端末未固定</span>':'');
  var off=it.on===false?'<span class="nk-badge off">停止中</span>':'';
  row.innerHTML='<div class="nk-row-main">'
   +'<div class="nk-row-title">'+esc(name)+'</div>'
   +'<div class="nk-row-meta">'+badge+off
   +'<span>'+fmt(it.size||0)+'</span><span>取得 '+(it.n||0)+'</span>'
   +'<span class="nk-pid">'+esc(String(it.pid).slice(0,10))+'</span></div></div>';
  var acts=document.createElement("div");acts.className="nk-row-acts";
  function mk(l,cls,fn,title){var b=document.createElement("button");b.type="button";b.className="nk-btn sm"+(cls?" "+cls:"");b.textContent=l;if(title)b.title=title;b.onclick=fn;return b;}
  acts.appendChild(mk("コピー","primary",function(){
   var k=meta.k||"";
   if(it.locked&&!k){msg("この端末に鍵がありません","warn");return;}
   copy(snip(it.pid,k,it.locked,it.hwidlock),"スニペットをコピー");}));
  acts.appendChild(mk(it.on===false?"再開":"停止","",function(ev){
   var b=ev.currentTarget;b.disabled=true;
   vault().then(function(v){return api("/api/obf/toggle",{v:v.v,vh:v.vh,pid:it.pid,on:it.on===false});})
   .then(function(r){b.disabled=false;if(r&&r.ok){msg(r.on?"再開した":"停止した","ok");refresh();}else msg("変更に失敗","warn");})
   .catch(function(){b.disabled=false;msg("通信失敗","warn");});}));
  acts.appendChild(mk("編集","",function(){
   if(!it.id){msg("元コードが未保存です","warn");return;}
   vault().then(function(v){
    return fetch("/api/obf/get?v="+encodeURIComponent(v.v)+"&vh="+v.vh+"&id="+encodeURIComponent(it.id))
    .then(function(r){return r.json();}).then(function(d){return unseal(v.sk,d.data);});})
   .then(function(tx){var o=null;try{o=JSON.parse(tx);}catch(e){}
    if(!o||!o.src){msg("元コードなし","warn");return;}
    S.src=o.src;S.meta=null;S.out="";S.pid="";S.key="";
    var ta=D("nkCode");if(ta)ta.value=o.src;
    var nm=D("nkName");if(nm)nm.value=name;
    switchTab("obf");stats();msg("元コードを復元した","ok");})
   .catch(function(){msg("復元に失敗","warn");});}));
  if(it.hwidlock&&it.hwid){acts.appendChild(mk("HWID解除","",function(ev){
   var b=ev.currentTarget;b.disabled=true;
   vault().then(function(v){return api("/api/obf/unbind",{v:v.v,vh:v.vh,pid:it.pid});})
   .then(function(r){b.disabled=false;if(r&&r.ok){msg("端末固定を解除した","ok");refresh();}else msg("解除失敗","warn");})
   .catch(function(){b.disabled=false;});}));}
  acts.appendChild(mk("削除","danger",function(ev){
   var b=ev.currentTarget;b.disabled=true;
   vault().then(function(v){var jobs=[api("/api/obf/kill",{v:v.v,vh:v.vh,pid:it.pid})];
    if(it.id)jobs.push(api("/api/obf/del",{v:v.v,vh:v.vh,id:it.id}));
    return Promise.all(jobs);})
   .then(function(){delKey(it.pid);msg("削除した","ok");refresh();})
   .catch(function(){b.disabled=false;msg("削除に失敗","warn");});}));
  row.appendChild(acts);e.appendChild(row);});}
function readFile(f){
 if(!f)return;
 if(f.size>MAX){msg("10MBまで","err");return;}
 var r=new FileReader();
 r.onload=function(){
  var tx=String(r.result||"");
  S.src=tx;S.meta=null;S.out="";
  S.srcName=f.name.replace(/\.(lua|txt|luau)$/i,"");
  var ta=D("nkCode");if(ta)ta.value=tx;
  var nm=D("nkName");if(nm&&!nm.value.trim())nm.value=S.srcName;
  var fn=D("nkFileName");if(fn)fn.textContent=f.name+"  ("+fmt(f.size)+")";
  var dz=D("nkDrop");if(dz)dz.classList.add("has-file");
  stats();msg("読み込み完了","ok");};
 r.onerror=function(){msg("読み込み失敗","err");};
 r.readAsText(f);}
function run(locked){
 if(S.busy)return;
 var ta=D("nkCode");
 var src=(ta&&ta.value.trim())?ta.value:((D("code")||{}).value||"");
 if(!src.trim()){msg("Luaコードを入れてください","err");return;}
 if(src.length>MAX){msg("10MBまで","err");return;}
 var nmEl=D("nkName");
 var name=((nmEl&&nmEl.value)||"").trim().replace(/[^\w.\-]/g,"-")||S.srcName||(locked?"keyed":"script");
 S.src=src;S.busy=true;S.out="";S.meta=null;S.pid="";S.key="";
 var b1=D("nkRun"),b2=D("nkKeyed");
 if(b1)b1.disabled=true;if(b2)b2.disabled=true;
 var pane=D("nkPaneObf");if(pane)pane.classList.add("is-busy");
 msg(locked?"鍵付きで生成中…":"公開用に生成中…");pct(0);stats();
 try{S.worker=new Worker("/static/obf-worker.js");}
 catch(e){msg("Workerを起動できません","err");finish();return;}
 S.worker.onmessage=function(ev){
  var d=ev.data;
  if(d.t==="p"){pct(d.v);return;}
  if(d.t==="done"){
   S.out=d.text;S.meta=d.meta;S.key=d.key||"";pct(100);stats();
   publish(locked,name);return;}
  if(d.t==="error"){msg("生成失敗: "+d.m,"err");pct(null);finish();}};
 S.worker.onerror=function(){msg("Workerエラー","err");pct(null);finish();};
 S.worker.postMessage({cmd:"run",src:src,seed:(Math.random()*2e9)|0,passes:3,effort:24,locked:locked});
 function finish(){S.busy=false;if(b1)b1.disabled=false;if(b2)b2.disabled=false;
  if(pane)pane.classList.remove("is-busy");
  if(S.worker){try{S.worker.terminate();}catch(e){}S.worker=null;}}}
function publish(locked,name){
 var b1=D("nkRun"),b2=D("nkKeyed"),pane=D("nkPaneObf");
 function finish(){S.busy=false;if(b1)b1.disabled=false;if(b2)b2.disabled=false;
  if(pane)pane.classList.remove("is-busy");
  if(S.worker){try{S.worker.terminate();}catch(e){}S.worker=null;}}
 if(!S.out||!S.key){msg("生成データが不正","err");finish();return;}
 msg("公開中…");
 var V=null,PID=null,KEY=S.key;
 vault().then(function(v){V=v;
  return crypto.subtle.digest("SHA-256",new TextEncoder().encode(KEY));})
 .then(function(h){
  return api("/api/obf/pub",{v:V.v,vh:V.vh,data:S.out,kh:hex(h),locked:locked,name:name});})
 .then(function(d){
  if(!d||!d.pid)throw new Error("pub");
  PID=d.pid;S.pid=PID;
  setKey(PID,{k:KEY,name:name,lk:locked});
  msg((locked?"鍵付き":"公開")+"で保存した","ok");
  copy(snip(PID,KEY,locked,S.hw),"スニペットをコピー");
  showResult(PID,KEY,locked,S.hw);
  finish();
  refresh().catch(function(){});
  var payload=JSON.stringify({s:S.out,k:KEY,p:PID,src:(S.src&&S.src.length<2500000?S.src:""),lk:locked});
  return seal(V.sk,payload).then(function(blob){
   return api("/api/obf/put",{v:V.v,vh:V.vh,name:name,data:blob,pid:PID});})
  .then(function(){refresh().catch(function(){});})
  .catch(function(){});})
 .catch(function(){msg("公開に失敗した","err");finish();});}
function showResult(pid,key,locked,hw){
 var box=D("nkResult");if(!box)return;
 var code=snip(pid,key,locked,hw);
 box.hidden=false;
 box.innerHTML='<div class="nk-res-head"><span class="nk-badge '+(locked?"locked":"open")+'">'+(locked?(hw?"鍵付き + HWID固定":"鍵付き"):"公開")+'</span><span>loadstring</span></div>'
 +'<textarea class="nk-res-ta" readonly spellcheck="false"></textarea>'
 +'<div class="nk-res-acts"><button type="button" class="nk-btn primary sm" id="nkResCopy">スニペットをコピー</button>'
 +'<button type="button" class="nk-btn sm" id="nkResRaw">難読化コードをコピー</button></div>';
 box.querySelector("textarea").value=code;
 D("nkResCopy").onclick=function(){copy(code,"スニペットをコピー");};
 D("nkResRaw").onclick=function(){if(S.out)copy(S.out,"難読化コードをコピー");else msg("データなし","warn");};}
function open(){
 var lb=D("loggerBox");if(lb)lb.style.display="none";
 var host=D("nkBox");if(!host)return;
 host.style.display="block";
 if(D("nkRoot")){switchTab(S.tab);return;}
 host.innerHTML=''
 +'<div class="nk" id="nkRoot">'
 
 +'<header class="nk-head">'
 +'<div class="nk-title">難読化ツール</div>'
 +'<div class="nk-tabs" role="tablist">'
 +'<button type="button" class="nk-tab" id="nkTabObf" role="tab" aria-selected="true">難読化</button>'
 +'<button type="button" class="nk-tab" id="nkTabMgr" role="tab" aria-selected="false">Script管理</button>'
 +'</div>'
 +'<div class="nk-prog"><span id="nkPct">待機</span><div class="nk-bar"><i id="nkFill"></i></div></div>'
 +'</header>'
 +'<div class="nk-msg" id="nkMsg" style="display:none"></div>'
 +'<section class="nk-pane" id="nkPaneObf">'
 +'<div class="nk-grid">'
 +'<div class="nk-col">'
 +'<label class="nk-lab" for="nkName">スクリプト名</label>'
 +'<input class="nk-inp" id="nkName" placeholder="例: main-hub" autocomplete="off">'
 +'<button type="button" class="nk-drop" id="nkDrop">'
 +'<span class="nk-drop-ico" aria-hidden="true"></span>'
 +'<span class="nk-drop-txt"><b>ファイルを選ぶ</b><i>.lua / .luau / .txt ・ ドロップでも可 ・ 最大10MB</i></span>'
 +'<span class="nk-drop-name" id="nkFileName"></span>'
 +'</button>'
 +'<input type="file" id="nkFile" accept=".lua,.txt,.luau,text/plain" hidden>'
 +'<label class="nk-lab" for="nkCode">Luaコード</label>'
 +'<textarea class="nk-ta" id="nkCode" spellcheck="false" placeholder="-- ここに直接貼り付けてもOK"></textarea>'
 +'<div class="nk-stats" id="nkStats"></div>'
 +'</div>'
 +'<div class="nk-col nk-side">'
 +'<div class="nk-card">'
 +'<h4>実行</h4>'
 +'<button type="button" class="nk-btn primary block" id="nkRun">難読化して公開</button>'
 +'<button type="button" class="nk-btn ghost block" id="nkKeyed">鍵付きで発行</button>'
 +'<label class="nk-note" style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" id="nkHw" checked>鍵付きは最初に実行した端末に固定</label>'
 +'<p class="nk-note">公開はURLだけで動きます。鍵付きは <code>SCRIPT_KEY</code> を持つ人だけが動きます。</p>'
 +'</div>'
 +'<div class="nk-result" id="nkResult" hidden></div>'
 +'</div>'
 +'</div>'
 +'</section>'
 +'<section class="nk-pane" id="nkPaneMgr" hidden>'
 +'<div class="nk-mgr-bar">'
 +'<input class="nk-inp sm" id="nkSearch" placeholder="名前で検索" autocomplete="off">'
 +'<div class="nk-seg" id="nkFilter">'
 +'<button type="button" data-f="all" class="on">すべて</button>'
 +'<button type="button" data-f="open">公開</button>'
 +'<button type="button" data-f="locked">鍵付き</button>'
 +'</div>'
 +'<span class="nk-count" id="nkCount">0件</span>'
 +'<button type="button" class="nk-btn sm" id="nkReload">更新</button>'
 +'</div>'
 +'<div class="nk-list" id="nkList"></div>'
 +'</section>'
 +'</div>';
 D("nkTabObf").onclick=function(){switchTab("obf");};
 D("nkTabMgr").onclick=function(){switchTab("mgr");};
 D("nkRun").onclick=function(){run(false);};
 D("nkKeyed").onclick=function(){run(true);};
 var hc=D("nkHw");if(hc){hc.checked=S.hw;hc.onchange=function(){S.hw=hc.checked;};}
 D("nkReload").onclick=function(){refresh();};
 var dz=D("nkDrop"),fi=D("nkFile");
 dz.onclick=function(){fi.click();};
 fi.onchange=function(e){readFile(e.target.files&&e.target.files[0]);e.target.value="";};
 ["dragenter","dragover"].forEach(function(ev){dz.addEventListener(ev,function(e){e.preventDefault();e.stopPropagation();dz.classList.add("hot");});});
 ["dragleave","drop"].forEach(function(ev){dz.addEventListener(ev,function(e){e.preventDefault();e.stopPropagation();dz.classList.remove("hot");});});
 dz.addEventListener("drop",function(e){var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];readFile(f);});
 var ta=D("nkCode");
 ta.addEventListener("input",function(){if(!S.meta){S.src=ta.value;stats();}});
 ta.addEventListener("dragover",function(e){e.preventDefault();});
 ta.addEventListener("drop",function(e){e.preventDefault();var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)readFile(f);});
 var se=D("nkSearch");
 se.addEventListener("input",function(){S.q=se.value.trim();render();});
 D("nkFilter").addEventListener("click",function(e){
  var b=e.target.closest("button[data-f]");if(!b)return;
  S.filter=b.getAttribute("data-f");
  Array.prototype.forEach.call(this.querySelectorAll("button"),function(x){x.classList.toggle("on",x===b);});
  render();});
 var main=D("code");
 if(main&&main.value.trim()&&!S.src){ta.value=main.value;S.src=main.value;}
 stats();switchTab("obf");}
function ensure(){
 var lb=D("loggerBtn");
 if(lb&&!D("nkBtn")){var b=document.createElement("button");b.type="button";b.id="nkBtn";b.className="gh nk-launch";b.textContent="難読化ツール";lb.parentNode.insertBefore(b,lb.nextSibling);}
 var pb=D("nkBtn");if(pb)pb.onclick=open;
 var box=D("loggerBox");
 if(box&&!D("nkBox")){var d=document.createElement("div");d.id="nkBox";d.style.display="none";box.parentNode.insertBefore(d,box.nextSibling);}
 if(lb&&!lb.__nk){var o=lb.onclick;lb.onclick=function(){var m=D("nkBox");if(m)m.style.display="none";if(o)o.apply(this,arguments);};lb.__nk=true;}}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){ensure();setTimeout(ensure,600);setTimeout(ensure,1500);});
else{ensure();setTimeout(ensure,600);setTimeout(ensure,1500);}
})();
