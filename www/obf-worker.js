var MAX=10485760;
function rngf(s){var x=s>>>0;return function(){x=(x+0x6D2B79F5)>>>0;var t=Math.imul(x^(x>>>15),1|x);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};}
function utf8(s){if(typeof TextEncoder!=="undefined")return new TextEncoder().encode(s);
 var o=[],i;for(i=0;i<s.length;i++){var c=s.charCodeAt(i);
  if(c<128)o.push(c);else if(c<2048)o.push(192|(c>>6),128|(c&63));
  else if(c>=0xD800&&c<=0xDBFF&&i+1<s.length){var d=s.charCodeAt(i+1),cp=0x10000+((c-0xD800)<<10)+(d-0xDC00);i++;o.push(240|(cp>>18),128|((cp>>12)&63),128|((cp>>6)&63),128|(cp&63));}
  else o.push(224|(c>>12),128|((c>>6)&63),128|(c&63));}
 return new Uint8Array(o);}
function sum31(b){var s=0,i;for(i=0;i<b.length;i++)s=(s+b[i])%2147483647;return s;}
function BW(){this.b=[];this.c=new Uint8Array(65536);this.n=0;this.len=0;}
BW.prototype.put=function(x){if(this.n===65536){this.b.push(this.c);this.c=new Uint8Array(65536);this.n=0;}this.c[this.n++]=x;this.len++;};
BW.prototype.out=function(){var r=new Uint8Array(this.len),o=0,i;for(i=0;i<this.b.length;i++){r.set(this.b[i],o);o+=this.b[i].length;}r.set(this.c.subarray(0,this.n),o);return r;};
var GLOB={};
("game workspace Workspace Instance Enum UDim2 UDim Color3 Vector2 Vector3 CFrame NumberRange NumberSequence ColorSequence TweenInfo Ray Region3 Rect Font PhysicalProperties Random DateTime Axes Faces BrickColor OverlapParams RaycastParams buffer math string table task os coroutine bit32 debug utf8 wait spawn delay tick time typeof print warn error assert pcall xpcall ipairs pairs next select type tostring tonumber unpack setmetatable getmetatable rawget rawset rawequal rawlen require loadstring load loadfile dofile getfenv setfenv collectgarbage newproxy _G _VERSION getgenv getrenv getgc getinstances writefile readfile appendfile isfile isfolder makefolder listfiles delfile delfolder getcustomasset getsynasset syn http request http_request fluxus queue_on_teleport fireclickdetector firetouchinterest fireproximityprompt hookfunction hookmetamethod getrawmetatable setreadonly newcclosure clonefunction checkcaller getnamecallmethod getcallingscript identifyexecutor Drawing WebSocket").split(/\s+/).forEach(function(k){if(k)GLOB[k]=1;});
var KW={};("and break do else elseif end false for function goto if in local nil not or repeat return then true until while continue").split(" ").forEach(function(k){KW[k]=1;});
var PROT={self:1,_ENV:1,_G:1};
function lex(s){
 var T=[],i=0,n=s.length;
 while(i<n){
  var c=s[i],j,k,eq,cl,e,m;
  if(c===" "||c==="\t"||c==="\r"||c==="\n"){j=i;while(j<n&&(s[j]===" "||s[j]==="\t"||s[j]==="\r"||s[j]==="\n"))j++;T.push({t:"ws",v:s.slice(i,j)});i=j;continue;}
  if(c==="-"&&s[i+1]==="-"){
   j=i+2;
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
function islong(s,i){var k=i+1;while(s[k]==="=")k++;return s[k]==="[";}
function sig(T,i){var j=i;while(j<T.length&&(T[j].t==="ws"||T[j].t==="com"))j++;return T[j];}
function sigIdx(T,i){var j=i;while(j<T.length&&(T[j].t==="ws"||T[j].t==="com"))j++;return j<T.length?j:-1;}
function prevSig(T,i){var j=i-1;while(j>=0&&(T[j].t==="ws"||T[j].t==="com"))j--;return T[j];}
function unesc(raw){
 var o=[],i=0;
 while(i<raw.length){var c=raw[i];
  if(c!=="\\"){var cp=raw.charCodeAt(i);
   if(cp<128)o.push(cp);else{var b=utf8(raw[i]),z;for(z=0;z<b.length;z++)o.push(b[z]);}
   i++;continue;}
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
  var b=utf8(r),o=[],i;for(i=0;i<b.length;i++)o.push(b[i]);return o;}
 return unesc(tok.v.slice(1,-1));}
function keys(seed){var r=rngf(seed^0x9e3779b9),a=[],b=[],i;
 for(i=0;i<32;i++)a.push(1+Math.floor(r()*254));
 for(i=0;i<17;i++)b.push(1+Math.floor(r()*254));return [a,b];}
function encBytes(bytes,K1,K2){var o=[],i;for(i=0;i<bytes.length;i++)o.push((((bytes[i]+K2[i%17])&255)^K1[i%32]));return o;}
function idgen(r,used){var A="abcdefghijklmnopqrstuvwxyz",B="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_";
 return function(){for(var a=0;a<4000;a++){var s=A[Math.floor(r()*26)],n=3+Math.floor(r()*4),i;
  for(i=0;i<n;i++)s+=(A+B)[Math.floor(r()*(A.length+B.length))];
  if(!used[s]&&!KW[s]&&!GLOB[s]&&!PROT[s]){used[s]=1;return s;}}return "z"+Math.floor(r()*1e9);};}
function mutate(src,seed){
 var T=lex(src),r=rngf(seed^0x5bf03635),used={},i,j;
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
   j=i+1;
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
   if(p&&p.t==="op"&&p.v==="("){j=T.indexOf(p)+1;
    while(true){var q2=sig(T,j);if(!q2||(q2.t==="op"&&q2.v===")"))break;
     if(q2.t==="name"&&q2.v!=="...")add(q2.v);
     j=T.indexOf(q2)+1;}}
   continue;}
  if(tk.v==="for"){
   var f=sig(T,i+1);if(f&&f.t==="name"){add(f.v);j=T.indexOf(f)+1;
    while(true){var c2=sig(T,j);if(c2&&c2.t==="op"&&c2.v===","){var d2=sig(T,T.indexOf(c2)+1);if(d2&&d2.t==="name"){add(d2.v);j=T.indexOf(d2)+1;continue;}}break;}}
   continue;}}
 function inFn(idx){for(var z=0;z<fnRange.length;z++)if(idx>=fnRange[z][0]&&idx<fnRange[z][1])return true;return false;}
 var AS=["=","+=","-=","*=","/=","%=","^=","..="];
 for(i=0;i<T.length;i++){
  var t2=T[i];if(t2.t!=="name"||KW[t2.v]||PROT[t2.v]||inFn(i))continue;
  var pv=prevSig(T,i);
  if(pv&&pv.t==="op"&&(pv.v==="."||pv.v===":"))continue;
  var nx=sig(T,i+1);
  if(nx&&nx.t==="op"&&AS.indexOf(nx.v)>=0){
   var isKey=depth[i]>0&&pv&&pv.t==="op"&&(pv.v==="{"||pv.v===",");
   if(!isKey){written[t2.v]=1;continue;}}
  if(nx&&nx.t==="op"&&nx.v===","){
   var k3=sigIdx(T,i+1),names=[t2.v],ok=false;
   while(k3>=0){var q3=T[k3];
    if(q3.t==="op"&&q3.v===","){var n3=sigIdx(T,k3+1);if(n3<0||T[n3].t!=="name")break;names.push(T[n3].v);k3=sigIdx(T,n3+1);continue;}
    if(q3.t==="op"&&AS.indexOf(q3.v)>=0){ok=true;}break;}
   if(ok&&depth[i]===0)names.forEach(function(nm){if(!KW[nm]&&!PROT[nm])written[nm]=1;});}
 }
 var map={},nRen=0;
 Object.keys(decl).forEach(function(k){map[k]=nid();nRen++;});
 var pool=[],pIdx={},pBytes=[];
 function poolAdd(bytes,key){
  if(pIdx[key]!==undefined)return pIdx[key];
  var st=pBytes.length+1;
  for(var z=0;z<bytes.length;z++)pBytes.push(bytes[z]);
  var en=pBytes.length;
  pool.push([st,en]);
  var id=pool.length;
  pIdx[key]=id;return id;}
 function fieldTok(idx){
  if(inFn(idx))return false;
  var pv=prevSig(T,idx);
  return !!(pv&&pv.t==="op"&&(pv.v==="."||pv.v===":"));}
 var strId={},fldId={},nStr=0;
 for(i=0;i<T.length;i++){
  var tk2=T[i];
  if(tk2.t==="str"){
   var by=strBytes(tk2);
   if(by.length>131072)continue;
   strId[i]=poolAdd(by,"S"+by.join(","));nStr++;continue;}
  if(tk2.t==="name"&&fieldTok(i)){fldId[i]=poolAdd(utf8(tk2.v),"F"+tk2.v);}
 }
 var gnames=[],gIdx={};
 for(i=0;i<T.length;i++){
  var tk3=T[i];
  if(tk3.t!=="name"||KW[tk3.v]||PROT[tk3.v]||decl[tk3.v]||written[tk3.v])continue;
  if(inFn(i)||fieldTok(i))continue;
  var pv3=prevSig(T,i),nx3=sig(T,i+1);
  if(depth[i]>0&&nx3&&nx3.t==="op"&&nx3.v==="="&&pv3&&pv3.t==="op"&&(pv3.v==="{"||pv3.v===","))continue;
  if(gIdx[tk3.v]===undefined){gnames.push(tk3.v);gIdx[tk3.v]=gnames.length;}
 }
 var gPool=gnames.map(function(nm){return poolAdd(utf8(nm),"F"+nm);});
 var K=keys(seed^0x2545f491),K1=K[0],K2=K[1];
 var SD=nid(),ST=nid(),GT=nid(),PL=nid(),SS=nid(),EV=nid();
 var pre="local "+SD+"=(function()local A={"+K1.join(",")+"}local B={"+K2.join(",")+"}local C,T=string.char,table.concat local M={}local function X(a,b)local m=M[a]if not m then m={}M[a]=m end local v=m[b]if v then return v end local x,y,s,p=a,b,0,1 for _=1,8 do local u=x%2 local w=y%2 if u~=w then s=s+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end m[b]=s return s end return function(t)local o={}for i=1,#t do o[i]=C((X(t[i],A[(i-1)%#A+1])-B[(i-1)%#B+1])%256)end return T(o)end end)() ";
 pre+="local "+PL+"="+SD+"({"+encBytes(pBytes,K1,K2).join(",")+"}) ";
 pre+="local "+SS+"=string.sub ";
 pre+="local "+ST+"={"+pool.map(function(p){return SS+"("+PL+","+p[0]+","+p[1]+")";}).join(",")+"} ";
 pre+="local "+EV+"=(getfenv and getfenv()) or _ENV ";
 pre+="local "+GT+"={"+gPool.map(function(id){return EV+"["+ST+"["+id+"]]";}).join(",")+"} ";
 var recvStart={},i2;
 for(i=0;i<T.length;i++){
  if(T[i].t!=="op"||T[i].v!==":")continue;
  var nm=sigIdx(T,i+1);if(nm<0||T[nm].t!=="name")continue;
  var k4=i-1,start=-1,good=true;
  while(k4>=0){var q4=T[k4];
   if(q4.t==="ws"||q4.t==="com"){k4--;continue;}
   if(q4.t==="name"&&!KW[q4.v]){start=k4;k4--;continue;}
   if(q4.t==="op"&&q4.v==="."){k4--;if(k4>=0&&T[k4].t==="name"){continue;}good=false;break;}
   break;}
  if(good&&start>=0)recvStart[i]=start;
 }
 var out=[],nNum=0,brace=0,recvOut={},lastCh="";
 function emit(s){
  if(!s)return;
  var f=s.charAt(0);
  var w1=/[A-Za-z0-9_]/.test(lastCh),w2=/[A-Za-z0-9_]/.test(f);
  var o1=!w1&&lastCh!=="",o2=!w2;
  if(out.length&&((w1&&w2)||(o1&&o2)))out.push(" ");
  out.push(s);lastCh=s.charAt(s.length-1);}
 emit(pre);
 for(i=0;i<T.length;i++){
  var t=T[i];
  if(t.t==="ws"||t.t==="com")continue;
  if(recvStart[i]!==undefined){}
  for(var rs in recvStart){if(recvStart[rs]==i)recvOut[rs]=out.length;}
  if(t.t==="op"&&(t.v==="."||t.v===":")&&fldId[sigIdx(T,i+1)]!==undefined){
   var k5=sigIdx(T,i+1);
   if(t.v==="."){emit("["+ST+"["+fldId[k5]+"]]");i=k5;continue;}
   if(recvStart[i]!==undefined){
    var rt=out.slice(recvOut[i]).join("");
    emit("["+ST+"["+fldId[k5]+"]]");
    var op=sigIdx(T,k5+1);
    if(op>=0&&T[op].t==="op"&&T[op].v==="("){
     var af=sigIdx(T,op+1);
     if(af>=0&&T[af].t==="op"&&T[af].v===")"){emit("("+rt+")");i=af;}
     else{emit("("+rt+",");i=op;}
    }
    i=Math.max(i,k5);continue;}
   emit(":");continue;}
  if(t.t==="str"){
   if(strId[i]!==undefined){emit(ST+"["+strId[i]+"]");continue;}
   emit(t.v);continue;}
  if(t.t==="num"){
   if(/^[0-9]+$/.test(t.v)){
    var N=parseInt(t.v,10);
    if(isFinite(N)&&N>=0&&N<=2147483647){
     var dd=2+Math.floor(r()*95),qq=Math.floor(N/dd),rr=N-qq*dd;
     emit("("+qq+"*"+dd+"+"+rr+")");nNum++;continue;}}
   emit(t.v);continue;}
  if(t.t==="name"){
   if(inFn(i)){emit(map[t.v]||t.v);continue;}
   if(fldId[i]!==undefined){emit(t.v);continue;}
   var nx5=sig(T,i+1),pv5=prevSig(T,i);
   if(brace>0&&nx5&&nx5.t==="op"&&nx5.v==="="&&pv5&&pv5.t==="op"&&(pv5.v==="{"||pv5.v===",")){
    emit("["+ST+"["+poolAdd(utf8(t.v),"F"+t.v)+"]]");continue;}
   if(map[t.v]){emit(map[t.v]);continue;}
   if(gIdx[t.v]!==undefined&&!written[t.v]){emit(GT+"["+gIdx[t.v]+"]");continue;}
   emit(t.v);continue;}
  if(t.t==="op"){if(t.v==="{")brace++;else if(t.v==="}")brace=Math.max(0,brace-1);}
  emit(t.v);}
 return {text:out.join(""),renamed:nRen,strings:nStr,numbers:nNum,fields:Object.keys(fldId).length,globals:gnames.length};}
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
function crypt(b,K1,K2,prog){var o=new Uint8Array(b.length),i;
 for(i=0;i<b.length;i++){o[i]=(((b[i]+K2[i%17])&255)^K1[i%32]);if((i&524287)===0)prog(i/b.length);}
 prog(1);return o;}
function vmEncode(bytes,seed,prog){
 var r=rngf(seed^0x1b873593),perm=[],i;
 for(i=0;i<256;i++)perm.push(i);
 for(i=255;i>0;i--){var j=Math.floor(r()*(i+1)),t=perm[i];perm[i]=perm[j];perm[j]=t;}
 var inv=[];for(i=0;i<256;i++)inv[perm[i]]=i;
 var tags=[];while(tags.length<3){var v=Math.floor(r()*256);if(tags.indexOf(v)<0)tags.push(v);}
 var w=new BW(),n=bytes.length,p=0;
 while(p<n){
  var take=Math.min(192+Math.floor(r()*576),n-p);
  w.put(tags[0]);w.put((take>>8)&255);w.put(take&255);
  for(i=0;i<take;i++)w.put(perm[bytes[p+i]]);
  p+=take;
  if(r()<0.5){var jl=1+Math.floor(r()*40);w.put(tags[1]);w.put((jl>>8)&255);w.put(jl&255);for(i=0;i<jl;i++)w.put(Math.floor(r()*256));}
  if((p&262143)===0)prog(n?p/n:1);}
 w.put(tags[2]);w.put(0);w.put(0);
 prog(1);
 return {data:w.out(),inv:inv,tags:tags};}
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
  if((i&1048575)===0)prog(n?i/n:1);}
 prog(1);return out.join("");}
