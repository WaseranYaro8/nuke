var MAX=10485760;
function rngf(s){var x=s>>>0;return function(){x=(x+0x6D2B79F5)>>>0;var t=Math.imul(x^(x>>>15),1|x);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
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
function islong(s,i){var k=i+1;while(s[k]==="=")k++;return s[k]==="[";}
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
   while(j<n){var d=src_at(s,j);if(d==="\\"){j+=2;continue;}if(d===q){j++;break;}j++;}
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
function src_at(s,i){return s[i];}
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
 return function(){for(var a=0;a<5000;a++){var s=A[Math.floor(r()*26)],n=4+Math.floor(r()*4),i;
  for(i=0;i<n;i++)s+=(A+B)[Math.floor(r()*(A.length+B.length))];
  if(!used[s]&&!KW[s]&&!GLOB[s]&&!PROT[s]){used[s]=1;return s;}}return "zz"+Math.floor(r()*1e9);};}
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
     if(q2.t==="name"&&q2.v!=="...")add(q2.v);
     j2=T.indexOf(q2)+1;}}
   continue;}
  if(tk.v==="for"){
   var f=sig(T,i+1);if(f&&f.t==="name"){add(f.v);var j3=T.indexOf(f)+1;
    while(true){var c2=sig(T,j3);if(c2&&c2.t==="op"&&c2.v===","){var d2=sig(T,T.indexOf(c2)+1);if(d2&&d2.t==="name"){add(d2.v);j3=T.indexOf(d2)+1;continue;}}break;}}
   continue;}}
 function inFn(idx){for(var z=0;z<fnRange.length;z++)if(idx>=fnRange[z][0]&&idx<fnRange[z][1])return true;return false;}
 function fieldTok(idx){if(inFn(idx))return false;var pv=prevSig(T,idx);return !!(pv&&pv.t==="op"&&(pv.v==="."||pv.v===":"));}
 var AS=["=","+=","-=","*=","/=","%=","^=","..="];
 for(i=0;i<T.length;i++){
  var t2=T[i];if(t2.t!=="name"||KW[t2.v]||PROT[t2.v]||inFn(i))continue;
  var pv=prevSig(T,i);
  if(pv&&pv.t==="op"&&(pv.v==="."||pv.v===":"))continue;
  var nx=sig(T,i+1);
  if(nx&&nx.t==="op"&&AS.indexOf(nx.v)>=0){
   var isKey=depth[i]>0&&pv&&pv.t==="op"&&(pv.v==="{"||pv.v===",");
   if(!isKey)written[t2.v]=1;}}
 var map={},nRen=0;
 Object.keys(decl).forEach(function(k){map[k]=nid();nRen++;});
 var pool=[],pIdx={},pBytes=[],ranges=[];
 function poolAdd(bytes,key){
  if(pIdx[key]!==undefined)return pIdx[key];
  var st=pBytes.length;
  for(var z=0;z<bytes.length;z++)pBytes.push(bytes[z]);
  ranges.push([st,bytes.length]);
  pool.push(1);
  var id=pool.length;pIdx[key]=id;return id;}
 var strId={},fldId={},numId={},keyId={},nStr=0,nNum=0;
 for(i=0;i<T.length;i++){
  var tk2=T[i];
  if(tk2.t==="str"){var by=strBytes(tk2);if(by.length>131072)continue;strId[i]=poolAdd(by,"S"+by.join(","));nStr++;continue;}
  if(tk2.t==="name"&&fieldTok(i)){fldId[i]=poolAdd(utf8(tk2.v),"F"+tk2.v);continue;}
  if(tk2.t==="num"){numId[i]=poolAdd(utf8(tk2.v),"S"+utf8(tk2.v).join(","));nNum++;continue;}
  if(tk2.t==="name"&&!inFn(i)&&depth[i]>0){
   var nxk=sig(T,i+1),pvk=prevSig(T,i);
   if(nxk&&nxk.t==="op"&&nxk.v==="="&&pvk&&pvk.t==="op"&&(pvk.v==="{"||pvk.v===","))keyId[i]=poolAdd(utf8(tk2.v),"F"+tk2.v);}}
 var gIdx={},nGlob=0;
 for(i=0;i<T.length;i++){
  var tk3=T[i];
  if(tk3.t!=="name"||KW[tk3.v]||PROT[tk3.v]||decl[tk3.v]||written[tk3.v])continue;
  if(inFn(i)||fieldTok(i)||keyId[i]!==undefined)continue;
  if(gIdx[tk3.v]===undefined){gIdx[tk3.v]=poolAdd(utf8(tk3.v),"F"+tk3.v);nGlob++;}}
 var K=keys(seed^0x2545f491),K1=K[0],K2=K[1];
 var PB=nid(),RG=nid(),ST=nid(),GT=nid(),NV=nid(),EV=nid(),SCn=nid(),TCn=nid(),XMn=nid(),BXn=nid(),DBn=nid(),GG=nid(),LDR=nid(),KAn=nid(),KBn=nid();
 var pre=[];
 pre.push("local "+SCn+","+TCn+"=string.char,table.concat");
 pre.push("local "+LDR+"=loadstring or load");
 pre.push("local "+GG+"=0");
 pre.push("if "+SCn+"(65,66)~=\"AB\" then "+GG+"="+GG+"+1 end");
 pre.push("if string.byte(\"A\")~=65 then "+GG+"="+GG+"+2 end");
 pre.push("if "+TCn+"({\"a\",\"b\"})~=\"ab\" then "+GG+"="+GG+"+4 end");
 pre.push("if math.floor(1.5)~=1 then "+GG+"="+GG+"+8 end");
 pre.push("if not "+LDR+" then "+GG+"="+GG+"+16 else local f="+LDR+"(\"return 7\") if not f or f()~=7 then "+GG+"="+GG+"+32 end end");
 pre.push("if debug and debug.getinfo then local gi=debug.getinfo("+LDR+") if gi and gi.what~=\"C\" then "+GG+"="+GG+"+64 end local gc=debug.getinfo("+SCn+") if gc and gc.what~=\"C\" then "+GG+"="+GG+"+128 end end");
 pre.push("local "+XMn+"={}");
 pre.push("local function "+BXn+"(a,b) local m="+XMn+"[a] if not m then m={} "+XMn+"[a]=m end local v=m[b] if v then return v end local x,y,s,p=a,b,0,1 for _=1,8 do local u=x%2 local w=y%2 if u~=w then s=s+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end m[b]=s return s end");
 pre.push("local "+KAn+"={"+K1.join(",")+"}");
 pre.push("local "+KBn+"={"+K2.join(",")+"}");
 pre.push("local function "+DBn+"(c,i) return ("+BXn+"(c,"+KAn+"[(i%#"+KAn+")+1])-"+KBn+"[(i%#"+KBn+")+1]-"+GG+")%256 end");
 pre.push("local "+PB+"={"+encBytes(pBytes,K1,K2).join(",")+"}");
 pre.push("local "+RG+"={"+ranges.map(function(x){return "{"+x[0]+","+x[1]+"}";}).join(",")+"}");
 pre.push("local "+ST+"=setmetatable({},{__index=function(t,i) local r="+RG+"[i] if not r then return nil end local o={} for k=r[1],r[1]+r[2]-1 do o[#o+1]="+SCn+"("+DBn+"("+PB+"[k+1],k)) end local s="+TCn+"(o) t[i]=s return s end})");
 pre.push("local "+EV+"=(getfenv and getfenv()) or _ENV");
 pre.push("local "+GT+"=setmetatable({},{__index=function(t,i) local v="+EV+"["+ST+"[i]] t[i]=v return v end})");
 pre.push("local "+NV+"=setmetatable({},{__index=function(t,i) local v=tonumber("+ST+"[i]) t[i]=v return v end})");
 var recvStart={};
 for(i=0;i<T.length;i++){
  if(T[i].t!=="op"||T[i].v!==":")continue;
  var nm=sigIdx(T,i+1);if(nm<0||T[nm].t!=="name")continue;
  var k4=i-1,start=-1,good=true;
  while(k4>=0){var q4=T[k4];
   if(q4.t==="ws"||q4.t==="com"){k4--;continue;}
   if(q4.t==="name"&&!KW[q4.v]){start=k4;k4--;continue;}
   if(q4.t==="op"&&q4.v==="."){k4--;if(k4>=0&&T[k4].t==="name")continue;good=false;break;}
   break;}
  if(good&&start>=0)recvStart[i]=start;}
 var out=[],recvOut={},lastCh="";
 function emit(s){
  if(!s)return;
  var f=s.charAt(0);
  var w1=/[A-Za-z0-9_]/.test(lastCh),w2=/[A-Za-z0-9_]/.test(f);
  var o1=!w1&&lastCh!=="",o2=!w2;
  if(out.length&&((w1&&w2)||(o1&&o2)))out.push(" ");
  out.push(s);lastCh=s.charAt(s.length-1);}
 emit(pre.join(" "));
 for(i=0;i<T.length;i++){
  var t=T[i];
  if(t.t==="ws"||t.t==="com")continue;
  for(var rs in recvStart)if(recvStart[rs]==i)recvOut[rs]=out.length;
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
     else{emit("("+rt+",");i=op;}}
   i=Math.max(i,k5);continue;}
   emit(":");continue;}
  if(t.t==="str"){if(strId[i]!==undefined){emit(ST+"["+strId[i]+"]");continue;}emit(t.v);continue;}
  if(t.t==="num"){if(numId[i]!==undefined){emit(NV+"["+numId[i]+"]");continue;}emit(t.v);continue;}
  if(t.t==="name"){
   if(inFn(i)){emit(map[t.v]||t.v);continue;}
   if(fldId[i]!==undefined){emit(t.v);continue;}
   if(keyId[i]!==undefined){emit("["+ST+"["+keyId[i]+"]]");continue;}
   if(map[t.v]){emit(map[t.v]);continue;}
   if(gIdx[t.v]!==undefined&&!written[t.v]){emit(GT+"["+gIdx[t.v]+"]");continue;}
   emit(t.v);continue;}
  emit(t.v);}
 return {text:out.join(""),renamed:nRen,strings:nStr,numbers:nNum,globals:nGlob,pool:pool.length};}
