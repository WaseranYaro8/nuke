var MAX=10485760;
function rngf(s){var x=s>>>0;return function(){x=(x+0x6D2B79F5)>>>0;var t=Math.imul(x^(x>>>15),1|x);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};}
function utf8(s){if(typeof TextEncoder!=="undefined")return new TextEncoder().encode(s);
 var o=[],i;for(i=0;i<s.length;i++){var c=s.charCodeAt(i);
  if(c<128)o.push(c);else if(c<2048)o.push(192|(c>>6),128|(c&63));
  else if(c>=0xD800&&c<=0xDBFF&&i+1<s.length){var d=s.charCodeAt(i+1),cp=0x10000+((c-0xD800)<<10)+(d-0xDC00);i++;o.push(240|(cp>>18),128|((cp>>12)&63),128|((cp>>6)&63),128|(cp&63));}
  else o.push(224|(c>>12),128|((c>>6)&63),128|(c&63));}
 return new Uint8Array(o);}
function BW(){this.b=[];this.c=new Uint8Array(65536);this.n=0;this.len=0;}
BW.prototype.put=function(x){if(this.n===65536){this.b.push(this.c);this.c=new Uint8Array(65536);this.n=0;}this.c[this.n++]=x;this.len++;};
BW.prototype.out=function(){var r=new Uint8Array(this.len),o=0,i;for(i=0;i<this.b.length;i++){r.set(this.b[i],o);o+=this.b[i].length;}r.set(this.c.subarray(0,this.n),o);return r;};
function lz(b,effort,prog){
 var w=new BW(),i=0,k;
 if(effort<=0){while(i<b.length){var n0=Math.min(8,b.length-i),f0=0;for(k=0;k<n0;k++)f0|=(1<<k);w.put(f0);for(k=0;k<n0;k++)w.put(b[i+k]);i+=n0;if((i&524287)===0)prog(i/b.length);}prog(1);return w.out();}
 var W=65536,ML=258,head=new Int32Array(65536),prev=new Int32Array(W);
 head.fill(-1);prev.fill(-1);
 var pb=[],pv=[];
 function flush(){var f=0,j;for(j=0;j<pb.length;j++)if(pb[j])f|=(1<<j);w.put(f);
  for(j=0;j<pb.length;j++){var v=pv[j];if(pb[j])w.put(v);else{w.put((v>>16)&255);w.put((v>>8)&255);w.put(v&255);}}
  pb.length=0;pv.length=0;}
 function lit(x){pb.push(1);pv.push(x);if(pb.length===8)flush();}
 function ref(o,l){pb.push(0);pv.push((o-1)*256+(l-3));if(pb.length===8)flush();}
 function h3(p){return ((b[p]<<8)^b[p+1]^(b[p+2]<<4))&65535;}
 while(i<b.length){
  var best=0,bo=0;
  if(i+2<b.length){
   var hh=h3(i),c=head[hh],tries=effort,mx=Math.min(ML,b.length-i);
   while(c>=0&&tries-->0){var d=i-c;if(d>W||d<1)break;
    var l=0;while(l<mx&&b[c+l]===b[i+l])l++;
    if(l>best){best=l;bo=d;if(l>=mx)break;}
    c=prev[c%W];}
   prev[i%W]=head[hh];head[hh]=i;}
  if(best>=3){ref(bo,best);for(k=1;k<best;k++){if(i+k+2<b.length){var q=h3(i+k);prev[(i+k)%W]=head[q];head[q]=i+k;}}i+=best;}
  else{lit(b[i]);i++;}
  if((i&262143)===0)prog(i/b.length);}
 if(pb.length)flush();
 prog(1);return w.out();}
function keys(seed){var r=rngf(seed^0x9e3779b9),a=[],b=[],i;
 for(i=0;i<32;i++)a.push(1+Math.floor(r()*254));
 for(i=0;i<17;i++)b.push(1+Math.floor(r()*254));return [a,b];}
function crypt(b,K1,K2,prog){var o=new Uint8Array(b.length),i;
 for(i=0;i<b.length;i++){o[i]=(((b[i]+K2[i%17])&255)^K1[i%32]);if((i&524287)===0)prog(i/b.length);}
 prog(1);return o;}
function alpha(seed){var pool=[],i;
 for(i=33;i<=126;i++){if(i===34||i===92)continue;pool.push(String.fromCharCode(i));}
 var r=rngf(seed^0x51ed270b);
 for(i=pool.length-1;i>0;i--){var j=Math.floor(r()*(i+1)),t=pool[i];pool[i]=pool[j];pool[j]=t;}
 return pool.slice(0,85).join("");}
function b85(bytes,al,prog){var out=[],i,n=bytes.length;
 for(i=0;i<n;i+=4){
  var rem=Math.min(4,n-i),v=0,k;
  for(k=0;k<4;k++)v=v*256+(k<rem?bytes[i+k]:0);
  var d=[0,0,0,0,0];
  for(k=4;k>=0;k--){d[k]=v%85;v=Math.floor(v/85);}
  for(k=0;k<rem+1;k++)out.push(al.charAt(d[k]));
  if((i&1048575)===0)prog(i/n);}
 prog(1);return out.join("");}