function encName(nm,K1,K2){return "{"+encBytes(Array.prototype.slice.call(utf8(nm)),K1,K2).join(",")+"}";}
function loader(payload,seed,alph,K1,K2,chk,inv,tags){
 var r=rngf(seed),id=idgen(r,{}),i;
 var V={};["A","N","E","SC","SB","TC","XM","BX","DB","DS","K1","K2","CH","OR","ST","V","T","X","M","F","U","EN","AL","RV","IP","TD","TJ","TE","SR","SM"].forEach(function(k){V[k]=id();});
 var kk=[],jk=[];
 for(i=0;i<6;i++)kk.push(1000+Math.floor(r()*89000));
 for(i=0;i<6;i++)jk.push(1000+Math.floor(r()*89000));
 var END=1000+Math.floor(r()*89000),GU=1+Math.floor(r()*900);
 var NE={};["table","error","unpack","math","floor"].forEach(function(n){NE[n]=encName(n,K1,K2);});
 var width=4096,chunks=[];
 for(i=0;i<payload.length;i+=width)chunks.push(payload.slice(i,i+width));
 var idx=[];for(i=0;i<chunks.length;i++)idx.push(i);
 for(i=idx.length-1;i>0;i--){var j=Math.floor(r()*(i+1)),t=idx[i];idx[i]=idx[j];idx[j]=t;}
 var phys=idx.map(function(x){return chunks[x];});
 var ord=new Array(chunks.length);
 for(i=0;i<idx.length;i++)ord[idx[i]]=i+1;
 var chunkLit="{"+phys.map(function(x){return '"'+x+'"';}).join(",")+"}";
 var ordLit="{"+ord.join(",")+"}";
 var L=[];
 L.push("local "+V.A+"={...}");
 L.push("local "+V.N+"=select('#',...)");
 L.push("local "+V.E+"=(getfenv and getfenv()) or _ENV");
 L.push("local "+V.SC+","+V.SB+","+V.TC+"=string.char,string.byte,table.concat");
 L.push("local "+V.XM+"={}");
 L.push("local function "+V.BX+"(a,b) local m="+V.XM+"[a] if not m then m={} "+V.XM+"[a]=m end local v=m[b] if v then return v end local x,y,s,p=a,b,0,1 for _=1,8 do local u=x%2 local w=y%2 if u~=w then s=s+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end m[b]=s return s end");
 L.push("local "+V.K1+"={"+K1.join(",")+"}");
 L.push("local "+V.K2+"={"+K2.join(",")+"}");
 L.push("local function "+V.DB+"(c,i) return ("+V.BX+"(c,"+V.K1+"[(i%#"+V.K1+")+1])-"+V.K2+"[(i%#"+V.K2+")+1])%256 end");
 L.push("local function "+V.DS+"(t) local o={} for i=1,#t do o[i]="+V.SC+"("+V.DB+"(t[i],i-1)) end return "+V.TC+"(o) end");
 L.push("local "+V.CH+"="+chunkLit);
 L.push("local "+V.OR+"="+ordLit);
 L.push("local "+V.IP+"={"+inv.join(",")+"}");
 L.push("local "+V.TD+","+V.TJ+","+V.TE+"="+tags[0]+","+tags[1]+","+tags[2]);
 L.push("local "+V.V+"={}");
 L.push("local "+V.ST+"={}");
 L.push(V.ST+"["+kk[0]+"]=function() local e,ds="+V.E+","+V.DS+" local o="+V.V);
 L.push("o.T=e[ds("+NE["table"]+")] o.X=e[ds("+NE["error"]+")] o.M=e[ds("+NE["math"]+")] o.F=o.M[ds("+NE["floor"]+")]");
 L.push("o.U=o.T[ds("+NE["unpack"]+")] or e[ds("+NE["unpack"]+")]");
 L.push("return "+kk[1]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[1]+"]=function() local p={} for i=1,#"+V.OR+" do p[i]="+V.CH+"["+V.OR+"[i]] end "+V.V+".E="+V.TC+"(p) return "+kk[2]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[2]+"]=function() local a="+V.DS+"("+encName(alph,K1,K2)+") local r={} for i=1,85 do r["+V.SB+"(a,i)]=i-1 end "+V.V+".R=r return "+kk[3]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[3]+"]=function()");
 L.push("local sb,sc,tc,u,f,db="+V.SB+","+V.SC+","+V.TC+","+V.V+".U,"+V.V+".F,"+V.DB);
 L.push("local enc,rev,ip="+V.V+".E,"+V.V+".R,"+V.IP);
 L.push("local TD,TJ,TE="+V.TD+","+V.TJ+","+V.TE);
 L.push("local n=#enc local ep=1 local q={} local qh,qt=1,0");
 L.push("local function fill() if ep>n then return false end local rem=n-ep+1 local take=rem<5 and rem or 5 local v=0");
 L.push("for i=0,4 do local ix if i<take then ix=rev[sb(enc,ep+i)] or 0 else ix=84 end v=v*85+ix end");
 L.push("ep=ep+take local cnt=take<5 and (take-1) or 4 if cnt<=0 then return true end");
 L.push("local bs={f(v/16777216)%256,f(v/65536)%256,f(v/256)%256,v%256}");
 L.push("for i=1,cnt do qt=qt+1 q[qt]=bs[i] end return true end");
 L.push("local function raw() if qh>qt then qh,qt=1,0 q={} if not fill() then return nil end end local b=q[qh] qh=qh+1 return b end");
 L.push("local vn,vt=0,0");
 L.push("local function vm() while true do if vn>0 then local op=raw() if op==nil then return nil end vn=vn-1 if vt==TD then return ip[op+1] end else");
 L.push("local tg=raw() if tg==nil then return nil end local h=raw() local l=raw() if l==nil then return nil end");
 L.push("if tg==TE then return nil end vt=tg vn=h*256+l end end end");
 L.push("local di=0");
 L.push("local function nx() local c=vm() if c==nil then return nil end local b=db(c,di) di=di+1 return b end");
 L.push("local W=65536 local win={} local wp=0 local sm=0");
 L.push("local out={} local buf={} local nb=0");
 L.push("local function emit(b) nb=nb+1 buf[nb]=b win[wp+1]=b wp=(wp+1)%W sm=(sm+b)%2147483647 if nb>=4096 then out[#out+1]=sc(u(buf,1,nb)) nb=0 buf={} end end");
 L.push("while true do local fg=nx() if not fg then break end");
 L.push("for _=1,8 do local bt=fg%2 fg=(fg-bt)/2");
 L.push("if bt==1 then local b=nx() if not b then break end emit(b)");
 L.push("else local t1=nx() local t2=nx() local t3=nx() if not t3 then break end");
 L.push("local v=t1*65536+t2*256+t3 local off=f(v/256)+1 local len=(v%256)+3");
 L.push("local sp=(wp-off)%W for _=1,len do local b=win[sp+1] if b==nil then b=0 end emit(b) sp=(sp+1)%W end end end end");
 L.push("if nb>0 then out[#out+1]=sc(u(buf,1,nb)) end");
 L.push(V.V+".S=tc(out) "+V.V+".K=sm return "+kk[4]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[4]+"]=function() if "+V.V+".K~="+chk+" then "+V.V+".X('integrity') end return "+kk[5]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[5]+"]=function() "+V.V+".O="+V.V+".S return "+END+" end");
 for(i=0;i<jk.length;i++){
  var arr=[];for(var z=0;z<7;z++)arr.push(Math.floor(r()*255));
  L.push(V.ST+"["+jk[i]+"]=function() local t={"+arr.join(",")+"} local s="+V.DS+"(t) if #s<0 then return "+jk[(i+1)%jk.length]+" end return "+END+" end");}
 L.push("local g=("+GU+"+"+V.BX+"(0,0))");
 L.push("local s0="+kk[0]);
 L.push("while g=="+GU+" do local f="+V.ST+"[s0] if not f then break end s0=f() if s0=="+END+" then break end end");
 L.push("return "+V.V+".O");
 return {text:"loadstring((function(...)\n"+L.join("\n")+"\nend)(...))(...)",cs:chunkLit,os:ordLit};}