function lz(b,effort,prog){
 var w=new BW(),i=0,k;
 if(effort<=0){
  while(i<b.length){var n0=Math.min(8,b.length-i),f0=0;for(k=0;k<n0;k++)f0|=(1<<k);w.put(f0);for(k=0;k<n0;k++)w.put(b[i+k]);i+=n0;if((i&524287)===0)prog(i/b.length);}
  prog(1);return w.out();}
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
   while(c>=0&&tries-->0){
    var dd=i-c;if(dd>W||dd<1)break;
    var lim=Math.min(mx,dd);
    var l=0;while(l<lim&&b[c+l]===b[i+l])l++;
    if(l>best){best=l;bo=dd;if(l>=lim)break;}
    c=prev[c%W];}
   prev[i%W]=head[hh];head[hh]=i;}
  if(best>=3){ref(bo,best);for(k=1;k<best;k++){if(i+k+2<b.length){var q=h3(i+k);prev[(i+k)%W]=head[q];head[q]=i+k;}}i+=best;}
  else{lit(b[i]);i++;}
  if((i&262143)===0)prog(i/b.length);}
 if(pb.length)flush();
 prog(1);
 return w.out();}
function crypt(b,K1,K2,prog){var o=new Uint8Array(b.length),i;
 for(i=0;i<b.length;i++){o[i]=(((b[i]+K2[i%17])&255)^K1[i%32]);if((i&524287)===0)prog(b.length?i/b.length:1);}
 prog(1);return o;}
