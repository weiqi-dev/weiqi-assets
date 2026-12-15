function utf8(s) {
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 55296 && c <= 56319) {
      var n = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (n >= 56320 && n <= 57343) { c = 65536 + ((c - 55296) << 10) + n - 56320; i++; }
      else c = 65533;
    } else if (c >= 56320 && c <= 57343) c = 65533;
    if (c < 128) out.push(c);
    else if (c < 2048) out.push(192 | (c >>> 6), 128 | (c & 63));
    else if (c < 65536) out.push(224 | (c >>> 12), 128 | ((c >>> 6) & 63), 128 | (c & 63));
    else out.push(240 | (c >>> 18), 128 | ((c >>> 12) & 63), 128 | ((c >>> 6) & 63), 128 | (c & 63));
  }
  return out;
}
function pad(s, little) {
  var b = utf8(s), lo = (b.length * 8) >>> 0, hi = Math.floor(b.length / 0x20000000) >>> 0;
  b.push(128); while ((b.length & 63) !== 56) b.push(0);
  if (little) b.push(lo & 255, lo >>> 8 & 255, lo >>> 16 & 255, lo >>> 24 & 255, hi & 255, hi >>> 8 & 255, hi >>> 16 & 255, hi >>> 24 & 255);
  else b.push(hi >>> 24 & 255, hi >>> 16 & 255, hi >>> 8 & 255, hi & 255, lo >>> 24 & 255, lo >>> 16 & 255, lo >>> 8 & 255, lo & 255);
  return b;
}
function h32(x) { return ("00000000" + (x >>> 0).toString(16)).slice(-8); }
function md5(s) {
  var b = pad(s, true), shifts = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  var k = []; for (var z = 0; z < 64; z++) k[z] = Math.floor(Math.abs(Math.sin(z + 1)) * 4294967296) >>> 0;
  var a0 = 0x67452301, b0 = 0xEFCDAB89, c0 = 0x98BADCFE, d0 = 0x10325476;
  for (var off = 0; off < b.length; off += 64) {
    var w = []; for (var q = 0; q < 16; q++) { var p = off + q * 4; w[q] = (b[p] | b[p+1] << 8 | b[p+2] << 16 | b[p+3] << 24) >>> 0; }
    var a = a0, bb = b0, c = c0, d = d0;
    for (var i = 0; i < 64; i++) {
      var f, g;
      if (i < 16) { f = bb & c | ~bb & d; g = i; }
      else if (i < 32) { f = d & bb | ~d & c; g = (5*i+1)&15; }
      else if (i < 48) { f = bb ^ c ^ d; g = (3*i+5)&15; }
      else { f = c ^ (bb | ~d); g = (7*i)&15; }
      var x = (a + f + k[i] + w[g]) >>> 0, r = shifts[i];
      var rot = (x << r | x >>> (32-r)) >>> 0, oldD = d;
      d = c; c = bb; bb = (bb + rot) >>> 0; a = oldD;
    }
    a0 = (a0+a)>>>0; b0 = (b0+bb)>>>0; c0 = (c0+c)>>>0; d0 = (d0+d)>>>0;
  }
  return [a0,b0,c0,d0].map(function(x){ return h32(x).match(/../g).reverse().join(""); }).join("");
}
function sha1(s) {
  var b = pad(s, false), h = [0x67452301,0xEFCDAB89,0x98BADCFE,0x10325476,0xC3D2E1F0];
  for (var off = 0; off < b.length; off += 64) {
    var w = new Array(80);
    for (var i=0;i<16;i++){var p=off+i*4;w[i]=(b[p]<<24|b[p+1]<<16|b[p+2]<<8|b[p+3])>>>0;}
    for (var j=16;j<80;j++){var v=w[j-3]^w[j-8]^w[j-14]^w[j-16];w[j]=(v<<1|v>>>31)>>>0;}
    var a=h[0],bb=h[1],c=h[2],d=h[3],e=h[4];
    for(var t=0;t<80;t++){
      var f,kk;
      if(t<20){f=bb&c|~bb&d;kk=0x5A827999;}
      else if(t<40){f=bb^c^d;kk=0x6ED9EBA1;}
      else if(t<60){f=bb&c|bb&d|c&d;kk=0x8F1BBCDC;}
      else{f=bb^c^d;kk=0xCA62C1D6;}
      var ra=(a<<5|a>>>27)>>>0, tmp=(ra+f+e+kk+w[t])>>>0;
      e=d;d=c;c=(bb<<30|bb>>>2)>>>0;bb=a;a=tmp;
    }
    h[0]=(h[0]+a)>>>0;h[1]=(h[1]+bb)>>>0;h[2]=(h[2]+c)>>>0;h[3]=(h[3]+d)>>>0;h[4]=(h[4]+e)>>>0;
  }
  return h.map(h32).join("");
}
function yikeHeaders(arg) {
  var appKey = "3396jtzhK57XhJom";
  var appSecret = "hfdSXRKm0DQyLmNXmNCNkZpjy2o5q1Hk";
  var salt = "@1%e$5*f@3";
  arg = arg || {};
  var nonce = arg.nonce === undefined ? Math.round(Math.random() * 1e8).toString() : String(arg.nonce);
  var timestamp = arg.timestamp === undefined ? Date.now().toString() : String(arg.timestamp);
  var curtime = arg.curtime === undefined ? Date.now().toString() : String(arg.curtime);
  return {
    "AppKey": appKey,
    "CurTime": curtime,
    "CheckSum": sha1(appSecret + nonce + curtime),
    "Nonce": nonce,
    "accesstoken": md5(salt + md5(timestamp) + "web"),
    "usertoken": "-1",
    "version": "96813",
    "Platform": "web",
    "timestamp": timestamp,
    "uuid": "web",
    "accept-language": "zh-cn",
    "Content-Type": "application/json",
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://home.yikeweiqi.com/",
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
  };
}

function call(input) {
  if (!input || typeof input.method !== "string") throw new Error("缺少 method");
  if (!Array.isArray(input.args) || input.args.length !== 1) throw new Error("args 必须是含一个参数对象的数组");
  var arg = input.args[0];
  if (!arg || typeof arg !== "object" || Array.isArray(arg)) throw new Error("参数必须是对象");
  if (input.method === "yikeHeaders") return yikeHeaders(arg);
  if (typeof arg.text !== "string") throw new Error("text 必须是字符串");
  if (input.method === "md5") return md5(arg.text);
  if (input.method === "sha1") return sha1(arg.text);
  throw new Error("不支持的方法：" + input.method);
}
