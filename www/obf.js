
(function(){
"use strict";
var MAX=10485760;
function D(i){return document.getElementById(i);}
function fmt(n){return n>=1048576?(n/1048576).toFixed(2)+"M":n>=1024?(n/1024).toFixed(1)+"K":n+"B";}
function b64e(buf){var s="",b=new Uint8Array(buf),i;for(i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s);}
function b64d(s){var bin=atob(s),b=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b;}
function hex(b){return Array.prototype.map.call(new Uint8Array(b),function(x){return ("0"+x.toString(16)).slice(-2);}).join("");}
function msg(t,k){var e=D("nkMsg");if(e){e.className="msg"+(k?" "+k:"");e.textContent=t||"";}}
function pct(v){var p=D("nkPct"),f=D("nkFill");if(p)p.textContent=(v===null?"—":Math.round(v)+"%");if(f)f.style.width=(v===null?0:Math.max(0,Math.min(100,v)))+"%";}
function stats(){var e=D("nkStats");if(!e)return;e.textContent=S.meta?("入力 "+fmt(S.meta.rawLen)+" → 出力 "+fmt(S.meta.outLen)):("入力 "+fmt(new Blob([S.src]).size));}

var S={tab:"obf",busy:false,worker:null,items:[],src:"",srcName:"",out:"",meta:null,pid:"",key:""};

function secret(){
 var sk=localStorage.getItem("nk_sk");
 if(!sk){var b=new Uint8Array(32);crypto.getRandomValues(b);sk=b64e(b);localStorage.setItem("nk_sk",sk);}
 return {sk:sk,vh:hex(new Uint8Array(crypto.subtle.digestSync("SHA-256",b64d(sk))))};
}

function save(){
 if(!S.out||!S.pid)return msg("保存するデータがありません","err");
 var sec=secret();
 var payload={v:sec.vh,pid:S.pid,key:S.key,code:S.out,name:S.srcName||"script"};
 var blob=JSON.stringify(payload);
 localStorage.setItem("nk_"+S.pid,blob);
 S.items.push({pid:S.pid,name:payload.name,ts:Date.now(),size:S.out.length});
 localStorage.setItem("nk_list",JSON.stringify(S.items));
 msg("保存しました","ok");
 render();
}

function render(){
 var e=D("nkList");if(!e)return;
 var html=S.items.map(function(it,i){
  return '<div class="item" data-idx="'+i+'">'+
   '<div class="name">'+it.name+'</div>'+
   '<div class="meta">'+fmt(it.size)+' / '+new Date(it.ts).toLocaleString()+'</div>'+
   '<button onclick="copy('+i+')">コピー</button> '+
   '<button onclick="del('+i+')">削除</button>'+
   '</div>';
 }).join("");
 e.innerHTML=html||'<div class="empty">保存されたスクリプトはありません</div>';
}

function copy(i){
 var it=S.items[i];if(!it)return;
 var blob=localStorage.getItem("nk_"+it.pid);if(!blob)return;
 var data=JSON.parse(blob);
 var code='loadstring(game:HttpGet("'+location.origin+'/s/'+data.pid+'?k='+data.key+'"))()';
 navigator.clipboard.writeText(code).then(function(){msg("コピーしました","ok");});
}

function del(i){
 var it=S.items[i];if(!it)return;
 if(!confirm(it.name+" を削除しますか?"))return;
 localStorage.removeItem("nk_"+it.pid);
 S.items.splice(i,1);
 localStorage.setItem("nk_list",JSON.stringify(S.items));
 msg("削除しました","ok");
 render();
}

function switchTab(t){
 S.tab=t;
 D("nkTabObf").className="tab"+(t==="obf"?" active":"");
 D("nkTabMgr").className="tab"+(t==="mgr"?" active":"");
 D("nkObf").style.display=t==="obf"?"block":"none";
 D("nkMgr").style.display=t==="mgr"?"block":"none";
}

function run(){
 if(S.busy)return;
 var src=D("nkCode").value.trim();
 if(!src)return msg("Luaコードを入力してください","err");
 S.busy=true;S.src=src;S.srcName=D("nkName").value.trim()||"script";
 msg("難読化中...");pct(0);
 if(!S.worker){
  S.worker=new Worker("/static/obf-worker.js");
  S.worker.onmessage=function(e){
   var d=e.data;
   if(d.t==="p"){pct(d.v);return;}
   if(d.t==="done"){
    S.out=d.text;S.meta=d.meta;S.key=d.key;S.pid=d.pid;
    msg("難読化完了","ok");pct(100);stats();
    D("nkOut").value=d.text;
    save();
    S.busy=false;
   }
   if(d.t==="error"){msg("エラー: "+d.m,"err");pct(null);S.busy=false;}
  };
 }
 S.worker.postMessage({cmd:"run",src:src,seed:Math.floor(Math.random()*2e9)});
}

function init(){
 var list=localStorage.getItem("nk_list");
 if(list)S.items=JSON.parse(list);
 render();
 D("nkRun").onclick=run;
 D("nkTabObf").onclick=function(){switchTab("obf");};
 D("nkTabMgr").onclick=function(){switchTab("mgr");};
 switchTab("obf");
}

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