function permEnc(bytes,seed,prog){
 var r=rngf(seed^0x1b873593),perm=[],i;
 for(i=0;i<256;i++)perm.push(i);
 for(i=255;i>0;i--){var j=Math.floor(r()*(i+1)),t=perm[i];perm[i]=perm[j];perm[j]=t;}
 var inv=[];for(i=0;i<256;i++)inv[perm[i]]=i;
 var out=new Uint8Array(bytes.length);
 for(i=0;i<bytes.length;i++){out[i]=perm[(bytes[i]+i)%256];if((i&524287)===0)prog(bytes.length?i/bytes.length:1);}
 prog(1);return {data:out,inv:inv};}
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
function DEC(N){
 var L=[];
 L.push("local sb,sc,tc,f,db="+N.SB+","+N.SC+","+N.TC+","+N.F+","+N.DB);
 L.push("local enc,rev,ip="+N.ENC+","+N.REV+","+N.IP);
 L.push("local raw={}");
 L.push("local n=#enc local i=1");
 L.push("while i<=n do");
 L.push("local rem=n-i+1 local take=rem<5 and rem or 5 local v=0");
 L.push("for k=0,4 do local ix if k<take then ix=rev[sb(enc,i+k)] or 0 else ix=84 end v=v*85+ix end");
 L.push("i=i+take");
 L.push("local cnt=take<5 and (take-1) or 4");
 L.push("if cnt>=1 then raw[#raw+1]=f(v/16777216)%256 end");
 L.push("if cnt>=2 then raw[#raw+1]=f(v/65536)%256 end");
 L.push("if cnt>=3 then raw[#raw+1]=f(v/256)%256 end");
 L.push("if cnt>=4 then raw[#raw+1]=v%256 end");
 L.push("end");
 L.push("local ciph={}");
 L.push("for k=1,#raw do ciph[k]=(ip[raw[k]+1]-(k-1))%256 end");
 L.push("raw=nil");
 L.push("local dec={}");
 L.push("for k=1,#ciph do dec[k]=db(ciph[k],k-1) end");
 L.push("ciph=nil");
 L.push("local ob={}");
 L.push("local q=1 local nd=#dec");
 L.push("while q<=nd do");
 L.push("local fg=dec[q] q=q+1");
 L.push("for _=1,8 do");
 L.push("local bt=fg%2 fg=(fg-bt)/2");
 L.push("if bt==1 then");
 L.push("if q>nd then break end");
 L.push("ob[#ob+1]=dec[q] q=q+1");
 L.push("else");
 L.push("if q+2>nd then break end");
 L.push("local v=dec[q]*65536+dec[q+1]*256+dec[q+2] q=q+3");
 L.push("local off=f(v/256)+1 local len=(v%256)+3");
 L.push("local base=#ob-off+1");
 L.push("if base<1 then base=1 end");
 L.push("for j=1,len do ob[#ob+1]=ob[base+j-1] end");
 L.push("end");
 L.push("end");
 L.push("end");
 L.push("dec=nil");
 L.push("local sm=0 local parts,buf,nb={},{},0");
 L.push("for k=1,#ob do local b=ob[k] sm=(sm+b)%2147483647 nb=nb+1 buf[nb]=sc(b)");
 L.push("if nb>=1024 then parts[#parts+1]=tc(buf) nb=0 buf={} end end");
 L.push("if nb>0 then parts[#parts+1]=tc(buf) end");
 L.push("ob=nil");
 L.push(N.S+"=tc(parts) "+N.K+"=sm");
 return L;}