function build(src,seed,layers,effort){
 var P=function(v){postMessage({t:"p",v:v});};
 P(1);
 var raw=utf8(src);
 if(!raw.length)throw new Error("入力が空です");
 if(raw.length>MAX)throw new Error("入力が10MBを超えています");
 var mu=mutate(src,seed);
 P(6);
 var eff=effort;
 if(raw.length>4194304&&eff>12)eff=12;
 var cur=mu.text,last=null,used=0,i;
 for(i=0;i<layers;i++){
  var base=6+i*44;
  var cb=utf8(cur);
  var chk=sum31(cb);
  var comp=lz(cb,eff,function(p){P(base+p*16);});
  var K=keys(seed+i*7919);
  var ciph=crypt(comp,K[0],K[1],function(p){P(base+16+p*7);});
  var vm=vmEncode(ciph,seed+i*104729,function(p){P(base+23+p*7);});
  var al=alpha(seed+i*15485863);
  var enc=b85(vm.data,al,function(p){P(base+30+p*10);});
  var ld=loader(enc,seed+i*31337,al,K[0],K[1],chk,vm.inv,vm.tags);
  last={ld:ld,chk:chk,alph:al,K1:K[0],K2:K[1],inv:vm.inv,tags:vm.tags};
  cur=ld.text;used=i+1;
  if(cur.length>MAX)break;
 }
 var text="--- UGeT NUKE Obfuscation\nreturn "+cur+"\n--- UGeT NUKE Obfuscation\n";
 if(text.length>MAX)throw new Error("出力が10MBを超えます");
 P(100);
 var cs=text.indexOf(last.ld.cs),os=text.indexOf(last.ld.os);
 return {text:text,meta:{rawLen:raw.length,outLen:text.length,layers:used,
  renamed:mu.renamed,strings:mu.strings,numbers:mu.numbers,fields:mu.fields,globals:mu.globals,
  chk:last.chk,alph:last.alph,K1:last.K1,K2:last.K2,inv:last.inv,tags:last.tags,
  cs:cs,ce:cs+last.ld.cs.length,os:os,oe:os+last.ld.os.length}};}
self.onmessage=function(e){
 var d=e.data;
 if(!d||d.cmd!=="run")return;
 try{
  var res;
  try{res=build(d.src,d.seed,d.layers||2,d.effort||24);}
  catch(err){
   if(String(err&&err.message||err).indexOf("出力")>=0){res=build(d.src,d.seed,1,64);}
   else throw err;}
  postMessage({t:"done",text:res.text,meta:res.meta});
 }catch(err){postMessage({t:"error",m:String(err&&err.message||err)});}
};
