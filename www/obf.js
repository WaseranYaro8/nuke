(function(){
"use strict";
var MAX=10485760;
function D(i){return document.getElementById(i);}
function fmt(n){return n>=1048576?(n/1048576).toFixed(2)+"M":n>=1024?(n/1024).toFixed(1)+"K":n+"B";}
function b64e(buf){var s="",b=new Uint8Array(buf),i;for(i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s);}
function b64d(s){var bin=atob(s),b=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b;}
function hex(buf){return Array.prototype.map.call(new Uint8Array(buf),function(x){return ("0"+x.toString(16)).slice(-2);}).join("");}
var S={busy:false,worker:null,anon:localStorage.getItem("o2_anon")==="1",locked:localStorage.getItem("o2_lock")==="1",
 items:[],plain:{},src:"",srcName:"",out:"",meta:null,pid:"",key:""};
function msg(t,k){var e=D("o2Msg");if(e){e.className="msg"+(k?" "+k:"");e.textContent=t||"";}}
function pct(v){var p=D("o2Pct"),f=D("o2Fill");
 if(p)p.textContent=(v===null?"—":Math.round(v)+"%");
 if(f)f.style.width=(v===null?0:Math.max(0,Math.min(100,v)))+"%";}
function stats(){var e=D("o2Stats");if(!e)return;
 e.textContent=S.meta?("入力 "+fmt(S.meta.rawLen)+" → 出力 "+fmt(S.meta.outLen)):("入力 "+fmt(new Blob([S.src]).size));}
function uuid(k){return (k||"").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");}
function snip(pid,key,locked){
 var u=location.origin+"/s/"+pid;
 if(locked&&key) return 'getgenv().SCRIPT_KEY = "'+uuid(key)+'"\n\nloadstring(game:HttpGet("'+u+"?k="+uuid(key)+'"))()';
 return 'loadstring(game:HttpGet("'+u+'"))()';}

function snippet(){
 var e=D("o2Snip");if(!e)return;
 if(!S.pid){e.style.display="none";e.innerHTML="";return;}
 var code=snip(S.pid,S.key,false);
 e.style.display="block";e.innerHTML="";
 var l=document.createElement("div");l.className="ob2-s";l.style.marginBottom="5px";l.textContent="loadstring";
 var ta=document.createElement("textarea");ta.className="ob2-ta";ta.style.minHeight="56px";ta.readOnly=true;ta.value=code;
 var b=document.createElement("button");b.className="gh sm";b.style.marginTop="6px";b.textContent="コピー";
 b.onclick=function(){copy(code);};
 e.appendChild(l);e.appendChild(ta);e.appendChild(b);}
function copy(t){
 if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(function(){msg("コピーした","ok");});return;}
 var ta=document.createElement("textarea");ta.value=t;document.body.appendChild(ta);ta.select();
 try{document.execCommand("copy");msg("コピーした","ok");}catch(e){}
 ta.remove();}
function secret(){
 var sk=localStorage.getItem("o2_sk");
 if(!sk){var b=new Uint8Array(32);crypto.getRandomValues(b);sk=b64e(b);localStorage.setItem("o2_sk",sk);}
 return crypto.subtle.digest("SHA-256",b64d(sk)).then(function(h){return {sk:sk,vh:hex(h)};});}
function vault(){
 return secret().then(function(s){
  var v;
  if(S.anon){
   var a=localStorage.getItem("o2_anon_id");
   if(!a){var b=new Uint8Array(12);crypto.getRandomValues(b);a="anon-"+b64e(b).replace(/[^A-Za-z0-9]/g,"").slice(0,16);localStorage.setItem("o2_anon_id",a);}
   v=a;
  }else{
   v=localStorage.getItem("nuke_key")||"";
   if(!v){msg("リンクするか匿名をON","err");return null;}
  }
  return {v:v,vh:s.vh,sk:s.sk};});}
function key32(sk,salt){
 return crypto.subtle.importKey("raw",b64d(sk),{name:"PBKDF2"},false,["deriveKey"]).then(function(b){
  return crypto.subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:120000,hash:"SHA-256"},b,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);});}