function sum31(b){var s=0,i;for(i=0;i<b.length;i++)s=(s+b[i])%2147483647;return s;}
function encName(nm,K1,K2){var b=utf8(nm),o=[],i;
 for(i=0;i<b.length;i++)o.push((((b[i]+K2[i%17])&255)^K1[i%32]));
 return "{"+o.join(",")+"}";}
function idgen(r){var A="abcdefghijklmnopqrstuvwxyz",B="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_",u={};
 return function(){for(var a=0;a<800;a++){var s=A.charAt(Math.floor(r()*26)),n=2+Math.floor(r()*3),i;
  for(i=0;i<n;i++)s+=(A+B).charAt(Math.floor(r()*(A.length+B.length)));
  if(!u[s]){u[s]=1;return s;}}return "z"+Math.floor(r()*1e6);};}
function build(src,seed,effort){
 var raw=utf8(src);
 if(!raw.length)throw new Error("入力が空です");
 if(raw.length>MAX)throw new Error("入力が10MBを超えています");
 var P=function(v){postMessage({t:"p",v:v});};
 P(1);
 var eff=effort;
 if(raw.length>4194304&&eff>12)eff=12;
 var comp=lz(raw,eff,function(p){P(1+p*47);});
 var K=keys(seed),K1=K[0],K2=K[1];
 var ciph=crypt(comp,K1,K2,function(p){P(48+p*14);});
 var chk=sum31(raw);
 var AL=alpha(seed);
 var enc=b85(ciph,AL,function(p){P(62+p*23);});
 P(87);
 var r=rngf(seed),id=idgen,i;
 var V={};["A","N","E","SC","SB","TC","XM","BX","DB","DS","K1","K2","CH","OR","ST","V","T","L","X","M","F","U","ENC","AL","REV","S","K","O"].forEach(function(k){V[k]=id();});
 var kk=[],jk=[];
 for(i=0;i<6;i++)kk.push(1000+Math.floor(r()*89000));
 for(i=0;i<5;i++)jk.push(1000+Math.floor(r()*89000));
 var END=1000+Math.floor(r()*89000),GU=1+Math.floor(r()*900);
 var width=4096,chunks=[];
 for(i=0;i<enc.length;i+=width)chunks.push(enc.slice(i,i+width));
 var phys=chunks.slice();
 for(i=phys.length-1;i>0;i--){var j=Math.floor(r()*(i+1)),t=phys[i];phys[i]=phys[j];phys[j]=t;}
 var ord=[];for(i=0;i<chunks.length;i++)ord.push(phys.indexOf(chunks[i])+1);
 var chunkLit="{"+phys.map(function(x){return '"'+x+'"';}).join(",")+"}";
 var ordLit="{"+ord.join(",")+"}";
 var NE={};["table","error","unpack","math","floor"].forEach(function(n){NE[n]=encName(n,K1,K2);});
 var ALarr=encName(AL,K1,K2);
 var L=[];
 L.push("local "+V.A+"={...}");
 L.push("local "+V.N+"=select('#',...)");
 L.push("local "+V.E+"=(getfenv and getfenv()) or _ENV");
 L.push("local "+V.SC+","+V.SB+","+V.TC+"=string.char,string.byte,table.concat");
 L.push("local "+V.L+"=loadstring or load");
 L.push("local "+V.XM+"={}");
 L.push("local function "+V.BX+"(a,b) local m="+V.XM+"[a] if not m then m={} "+V.XM+"[a]=m end local v=m[b] if v then return v end local x,y,rr,p=a,b,0,1 for _=1,8 do local u=x%2 local w=y%2 if u~=w then rr=rr+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end m[b]=rr return rr end");
 L.push("local "+V.K1+"={"+K1.join(",")+"}");
 L.push("local "+V.K2+"={"+K2.join(",")+"}");
 L.push("local function "+V.DB+"(c,i) return ("+V.BX+"(c,"+V.K1+"[(i%#"+V.K1+")+1])-"+V.K2+"[(i%#"+V.K2+")+1])%256 end");
 L.push("local function "+V.DS+"(t) local o={} for i=1,#t do o[i]="+V.SC+"("+V.DB+"(t[i],i-1)) end return "+V.TC+"(o) end");
 L.push("local "+V.CH+"="+chunkLit);
 L.push("local "+V.OR+"="+ordLit);
 L.push("local "+V.V+"={}");
 L.push("local "+V.ST+"={}");
 L.push(V.ST+"["+kk[0]+"]=function() local e,ds="+V.E+","+V.DS+" local o="+V.V);
 L.push("o.T=e[ds("+NE["table"]+")] o.L="+V.L);
 L.push("o.X=e[ds("+NE["error"]+")] o.M=e[ds("+NE["math"]+")] o.F=o.M[ds("+NE["floor"]+")]");
 L.push("o.U=o.T[ds("+NE["unpack"]+")] or e[ds("+NE["unpack"]+")]");
 L.push("return "+kk[1]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[1]+"]=function() local p={} for i=1,#"+V.OR+" do p[i]="+V.CH+"["+V.OR+"[i]] end "+V.V+".E="+V.TC+"(p) return "+kk[2]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[2]+"]=function() local a="+V.DS+"("+ALarr+") local r={} for i=1,85 do r["+V.SB+"(a,i)]=i-1 end "+V.V+".R=r return "+kk[3]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[3]+"]=function()");
 L.push("local sb,sc,tc,u,f,db="+V.SB+","+V.SC+","+V.TC+","+V.V+".U,"+V.V+".F,"+V.DB);
 L.push("local enc,rev="+V.V+".E,"+V.V+".R");
 L.push("local W=65536 local win={} local wp=0 local sm=0");
 L.push("local out={} local buf={} local nb=0");
 L.push("local function emit(b) nb=nb+1 buf[nb]=b win[wp+1]=b wp=(wp+1)%W sm=(sm+b)%2147483647 if nb>=4096 then out[#out+1]=sc(u(buf,1,nb)) nb=0 buf={} end end");
 L.push("local n=#enc local ep=1 local di=0 local q={} local qh,qt=1,0");
 L.push("local function fill() if ep>n then return false end local rem=n-ep+1 local take=rem<5 and rem or 5 local v=0");
 L.push("for i=0,4 do local ix if i<take then ix=rev[sb(enc,ep+i)] or 0 else ix=84 end v=v*85+ix end");
 L.push("ep=ep+take local cnt=take<5 and (take-1) or 4 if cnt<=0 then return true end");
 L.push("local bs={f(v/16777216)%256,f(v/65536)%256,f(v/256)%256,v%256}");
 L.push("for i=1,cnt do qt=qt+1 q[qt]=db(bs[i],di) di=di+1 end return true end");
 L.push("local function nx() if qh>qt then qh,qt=1,0 q={} if not fill() then return nil end end local b=q[qh] qh=qh+1 return b end");
 L.push("while true do local fg=nx() if not fg then break end");
 L.push("for _=1,8 do local bt=fg%2 fg=(fg-bt)/2");
 L.push("if bt==1 then local b=nx() if not b then break end emit(b)");
 L.push("else local t1=nx() local t2=nx() local t3=nx() if not t3 then break end");
 L.push("local v=t1*65536+t2*256+t3 local off=f(v/256)+1 local len=(v%256)+3");
 L.push("local sp=(wp-off)%W for _=1,len do local b=win[sp+1] if b==nil then b=0 end emit(b) sp=(sp+1)%W end end end end");
 L.push("if nb>0 then out[#out+1]=sc(u(buf,1,nb)) end");
 L.push(V.V+".S=tc(out) "+V.V+".K=sm return "+kk[4]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[4]+"]=function() if "+V.V+".K~="+chk+" then "+V.V+".X('integrity') end return "+kk[5]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[5]+"]=function() local o="+V.V+" local l,x,u=o.L,o.X,o.U");
 L.push("if not l then x('unavailable') end local fn,er=l(o.S) if not fn then x(er or 'compile') end");
 L.push("local function pk(...) return {n=select('#',...),...} end");
 L.push("o.O=pk(fn(u("+V.A+",1,"+V.N+"))) return "+END+" end");
 for(i=0;i<jk.length;i++){
  var arr=[];for(var z=0;z<7;z++)arr.push(Math.floor(r()*255));
  L.push(V.ST+"["+jk[i]+"]=function() local t={"+arr.join(",")+"} local s="+V.DS+"(t) if #s<0 then return "+jk[(i+1)%jk.length]+" end return "+END+" end");}
 L.push("local g=("+GU+"+"+V.BX+"(0,0))");
 L.push("local s0="+kk[0]);
 L.push("while g=="+GU+" do local f="+V.ST+"[s0] if not f then break end s0=f() if s0=="+END+" then break end end");
 L.push("if "+V.V+".O then return "+V.V+".U("+V.V+".O,1,"+V.V+".O.n) end");
 var text="--- UGeT NUKE Obfuscation\nreturn (function(...)\n"+L.join("\n")+"\nend)(...)\n--- UGeT NUKE Obfuscation\n";
 P(96);
 if(text.length>MAX)throw new Error("出力が10MBを超えます");
 P(100);
 return {text:text,meta:{rawLen:raw.length,outLen:text.length,chk:chk,alph:AL,K1:K1,K2:K2,
  cs:text.indexOf(chunkLit),ce:text.indexOf(chunkLit)+chunkLit.length,
  os:text.indexOf(ordLit),oe:text.indexOf(ordLit)+ordLit.length}};
}
self.onmessage=function(e){
 var d=e.data;
 if(!d||d.cmd!=="run")return;
 try{
  var res;
  try{res=build(d.src,d.seed,d.effort);}
  catch(err){
   if(String(err.message).indexOf("出力")>=0){res=build(d.src,d.seed,64);}
   else throw err;
  }
  postMessage({t:"done",text:res.text,meta:res.meta});
 }catch(err){postMessage({t:"error",m:String(err&&err.message||err)});}
};