function loader(payload,seed,alph,K1,K2,chk,inv){
 var r=rngf(seed),id=idgen(r,{parts:1,enc:1,rev:1,raw:1,ciph:1,dec:1,buf:1,base:1,take:1,cnt:1}),i;
 var V={};["A","N","E","SC","SB","TC","LD","GG","XM","BX","DB","DS","K1","K2","CH","OR","IP","ST","V","X","M","F","ENC","REV","S","K"].forEach(function(k){V[k]=id();});
 var kk=[],jk=[],seenK={};
 function newKey(){for(var t=0;t<20000;t++){var v=1000+Math.floor(r()*89000);if(!seenK[v]){seenK[v]=1;return v;}}throw new Error("key space exhausted");}
 for(i=0;i<6;i++)kk.push(newKey());
 for(i=0;i<10;i++)jk.push(newKey());
 var END=newKey(),GU=1+Math.floor(r()*900);
 var NE={};["error","math","floor"].forEach(function(n){NE[n]=encName(n,K1,K2);});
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
 L.push("local "+V.LD+"=loadstring or load");
 L.push("local "+V.GG+"=0");
 L.push("if "+V.SC+"(65,66)~=\"AB\" then "+V.GG+"="+V.GG+"+1 end");
 L.push("if "+V.SB+"(\"A\")~=65 then "+V.GG+"="+V.GG+"+2 end");
 L.push("if "+V.TC+"({\"a\",\"b\"})~=\"ab\" then "+V.GG+"="+V.GG+"+4 end");
 L.push("if not "+V.LD+" then "+V.GG+"="+V.GG+"+8 else local f="+V.LD+"(\"return 7\") if not f or f()~=7 then "+V.GG+"="+V.GG+"+16 end end");
 L.push("if debug and debug.getinfo then local gi=debug.getinfo("+V.LD+") if gi and gi.what~=\"C\" then "+V.GG+"="+V.GG+"+32 end local gc=debug.getinfo("+V.SC+") if gc and gc.what~=\"C\" then "+V.GG+"="+V.GG+"+64 end end");
 L.push("local "+V.XM+"={}");
 L.push("local function "+V.BX+"(a,b) local m="+V.XM+"[a] if not m then m={} "+V.XM+"[a]=m end local v=m[b] if v then return v end local x,y,s,p=a,b,0,1 for _=1,8 do local u=x%2 local w=y%2 if u~=w then s=s+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end m[b]=s return s end");
 L.push("local "+V.K1+"={"+K1.join(",")+"}");
 L.push("local "+V.K2+"={"+K2.join(",")+"}");
 L.push("local function "+V.DB+"(c,i) return ("+V.BX+"(c,"+V.K1+"[(i%#"+V.K1+")+1])-"+V.K2+"[(i%#"+V.K2+")+1]-"+V.GG+")%256 end");
 L.push("local function "+V.DS+"(t) local o={} for i=1,#t do o[i]="+V.SC+"("+V.DB+"(t[i],i-1)) end return "+V.TC+"(o) end");
 L.push("local "+V.CH+"="+chunkLit);
 L.push("local "+V.OR+"="+ordLit);
 L.push("local "+V.IP+"={"+inv.join(",")+"}");
 L.push("local "+V.V+"={}");
 L.push("local "+V.ST+"={}");
 L.push(V.ST+"["+kk[0]+"]=function() local e,ds="+V.E+","+V.DS+" local o="+V.V);
 L.push("o.X=e[ds("+NE["error"]+")] o.M=e[ds("+NE["math"]+")] o.F=o.M[ds("+NE["floor"]+")]");
 L.push("return "+kk[1]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[1]+"]=function() local p={} for i=1,#"+V.OR+" do p[i]="+V.CH+"["+V.OR+"[i]] end "+V.V+".E="+V.TC+"(p) return "+kk[2]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[2]+"]=function() local a="+V.DS+"("+encName(alph,K1,K2)+") local r={} for i=1,85 do r["+V.SB+"(a,i)]=i-1 end "+V.V+".R=r return "+kk[3]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[3]+"]=function()");
 DEC({SB:V.SB,SC:V.SC,TC:V.TC,F:V.V+".F",DB:V.DB,ENC:V.V+".E",REV:V.V+".R",IP:V.IP,S:V.V+".S",K:V.V+".K"}).forEach(function(x){L.push(x);});
 L.push("return "+kk[4]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[4]+"]=function() if "+V.V+".K~="+chk+" then "+V.V+".X('integrity') end return "+kk[5]+"+"+V.BX+"(0,0) end");
 L.push(V.ST+"["+kk[5]+"]=function() return "+END+" end");
 for(i=0;i<jk.length;i++){
  var arr=[];for(var z=0;z<7;z++)arr.push(Math.floor(r()*255));
  L.push(V.ST+"["+jk[i]+"]=function() local t={"+arr.join(",")+"} local s="+V.DS+"(t) if #s<0 then return "+jk[(i+1)%jk.length]+" end return "+END+" end");}
 L.push("local g=("+GU+"+"+V.BX+"(0,0))");
 L.push("local s0="+kk[0]);
 L.push("while g=="+GU+" do local f="+V.ST+"[s0] if not f then break end s0=f() if s0=="+END+" then break end end");
 L.push("return "+V.V+".S");
 return {text:"loadstring((function(...)\n"+L.join("\n")+"\nend)(...))(...)",cs:chunkLit,os:ordLit};}