function seal(sk,text){
 var salt=new Uint8Array(16),iv=new Uint8Array(12);
 crypto.getRandomValues(salt);crypto.getRandomValues(iv);
 return key32(sk,salt).then(function(k){
  return crypto.subtle.encrypt({name:"AES-GCM",iv:iv},k,new TextEncoder().encode(text));
 }).then(function(ct){var o=new Uint8Array(28+ct.byteLength);o.set(salt,0);o.set(iv,16);o.set(new Uint8Array(ct),28);return b64e(o);});}
function unseal(sk,b64){
 var b=b64d(b64);
 return key32(sk,b.subarray(0,16)).then(function(k){
  return crypto.subtle.decrypt({name:"AES-GCM",iv:b.subarray(16,28)},k,b.subarray(28));
 }).then(function(p){return new TextDecoder().decode(p);});}
function api(p,body){
 return fetch(p,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}).then(function(r){return r.json();});}
function refresh(){
 return vault().then(function(v){
  if(!v)return;
  return fetch("/api/obf/list?v="+encodeURIComponent(v.v)+"&vh="+v.vh).then(function(r){
   if(!r.ok){S.items=[];render();return;}
   return r.json().then(function(d){S.items=d.items||[];render();});
  }).catch(function(){S.items=[];render();});});}
function render(){
 var e=D("o2List");if(!e)return;
 if(!S.items.length){e.innerHTML='<div class="ob2-e">なし</div>';return;}
 e.innerHTML="";
 S.items.slice().reverse().forEach(function(it){
  var row=document.createElement("div");row.className="ob2-it";
  var n=document.createElement("div");n.className="ob2-n";n.textContent=it.name;
  var sz=document.createElement("div");sz.className="ob2-s";sz.textContent=fmt(it.size);
  function mk(label,cls,fn){var b=document.createElement("button");b.className="gh sm"+(cls?" "+cls:"");b.textContent=label;b.onclick=fn;return b;}
  var ed=mk("編集","",function(){load(it).then(function(o){
   if(!o||!o.src){msg("元コードが保存されていない","err");return;}
   S.src=o.src;S.meta=null;S.pid="";S.key="";
   var ta=D("o2Code");if(ta)ta.value=o.src;
   var nm=D("o2Name");if(nm)nm.value=it.name;
   stats();snippet();msg("元コードを復元。編集して再難読化","ok");});});
  var cp=mk("コピー","",function(){load(it).then(function(o){if(o)copy(snip(o.p||it.pid,o.k,o.lk));});});
  var dl=mk("保存","",function(){load(it).then(function(o){
   if(!o)return;
   var a=document.createElement("a");
   a.download=/\.lua$/i.test(it.name)?it.name:it.name+".lua";
   a.href=URL.createObjectURL(new Blob([snip(o.p||it.pid,o.k,o.lk)],{type:"text/plain;charset=utf-8"}));
   a.click();setTimeout(function(){URL.revokeObjectURL(a.href);},4000);msg("保存した","ok");});});
  var st=mk("停止","",function(){
   st.disabled=true;
   vault().then(function(v){
    if(!v){st.disabled=false;return;}
    var pid=it.pid||"";
    var cur=st.textContent==="停止";
    return api("/api/obf/toggle",{v:v.v,vh:v.vh,pid:pid,on:!cur}).then(function(r){
     st.disabled=false;
     if(r&&r.ok){st.textContent=r.on?"停止":"再開";msg(r.on?"再開した":"停止した","ok");}
     else msg("対象なし","err");});});});
  var de=mk("削除","dl",function(){
   de.disabled=true;
   vault().then(function(v){
    if(!v){de.disabled=false;return;}
    return api("/api/obf/del",{v:v.v,vh:v.vh,id:it.id}).then(function(){
     delete S.plain[it.id];msg("削除した","ok");refresh();}).catch(function(){de.disabled=false;});});});
  row.appendChild(n);row.appendChild(sz);row.appendChild(ed);row.appendChild(cp);row.appendChild(dl);row.appendChild(st);row.appendChild(de);
  e.appendChild(row);});}
