(function(){
"use strict";
var MAX=10485760;
function D(i){return document.getElementById(i);}
function fmt(n){return n>=1048576?(n/1048576).toFixed(2)+"M":n>=1024?(n/1024).toFixed(1)+"K":n+"B";}
function b64e(buf){var s="",b=new Uint8Array(buf),i;for(i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s);}
function b64d(s){var bin=atob(s),b=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b;}
function hex(b){return Array.prototype.map.call(new Uint8Array(b),function(x){return ("0"+x.toString(16)).slice(-2);}).join("");}

// 認証キーを自動生成・保存
function getVaultKey(){
 var k=localStorage.getItem("nuke_key");
 if(!k){
  var b=new Uint8Array(32);crypto.getRandomValues(b);
  k=b64e(b);localStorage.setItem("nuke_key",k);
 }
 return k;
}
function getVaultHash(){
 var sk=localStorage.getItem("nuke_sk");
 if(!sk){var b=new Uint8Array(32);crypto.getRandomValues(b);sk=b64e(b);localStorage.setItem("nuke_sk",sk);}
 return crypto.subtle.digest("SHA-256",b64d(sk)).then(function(h){return hex(h);});
}
function vault(){
 return getVaultHash().then(function(vh){return {v:getVaultKey(),vh:vh};});
}

function msg(t,k){var e=D("nkMsg");if(e){e.className="msg"+(k?" "+k:"");e.textContent=t||"";}}
function pct(v){var p=D("nkPct"),f=D("nkFill");if(p)p.textContent=(v===null?"—":Math.round(v)+"%");if(f)f.style.width=(v===null?0:Math.max(0,Math.min(100,v)))+"%";}
function stats(){var e=D("nkStats");if(!e)return;e.textContent=S.meta?("入力 "+fmt(S.meta.rawLen)+" → 出力 "+fmt(S.meta.outLen)):("入力 "+fmt(new Blob([S.src]).size));}
function uuid(k){return (k||"").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");}
function copy(t){if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(function(){msg("コピーしました","ok");});return;}var ta=document.createElement("textarea");ta.value=t;document.body.appendChild(ta);ta.select();try{document.execCommand("copy");msg("コピーしました","ok");}catch(e){}ta.remove();}

var S={tab:"obf",busy:false,worker:null,items:[],src:"",srcName:"",out:"",meta:null,pid:"",key:""};

function key32(sk,salt){
 return crypto.subtle.importKey("raw",b64d(sk),{name:"PBKDF2"},false,["deriveKey"]).then(function(b){
  return crypto.subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:120000,hash:"SHA-256"},b,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);});
}
function seal(sk,text){
 var salt=new Uint8Array(16),iv=new Uint8Array(12);
 crypto.getRandomValues(salt);crypto.getRandomValues(iv);
 return key32(sk,salt).then(function(k){return crypto.subtle.encrypt({name:"AES-GCM",iv:iv},k,new TextEncoder().encode(text));})
  .then(function(ct){var o=new Uint8Array(28+ct.byteLength);o.set(salt,0);o.set(iv,16);o.set(new Uint8Array(ct),28);return b64e(o);});
}
function unseal(sk,b64){
 var b=b64d(b64);
 return key32(sk,b.subarray(0,16)).then(function(k){return crypto.subtle.decrypt({name:"AES-GCM",iv:b.subarray(16,28)},k,b.subarray(28));})
  .then(function(p){return new TextDecoder().decode(p);});
}

function fetchList(){
 return vault().then(function(v){
  return fetch("/api/obf/list?v="+encodeURIComponent(v.v)+"&vh="+v.vh);
 }).then(function(r){
  if(!r.ok){msg("一覧取得失敗: "+r.status,"err");return null;}
  return r.json();
 }).catch(function(e){msg("一覧取得失敗: "+e.message,"err");return null;});
}

function refresh(){
 fetchList().then(function(d){
  if(!d)return;
  S.items=d.items||[];
  render();
 });
}