function deriveKey(h){
 var kb=[],i;
 for(i=0;i<32;i+=2)kb.push(parseInt(h.substr(i,2),16));
 var K1=[],K2=[];
 for(i=0;i<32;i++)K1.push((kb[i%16]+i*7+13)%256);
 for(i=0;i<17;i++)K2.push((kb[(i*5+3)%16]*3+i*11+29)%256);
 var M=2147483647,s=1;
 for(i=0;i<16;i++)s=(s*31+kb[i])%M;
 s=1+s%(M-1);
 var perm=[];for(i=0;i<256;i++)perm.push(i);
 for(i=255;i>0;i--){s=(s*48271)%M;var j=s%(i+1);var t=perm[i];perm[i]=perm[j];perm[j]=t;}
 var inv=[];for(i=0;i<256;i++)inv[perm[i]]=i;
 var pool=[];for(i=33;i<=126;i++){if(i!==34&&i!==92)pool.push(i);}
 for(i=pool.length-1;i>0;i--){s=(s*48271)%M;var j2=s%(i+1);var t2=pool[i];pool[i]=pool[j2];pool[j2]=t2;}
 var alph="";for(i=0;i<85;i++)alph+=String.fromCharCode(pool[i]);
 return {K1:K1,K2:K2,perm:perm,inv:inv,alph:alph};}
function genKey(){
 var b=new Uint8Array(16);
 if(typeof crypto!=="undefined"&&crypto.getRandomValues)crypto.getRandomValues(b);
 else for(var i=0;i<16;i++)b[i]=Math.floor(Math.random()*256);
 var h="";for(var i=0;i<16;i++)h+=("0"+b[i].toString(16)).slice(-2);
 return h;}
function sealKey(text,key){
 var D=deriveKey(key);
 var raw=utf8(text);
 var comp=lz(raw,24,function(){});
 var out=new Uint8Array(comp.length);
 for(var i=0;i<comp.length;i++){
  var c=(((comp[i]+D.K2[i%17])&255)^D.K1[i%32]);
  out[i]=D.perm[(c+i)%256];}
 return {enc:b85(out,D.alph,function(){}),chk:sum31(raw)};}
