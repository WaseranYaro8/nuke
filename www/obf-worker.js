/* UGeT NUKE v2 - Polymorphic Fragment VM */
var MAX=10485760,M=2147483647;
function utf8(s){if(typeof TextEncoder!=="undefined")return new TextEncoder().encode(s);var o=[],i;for(i=0;i<s.length;i++){var c=s.charCodeAt(i);if(c<128)o.push(c);else if(c<2048)o.push(192|(c>>6),128|(c&63));else o.push(224|(c>>12),128|((c>>6)&63),128|(c&63));}return new Uint8Array(o);}
function sum31(b){var s=0;for(var i=0;i<b.length;i++)s=(s+b[i])%M;return s;}
function rngf(s){var x=s>>>0;return function(){x=(x+0x6D2B79F5)>>>0;var t=Math.imul(x^(x>>>15),1|x);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
function kbSeed(seed){var kb=[],s=(seed%2147483646)+1;for(var i=0;i<16;i++){s=(s*48271)%M;kb.push(s%256);}return kb;}
function kbHex(h){var kb=[];for(var i=0;i<32;i+=2)kb.push(parseInt(h.substr(i,2),16));return kb;}
function sched(kb){
 var K1=[],K2=[],i;
 for(i=0;i<256;i++)K1.push((kb[i%16]+i*7+13)%256);
 for(i=0;i<256;i++)K2.push((kb[(i*5+3)%16]*3+i*11+29)%256);
 var sm=0;for(i=0;i<16;i++)sm+=kb[i];
 var IV=(sm*7+11)%256;
 var s=1;for(i=0;i<16;i++)s=(s*31+kb[i])%M;s=1+s%(M-1);
 var pm=[];for(i=0;i<256;i++)pm.push(i);
 for(i=255;i>0;i--){s=(s*48271)%M;var j=s%(i+1),t=pm[i];pm[i]=pm[j];pm[j]=t;}
 var ip=[];for(i=0;i<256;i++)ip[pm[i]]=i;
 var pl=[];for(i=33;i<=126;i++){if(i!==34&&i!==92)pl.push(i);}
 for(i=pl.length-1;i>0;i--){s=(s*48271)%M;var j2=s%(i+1),t2=pl[i];pl[i]=pl[j2];pl[j2]=t2;}
 var al="";for(i=0;i<85;i++)al+=String.fromCharCode(pl[i]);
 return {K1:K1,K2:K2,IV:IV,pm:pm,ip:ip,al:al};}
function enc(b,K1,K2,IV){var o=new Uint8Array(b.length),prev=IV;
 for(var i=0;i<b.length;i++){var c=((((b[i]+K1[i%256])&255)^K2[i%256])^prev)&255;o[i]=c;prev=c;}return o;}
function permute(b,pm){var o=new Uint8Array(b.length);for(var i=0;i<b.length;i++)o[i]=pm[(b[i]+i)%256];return o;}
function b85(b,al){var out=[],n=b.length;
 for(var i=0;i<n;i+=4){var rem=Math.min(4,n-i),v=0,k;
  for(k=0;k<4;k++)v=v*256+(k<rem?b[i+k]:0);
  var d=[0,0,0,0,0];for(k=4;k>=0;k--){d[k]=v%85;v=Math.floor(v/85);}
  for(k=0;k<rem+1;k++)out.push(al.charAt(d[k]));}
 return out.join("");}
function lz(b,eff){
 var out=[],i=0,n=b.length;
 function push(x){out.push(x);}
 if(n===0)return new Uint8Array(0);
 var W=65536,ML=258,head=new Int32Array(65536),prev=new Int32Array(W);
 head.fill(-1);prev.fill(-1);
 var pb=[],pv=[];
 function flush(){var f=0,j;for(j=0;j<pb.length;j++)if(pb[j])f|=(1<<j);push(f);
  for(j=0;j<pb.length;j++){var v=pv[j];if(pb[j])push(v);else{push((v>>16)&255);push((v>>8)&255);push(v&255);}}
  pb.length=0;pv.length=0;}
 function h3(p){return ((b[p]<<8)^b[p+1]^(b[p+2]<<4))&65535;}
 while(i<n){
  var best=0,bo=0;
  if(i+2<n){
   var hh=h3(i),c=head[hh],tries=eff,mx=Math.min(ML,n-i);
   while(c>=0&&tries-->0){var d=i-c;if(d>W||d<1)break;
    var lim=Math.min(mx,d),l=0;while(l<lim&&b[c+l]===b[i+l])l++;
    if(l>best){best=l;bo=d;if(l>=lim)break;}
    c=prev[c%W];}
   prev[i%W]=head[hh];head[hh]=i;}
  if(best>=3){pb.push(0);pv.push((bo-1)*256+(best-3));if(pb.length===8)flush();
   for(var k=1;k<best;k++){if(i+k+2<n){var q=h3(i+k);prev[(i+k)%W]=head[q];head[q]=i+k;}}
   i+=best;}
  else{pb.push(1);pv.push(b[i]);if(pb.length===8)flush();i++;}}
 if(pb.length)flush();
 return new Uint8Array(out);}
var GLOB={};("game workspace Workspace Instance Enum UDim2 UDim Color3 Vector2 Vector3 CFrame NumberRange NumberSequence ColorSequence TweenInfo Ray Region3 Rect Font PhysicalProperties Random DateTime Axes Faces BrickColor OverlapParams RaycastParams buffer math string table task os coroutine bit32 debug utf8 wait spawn delay tick time typeof print warn error assert pcall xpcall ipairs pairs next select type tostring tonumber unpack setmetatable getmetatable rawget rawset rawequal rawlen require loadstring load loadfile dofile getfenv setfenv collectgarbage newproxy _G _VERSION getgenv getrenv getgc getinstances writefile readfile appendfile isfile isfolder makefolder listfiles delfile delfolder getcustomasset getsynasset syn http request http_request fluxus queue_on_teleport fireclickdetector firetouchinterest fireproximityprompt hookfunction hookmetamethod getrawmetatable setreadonly newcclosure clonefunction checkcaller getnamecallmethod getcallingscript identifyexecutor Drawing WebSocket").split(/\s+/).forEach(function(k){if(k)GLOB[k]=1;});
var KW={};("and break do else elseif end false for function goto if in local nil not or repeat return then true until while continue").split(" ").forEach(function(k){KW[k]=1;});
var PROT={self:1,_ENV:1,_G:1};
function islong(s,i){var k=i+1;while(s[k]==="=")k++;return s[k]==="[";}
function lex(s){var T=[],i=0,n=s.length;
 while(i<n){var c=s[i],j,k,eq,cl,e,m;
  if(c===" "||c==="\t"||c==="\r"||c==="\n"){j=i;while(j<n&&(s[j]===" "||s[j]==="\t"||s[j]==="\r"||s[j]==="\n"))j++;T.push({t:"ws",v:s.slice(i,j)});i=j;continue;}
  if(c==="-"&&s[i+1]==="-"){j=i+2;
   if(s[j]==="["){k=j+1;eq=0;while(s[k]==="="){eq++;k++;}
    if(s[k]==="["){cl="]"+Array(eq+1).join("=")+"]";e=s.indexOf(cl,k+1);var end=e<0?n:e+cl.length;T.push({t:"com",v:s.slice(i,end)});i=end;continue;}}
   e=s.indexOf("\n",j);if(e<0)e=n;T.push({t:"com",v:s.slice(i,e)});i=e;continue;}
  if(c==="["&&islong(s,i)){k=i+1;eq=0;while(s[k]==="="){eq++;k++;}
   cl="]"+Array(eq+1).join("=")+"]";e=s.indexOf(cl,k+1);var stop=e<0?n:e;
   T.push({t:"str",v:s.slice(i,stop+cl.length),long:true,raw:s.slice(k+1,stop)});i=stop+cl.length;continue;}
  if(c==='"'||c==="'"){var q=c;j=i+1;
   while(j<n){var d=s[j];if(d==="\\"){j+=2;continue;}if(d===q){j++;break;}j++;}
   T.push({t:"str",v:s.slice(i,j),long:false});i=j;continue;}
  if((c>="0"&&c<="9")||(c==="."&&s[i+1]>="0"&&s[i+1]<="9")){
   m=/^(0[xX][0-9a-fA-F]+(\.[0-9a-fA-F]*)?([pP][+-]?\d+)?|\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)/.exec(s.slice(i));
   T.push({t:"num",v:m[0]});i+=m[0].length;continue;}
  if(/[A-Za-z_]/.test(c)){j=i;while(j<n&&/[A-Za-z0-9_]/.test(s[j]))j++;T.push({t:"name",v:s.slice(i,j)});i=j;continue;}
  if(s.substr(i,3)==="..."){T.push({t:"op",v:"..."});i+=3;continue;}
  if(s.substr(i,3)==="..="){T.push({t:"op",v:"..="});i+=3;continue;}
  var two=s.substr(i,2);
  if(["..","==","~=","<=",">=","+=","-=","*=","/=","%=","^=","::","//"].indexOf(two)>=0){T.push({t:"op",v:two});i+=2;continue;}
  T.push({t:"op",v:c});i++;}
 return T;}
function sig(T,i){var j=i;while(j<T.length&&(T[j].t==="ws"||T[j].t==="com"))j++;return T[j];}
function sigIdx(T,i){var j=i;while(j<T.length&&(T[j].t==="ws"||T[j].t==="com"))j++;return j<T.length?j:-1;}
function prevSig(T,i){var j=i-1;while(j>=0&&(T[j].t==="ws"||T[j].t==="com"))j--;return T[j];}
function unesc(raw){var o=[],i=0;
 while(i<raw.length){var c=raw[i];
  if(c!=="\\"){var b=utf8(raw[i]);for(var z=0;z<b.length;z++)o.push(b[z]);i++;continue;}
  var d=raw[i+1];
  if(d==="n"){o.push(10);i+=2;}
  else if(d==="t"){o.push(9);i+=2;}
  else if(d==="r"){o.push(13);i+=2;}
  else if(d==="a"){o.push(7);i+=2;}
  else if(d==="b"){o.push(8);i+=2;}
  else if(d==="f"){o.push(12);i+=2;}
  else if(d==="v"){o.push(11);i+=2;}
  else if(d==="\n"){o.push(10);i+=2;}
  else if(d>="0"&&d<="9"){var m=/^\d{1,3}/.exec(raw.slice(i+1))[0];o.push(parseInt(m,10)&255);i+=1+m.length;}
  else if(d==="x"){o.push(parseInt(raw.substr(i+2,2),16)&255);i+=4;}
  else if(d==="z"){i+=2;while(i<raw.length&&/\s/.test(raw[i]))i++;}
  else{o.push(d.charCodeAt(0)&255);i+=2;}}
 return o;}
function strBytes(tok){
 if(tok.long){var r=tok.raw;if(r[0]==="\r"&&r[1]==="\n")r=r.slice(2);else if(r[0]==="\n"||r[0]==="\r")r=r.slice(1);
  var b=utf8(r),o=[];for(var i=0;i<b.length;i++)o.push(b[i]);return o;}
 return unesc(tok.v.slice(1,-1));}
function idgen(r,used){var A="abcdefghijklmnopqrstuvwxyz",B="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_";
 return function(){for(var a=0;a<9000;a++){var s=A[Math.floor(r()*26)],n=5+Math.floor(r()*5);
  for(var i=0;i<n;i++)s+=(A+B)[Math.floor(r()*(A.length+B.length))];
  if(!used[s]&&!KW[s]&&!GLOB[s]&&!PROT[s]){used[s]=1;return s;}}return "z"+Math.floor(r()*1e9);};}
function mutate(src,seed){
 var T=lex(src),r=rngf(seed^0x5bf03635),used={},i;
 for(i=0;i<T.length;i++)if(T[i].t==="name")used[T[i].v]=1;
 var nid=idgen(r,used),decl={},written={};
 function add(nm){if(nm&&!KW[nm]&&!GLOB[nm]&&!PROT[nm])decl[nm]=1;}
 var depth=[],d=0;
 for(i=0;i<T.length;i++){depth[i]=d;if(T[i].t==="op"){if(T[i].v==="{")d++;else if(T[i].v==="}")d=Math.max(0,d-1);}}
 var fnRange=[];
 for(i=0;i<T.length;i++){
  var tk=T[i];if(tk.t!=="name")continue;
  if(tk.v==="local"){
   var a=sig(T,i+1);
   if(a&&a.t==="name"&&a.v==="function"){var b=sig(T,T.indexOf(a)+1);if(b&&b.t==="name")add(b.v);continue;}
   var j=i+1;
   while(true){var x=sig(T,j);if(!x||x.t!=="name"||KW[x.v])break;add(x.v);
    var y=sig(T,T.indexOf(x)+1);if(y&&y.t==="op"&&y.v===","){j=T.indexOf(y)+1;continue;}break;}
   continue;}
  if(tk.v==="function"){
   var s2=sigIdx(T,i+1),k=s2;
   while(k>=0&&k<T.length){var q=T[k];
    if(q.t==="ws"||q.t==="com"){k++;continue;}
    if(q.t==="name"||(q.t==="op"&&(q.v==="."||q.v===":"))){k++;continue;}break;}
   if(s2>=0)fnRange.push([s2,k]);
   var p=sig(T,k);
   if(p&&p.t==="op"&&p.v==="("){var j2=T.indexOf(p)+1;
    while(true){var q2=sig(T,j2);if(!q2||(q2.t==="op"&&q2.v===")"))break;
     if(q2.t==="name"&&q2.v!=="...")add(q2.v);j2=T.indexOf(q2)+1;}}
   continue;}
  if(tk.v==="for"){
   var f=sig(T,i+1);
   if(f&&f.t==="name"){add(f.v);var j3=T.indexOf(f)+1;
    while(true){var c2=sig(T,j3);if(c2&&c2.t==="op"&&c2.v===","){var d2=sig(T,T.indexOf(c2)+1);
     if(d2&&d2.t==="name"){add(d2.v);j3=T.indexOf(d2)+1;continue;}}break;}}
   continue;}}
 function inFn(idx){for(var z=0;z<fnRange.length;z++)if(idx>=fnRange[z][0]&&idx<fnRange[z][1])return true;return false;}
 function fieldTok(idx){if(inFn(idx))return false;var pv=prevSig(T,idx);return !!(pv&&pv.t==="op"&&(pv.v==="."||pv.v===":"));}
 var AS=["=","+=","-=","*=","/=","%=","^=","..="];
 for(i=0;i<T.length;i++){
  var t2=T[i];if(t2.t!=="name"||KW[t2.v]||PROT[t2.v]||inFn(i))continue;
  var pv=prevSig(T,i);if(pv&&pv.t==="op"&&(pv.v==="."||pv.v===":"))continue;
  var nx=sig(T,i+1);
  if(nx&&nx.t==="op"&&AS.indexOf(nx.v)>=0){
   var isKey=depth[i]>0&&pv&&pv.t==="op"&&(pv.v==="{"||pv.v===",");
   if(!isKey)written[t2.v]=1;}}
 var map={},nRen=0;Object.keys(decl).forEach(function(k){map[k]=nid();nRen++;});
 var rawF=[],fkey={},nFrag=0;
 function fragAdd(b){var k=b.join(",");if(fkey[k]!==undefined)return fkey[k];rawF.push(b);var id=rawF.length;fkey[k]=id;nFrag++;return id;}
 function splitBytes(b){
  if(b.length<=4||b.length>65536)return [fragAdd(b)];
  var ids=[],q=0;
  while(q<b.length){
   var take=2+Math.floor(r()*6);
   if(b.length-q-take<2)take=b.length-q;
   if(take>b.length-q)take=b.length-q;
   ids.push(fragAdd(b.slice(q,q+take)));q+=take;}
  return ids;}
 var strId={},fldId={},numId={},keyId={},nStr=0,nNum=0;
 for(i=0;i<T.length;i++){
  var tk2=T[i];
  if(tk2.t==="str"){var by=strBytes(tk2);if(by.length>65536)continue;strId[i]=splitBytes(by);nStr++;continue;}
  if(tk2.t==="name"&&fieldTok(i)){fldId[i]=fragAdd(utf8(tk2.v));continue;}
  if(tk2.t==="num"){numId[i]=fragAdd(utf8(tk2.v));nNum++;continue;}
  if(tk2.t==="name"&&!inFn(i)&&depth[i]>0){
   var nxk=sig(T,i+1),pvk=prevSig(T,i);
   if(nxk&&nxk.t==="op"&&nxk.v==="="&&pvk&&pvk.t==="op"&&(pvk.v==="{"||pvk.v===","))keyId[i]=fragAdd(utf8(tk2.v));}}
 var gIdx={},nGlob=0;
 for(i=0;i<T.length;i++){
  var tk3=T[i];
  if(tk3.t!=="name"||KW[tk3.v]||PROT[tk3.v]||decl[tk3.v]||written[tk3.v])continue;
  if(inFn(i)||fieldTok(i)||keyId[i]!==undefined)continue;
  if(gIdx[tk3.v]===undefined){gIdx[tk3.v]=fragAdd(utf8(tk3.v));nGlob++;}}
 var ms=sched(kbSeed(seed^0x2545f491));
 var nDec=Math.max(6,Math.floor(nFrag*0.6));
 var all=rawF.slice();
 for(i=0;i<nDec;i++){var L=2+Math.floor(r()*5),bb=[];for(var z=0;z<L;z++)bb.push(Math.floor(r()*256));all.push(bb);}
 var N=all.length,order=[];
 for(i=0;i<N;i++)order.push(i);
 for(i=N-1;i>0;i--){var j4=Math.floor(r()*(i+1)),t4=order[i];order[i]=order[j4];order[j4]=t4;}
 var slotOf=[];for(i=0;i<N;i++)slotOf[order[i]]=i+1;
 var ids=[];for(i=0;i<N;i++)ids.push(i+1);
 for(i=N-1;i>0;i--){var j5=Math.floor(r()*(i+1)),t5=ids[i];ids[i]=ids[j5];ids[j5]=t5;}
 var pubOf=[],IXarr=[];
 for(i=0;i<N;i++){pubOf[i+1]=ids[i];IXarr[ids[i]]=i+1;}
 var PB=[],RG=[],MK=[],MK2=[],PW=[1,2,4,8,16,32,64,128,256];
 for(var sl=1;sl<=N;sl++){
  var bb2=all[order[sl-1]],st=PB.length;
  RG.push([st,bb2.length]);
  var iv=1+Math.floor(r()*255);MK.push(iv);
  var ro=1+Math.floor(r()*7);MK2.push(ro);
  var prev=iv;
  for(var q3=0;q3<bb2.length;q3++){
   var k3=st+q3;
   var c3=((((bb2[q3]+ms.K1[k3%256])&255)^ms.K2[k3%256])^prev)&255;
   c3=((c3*PW[ro])%256)+Math.floor(c3/PW[8-ro]);
   PB.push(c3);prev=c3;}}
 function PUB(x){return pubOf[slotOf[x-1]];}
 var PBn=nid(),RGn=nid(),MKn=nid(),M2n=nid(),PWn=nid(),FLn=nid(),IXn=nid(),ST=nid(),GT=nid(),NV=nid(),EV=nid(),SCn=nid(),TCn=nid(),XMn=nid(),BXn=nid(),GG=nid(),LDR=nid(),KAn=nid(),KBn=nid();
 var pre=[];
 pre.push("local "+SCn+","+TCn+","+FLn+"=string.char,table.concat,math.floor");
 pre.push("local "+PWn+"={[0]=1,2,4,8,16,32,64,128,256}");
 pre.push("local "+LDR+"=loadstring or load");
 pre.push("local "+GG+"=0");
 pre.push("if "+SCn+"(65,66)~=\"AB\" then "+GG+"="+GG+"+1 end");
 pre.push("if string.byte(\"A\")~=65 then "+GG+"="+GG+"+2 end");
 pre.push("if "+TCn+"({\"a\",\"b\"})~=\"ab\" then "+GG+"="+GG+"+4 end");
 pre.push("if math.floor(1.5)~=1 then "+GG+"="+GG+"+8 end");
 pre.push("if not "+LDR+" then "+GG+"="+GG+"+16 else local f="+LDR+"(\"return 7\") if not f or f()~=7 then "+GG+"="+GG+"+32 end end");
 pre.push("if setmetatable({},{__index=function() return 42 end}).x~=42 then "+GG+"="+GG+"+64 end");
 pre.push("if type({})~=\"table\" or pcall(function() error(\"x\") end)~=false then "+GG+"="+GG+"+128 end");
 pre.push("local "+XMn+"={}");
 pre.push("local function "+BXn+"(a,b) if bit32 and bit32.bxor then return bit32.bxor(a,b) end local m="+XMn+"[a] if not m then m={} "+XMn+"[a]=m end local v=m[b] if v then return v end local x,y,s,p=a,b,0,1 for _=1,8 do local u=x%2 local w=y%2 if u~=w then s=s+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end m[b]=s return s end");
 pre.push("local "+KAn+"={"+ms.K1.join(",")+"}");
 pre.push("local "+KBn+"={"+ms.K2.join(",")+"}");
 pre.push("local "+PBn+"={"+PB.join(",")+"}");
 pre.push("local "+RGn+"={"+RG.map(function(x){return "{"+x[0]+","+x[1]+"}";}).join(",")+"}");
 pre.push("local "+MKn+"={"+MK.join(",")+"}");
 pre.push("local "+M2n+"={"+MK2.join(",")+"}");
 pre.push("local "+IXn+"={"+IXarr.slice(1).join(",")+"}");
 pre.push("local "+ST+"=setmetatable({},{__index=function(t,i) local sl="+IXn+"[i] if not sl then return nil end local rr="+RGn+"[sl] local pv="+MKn+"[sl] local ro="+M2n+"[sl] local o={} for k=rr[1],rr[1]+rr[2]-1 do local c2="+PBn+"[k+1] local c="+FLn+"(c2/"+PWn+"[ro])+(c2%"+PWn+"[ro])*"+PWn+"[8-ro] o[#o+1]="+SCn+"(("+BXn+"("+BXn+"(c,pv),"+KBn+"[(k%256)+1])-"+KAn+"[(k%256)+1]-"+GG+")%256) pv=c2 end local v="+TCn+"(o) t[i]=v return v end})");
 var D1=nid(),D2=nid(),DP1=nid(),DP2=nid();
 var dp1=[],dp2=[];for(var dq=0;dq<48;dq++){dp1.push(Math.floor(r()*256));dp2.push(Math.floor(r()*256));}
 pre.push("local "+DP1+"={"+dp1.join(",")+"}");
 pre.push("local "+DP2+"={"+dp2.join(",")+"}");
 pre.push("local "+D1+"=setmetatable({},{__index=function(t,i) local o={} for k=1,4 do o[#o+1]="+SCn+"(("+BXn+"("+DP1+"[((i*4+k-1)%#"+DP1+")+1],"+KBn+"[(k%256)+1])-"+KAn+"[(k%256)+1])%256) end local v="+TCn+"(o) t[i]=v return v end})");
 pre.push("local "+D2+"=setmetatable({},{__index=function(t,i) local o={} for k=1,3 do o[#o+1]="+SCn+"(("+BXn+"("+DP2+"[((i*3+k-1)%#"+DP2+")+1],"+KAn+"[(k%256)+1])-"+KBn+"[(k%256)+1])%256) end local v="+TCn+"(o) t[i]=v return v end})");
 pre.push("local "+EV+"=(function() local ok,t if getfenv then ok,t=pcall(getfenv) if ok and type(t)==\"table\" then return t end end if getgenv then ok,t=pcall(getgenv) if ok and type(t)==\"table\" then return t end end if type(_ENV)==\"table\" then return _ENV end return _G end)()");
 pre.push("local "+GT+"=setmetatable({},{__index=function(t,i) local v="+EV+"["+ST+"[i]] t[i]=v return v end})");
 pre.push("local "+NV+"=setmetatable({},{__index=function(t,i) local v=tonumber("+ST+"[i]) t[i]=v return v end})");
 var recvStart={};
 for(i=0;i<T.length;i++){
  if(T[i].t!=="op"||T[i].v!==":")continue;
  var nm=sigIdx(T,i+1);if(nm<0||T[nm].t!=="name")continue;
  var op=sigIdx(T,nm+1);if(op<0||T[op].t!=="op"||T[op].v!=="(")continue;
  var k4=i-1,start=-1,good=true;
  while(k4>=0){var q4=T[k4];
   if(q4.t==="ws"||q4.t==="com"){k4--;continue;}
   if(q4.t==="name"&&!KW[q4.v]){start=k4;k4--;continue;}
   if(q4.t==="op"&&q4.v==="."){k4--;if(k4>=0&&T[k4].t==="name"&&!KW[T[k4].v]){start=k4;continue;}good=false;break;}
   break;}
  if(good&&start>=0)recvStart[i]=start;}
 var out=[],recvOut={},lastCh="";
 function emit(t){if(!t)return;
  var f=t.charAt(0),w1=/[A-Za-z0-9_]/.test(lastCh),w2=/[A-Za-z0-9_]/.test(f);
  var o1=!w1&&lastCh!=="",o2=!w2;
  if(out.length&&((w1&&w2)||(o1&&o2)))out.push(" ");
  out.push(t);lastCh=t.charAt(t.length-1);}
 emit("local "+ST+","+GT+","+NV+"=(function() "+pre.join(" ")+" return "+ST+","+GT+","+NV+" end)()");
 for(i=0;i<T.length;i++){
  var t=T[i];
  if(t.t==="ws"||t.t==="com")continue;
  for(var rs in recvStart)if(recvStart[rs]==i)recvOut[rs]=out.length;
  if(t.t==="op"&&(t.v==="."||t.v===":")&&fldId[sigIdx(T,i+1)]!==undefined){
   var k5=sigIdx(T,i+1);
   if(t.v==="."){emit("["+ST+"["+PUB(fldId[k5])+"]]");i=k5;continue;}
   if(recvStart[i]!==undefined){
    var rt=out.slice(recvOut[i]).join("");
    emit("["+ST+"["+PUB(fldId[k5])+"]]");
    var op2=sigIdx(T,k5+1);
    if(op2>=0&&T[op2].t==="op"&&T[op2].v==="("){
     var af=sigIdx(T,op2+1);
     if(af>=0&&T[af].t==="op"&&T[af].v===")"){emit("("+rt+")");i=af;}
     else{emit("("+rt+",");i=op2;}}
    i=Math.max(i,k5);continue;}
   emit(":");continue;}
  if(t.t==="str"){
   if(strId[i]!==undefined){emit("("+strId[i].map(function(x){return ST+"["+PUB(x)+"]";}).join("..")+")");continue;}
   emit(t.v);continue;}
  if(t.t==="num"){if(numId[i]!==undefined){emit(NV+"["+PUB(numId[i])+"]");continue;}emit(t.v);continue;}
  if(t.t==="name"){
   if(inFn(i)){emit(map[t.v]||t.v);continue;}
   if(fldId[i]!==undefined){emit(t.v);continue;}
   if(keyId[i]!==undefined){emit("["+ST+"["+PUB(keyId[i])+"]]");continue;}
   if(map[t.v]){emit(map[t.v]);continue;}
   if(gIdx[t.v]!==undefined&&!written[t.v]){emit(GT+"["+PUB(gIdx[t.v])+"]");continue;}
   emit(t.v);continue;}
  emit(t.v);}
 return {text:out.join(""),renamed:nRen,strings:nStr,numbers:nNum,globals:nGlob,frags:nFrag,decoys:nDec};}
var RT = [
"local SB,SC,TC,FL=string.byte,string.char,table.concat,math.floor",
"local XM={}",
"local function BX(a,b)",
"if bit32 and bit32.bxor then return bit32.bxor(a,b) end",
"local m=XM[a] if not m then m={} XM[a]=m end",
"local v=m[b] if v then return v end",
"local x,y,s,p=a,b,0,1",
"for _=1,8 do local u=x%2 local w=y%2 if u~=w then s=s+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end",
"m[b]=s return s end",
"local function HX(c)",
"if c>=48 and c<=57 then return c-48",
"elseif c>=97 and c<=102 then return c-87",
"elseif c>=65 and c<=70 then return c-55",
"else return -1 end end",
"local function KBS(sd)",
"local kb={} local s=(sd%2147483646)+1",
"for i=1,16 do s=(s*48271)%2147483647 kb[i]=s%256 end",
"return kb end",
"local function SCH(kb)",
"local MM=2147483647",
"local k1={} for i=0,255 do k1[i+1]=(kb[(i%16)+1]+i*7+13)%256 end",
"local k2={} for i=0,255 do k2[i+1]=(kb[((i*5+3)%16)+1]*3+i*11+29)%256 end",
"local sm=0 for i=1,16 do sm=sm+kb[i] end",
"local iv=(sm*7+11)%256",
"local s=1 for i=1,16 do s=(s*31+kb[i])%MM end",
"s=1+s%(MM-1)",
"local pm={} for i=0,255 do pm[i+1]=i end",
"for i=255,1,-1 do s=(s*48271)%MM local j=s%(i+1) local t=pm[i+1] pm[i+1]=pm[j+1] pm[j+1]=t end",
"local ip={} for i=0,255 do ip[pm[i+1]+1]=i end",
"local pl={} for c=33,126 do if c~=34 and c~=92 then pl[#pl+1]=c end end",
"for i=#pl-1,1,-1 do s=(s*48271)%MM local j=s%(i+1) local t=pl[i+1] pl[i+1]=pl[j+1] pl[j+1]=t end",
"local rv={} for i=1,85 do rv[pl[i]]=i-1 end",
"return k1,k2,iv,ip,rv end",
"local function B85D(enc,rv)",
"local out={} local n=#enc local i=1",
"while i<=n do",
"local rem=n-i+1 local take=rem<5 and rem or 5 local v=0",
"for k=0,4 do local ix if k<take then ix=rv[SB(enc,i+k)] or 0 else ix=84 end v=v*85+ix end",
"i=i+take",
"local cnt=take<5 and (take-1) or 4",
"if cnt>=1 then out[#out+1]=FL(v/16777216)%256 end",
"if cnt>=2 then out[#out+1]=FL(v/65536)%256 end",
"if cnt>=3 then out[#out+1]=FL(v/256)%256 end",
"if cnt>=4 then out[#out+1]=v%256 end",
"end",
"return out end",
"local function UNPERM(raw,ip)",
"local o={} for k=1,#raw do o[k]=(ip[raw[k]+1]-(k-1))%256 end",
"return o end",
"local function DEC(buf,k1,k2,iv,g)",
"local prev=iv",
"for k=1,#buf do",
"local c=buf[k]",
"buf[k]=(BX(BX(c,prev),k2[((k-1)%256)+1])-k1[((k-1)%256)+1]-g)%256",
"prev=c end",
"return buf end",
"local function LZD(d)",
"local ob={} local q=1 local nd=#d",
"while q<=nd do",
"local fg=d[q] q=q+1",
"for _=1,8 do",
"local bt=fg%2 fg=(fg-bt)/2",
"if bt==1 then",
"if q>nd then break end",
"ob[#ob+1]=d[q] q=q+1",
"else",
"if q+2>nd then break end",
"local v=d[q]*65536+d[q+1]*256+d[q+2] q=q+3",
"local off=FL(v/256)+1 local len=(v%256)+3",
"local bs=#ob-off+1",
"if bs<1 then return nil end",
"for j=1,len do ob[#ob+1]=ob[bs+j-1] end",
"end end end",
"return ob end",
"local function RT(C)",
"local k1,k2,iv,ip,rv",
"if C.key then",
"local kd=string.gsub(C.key,\"-\",\"\")",
"if #kd~=32 then return nil,\"keylen\" end",
"local kb={}",
"for i=1,32,2 do",
"local x,y=HX(SB(kd,i)),HX(SB(kd,i+1))",
"if x<0 or y<0 then return nil,\"hex\" end",
"kb[#kb+1]=x*16+y end",
"k1,k2,iv,ip,rv=SCH(kb)",
"else",
"local _,_,_,pip,prv=SCH(KBS(C.pmSeed))",
"ip,rv=pip,prv end",
"local raw=B85D(C.enc,rv)",
"local buf=UNPERM(raw,ip)",
"if C.key then",
"DEC(buf,k1,k2,iv,C.g or 0)",
"else",
"for i=#C.seeds,1,-1 do",
"local a,b,c=SCH(KBS(C.seeds[i]))",
"DEC(buf,a,b,c,C.g or 0) end end",
"local ob=LZD(buf)",
"if not ob then return nil,\"lz\" end",
"local sm=0 local parts,bufs,nb={},{},0",
"for k=1,#ob do",
"local b=ob[k] sm=(sm+b)%2147483647",
"nb=nb+1 bufs[nb]=SC(b)",
"if nb>=1024 then parts[#parts+1]=TC(bufs) nb=0 bufs={} end end",
"if nb>0 then parts[#parts+1]=TC(bufs) end",
"if sm~=C.chk then return nil,\"chk\" end",
"return TC(parts) end"
].join("\n");
var LN={SB:"SB",SC:"SC",TC:"TC",FL:"FL",GG:"GG",LD2:"LD2"};

var KICKMSG="Key is missing or invalid.";
function kickLua(SC){
 var c=[];for(var i=0;i<KICKMSG.length;i++)c.push(KICKMSG.charCodeAt(i));
 var pl=[80,108,97,121,101,114,115];
 return "pcall(function() game:GetService("+SC+"("+pl.join(",")+")).LocalPlayer:Kick("+SC+"("+c.join(",")+")) end)";}
function ridGen(r,used){
 var A="abcdefghijklmnopqrstuvwxyz",B="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_";
 return function(){for(var t=0;t<9999;t++){var s=A[Math.floor(r()*26)];
  for(var k=0;k<8;k++)s+=B[Math.floor(r()*63)];
  if(!used[s]){used[s]=1;return s;}}throw new Error("idspace");};}

function scanMap(t,fn){
 var out=[],i=0,n=t.length;
 function isW(c){return /[A-Za-z0-9_]/.test(c);}
 while(i<n){
  var c=t[i];
  if(c==="-"&&t[i+1]==="-"){var j=t.indexOf("\n",i);if(j<0)j=n;out.push(t.slice(i,j));i=j;continue;}
  if(c==="["){var m=/^\[(=*)\[/.exec(t.slice(i,i+10));
   if(m){var cl="]"+m[1]+"]",j=t.indexOf(cl,i+m[0].length);j=(j<0)?n:j+cl.length;out.push(t.slice(i,j));i=j;continue;}}
  if(c==='"'||c==="'"){var q=c,j=i+1;
   while(j<n){if(t[j]==="\\"){j+=2;continue;}if(t[j]===q){j++;break;}j++;}
   out.push(t.slice(i,j));i=j;continue;}
  if(/[A-Za-z_]/.test(c)){var j=i;while(j<n&&isW(t[j]))j++;out.push(fn(t.slice(i,j),"id"));i=j;continue;}
  if(/[0-9]/.test(c)){var j=i;while(j<n&&/[0-9]/.test(t[j]))j++;
   var nx=t[j]||"",pv=i>0?t[i-1]:"";
   if(nx==="."||nx==="e"||nx==="E"||nx==="x"||nx==="X"||pv==="."||pv==="x"||pv==="X"){out.push(t.slice(i,j));i=j;continue;}
   out.push(fn(t.slice(i,j),"num"));i=j;continue;}
  out.push(c);i++;}
 return out.join("");}
var NUMWL={"2147483647":1,"48271":1,"16777216":1,"65536":1,"1024":1,"85":1,"256":1};
function obfNums(t,seed){
 var r=rngf((seed^0x2545f491)>>>0);
 return scanMap(t,function(w,kind){
  if(kind!=="num"||!NUMWL[w])return w;
  var v=parseInt(w,10),a=2+Math.floor(r()*997),b=Math.floor(v/a),c=v-a*b;
  var f=Math.floor(r()*3);
  if(f===0)return "("+a+"*"+b+"+"+c+")";
  if(f===1)return "("+(v+c)+"-"+c+")";
  return "("+b+"*"+a+"+"+c+")";});}
function hideAliases(t,seed){
 var a="local SB,SC,TC,FL=string.byte,string.char,table.concat,math.floor";
 if(t.indexOf(a)<0)return t;
 var r=rngf((seed^0x51ed270b)>>>0);
 function fmt(x){var c=[];for(var i=0;i<x.length;i++)c.push(x.charCodeAt(i));
  return '("'+c.map(function(){return "%c";}).join("")+'"):format('+c.join(",")+')';}
 var used={},ks=[];
 for(var i=0;i<4;i++){var v;do{v=1000+Math.floor(r()*89000);}while(used[v]);used[v]=1;ks.push(v);}
 var tbl="local DSP={["+ks[0]+"]=string["+fmt("char")+"],["+ks[1]+"]=string["+fmt("byte")
        +"],["+ks[2]+"]=table["+fmt("concat")+"],["+ks[3]+"]=math["+fmt("floor")+"]}";
 t=t.replace(a,tbl);
 var map={SC:"(DSP["+ks[0]+"])",SB:"(DSP["+ks[1]+"])",TC:"(DSP["+ks[2]+"])",FL:"(DSP["+ks[3]+"])"};
 return scanMap(t,function(w,kind){return (kind==="id"&&map[w])?map[w]:w;});}
function addJunk(t,seed){
 var r=rngf((seed^0x27d4eb2f)>>>0);
 var A="abcdefghijklmnopqrstuvwxyz";
 var B="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_";
 var AL="!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxyz{|}~";
 function id(){var x=A[Math.floor(r()*26)];for(var i=0;i<9;i++)x+=B[Math.floor(r()*63)];return x;}
 var n=180+Math.floor(r()*80),parts=[];
 for(var i=0;i<n;i++){var L=120+Math.floor(r()*260),x="";
  for(var k=0;k<L;k++)x+=AL[Math.floor(r()*AL.length)];
  parts.push('"'+x+'"');}
 var jn=id(),cn=id();
 var blk="\nlocal "+jn+"={"+parts.join(",")+"}\nlocal "+cn+"=0\n"
   +"for i=1,#"+jn+" do "+cn+"=("+cn+"+#"+jn+"[i])%65536 end\n"
   +"if "+cn+"==65535 then "+jn+"=nil end\n";
 var at=t.lastIndexOf("\n--- UGeT NUKE Obfuscation");
 if(at<0)return t+blk;
 return t.slice(0,at)+blk+t.slice(at);}
function hideErrs(t){
 return t.replace(/"keylen"/g,"SC(107,101,121,108,101,110)")
         .replace(/"hex"/g,"SC(104,101,120)")
         .replace(/"lz"/g,"SC(108,122)")
         .replace(/"chk"/g,"SC(99,104,107)");}
function hideKey(t,seed){
 var r=rngf((seed^0x9e3779b9)>>>0);
 return t.replace(/local ([A-Za-z_]\w*)="([0-9a-f]{32})"/,function(_,nm,k){
  var e=[];for(var i=0;i<32;i++){var m=1+Math.floor(r()*200);e.push("("+(k.charCodeAt(i)+m)+"-"+m+")");}
  return "local "+nm+"=SC("+e.join(",")+")";});}
function flattenTail(t,seed){
 var re=/local (\w+),(\w+)=RT\(\{enc="[^"]*",chk=(\d+),key=(\w+),g=(\w+)\}\)\s*\nif not \1 then return end\s*\nlocal (\w+),(\w+)=(\w+)\(\1\)\s*\nif not \6 then return end\s*\n\1=nil\s*\nreturn \6\(\)/;
 var m=re.exec(t);if(!m)return null;
 var TX=m[1],ER=m[2],CHK=m[3],KEY=m[4],GG=m[5],FF=m[6],LD=m[8];
 var r=rngf((seed^0x6a09e667)>>>0),used={},ks=[];
 function nk(){for(var i=0;i<9999;i++){var v=1000+Math.floor(r()*89000);if(!used[v]){used[v]=1;return v;}}throw new Error("ks");}
 for(var i=0;i<9;i++)ks.push(nk());
 var ST="st_"+Math.floor(r()*1e6);
 var enc=m[0].match(/enc="([^"]*)"/)[1];
 var br=[];
 br.push("elseif "+ST+"=="+ks[0]+" then "+TX+","+ER+"=RT({enc=\""+enc+"\",chk="+CHK+",key="+KEY+",g="+GG+"}) "+ST+"="+ks[1]);
 br.push("elseif "+ST+"=="+ks[1]+" then "+ST+"=("+TX+" and "+ks[2]+" or nil)");
 br.push("elseif "+ST+"=="+ks[2]+" then "+FF+","+ER+"="+LD+"("+TX+") "+TX+"=nil "+ST+"="+ks[3]);
 br.push("elseif "+ST+"=="+ks[3]+" then "+ST+"=("+FF+" and "+ks[4]+" or nil)");
 br.push("elseif "+ST+"=="+ks[4]+" then return "+FF+"()");
 for(var j=5;j<9;j++)br.push("elseif "+ST+"=="+ks[j]+" then "+ST+"="+ks[(j+1)%9]);
 for(var a=br.length-1;a>0;a--){var b=Math.floor(r()*(a+1)),tmp=br[a];br[a]=br[b];br[b]=tmp;}
 br[0]=br[0].replace(/^elseif /,"if ");
 var body="local "+ST+"="+ks[0]+"\nwhile "+ST+" do\n"+br.join("\n")+"\nelse "+ST+"=nil end\nend";
 return t.slice(0,m.index)+body+t.slice(m.index+m[0].length);}

function renameIdents(t,seed){
 var r=rngf((seed^0x1b873593)>>>0);
 var names=["B85D","UNPERM","KBS","SCH","LZD","DEC","SB","SC","TC","FL","XM","BX","HX","RT","GG","LD2","EV","KY","TX","ER","FF","DSP"];
 var used={};names.forEach(function(n){used[n]=1;});
 var id=ridGen(r,used),map={};
 names.forEach(function(n){map[n]=id();});
 var out=[],i=0,n=t.length;
 function isW(c){return /[A-Za-z0-9_]/.test(c);}
 while(i<n){
  var c=t[i];
  if(c==="-"&&t[i+1]==="-"){var j=t.indexOf("\n",i);if(j<0)j=n;out.push(t.slice(i,j));i=j;continue;}
  if(c==="["){var m=/^\[(=*)\[/.exec(t.slice(i,i+10));
   if(m){var cl="]"+m[1]+"]",j=t.indexOf(cl,i+m[0].length);j=(j<0)?n:j+cl.length;out.push(t.slice(i,j));i=j;continue;}}
  if(c==='"'||c==="'"){var q=c,j=i+1;
   while(j<n){if(t[j]==="\\"){j+=2;continue;}if(t[j]===q){j++;break;}j++;}
   out.push(t.slice(i,j));i=j;continue;}
  if(/[A-Za-z_]/.test(c)){var j=i;while(j<n&&isW(t[j]))j++;
   var w=t.slice(i,j);out.push(map[w]||w);i=j;continue;}
  out.push(c);i++;}
 return out.join("");}

function guards(G,SC,SB,TC,FL,LD,rnd){
 function lit(t){var a=[];for(var i=0;i<t.length;i++)a.push(SC+"("+t.charCodeAt(i)+")");return TC+"({"+a.join(",")+"})";}
 var L=["local "+G+"=0"];
 var C=[];
 C.push("if "+SC+"(65,66)~="+lit("AB")+" then "+G+"="+G+"+1 end");
 C.push("if "+SB+"("+lit("A")+")~=65 then "+G+"="+G+"+2 end");
 C.push("if "+TC+"({"+SC+"(97),"+SC+"(98)})~="+SC+"(97,98) then "+G+"="+G+"+4 end");
 C.push("if "+FL+"(1.5)~=1 then "+G+"="+G+"+8 end");
 C.push("if not "+LD+" then "+G+"="+G+"+16 else local f="+LD+"("+lit("return 7")+") if not f or f()~=7 then "+G+"="+G+"+32 end end");
 C.push("if setmetatable({},{__index=function() return 42 end}).x~=42 then "+G+"="+G+"+64 end");
 C.push("if type({})~="+lit("table")+" or pcall(function() error("+lit("x")+") end)~=false then "+G+"="+G+"+128 end");
 var r=rnd||Math.random;
 for(var k=C.length-1;k>0;k--){var q=Math.floor(r()*(k+1)),t=C[k];C[k]=C[q];C[q]=t;}
 return L.concat(C);}
function loader(payload,seed,pmSeed,seeds,chk,njunk,nchunk){
 var r=rngf(seed),id=idgen(r,{}),V={};
 ["CH","OR","VV","ST","TX","ER","LD2"].forEach(function(k){V[k]=id();});
 var kk=[],jk=[],seen={};
 function nk(){for(var t=0;t<40000;t++){var v=1000+Math.floor(r()*89000);if(!seen[v]){seen[v]=1;return v;}}throw new Error("keyspace");}
 for(var i=0;i<4;i++)kk.push(nk());
 for(i=0;i<(njunk||6);i++)jk.push(nk());
 var END=nk(),GU=1+Math.floor(r()*900);
 var width=4096,chunks=[];
 for(i=0;i<payload.length;i+=width)chunks.push(payload.slice(i,i+width));
 var idx=[];for(i=0;i<chunks.length;i++)idx.push(i);
 for(i=idx.length-1;i>0;i--){var j=Math.floor(r()*(i+1)),t=idx[i];idx[i]=idx[j];idx[j]=t;}
 var phys=idx.map(function(x){return chunks[x];});
 var ord=new Array(chunks.length);
 for(i=0;i<idx.length;i++)ord[idx[i]]=i+1;
 var ms=sched(kbSeed(pmSeed));
 for(var jc=0;jc<(nchunk||2);jc++){var js="";for(var q2=0;q2<512;q2++)js+=ms.al.charAt(Math.floor(r()*85));phys.push(js);}
 var L=[];
 L.push(RT);
 L.push("local LD2=loadstring or load");
 guards(LN.GG,LN.SC,LN.SB,LN.TC,LN.FL,LN.LD2,r).forEach(function(x){L.push(x);});
 L.push("local "+V.CH+"={"+phys.map(function(x){return '"'+x+'"';}).join(",")+"}");
 L.push("local "+V.OR+"={"+ord.join(",")+"}");
 L.push("local "+V.VV+"={}");
 L.push("local "+V.ST+"={}");
 L.push(V.ST+"["+kk[0]+"]=function() local p={} for i=1,#"+V.OR+" do p[i]="+V.CH+"["+V.OR+"[i]] end "+V.VV+".E="+LN.TC+"(p) "+V.CH+"=nil "+V.OR+"=nil return "+kk[1]+" end");
 L.push(V.ST+"["+kk[1]+"]=function() local t,e=RT({enc="+V.VV+".E,chk="+chk+",seeds={"+seeds.join(",")+"},pmSeed="+pmSeed+",g=GG}) "+V.VV+".S=t "+V.VV+".X=e return "+kk[2]+" end");
 L.push(V.ST+"["+kk[2]+"]=function() if not "+V.VV+".S then return "+END+" end return "+kk[3]+" end");
 L.push(V.ST+"["+kk[3]+"]=function() return "+END+" end");
 for(i=0;i<jk.length;i++){
  var arr=[];for(var z=0;z<7;z++)arr.push(Math.floor(r()*255));
  L.push(V.ST+"["+jk[i]+"]=function() local t={"+arr.join(",")+"} local s=0 for i=1,#t do s=s+t[i] end if s<0 then return "+jk[(i+1)%jk.length]+" end return "+END+" end");}
 L.push("local g="+GU);
 L.push("local s0="+kk[0]);
 L.push("while g=="+GU+" do local f="+V.ST+"[s0] if not f then break end s0=f() if s0=="+END+" then break end end");
 L.push("if GG~=0 then return nil end");
 L.push("return "+V.VV+".S");
 return "(loadstring or load)((function(...)\n"+L.join("\n")+"\nend)(...))(...)";}
function stub(enc,chk,embed){
 var r=rngf(0x5eed);
 var L=[];
 L.push(RT);
 if(embed){L.push("local KY=\""+embed+"\"");}
 else{
 L.push("local EV=(function() local ok,t if getgenv then ok,t=pcall(getgenv) if ok and type(t)==\"table\" then return t end end if getfenv then ok,t=pcall(getfenv) if ok and type(t)==\"table\" then return t end end if type(_ENV)==\"table\" then return _ENV end return _G end)()");
  L.push("local KY=EV.SCRIPT_KEY");
  L.push("if type(KY)~=\"string\" then return end");}
 L.push("if not game or typeof==nil or task==nil then return end");
 L.push("local LD2=loadstring or load");
 guards(LN.GG,LN.SC,LN.SB,LN.TC,LN.FL,LN.LD2,r).forEach(function(x){L.push(x);});
 L.push("if GG~=0 then return end");
 L.push("local TX,ER=RT({enc=\""+enc+"\",chk="+chk+",key=KY,g=GG})");
 L.push("if not TX then return end");
 L.push("local f,e=LD2(TX)");
 L.push("if not f then return end");
 L.push("TX=nil");
 L.push("return f()");
 return L.join("\n");}
function genKey(){var b=new Uint8Array(16);
 if(typeof crypto!=="undefined"&&crypto.getRandomValues)crypto.getRandomValues(b);
 else for(var i=0;i<16;i++)b[i]=Math.floor(Math.random()*256);
 var h="";for(i=0;i<16;i++)h+=("0"+b[i].toString(16)).slice(-2);return h;}
function sealOuter(text,key,eff){
 var ks=sched(kbHex(key));
 var ib=utf8(text),ic=sum31(ib);
 var ilz=lz(ib,eff);
 var ie=enc(ilz,ks.K1,ks.K2,ks.IV);
 var ip=permute(ie,ks.pm);
 return {enc:b85(ip,ks.al),chk:ic};}
function build(src,seed,passes,effort,key,locked,mode){
 var P=function(v){postMessage({t:"p",v:v});};
 P(2);
 var raw=utf8(src);
 if(!raw.length)throw new Error("入力が空です");
 if(raw.length>MAX)throw new Error("入力が10MBを超えています");
 P(16);
 var eff=effort;if(raw.length>4194304&&eff>12)eff=12;
 var cb=utf8(src),chk=sum31(cb);
 var data=lz(cb,eff);
 P(36);
 var seeds=[];
 for(var i=0;i<passes;i++){
  var sd=(seed+i*7919+13)>>>0;seeds.push(sd);
  var sc=sched(kbSeed(sd));
  data=enc(data,sc.K1,sc.K2,sc.IV);}
 P(58);
 var pmSeed=(seed+104729)>>>0;
 var ms=sched(kbSeed(pmSeed));
 var payload=b85(permute(data,ms.pm),ms.al);
 P(72);
 var cur=loader(payload,seed+31337,pmSeed,seeds,chk,mode==='strong'?14:(mode==='balanced'?8:4),mode==='strong'?5:(mode==='balanced'?3:2));
 var inner="--- UGeT NUKE Obfuscation\nreturn "+cur+"\n--- UGeT NUKE Obfuscation\n";
 if(inner.length>MAX)throw new Error("出力が10MBを超えます");
 P(86);
 var kk=key||genKey();
 var so=sealOuter(inner,kk,eff);
 var text="--- UGeT NUKE Obfuscation\n"+stub(so.enc,so.chk,locked?"":kk)+"\n--- UGeT NUKE Obfuscation\n";
 if(text.length>MAX)throw new Error("出力が10MBを超えます");
 P(100);
 if(locked){text="do local _e=(getgenv and getgenv()) or (getfenv and getfenv()) or _ENV or _G\nif type(_e.SCRIPT_KEY)~=\"string\" or #_e.SCRIPT_KEY<32 then "+kickLua("string.char")+" return end end\n"+text;}
 var _flat=flattenTail(text,seed);var _didFlat=!!_flat;if(_flat)text=_flat;
 text=hideErrs(text);
 text=hideKey(text,seed);
 text=hideAliases(text,seed);
 text=renameIdents(text,seed);
 text=obfNums(text,seed);
 text=addJunk(text,seed);
 var _mt="UGeT-"+Math.floor(rngf((seed^0x1234567)>>>0)()*1e9).toString(36);
 text=text.split("--- UGeT NUKE Obfuscation").join("--- UGeT NUKE Obfuscation "+_mt);
 return {text:text,key:kk,meta:{rawLen:raw.length,outLen:text.length}};}
self.onmessage=function(e){
 var d=e.data;if(!d)return;
 try{
  if(d.cmd==="mutate"){postMessage({t:"mutate",text:mutate(d.src,d.seed||12345).text});return;}
  if(d.cmd==="rottest"){
   var L=["local FL=math.floor","local PW={[0]=1,2,4,8,16,32,64,128,256}","local bad=0","local tot=0",
    "for ro=1,7 do for b=0,255 do",
    "local e=((b*PW[ro])%256)+FL(b/PW[8-ro])",
    "local g=FL(e/PW[ro])+(e%PW[ro])*PW[8-ro]",
    "tot=tot+1 if g~=b then bad=bad+1 end",
    "end end","io.write(\"BAD:\"..bad..\"/\"..tot)"];
   postMessage({t:"rottest",lua:L.join("\n")});
   return;}
  if(d.cmd==="guardtest"){
   var gl=["local LD2=loadstring or load"];
   guards(LN.GG,LN.SC,LN.SB,LN.TC,LN.FL,LN.LD2,Math.random).forEach(function(x){gl.push(x);});
   gl.push("io.write(\"GG:\"..GG)");
   postMessage({t:"guardtest",lua:RT+"\n"+gl.join("\n")});
   return;}
  if(d.cmd==="selftest"){
   var kk=d.key||genKey();
   var src=d.src||"print(1)";
   var so=sealOuter(src,kk,24);
   var lua=RT+"\nlocal t,e=RT({enc=\""+so.enc+"\",chk="+so.chk+",key=\""+kk+"\",g=0})\n"
    +"if not t then io.write(\"ERR:\"..tostring(e)) else io.write(\"LEN:\"..#t..\"\\n\") io.write(t) end";
   postMessage({t:"selftest",lua:lua,key:kk,expect:src});
   return;}
  if(d.cmd!=="run")return;
  var mode='balanced';var want=d.passes||(mode==='strong'?6:(mode==='balanced'?4:3)),res=null;
  for(var L=want;L>=1;L--){
   try{res=build(d.src,d.seed,L,d.effort||24,d.key,d.locked,mode);break;}
   catch(err){var m=String(err&&err.message||err);
    if(m.indexOf("出力")>=0&&L>1)continue;
    throw err;}}
  postMessage({t:"done",text:res.text,key:res.key,meta:res.meta});
 }catch(err){postMessage({t:"error",m:String(err&&err.message||err)});}};