function render(){
 var e=D("nkList");if(!e)return;
 if(!S.items.length){e.innerHTML='<div class="ob2-e">保存されたスクリプトはありません</div>';return;}
 e.innerHTML="";
 S.items.slice().sort(function(a,b){return (b.ts||0)-(a.ts||0);}).forEach(function(it){
  var row=document.createElement("div");row.className="ob2-it";
  var n=document.createElement("div");n.className="ob2-n";
  n.textContent=it.name||"script";
  var sz=document.createElement("div");sz.className="ob2-s";
  sz.textContent=fmt(it.size||0);
  var cp=document.createElement("button");cp.className="gh sm";cp.textContent="コピー";
  cp.onclick=function(){
   var url=location.origin+"/s/"+it.pid;
   copy('loadstring(game:HttpGet("'+url+'"))()');
  };
  var de=document.createElement("button");de.className="gh sm dl";de.textContent="削除";
  de.onclick=function(){
   de.disabled=true;
   vault().then(function(v){
    return fetch("/api/obf/kill?v="+encodeURIComponent(v.v)+"&vh="+v.vh+"&pid="+it.pid);
   }).then(function(r){
    if(!r.ok){msg("削除失敗: "+r.status,"err");de.disabled=false;return;}
    msg("削除しました","ok");refresh();
   }).catch(function(e){msg("削除失敗: "+e.message,"err");de.disabled=false;});
  };
  row.appendChild(n);row.appendChild(sz);row.appendChild(cp);row.appendChild(de);
  e.appendChild(row);
 });
}

function issueObf(locked){
 if(S.busy)return;
 
 var fi=D("nkFile");
 if(fi){fi.addEventListener("change",function(e){
  var f=e.target.files&&e.target.files[0];if(!f)return;
  if(f.size>10485760){msg("10MBまで","err");return;}
  var r=new FileReader();
  r.onload=function(){if(ta)ta.value=r.result;S.src=r.result;S.srcName=f.name.replace(/\.(lua|txt|luau)$/i,"");
   var nm=D("nkName");if(nm&&!nm.value.trim())nm.value=S.srcName;stats();msg("読込完了 "+fmt(f.size),"ok");};
  r.readAsText(f);});}
var ta=D("nkCode");
 var src=(ta&&ta.value.trim())?ta.value:((D("code")||{}).value||"");
 if(!src.trim()){msg("Luaコードを入力してください","err");return;}
 if(src.length>MAX){msg("10MBまで","err");return;}
 S.src=src;S.busy=true;
 var b=D("nkRun"),b2=D("nkKeyed");if(b)b.disabled=true;if(b2)b2.disabled=true;
 msg("難読化中...");pct(0);S.out="";S.meta=null;S.pid="";S.key="";stats();
 S.worker=new Worker("/static/obf-worker.js");
 S.worker.onmessage=function(e){
  var d=e.data;
  if(d.t==="p"){pct(d.v);return;}
  if(d.t==="done"){
   S.out=d.text;S.meta=d.meta;S.key=d.key;pct(100);stats();
   var ta=D("nkCode");
   if(ta)ta.value=d.text.length>200000?d.text.slice(0,160000)+"\n\n-- 中略 --\n\n"+d.text.slice(-20000):d.text;
   publish(locked);return;
  }
  if(d.t==="error"){msg("難読化失敗: "+d.m,"err");pct(null);done();}
 };
 S.worker.onerror=function(ev){msg("ワーカー起動失敗","err");pct(null);done();};
 S.worker.postMessage({cmd:"run",src:src,seed:Math.floor(Math.random()*2e9),layers:2,effort:24,locked:locked});
 function done(){S.busy=false;if(b)b.disabled=false;if(b2)b2.disabled=false;if(S.worker){S.worker.terminate();S.worker=null;}}
}