function keyStub(enc,chk){
 var V={},r=rngf(0x5eed),id=idgen(r,{});
 ["K","KB","M","K1","K2","SS","PM","IP","PL","AL","RV","EN","SB","SC","TC","FL","XM","BX","RW","DC","OB","LD","GG","TX","HX"].forEach(function(k){V[k]=id();});
 var L=[];
 L.push("local "+V.K+"=...");
 L.push("if type("+V.K+")~=\"string\" or #"+V.K+"~=32 then return end");
 L.push("if not game or typeof==nil or task==nil then return end");
 L.push("local "+V.SB+","+V.SC+","+V.TC+","+V.FL+"=string.byte,string.char,table.concat,math.floor");
 L.push("local function "+V.HX+"(c) if c>=48 and c<=57 then return c-48 elseif c>=97 and c<=102 then return c-87 elseif c>=65 and c<=70 then return c-55 else return -1 end end");
 L.push("local "+V.KB+"={}");
 L.push("for i=1,32,2 do local x,y="+V.HX+"("+V.SB+"("+V.K+",i)),"+V.HX+"("+V.SB+"("+V.K+",i+1)) if x<0 or y<0 then return end "+V.KB+"[#"+V.KB+"+1]=x*16+y end");
 L.push("local "+V.M+"=2147483647");
 L.push("local "+V.K1+"={} for i=0,31 do "+V.K1+"[i+1]=("+V.KB+"[(i%16)+1]+i*7+13)%256 end");
 L.push("local "+V.K2+"={} for i=0,16 do "+V.K2+"[i+1]=("+V.KB+"[((i*5+3)%16)+1]*3+i*11+29)%256 end");
 L.push("local "+V.SS+"=1 for i=1,16 do "+V.SS+"=("+V.SS+"*31+"+V.KB+"[i])%"+V.M+" end "+V.SS+"=1+"+V.SS+"%("+V.M+"-1)");
 L.push("local "+V.PM+"={} for i=0,255 do "+V.PM+"[i+1]=i end");
 L.push("for i=255,1,-1 do "+V.SS+"=("+V.SS+"*48271)%"+V.M+" local j="+V.SS+"%(i+1) local t="+V.PM+"[i+1] "+V.PM+"[i+1]="+V.PM+"[j+1] "+V.PM+"[j+1]=t end");
 L.push("local "+V.IP+"={} for i=0,255 do "+V.IP+"["+V.PM+"[i+1]+1]=i end");
 L.push("local "+V.PL+"={} for c=33,126 do if c~=34 and c~=92 then "+V.PL+"[#"+V.PL+"+1]=c end end");
 L.push("for i=#"+V.PL+"-1,1,-1 do "+V.SS+"=("+V.SS+"*48271)%"+V.M+" local j="+V.SS+"%(i+1) local t="+V.PL+"[i+1] "+V.PL+"[i+1]="+V.PL+"[j+1] "+V.PL+"[j+1]=t end");
 L.push("local "+V.RV+"={} for i=1,85 do "+V.RV+"["+V.PL+"[i]]=i-1 end");
 L.push("local "+V.XM+"={}");
 L.push("local function "+V.BX+"(a,b) local m="+V.XM+"[a] if not m then m={} "+V.XM+"[a]=m end local v=m[b] if v then return v end local x,y,s,p=a,b,0,1 for _=1,8 do local u=x%2 local w=y%2 if u~=w then s=s+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end m[b]=s return s end");
 L.push("local "+V.EN+"=\""+enc+"\"");
 L.push("local "+V.RW+"={}");
 L.push("local n=#"+V.EN+" local i=1");
 L.push("while i<=n do");
 L.push("local rem=n-i+1 local take=rem<5 and rem or 5 local v=0");
 L.push("for k=0,4 do local ix if k<take then ix="+V.RV+"["+V.SB+"("+V.EN+",i+k)] or 0 else ix=84 end v=v*85+ix end");
 L.push("i=i+take local cnt=take<5 and (take-1) or 4");
 L.push("if cnt>=1 then "+V.RW+"[#"+V.RW+"+1]="+V.FL+"(v/16777216)%256 end");
 L.push("if cnt>=2 then "+V.RW+"[#"+V.RW+"+1]="+V.FL+"(v/65536)%256 end");
 L.push("if cnt>=3 then "+V.RW+"[#"+V.RW+"+1]="+V.FL+"(v/256)%256 end");
 L.push("if cnt>=4 then "+V.RW+"[#"+V.RW+"+1]=v%256 end");
 L.push("end");
 L.push("local "+V.DC+"={}");
 L.push("for k=1,#"+V.RW+" do local c=("+V.IP+"["+V.RW+"[k]+1]-(k-1))%256 "+V.DC+"[k]=("+V.BX+"(c,"+V.K1+"[((k-1)%32)+1])-"+V.K2+"[((k-1)%17)+1])%256 end");
 L.push(V.RW+"=nil");
 L.push("local "+V.OB+"={}");
 L.push("local q=1 local nd=#"+V.DC);
 L.push("while q<=nd do");
 L.push("local fg="+V.DC+"[q] q=q+1");
 L.push("for _=1,8 do");
 L.push("local bt=fg%2 fg=(fg-bt)/2");
 L.push("if bt==1 then");
 L.push("if q>nd then break end");
 L.push(V.OB+"[#"+V.OB+"+1]="+V.DC+"[q] q=q+1");
 L.push("else");
 L.push("if q+2>nd then break end");
 L.push("local v="+V.DC+"[q]*65536+"+V.DC+"[q+1]*256+"+V.DC+"[q+2] q=q+3");
 L.push("local off="+V.FL+"(v/256)+1 local len=(v%256)+3");
 L.push("local base=#"+V.OB+"-off+1");
 L.push("if base<1 then return end");
 L.push("for j=1,len do "+V.OB+"[#"+V.OB+"+1]="+V.OB+"[base+j-1] end");
 L.push("end");
 L.push("end");
 L.push("end");
 L.push(V.DC+"=nil");
 L.push("local sm=0 local parts,buf,nb={},{},0");
 L.push("for k=1,#"+V.OB+" do local b="+V.OB+"[k] sm=(sm+b)%2147483647 nb=nb+1 buf[nb]="+V.SC+"(b)");
 L.push("if nb>=1024 then parts[#parts+1]="+V.TC+"(buf) nb=0 buf={} end end");
 L.push("if nb>0 then parts[#parts+1]="+V.TC+"(buf) end");
 L.push(V.OB+"=nil");
 L.push("if sm~="+chk+" then return end");
 L.push("local "+V.TX+"="+V.TC+"(parts)");
 L.push("local "+V.LD+"=loadstring or load");
 L.push("local "+V.GG+"=0");
 L.push("if "+V.SC+"(65,66)~=\"AB\" then "+V.GG+"="+V.GG+"+1 end");
 L.push("if "+V.SB+"(\"A\")~=65 then "+V.GG+"="+V.GG+"+2 end");
 L.push("if "+V.TC+"({\"a\",\"b\"})~=\"ab\" then "+V.GG+"="+V.GG+"+4 end");
 L.push("if "+V.FL+"(1.5)~=1 then "+V.GG+"="+V.GG+"+8 end");
 L.push("if not "+V.LD+" then "+V.GG+"="+V.GG+"+16 else local f="+V.LD+"(\"return 7\") if not f or f()~=7 then "+V.GG+"="+V.GG+"+32 end end");
 L.push("if debug and debug.getinfo then local t={"+V.LD+","+V.SC+","+V.SB+","+V.TC+","+V.FL+",setmetatable,type,pcall} for _,fn in ipairs(t) do local gi=debug.getinfo(fn) if gi and gi.what~=\"C\" then "+V.GG+"="+V.GG+"+64 end end end");
 L.push("if "+V.GG+"~=0 then return end");
 L.push("local f="+V.LD+"("+V.TX+")");
 L.push("if f then return f() end");
 return L.join("\n");}
