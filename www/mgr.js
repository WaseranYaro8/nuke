(function(){
"use strict";
function D(i){return document.getElementById(i);}
function hex(b){return Array.prototype.map.call(new Uint8Array(b),function(x){return ("0"+x.toString(16)).slice(-2);}).join("");}
function b64e(buf){var s="",b=new Uint8Array(buf),i;for(i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s);}
function b64d(s){var bin=atob(s),b=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b;}
function uuid(k){return (k||"").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");}
function fmt(n){return n>=1048576?(n/1048576).toFixed(1)+"M":n>=1024?(n/1024).toFixed(1)+"K":n+"B";}
var M={busy:false,worker:null,items:[],src:""};
function keys(){try{return JSON.parse(localStorage.getItem("o2_keys")||"{}");}catch(e){return {};}}
function setKey(pid,o){var m=keys();m[pid]=o;localStorage.setItem("o2_keys",JSON.stringify(m));}
function delKey(pid){var m=keys();delete m[pid];localStorage.setItem("o2_keys",JSON.stringify(m));}
function msg(t,k){var e=D("mgMsg");if(e){e.className="msg"+(k?" "+k:"");e.textContent=t||"";}}
function api(p,b){return fetch(p,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json();});}
function secret(){
 var sk=localStorage.getItem("o2_sk");
 if(!sk){var b=new Uint8Array(32);crypto.getRandomValues(b);sk=b64e(b);localStorage.setItem("o2_sk",sk);}
 return crypto.subtle.digest("SHA-256",b64d(sk)).then(function(h){return {sk:sk,vh:hex(h)};});}
function vault(){
 return secret().then(function(s){
  var anon=localStorage.getItem("o2_anon")==="1",v;
  if(anon){
   var a=localStorage.getItem("o2_anon_id");
   if(!a){var b=new Uint8Array(12);crypto.getRandomValues(b);a="anon-"+b64e(b).replace(/[^A-Za-z0-9]/g,"").slice(0,16);localStorage.setItem("o2_anon_id",a);}
   v=a;
  }else{v=localStorage.getItem("nuke_key")||"";if(!v){msg("リンクするか匿名をON","err");return null;}}
  return {v:v,vh:s.vh};});}
function snippet(pid){
 var o=keys()[pid];
 if(!o||!o.k)return null;
 var u=location.origin+"/s/"+pid+"?k="+uuid(o.k);
 return 'getgenv().SCRIPT_KEY = "'+uuid(o.k)+'"\n\nloadstring(game:HttpGet("'+u+'"))()';}
function copy(t){
 if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(function(){msg("コピーした","ok");});return;}
 var ta=document.createElement("textarea");ta.value=t;document.body.appendChild(ta);ta.select();
 try{document.execCommand("copy");msg("コピーした","ok");}catch(e){}
 ta.remove();}
function refresh(){
 return vault().then(function(v){
  if(!v)return;
  return api("/api/obf/stat",{v:v.v,vh:v.vh}).then(function(d){
   M.items=(d.stats||[]).filter(function(x){return x.locked;});
   render();
  }).catch(function(){M.items=[];render();});});}
function render(){
 var e=D("mgList");if(!e)return;
 if(!M.items.length){e.innerHTML='<div class="ob2-e">鍵付きは未発行</div>';return;}
 e.innerHTML="";
 M.items.slice().sort(function(a,b){return (b.ts||0)-(a.ts||0);}).forEach(function(it){
  var meta=keys()[it.pid]||{};
  var row=document.createElement("div");row.className="ob2-it";
  var n=document.createElement("div");n.className="ob2-n";
  n.textContent=(meta.name||it.pid.slice(0,8))+(it.on?"":"  [停止中]");
  var sz=document.createElement("div");sz.className="ob2-s";sz.textContent=fmt(it.size||0)+" / "+(it.n||0)+"回";
  function mk(l,cls,fn){var b=document.createElement("button");b.className="gh sm"+(cls?" "+cls:"");b.textContent=l;b.onclick=fn;return b;}
  var cp=mk("コピー","",function(){
   var s=snippet(it.pid);
   if(!s){msg("この端末に鍵が無い","err");return;}
   copy(s);});
  var tg=mk(it.on?"停止":"再開","",function(){
   tg.disabled=true;
   vault().then(function(v){
    if(!v){tg.disabled=false;return;}
    return api("/api/obf/toggle",{v:v.v,vh:v.vh,pid:it.pid,on:!it.on}).then(function(r){
     tg.disabled=false;
     if(r&&r.ok){msg(r.on?"再開した":"停止した","ok");refresh();}else msg("対象なし","err");});});});
  var de=mk("削除","dl",function(){
   de.disabled=true;
   vault().then(function(v){
    if(!v){de.disabled=false;return;}
    return api("/api/obf/kill",{v:v.v,vh:v.vh,pid:it.pid}).then(function(r){
     delKey(it.pid);msg("削除した","ok");refresh();});});});
  row.appendChild(n);row.appendChild(sz);row.appendChild(cp);row.appendChild(tg);row.appendChild(de);
  e.appendChild(row);});}
function issue(){
 if(M.busy)return;
 var ta=D("mgCode");
 var src=(ta&&ta.value.trim())?ta.value:((D("code")||{}).value||"");
 if(!src.trim()){msg("Luaを入れろ","err");return;}
 if(src.length>10485760){msg("10MBまで","err");return;}
 var nm=((D("mgName")||{}).value||"").trim().replace(/[^\w.\-]/g,"-")||"keyed";
 M.busy=true;var b=D("mgIssue");if(b)b.disabled=true;
 msg("生成中…");
 M.worker=new Worker("/static/obf-worker.js");
 M.worker.onmessage=function(e){
  var d=e.data;
  if(d.t==="p"){var pe=D("mgPct");if(pe)pe.textContent=Math.round(d.v)+"%";return;}
  if(d.t==="done"){
   var key=d.key;
   vault().then(function(v){
    if(!v){M.busy=false;if(b)b.disabled=false;return;}
    return crypto.subtle.digest("SHA-256",new TextEncoder().encode(key)).then(function(h){
     return api("/api/obf/pub",{v:v.v,vh:v.vh,data:d.text,kh:hex(h),locked:true});
    }).then(function(r){
     if(r.pid){setKey(r.pid,{k:key,name:nm});msg("発行した","ok");
      var s=snippet(r.pid);if(s)copy(s);refresh();}
     else msg(r.err||"発行失敗","err");
     M.busy=false;if(b)b.disabled=false;
     if(M.worker){M.worker.terminate();M.worker=null;}});});
   return;}
  if(d.t==="error"){msg(d.m,"err");M.busy=false;if(b)b.disabled=false;
   if(M.worker){M.worker.terminate();M.worker=null;}}};
 M.worker.onerror=function(){msg("ワーカー起動失敗","err");M.busy=false;if(b)b.disabled=false;};
 M.worker.postMessage({cmd:"run",src:src,seed:(Math.random()*2e9)|0,layers:2,effort:24,locked:true});}
function open(){
 var lb=D("loggerBox");if(lb)lb.style.display="none";
 var ob=D("obfBox");if(ob)ob.style.display="none";
 var host=D("mgrBox");if(!host)return;
 host.style.display="block";
 if(D("mgRoot")){refresh();return;}
 host.innerHTML='<div class="ob2" id="mgRoot">'
 +'<div class="ob2-h"><b>Script管理</b><span class="sp"></span>'
 +'<span class="ob2-pct" id="mgPct">—</span></div>'
 +'<input class="ob2-nm" id="mgName" placeholder="名前" autocomplete="off">'
 +'<textarea class="ob2-ta" id="mgCode" placeholder="-- 鍵付きで発行するLua（空ならエディタの内容）" spellcheck="false"></textarea>'
 +'<button class="ob2-run" id="mgIssue">鍵付きで発行</button>'
 +'<div class="msg" id="mgMsg"></div>'
 +'<div class="ob2-list" id="mgList"></div></div>';
 D("mgIssue").onclick=issue;
 refresh();}
function ensure(){
 var ob=D("obfBtn");
 if(ob&&!D("mgrBtn")){
  var b=document.createElement("button");b.id="mgrBtn";b.className="gh";b.textContent="Script管理";
  ob.parentNode.insertBefore(b,ob.nextSibling);}
 var mb=D("mgrBtn");if(mb)mb.onclick=open;
 var box=D("obfBox")||D("loggerBox");
 if(box&&!D("mgrBox")){var d=document.createElement("div");d.id="mgrBox";d.style.display="none";box.parentNode.insertBefore(d,box.nextSibling);}
 var lb=D("loggerBtn");
 if(lb&&!lb.__mgr){var o=lb.onclick;lb.onclick=function(){var m=D("mgrBox");if(m)m.style.display="none";if(o)o.apply(this,arguments);};lb.__mgr=true;}
 var obb=D("obfBtn");
 if(obb&&!obb.__mgr){var o2=obb.onclick;obb.onclick=function(){var m=D("mgrBox");if(m)m.style.display="none";if(o2)o2.apply(this,arguments);};obb.__mgr=true;}}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){ensure();setTimeout(ensure,700);setTimeout(ensure,1600);});
else{ensure();setTimeout(ensure,700);setTimeout(ensure,1600);}
})();