function publish(locked){
 var b=D("nkRun"),b2=D("nkKeyed");
 function fin(){S.busy=false;if(b)b.disabled=false;if(b2)b2.disabled=false;if(S.worker){try{S.worker.terminate();}catch(e){}S.worker=null;}}
 if(!S.out){msg("出力が空","err");fin();return;}
 if(!S.key){msg("鍵が未生成","err");fin();return;}
 msg("保存中…");
 vault().then(function(v){
  return crypto.subtle.digest("SHA-256",new TextEncoder().encode(S.key)).then(function(h){
   var kh=hex(h);
   return fetch("/api/obf/pub",{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({v:v.v,vh:v.vh,data:S.out,kh:kh,locked:locked})
   });
  });
 }).then(function(r){return r.json();}).then(function(d){
  if(!d||!d.pid){msg("発行失敗","err");fin();return;}
  S.pid=d.pid;
  msg((locked?"鍵付き":"公開")+"で保存した","ok");
  var url=location.origin+"/s/"+S.pid;
  if(locked){
   copy('getgenv().SCRIPT_KEY = "'+uuid(S.key)+'"\n\nloadstring(game:HttpGet("'+url+"?k="+uuid(S.key)+'"))()');
  }else{
   copy('loadstring(game:HttpGet("'+url+'"))()');
  }
  refresh();fin();
 }).catch(function(e){msg("保存失敗","err");fin();});
}
function open(){
 var lb=D("loggerBox");if(lb)lb.style.display="none";
 var host=D("nkBox");if(!host)return;
 host.style.display="block";
 if(D("nkRoot")){refresh();return;}
 host.innerHTML='<div class="ob2" id="nkRoot">'
 +'<div class="ob2-h"><b>難読化ツール</b><span class="sp"></span><span class="ob2-pct" id="nkPct">—</span></div>'
 +
 '<label class="gh sm" style="margin-bottom:6px;cursor:pointer;">ファイルを選択<input type="file" id="nkFile" accept=".lua,.txt,.luau" style="display:none;"></label>'
 +'<textarea class="ob2-ta" id="nkCode" placeholder="-- Lua コードを貼り付け" spellcheck="false"></textarea>'
 +'<div style="display:flex;gap:6px;margin-top:6px;">'
 +'<button class="ob2-run" id="nkRun" style="flex:1;">保存（公開）</button>'
 +'<button class="gh" id="nkKeyed" style="flex:1;">保存（鍵付き）</button></div>'
 +'<div class="msg" id="nkMsg"></div>'
 +'<div class="ob2-s" id="nkStats" style="margin-top:6px;"></div>'
 +'<div class="ob2-bar"><span id="nkFill"></span></div>'
 +'<div class="ob2-list" id="nkList" style="margin-top:12px;"></div>'
 +'</div>';
 D("nkRun").onclick=function(){issueObf(false);};
 D("nkKeyed").onclick=function(){issueObf(true);};
 var ta=D("nkCode");
 ta.addEventListener("input",function(){if(!S.meta){S.src=ta.value;stats();}});
 ta.addEventListener("dragover",function(e){e.preventDefault();});
 ta.addEventListener("drop",function(e){
  e.preventDefault();var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
  if(!f)return;
  if(f.size>MAX){msg("10MBまで","err");return;}
  var r=new FileReader();
  r.onload=function(){ta.value=r.result;S.src=r.result;S.srcName=f.name.replace(/\.(lua|txt)$/i,"");stats();msg("読込完了 "+fmt(f.size),"ok");};
  r.readAsText(f);});
 var main=D("code");
 if(main&&main.value.trim()&&!S.src){ta.value=main.value;S.src=main.value;}
 stats();refresh();
}

function ensure(){
 var lb=D("loggerBtn");
 if(lb&&!D("nkBtn")){var b=document.createElement("button");b.id="nkBtn";b.className="gh";b.textContent="難読化ツール";lb.parentNode.insertBefore(b,lb.nextSibling);}
 var pb=D("nkBtn");if(pb)pb.onclick=open;
 var box=D("loggerBox");
 if(box&&!D("nkBox")){var d=document.createElement("div");d.id="nkBox";d.style.display="none";box.parentNode.insertBefore(d,box.nextSibling);}
 if(lb&&!lb.__nk){var o=lb.onclick;lb.onclick=function(){var m=D("nkBox");if(m)m.style.display="none";if(o)o.apply(this,arguments);};lb.__nk=true;}
}

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){ensure();setTimeout(ensure,600);setTimeout(ensure,1500);});
else{ensure();setTimeout(ensure,600);setTimeout(ensure,1500);}
})();