function build(src,seed,layers,effort,key){
 var P=function(v){postMessage({t:"p",v:v});};
 P(1);
 var raw=utf8(src);
 if(!raw.length)throw new Error("入力が空です");
 if(raw.length>MAX)throw new Error("入力が10MBを超えています");
 var mu=mutate(src,seed);
 P(6);
 var eff=effort;
 if(raw.length>4194304&&eff>12)eff=12;
 var cur=mu.text,last=null,used=0,metas=[],i;
 for(i=0;i<layers;i++){
  var base=6+i*30;
  var cb=utf8(cur);
  var chk=sum31(cb);
  var comp=lz(cb,eff,function(p){P(base+p*12);});
  var K=keys(seed+i*7919);
  var ciph=crypt(comp,K[0],K[1],function(p){P(base+12+p*5);});
  var pm=permEnc(ciph,seed+i*104729,function(p){P(base+17+p*4);});
  var al=alpha(seed+i*15485863);
  var enc=b85(pm.data,al,function(p){P(base+21+p*7);});
  var ld=loader(enc,seed+i*31337,al,K[0],K[1],chk,pm.inv);
  last={ld:ld,chk:chk,alph:al,K1:K[0],K2:K[1],inv:pm.inv};
  metas.push({chk:chk,alph:al,K1:K[0],K2:K[1],inv:pm.inv,
   cs:ld.text.indexOf(ld.cs),ce:ld.text.indexOf(ld.cs)+ld.cs.length,
   os:ld.text.indexOf(ld.os),oe:ld.text.indexOf(ld.os)+ld.os.length});
  cur=ld.text;used=i+1;
  if(cur.length>MAX)break;}
 var inner="--- UGeT NUKE Obfuscation\nreturn "+cur+"\n--- UGeT NUKE Obfuscation\n";
 if(inner.length>MAX)throw new Error("出力が10MBを超えます");
 var kk=key||genKey();
 var sk=sealKey(inner,kk);
 var text="--- UGeT NUKE Obfuscation\n"+keyStub(sk.enc,sk.chk)+"\n--- UGeT NUKE Obfuscation\n";
 if(text.length>MAX)throw new Error("出力が10MBを超えます");
 P(100);
 var cs=text.indexOf(last.ld.cs),os=text.indexOf(last.ld.os);
 return {text:text,key:kk,meta:{rawLen:raw.length,outLen:text.length,innerLen:inner.length,layers:used,
  renamed:mu.renamed,strings:mu.strings,numbers:mu.numbers,globals:mu.globals,pool:mu.pool,
  chk:last.chk,alph:last.alph,K1:last.K1,K2:last.K2,inv:last.inv,chain:metas,
  cs:cs,ce:cs+last.ld.cs.length,os:os,oe:os+last.ld.os.length}};}