function load(it){
 if(S.plain[it.id])return Promise.resolve(S.plain[it.id]);
 return vault().then(function(v){
  if(!v)return null;
  return fetch("/api/obf/get?v="+encodeURIComponent(v.v)+"&vh="+v.vh+"&id="+it.id).then(function(r){
   if(!r.ok){msg("取得できない","err");refresh();return null;}
   return r.json().then(function(d){
    return unseal(v.sk,d.data).then(function(tx){
     var o=null;try{o=JSON.parse(tx);}catch(e){}
     if(!o){msg("保存形式が古い","err");return null;}
     S.plain[it.id]=o;return o;
    }).catch(function(){msg("この端末では復号できない","err");return null;});});
  }).catch(function(){msg("通信失敗","err");return null;});});}
function store(name,text,key,pid,src){
 return vault().then(function(v){
  if(!v)return false;
  return crypto.subtle.digest("SHA-256",new TextEncoder().encode(key)).then(function(h){
   return api("/api/obf/pub",{v:v.v,vh:v.vh,data:text,kh:hex(h),locked:locked});
  }).then(function(d){
   var p=d.pid||"";
   var payload=JSON.stringify({s:text,k:key,p:p,src:(src.length<3000000?src:""),lk:false});
   return seal(v.sk,payload).then(function(blob){
    return api("/api/obf/put",{v:v.v,vh:v.vh,name:name,data:blob,pid:p});
   }).then(function(r){
    if(r.err){msg(r.err==="size"?"10MBまで":r.err==="count"?"上限":r.err==="total"?"容量上限":"保存できない","err");return null;}
    S.plain[r.id]={s:text,k:key,p:p,src:src,lk:false};
    return refresh().then(function(){return p;});
   });
  }).catch(function(){msg("保存できない","err");return null;});});}
function nameOf(){
 var el=D("o2Name");
 var n=(el&&el.value||"").trim().replace(/[^\w.\-]/g,"-").replace(/^-+|-+$/g,"");
 return n||S.srcName||"UGeT-NUKE";}
function run(){
 if(S.busy)return;
 var src=S.src;
 if(!src||!src.trim()){msg("ファイルかLuaを入れろ","err");return;}
 if(src.length>MAX){msg("10MBまで","err");return;}
 S.busy=true;
 var b=D("o2Run");if(b)b.disabled=true;
 msg("");pct(0);S.out="";S.meta=null;S.pid="";S.key="";snippet();stats();
 S.worker=new Worker("/static/obf-worker.js");
 S.worker.onmessage=function(e){
  var d=e.data;
  if(d.t==="p"){pct(d.v);return;}
  if(d.t==="done"){
   S.out=d.text;S.meta=d.meta;S.key=d.key;pct(100);stats();
   var ta=D("o2Code");
   if(ta)ta.value=d.text.length>200000?d.text.slice(0,160000)+"\n\n-- 中略 --\n\n"+d.text.slice(-20000):d.text;
   store(nameOf(),d.text,d.key,"",src).then(function(p){
    if(p){S.pid=p;msg("完了","ok");snippet();}
    S.busy=false;if(b)b.disabled=false;
    if(S.worker){S.worker.terminate();S.worker=null;}});
   return;}
  if(d.t==="error"){
   pct(null);msg(d.m,"err");S.busy=false;if(b)b.disabled=false;
   if(S.worker){S.worker.terminate();S.worker=null;}}};
 S.worker.onerror=function(){pct(null);msg("ワーカー起動失敗","err");S.busy=false;if(b)b.disabled=false;};
 S.worker.postMessage({cmd:"run",src:src,seed:(Math.random()*2e9)|0,layers:2,effort:24,locked:false});}
function setSrc(tx,nm){
 S.src=tx;S.srcName=(nm||"").replace(/\.(lua|txt)$/i,"");
 var el=D("o2Name");if(el&&S.srcName&&!el.value.trim())el.value=S.srcName;
 var ta=D("o2Code");if(ta)ta.value=tx.length>200000?tx.slice(0,160000)+"\n\n-- 中略 --\n\n"+tx.slice(-20000):tx;
 S.meta=null;stats();}
