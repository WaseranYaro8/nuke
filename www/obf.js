(function(){
"use strict";
var MAX=10485760;
function D(i){return document.getElementById(i);}
function fmt(n){return n>=1048576?(n/1048576).toFixed(1)+"M":n>=1024?(n/1024).toFixed(0)+"K":n+"B";}
function b64e(buf){var s="",b=new Uint8Array(buf),i,ch=8192;
 for(i=0;i<b.length;i+=ch)s+=String.fromCharCode.apply(null,b.subarray(i,i+ch));
 return btoa(s);}
function b64d(s){var bin=atob(s),b=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b;}
var S={busy:false,worker:null,anon:localStorage.getItem("o2_anon")==="1",items:[],plain:{}};
function msg(t,k){var e=D("o2Msg");if(e){e.className="msg"+(k?" "+k:"");e.textContent=t||"";}}
function pct(v){var p=D("o2Pct"),f=D("o2Fill");
 if(p)p.textContent=(v===null?"—":Math.round(v)+"%");
 if(f)f.style.width=(v===null?0:Math.max(0,Math.min(100,v)))+"%";}
function secret(){
 var sk=localStorage.getItem("o2_sk");
 if(!sk){var b=new Uint8Array(32);crypto.getRandomValues(b);sk=b64e(b);localStorage.setItem("o2_sk",sk);}
 return crypto.subtle.digest("SHA-256",b64d(sk)).then(function(h){
  return {sk:sk,vh:Array.prototype.map.call(new Uint8Array(h),function(x){return ("0"+x.toString(16)).slice(-2);}).join("")};});
}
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
  return {v:v,vh:s.vh,sk:s.sk};
 });
}
function key32(sk,salt){
 return crypto.subtle.importKey("raw",b64d(sk),{name:"PBKDF2"},false,["deriveKey"]).then(function(base){
  return crypto.subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:120000,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);});
}
function seal(sk,text){
 var salt=new Uint8Array(16),iv=new Uint8Array(12);
 crypto.getRandomValues(salt);crypto.getRandomValues(iv);
 return key32(sk,salt).then(function(k){
  return crypto.subtle.encrypt({name:"AES-GCM",iv:iv},k,new TextEncoder().encode(text));
 }).then(function(ct){
  var out=new Uint8Array(28+ct.byteLength);
  out.set(salt,0);out.set(iv,16);out.set(new Uint8Array(ct),28);
  return b64e(out);});
}
function unseal(sk,b64){
 var b=b64d(b64);
 return key32(sk,b.subarray(0,16)).then(function(k){
  return crypto.subtle.decrypt({name:"AES-GCM",iv:b.subarray(16,28)},k,b.subarray(28));
 }).then(function(pt){return new TextDecoder().decode(pt);});
}
function refresh(){
 return vault().then(function(v){
  if(!v)return;
  return fetch("/api/obf/list?v="+encodeURIComponent(v.v)+"&vh="+v.vh).then(function(r){
   if(!r.ok){S.items=[];render();return;}
   return r.json().then(function(d){S.items=d.items||[];render();});
  }).catch(function(){S.items=[];render();});
 });
}
function render(){
 var e=D("o2List");if(!e)return;
 if(!S.items.length){e.innerHTML='<div class="ob2-e">なし</div>';return;}
 e.innerHTML="";
 S.items.slice().reverse().forEach(function(it){
  var row=document.createElement("div");row.className="ob2-it";
  var n=document.createElement("div");n.className="ob2-n";n.textContent=it.name;
  var sz=document.createElement("div");sz.className="ob2-s";sz.textContent=fmt(it.size);
  var cp=document.createElement("button");cp.className="gh sm";cp.textContent="コピー";
  var dl=document.createElement("button");dl.className="gh sm";dl.textContent="保存";
  var de=document.createElement("button");de.className="gh sm dl";de.textContent="削除";
  cp.onclick=function(){load(it).then(function(tx){
   if(tx==null)return;
   if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(tx).then(function(){msg("コピーした","ok");});}
   else{var ta=document.createElement("textarea");ta.value=tx;document.body.appendChild(ta);ta.select();try{document.execCommand("copy");msg("コピーした","ok");}catch(x){}ta.remove();}
  });};
  dl.onclick=function(){load(it).then(function(tx){
   if(tx==null)return;
   var a=document.createElement("a");
   a.download=/\.lua$/i.test(it.name)?it.name:it.name+".lua";
   a.href=URL.createObjectURL(new Blob([tx],{type:"text/plain;charset=utf-8"}));
   a.click();setTimeout(function(){URL.revokeObjectURL(a.href);},4000);
   msg("保存した","ok");});};
  de.onclick=function(){
   de.disabled=true;
   vault().then(function(v){
    if(!v){de.disabled=false;return;}
    return fetch("/api/obf/del",{method:"POST",headers:{"Content-Type":"application/json"},
     body:JSON.stringify({v:v.v,vh:v.vh,id:it.id})}).then(function(){
      delete S.plain[it.id];msg("削除した","ok");refresh();
     }).catch(function(){de.disabled=false;});
   });};
  row.appendChild(n);row.appendChild(sz);row.appendChild(cp);row.appendChild(dl);row.appendChild(de);
  e.appendChild(row);
 });
}
function load(it){
 if(S.plain[it.id])return Promise.resolve(S.plain[it.id]);
 return vault().then(function(v){
  if(!v)return null;
  return fetch("/api/obf/get?v="+encodeURIComponent(v.v)+"&vh="+v.vh+"&id="+it.id).then(function(r){
   if(!r.ok){msg("取得できない","err");refresh();return null;}
   return r.json().then(function(d){
    return unseal(v.sk,d.data).then(function(tx){S.plain[it.id]=tx;return tx;})
     .catch(function(){msg("この端末では復号できない","err");return null;});});
  }).catch(function(){msg("通信失敗","err");return null;});
 });
}
function store(name,text){
 return vault().then(function(v){
  if(!v)return false;
  return seal(v.sk,text).then(function(blob){
   return fetch("/api/obf/put",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({v:v.v,vh:v.vh,name:name,data:blob})});
  }).then(function(r){return r.json();}).then(function(d){
   if(d.err){
    msg(d.err==="size"?"10MBまで":d.err==="count"?"上限に達した":d.err==="total"?"容量上限":"保存できない","err");
    return false;}
   S.plain[d.id]=text;
   return refresh().then(function(){return true;});
  }).catch(function(){msg("保存できない","err");return false;});
 });
}
function nameOf(){
 var el=D("o2Name");
 var n=(el&&el.value||"").trim().replace(/[^\w.\-]/g,"-").replace(/^-+|-+$/g,"");
 return n||"UGeT-NUKE";
}
function sourceOf(){
 var ta=D("o2Code");
 var v=ta?ta.value:"";
 if(v&&v.trim())return v;
 var main=D("code");
 return main?main.value:"";
}
function run(src,name){
 if(S.busy)return;
 if(!src||!src.trim()){msg("Luaを貼るかファイルを落とせ","err");return;}
 if(src.length>MAX){msg("10MBまで","err");return;}
 S.busy=true;
 var b=D("o2Run");if(b)b.disabled=true;
 msg("");pct(0);
 S.worker=new Worker("/static/obf-worker.js");
 S.worker.onmessage=function(e){
  var d=e.data;
  if(d.t==="p"){pct(d.v);return;}
  if(d.t==="done"){
   pct(100);
   store(name,d.text).then(function(ok){
    if(ok)msg("完了","ok");
    S.busy=false;if(b)b.disabled=false;
    if(S.worker){S.worker.terminate();S.worker=null;}
   });
   return;
  }
  if(d.t==="error"){
   pct(null);msg(d.m,"err");
   S.busy=false;if(b)b.disabled=false;
   if(S.worker){S.worker.terminate();S.worker=null;}
  }
 };
 S.worker.onerror=function(){pct(null);msg("ワーカー起動失敗","err");S.busy=false;if(b)b.disabled=false;};
 S.worker.postMessage({cmd:"run",src:src,seed:(Math.random()*2e9)|0,effort:24});
}
function pick(f){
 if(!f)return;
 if(f.size>MAX){msg("10MBまで","err");return;}
 var el=D("o2Name");
 if(el&&!el.value.trim())el.value=f.name.replace(/\.(lua|txt)$/i,"");
 var r=new FileReader();
 r.onload=function(){
  var tx=String(r.result||"");
  var ta=D("o2Code");if(ta)ta.value=tx;
  run(tx,nameOf());
 };
 r.onerror=function(){msg("読めない","err");};
 r.readAsText(f);
}
function open(){
 var lb=D("loggerBox");if(lb)lb.style.display="none";
 var lc=D("loggerClose");if(lc)lc.style.display="none";
 var host=D("obfBox");if(!host)return;
 host.style.display="block";
 if(D("o2Root")){
  var ta0=D("o2Code"),m0=D("code");
  if(ta0&&!ta0.value.trim()&&m0&&m0.value.trim())ta0.value=m0.value;
  refresh();return;
 }
 host.innerHTML='<div class="ob2" id="o2Root">'
 +'<div class="ob2-h"><b>難読化</b><span class="sp"></span>'
 +'<label class="ob2-an"><input type="checkbox" id="o2Anon"><i></i>匿名</label>'
 +'<span class="ob2-pct" id="o2Pct">—</span></div>'
 +'<input class="ob2-nm" id="o2Name" placeholder="ファイル名" autocomplete="off">'
 +'<textarea class="ob2-ta" id="o2Code" placeholder="-- Luaを貼る / .lua .txt をドラッグ&ドロップ" spellcheck="false"></textarea>'
 +'<div class="ob2-drop" id="o2Drop">ファイルをドロップ / タップで選択（10MB）</div>'
 +'<input type="file" id="o2File" accept=".lua,.txt,text/plain" style="display:none">'
 +'<div class="ob2-bar"><span id="o2Fill"></span></div>'
 +'<button class="ob2-run" id="o2Run">難読化</button>'
 +'<div class="msg" id="o2Msg"></div>'
 +'<div class="ob2-list" id="o2List"></div></div>';
 var m=D("code"),ta=D("o2Code");
 if(ta&&m&&m.value.trim())ta.value=m.value;
 var an=D("o2Anon");an.checked=S.anon;
 an.onchange=function(){S.anon=this.checked;localStorage.setItem("o2_anon",this.checked?"1":"0");S.plain={};refresh();};
 var dz=D("o2Drop"),fi=D("o2File");
 dz.onclick=function(){fi.click();};
 fi.onchange=function(e){pick(e.target.files[0]);e.target.value="";};
 ["dragenter","dragover"].forEach(function(ev){dz.addEventListener(ev,function(e){e.preventDefault();e.stopPropagation();dz.classList.add("hot");});});
 ["dragleave","drop"].forEach(function(ev){dz.addEventListener(ev,function(e){e.preventDefault();e.stopPropagation();dz.classList.remove("hot");});});
 dz.addEventListener("drop",function(e){var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)pick(f);});
 ta.addEventListener("dragover",function(e){e.preventDefault();});
 ta.addEventListener("drop",function(e){e.preventDefault();var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)pick(f);});
 D("o2Run").onclick=function(){run(sourceOf(),nameOf());};
 refresh();
}
function ensure(){
 var lb=D("loggerBtn");
 if(lb&&!D("obfBtn")){
  var b=document.createElement("button");b.id="obfBtn";b.className="gh";b.textContent="難読化";
  lb.parentNode.insertBefore(b,lb.nextSibling);
 }
 var pb=D("obfBtn");if(pb)pb.onclick=open;
 var box=D("loggerBox");
 if(box&&!D("obfBox")){
  var d=document.createElement("div");d.id="obfBox";d.style.display="none";
  box.parentNode.insertBefore(d,box.nextSibling);
 }
 var old=D("runPreviewBtn");if(old&&old.parentNode)old.parentNode.removeChild(old);
 var oldp=D("runPreview");if(oldp&&oldp.parentNode)oldp.parentNode.removeChild(oldp);
 if(lb&&!lb.__obfStatic){
  var o=lb.onclick;
  lb.onclick=function(){var ob=D("obfBox");if(ob)ob.style.display="none";if(o)o.apply(this,arguments);};
  lb.__obfStatic=true;
 }
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){ensure();setTimeout(ensure,600);});
else{ensure();setTimeout(ensure,600);}
})();