function layerProbe(cur,seed,idx){
 var cb=utf8(cur);
 var chk=sum31(cb);
 var comp=lz(cb,24,function(){});
 var K=keys(seed+idx*7919);
 var ciph=crypt(comp,K[0],K[1],function(){});
 var pm=permEnc(ciph,seed+idx*104729,function(){});
 var al=alpha(seed+idx*15485863);
 var enc=b85(pm.data,al,function(){});
 var L=[];
 L.push("local XM={}");
 L.push("local function BX(a,b) local m=XM[a] if not m then m={} XM[a]=m end local v=m[b] if v then return v end local x,y,s,p=a,b,0,1 for _=1,8 do local u=x%2 local w=y%2 if u~=w then s=s+p end x=(x-u)/2 y=(y-w)/2 p=p*2 end m[b]=s return s end");
 L.push("local K1={"+K[0].join(",")+"}");
 L.push("local K2={"+K[1].join(",")+"}");
 L.push("local function DB(c,i) return (BX(c,K1[(i%#K1)+1])-K2[(i%#K2)+1])%256 end");
 L.push("local AL=\""+al+"\"");
 L.push("local REV={} for i=1,85 do REV[string.byte(AL,i)]=i-1 end");
 L.push("local IP={"+pm.inv.join(",")+"}");
 L.push("local ENC=\""+enc+"\"");
 DEC({SB:"string.byte",SC:"string.char",TC:"table.concat",F:"math.floor",DB:"DB",
      ENC:"ENC",REV:"REV",IP:"IP",S:"SOUT",K:"KOUT"}).forEach(function(x){L.push(x);});
 L.push("io.write(KOUT..' '..#SOUT)");
 return {lua:L.join("\n"),chk:chk,len:cb.length,next:loader(enc,seed+idx*31337,al,K[0],K[1],chk,pm.inv).text};}
self.onmessage=function(e){
 var d=e.data;
 if(!d)return;
 if(d.cmd==="mutate"){try{postMessage({t:"mutated",text:mutate(d.src,d.seed).text});}catch(err){postMessage({t:"error",m:String(err&&err.message||err)});}return;}
 if(d.cmd==="layers"){try{var cur=mutate(d.src,d.seed).text,res=[];
   for(var li=0;li<(d.layers||3);li++){var pr=layerProbe(cur,d.seed,li);res.push({lua:pr.lua,chk:pr.chk,len:pr.len});cur=pr.next;}
   postMessage({t:"layers",res:res});}catch(err){postMessage({t:"error",m:String(err&&err.message||err)});}return;}
 if(d.cmd!=="run")return;
 try{
  var want=d.layers||4,res2=null;
  for(var L2=want;L2>=1;L2--){
   try{res2=build(d.src,d.seed,L2,d.effort||24,d.key);break;}
   catch(err){
    var m=String(err&&err.message||err);
    if(m.indexOf("出力")>=0&&L2>1)continue;
    if(m.indexOf("出力")>=0){res2=build(d.src,d.seed,1,64,d.key);break;}
    throw err;}}
  postMessage({t:"done",text:res2.text,key:res2.key,meta:res2.meta});
 }catch(err){postMessage({t:"error",m:String(err&&err.message||err)});}
};