function pick(f){
 if(!f)return;
 if(f.size>MAX){msg("10MBまで","err");return;}
 msg("読込中…");
 var r=new FileReader();
 r.onload=function(){
  try{setSrc(new TextDecoder("utf-8",{fatal:false}).decode(r.result),f.name);msg("読込完了 "+fmt(f.size),"ok");}
  catch(e){msg("読込失敗","err");}};
 r.onerror=function(){msg("読めない","err");};
 r.readAsArrayBuffer(f);}
function open(){
 var lb=D("loggerBox");if(lb)lb.style.display="none";
 var lc=D("loggerClose");if(lc)lc.style.display="none";
 var host=D("obfBox");if(!host)return;
 host.style.display="block";
 if(D("o2Root")){refresh();return;}
 host.innerHTML='<div class="ob2" id="o2Root">'
 +'<div class="ob2-h"><b>難読化</b><span class="sp"></span>'
 +'<label class="ob2-an"><input type="checkbox" id="o2Anon"><i></i>匿名</label>'
 +'<span class="ob2-pct" id="o2Pct">—</span></div>'
 +'<input class="ob2-nm" id="o2Name" placeholder="ファイル名" autocomplete="off">'
 +'<div class="ob2-drop" id="o2Drop">ファイルをドロップ / タップで選択（10MB）</div>'
 +'<input type="file" id="o2File" accept=".lua,.txt,text/plain" style="display:none">'
 +'<div class="ob2-bar"><span id="o2Fill"></span></div>'
 +'<button class="ob2-run" id="o2Run">難読化</button>'
 +'<div class="msg" id="o2Msg"></div>'
 +'<div class="ob2-s" id="o2Stats" style="margin-top:6px"></div>'
 +'<div id="o2Snip" style="display:none;margin-top:8px"></div>'
 +'<textarea class="ob2-ta" id="o2Code" placeholder="-- 結果がここに出る / 直接Luaを貼ってもよい" spellcheck="false"></textarea>'
 +'<div class="ob2-list" id="o2List"></div></div>';
 var an=D("o2Anon");an.checked=S.anon;
 an.onchange=function(){S.anon=this.checked;localStorage.setItem("o2_anon",this.checked?"1":"0");S.plain={};refresh();};
 var dz=D("o2Drop"),fi=D("o2File");
 dz.onclick=function(){fi.click();};
 fi.onchange=function(e){pick(e.target.files[0]);e.target.value="";};
 ["dragenter","dragover"].forEach(function(ev){dz.addEventListener(ev,function(e){e.preventDefault();e.stopPropagation();dz.classList.add("hot");});});
 ["dragleave","drop"].forEach(function(ev){dz.addEventListener(ev,function(e){e.preventDefault();e.stopPropagation();dz.classList.remove("hot");});});
 dz.addEventListener("drop",function(e){var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)pick(f);});
 var ta=D("o2Code");
 ta.addEventListener("input",function(){if(!S.meta){S.src=ta.value;stats();}});
 ta.addEventListener("dragover",function(e){e.preventDefault();});
 ta.addEventListener("drop",function(e){e.preventDefault();var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)pick(f);});
 D("o2Run").onclick=function(){
  if(S.meta){var t=ta.value;if(t&&t.trim()){S.src=t;S.meta=null;}}
  else{S.src=ta.value||S.src;}
  run();};
 var main=D("code");
 if(main&&main.value.trim()&&!S.src)setSrc(main.value,"");
 stats();refresh();}
function ensure(){
 var lb=D("loggerBtn");
 if(lb&&!D("obfBtn")){var b=document.createElement("button");b.id="obfBtn";b.className="gh";b.textContent="難読化";lb.parentNode.insertBefore(b,lb.nextSibling);}
 var pb=D("obfBtn");if(pb)pb.onclick=open;
 var box=D("loggerBox");
 if(box&&!D("obfBox")){var d=document.createElement("div");d.id="obfBox";d.style.display="none";box.parentNode.insertBefore(d,box.nextSibling);}
 if(lb&&!lb.__obfR){var o=lb.onclick;lb.onclick=function(){var ob=D("obfBox");if(ob)ob.style.display="none";if(o)o.apply(this,arguments);};lb.__obfR=true;}}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){ensure();setTimeout(ensure,600);});
else{ensure();setTimeout(ensure,600);}
})();
