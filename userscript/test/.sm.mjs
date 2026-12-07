var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/fflate/esm/index.mjs
import { createRequire } from "module";
function deflateSync(data, opts) {
  return dopt(data, opts || {}, 0, 0);
}
function inflateSync(data, opts) {
  return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
function gunzipSync(data, opts) {
  var st = gzs(data);
  if (st + 8 > data.length)
    err(6, "invalid gzip data");
  return inflt(data.subarray(st, -8), { i: 2 }, opts && opts.out || new u8(gzl(data)), opts && opts.dictionary);
}
function strToU8(str, latin1) {
  if (latin1) {
    var ar_1 = new u8(str.length);
    for (var i = 0; i < str.length; ++i)
      ar_1[i] = str.charCodeAt(i);
    return ar_1;
  }
  if (te)
    return te.encode(str);
  var l = str.length;
  var ar = new u8(str.length + (str.length >> 1));
  var ai = 0;
  var w = function(v) {
    ar[ai++] = v;
  };
  for (var i = 0; i < l; ++i) {
    if (ai + 5 > ar.length) {
      var n = new u8(ai + 8 + (l - i << 1));
      n.set(ar);
      ar = n;
    }
    var c = str.charCodeAt(i);
    if (c < 128 || latin1)
      w(c);
    else if (c < 2048)
      w(192 | c >> 6), w(128 | c & 63);
    else if (c > 55295 && c < 57344)
      c = 65536 + (c & 1023 << 10) | str.charCodeAt(++i) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
    else
      w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
  }
  return slc(ar, 0, ai);
}
function strFromU8(dat, latin1) {
  if (latin1) {
    var r3 = "";
    for (var i = 0; i < dat.length; i += 16384)
      r3 += String.fromCharCode.apply(null, dat.subarray(i, i + 16384));
    return r3;
  } else if (td) {
    return td.decode(dat);
  } else {
    var _a2 = dutf8(dat), s2 = _a2.s, r3 = _a2.r;
    if (r3.length)
      err(8);
    return s2;
  }
}
function zipSync(data, opts) {
  if (!opts)
    opts = {};
  var r3 = {};
  var files2 = [];
  fltn(data, "", r3, opts);
  var o = 0;
  var tot = 0;
  for (var fn in r3) {
    var _a2 = r3[fn], file = _a2[0], p = _a2[1];
    var compression = p.level == 0 ? 0 : 8;
    var f = strToU8(fn), s2 = f.length;
    var com = p.comment, m = com && strToU8(com), ms = m && m.length;
    var exl = exfl(p.extra);
    if (s2 > 65535)
      err(11);
    var d = compression ? deflateSync(file, p) : file, l = d.length;
    var c = crc();
    c.p(file);
    files2.push(mrg(p, {
      size: file.length,
      crc: c.d(),
      c: d,
      f,
      m,
      u: s2 != fn.length || m && com.length != ms,
      o,
      compression
    }));
    o += 30 + s2 + exl + l;
    tot += 76 + 2 * (s2 + exl) + (ms || 0) + l;
  }
  var out = new u8(tot + 22), oe = o, cdl = tot - o;
  for (var i = 0; i < files2.length; ++i) {
    var f = files2[i];
    wzh(out, f.o, f, f.f, f.u, f.c.length);
    var badd = 30 + f.f.length + exfl(f.extra);
    out.set(f.c, f.o + badd);
    wzh(out, o, f, f.f, f.u, f.c.length, f.o, f.m), o += 16 + badd + (f.m ? f.m.length : 0);
  }
  wzf(out, o, files2.length, cdl, oe);
  return out;
}
function unzipSync(data, opts) {
  var files2 = {};
  var e = data.length - 22;
  for (; b4(data, e) != 101010256; --e) {
    if (!e || data.length - e > 65558)
      err(13);
  }
  ;
  var c = b2(data, e + 8);
  if (!c)
    return {};
  var o = b4(data, e + 16);
  var z = b4(data, e - 20) == 117853008;
  if (z) {
    var ze = b4(data, e - 12);
    z = b4(data, ze) == 101075792;
    if (z) {
      c = b4(data, ze + 32);
      o = b4(data, ze + 48);
    }
  }
  var fltr = opts && opts.filter;
  for (var i = 0; i < c; ++i) {
    var _a2 = zh(data, o, z), c_2 = _a2[0], sc = _a2[1], su = _a2[2], fn = _a2[3], no = _a2[4], off = _a2[5], b = slzh(data, off);
    o = no;
    if (!fltr || fltr({
      name: fn,
      size: sc,
      originalSize: su,
      compression: c_2
    })) {
      if (!c_2)
        files2[fn] = slc(data, b, b + sc);
      else if (c_2 == 8)
        files2[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });
      else
        err(14, "unknown compression type " + c_2);
    }
  }
  return files2;
}
var require2, _a, Worker, isMarkedAsUntransferable, u8, u16, i32, fleb, fdeb, clim, freb, _a, fl, revfl, _b, fd, revfd, rev, x, i, hMap, flt, i, i, i, i, fdt, i, flm, flrm, fdm, fdrm, max, bits, bits16, shft, slc, ec, err, inflt, wbits, wbits16, hTree, ln, lc, clen, wfblk, wblk, deo, et, dflt, crct, crc, dopt, mrg, b2, b4, b8, wbytes, gzs, gzl, fltn, te, td, tds, dutf8, slzh, zh, z64hs, exfl, wzh, wzf;
var init_esm = __esm({
  "node_modules/fflate/esm/index.mjs"() {
    require2 = createRequire("/");
    try {
      _a = require2("worker_threads"), Worker = _a.Worker, isMarkedAsUntransferable = _a.isMarkedAsUntransferable;
    } catch (e) {
    }
    u8 = Uint8Array;
    u16 = Uint16Array;
    i32 = Int32Array;
    fleb = new u8([
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      1,
      1,
      1,
      1,
      2,
      2,
      2,
      2,
      3,
      3,
      3,
      3,
      4,
      4,
      4,
      4,
      5,
      5,
      5,
      5,
      0,
      /* unused */
      0,
      0,
      /* impossible */
      0
    ]);
    fdeb = new u8([
      0,
      0,
      0,
      0,
      1,
      1,
      2,
      2,
      3,
      3,
      4,
      4,
      5,
      5,
      6,
      6,
      7,
      7,
      8,
      8,
      9,
      9,
      10,
      10,
      11,
      11,
      12,
      12,
      13,
      13,
      /* unused */
      0,
      0
    ]);
    clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
    freb = function(eb, start) {
      var b = new u16(31);
      for (var i = 0; i < 31; ++i) {
        b[i] = start += 1 << eb[i - 1];
      }
      var r3 = new i32(b[30]);
      for (var i = 1; i < 30; ++i) {
        for (var j = b[i]; j < b[i + 1]; ++j) {
          r3[j] = j - b[i] << 5 | i;
        }
      }
      return { b, r: r3 };
    };
    _a = freb(fleb, 2);
    fl = _a.b;
    revfl = _a.r;
    fl[28] = 258, revfl[258] = 28;
    _b = freb(fdeb, 0);
    fd = _b.b;
    revfd = _b.r;
    rev = new u16(32768);
    for (i = 0; i < 32768; ++i) {
      x = (i & 43690) >> 1 | (i & 21845) << 1;
      x = (x & 52428) >> 2 | (x & 13107) << 2;
      x = (x & 61680) >> 4 | (x & 3855) << 4;
      rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
    }
    hMap = (function(cd, mb2, r3) {
      var s2 = cd.length;
      var i = 0;
      var l = new u16(mb2);
      for (; i < s2; ++i) {
        if (cd[i])
          ++l[cd[i] - 1];
      }
      var le = new u16(mb2);
      for (i = 1; i < mb2; ++i) {
        le[i] = le[i - 1] + l[i - 1] << 1;
      }
      var co;
      if (r3) {
        co = new u16(1 << mb2);
        var rvb = 15 - mb2;
        for (i = 0; i < s2; ++i) {
          if (cd[i]) {
            var sv = i << 4 | cd[i];
            var r_1 = mb2 - cd[i];
            var v = le[cd[i] - 1]++ << r_1;
            for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
              co[rev[v] >> rvb] = sv;
            }
          }
        }
      } else {
        co = new u16(s2);
        for (i = 0; i < s2; ++i) {
          if (cd[i]) {
            co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
          }
        }
      }
      return co;
    });
    flt = new u8(288);
    for (i = 0; i < 144; ++i)
      flt[i] = 8;
    for (i = 144; i < 256; ++i)
      flt[i] = 9;
    for (i = 256; i < 280; ++i)
      flt[i] = 7;
    for (i = 280; i < 288; ++i)
      flt[i] = 8;
    fdt = new u8(32);
    for (i = 0; i < 32; ++i)
      fdt[i] = 5;
    flm = /* @__PURE__ */ hMap(flt, 9, 0);
    flrm = /* @__PURE__ */ hMap(flt, 9, 1);
    fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
    fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
    max = function(a) {
      var m = a[0];
      for (var i = 1; i < a.length; ++i) {
        if (a[i] > m)
          m = a[i];
      }
      return m;
    };
    bits = function(d, p, m) {
      var o = p / 8 | 0;
      return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
    };
    bits16 = function(d, p) {
      var o = p / 8 | 0;
      return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
    };
    shft = function(p) {
      return (p + 7) / 8 | 0;
    };
    slc = function(v, s2, e) {
      if (s2 == null || s2 < 0)
        s2 = 0;
      if (e == null || e > v.length)
        e = v.length;
      return new u8(v.subarray(s2, e));
    };
    ec = [
      "unexpected EOF",
      "invalid block type",
      "invalid length/literal",
      "invalid distance",
      "stream finished",
      "no stream handler",
      ,
      // determined by compression function
      "no callback",
      "invalid UTF-8 data",
      "extra field too long",
      "date not in range 1980-2099",
      "filename too long",
      "stream finishing",
      "invalid zip data"
      // determined by unknown compression method
    ];
    err = function(ind, msg, nt) {
      var e = new Error(msg || ec[ind]);
      e.code = ind;
      if (Error.captureStackTrace)
        Error.captureStackTrace(e, err);
      if (!nt)
        throw e;
      return e;
    };
    inflt = function(dat, st, buf, dict) {
      var sl = dat.length, dl = dict ? dict.length : 0;
      if (!sl || st.f && !st.l)
        return buf || new u8(0);
      var noBuf = !buf;
      var resize = noBuf || st.i != 2;
      var noSt = st.i;
      if (noBuf)
        buf = new u8(sl * 3);
      var cbuf = function(l2) {
        var bl = buf.length;
        if (l2 > bl) {
          var nbuf = new u8(Math.max(bl * 2, l2));
          nbuf.set(buf);
          buf = nbuf;
        }
      };
      var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
      var tbts = sl * 8;
      do {
        if (!lm) {
          final = bits(dat, pos, 1);
          var type = bits(dat, pos + 1, 3);
          pos += 3;
          if (!type) {
            var s2 = shft(pos) + 4, l = dat[s2 - 4] | dat[s2 - 3] << 8, t = s2 + l;
            if (t > sl) {
              if (noSt)
                err(0);
              break;
            }
            if (resize)
              cbuf(bt + l);
            buf.set(dat.subarray(s2, t), bt);
            st.b = bt += l, st.p = pos = t * 8, st.f = final;
            continue;
          } else if (type == 1)
            lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
          else if (type == 2) {
            var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
            var tl2 = hLit + bits(dat, pos + 5, 31) + 1;
            pos += 14;
            var ldt = new u8(tl2);
            var clt = new u8(19);
            for (var i = 0; i < hcLen; ++i) {
              clt[clim[i]] = bits(dat, pos + i * 3, 7);
            }
            pos += hcLen * 3;
            var clb = max(clt), clbmsk = (1 << clb) - 1;
            var clm = hMap(clt, clb, 1);
            for (var i = 0; i < tl2; ) {
              var r3 = clm[bits(dat, pos, clbmsk)];
              pos += r3 & 15;
              var s2 = r3 >> 4;
              if (s2 < 16) {
                ldt[i++] = s2;
              } else {
                var c = 0, n = 0;
                if (s2 == 16)
                  n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i - 1];
                else if (s2 == 17)
                  n = 3 + bits(dat, pos, 7), pos += 3;
                else if (s2 == 18)
                  n = 11 + bits(dat, pos, 127), pos += 7;
                while (n--)
                  ldt[i++] = c;
              }
            }
            var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
            lbt = max(lt);
            dbt = max(dt);
            lm = hMap(lt, lbt, 1);
            dm = hMap(dt, dbt, 1);
          } else
            err(1);
          if (pos > tbts) {
            if (noSt)
              err(0);
            break;
          }
        }
        if (resize)
          cbuf(bt + 131072);
        var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
        var lpos = pos;
        for (; ; lpos = pos) {
          var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
          pos += c & 15;
          if (pos > tbts) {
            if (noSt)
              err(0);
            break;
          }
          if (!c)
            err(2);
          if (sym < 256)
            buf[bt++] = sym;
          else if (sym == 256) {
            lpos = pos, lm = null;
            break;
          } else {
            var add = sym - 254;
            if (sym > 264) {
              var i = sym - 257, b = fleb[i];
              add = bits(dat, pos, (1 << b) - 1) + fl[i];
              pos += b;
            }
            var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
            if (!d)
              err(3);
            pos += d & 15;
            var dt = fd[dsym];
            if (dsym > 3) {
              var b = fdeb[dsym];
              dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
            }
            if (pos > tbts) {
              if (noSt)
                err(0);
              break;
            }
            if (resize)
              cbuf(bt + 131072);
            var end = bt + add;
            if (bt < dt) {
              var shift = dl - dt, dend = Math.min(dt, end);
              if (shift + bt < 0)
                err(3);
              for (; bt < dend; ++bt)
                buf[bt] = dict[shift + bt];
            }
            for (; bt < end; ++bt)
              buf[bt] = buf[bt - dt];
          }
        }
        st.l = lm, st.p = lpos, st.b = bt, st.f = final;
        if (lm)
          final = 1, st.m = lbt, st.d = dm, st.n = dbt;
      } while (!final);
      return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
    };
    wbits = function(d, p, v) {
      v <<= p & 7;
      var o = p / 8 | 0;
      d[o] |= v;
      d[o + 1] |= v >> 8;
    };
    wbits16 = function(d, p, v) {
      v <<= p & 7;
      var o = p / 8 | 0;
      d[o] |= v;
      d[o + 1] |= v >> 8;
      d[o + 2] |= v >> 16;
    };
    hTree = function(d, mb2) {
      var t = [];
      for (var i = 0; i < d.length; ++i) {
        if (d[i])
          t.push({ s: i, f: d[i] });
      }
      var s2 = t.length;
      var t2 = t.slice();
      if (!s2)
        return { t: et, l: 0 };
      if (s2 == 1) {
        var v = new u8(t[0].s + 1);
        v[t[0].s] = 1;
        return { t: v, l: 1 };
      }
      t.sort(function(a, b) {
        return a.f - b.f;
      });
      t.push({ s: -1, f: 25001 });
      var l = t[0], r3 = t[1], i0 = 0, i1 = 1, i2 = 2;
      t[0] = { s: -1, f: l.f + r3.f, l, r: r3 };
      while (i1 != s2 - 1) {
        l = t[t[i0].f < t[i2].f ? i0++ : i2++];
        r3 = t[i0 != i1 && t[i0].f < t[i2].f ? i0++ : i2++];
        t[i1++] = { s: -1, f: l.f + r3.f, l, r: r3 };
      }
      var maxSym = t2[0].s;
      for (var i = 1; i < s2; ++i) {
        if (t2[i].s > maxSym)
          maxSym = t2[i].s;
      }
      var tr = new u16(maxSym + 1);
      var mbt = ln(t[i1 - 1], tr, 0);
      if (mbt > mb2) {
        var i = 0, dt = 0;
        var lft = mbt - mb2, cst = 1 << lft;
        t2.sort(function(a, b) {
          return tr[b.s] - tr[a.s] || a.f - b.f;
        });
        for (; i < s2; ++i) {
          var i2_1 = t2[i].s;
          if (tr[i2_1] > mb2) {
            dt += cst - (1 << mbt - tr[i2_1]);
            tr[i2_1] = mb2;
          } else
            break;
        }
        dt >>= lft;
        while (dt > 0) {
          var i2_2 = t2[i].s;
          if (tr[i2_2] < mb2)
            dt -= 1 << mb2 - tr[i2_2]++ - 1;
          else
            ++i;
        }
        for (; i >= 0 && dt; --i) {
          var i2_3 = t2[i].s;
          if (tr[i2_3] == mb2) {
            --tr[i2_3];
            ++dt;
          }
        }
        mbt = mb2;
      }
      return { t: new u8(tr), l: mbt };
    };
    ln = function(n, l, d) {
      return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
    };
    lc = function(c) {
      var s2 = c.length;
      while (s2 && !c[--s2])
        ;
      var cl = new u16(++s2);
      var cli = 0, cln = c[0], cls = 1;
      var w = function(v) {
        cl[cli++] = v;
      };
      for (var i = 1; i <= s2; ++i) {
        if (c[i] == cln && i != s2)
          ++cls;
        else {
          if (!cln && cls > 2) {
            for (; cls > 138; cls -= 138)
              w(32754);
            if (cls > 2) {
              w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
              cls = 0;
            }
          } else if (cls > 3) {
            w(cln), --cls;
            for (; cls > 6; cls -= 6)
              w(8304);
            if (cls > 2)
              w(cls - 3 << 5 | 8208), cls = 0;
          }
          while (cls--)
            w(cln);
          cls = 1;
          cln = c[i];
        }
      }
      return { c: cl.subarray(0, cli), n: s2 };
    };
    clen = function(cf, cl) {
      var l = 0;
      for (var i = 0; i < cl.length; ++i)
        l += cf[i] * cl[i];
      return l;
    };
    wfblk = function(out, pos, dat) {
      var s2 = dat.length;
      var o = shft(pos + 2);
      out[o] = s2 & 255;
      out[o + 1] = s2 >> 8;
      out[o + 2] = out[o] ^ 255;
      out[o + 3] = out[o + 1] ^ 255;
      for (var i = 0; i < s2; ++i)
        out[o + i + 4] = dat[i];
      return (o + 4 + s2) * 8;
    };
    wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
      wbits(out, p++, final);
      ++lf[256];
      var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
      var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
      var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
      var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
      var lcfreq = new u16(19);
      for (var i = 0; i < lclt.length; ++i)
        ++lcfreq[lclt[i] & 31];
      for (var i = 0; i < lcdt.length; ++i)
        ++lcfreq[lcdt[i] & 31];
      var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
      var nlcc = 19;
      for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
        ;
      var flen = bl + 5 << 3;
      var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
      var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
      if (bs >= 0 && flen <= ftlen && flen <= dtlen)
        return wfblk(out, p, dat.subarray(bs, bs + bl));
      var lm, ll, dm, dl;
      wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
      if (dtlen < ftlen) {
        lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
        var llm = hMap(lct, mlcb, 0);
        wbits(out, p, nlc - 257);
        wbits(out, p + 5, ndc - 1);
        wbits(out, p + 10, nlcc - 4);
        p += 14;
        for (var i = 0; i < nlcc; ++i)
          wbits(out, p + 3 * i, lct[clim[i]]);
        p += 3 * nlcc;
        var lcts = [lclt, lcdt];
        for (var it = 0; it < 2; ++it) {
          var clct = lcts[it];
          for (var i = 0; i < clct.length; ++i) {
            var len = clct[i] & 31;
            wbits(out, p, llm[len]), p += lct[len];
            if (len > 15)
              wbits(out, p, clct[i] >> 5 & 127), p += clct[i] >> 12;
          }
        }
      } else {
        lm = flm, ll = flt, dm = fdm, dl = fdt;
      }
      for (var i = 0; i < li; ++i) {
        var sym = syms[i];
        if (sym > 255) {
          var len = sym >> 18 & 31;
          wbits16(out, p, lm[len + 257]), p += ll[len + 257];
          if (len > 7)
            wbits(out, p, sym >> 23 & 31), p += fleb[len];
          var dst = sym & 31;
          wbits16(out, p, dm[dst]), p += dl[dst];
          if (dst > 3)
            wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
        } else {
          wbits16(out, p, lm[sym]), p += ll[sym];
        }
      }
      wbits16(out, p, lm[256]);
      return p + ll[256];
    };
    deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
    et = /* @__PURE__ */ new u8(0);
    dflt = function(dat, lvl, plvl, pre, post, st) {
      var s2 = st.z || dat.length;
      var o = new u8(pre + s2 + 5 * (1 + Math.ceil(s2 / 7e3)) + post);
      var w = o.subarray(pre, o.length - post);
      var lst = st.l;
      var pos = (st.r || 0) & 7;
      if (lvl) {
        if (pos)
          w[0] = st.r >> 3;
        var opt = deo[lvl - 1];
        var n = opt >> 13, c = opt & 8191;
        var msk_1 = (1 << plvl) - 1;
        var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
        var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
        var hsh = function(i2) {
          return (dat[i2] ^ dat[i2 + 1] << bs1_1 ^ dat[i2 + 2] << bs2_1) & msk_1;
        };
        var syms = new i32(25e3);
        var lf = new u16(288), df = new u16(32);
        var lc_1 = 0, eb = 0, i = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
        for (; i + 2 < s2; ++i) {
          var hv = hsh(i);
          var imod = i & 32767, pimod = head[hv];
          prev[imod] = pimod;
          head[hv] = imod;
          if (wi <= i) {
            var rem = s2 - i;
            if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
              pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i - bs, pos);
              li = lc_1 = eb = 0, bs = i;
              for (var j = 0; j < 286; ++j)
                lf[j] = 0;
              for (var j = 0; j < 30; ++j)
                df[j] = 0;
            }
            var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
            if (rem > 2 && hv == hsh(i - dif)) {
              var maxn = Math.min(n, rem) - 1;
              var maxd = Math.min(32767, i);
              var ml = Math.min(258, rem);
              while (dif <= maxd && --ch_1 && imod != pimod) {
                if (dat[i + l] == dat[i + l - dif]) {
                  var nl = 0;
                  for (; nl < ml && dat[i + nl] == dat[i + nl - dif]; ++nl)
                    ;
                  if (nl > l) {
                    l = nl, d = dif;
                    if (nl > maxn)
                      break;
                    var mmd = Math.min(dif, nl - 2);
                    var md = 0;
                    for (var j = 0; j < mmd; ++j) {
                      var ti = i - dif + j & 32767;
                      var pti = prev[ti];
                      var cd = ti - pti & 32767;
                      if (cd > md)
                        md = cd, pimod = ti;
                    }
                  }
                }
                imod = pimod, pimod = prev[imod];
                dif += imod - pimod & 32767;
              }
            }
            if (d) {
              syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
              var lin = revfl[l] & 31, din = revfd[d] & 31;
              eb += fleb[lin] + fdeb[din];
              ++lf[257 + lin];
              ++df[din];
              wi = i + l;
              ++lc_1;
            } else {
              syms[li++] = dat[i];
              ++lf[dat[i]];
            }
          }
        }
        for (i = Math.max(i, wi); i < s2; ++i) {
          syms[li++] = dat[i];
          ++lf[dat[i]];
        }
        pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i - bs, pos);
        if (!lst) {
          st.r = pos & 7 | w[pos / 8 | 0] << 3;
          pos -= 7;
          st.h = head, st.p = prev, st.i = i, st.w = wi;
        }
      } else {
        for (var i = st.w || 0; i < s2 + lst; i += 65535) {
          var e = i + 65535;
          if (e >= s2) {
            w[pos / 8 | 0] = lst;
            e = s2;
          }
          pos = wfblk(w, pos + 1, dat.subarray(i, e));
        }
        st.i = s2;
      }
      return slc(o, 0, pre + shft(pos) + post);
    };
    crct = /* @__PURE__ */ (function() {
      var t = new Int32Array(256);
      for (var i = 0; i < 256; ++i) {
        var c = i, k = 9;
        while (--k)
          c = (c & 1 && -306674912) ^ c >>> 1;
        t[i] = c;
      }
      return t;
    })();
    crc = function() {
      var c = -1;
      return {
        p: function(d) {
          var cr = c;
          for (var i = 0; i < d.length; ++i)
            cr = crct[cr & 255 ^ d[i]] ^ cr >>> 8;
          c = cr;
        },
        d: function() {
          return ~c;
        }
      };
    };
    dopt = function(dat, opt, pre, post, st) {
      if (!st) {
        st = { l: 1 };
        if (opt.dictionary) {
          var dict = opt.dictionary.subarray(-32768);
          var newDat = new u8(dict.length + dat.length);
          newDat.set(dict);
          newDat.set(dat, dict.length);
          dat = newDat;
          st.w = dict.length;
        }
      }
      return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
    };
    mrg = function(a, b) {
      var o = {};
      for (var k in a)
        o[k] = a[k];
      for (var k in b)
        o[k] = b[k];
      return o;
    };
    b2 = function(d, b) {
      return d[b] | d[b + 1] << 8;
    };
    b4 = function(d, b) {
      return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;
    };
    b8 = function(d, b) {
      return b4(d, b) + b4(d, b + 4) * 4294967296;
    };
    wbytes = function(d, b, v) {
      for (; v; ++b)
        d[b] = v, v >>>= 8;
    };
    gzs = function(d) {
      if (d[0] != 31 || d[1] != 139 || d[2] != 8)
        err(6, "invalid gzip data");
      var flg = d[3];
      var st = 10;
      if (flg & 4)
        st += (d[10] | d[11] << 8) + 2;
      for (var zs = (flg >> 3 & 1) + (flg >> 4 & 1); zs > 0; zs -= !d[st++])
        ;
      return st + (flg & 2);
    };
    gzl = function(d) {
      var l = d.length;
      return (d[l - 4] | d[l - 3] << 8 | d[l - 2] << 16 | d[l - 1] << 24) >>> 0;
    };
    fltn = function(d, p, t, o) {
      for (var k in d) {
        var val = d[k], n = p + k, op = o;
        if (Array.isArray(val))
          op = mrg(o, val[1]), val = val[0];
        if (ArrayBuffer.isView(val))
          t[n] = [val, op];
        else {
          t[n += "/"] = [new u8(0), op];
          fltn(val, n, t, o);
        }
      }
    };
    te = typeof TextEncoder != "undefined" && /* @__PURE__ */ new TextEncoder();
    td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
    tds = 0;
    try {
      td.decode(et, { stream: true });
      tds = 1;
    } catch (e) {
    }
    dutf8 = function(d) {
      for (var r3 = "", i = 0; ; ) {
        var c = d[i++];
        var eb = (c > 127) + (c > 223) + (c > 239);
        if (i + eb > d.length)
          return { s: r3, r: slc(d, i - 1) };
        if (!eb)
          r3 += String.fromCharCode(c);
        else if (eb == 3) {
          c = ((c & 15) << 18 | (d[i++] & 63) << 12 | (d[i++] & 63) << 6 | d[i++] & 63) - 65536, r3 += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);
        } else if (eb & 1)
          r3 += String.fromCharCode((c & 31) << 6 | d[i++] & 63);
        else
          r3 += String.fromCharCode((c & 15) << 12 | (d[i++] & 63) << 6 | d[i++] & 63);
      }
    };
    slzh = function(d, b) {
      return b + 30 + b2(d, b + 26) + b2(d, b + 28);
    };
    zh = function(d, b, z) {
      var fnl = b2(d, b + 28), efl = b2(d, b + 30), fn = strFromU8(d.subarray(b + 46, b + 46 + fnl), !(b2(d, b + 8) & 2048)), es = b + 46 + fnl;
      var _a2 = z64hs(d, es, efl, z, b4(d, b + 20), b4(d, b + 24), b4(d, b + 42)), sc = _a2[0], su = _a2[1], off = _a2[2];
      return [b2(d, b + 10), sc, su, fn, es + efl + b2(d, b + 32), off];
    };
    z64hs = function(d, b, l, z, sc, su, off) {
      var nsc = sc == 4294967295, nsu = su == 4294967295, noff = off == 4294967295, e = b + l;
      var nf = nsc + nsu + noff;
      if (z && nf) {
        for (; b + 4 < e; b += 4 + b2(d, b + 2)) {
          if (b2(d, b) == 1) {
            return [
              nsc ? b8(d, b + 4 + 8 * nsu) : sc,
              nsu ? b8(d, b + 4) : su,
              noff ? b8(d, b + 4 + 8 * (nsu + nsc)) : off,
              1
            ];
          }
        }
        if (z < 2)
          err(13);
      }
      return [sc, su, off, 0];
    };
    exfl = function(ex) {
      var le = 0;
      if (ex) {
        for (var k in ex) {
          var l = ex[k].length;
          if (l > 65535)
            err(9);
          le += l + 4;
        }
      }
      return le;
    };
    wzh = function(d, b, f, fn, u, c, ce, co) {
      var fl2 = fn.length, ex = f.extra, col = co && co.length;
      var exl = exfl(ex);
      wbytes(d, b, ce != null ? 33639248 : 67324752), b += 4;
      if (ce != null)
        d[b++] = 20, d[b++] = f.os;
      d[b] = 20, b += 2;
      d[b++] = f.flag << 1 | (c < 0 && 8), d[b++] = u && 8;
      d[b++] = f.compression & 255, d[b++] = f.compression >> 8;
      var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
      if (y < 0 || y > 119)
        err(10);
      wbytes(d, b, y << 25 | dt.getMonth() + 1 << 21 | dt.getDate() << 16 | dt.getHours() << 11 | dt.getMinutes() << 5 | dt.getSeconds() >> 1), b += 4;
      if (c != -1) {
        wbytes(d, b, f.crc);
        wbytes(d, b + 4, c < 0 ? -c - 2 : c);
        wbytes(d, b + 8, f.size);
      }
      wbytes(d, b + 12, fl2);
      wbytes(d, b + 14, exl), b += 16;
      if (ce != null) {
        wbytes(d, b, col);
        wbytes(d, b + 6, f.attrs);
        wbytes(d, b + 10, ce), b += 14;
      }
      d.set(fn, b);
      b += fl2;
      if (exl) {
        for (var k in ex) {
          var exf = ex[k], l = exf.length;
          wbytes(d, b, +k);
          wbytes(d, b + 2, l);
          d.set(exf, b + 4), b += 4 + l;
        }
      }
      if (col)
        d.set(co, b), b += col;
      return b;
    };
    wzf = function(o, b, c, d, e) {
      wbytes(o, b, 101010256);
      wbytes(o, b + 8, c);
      wbytes(o, b + 10, c);
      wbytes(o, b + 12, d);
      wbytes(o, b + 16, e);
    };
  }
});

// node_modules/protobufjs/src/util/aspromise.js
var require_aspromise = __commonJS({
  "node_modules/protobufjs/src/util/aspromise.js"(exports, module) {
    "use strict";
    module.exports = asPromise;
    function asPromise(fn, ctx) {
      var params = new Array(arguments.length - 1), offset = 0, index = 2, pending = true;
      while (index < arguments.length)
        params[offset++] = arguments[index++];
      return new Promise(function executor(resolve, reject) {
        params[offset] = function callback(err2) {
          if (pending) {
            pending = false;
            if (err2)
              reject(err2);
            else {
              var params2 = new Array(arguments.length - 1), offset2 = 0;
              while (offset2 < params2.length)
                params2[offset2++] = arguments[offset2];
              resolve.apply(null, params2);
            }
          }
        };
        try {
          fn.apply(ctx || null, params);
        } catch (err2) {
          if (pending) {
            pending = false;
            reject(err2);
          }
        }
      });
    }
  }
});

// node_modules/protobufjs/src/util/base64.js
var require_base64 = __commonJS({
  "node_modules/protobufjs/src/util/base64.js"(exports) {
    "use strict";
    var base64 = exports;
    base64.length = function length(string) {
      var p = string.length;
      if (!p)
        return 0;
      while (p > 0 && string.charAt(p - 1) === "=")
        --p;
      return Math.floor(p * 3 / 4);
    };
    var b642 = new Array(64);
    var s64 = new Array(123);
    for (i = 0; i < 64; )
      s64[b642[i] = i < 26 ? i + 65 : i < 52 ? i + 71 : i < 62 ? i - 4 : i - 59 | 43] = i++;
    var i;
    s64[45] = 62;
    s64[95] = 63;
    base64.encode = function encode(buffer, start, end) {
      var parts = null, chunk = [];
      var i2 = 0, j = 0, t;
      while (start < end) {
        var b = buffer[start++];
        switch (j) {
          case 0:
            chunk[i2++] = b642[b >> 2];
            t = (b & 3) << 4;
            j = 1;
            break;
          case 1:
            chunk[i2++] = b642[t | b >> 4];
            t = (b & 15) << 2;
            j = 2;
            break;
          case 2:
            chunk[i2++] = b642[t | b >> 6];
            chunk[i2++] = b642[b & 63];
            j = 0;
            break;
        }
        if (i2 > 8191) {
          (parts || (parts = [])).push(String.fromCharCode.apply(String, chunk));
          i2 = 0;
        }
      }
      if (j) {
        chunk[i2++] = b642[t];
        chunk[i2++] = 61;
        if (j === 1)
          chunk[i2++] = 61;
      }
      if (parts) {
        if (i2)
          parts.push(String.fromCharCode.apply(String, chunk.slice(0, i2)));
        return parts.join("");
      }
      return String.fromCharCode.apply(String, chunk.slice(0, i2));
    };
    var invalidEncoding = "invalid encoding";
    base64.decode = function decode(string, buffer, offset) {
      var start = offset;
      var j = 0, t;
      for (var i2 = 0; i2 < string.length; ) {
        var c = string.charCodeAt(i2++);
        if (c === 61 && j > 1)
          break;
        if ((c = s64[c]) === void 0)
          throw Error(invalidEncoding);
        switch (j) {
          case 0:
            t = c;
            j = 1;
            break;
          case 1:
            buffer[offset++] = t << 2 | (c & 48) >> 4;
            t = c;
            j = 2;
            break;
          case 2:
            buffer[offset++] = (t & 15) << 4 | (c & 60) >> 2;
            t = c;
            j = 3;
            break;
          case 3:
            buffer[offset++] = (t & 3) << 6 | c;
            j = 0;
            break;
        }
      }
      if (j === 1)
        throw Error(invalidEncoding);
      return offset - start;
    };
    var base64Re = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
    var base64UrlRe = /[-_]/;
    var base64UrlNoPaddingRe = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2}(?:==)?|[A-Za-z0-9_-]{3}=?)?$/;
    base64.test = function test(string) {
      return base64Re.test(string) || base64UrlRe.test(string) && base64UrlNoPaddingRe.test(string);
    };
  }
});

// node_modules/protobufjs/src/util/eventemitter.js
var require_eventemitter = __commonJS({
  "node_modules/protobufjs/src/util/eventemitter.js"(exports, module) {
    "use strict";
    module.exports = EventEmitter;
    function EventEmitter() {
      this._listeners = /* @__PURE__ */ Object.create(null);
    }
    EventEmitter.prototype.on = function on(evt, fn, ctx) {
      (this._listeners[evt] || (this._listeners[evt] = [])).push({
        fn,
        ctx: ctx || this
      });
      return this;
    };
    EventEmitter.prototype.off = function off(evt, fn) {
      if (evt === void 0)
        this._listeners = /* @__PURE__ */ Object.create(null);
      else {
        if (fn === void 0)
          this._listeners[evt] = [];
        else {
          var listeners = this._listeners[evt];
          if (!listeners)
            return this;
          for (var i = 0; i < listeners.length; )
            if (listeners[i].fn === fn)
              listeners.splice(i, 1);
            else
              ++i;
        }
      }
      return this;
    };
    EventEmitter.prototype.emit = function emit(evt) {
      var listeners = this._listeners[evt];
      if (listeners) {
        var args = [], i = 1;
        for (; i < arguments.length; )
          args.push(arguments[i++]);
        for (i = 0; i < listeners.length; )
          listeners[i].fn.apply(listeners[i++].ctx, args);
      }
      return this;
    };
  }
});

// node_modules/protobufjs/src/util/float.js
var require_float = __commonJS({
  "node_modules/protobufjs/src/util/float.js"(exports, module) {
    "use strict";
    module.exports = factory(factory);
    function factory(exports2) {
      if (typeof Float32Array !== "undefined") (function() {
        var f32 = new Float32Array([-0]), f8b = new Uint8Array(f32.buffer), le = f8b[3] === 128;
        function writeFloat_f32_cpy(val, buf, pos) {
          f32[0] = val;
          buf[pos] = f8b[0];
          buf[pos + 1] = f8b[1];
          buf[pos + 2] = f8b[2];
          buf[pos + 3] = f8b[3];
        }
        function writeFloat_f32_rev(val, buf, pos) {
          f32[0] = val;
          buf[pos] = f8b[3];
          buf[pos + 1] = f8b[2];
          buf[pos + 2] = f8b[1];
          buf[pos + 3] = f8b[0];
        }
        exports2.writeFloatLE = le ? writeFloat_f32_cpy : writeFloat_f32_rev;
        exports2.writeFloatBE = le ? writeFloat_f32_rev : writeFloat_f32_cpy;
        function readFloat_f32_cpy(buf, pos) {
          f8b[0] = buf[pos];
          f8b[1] = buf[pos + 1];
          f8b[2] = buf[pos + 2];
          f8b[3] = buf[pos + 3];
          return f32[0];
        }
        function readFloat_f32_rev(buf, pos) {
          f8b[3] = buf[pos];
          f8b[2] = buf[pos + 1];
          f8b[1] = buf[pos + 2];
          f8b[0] = buf[pos + 3];
          return f32[0];
        }
        exports2.readFloatLE = le ? readFloat_f32_cpy : readFloat_f32_rev;
        exports2.readFloatBE = le ? readFloat_f32_rev : readFloat_f32_cpy;
      })();
      else (function() {
        function writeFloat_ieee754(writeUint, val, buf, pos) {
          var sign = val < 0 ? 1 : 0;
          if (sign)
            val = -val;
          if (val === 0)
            writeUint(1 / val > 0 ? (
              /* positive */
              0
            ) : (
              /* negative 0 */
              2147483648
            ), buf, pos);
          else if (isNaN(val))
            writeUint(2143289344, buf, pos);
          else if (val > 34028234663852886e22)
            writeUint((sign << 31 | 2139095040) >>> 0, buf, pos);
          else if (val < 11754943508222875e-54)
            writeUint((sign << 31 | Math.round(val / 1401298464324817e-60)) >>> 0, buf, pos);
          else {
            var exponent = Math.floor(Math.log(val) / Math.LN2), mantissa = Math.round(val * Math.pow(2, -exponent) * 8388608) & 8388607;
            writeUint((sign << 31 | exponent + 127 << 23 | mantissa) >>> 0, buf, pos);
          }
        }
        exports2.writeFloatLE = writeFloat_ieee754.bind(null, writeUintLE);
        exports2.writeFloatBE = writeFloat_ieee754.bind(null, writeUintBE);
        function readFloat_ieee754(readUint, buf, pos) {
          var uint = readUint(buf, pos), sign = (uint >> 31) * 2 + 1, exponent = uint >>> 23 & 255, mantissa = uint & 8388607;
          return exponent === 255 ? mantissa ? NaN : sign * Infinity : exponent === 0 ? sign * 1401298464324817e-60 * mantissa : sign * Math.pow(2, exponent - 150) * (mantissa + 8388608);
        }
        exports2.readFloatLE = readFloat_ieee754.bind(null, readUintLE);
        exports2.readFloatBE = readFloat_ieee754.bind(null, readUintBE);
      })();
      if (typeof Float64Array !== "undefined") (function() {
        var f64 = new Float64Array([-0]), f8b = new Uint8Array(f64.buffer), le = f8b[7] === 128;
        function writeDouble_f64_cpy(val, buf, pos) {
          f64[0] = val;
          buf[pos] = f8b[0];
          buf[pos + 1] = f8b[1];
          buf[pos + 2] = f8b[2];
          buf[pos + 3] = f8b[3];
          buf[pos + 4] = f8b[4];
          buf[pos + 5] = f8b[5];
          buf[pos + 6] = f8b[6];
          buf[pos + 7] = f8b[7];
        }
        function writeDouble_f64_rev(val, buf, pos) {
          f64[0] = val;
          buf[pos] = f8b[7];
          buf[pos + 1] = f8b[6];
          buf[pos + 2] = f8b[5];
          buf[pos + 3] = f8b[4];
          buf[pos + 4] = f8b[3];
          buf[pos + 5] = f8b[2];
          buf[pos + 6] = f8b[1];
          buf[pos + 7] = f8b[0];
        }
        exports2.writeDoubleLE = le ? writeDouble_f64_cpy : writeDouble_f64_rev;
        exports2.writeDoubleBE = le ? writeDouble_f64_rev : writeDouble_f64_cpy;
        function readDouble_f64_cpy(buf, pos) {
          f8b[0] = buf[pos];
          f8b[1] = buf[pos + 1];
          f8b[2] = buf[pos + 2];
          f8b[3] = buf[pos + 3];
          f8b[4] = buf[pos + 4];
          f8b[5] = buf[pos + 5];
          f8b[6] = buf[pos + 6];
          f8b[7] = buf[pos + 7];
          return f64[0];
        }
        function readDouble_f64_rev(buf, pos) {
          f8b[7] = buf[pos];
          f8b[6] = buf[pos + 1];
          f8b[5] = buf[pos + 2];
          f8b[4] = buf[pos + 3];
          f8b[3] = buf[pos + 4];
          f8b[2] = buf[pos + 5];
          f8b[1] = buf[pos + 6];
          f8b[0] = buf[pos + 7];
          return f64[0];
        }
        exports2.readDoubleLE = le ? readDouble_f64_cpy : readDouble_f64_rev;
        exports2.readDoubleBE = le ? readDouble_f64_rev : readDouble_f64_cpy;
      })();
      else (function() {
        function writeDouble_ieee754(writeUint, off0, off1, val, buf, pos) {
          var sign = val < 0 ? 1 : 0;
          if (sign)
            val = -val;
          if (val === 0) {
            writeUint(0, buf, pos + off0);
            writeUint(1 / val > 0 ? (
              /* positive */
              0
            ) : (
              /* negative 0 */
              2147483648
            ), buf, pos + off1);
          } else if (isNaN(val)) {
            writeUint(0, buf, pos + off0);
            writeUint(2146959360, buf, pos + off1);
          } else if (val > 17976931348623157e292) {
            writeUint(0, buf, pos + off0);
            writeUint((sign << 31 | 2146435072) >>> 0, buf, pos + off1);
          } else {
            var mantissa;
            if (val < 22250738585072014e-324) {
              mantissa = val / 5e-324;
              writeUint(mantissa >>> 0, buf, pos + off0);
              writeUint((sign << 31 | mantissa / 4294967296) >>> 0, buf, pos + off1);
            } else {
              var exponent = Math.floor(Math.log(val) / Math.LN2);
              if (exponent === 1024)
                exponent = 1023;
              mantissa = val * Math.pow(2, -exponent);
              writeUint(mantissa * 4503599627370496 >>> 0, buf, pos + off0);
              writeUint((sign << 31 | exponent + 1023 << 20 | mantissa * 1048576 & 1048575) >>> 0, buf, pos + off1);
            }
          }
        }
        exports2.writeDoubleLE = writeDouble_ieee754.bind(null, writeUintLE, 0, 4);
        exports2.writeDoubleBE = writeDouble_ieee754.bind(null, writeUintBE, 4, 0);
        function readDouble_ieee754(readUint, off0, off1, buf, pos) {
          var lo = readUint(buf, pos + off0), hi = readUint(buf, pos + off1);
          var sign = (hi >> 31) * 2 + 1, exponent = hi >>> 20 & 2047, mantissa = 4294967296 * (hi & 1048575) + lo;
          return exponent === 2047 ? mantissa ? NaN : sign * Infinity : exponent === 0 ? sign * 5e-324 * mantissa : sign * Math.pow(2, exponent - 1075) * (mantissa + 4503599627370496);
        }
        exports2.readDoubleLE = readDouble_ieee754.bind(null, readUintLE, 0, 4);
        exports2.readDoubleBE = readDouble_ieee754.bind(null, readUintBE, 4, 0);
      })();
      return exports2;
    }
    function writeUintLE(val, buf, pos) {
      buf[pos] = val & 255;
      buf[pos + 1] = val >>> 8 & 255;
      buf[pos + 2] = val >>> 16 & 255;
      buf[pos + 3] = val >>> 24;
    }
    function writeUintBE(val, buf, pos) {
      buf[pos] = val >>> 24;
      buf[pos + 1] = val >>> 16 & 255;
      buf[pos + 2] = val >>> 8 & 255;
      buf[pos + 3] = val & 255;
    }
    function readUintLE(buf, pos) {
      return (buf[pos] | buf[pos + 1] << 8 | buf[pos + 2] << 16 | buf[pos + 3] << 24) >>> 0;
    }
    function readUintBE(buf, pos) {
      return (buf[pos] << 24 | buf[pos + 1] << 16 | buf[pos + 2] << 8 | buf[pos + 3]) >>> 0;
    }
  }
});

// node_modules/protobufjs/src/util/utf8.js
var require_utf8 = __commonJS({
  "node_modules/protobufjs/src/util/utf8.js"(exports) {
    "use strict";
    var utf8 = exports;
    var looseDecoder = new TextDecoder("utf-8", { ignoreBOM: true });
    var strictDecoder;
    var TEXT_DECODER_MIN_LENGTH = 64;
    try {
      strictDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    } catch (err2) {
      strictDecoder = looseDecoder;
    }
    utf8.length = function utf8_length(string) {
      var len = 0, c = 0;
      for (var i = 0; i < string.length; ++i) {
        c = string.charCodeAt(i);
        if (c < 128)
          len += 1;
        else if (c < 2048)
          len += 2;
        else if ((c & 64512) === 55296 && (string.charCodeAt(i + 1) & 64512) === 56320) {
          ++i;
          len += 4;
        } else
          len += 3;
      }
      return len;
    };
    function utf8_read_decoder(decoder, buffer, start, end) {
      var source = start === 0 && end === buffer.length ? buffer : buffer.subarray(start, end);
      return decoder.decode(source);
    }
    utf8.read = function utf8_read_loose(buffer, start, end) {
      if (end - start < 1)
        return "";
      if (end - start >= TEXT_DECODER_MIN_LENGTH)
        return utf8_read_decoder(looseDecoder, buffer, start, end);
      var str = "", i = start, c1, c2, c3, c4, c5, c6, c7, c8;
      for (; i + 7 < end; i += 8) {
        c1 = buffer[i];
        c2 = buffer[i + 1];
        c3 = buffer[i + 2];
        c4 = buffer[i + 3];
        c5 = buffer[i + 4];
        c6 = buffer[i + 5];
        c7 = buffer[i + 6];
        c8 = buffer[i + 7];
        if ((c1 | c2 | c3 | c4 | c5 | c6 | c7 | c8) & 128)
          return str + utf8_read_decoder(looseDecoder, buffer, i, end);
        str += String.fromCharCode(c1, c2, c3, c4, c5, c6, c7, c8);
      }
      for (; i < end; ++i) {
        c1 = buffer[i];
        if (c1 & 128)
          return str + utf8_read_decoder(looseDecoder, buffer, i, end);
        str += String.fromCharCode(c1);
      }
      return str;
    };
    utf8.readStrict = function utf8_read_strict(buffer, start, end) {
      if (end - start < 1)
        return "";
      if (end - start >= TEXT_DECODER_MIN_LENGTH)
        return utf8_read_decoder(strictDecoder, buffer, start, end);
      var str = "", i = start, c1, c2, c3, c4, c5, c6, c7, c8;
      for (; i + 7 < end; i += 8) {
        c1 = buffer[i];
        c2 = buffer[i + 1];
        c3 = buffer[i + 2];
        c4 = buffer[i + 3];
        c5 = buffer[i + 4];
        c6 = buffer[i + 5];
        c7 = buffer[i + 6];
        c8 = buffer[i + 7];
        if ((c1 | c2 | c3 | c4 | c5 | c6 | c7 | c8) & 128)
          return str + utf8_read_decoder(strictDecoder, buffer, i, end);
        str += String.fromCharCode(c1, c2, c3, c4, c5, c6, c7, c8);
      }
      for (; i < end; ++i) {
        c1 = buffer[i];
        if (c1 & 128)
          return str + utf8_read_decoder(strictDecoder, buffer, i, end);
        str += String.fromCharCode(c1);
      }
      return str;
    };
    utf8.write = function utf8_write(string, buffer, offset) {
      var start = offset, c1, c2;
      for (var i = 0; i < string.length; ++i) {
        c1 = string.charCodeAt(i);
        if (c1 < 128) {
          buffer[offset++] = c1;
        } else if (c1 < 2048) {
          buffer[offset++] = c1 >> 6 | 192;
          buffer[offset++] = c1 & 63 | 128;
        } else if ((c1 & 64512) === 55296 && ((c2 = string.charCodeAt(i + 1)) & 64512) === 56320) {
          c1 = 65536 + ((c1 & 1023) << 10) + (c2 & 1023);
          ++i;
          buffer[offset++] = c1 >> 18 | 240;
          buffer[offset++] = c1 >> 12 & 63 | 128;
          buffer[offset++] = c1 >> 6 & 63 | 128;
          buffer[offset++] = c1 & 63 | 128;
        } else {
          buffer[offset++] = c1 >> 12 | 224;
          buffer[offset++] = c1 >> 6 & 63 | 128;
          buffer[offset++] = c1 & 63 | 128;
        }
      }
      return offset - start;
    };
  }
});

// node_modules/protobufjs/src/util/pool.js
var require_pool = __commonJS({
  "node_modules/protobufjs/src/util/pool.js"(exports, module) {
    "use strict";
    module.exports = pool;
    function pool(alloc, slice, size) {
      var SIZE = size || 8192;
      var MAX = SIZE >>> 1;
      var slab = null;
      var offset = SIZE;
      return function pool_alloc(size2) {
        if (size2 < 1 || size2 > MAX)
          return alloc(size2);
        if (offset + size2 > SIZE) {
          slab = alloc(SIZE);
          offset = 0;
        }
        var buf = slice.call(slab, offset, offset += size2);
        if (offset & 7)
          offset = (offset | 7) + 1;
        return buf;
      };
    }
  }
});

// node_modules/protobufjs/src/util/longbits.js
var require_longbits = __commonJS({
  "node_modules/protobufjs/src/util/longbits.js"(exports, module) {
    "use strict";
    module.exports = LongBits;
    var Long;
    function LongBits(lo, hi) {
      this.lo = lo >>> 0;
      this.hi = hi >>> 0;
    }
    var zero = LongBits.zero = new LongBits(0, 0);
    zero.toNumber = function() {
      return 0;
    };
    zero.zzEncode = zero.zzDecode = function() {
      return this;
    };
    zero.length = function() {
      return 1;
    };
    var zeroHash = LongBits.zeroHash = "\0\0\0\0\0\0\0\0";
    LongBits.fromNumber = function fromNumber(value) {
      if (value === 0)
        return zero;
      var sign = value < 0;
      if (sign)
        value = -value;
      var lo = value >>> 0, hi = (value - lo) / 4294967296 >>> 0;
      if (sign) {
        hi = ~hi >>> 0;
        lo = ~lo >>> 0;
        if (++lo > 4294967295) {
          lo = 0;
          if (++hi > 4294967295)
            hi = 0;
        }
      }
      return new LongBits(lo, hi);
    };
    LongBits.from = function from(value) {
      if (typeof value === "number")
        return LongBits.fromNumber(value);
      if (typeof value === "string" || value instanceof String) {
        if (Long)
          value = Long.fromString(value);
        else
          return LongBits.fromNumber(parseInt(value, 10));
      }
      return value.low || value.high ? new LongBits(value.low >>> 0, value.high >>> 0) : zero;
    };
    LongBits.prototype.toNumber = function toNumber(unsigned) {
      if (!unsigned && this.hi >>> 31) {
        var lo = ~this.lo + 1 >>> 0, hi = ~this.hi >>> 0;
        if (!lo)
          hi = hi + 1 >>> 0;
        return -(lo + hi * 4294967296);
      }
      return this.lo + this.hi * 4294967296;
    };
    LongBits.prototype.toLong = function toLong(unsigned) {
      return Long ? new Long(this.lo | 0, this.hi | 0, Boolean(unsigned)) : { low: this.lo | 0, high: this.hi | 0, unsigned: Boolean(unsigned) };
    };
    var charCodeAt = String.prototype.charCodeAt;
    LongBits.fromHash = function fromHash(hash) {
      if (hash === zeroHash)
        return zero;
      return new LongBits(
        (charCodeAt.call(hash, 0) | charCodeAt.call(hash, 1) << 8 | charCodeAt.call(hash, 2) << 16 | charCodeAt.call(hash, 3) << 24) >>> 0,
        (charCodeAt.call(hash, 4) | charCodeAt.call(hash, 5) << 8 | charCodeAt.call(hash, 6) << 16 | charCodeAt.call(hash, 7) << 24) >>> 0
      );
    };
    LongBits.prototype.toHash = function toHash() {
      return String.fromCharCode(
        this.lo & 255,
        this.lo >>> 8 & 255,
        this.lo >>> 16 & 255,
        this.lo >>> 24,
        this.hi & 255,
        this.hi >>> 8 & 255,
        this.hi >>> 16 & 255,
        this.hi >>> 24
      );
    };
    LongBits.prototype.zzEncode = function zzEncode() {
      var mask = this.hi >> 31;
      this.hi = ((this.hi << 1 | this.lo >>> 31) ^ mask) >>> 0;
      this.lo = (this.lo << 1 ^ mask) >>> 0;
      return this;
    };
    LongBits.prototype.zzDecode = function zzDecode() {
      var mask = -(this.lo & 1);
      this.lo = ((this.lo >>> 1 | this.hi << 31) ^ mask) >>> 0;
      this.hi = (this.hi >>> 1 ^ mask) >>> 0;
      return this;
    };
    LongBits.prototype.length = function length() {
      var part0 = this.lo, part1 = (this.lo >>> 28 | this.hi << 4) >>> 0, part2 = this.hi >>> 24;
      return part2 === 0 ? part1 === 0 ? part0 < 16384 ? part0 < 128 ? 1 : 2 : part0 < 2097152 ? 3 : 4 : part1 < 16384 ? part1 < 128 ? 5 : 6 : part1 < 2097152 ? 7 : 8 : part2 < 128 ? 9 : 10;
    };
    LongBits._configure = function(Long_) {
      Long = Long_;
    };
  }
});

// node_modules/long/umd/index.js
var require_umd = __commonJS({
  "node_modules/long/umd/index.js"(exports, module) {
    (function(global2, factory) {
      function preferDefault(exports2) {
        return exports2.default || exports2;
      }
      if (typeof define === "function" && define.amd) {
        define([], function() {
          var exports2 = {};
          factory(exports2);
          return preferDefault(exports2);
        });
      } else if (typeof exports === "object") {
        factory(exports);
        if (typeof module === "object") module.exports = preferDefault(exports);
      } else {
        (function() {
          var exports2 = {};
          factory(exports2);
          global2.Long = preferDefault(exports2);
        })();
      }
    })(
      typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : exports,
      function(_exports) {
        "use strict";
        Object.defineProperty(_exports, "__esModule", {
          value: true
        });
        _exports.default = void 0;
        var wasm = null;
        try {
          wasm = new WebAssembly.Instance(
            new WebAssembly.Module(
              new Uint8Array([
                // \0asm
                0,
                97,
                115,
                109,
                // version 1
                1,
                0,
                0,
                0,
                // section "type"
                1,
                13,
                2,
                // 0, () => i32
                96,
                0,
                1,
                127,
                // 1, (i32, i32, i32, i32) => i32
                96,
                4,
                127,
                127,
                127,
                127,
                1,
                127,
                // section "function"
                3,
                7,
                6,
                // 0, type 0
                0,
                // 1, type 1
                1,
                // 2, type 1
                1,
                // 3, type 1
                1,
                // 4, type 1
                1,
                // 5, type 1
                1,
                // section "global"
                6,
                6,
                1,
                // 0, "high", mutable i32
                127,
                1,
                65,
                0,
                11,
                // section "export"
                7,
                50,
                6,
                // 0, "mul"
                3,
                109,
                117,
                108,
                0,
                1,
                // 1, "div_s"
                5,
                100,
                105,
                118,
                95,
                115,
                0,
                2,
                // 2, "div_u"
                5,
                100,
                105,
                118,
                95,
                117,
                0,
                3,
                // 3, "rem_s"
                5,
                114,
                101,
                109,
                95,
                115,
                0,
                4,
                // 4, "rem_u"
                5,
                114,
                101,
                109,
                95,
                117,
                0,
                5,
                // 5, "get_high"
                8,
                103,
                101,
                116,
                95,
                104,
                105,
                103,
                104,
                0,
                0,
                // section "code"
                10,
                191,
                1,
                6,
                // 0, "get_high"
                4,
                0,
                35,
                0,
                11,
                // 1, "mul"
                36,
                1,
                1,
                126,
                32,
                0,
                173,
                32,
                1,
                173,
                66,
                32,
                134,
                132,
                32,
                2,
                173,
                32,
                3,
                173,
                66,
                32,
                134,
                132,
                126,
                34,
                4,
                66,
                32,
                135,
                167,
                36,
                0,
                32,
                4,
                167,
                11,
                // 2, "div_s"
                36,
                1,
                1,
                126,
                32,
                0,
                173,
                32,
                1,
                173,
                66,
                32,
                134,
                132,
                32,
                2,
                173,
                32,
                3,
                173,
                66,
                32,
                134,
                132,
                127,
                34,
                4,
                66,
                32,
                135,
                167,
                36,
                0,
                32,
                4,
                167,
                11,
                // 3, "div_u"
                36,
                1,
                1,
                126,
                32,
                0,
                173,
                32,
                1,
                173,
                66,
                32,
                134,
                132,
                32,
                2,
                173,
                32,
                3,
                173,
                66,
                32,
                134,
                132,
                128,
                34,
                4,
                66,
                32,
                135,
                167,
                36,
                0,
                32,
                4,
                167,
                11,
                // 4, "rem_s"
                36,
                1,
                1,
                126,
                32,
                0,
                173,
                32,
                1,
                173,
                66,
                32,
                134,
                132,
                32,
                2,
                173,
                32,
                3,
                173,
                66,
                32,
                134,
                132,
                129,
                34,
                4,
                66,
                32,
                135,
                167,
                36,
                0,
                32,
                4,
                167,
                11,
                // 5, "rem_u"
                36,
                1,
                1,
                126,
                32,
                0,
                173,
                32,
                1,
                173,
                66,
                32,
                134,
                132,
                32,
                2,
                173,
                32,
                3,
                173,
                66,
                32,
                134,
                132,
                130,
                34,
                4,
                66,
                32,
                135,
                167,
                36,
                0,
                32,
                4,
                167,
                11
              ])
            ),
            {}
          ).exports;
        } catch {
        }
        function Long(low, high, unsigned) {
          this.low = low | 0;
          this.high = high | 0;
          this.unsigned = !!unsigned;
        }
        Long.prototype.__isLong__;
        Object.defineProperty(Long.prototype, "__isLong__", {
          value: true
        });
        function isLong(obj) {
          return (obj && obj["__isLong__"]) === true;
        }
        function ctz32(value) {
          var c = Math.clz32(value & -value);
          return value ? 31 - c : c;
        }
        Long.isLong = isLong;
        var INT_CACHE = {};
        var UINT_CACHE = {};
        function fromInt(value, unsigned) {
          var obj, cachedObj, cache;
          if (unsigned) {
            value >>>= 0;
            if (cache = 0 <= value && value < 256) {
              cachedObj = UINT_CACHE[value];
              if (cachedObj) return cachedObj;
            }
            obj = fromBits(value, 0, true);
            if (cache) UINT_CACHE[value] = obj;
            return obj;
          } else {
            value |= 0;
            if (cache = -128 <= value && value < 128) {
              cachedObj = INT_CACHE[value];
              if (cachedObj) return cachedObj;
            }
            obj = fromBits(value, value < 0 ? -1 : 0, false);
            if (cache) INT_CACHE[value] = obj;
            return obj;
          }
        }
        Long.fromInt = fromInt;
        function fromNumber(value, unsigned) {
          if (isNaN(value)) return unsigned ? UZERO : ZERO;
          if (unsigned) {
            if (value < 0) return UZERO;
            if (value >= TWO_PWR_64_DBL) return MAX_UNSIGNED_VALUE;
          } else {
            if (value <= -TWO_PWR_63_DBL) return MIN_VALUE;
            if (value + 1 >= TWO_PWR_63_DBL) return MAX_VALUE;
          }
          if (value < 0) return fromNumber(-value, unsigned).neg();
          return fromBits(
            value % TWO_PWR_32_DBL | 0,
            value / TWO_PWR_32_DBL | 0,
            unsigned
          );
        }
        Long.fromNumber = fromNumber;
        function fromBits(lowBits, highBits, unsigned) {
          return new Long(lowBits, highBits, unsigned);
        }
        Long.fromBits = fromBits;
        var pow_dbl = Math.pow;
        function fromString(str, unsigned, radix) {
          if (str.length === 0) throw Error("empty string");
          if (typeof unsigned === "number") {
            radix = unsigned;
            unsigned = false;
          } else {
            unsigned = !!unsigned;
          }
          if (str === "NaN" || str === "Infinity" || str === "+Infinity" || str === "-Infinity")
            return unsigned ? UZERO : ZERO;
          radix = radix || 10;
          if (radix < 2 || 36 < radix) throw RangeError("radix");
          var p;
          if ((p = str.indexOf("-")) > 0) throw Error("interior hyphen");
          else if (p === 0) {
            return fromString(str.substring(1), unsigned, radix).neg();
          }
          var radixToPower = fromNumber(pow_dbl(radix, 8));
          var result = ZERO;
          for (var i = 0; i < str.length; i += 8) {
            var size = Math.min(8, str.length - i), value = parseInt(str.substring(i, i + size), radix);
            if (size < 8) {
              var power = fromNumber(pow_dbl(radix, size));
              result = result.mul(power).add(fromNumber(value));
            } else {
              result = result.mul(radixToPower);
              result = result.add(fromNumber(value));
            }
          }
          result.unsigned = unsigned;
          return result;
        }
        Long.fromString = fromString;
        function fromValue(val, unsigned) {
          if (typeof val === "number") return fromNumber(val, unsigned);
          if (typeof val === "string") return fromString(val, unsigned);
          return fromBits(
            val.low,
            val.high,
            typeof unsigned === "boolean" ? unsigned : val.unsigned
          );
        }
        Long.fromValue = fromValue;
        var TWO_PWR_16_DBL = 1 << 16;
        var TWO_PWR_24_DBL = 1 << 24;
        var TWO_PWR_32_DBL = TWO_PWR_16_DBL * TWO_PWR_16_DBL;
        var TWO_PWR_64_DBL = TWO_PWR_32_DBL * TWO_PWR_32_DBL;
        var TWO_PWR_63_DBL = TWO_PWR_64_DBL / 2;
        var TWO_PWR_24 = fromInt(TWO_PWR_24_DBL);
        var ZERO = fromInt(0);
        Long.ZERO = ZERO;
        var UZERO = fromInt(0, true);
        Long.UZERO = UZERO;
        var ONE = fromInt(1);
        Long.ONE = ONE;
        var UONE = fromInt(1, true);
        Long.UONE = UONE;
        var NEG_ONE = fromInt(-1);
        Long.NEG_ONE = NEG_ONE;
        var MAX_VALUE = fromBits(4294967295 | 0, 2147483647 | 0, false);
        Long.MAX_VALUE = MAX_VALUE;
        var MAX_UNSIGNED_VALUE = fromBits(4294967295 | 0, 4294967295 | 0, true);
        Long.MAX_UNSIGNED_VALUE = MAX_UNSIGNED_VALUE;
        var MIN_VALUE = fromBits(0, 2147483648 | 0, false);
        Long.MIN_VALUE = MIN_VALUE;
        var LongPrototype = Long.prototype;
        LongPrototype.toInt = function toInt() {
          return this.unsigned ? this.low >>> 0 : this.low;
        };
        LongPrototype.toNumber = function toNumber() {
          if (this.unsigned)
            return (this.high >>> 0) * TWO_PWR_32_DBL + (this.low >>> 0);
          return this.high * TWO_PWR_32_DBL + (this.low >>> 0);
        };
        LongPrototype.toString = function toString(radix) {
          radix = radix || 10;
          if (radix < 2 || 36 < radix) throw RangeError("radix");
          if (this.isZero()) return "0";
          if (this.isNegative()) {
            if (this.eq(MIN_VALUE)) {
              var radixLong = fromNumber(radix), div = this.div(radixLong), rem1 = div.mul(radixLong).sub(this);
              return div.toString(radix) + rem1.toInt().toString(radix);
            } else return "-" + this.neg().toString(radix);
          }
          var radixToPower = fromNumber(pow_dbl(radix, 6), this.unsigned), rem = this;
          var result = "";
          while (true) {
            var remDiv = rem.div(radixToPower), intval = rem.sub(remDiv.mul(radixToPower)).toInt() >>> 0, digits = intval.toString(radix);
            rem = remDiv;
            if (rem.isZero()) return digits + result;
            else {
              while (digits.length < 6) digits = "0" + digits;
              result = "" + digits + result;
            }
          }
        };
        LongPrototype.getHighBits = function getHighBits() {
          return this.high;
        };
        LongPrototype.getHighBitsUnsigned = function getHighBitsUnsigned() {
          return this.high >>> 0;
        };
        LongPrototype.getLowBits = function getLowBits() {
          return this.low;
        };
        LongPrototype.getLowBitsUnsigned = function getLowBitsUnsigned() {
          return this.low >>> 0;
        };
        LongPrototype.getNumBitsAbs = function getNumBitsAbs() {
          if (this.isNegative())
            return this.eq(MIN_VALUE) ? 64 : this.neg().getNumBitsAbs();
          var val = this.high != 0 ? this.high : this.low;
          for (var bit = 31; bit > 0; bit--) if ((val & 1 << bit) != 0) break;
          return this.high != 0 ? bit + 33 : bit + 1;
        };
        LongPrototype.isSafeInteger = function isSafeInteger() {
          var top11Bits = this.high >> 21;
          if (!top11Bits) return true;
          if (this.unsigned) return false;
          return top11Bits === -1 && !(this.low === 0 && this.high === -2097152);
        };
        LongPrototype.isZero = function isZero() {
          return this.high === 0 && this.low === 0;
        };
        LongPrototype.eqz = LongPrototype.isZero;
        LongPrototype.isNegative = function isNegative() {
          return !this.unsigned && this.high < 0;
        };
        LongPrototype.isPositive = function isPositive() {
          return this.unsigned || this.high >= 0;
        };
        LongPrototype.isOdd = function isOdd() {
          return (this.low & 1) === 1;
        };
        LongPrototype.isEven = function isEven() {
          return (this.low & 1) === 0;
        };
        LongPrototype.equals = function equals(other) {
          if (!isLong(other)) other = fromValue(other);
          if (this.unsigned !== other.unsigned && this.high >>> 31 === 1 && other.high >>> 31 === 1)
            return false;
          return this.high === other.high && this.low === other.low;
        };
        LongPrototype.eq = LongPrototype.equals;
        LongPrototype.notEquals = function notEquals(other) {
          return !this.eq(
            /* validates */
            other
          );
        };
        LongPrototype.neq = LongPrototype.notEquals;
        LongPrototype.ne = LongPrototype.notEquals;
        LongPrototype.lessThan = function lessThan(other) {
          return this.comp(
            /* validates */
            other
          ) < 0;
        };
        LongPrototype.lt = LongPrototype.lessThan;
        LongPrototype.lessThanOrEqual = function lessThanOrEqual(other) {
          return this.comp(
            /* validates */
            other
          ) <= 0;
        };
        LongPrototype.lte = LongPrototype.lessThanOrEqual;
        LongPrototype.le = LongPrototype.lessThanOrEqual;
        LongPrototype.greaterThan = function greaterThan(other) {
          return this.comp(
            /* validates */
            other
          ) > 0;
        };
        LongPrototype.gt = LongPrototype.greaterThan;
        LongPrototype.greaterThanOrEqual = function greaterThanOrEqual(other) {
          return this.comp(
            /* validates */
            other
          ) >= 0;
        };
        LongPrototype.gte = LongPrototype.greaterThanOrEqual;
        LongPrototype.ge = LongPrototype.greaterThanOrEqual;
        LongPrototype.compare = function compare(other) {
          if (!isLong(other)) other = fromValue(other);
          if (this.eq(other)) return 0;
          var thisNeg = this.isNegative(), otherNeg = other.isNegative();
          if (thisNeg && !otherNeg) return -1;
          if (!thisNeg && otherNeg) return 1;
          if (!this.unsigned) return this.sub(other).isNegative() ? -1 : 1;
          return other.high >>> 0 > this.high >>> 0 || other.high === this.high && other.low >>> 0 > this.low >>> 0 ? -1 : 1;
        };
        LongPrototype.comp = LongPrototype.compare;
        LongPrototype.negate = function negate() {
          if (!this.unsigned && this.eq(MIN_VALUE)) return MIN_VALUE;
          return this.not().add(ONE);
        };
        LongPrototype.neg = LongPrototype.negate;
        LongPrototype.add = function add(addend) {
          if (!isLong(addend)) addend = fromValue(addend);
          var a48 = this.high >>> 16;
          var a32 = this.high & 65535;
          var a16 = this.low >>> 16;
          var a00 = this.low & 65535;
          var b48 = addend.high >>> 16;
          var b32 = addend.high & 65535;
          var b16 = addend.low >>> 16;
          var b00 = addend.low & 65535;
          var c48 = 0, c32 = 0, c16 = 0, c00 = 0;
          c00 += a00 + b00;
          c16 += c00 >>> 16;
          c00 &= 65535;
          c16 += a16 + b16;
          c32 += c16 >>> 16;
          c16 &= 65535;
          c32 += a32 + b32;
          c48 += c32 >>> 16;
          c32 &= 65535;
          c48 += a48 + b48;
          c48 &= 65535;
          return fromBits(c16 << 16 | c00, c48 << 16 | c32, this.unsigned);
        };
        LongPrototype.subtract = function subtract(subtrahend) {
          if (!isLong(subtrahend)) subtrahend = fromValue(subtrahend);
          return this.add(subtrahend.neg());
        };
        LongPrototype.sub = LongPrototype.subtract;
        LongPrototype.multiply = function multiply(multiplier) {
          if (this.isZero()) return this;
          if (!isLong(multiplier)) multiplier = fromValue(multiplier);
          if (wasm) {
            var low = wasm["mul"](
              this.low,
              this.high,
              multiplier.low,
              multiplier.high
            );
            return fromBits(low, wasm["get_high"](), this.unsigned);
          }
          if (multiplier.isZero()) return this.unsigned ? UZERO : ZERO;
          if (this.eq(MIN_VALUE)) return multiplier.isOdd() ? MIN_VALUE : ZERO;
          if (multiplier.eq(MIN_VALUE)) return this.isOdd() ? MIN_VALUE : ZERO;
          if (this.isNegative()) {
            if (multiplier.isNegative()) return this.neg().mul(multiplier.neg());
            else return this.neg().mul(multiplier).neg();
          } else if (multiplier.isNegative())
            return this.mul(multiplier.neg()).neg();
          if (this.lt(TWO_PWR_24) && multiplier.lt(TWO_PWR_24))
            return fromNumber(
              this.toNumber() * multiplier.toNumber(),
              this.unsigned
            );
          var a48 = this.high >>> 16;
          var a32 = this.high & 65535;
          var a16 = this.low >>> 16;
          var a00 = this.low & 65535;
          var b48 = multiplier.high >>> 16;
          var b32 = multiplier.high & 65535;
          var b16 = multiplier.low >>> 16;
          var b00 = multiplier.low & 65535;
          var c48 = 0, c32 = 0, c16 = 0, c00 = 0;
          c00 += a00 * b00;
          c16 += c00 >>> 16;
          c00 &= 65535;
          c16 += a16 * b00;
          c32 += c16 >>> 16;
          c16 &= 65535;
          c16 += a00 * b16;
          c32 += c16 >>> 16;
          c16 &= 65535;
          c32 += a32 * b00;
          c48 += c32 >>> 16;
          c32 &= 65535;
          c32 += a16 * b16;
          c48 += c32 >>> 16;
          c32 &= 65535;
          c32 += a00 * b32;
          c48 += c32 >>> 16;
          c32 &= 65535;
          c48 += a48 * b00 + a32 * b16 + a16 * b32 + a00 * b48;
          c48 &= 65535;
          return fromBits(c16 << 16 | c00, c48 << 16 | c32, this.unsigned);
        };
        LongPrototype.mul = LongPrototype.multiply;
        LongPrototype.divide = function divide(divisor) {
          if (!isLong(divisor)) divisor = fromValue(divisor);
          if (divisor.isZero()) throw Error("division by zero");
          if (wasm) {
            if (!this.unsigned && this.high === -2147483648 && divisor.low === -1 && divisor.high === -1) {
              return this;
            }
            var low = (this.unsigned ? wasm["div_u"] : wasm["div_s"])(
              this.low,
              this.high,
              divisor.low,
              divisor.high
            );
            return fromBits(low, wasm["get_high"](), this.unsigned);
          }
          if (this.isZero()) return this.unsigned ? UZERO : ZERO;
          var approx, rem, res;
          if (!this.unsigned) {
            if (this.eq(MIN_VALUE)) {
              if (divisor.eq(ONE) || divisor.eq(NEG_ONE))
                return MIN_VALUE;
              else if (divisor.eq(MIN_VALUE)) return ONE;
              else {
                var halfThis = this.shr(1);
                approx = halfThis.div(divisor).shl(1);
                if (approx.eq(ZERO)) {
                  return divisor.isNegative() ? ONE : NEG_ONE;
                } else {
                  rem = this.sub(divisor.mul(approx));
                  res = approx.add(rem.div(divisor));
                  return res;
                }
              }
            } else if (divisor.eq(MIN_VALUE)) return this.unsigned ? UZERO : ZERO;
            if (this.isNegative()) {
              if (divisor.isNegative()) return this.neg().div(divisor.neg());
              return this.neg().div(divisor).neg();
            } else if (divisor.isNegative()) return this.div(divisor.neg()).neg();
            res = ZERO;
          } else {
            if (!divisor.unsigned) divisor = divisor.toUnsigned();
            if (divisor.gt(this)) return UZERO;
            if (divisor.gt(this.shru(1)))
              return UONE;
            res = UZERO;
          }
          rem = this;
          while (rem.gte(divisor)) {
            approx = Math.max(1, Math.floor(rem.toNumber() / divisor.toNumber()));
            var log2 = Math.ceil(Math.log(approx) / Math.LN2), delta = log2 <= 48 ? 1 : pow_dbl(2, log2 - 48), approxRes = fromNumber(approx), approxRem = approxRes.mul(divisor);
            while (approxRem.isNegative() || approxRem.gt(rem)) {
              approx -= delta;
              approxRes = fromNumber(approx, this.unsigned);
              approxRem = approxRes.mul(divisor);
            }
            if (approxRes.isZero()) approxRes = ONE;
            res = res.add(approxRes);
            rem = rem.sub(approxRem);
          }
          return res;
        };
        LongPrototype.div = LongPrototype.divide;
        LongPrototype.modulo = function modulo(divisor) {
          if (!isLong(divisor)) divisor = fromValue(divisor);
          if (wasm) {
            var low = (this.unsigned ? wasm["rem_u"] : wasm["rem_s"])(
              this.low,
              this.high,
              divisor.low,
              divisor.high
            );
            return fromBits(low, wasm["get_high"](), this.unsigned);
          }
          return this.sub(this.div(divisor).mul(divisor));
        };
        LongPrototype.mod = LongPrototype.modulo;
        LongPrototype.rem = LongPrototype.modulo;
        LongPrototype.not = function not() {
          return fromBits(~this.low, ~this.high, this.unsigned);
        };
        LongPrototype.countLeadingZeros = function countLeadingZeros() {
          return this.high ? Math.clz32(this.high) : Math.clz32(this.low) + 32;
        };
        LongPrototype.clz = LongPrototype.countLeadingZeros;
        LongPrototype.countTrailingZeros = function countTrailingZeros() {
          return this.low ? ctz32(this.low) : ctz32(this.high) + 32;
        };
        LongPrototype.ctz = LongPrototype.countTrailingZeros;
        LongPrototype.and = function and(other) {
          if (!isLong(other)) other = fromValue(other);
          return fromBits(
            this.low & other.low,
            this.high & other.high,
            this.unsigned
          );
        };
        LongPrototype.or = function or(other) {
          if (!isLong(other)) other = fromValue(other);
          return fromBits(
            this.low | other.low,
            this.high | other.high,
            this.unsigned
          );
        };
        LongPrototype.xor = function xor(other) {
          if (!isLong(other)) other = fromValue(other);
          return fromBits(
            this.low ^ other.low,
            this.high ^ other.high,
            this.unsigned
          );
        };
        LongPrototype.shiftLeft = function shiftLeft(numBits) {
          if (isLong(numBits)) numBits = numBits.toInt();
          if ((numBits &= 63) === 0) return this;
          else if (numBits < 32)
            return fromBits(
              this.low << numBits,
              this.high << numBits | this.low >>> 32 - numBits,
              this.unsigned
            );
          else return fromBits(0, this.low << numBits - 32, this.unsigned);
        };
        LongPrototype.shl = LongPrototype.shiftLeft;
        LongPrototype.shiftRight = function shiftRight(numBits) {
          if (isLong(numBits)) numBits = numBits.toInt();
          if ((numBits &= 63) === 0) return this;
          else if (numBits < 32)
            return fromBits(
              this.low >>> numBits | this.high << 32 - numBits,
              this.high >> numBits,
              this.unsigned
            );
          else
            return fromBits(
              this.high >> numBits - 32,
              this.high >= 0 ? 0 : -1,
              this.unsigned
            );
        };
        LongPrototype.shr = LongPrototype.shiftRight;
        LongPrototype.shiftRightUnsigned = function shiftRightUnsigned(numBits) {
          if (isLong(numBits)) numBits = numBits.toInt();
          if ((numBits &= 63) === 0) return this;
          if (numBits < 32)
            return fromBits(
              this.low >>> numBits | this.high << 32 - numBits,
              this.high >>> numBits,
              this.unsigned
            );
          if (numBits === 32) return fromBits(this.high, 0, this.unsigned);
          return fromBits(this.high >>> numBits - 32, 0, this.unsigned);
        };
        LongPrototype.shru = LongPrototype.shiftRightUnsigned;
        LongPrototype.shr_u = LongPrototype.shiftRightUnsigned;
        LongPrototype.rotateLeft = function rotateLeft(numBits) {
          var b;
          if (isLong(numBits)) numBits = numBits.toInt();
          if ((numBits &= 63) === 0) return this;
          if (numBits === 32) return fromBits(this.high, this.low, this.unsigned);
          if (numBits < 32) {
            b = 32 - numBits;
            return fromBits(
              this.low << numBits | this.high >>> b,
              this.high << numBits | this.low >>> b,
              this.unsigned
            );
          }
          numBits -= 32;
          b = 32 - numBits;
          return fromBits(
            this.high << numBits | this.low >>> b,
            this.low << numBits | this.high >>> b,
            this.unsigned
          );
        };
        LongPrototype.rotl = LongPrototype.rotateLeft;
        LongPrototype.rotateRight = function rotateRight(numBits) {
          var b;
          if (isLong(numBits)) numBits = numBits.toInt();
          if ((numBits &= 63) === 0) return this;
          if (numBits === 32) return fromBits(this.high, this.low, this.unsigned);
          if (numBits < 32) {
            b = 32 - numBits;
            return fromBits(
              this.high << b | this.low >>> numBits,
              this.low << b | this.high >>> numBits,
              this.unsigned
            );
          }
          numBits -= 32;
          b = 32 - numBits;
          return fromBits(
            this.low << b | this.high >>> numBits,
            this.high << b | this.low >>> numBits,
            this.unsigned
          );
        };
        LongPrototype.rotr = LongPrototype.rotateRight;
        LongPrototype.toSigned = function toSigned() {
          if (!this.unsigned) return this;
          return fromBits(this.low, this.high, false);
        };
        LongPrototype.toUnsigned = function toUnsigned() {
          if (this.unsigned) return this;
          return fromBits(this.low, this.high, true);
        };
        LongPrototype.toBytes = function toBytes(le) {
          return le ? this.toBytesLE() : this.toBytesBE();
        };
        LongPrototype.toBytesLE = function toBytesLE() {
          var hi = this.high, lo = this.low;
          return [
            lo & 255,
            lo >>> 8 & 255,
            lo >>> 16 & 255,
            lo >>> 24,
            hi & 255,
            hi >>> 8 & 255,
            hi >>> 16 & 255,
            hi >>> 24
          ];
        };
        LongPrototype.toBytesBE = function toBytesBE() {
          var hi = this.high, lo = this.low;
          return [
            hi >>> 24,
            hi >>> 16 & 255,
            hi >>> 8 & 255,
            hi & 255,
            lo >>> 24,
            lo >>> 16 & 255,
            lo >>> 8 & 255,
            lo & 255
          ];
        };
        Long.fromBytes = function fromBytes(bytes2, unsigned, le) {
          return le ? Long.fromBytesLE(bytes2, unsigned) : Long.fromBytesBE(bytes2, unsigned);
        };
        Long.fromBytesLE = function fromBytesLE(bytes2, unsigned) {
          return new Long(
            bytes2[0] | bytes2[1] << 8 | bytes2[2] << 16 | bytes2[3] << 24,
            bytes2[4] | bytes2[5] << 8 | bytes2[6] << 16 | bytes2[7] << 24,
            unsigned
          );
        };
        Long.fromBytesBE = function fromBytesBE(bytes2, unsigned) {
          return new Long(
            bytes2[4] << 24 | bytes2[5] << 16 | bytes2[6] << 8 | bytes2[7],
            bytes2[0] << 24 | bytes2[1] << 16 | bytes2[2] << 8 | bytes2[3],
            unsigned
          );
        };
        if (typeof BigInt === "function") {
          Long.fromBigInt = function fromBigInt(value, unsigned) {
            var lowBits = Number(BigInt.asIntN(32, value));
            var highBits = Number(BigInt.asIntN(32, value >> BigInt(32)));
            return fromBits(lowBits, highBits, unsigned);
          };
          Long.fromValue = function fromValueWithBigInt(value, unsigned) {
            if (typeof value === "bigint") return Long.fromBigInt(value, unsigned);
            return fromValue(value, unsigned);
          };
          LongPrototype.toBigInt = function toBigInt() {
            var lowBigInt = BigInt(this.low >>> 0);
            var highBigInt = BigInt(this.unsigned ? this.high >>> 0 : this.high);
            return highBigInt << BigInt(32) | lowBigInt;
          };
        }
        var _default = _exports.default = Long;
      }
    );
  }
});

// node_modules/protobufjs/src/util/minimal.js
var require_minimal = __commonJS({
  "node_modules/protobufjs/src/util/minimal.js"(exports) {
    "use strict";
    var util = exports;
    util.asPromise = require_aspromise();
    util.base64 = require_base64();
    util.EventEmitter = require_eventemitter();
    util.float = require_float();
    util.utf8 = require_utf8();
    util.pool = require_pool();
    util.LongBits = require_longbits();
    function isUnsafeProperty(key) {
      return key === "__proto__" || key === "prototype" || key === "constructor";
    }
    util.isUnsafeProperty = isUnsafeProperty;
    util.isNode = Boolean(typeof global !== "undefined" && global && global.process && global.process.versions && global.process.versions.node);
    util.global = util.isNode && global || typeof window !== "undefined" && window || typeof self !== "undefined" && self || typeof globalThis !== "undefined" && globalThis || exports;
    util.emptyArray = Object.freeze ? Object.freeze([]) : (
      /* istanbul ignore next */
      []
    );
    util.emptyObject = Object.freeze ? Object.freeze({}) : (
      /* istanbul ignore next */
      {}
    );
    util.isInteger = Number.isInteger || /* istanbul ignore next */
    function isInteger(value) {
      return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
    };
    util.isString = function isString(value) {
      return typeof value === "string" || value instanceof String;
    };
    util.isObject = function isObject(value) {
      return value && typeof value === "object";
    };
    util.isset = /**
     * Checks if a property on a message is considered to be present.
     * @param {Object} obj Plain object or message instance
     * @param {string} prop Property name
     * @returns {boolean} `true` if considered to be present, otherwise `false`
     */
    util.isSet = function isSet(obj, prop) {
      var value = obj[prop];
      if (value != null && Object.hasOwnProperty.call(obj, prop))
        return typeof value !== "object" || (Array.isArray(value) ? value.length : Object.keys(value).length) > 0;
      return false;
    };
    util.Buffer = (function() {
      try {
        var Buffer2 = util.global.Buffer;
        return Buffer2.prototype.utf8Write || util.isNode ? Buffer2 : (
          /* istanbul ignore next */
          null
        );
      } catch (e) {
        return null;
      }
    })();
    util.newBuffer = function newBuffer(sizeOrArray) {
      var Buffer2 = util.Buffer;
      return typeof sizeOrArray === "number" ? Buffer2 ? Buffer2.allocUnsafe(sizeOrArray) : new Uint8Array(sizeOrArray) : Buffer2 ? Buffer2.from(sizeOrArray) : new Uint8Array(sizeOrArray);
    };
    util.rawField = function rawField(id, wireType, data) {
      var out = [], tag = id << 3 | wireType;
      tag >>>= 0;
      while (tag > 127) {
        out.push(tag & 127 | 128);
        tag >>>= 7;
      }
      out.push(tag);
      for (var i = 0; i < data.length; ++i)
        out.push(data[i]);
      return util.newBuffer(out);
    };
    util.Array = Uint8Array;
    util.Long = /* istanbul ignore next */
    util.global.dcodeIO && /* istanbul ignore next */
    util.global.dcodeIO.Long || /* istanbul ignore next */
    util.global.Long || (function() {
      try {
        var Long = require_umd();
        return Long && Long.isLong ? Long : null;
      } catch (e) {
        return null;
      }
    })();
    util.key2Re = /^(?:true|false|0|1)$/;
    util.key32Re = /^-?(?:0|[1-9][0-9]*)$/;
    util.key64Re = /^(?:[\x00-\xff]{8}|-?(?:0|[1-9][0-9]*))$/;
    util.longToHash = function longToHash(value) {
      return value ? util.LongBits.from(value).toHash() : util.LongBits.zeroHash;
    };
    util.longFromHash = function longFromHash(hash, unsigned) {
      var bits2 = util.LongBits.fromHash(hash);
      if (util.Long)
        return util.Long.fromBits(bits2.lo, bits2.hi, unsigned);
      return bits2.toNumber(Boolean(unsigned));
    };
    util.longFromKey = function longFromKey(key, unsigned) {
      return util.key64Re.test(key) && !util.key32Re.test(key) ? util.longFromHash(key, unsigned) : key;
    };
    util.boolFromKey = function boolFromKey(key) {
      return key === "true" || key === "1";
    };
    function merge(dst) {
      var ifNotSet = typeof arguments[arguments.length - 1] === "boolean", limit = ifNotSet ? arguments.length - 1 : arguments.length;
      ifNotSet = ifNotSet && arguments[arguments.length - 1];
      for (var a = 1; a < limit; ++a) {
        var src = arguments[a];
        if (!src)
          continue;
        for (var keys = Object.keys(src), i = 0; i < keys.length; ++i)
          if (!isUnsafeProperty(keys[i]) && (!ifNotSet || !Object.prototype.hasOwnProperty.call(dst, keys[i]) || dst[keys[i]] === void 0))
            dst[keys[i]] = src[keys[i]];
      }
      return dst;
    }
    util.merge = merge;
    util.nestingLimit = 32;
    util.recursionLimit = 100;
    util.makeProp = function makeProp(obj, key, enumerable) {
      if (Object.prototype.hasOwnProperty.call(obj, key))
        return;
      Object.defineProperty(obj, key, {
        enumerable: enumerable === void 0 ? true : enumerable,
        configurable: true,
        writable: true
      });
    };
    util.lcFirst = function lcFirst(str) {
      return str.charAt(0).toLowerCase() + str.substring(1);
    };
    function newError(name) {
      function CustomError(message, properties) {
        if (!(this instanceof CustomError))
          return new CustomError(message, properties);
        Object.defineProperty(this, "message", { get: function() {
          return message;
        } });
        if (Error.captureStackTrace)
          Error.captureStackTrace(this, CustomError);
        else
          Object.defineProperty(this, "stack", { value: new Error().stack || "" });
        if (properties)
          merge(this, properties);
      }
      CustomError.prototype = Object.create(Error.prototype, {
        constructor: {
          value: CustomError,
          writable: true,
          enumerable: false,
          configurable: true
        },
        name: {
          get: function get() {
            return name;
          },
          set: void 0,
          enumerable: false,
          // configurable: false would accurately preserve the behavior of
          // the original, but I'm guessing that was not intentional.
          // For an actual error subclass, this property would
          // be configurable.
          configurable: true
        },
        toString: {
          value: function value() {
            return this.name + ": " + this.message;
          },
          writable: true,
          enumerable: false,
          configurable: true
        }
      });
      return CustomError;
    }
    util.newError = newError;
    util.ProtocolError = newError("ProtocolError");
    util.oneOfGetter = function getOneOf(fieldNames) {
      var fieldMap = {};
      for (var i = 0; i < fieldNames.length; ++i)
        fieldMap[fieldNames[i]] = 1;
      return function() {
        for (var keys = Object.keys(this), i2 = keys.length - 1; i2 > -1; --i2)
          if (fieldMap[keys[i2]] === 1 && this[keys[i2]] !== void 0 && this[keys[i2]] !== null)
            return keys[i2];
      };
    };
    util.oneOfSetter = function setOneOf(fieldNames) {
      return function(name) {
        for (var i = 0; i < fieldNames.length; ++i)
          if (fieldNames[i] !== name)
            delete this[fieldNames[i]];
      };
    };
    util.toJSONOptions = {
      longs: String,
      enums: String,
      bytes: String,
      json: true
    };
  }
});

// node_modules/protobufjs/src/writer.js
var require_writer = __commonJS({
  "node_modules/protobufjs/src/writer.js"(exports, module) {
    "use strict";
    module.exports = Writer;
    var util = require_minimal();
    var BufferWriter;
    var LongBits = util.LongBits;
    var base64 = util.base64;
    var utf8 = util.utf8;
    function Writer() {
      this.pos = 0;
      this.buf = this.constructor.alloc(Writer.initialBufferSize);
      this.view = null;
      this.states = null;
    }
    Writer.initialBufferSize = 128;
    Object.defineProperty(Writer.prototype, "len", {
      configurable: true,
      enumerable: true,
      get: function get_len() {
        return this.pos;
      }
    });
    var create = function create2() {
      return util.Buffer ? function create_buffer_setup() {
        return (Writer.create = function create_buffer() {
          return new BufferWriter();
        })();
      } : function create_array() {
        return new Writer();
      };
    };
    Writer.create = create();
    Writer.alloc = function alloc(size) {
      return new Uint8Array(size);
    };
    Writer.alloc = util.pool(Writer.alloc, Uint8Array.prototype.subarray);
    function sizeVarint32(value) {
      return value < 128 ? 1 : value < 16384 ? 2 : value < 2097152 ? 3 : value < 268435456 ? 4 : 5;
    }
    Writer.prototype._reserve = function _reserve(n) {
      var need2 = this.pos + n;
      if (need2 > this.buf.length) {
        var size = this.buf.length << 1;
        if (size < need2)
          size = need2;
        var buf = this.constructor.alloc(size);
        buf.set(this.buf.subarray(0, this.pos), 0);
        this.buf = buf;
        this.view = null;
      }
    };
    function writeStringAscii(val, buf, pos) {
      for (var i = 0; i < val.length; )
        buf[pos++] = val.charCodeAt(i++);
    }
    function writeVarint32(val, buf, pos) {
      while (val > 127) {
        buf[pos++] = val & 127 | 128;
        val >>>= 7;
      }
      buf[pos] = val;
      return pos + 1;
    }
    Writer.prototype.uint32 = function write_uint32(value) {
      value = value >>> 0;
      this._reserve(5);
      var pos = this.pos;
      this.pos = writeVarint32(value, this.buf, pos);
      return this;
    };
    Writer.prototype.int32 = function write_int32(value) {
      if ((value |= 0) < 0) {
        this._reserve(10);
        writeVarint64(LongBits.fromNumber(value), this.buf, this.pos);
        this.pos += 10;
        return this;
      }
      return this.uint32(value);
    };
    Writer.prototype.sint32 = function write_sint32(value) {
      return this.uint32((value << 1 ^ value >> 31) >>> 0);
    };
    function writeVarint64(val, buf, pos) {
      var lo = val.lo, hi = val.hi;
      while (hi) {
        buf[pos++] = lo & 127 | 128;
        lo = (lo >>> 7 | hi << 25) >>> 0;
        hi >>>= 7;
      }
      while (lo > 127) {
        buf[pos++] = lo & 127 | 128;
        lo = lo >>> 7;
      }
      buf[pos] = lo;
      return pos + 1;
    }
    Writer.prototype.uint64 = function write_uint64(value) {
      var bits2 = LongBits.from(value);
      this._reserve(10);
      var pos = this.pos;
      this.pos = writeVarint64(bits2, this.buf, pos);
      return this;
    };
    Writer.prototype.int64 = Writer.prototype.uint64;
    Writer.prototype.sint64 = function write_sint64(value) {
      var bits2 = LongBits.from(value).zzEncode();
      this._reserve(10);
      var pos = this.pos;
      this.pos = writeVarint64(bits2, this.buf, pos);
      return this;
    };
    Writer.prototype.bool = function write_bool(value) {
      this._reserve(1);
      this.buf[this.pos++] = value ? 1 : 0;
      return this;
    };
    function writeFixed32(val, buf, pos) {
      buf[pos] = val & 255;
      buf[pos + 1] = val >>> 8 & 255;
      buf[pos + 2] = val >>> 16 & 255;
      buf[pos + 3] = val >>> 24;
    }
    Writer.prototype.fixed32 = function write_fixed32(value) {
      this._reserve(4);
      writeFixed32(value >>> 0, this.buf, this.pos);
      this.pos += 4;
      return this;
    };
    Writer.prototype.sfixed32 = Writer.prototype.fixed32;
    Writer.prototype.fixed64 = function write_fixed64(value) {
      var bits2 = LongBits.from(value);
      this._reserve(8);
      writeFixed32(bits2.lo, this.buf, this.pos);
      writeFixed32(bits2.hi, this.buf, this.pos + 4);
      this.pos += 8;
      return this;
    };
    Writer.prototype.sfixed64 = Writer.prototype.fixed64;
    Writer.prototype.float = function write_float(value) {
      this._reserve(4);
      util.float.writeFloatLE(value, this.buf, this.pos);
      this.pos += 4;
      return this;
    };
    Writer.prototype.double = function write_double(value) {
      this._reserve(8);
      util.float.writeDoubleLE(value, this.buf, this.pos);
      this.pos += 8;
      return this;
    };
    Writer.prototype.bytes = function write_bytes(value) {
      var len = value.length >>> 0;
      if (!len) {
        this._reserve(1);
        this.buf[this.pos++] = 0;
        return this;
      }
      if (util.isString(value)) {
        var buf = Writer.alloc(len = base64.length(value));
        base64.decode(value, buf, 0);
        value = buf;
      }
      this.uint32(len);
      this._reserve(len);
      this.buf.set(value, this.pos);
      this.pos += len;
      return this;
    };
    Writer.prototype.raw = function write_raw(value) {
      var len = value.length >>> 0;
      if (!len)
        return this;
      this._reserve(len);
      this.buf.set(value, this.pos);
      this.pos += len;
      return this;
    };
    Writer.prototype._delim = function _delim(pos, len) {
      var n = sizeVarint32(len);
      if (n > 1)
        this.buf.copyWithin(pos + n, pos + 1, pos + 1 + len);
      writeVarint32(len, this.buf, pos);
      this.pos = pos + n + len;
      return this;
    };
    Writer.prototype.string = function write_string(value) {
      var n = value.length;
      if (!n) {
        this._reserve(1);
        this.buf[this.pos++] = 0;
        return this;
      }
      if (n < 128) {
        this._reserve(n * 3 + 5);
        var lenPos = this.pos;
        return this._delim(lenPos, utf8.write(value, this.buf, lenPos + 1));
      }
      var len = utf8.length(value);
      this.uint32(len);
      this._reserve(len);
      if (len === value.length)
        writeStringAscii(value, this.buf, this.pos);
      else
        utf8.write(value, this.buf, this.pos);
      this.pos += len;
      return this;
    };
    Writer.prototype.uint32s = function write_uint32s(value) {
      var n = value.length;
      this._reserve(n * 5 + 5);
      var buf = this.buf, lenPos = this.pos, p = lenPos + 1;
      for (var i = 0; i < n; ++i)
        p = writeVarint32(value[i] >>> 0, buf, p);
      return this._delim(lenPos, p - lenPos - 1);
    };
    Writer.prototype.int32s = function write_int32s(value) {
      var n = value.length;
      this._reserve(n * 10 + 5);
      var buf = this.buf, lenPos = this.pos, pos = lenPos + 1, val;
      for (var i = 0; i < n; ++i) {
        if ((val = value[i] | 0) < 0) {
          pos = writeVarint64(LongBits.fromNumber(val), buf, pos);
        } else {
          pos = writeVarint32(val, buf, pos);
        }
      }
      return this._delim(lenPos, pos - lenPos - 1);
    };
    Writer.prototype.sint32s = function write_sint32s(value) {
      var n = value.length;
      this._reserve(n * 5 + 5);
      var buf = this.buf, lenPos = this.pos, pos = lenPos + 1;
      for (var i = 0; i < n; ++i)
        pos = writeVarint32((value[i] << 1 ^ value[i] >> 31) >>> 0, buf, pos);
      return this._delim(lenPos, pos - lenPos - 1);
    };
    Writer.prototype.uint64s = function write_uint64s(value) {
      var n = value.length;
      this._reserve(n * 10 + 5);
      var buf = this.buf, lenPos = this.pos, pos = lenPos + 1;
      for (var i = 0; i < n; ++i) {
        pos = writeVarint64(LongBits.from(value[i]), buf, pos);
      }
      return this._delim(lenPos, pos - lenPos - 1);
    };
    Writer.prototype.int64s = Writer.prototype.uint64s;
    Writer.prototype.sint64s = function write_sint64s(value) {
      var n = value.length;
      this._reserve(n * 10 + 5);
      var buf = this.buf, lenPos = this.pos, pos = lenPos + 1;
      for (var i = 0; i < n; ++i) {
        pos = writeVarint64(LongBits.from(value[i]).zzEncode(), buf, pos);
      }
      return this._delim(lenPos, pos - lenPos - 1);
    };
    Writer.prototype.bools = function write_bools(value) {
      var n = value.length;
      this.uint32(n);
      this._reserve(n);
      var buf = this.buf, p = this.pos;
      for (var i = 0; i < n; ++i)
        buf[p++] = value[i] ? 1 : 0;
      this.pos += n;
      return this;
    };
    var VIEW_THRESHOLD_FLOAT = 16;
    var VIEW_THRESHOLD_INT = 128;
    function getLazyView(writer, count, threshold) {
      var view = writer.view;
      if (view || count < threshold)
        return view;
      var buf = writer.buf;
      return writer.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    Writer.prototype.fixed32s = function write_fixed32s(value) {
      var n = value.length, bytes2 = n * 4;
      this.uint32(bytes2);
      this._reserve(bytes2);
      var p = this.pos, i, dv = getLazyView(this, n, VIEW_THRESHOLD_INT);
      if (dv)
        for (i = 0; i < n; ++i) {
          dv.setUint32(p, value[i] >>> 0, true);
          p += 4;
        }
      else {
        var buf = this.buf;
        for (i = 0; i < n; ++i) {
          writeFixed32(value[i] >>> 0, buf, p);
          p += 4;
        }
      }
      this.pos += bytes2;
      return this;
    };
    Writer.prototype.sfixed32s = Writer.prototype.fixed32s;
    Writer.prototype.fixed64s = function write_fixed64s(value) {
      var n = value.length, bytes2 = n * 8;
      this.uint32(bytes2);
      this._reserve(bytes2);
      var p = this.pos, i, bits2, dv = getLazyView(this, n, VIEW_THRESHOLD_INT);
      if (dv)
        for (i = 0; i < n; ++i) {
          bits2 = LongBits.from(value[i]);
          dv.setUint32(p, bits2.lo, true);
          dv.setUint32(p + 4, bits2.hi, true);
          p += 8;
        }
      else {
        var buf = this.buf;
        for (i = 0; i < n; ++i) {
          bits2 = LongBits.from(value[i]);
          writeFixed32(bits2.lo, buf, p);
          writeFixed32(bits2.hi, buf, p + 4);
          p += 8;
        }
      }
      this.pos += bytes2;
      return this;
    };
    Writer.prototype.sfixed64s = Writer.prototype.fixed64s;
    Writer.prototype.floats = function write_floats(value) {
      var n = value.length, bytes2 = n * 4;
      this.uint32(bytes2);
      this._reserve(bytes2);
      var p = this.pos, i, dv = getLazyView(this, n, VIEW_THRESHOLD_FLOAT);
      if (dv)
        for (i = 0; i < n; ++i) {
          dv.setFloat32(p, value[i], true);
          p += 4;
        }
      else {
        var buf = this.buf;
        for (i = 0; i < n; ++i) {
          util.float.writeFloatLE(value[i], buf, p);
          p += 4;
        }
      }
      this.pos += bytes2;
      return this;
    };
    Writer.prototype.doubles = function write_doubles(value) {
      var n = value.length, bytes2 = n * 8;
      this.uint32(bytes2);
      this._reserve(bytes2);
      var p = this.pos, i, dv = getLazyView(this, n, VIEW_THRESHOLD_FLOAT);
      if (dv)
        for (i = 0; i < n; ++i) {
          dv.setFloat64(p, value[i], true);
          p += 8;
        }
      else {
        var buf = this.buf;
        for (i = 0; i < n; ++i) {
          util.float.writeDoubleLE(value[i], buf, p);
          p += 8;
        }
      }
      this.pos += bytes2;
      return this;
    };
    Writer.prototype.fork = function fork() {
      this._reserve(1);
      (this.states || (this.states = [])).push(this.pos);
      this.pos += 1;
      return this;
    };
    Writer.prototype.reset = function reset() {
      var states = this.states;
      if (states && states.length) {
        this.pos = states.pop();
      } else {
        this.pos = 0;
      }
      return this;
    };
    Writer.prototype.ldelim = function ldelim() {
      var states = this.states, len, vlen;
      if (states && states.length) {
        var lenPos = states.pop();
        len = this.pos - lenPos - 1;
        vlen = sizeVarint32(len);
        if (vlen > 1) {
          this._reserve(vlen - 1);
          this.buf.copyWithin(lenPos + vlen, lenPos + 1, lenPos + 1 + len);
          this.pos += vlen - 1;
          writeVarint32(len, this.buf, lenPos);
        } else {
          this.buf[lenPos] = len;
        }
      } else {
        len = this.pos;
        vlen = sizeVarint32(len);
        this._reserve(vlen);
        this.buf.copyWithin(vlen, 0, len);
        writeVarint32(len, this.buf, 0);
        this.pos += vlen;
      }
      return this;
    };
    Writer.prototype.finish = function finish(shared) {
      if (shared)
        return this.buf.subarray(0, this.pos);
      var buf = this.constructor.alloc(this.pos);
      buf.set(this.buf.subarray(0, this.pos), 0);
      return buf;
    };
    Writer.prototype.finishInto = function finishInto(buf, offset) {
      if (offset === void 0)
        offset = 0;
      buf.set(this.buf.subarray(0, this.pos), offset);
      return buf;
    };
    Writer._configure = function(BufferWriter_) {
      BufferWriter = BufferWriter_;
      Writer.create = create();
      BufferWriter._configure();
    };
  }
});

// node_modules/protobufjs/src/writer_buffer.js
var require_writer_buffer = __commonJS({
  "node_modules/protobufjs/src/writer_buffer.js"(exports, module) {
    "use strict";
    module.exports = BufferWriter;
    var Writer = require_writer();
    BufferWriter.prototype = Object.create(Writer.prototype, {
      constructor: {
        value: BufferWriter,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    var util = require_minimal();
    function BufferWriter() {
      Writer.call(this);
    }
    var writeStringBuffer;
    BufferWriter._configure = function() {
      BufferWriter.alloc = util.Buffer && util.Buffer.allocUnsafe;
      writeStringBuffer = util.Buffer && util.Buffer.prototype.utf8Write ? function writeStringBuffer_utf8Write(val, buf, pos) {
        return buf.utf8Write(val, pos);
      } : function writeStringBuffer_write(val, buf, pos) {
        return buf.write(val, pos);
      };
    };
    BufferWriter.prototype.bytes = function write_bytes_buffer(value) {
      if (util.isString(value))
        value = util.Buffer.from(value, "base64");
      var len = value.length >>> 0;
      this.uint32(len);
      if (len) {
        this._reserve(len);
        this.buf.set(value, this.pos);
        this.pos += len;
      }
      return this;
    };
    BufferWriter.prototype.string = function write_string_buffer(value) {
      var n = value.length;
      if (!n) {
        this._reserve(1);
        this.buf[this.pos++] = 0;
        return this;
      }
      if (n < 128) {
        this._reserve(n * 3 + 5);
        var pos = this.pos, buf = this.buf;
        return this._delim(
          pos,
          n < 40 ? util.utf8.write(value, buf, pos + 1) : writeStringBuffer(value, buf, pos + 1)
        );
      }
      var len = util.Buffer.byteLength(value);
      this.uint32(len);
      this._reserve(len);
      writeStringBuffer(value, this.buf, this.pos);
      this.pos += len;
      return this;
    };
    BufferWriter._configure();
  }
});

// node_modules/protobufjs/src/reader.js
var require_reader = __commonJS({
  "node_modules/protobufjs/src/reader.js"(exports, module) {
    "use strict";
    module.exports = Reader;
    var util = require_minimal();
    var BufferReader;
    var LongBits = util.LongBits;
    var utf8 = util.utf8;
    function indexOutOfRange(reader, writeLength) {
      return RangeError("index out of range: " + reader.pos + " + " + (writeLength || 1) + " > " + reader.len);
    }
    function Reader(buffer) {
      this.buf = buffer;
      this.pos = 0;
      this.len = buffer.length;
      this.view = null;
      this.discardUnknown = Reader.discardUnknown;
    }
    function create_array(buffer) {
      if (Array.isArray(buffer))
        buffer = new Uint8Array(buffer);
      if (buffer instanceof Uint8Array)
        return new Reader(buffer);
      throw Error("illegal buffer");
    }
    var create = function create2() {
      return util.Buffer ? function create_buffer_setup(buffer) {
        return (Reader.create = function create_buffer(buffer2) {
          return util.Buffer.isBuffer(buffer2) ? new BufferReader(buffer2) : create_array(buffer2);
        })(buffer);
      } : create_array;
    };
    Reader.create = create();
    Reader.prototype.raw = function read_raw(start, end) {
      return this.buf.subarray(start, end);
    };
    function readVarint32NearEnd(reader) {
      var value = 0;
      for (var i = 0; i < 4; ++i) {
        if (reader.pos >= reader.len)
          throw indexOutOfRange(reader);
        var b = reader.buf[reader.pos++];
        value = (value | (b & 127) << i * 7) >>> 0;
        if (b < 128)
          return value;
      }
      throw indexOutOfRange(reader);
    }
    Reader.prototype.uint32 = function read_uint32() {
      if (this.len - this.pos < 5) {
        if (this.pos >= this.len)
          throw indexOutOfRange(this);
        if (this.buf[this.pos] >= 128)
          return readVarint32NearEnd(this);
      }
      var buf = this.buf, pos = this.pos, value = (buf[pos] & 127) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 127) << 7) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 127) << 14) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 127) << 21) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 15) << 28) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      for (var i = 0; i < 5; ++i) {
        if (pos >= this.len) {
          this.pos = pos;
          throw indexOutOfRange(this);
        }
        if (buf[pos++] < 128) {
          this.pos = pos;
          return value;
        }
      }
      this.pos = pos;
      throw Error("invalid varint encoding");
    };
    Reader.prototype.tag = function read_tag() {
      if (this.len - this.pos < 5) {
        if (this.pos >= this.len)
          throw indexOutOfRange(this);
        if (this.buf[this.pos] >= 128)
          return readVarint32NearEnd(this);
      }
      var buf = this.buf, pos = this.pos, value = (buf[pos] & 127) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 127) << 7) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 127) << 14) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 127) << 21) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 15) << 28) >>> 0;
      if (buf[pos] < 128 && (buf[pos] & 112) === 0) {
        this.pos = pos + 1;
        return value;
      }
      this.pos = pos + 1;
      throw Error("invalid tag encoding");
    };
    Reader.prototype.size = function read_size() {
      if (this.len - this.pos < 5) {
        if (this.pos >= this.len)
          throw indexOutOfRange(this);
        if (this.buf[this.pos] >= 128)
          return readVarint32NearEnd(this);
      }
      var buf = this.buf, pos = this.pos, value = (buf[pos] & 127) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 127) << 7) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 127) << 14) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      value = (value | (buf[pos] & 127) << 21) >>> 0;
      if (buf[pos++] < 128) {
        this.pos = pos;
        return value;
      }
      this.pos = pos + 1;
      if (buf[pos] > 7)
        throw Error("invalid length encoding");
      return (value | buf[pos] << 28) >>> 0;
    };
    Reader.prototype.int32 = function read_int32() {
      return this.uint32() | 0;
    };
    Reader.prototype.sint32 = function read_sint32() {
      var value = this.uint32();
      return value >>> 1 ^ -(value & 1) | 0;
    };
    function readLongVarint() {
      var bits2 = new LongBits(0, 0);
      var i = 0;
      if (this.len - this.pos > 4) {
        for (; i < 4; ++i) {
          bits2.lo = (bits2.lo | (this.buf[this.pos] & 127) << i * 7) >>> 0;
          if (this.buf[this.pos++] < 128)
            return bits2;
        }
        bits2.lo = (bits2.lo | (this.buf[this.pos] & 127) << 28) >>> 0;
        bits2.hi = (bits2.hi | (this.buf[this.pos] & 127) >> 4) >>> 0;
        if (this.buf[this.pos++] < 128)
          return bits2;
        i = 0;
      } else {
        for (; i < 4; ++i) {
          if (this.pos >= this.len)
            throw indexOutOfRange(this);
          bits2.lo = (bits2.lo | (this.buf[this.pos] & 127) << i * 7) >>> 0;
          if (this.buf[this.pos++] < 128)
            return bits2;
        }
        throw indexOutOfRange(this);
      }
      if (this.len - this.pos > 4) {
        for (; i < 5; ++i) {
          bits2.hi = (bits2.hi | (this.buf[this.pos] & 127) << i * 7 + 3) >>> 0;
          if (this.buf[this.pos++] < 128)
            return bits2;
        }
      } else {
        for (; i < 5; ++i) {
          if (this.pos >= this.len)
            throw indexOutOfRange(this);
          bits2.hi = (bits2.hi | (this.buf[this.pos] & 127) << i * 7 + 3) >>> 0;
          if (this.buf[this.pos++] < 128)
            return bits2;
        }
      }
      throw Error("invalid varint encoding");
    }
    Reader.prototype.bool = function read_bool() {
      var value = false, b;
      for (var i = 0; i < 10; ++i) {
        if (this.pos >= this.len)
          throw indexOutOfRange(this);
        b = this.buf[this.pos++];
        if (b & 127)
          value = true;
        if (b < 128)
          return value;
      }
      throw Error("invalid varint encoding");
    };
    function readFixed32_end(buf, end) {
      return (buf[end - 4] | buf[end - 3] << 8 | buf[end - 2] << 16 | buf[end - 1] << 24) >>> 0;
    }
    Reader.prototype.fixed32 = function read_fixed32() {
      if (this.pos + 4 > this.len)
        throw indexOutOfRange(this, 4);
      return readFixed32_end(this.buf, this.pos += 4);
    };
    Reader.prototype.sfixed32 = function read_sfixed32() {
      if (this.pos + 4 > this.len)
        throw indexOutOfRange(this, 4);
      return readFixed32_end(this.buf, this.pos += 4) | 0;
    };
    function readFixed64() {
      if (this.pos + 8 > this.len)
        throw indexOutOfRange(this, 8);
      return new LongBits(readFixed32_end(this.buf, this.pos += 4), readFixed32_end(this.buf, this.pos += 4));
    }
    Reader.prototype.float = function read_float() {
      if (this.pos + 4 > this.len)
        throw indexOutOfRange(this, 4);
      var value = util.float.readFloatLE(this.buf, this.pos);
      this.pos += 4;
      return value;
    };
    Reader.prototype.double = function read_double() {
      if (this.pos + 8 > this.len)
        throw indexOutOfRange(this, 4);
      var value = util.float.readDoubleLE(this.buf, this.pos);
      this.pos += 8;
      return value;
    };
    Reader.prototype.uint32s = function read_uint32s(array) {
      if (array === void 0) array = [];
      var end = this.size() + this.pos, len = this.len, buf = this.buf, pos = this.pos, value;
      if (end > len) throw indexOutOfRange(this, end - this.pos);
      this.len = end;
      while (pos < end) {
        value = buf[pos++];
        if (value < 128)
          array.push(value);
        else {
          this.pos = pos - 1;
          array.push(this.uint32());
          pos = this.pos;
        }
      }
      this.pos = pos;
      if (pos !== end) throw RangeError("index out of range");
      this.len = len;
      return array;
    };
    Reader.prototype.int32s = function read_int32s(array) {
      if (array === void 0) array = [];
      var end = this.size() + this.pos, len = this.len, buf = this.buf, pos = this.pos, value;
      if (end > len) throw indexOutOfRange(this, end - this.pos);
      this.len = end;
      while (pos < end) {
        value = buf[pos++];
        if (value < 128)
          array.push(value);
        else {
          this.pos = pos - 1;
          array.push(this.int32());
          pos = this.pos;
        }
      }
      this.pos = pos;
      if (pos !== end) throw RangeError("index out of range");
      this.len = len;
      return array;
    };
    Reader.prototype.sint32s = function read_sint32s(array) {
      if (array === void 0) array = [];
      var end = this.size() + this.pos, len = this.len;
      if (end > len) throw indexOutOfRange(this, end - this.pos);
      this.len = end;
      while (this.pos < end)
        array.push(this.sint32());
      if (this.pos !== end) throw RangeError("index out of range");
      this.len = len;
      return array;
    };
    Reader.prototype.bools = function read_bools(array) {
      if (array === void 0) array = [];
      var end = this.size() + this.pos, len = this.len, buf = this.buf, pos = this.pos, value;
      if (end > len) throw indexOutOfRange(this, end - this.pos);
      this.len = end;
      while (pos < end) {
        value = buf[pos++];
        if (value < 128)
          array.push(value !== 0);
        else {
          this.pos = pos - 1;
          array.push(this.bool());
          pos = this.pos;
        }
      }
      this.pos = pos;
      if (pos !== end) throw RangeError("index out of range");
      this.len = len;
      return array;
    };
    var VIEW_THRESHOLD_FLOAT = 8;
    var VIEW_THRESHOLD_INT = 128;
    function getLazyView(reader, count, threshold) {
      var view = reader.view;
      if (view || count < threshold)
        return view;
      var buf = reader.buf;
      return reader.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    Reader.prototype.fixed32s = function read_fixed32s(array) {
      if (array === void 0) array = [];
      var len = this.size(), end = this.pos + len;
      if (end > this.len) throw indexOutOfRange(this, len);
      var count = len >>> 2, i = array.length, pos = this.pos;
      array.length = i + count;
      var dv = getLazyView(this, count, VIEW_THRESHOLD_INT);
      if (dv)
        for (var k = 0; k < count; ++k, pos += 4) array[i++] = dv.getUint32(pos, true);
      else {
        var buf = this.buf;
        for (var j = 0; j < count; ++j, pos += 4) array[i++] = readFixed32_end(buf, pos + 4);
      }
      this.pos = pos;
      if (pos !== end) throw indexOutOfRange(this, 4);
      return array;
    };
    Reader.prototype.sfixed32s = function read_sfixed32s(array) {
      if (array === void 0) array = [];
      var len = this.size(), end = this.pos + len;
      if (end > this.len) throw indexOutOfRange(this, len);
      var count = len >>> 2, i = array.length, pos = this.pos;
      array.length = i + count;
      var dv = getLazyView(this, count, VIEW_THRESHOLD_INT);
      if (dv)
        for (var k = 0; k < count; ++k, pos += 4) array[i++] = dv.getInt32(pos, true);
      else {
        var buf = this.buf;
        for (var j = 0; j < count; ++j, pos += 4) array[i++] = readFixed32_end(buf, pos + 4) | 0;
      }
      this.pos = pos;
      if (pos !== end) throw indexOutOfRange(this, 4);
      return array;
    };
    Reader.prototype.floats = function read_floats(array) {
      if (array === void 0) array = [];
      var len = this.size(), end = this.pos + len;
      if (end > this.len) throw indexOutOfRange(this, len);
      var count = len >>> 2, i = array.length, pos = this.pos;
      array.length = i + count;
      var dv = getLazyView(this, count, VIEW_THRESHOLD_FLOAT);
      if (dv)
        for (var k = 0; k < count; ++k, pos += 4) array[i++] = dv.getFloat32(pos, true);
      else {
        var buf = this.buf;
        for (var j = 0; j < count; ++j, pos += 4) array[i++] = util.float.readFloatLE(buf, pos);
      }
      this.pos = pos;
      if (pos !== end) throw indexOutOfRange(this, 4);
      return array;
    };
    Reader.prototype.doubles = function read_doubles(array) {
      if (array === void 0) array = [];
      var len = this.size(), end = this.pos + len;
      if (end > this.len) throw indexOutOfRange(this, len);
      var count = len >>> 3, i = array.length, pos = this.pos;
      array.length = i + count;
      var dv = getLazyView(this, count, VIEW_THRESHOLD_FLOAT);
      if (dv)
        for (var k = 0; k < count; ++k, pos += 8) array[i++] = dv.getFloat64(pos, true);
      else {
        var buf = this.buf;
        for (var j = 0; j < count; ++j, pos += 8) array[i++] = util.float.readDoubleLE(buf, pos);
      }
      this.pos = pos;
      if (pos !== end) throw indexOutOfRange(this, 8);
      return array;
    };
    Reader.prototype.uint64s = function read_uint64s(array) {
      if (array === void 0) array = [];
      var end = this.size() + this.pos, len = this.len;
      if (end > len) throw indexOutOfRange(this, end - this.pos);
      this.len = end;
      while (this.pos < end)
        array.push(this.uint64());
      if (this.pos !== end) throw RangeError("index out of range");
      this.len = len;
      return array;
    };
    Reader.prototype.int64s = function read_int64s(array) {
      if (array === void 0) array = [];
      var end = this.size() + this.pos, len = this.len;
      if (end > len) throw indexOutOfRange(this, end - this.pos);
      this.len = end;
      while (this.pos < end)
        array.push(this.int64());
      if (this.pos !== end) throw RangeError("index out of range");
      this.len = len;
      return array;
    };
    Reader.prototype.sint64s = function read_sint64s(array) {
      if (array === void 0) array = [];
      var end = this.size() + this.pos, len = this.len;
      if (end > len) throw indexOutOfRange(this, end - this.pos);
      this.len = end;
      while (this.pos < end)
        array.push(this.sint64());
      if (this.pos !== end) throw RangeError("index out of range");
      this.len = len;
      return array;
    };
    Reader.prototype.fixed64s = function read_fixed64s(array) {
      if (array === void 0) array = [];
      var len = this.size(), end = this.pos + len, i = array.length;
      if (end > this.len) throw indexOutOfRange(this, len);
      var count = len >>> 3;
      array.length = i + count;
      for (var j = 0; j < count; ++j)
        array[i++] = this.fixed64();
      if (this.pos !== end) throw indexOutOfRange(this, 8);
      return array;
    };
    Reader.prototype.sfixed64s = function read_sfixed64s(array) {
      if (array === void 0) array = [];
      var len = this.size(), end = this.pos + len, i = array.length;
      if (end > this.len) throw indexOutOfRange(this, len);
      var count = len >>> 3;
      array.length = i + count;
      for (var j = 0; j < count; ++j)
        array[i++] = this.sfixed64();
      if (this.pos !== end) throw indexOutOfRange(this, 8);
      return array;
    };
    Reader.prototype.bytes = function read_bytes() {
      var length = this.size(), start = this.pos, end = this.pos + length;
      if (end > this.len)
        throw indexOutOfRange(this, length);
      this.pos = end;
      return this.raw(start, end);
    };
    Reader.prototype.string = function read_string() {
      var length = this.size(), start = this.pos, end = this.pos + length;
      if (end > this.len)
        throw indexOutOfRange(this, length);
      this.pos = end;
      return utf8.read(this.buf, start, end);
    };
    Reader.prototype.stringVerify = function read_string_verify() {
      var length = this.size(), start = this.pos, end = this.pos + length;
      if (end > this.len)
        throw indexOutOfRange(this, length);
      this.pos = end;
      return utf8.readStrict(this.buf, start, end);
    };
    Reader.prototype.skip = function skip(length) {
      if (typeof length === "number") {
        if (this.pos + length > this.len)
          throw indexOutOfRange(this, length);
        this.pos += length;
      } else {
        do {
          if (this.pos >= this.len)
            throw indexOutOfRange(this);
        } while (this.buf[this.pos++] & 128);
      }
      return this;
    };
    Reader.recursionLimit = util.recursionLimit;
    Reader.discardUnknown = true;
    Reader.prototype.skipType = function(wireType, depth, fieldNumber) {
      if (depth === void 0) depth = 0;
      if (depth > Reader.recursionLimit)
        throw Error("max depth exceeded");
      if (fieldNumber === 0)
        throw Error("illegal tag: field number 0");
      switch (wireType) {
        case 0:
          this.skip();
          break;
        case 1:
          this.skip(8);
          break;
        case 2:
          this.skip(this.size());
          break;
        case 3:
          while (true) {
            var tag = this.tag();
            var nestedField = tag >>> 3;
            wireType = tag & 7;
            if (!nestedField)
              throw Error("illegal tag: field number 0");
            if (wireType === 4) {
              if (fieldNumber !== void 0 && nestedField !== fieldNumber)
                throw Error("invalid end group tag");
              break;
            }
            this.skipType(wireType, depth + 1, nestedField);
          }
          break;
        case 5:
          this.skip(4);
          break;
        /* istanbul ignore next */
        default:
          throw Error("invalid wire type " + wireType + " at offset " + this.pos);
      }
      return this;
    };
    Reader._configure = function(BufferReader_) {
      BufferReader = BufferReader_;
      Reader.create = create();
      BufferReader._configure();
      var fn = util.Long ? "toLong" : (
        /* istanbul ignore next */
        "toNumber"
      );
      util.merge(Reader.prototype, {
        int64: function read_int64() {
          return readLongVarint.call(this)[fn](false);
        },
        uint64: function read_uint64() {
          return readLongVarint.call(this)[fn](true);
        },
        sint64: function read_sint64() {
          return readLongVarint.call(this).zzDecode()[fn](false);
        },
        fixed64: function read_fixed64() {
          return readFixed64.call(this)[fn](true);
        },
        sfixed64: function read_sfixed64() {
          return readFixed64.call(this)[fn](false);
        }
      });
    };
  }
});

// node_modules/protobufjs/src/reader_buffer.js
var require_reader_buffer = __commonJS({
  "node_modules/protobufjs/src/reader_buffer.js"(exports, module) {
    "use strict";
    module.exports = BufferReader;
    var Reader = require_reader();
    BufferReader.prototype = Object.create(Reader.prototype, {
      constructor: {
        value: BufferReader,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    var util = require_minimal();
    function BufferReader(buffer) {
      Reader.call(this, buffer);
    }
    BufferReader._configure = function() {
      if (util.Buffer)
        BufferReader.prototype._slice = util.Buffer.prototype.slice;
    };
    BufferReader.prototype.raw = function read_raw_buffer(start, end) {
      return this._slice.call(this.buf, start, end);
    };
    BufferReader.prototype.string = function read_string_buffer() {
      var len = this.size(), start = this.pos, end = this.pos + len;
      if (end > this.len)
        throw RangeError("index out of range: " + this.pos + " + " + len + " > " + this.len);
      this.pos = end;
      return this.buf.utf8Slice ? this.buf.utf8Slice(start, end) : this.buf.toString("utf-8", start, end);
    };
    BufferReader._configure();
  }
});

// node_modules/protobufjs/src/rpc/service.js
var require_service = __commonJS({
  "node_modules/protobufjs/src/rpc/service.js"(exports, module) {
    "use strict";
    module.exports = Service;
    var util = require_minimal();
    Service.prototype = Object.create(util.EventEmitter.prototype, {
      constructor: {
        value: Service,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    function Service(rpcImpl, requestDelimited, responseDelimited) {
      if (typeof rpcImpl !== "function")
        throw TypeError("rpcImpl must be a function");
      util.EventEmitter.call(this);
      this.rpcImpl = rpcImpl;
      this.requestDelimited = Boolean(requestDelimited);
      this.responseDelimited = Boolean(responseDelimited);
    }
    Service.prototype.rpcCall = function rpcCall(method, requestCtor, responseCtor, request, callback) {
      if (!request)
        throw TypeError("request must be specified");
      var self2 = this;
      if (!callback)
        return util.asPromise(rpcCall, self2, method, requestCtor, responseCtor, request);
      if (!self2.rpcImpl) {
        setTimeout(function() {
          callback(Error("already ended"));
        }, 0);
        return void 0;
      }
      try {
        return self2.rpcImpl(
          method,
          requestCtor[self2.requestDelimited ? "encodeDelimited" : "encode"](request).finish(),
          function rpcCallback(err2, response) {
            if (err2) {
              self2.emit("error", err2, method);
              return callback(err2);
            }
            if (response === null) {
              self2.end(
                /* endedByRPC */
                true
              );
              return void 0;
            }
            if (!(response instanceof responseCtor)) {
              try {
                response = responseCtor[self2.responseDelimited ? "decodeDelimited" : "decode"](response);
              } catch (err3) {
                self2.emit("error", err3, method);
                return callback(err3);
              }
            }
            self2.emit("data", response, method);
            return callback(null, response);
          }
        );
      } catch (err2) {
        self2.emit("error", err2, method);
        setTimeout(function() {
          callback(err2);
        }, 0);
        return void 0;
      }
    };
    Service.prototype.end = function end(endedByRPC) {
      if (this.rpcImpl) {
        if (!endedByRPC)
          this.rpcImpl(null, null, null);
        this.rpcImpl = null;
        this.emit("end").off();
      }
      return this;
    };
  }
});

// node_modules/protobufjs/src/rpc.js
var require_rpc = __commonJS({
  "node_modules/protobufjs/src/rpc.js"(exports) {
    "use strict";
    var rpc = exports;
    rpc.Service = require_service();
  }
});

// node_modules/protobufjs/src/roots.js
var require_roots = __commonJS({
  "node_modules/protobufjs/src/roots.js"(exports, module) {
    "use strict";
    module.exports = /* @__PURE__ */ Object.create(null);
  }
});

// node_modules/protobufjs/src/index-minimal.js
var require_index_minimal = __commonJS({
  "node_modules/protobufjs/src/index-minimal.js"(exports) {
    "use strict";
    exports.build = "minimal";
    exports.Writer = require_writer();
    exports.BufferWriter = require_writer_buffer();
    exports.Reader = require_reader();
    exports.BufferReader = require_reader_buffer();
    exports.util = require_minimal();
    exports.rpc = require_rpc();
    exports.roots = require_roots();
    exports.configure = configure;
    function configure() {
      exports.util.LongBits._configure(exports.util.Long);
      exports.Writer._configure(exports.BufferWriter);
      exports.Reader._configure(exports.BufferReader);
    }
    configure();
  }
});

// node_modules/protobufjs/src/util/patterns.js
var require_patterns = __commonJS({
  "node_modules/protobufjs/src/util/patterns.js"(exports) {
    "use strict";
    var patterns = exports;
    patterns.numberRe = /^(?![eE])[0-9]*(?:\.[0-9]*)?(?:[eE][+-]?[0-9]+)?$/;
    patterns.typeRefRe = /^(?:\.?[a-zA-Z_][a-zA-Z_0-9]*)(?:\.[a-zA-Z_][a-zA-Z_0-9]*)*$/;
    patterns.reservedRe = /^(?:do|if|in|for|let|new|try|var|case|else|enum|eval|false|null|this|true|void|with|break|catch|class|const|super|throw|while|yield|delete|export|import|public|return|static|switch|typeof|default|extends|finally|package|private|continue|debugger|function|arguments|interface|protected|implements|instanceof)$/;
  }
});

// node_modules/protobufjs/src/util/codegen.js
var require_codegen = __commonJS({
  "node_modules/protobufjs/src/util/codegen.js"(exports, module) {
    "use strict";
    module.exports = codegen;
    var patterns = require_patterns();
    var reservedRe = patterns.reservedRe;
    function codegen(functionParams, functionName) {
      if (typeof functionParams === "string") {
        functionName = functionParams;
        functionParams = void 0;
      }
      var body = [];
      function Codegen(formatStringOrScope) {
        if (typeof formatStringOrScope !== "string") {
          var source = toString();
          if (codegen.verbose)
            console.log("codegen: " + source);
          source = "return " + source;
          if (formatStringOrScope) {
            var scopeKeys = Object.keys(formatStringOrScope), scopeParams = new Array(scopeKeys.length + 1), scopeValues = new Array(scopeKeys.length), scopeOffset = 0;
            while (scopeOffset < scopeKeys.length) {
              scopeParams[scopeOffset] = scopeKeys[scopeOffset];
              scopeValues[scopeOffset] = formatStringOrScope[scopeKeys[scopeOffset++]];
            }
            scopeParams[scopeOffset] = source;
            return Function.apply(null, scopeParams).apply(null, scopeValues);
          }
          return Function(source)();
        }
        var formatParams = new Array(arguments.length - 1), formatOffset = 0;
        while (formatOffset < formatParams.length)
          formatParams[formatOffset] = arguments[++formatOffset];
        formatOffset = 0;
        formatStringOrScope = formatStringOrScope.replace(/%([%dfijs])/g, function replace($0, $1) {
          var value = formatParams[formatOffset++];
          switch ($1) {
            case "d":
            case "f":
              value = Number(value);
              return Object.is(value, -0) ? "-0" : String(value);
            case "i":
              return String(Math.floor(value));
            case "j":
              return JSON.stringify(value);
            case "s":
              return String(value);
          }
          return "%";
        });
        if (formatOffset !== formatParams.length)
          throw Error("parameter count mismatch");
        body.push(formatStringOrScope);
        return Codegen;
      }
      function toString(functionNameOverride) {
        return "function " + safeFunctionName(functionNameOverride || functionName) + "(" + (functionParams && functionParams.join(",") || "") + "){\n  " + body.join("\n  ") + "\n}";
      }
      Object.defineProperty(Codegen, "toString", {
        value: toString,
        writable: true,
        enumerable: true,
        configurable: true
      });
      return Codegen;
    }
    codegen.verbose = false;
    function safeFunctionName(name) {
      if (!name)
        return "";
      name = String(name).replace(/[^\w$]/g, "");
      if (!name)
        return "";
      if (/^\d/.test(name))
        name = "_" + name;
      return reservedRe.test(name) ? name + "_" : name;
    }
  }
});

// node_modules/protobufjs/src/util/fs.js
var require_fs = __commonJS({
  "node_modules/protobufjs/src/util/fs.js"(exports, module) {
    "use strict";
    var fs2 = null;
    try {
      fs2 = __require(
        /* webpackIgnore: true */
        "fs"
      );
      if (!fs2 || !fs2.readFile || !fs2.readFileSync)
        fs2 = null;
    } catch (e) {
    }
    module.exports = fs2;
  }
});

// node_modules/protobufjs/src/util/fetch.js
var require_fetch = __commonJS({
  "node_modules/protobufjs/src/util/fetch.js"(exports, module) {
    "use strict";
    module.exports = fetch2;
    var asPromise = require_aspromise();
    var fs2 = require_fs();
    function fetch2(filename, options, callback) {
      if (typeof options === "function") {
        callback = options;
        options = {};
      } else if (!options)
        options = {};
      if (!callback)
        return asPromise(fetch2, this, filename, options);
      if (!options.xhr && fs2 && fs2.readFile)
        return fs2.readFile(filename, function fetchReadFileCallback(err2, contents) {
          return err2 && typeof XMLHttpRequest !== "undefined" ? fetch2.xhr(filename, options, callback) : err2 ? callback(err2) : callback(null, options.binary ? contents : contents.toString("utf8"));
        });
      return fetch2.xhr(filename, options, callback);
    }
    fetch2.xhr = function fetch_xhr(filename, options, callback) {
      var xhr = new XMLHttpRequest();
      xhr.onreadystatechange = function fetchOnReadyStateChange() {
        if (xhr.readyState !== 4)
          return void 0;
        if (xhr.status !== 0 && xhr.status !== 200)
          return callback(Error("status " + xhr.status));
        if (options.binary) {
          var buffer = xhr.response;
          if (!buffer) {
            buffer = [];
            for (var i = 0; i < xhr.responseText.length; ++i)
              buffer.push(xhr.responseText.charCodeAt(i) & 255);
          }
          return callback(null, typeof Uint8Array !== "undefined" ? new Uint8Array(buffer) : buffer);
        }
        return callback(null, xhr.responseText);
      };
      if (options.binary) {
        if ("overrideMimeType" in xhr)
          xhr.overrideMimeType("text/plain; charset=x-user-defined");
        xhr.responseType = "arraybuffer";
      }
      xhr.open("GET", filename);
      xhr.send();
    };
  }
});

// node_modules/protobufjs/src/util/path.js
var require_path = __commonJS({
  "node_modules/protobufjs/src/util/path.js"(exports) {
    "use strict";
    var path = exports;
    var urlRe = /^[a-zA-Z][a-zA-Z0-9+.-]+:\/\//;
    function normalizeUrl(path2) {
      if (typeof URL === "undefined" || !urlRe.test(path2))
        return null;
      try {
        return new URL(path2).href;
      } catch (e) {
        return null;
      }
    }
    function resolveUrl(originPath, includePath) {
      if (typeof URL === "undefined" || !urlRe.test(originPath) || urlRe.test(includePath))
        return null;
      try {
        return new URL(includePath, originPath).href;
      } catch (e) {
        return null;
      }
    }
    var isAbsolute = (
      /**
       * Tests if the specified path is absolute.
       * @param {string} path Path to test
       * @returns {boolean} `true` if path is absolute
       */
      path.isAbsolute = function isAbsolute2(path2) {
        return /^(?:\/|\w+:|\\\\\w+)/.test(path2);
      }
    );
    var normalize = (
      /**
       * Normalizes the specified path.
       * @param {string} path Path to normalize
       * @returns {string} Normalized path
       */
      path.normalize = function normalize2(path2) {
        var normalizedUrl = normalizeUrl(path2);
        if (normalizedUrl)
          return normalizedUrl;
        var firstTwoCharacters = path2.substring(0, 2);
        var uncPrefix = "";
        if (firstTwoCharacters === "\\\\") {
          uncPrefix = firstTwoCharacters;
          path2 = path2.substring(2);
        }
        path2 = path2.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
        var parts = path2.split("/"), absolute = isAbsolute(path2), prefix = "";
        if (absolute)
          prefix = parts.shift() + "/";
        for (var i = 0; i < parts.length; ) {
          if (parts[i] === "..") {
            if (i > 0 && parts[i - 1] !== "..")
              parts.splice(--i, 2);
            else if (absolute)
              parts.splice(i, 1);
            else
              ++i;
          } else if (parts[i] === ".")
            parts.splice(i, 1);
          else
            ++i;
        }
        return uncPrefix + prefix + parts.join("/");
      }
    );
    path.resolve = function resolve(originPath, includePath, alreadyNormalized) {
      var resolvedUrl = resolveUrl(originPath, includePath);
      if (resolvedUrl)
        return resolvedUrl;
      if (!alreadyNormalized)
        includePath = normalize(includePath);
      if (isAbsolute(includePath))
        return includePath;
      if (!alreadyNormalized)
        originPath = normalize(originPath);
      return (originPath = originPath.replace(/(?:\/|^)[^/]+$/, "")).length ? normalize(originPath + "/" + includePath) : includePath;
    };
  }
});

// node_modules/protobufjs/src/namespace.js
var require_namespace = __commonJS({
  "node_modules/protobufjs/src/namespace.js"(exports, module) {
    "use strict";
    module.exports = Namespace;
    var ReflectionObject = require_object();
    Namespace.prototype = Object.create(ReflectionObject.prototype, {
      constructor: {
        value: Namespace,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    Namespace.className = "Namespace";
    var Field = require_field();
    var util = require_util();
    var OneOf = require_oneof();
    var Type;
    var Service;
    var Enum;
    Namespace.fromJSON = function fromJSON(name, json, depth) {
      if (depth === void 0)
        depth = 0;
      if (depth > util.recursionLimit)
        throw Error("max depth exceeded");
      return new Namespace(name, json.options).addJSON(json.nested, depth);
    };
    function arrayToJSON(array, toJSONOptions) {
      if (!(array && array.length))
        return void 0;
      var obj = {};
      for (var i = 0; i < array.length; ++i)
        obj[array[i].name] = array[i].toJSON(toJSONOptions);
      return obj;
    }
    Namespace.arrayToJSON = arrayToJSON;
    Namespace.isReservedId = function isReservedId(reserved, id) {
      if (reserved) {
        for (var i = 0; i < reserved.length; ++i)
          if (typeof reserved[i] !== "string" && reserved[i][0] <= id && reserved[i][1] >= id)
            return true;
      }
      return false;
    };
    Namespace.isReservedName = function isReservedName(reserved, name) {
      if (reserved) {
        for (var i = 0; i < reserved.length; ++i)
          if (reserved[i] === name)
            return true;
      }
      return false;
    };
    function Namespace(name, options) {
      ReflectionObject.call(this, name, options);
      this.nested = void 0;
      this._nestedArray = null;
      this._lookupCache = /* @__PURE__ */ Object.create(null);
      this._needsRecursiveFeatureResolution = true;
      this._needsRecursiveResolve = true;
    }
    function clearCache(namespace) {
      namespace._nestedArray = null;
      namespace._lookupCache = /* @__PURE__ */ Object.create(null);
      var parent = namespace;
      while (parent = parent.parent) {
        parent._lookupCache = /* @__PURE__ */ Object.create(null);
      }
      return namespace;
    }
    Object.defineProperty(Namespace.prototype, "nestedArray", {
      get: function() {
        return this._nestedArray || (this._nestedArray = util.toArray(this.nested));
      }
    });
    Namespace.prototype.toJSON = function toJSON(toJSONOptions) {
      return util.toObject([
        "options",
        this.options,
        "nested",
        arrayToJSON(this.nestedArray, toJSONOptions)
      ]);
    };
    Namespace.prototype.addJSON = function addJSON(nestedJson, depth) {
      if (depth === void 0)
        depth = 0;
      if (depth > util.recursionLimit)
        throw Error("max depth exceeded");
      var ns = this;
      if (nestedJson) {
        for (var names = Object.keys(nestedJson), i = 0, nested; i < names.length; ++i) {
          nested = nestedJson[names[i]];
          ns.add(
            // most to least likely
            (nested.fields !== void 0 ? Type.fromJSON : nested.values !== void 0 ? Enum.fromJSON : nested.methods !== void 0 ? Service.fromJSON : nested.id !== void 0 ? Field.fromJSON : Namespace.fromJSON)(names[i], nested, depth + 1)
          );
        }
      }
      return this;
    };
    Namespace.prototype.get = function get(name) {
      return this.nested && Object.prototype.hasOwnProperty.call(this.nested, name) ? this.nested[name] : null;
    };
    Namespace.prototype.getEnum = function getEnum(name) {
      if (this.nested && Object.prototype.hasOwnProperty.call(this.nested, name) && this.nested[name] instanceof Enum)
        return this.nested[name].values;
      throw Error("no such enum: " + name);
    };
    Namespace.prototype.add = function add(object) {
      if (!(object instanceof Field && object.extend !== void 0 || object instanceof Type || object instanceof OneOf || object instanceof Enum || object instanceof Service || object instanceof Namespace))
        throw TypeError("object must be a valid nested object");
      if (object.name === "__proto__")
        return this;
      if (!this.nested)
        this.nested = {};
      else {
        var prev = this.get(object.name);
        if (prev) {
          if (prev instanceof Namespace && object instanceof Namespace && !(prev instanceof Type || prev instanceof Service)) {
            var nested = prev.nestedArray;
            for (var i = 0; i < nested.length; ++i)
              object.add(nested[i]);
            this.remove(prev);
            if (!this.nested)
              this.nested = {};
            object.setOptions(prev.options, true);
          } else
            throw Error("duplicate name '" + object.name + "' in " + this);
        }
      }
      this.nested[object.name] = object;
      if (!(this instanceof Type || this instanceof Service || this instanceof Enum || this instanceof Field)) {
        if (!object._edition) {
          object._edition = object._defaultEdition;
        }
      }
      this._needsRecursiveFeatureResolution = true;
      this._needsRecursiveResolve = true;
      var parent = this;
      while (parent = parent.parent) {
        parent._needsRecursiveFeatureResolution = true;
        parent._needsRecursiveResolve = true;
      }
      object.onAdd(this);
      return clearCache(this);
    };
    Namespace.prototype.remove = function remove(object) {
      if (!(object instanceof ReflectionObject))
        throw TypeError("object must be a ReflectionObject");
      if (object.parent !== this)
        throw Error(object + " is not a member of " + this);
      if (!util.remove(this.nested, object, object.name))
        throw Error(object + " is not a member of " + this);
      if (!Object.keys(this.nested).length)
        this.nested = void 0;
      object.onRemove(this);
      return clearCache(this);
    };
    Namespace.prototype.define = function define2(path, json) {
      if (util.isString(path))
        path = path.split(".");
      else if (!Array.isArray(path))
        throw TypeError("illegal path");
      if (path && path.length && path[0] === "")
        throw Error("path must be relative");
      if (path.length > util.recursionLimit)
        throw Error("max depth exceeded");
      var ptr = this;
      while (path.length > 0) {
        var part = path.shift();
        if (ptr.nested && ptr.nested[part]) {
          ptr = ptr.nested[part];
          if (!(ptr instanceof Namespace))
            throw Error("path conflicts with non-namespace objects");
        } else
          ptr.add(ptr = new Namespace(part));
      }
      if (json)
        ptr.addJSON(json);
      return ptr;
    };
    Namespace.prototype.resolveAll = function resolveAll() {
      if (!this._needsRecursiveResolve) return this;
      if (this._needsRecursiveFeatureResolution)
        this._resolveFeaturesRecursive(this._edition);
      var nested = this.nestedArray, i = 0;
      this.resolve();
      while (i < nested.length)
        if (nested[i] instanceof Namespace)
          nested[i++].resolveAll();
        else
          nested[i++].resolve();
      this._needsRecursiveResolve = false;
      return this;
    };
    Namespace.prototype._resolveFeaturesRecursive = function _resolveFeaturesRecursive(edition) {
      if (!this._needsRecursiveFeatureResolution) return this;
      this._needsRecursiveFeatureResolution = false;
      edition = this._edition || edition;
      ReflectionObject.prototype._resolveFeaturesRecursive.call(this, edition);
      this.nestedArray.forEach((nested) => {
        nested._resolveFeaturesRecursive(edition);
      });
      return this;
    };
    Namespace.prototype.lookup = function lookup(path, filterTypes, parentAlreadyChecked) {
      if (typeof filterTypes === "boolean") {
        parentAlreadyChecked = filterTypes;
        filterTypes = void 0;
      } else if (filterTypes && !Array.isArray(filterTypes))
        filterTypes = [filterTypes];
      if (util.isString(path) && path.length) {
        if (path === ".")
          return this.root;
        path = path.split(".");
      } else if (!path.length)
        return this;
      var flatPath = path.join(".");
      if (path[0] === "")
        return this.root.lookup(path.slice(1), filterTypes);
      var found = this._lookupImpl(path, flatPath);
      if (found && (!filterTypes || filterTypes.indexOf(found.constructor) > -1)) {
        return found;
      }
      found = this.root._fullyQualifiedObjects && this.root._fullyQualifiedObjects["." + flatPath];
      if (found && (!filterTypes || filterTypes.indexOf(found.constructor) > -1)) {
        return found;
      }
      if (parentAlreadyChecked)
        return null;
      var current = this;
      while (current.parent) {
        found = current.parent._lookupImpl(path, flatPath);
        if (found && (!filterTypes || filterTypes.indexOf(found.constructor) > -1)) {
          return found;
        }
        current = current.parent;
      }
      return null;
    };
    Namespace.prototype._lookupImpl = function lookup(path, flatPath) {
      if (Object.prototype.hasOwnProperty.call(this._lookupCache, flatPath)) {
        return this._lookupCache[flatPath];
      }
      var found = this.get(path[0]);
      var exact = null;
      if (found) {
        if (path.length === 1) {
          exact = found;
        } else if (found instanceof Namespace) {
          path = path.slice(1);
          exact = found._lookupImpl(path, path.join("."));
        }
      } else {
        for (var i = 0; i < this.nestedArray.length; ++i)
          if (this._nestedArray[i] instanceof Namespace && (found = this._nestedArray[i]._lookupImpl(path, flatPath))) {
            exact = found;
            break;
          }
      }
      this._lookupCache[flatPath] = exact;
      return exact;
    };
    Namespace.prototype.lookupType = function lookupType(path) {
      var found = this.lookup(path, [Type]);
      if (!found)
        throw Error("no such type: " + path);
      return found;
    };
    Namespace.prototype.lookupEnum = function lookupEnum(path) {
      var found = this.lookup(path, [Enum]);
      if (!found)
        throw Error("no such Enum '" + path + "' in " + this);
      return found;
    };
    Namespace.prototype.lookupTypeOrEnum = function lookupTypeOrEnum(path) {
      var found = this.lookup(path, [Type, Enum]);
      if (!found)
        throw Error("no such Type or Enum '" + path + "' in " + this);
      return found;
    };
    Namespace.prototype.lookupService = function lookupService(path) {
      var found = this.lookup(path, [Service]);
      if (!found)
        throw Error("no such Service '" + path + "' in " + this);
      return found;
    };
    Namespace._configure = function(Type_, Service_, Enum_) {
      Type = Type_;
      Service = Service_;
      Enum = Enum_;
    };
  }
});

// node_modules/protobufjs/src/mapfield.js
var require_mapfield = __commonJS({
  "node_modules/protobufjs/src/mapfield.js"(exports, module) {
    "use strict";
    module.exports = MapField;
    var Field = require_field();
    MapField.prototype = Object.create(Field.prototype, {
      constructor: {
        value: MapField,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    MapField.className = "MapField";
    var types = require_types();
    var util = require_util();
    function MapField(name, id, keyType, type, options, comment) {
      Field.call(this, name, id, type, void 0, void 0, options, comment);
      if (!util.isString(keyType))
        throw TypeError("keyType must be a string");
      this.keyType = keyType;
      this.resolvedKeyType = null;
      this.map = true;
    }
    MapField.fromJSON = function fromJSON(name, json) {
      var field = new MapField(name, json.id, json.keyType, json.type, json.options, json.comment);
      if (json.protoName)
        field.protoName = json.protoName;
      if (json.jsonName !== void 0)
        field.jsonName = json.jsonName;
      else if (json.options && json.options.json_name !== void 0)
        field.jsonName = json.options.json_name;
      return field;
    };
    MapField.prototype.toJSON = function toJSON(toJSONOptions) {
      var keepComments = toJSONOptions ? Boolean(toJSONOptions.keepComments) : false;
      return util.toObject([
        "keyType",
        this.keyType,
        "type",
        this.type,
        "id",
        this.id,
        "extend",
        this.extend,
        "protoName",
        this.protoName !== this.name ? this.protoName : void 0,
        "jsonName",
        this.jsonName !== util.jsonName(this.protoName || this.name) ? this.jsonName : void 0,
        "options",
        this.options,
        "comment",
        keepComments ? this.comment : void 0
      ]);
    };
    MapField.prototype.resolve = function resolve() {
      if (this.resolved)
        return this;
      if (types.mapKey[this.keyType] === void 0)
        throw Error("invalid key type: " + this.keyType);
      return Field.prototype.resolve.call(this);
    };
    MapField.d = function decorateMapField(fieldId, fieldKeyType, fieldValueType) {
      if (typeof fieldValueType === "function")
        fieldValueType = util.decorateType(fieldValueType).name;
      else if (fieldValueType && typeof fieldValueType === "object")
        fieldValueType = util.decorateEnum(fieldValueType).name;
      return function mapFieldDecorator(prototype, fieldName) {
        util.decorateType(prototype.constructor).add(new MapField(fieldName, fieldId, fieldKeyType, fieldValueType));
      };
    };
  }
});

// node_modules/protobufjs/src/method.js
var require_method = __commonJS({
  "node_modules/protobufjs/src/method.js"(exports, module) {
    "use strict";
    module.exports = Method;
    var ReflectionObject = require_object();
    Method.prototype = Object.create(ReflectionObject.prototype, {
      constructor: {
        value: Method,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    Method.className = "Method";
    var util = require_util();
    function Method(name, type, requestType, responseType, requestStream, responseStream, options, comment, parsedOptions) {
      if (util.isObject(requestStream)) {
        options = requestStream;
        requestStream = responseStream = void 0;
      } else if (util.isObject(responseStream)) {
        options = responseStream;
        responseStream = void 0;
      }
      if (!(type === void 0 || util.isString(type)))
        throw TypeError("type must be a string");
      if (!util.isString(requestType))
        throw TypeError("requestType must be a string");
      if (!util.isString(responseType))
        throw TypeError("responseType must be a string");
      ReflectionObject.call(this, name, options);
      this.type = type || "rpc";
      this.requestType = requestType;
      this.requestStream = requestStream ? true : void 0;
      this.responseType = responseType;
      this.responseStream = responseStream ? true : void 0;
      this.path = "/" + this.name;
      this.resolvedRequestType = null;
      this.resolvedResponseType = null;
      this.comment = comment;
      this.parsedOptions = parsedOptions;
    }
    Method.fromJSON = function fromJSON(name, json) {
      return new Method(name, json.type, json.requestType, json.responseType, json.requestStream, json.responseStream, json.options, json.comment, json.parsedOptions);
    };
    Method.prototype.toJSON = function toJSON(toJSONOptions) {
      var keepComments = toJSONOptions ? Boolean(toJSONOptions.keepComments) : false;
      return util.toObject([
        "type",
        this.type !== "rpc" && /* istanbul ignore next */
        this.type || void 0,
        "requestType",
        this.requestType,
        "requestStream",
        this.requestStream,
        "responseType",
        this.responseType,
        "responseStream",
        this.responseStream,
        "options",
        this.options,
        "comment",
        keepComments ? this.comment : void 0,
        "parsedOptions",
        this.parsedOptions
      ]);
    };
    Method.prototype.resolve = function resolve() {
      if (this.resolved)
        return this;
      if (this.parent) {
        var serviceName = this.parent.fullName;
        if (serviceName.charAt(0) === ".")
          serviceName = serviceName.substring(1);
        this.path = "/" + serviceName + "/" + this.name;
      } else
        this.path = "/" + this.name;
      this.resolvedRequestType = this.parent.lookupType(this.requestType);
      this.resolvedResponseType = this.parent.lookupType(this.responseType);
      return ReflectionObject.prototype.resolve.call(this);
    };
  }
});

// node_modules/protobufjs/src/service.js
var require_service2 = __commonJS({
  "node_modules/protobufjs/src/service.js"(exports, module) {
    "use strict";
    module.exports = Service;
    var Namespace = require_namespace();
    Service.prototype = Object.create(Namespace.prototype, {
      constructor: {
        value: Service,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    Service.className = "Service";
    var Method = require_method();
    var util = require_util();
    var rpc = require_rpc();
    function Service(name, options) {
      Namespace.call(this, name, options);
      this.methods = {};
      this._methodsArray = null;
    }
    Service.fromJSON = function fromJSON(name, json, depth) {
      if (depth === void 0)
        depth = 0;
      if (depth > util.recursionLimit)
        throw Error("max depth exceeded");
      var service = new Service(name, json.options);
      if (json.methods)
        for (var names = Object.keys(json.methods), i = 0; i < names.length; ++i)
          service.add(Method.fromJSON(names[i], json.methods[names[i]]));
      if (json.nested)
        service.addJSON(json.nested, depth);
      if (json.edition)
        service._edition = json.edition;
      service.comment = json.comment;
      service._defaultEdition = "proto3";
      return service;
    };
    Service.prototype.toJSON = function toJSON(toJSONOptions) {
      var inherited = Namespace.prototype.toJSON.call(this, toJSONOptions);
      var keepComments = toJSONOptions ? Boolean(toJSONOptions.keepComments) : false;
      return util.toObject([
        "edition",
        this._editionToJSON(),
        "options",
        inherited && inherited.options || void 0,
        "methods",
        Namespace.arrayToJSON(this.methodsArray, toJSONOptions) || /* istanbul ignore next */
        {},
        "nested",
        inherited && inherited.nested || void 0,
        "comment",
        keepComments ? this.comment : void 0
      ]);
    };
    Object.defineProperty(Service.prototype, "methodsArray", {
      get: function() {
        return this._methodsArray || (this._methodsArray = util.toArray(this.methods));
      }
    });
    function clearCache(service) {
      service._methodsArray = null;
      return service;
    }
    Service.prototype.get = function get(name) {
      return Object.prototype.hasOwnProperty.call(this.methods, name) ? this.methods[name] : Namespace.prototype.get.call(this, name);
    };
    Service.prototype.resolveAll = function resolveAll() {
      if (!this._needsRecursiveResolve) return this;
      Namespace.prototype.resolve.call(this);
      var methods = this.methodsArray;
      for (var i = 0; i < methods.length; ++i)
        methods[i].resolve();
      return this;
    };
    Service.prototype._resolveFeaturesRecursive = function _resolveFeaturesRecursive(edition) {
      if (!this._needsRecursiveFeatureResolution) return this;
      edition = this._edition || edition;
      Namespace.prototype._resolveFeaturesRecursive.call(this, edition);
      this.methodsArray.forEach((method) => {
        method._resolveFeaturesRecursive(edition);
      });
      return this;
    };
    Service.prototype.add = function add(object) {
      if (this.get(object.name))
        throw Error("duplicate name '" + object.name + "' in " + this);
      if (object instanceof Method) {
        if (object.name === "__proto__")
          return this;
        this.methods[object.name] = object;
        object.parent = this;
        return clearCache(this);
      }
      return Namespace.prototype.add.call(this, object);
    };
    Service.prototype.remove = function remove(object) {
      if (object instanceof Method) {
        if (this.methods[object.name] !== object)
          throw Error(object + " is not a member of " + this);
        delete this.methods[object.name];
        object.parent = null;
        return clearCache(this);
      }
      return Namespace.prototype.remove.call(this, object);
    };
    Service.prototype.create = function create(rpcImpl, requestDelimited, responseDelimited) {
      var rpcService = new rpc.Service(rpcImpl, requestDelimited, responseDelimited);
      for (var i = 0, method; i < /* initializes */
      this.methodsArray.length; ++i) {
        var methodName = util.lcFirst((method = this._methodsArray[i]).resolve().name).replace(/[^$\w_]/g, "");
        rpcService[methodName] = /* @__PURE__ */ (function(method2, requestType, responseType) {
          return function rpcMethod(request, callback) {
            return rpc.Service.prototype.rpcCall.call(this, method2, requestType, responseType, request, callback);
          };
        })(method, method.resolvedRequestType.ctor, method.resolvedResponseType.ctor);
      }
      return rpcService;
    };
  }
});

// node_modules/protobufjs/src/message.js
var require_message = __commonJS({
  "node_modules/protobufjs/src/message.js"(exports, module) {
    "use strict";
    module.exports = Message;
    var util = require_minimal();
    function Message(properties) {
      if (properties) {
        for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
          if (properties[keys[i]] != null && keys[i] !== "__proto__")
            this[keys[i]] = properties[keys[i]];
      }
    }
    Message.create = function create(properties) {
      return this.$type.create(properties);
    };
    Message.encode = function encode(message, writer) {
      return this.$type.encode(message, writer);
    };
    Message.encodeDelimited = function encodeDelimited(message, writer) {
      return this.$type.encodeDelimited(message, writer);
    };
    Message.decode = function decode(reader) {
      return this.$type.decode(reader);
    };
    Message.decodeDelimited = function decodeDelimited(reader) {
      return this.$type.decodeDelimited(reader);
    };
    Message.verify = function verify(message) {
      return this.$type.verify(message);
    };
    Message.fromObject = function fromObject(object) {
      return this.$type.fromObject(object);
    };
    Message.toObject = function toObject(message, options) {
      return this.$type.toObject(message, options);
    };
    Message.prototype.toJSON = function toJSON() {
      return this.$type.toObject(this, util.toJSONOptions);
    };
  }
});

// node_modules/protobufjs/src/decoder.js
var require_decoder = __commonJS({
  "node_modules/protobufjs/src/decoder.js"(exports, module) {
    "use strict";
    module.exports = decoder;
    var Enum = require_enum();
    var types = require_types();
    var util = require_util();
    function missing(field) {
      return "missing required '" + field.name + "'";
    }
    function stringMethod(field) {
      return field._features.utf8_validation === "VERIFY" ? "stringVerify" : "string";
    }
    function genPreserveUnknown(gen, ref) {
      return gen("if(!r.discardUnknown){")('util.makeProp(m,"$unknowns",false);')("(m.$unknowns||(m.$unknowns=[])).push(%s)", ref)("}");
    }
    function decoder(mtype) {
      var hasMapField = false, needsValueVar = false, i = 0;
      for (; i < mtype.fieldsArray.length; ++i) {
        var pfield = mtype._fieldsArray[i];
        if (pfield.map)
          hasMapField = true;
        if (pfield.resolvedType instanceof Enum || !pfield.repeated && !pfield.map && !pfield.hasPresence)
          needsValueVar = true;
      }
      var gen = util.codegen(["r", "l", "z", "q", "g"])("if(!(r instanceof Reader))")("r=Reader.create(r)")("if(q===undefined)q=0")("if(q>Reader.recursionLimit)")('throw Error("max depth exceeded")')("var c,m" + (hasMapField ? ",k,v" : needsValueVar ? ",v" : ""))("if(l===undefined)")("c=r.len")("else{")("c=r.pos+l")("if(c>r.len)")('throw RangeError("index out of range")')("l=r.len")("r.len=c")("}")("m=g||new C")("while(r.pos<c){")("var s=r.pos")("var t=r.tag()")("if(t===z){")("z=undefined")("break")("}");
      if (mtype.fieldsArray.length) gen("var u=t&7")("switch(t>>>=3){");
      for (i = 0; i < /* initializes */
      mtype.fieldsArray.length; ++i) {
        var field = mtype._fieldsArray[i].resolve(), type = field.resolvedType instanceof Enum ? "int32" : field.type, ref = "m" + util.safeProp(field.name), closed = field.resolvedType instanceof Enum && field.resolvedType._features.enum_type === "CLOSED";
        if (field.map) {
          gen("case %i:{", field.id)("if(u!==2)")("break");
          if (!closed) gen("if(%s===util.emptyObject)", ref)("%s={}", ref);
          gen("var c2=r.size()+r.pos")("if(c2>r.len)")('throw RangeError("index out of range")')("r.len=c2");
          if (types.defaults[field.keyType] !== void 0) gen("k=%j", types.defaults[field.keyType]);
          else gen("k=null");
          if (types.long[type] !== void 0) gen("v=util.Long?util.Long.fromNumber(0,%j):0", type === "uint64" || type === "fixed64");
          else if (types.defaults[type] !== void 0) gen("v=%j", types.defaults[type]);
          else gen("v=null");
          gen("while(r.pos<c2){")("var t2=r.tag()")("u=t2&7")("switch(t2>>>=3){")("case 1:")("if(u!==%i)", types.mapKey[field.keyType])("break")("k=r.%s()", field.keyType === "string" ? stringMethod(field) : field.keyType)("continue")("case 2:")("if(u!==%i)", types.basic[type] === void 0 ? 2 : types.basic[type])("break");
          if (types.basic[type] === void 0) gen("v=types[%i].decode(r,r.size(),undefined,q+1,v)", i);
          else gen("v=r.%s()", type === "string" ? stringMethod(field) : type);
          gen("continue")("}")("r.skipType(u,q,t2)")("}");
          gen("if(r.pos!==c2)")('throw RangeError("index out of range")')("r.len=c");
          if (closed) {
            gen("if(types[%i].valuesById[v]===undefined){", i);
            genPreserveUnknown(gen, "r.raw(s,r.pos)")("continue")("}")("if(%s===util.emptyObject)", ref)("%s={}", ref);
          }
          var val = types.basic[type] === void 0 ? "v||new types[" + i + "].ctor" : "v";
          if (types.long[field.keyType] !== void 0) gen('%s[typeof k==="object"?util.longToHash(k):k]=%s', ref, val);
          else {
            if (field.keyType === "string") gen('if(k==="__proto__")')("util.makeProp(%s,k)", ref);
            gen("%s[k]=%s", ref, val);
          }
        } else if (field.repeated) {
          gen("case %i:", field.id)("{");
          if (types.packed[type] !== void 0) {
            gen("if(u===2){");
            if (closed) {
              gen("var c2=r.size()+r.pos")("if(c2>r.len)")('throw RangeError("index out of range")')("r.len=c2")("while(r.pos<c2){")("s=r.pos")("v=r.%s()", type)("if(types[%i].valuesById[v]!==undefined){", i)("if(!(%s&&%s.length))", ref, ref)("%s=[]", ref)("%s.push(v)", ref)("}else");
              genPreserveUnknown(gen, "util.rawField(" + field.id + ",0,r.raw(s,r.pos))")("}");
              gen("if(r.pos!==c2)")('throw RangeError("index out of range")')("r.len=c");
            } else gen("if(!(%s&&%s.length))", ref, ref)("%s=[]", ref)("r.%ss(%s)", type, ref);
            gen("continue")("}");
          }
          gen("if(u!==%i)", types.basic[type] === void 0 ? field.delimited ? 3 : 2 : types.basic[type])("break");
          if (!closed) gen("if(!(%s&&%s.length))", ref, ref)("%s=[]", ref);
          if (types.basic[type] === void 0) {
            if (field.delimited) gen("%s.push(types[%i].decode(r,undefined,%i,q+1))", ref, i, field.id * 8 + 4);
            else gen("%s.push(types[%i].decode(r,r.size(),undefined,q+1))", ref, i);
          } else if (closed) {
            gen("v=r.%s()", type)("if(types[%i].valuesById[v]!==undefined){", i)("if(!(%s&&%s.length))", ref, ref)("%s=[]", ref)("%s.push(v)", ref)("}else");
            genPreserveUnknown(gen, "r.raw(s,r.pos)");
          } else gen("%s.push(r.%s())", ref, type === "string" ? stringMethod(field) : type);
        } else if (types.basic[type] === void 0) {
          gen("case %i:{", field.id)("if(u!==%i)", field.delimited ? 3 : 2)("break");
          if (field.delimited) gen("%s=types[%i].decode(r,undefined,%i,q+1,%s)", ref, i, field.id * 8 + 4, ref);
          else gen("%s=types[%i].decode(r,r.size(),undefined,q+1,%s)", ref, i, ref);
        } else if (field.hasPresence) {
          gen("case %i:{", field.id)("if(u!==%i)", types.basic[type])("break");
          if (closed) {
            gen("v=r.%s()", type)("if(types[%i].valuesById[v]!==undefined){", i)("%s=v", ref);
            if (field.partOf) gen("m%s=%j", util.safeProp(field.partOf.name), field.name);
            gen("}else");
            genPreserveUnknown(gen, "r.raw(s,r.pos)");
          } else gen("%s=r.%s()", ref, type === "string" ? stringMethod(field) : type);
        } else {
          gen("case %i:{", field.id)("if(u!==%i)", types.basic[type])("break");
          if (closed) {
            gen("v=r.%s()", type)("if(types[%i].valuesById[v]!==undefined){", i)("if(v!==%j)", field.typeDefault)("%s=v", ref)("else")("delete %s", ref)("}else{");
            genPreserveUnknown(gen, "r.raw(s,r.pos)")("}");
          } else {
            if (field.resolvedType instanceof Enum && field.typeDefault !== 0) gen("if((v=r.%s())!==%j)", type, field.typeDefault);
            else if (type === "string") gen("if((v=r.%s()).length)", stringMethod(field));
            else if (type === "bytes") gen("if((v=r.%s()).length)", type);
            else if (types.long[type] !== void 0) gen('if(typeof(v=r.%s())==="object"?v.low||v.high:v!==0)', type);
            else if (type === "double" || type === "float") gen("if(!Object.is(v=r.%s(),0))", type);
            else gen("if(v=r.%s())", type);
            gen("%s=v", ref)("else")("delete %s", ref);
          }
        }
        if (field.partOf && !closed) gen("m%s=%j", util.safeProp(field.partOf.name), field.name);
        gen("continue")("}");
      }
      if (i) gen("}");
      gen("r.skipType(%s,q,t)", i ? "u" : "t&7");
      genPreserveUnknown(gen, "r.raw(s,r.pos)")("}")("if(l!==undefined){")("if(r.pos!==c)")('throw RangeError("index out of range")')("r.len=l")("}")("if(z!==undefined)")('throw Error("missing end group")');
      for (i = 0; i < mtype._fieldsArray.length; ++i) {
        var rfield = mtype._fieldsArray[i];
        if (rfield.required) gen("if(!Object.hasOwnProperty.call(m,%j))", rfield.name)("throw util.ProtocolError(%j,{instance:m})", missing(rfield));
      }
      return gen("return m");
    }
  }
});

// node_modules/protobufjs/src/verifier.js
var require_verifier = __commonJS({
  "node_modules/protobufjs/src/verifier.js"(exports, module) {
    "use strict";
    module.exports = verifier;
    var Enum = require_enum();
    var util = require_util();
    function invalid(field, expected) {
      return field.name + ": " + expected + (field.repeated && expected !== "array" ? "[]" : field.map && expected !== "object" ? "{k:" + field.keyType + "}" : "") + " expected";
    }
    function genVerifyValue(gen, field, fieldIndex, ref) {
      var resolvedType = field.resolvedType;
      if (resolvedType) {
        if (resolvedType instanceof Enum) {
          if (resolvedType._features.enum_type === "CLOSED") {
            gen("switch(%s){", ref)("default:")("return%j", invalid(field, "enum value"));
            for (var keys = Object.keys(resolvedType.values), j = 0; j < keys.length; ++j) gen("case %i:", resolvedType.values[keys[j]]);
            gen("break")("}");
          } else gen('if(typeof %s!=="number"||(%s|0)!==%s)', ref, ref, ref)("return%j", invalid(field, "enum value"));
        } else {
          gen("{")("var e=types[%i].verify(%s,q+1);", fieldIndex, ref)("if(e)")("return%j+e", field.name + ".")("}");
        }
      } else {
        switch (field.type) {
          case "int32":
          case "uint32":
          case "sint32":
          case "fixed32":
          case "sfixed32":
            gen("if(!util.isInteger(%s))", ref)("return%j", invalid(field, "integer"));
            break;
          case "int64":
          case "uint64":
          case "sint64":
          case "fixed64":
          case "sfixed64":
            gen("if(!util.isInteger(%s)&&!(%s&&util.isInteger(%s.low)&&util.isInteger(%s.high)))", ref, ref, ref, ref)("return%j", invalid(field, "integer|Long"));
            break;
          case "float":
          case "double":
            gen('if(typeof %s!=="number")', ref)("return%j", invalid(field, "number"));
            break;
          case "bool":
            gen('if(typeof %s!=="boolean")', ref)("return%j", invalid(field, "boolean"));
            break;
          case "string":
            gen("if(!util.isString(%s))", ref)("return%j", invalid(field, "string"));
            break;
          case "bytes":
            gen('if(!(%s&&typeof %s.length==="number"||util.isString(%s)))', ref, ref, ref)("return%j", invalid(field, "buffer"));
            break;
        }
      }
      return gen;
    }
    function genVerifyKey(gen, field, ref) {
      switch (field.keyType) {
        case "int32":
        case "uint32":
        case "sint32":
        case "fixed32":
        case "sfixed32":
          gen("if(!util.key32Re.test(%s))", ref)("return%j", invalid(field, "integer key"));
          break;
        case "int64":
        case "uint64":
        case "sint64":
        case "fixed64":
        case "sfixed64":
          gen("if(!util.key64Re.test(%s))", ref)("return%j", invalid(field, "integer|Long key"));
          break;
        case "bool":
          gen("if(!util.key2Re.test(%s))", ref)("return%j", invalid(field, "boolean key"));
          break;
      }
      return gen;
    }
    function verifier(mtype) {
      var gen = util.codegen(["m", "q"])('if(typeof m!=="object"||m===null)')("return%j", "object expected")("if(q===undefined)q=0")("if(q>util.recursionLimit)")("return%j", "max depth exceeded");
      var oneofs = mtype.oneofsArray, seenFirstField = {};
      if (oneofs.length) gen("var p={}");
      for (var i = 0; i < /* initializes */
      mtype.fieldsArray.length; ++i) {
        var field = mtype._fieldsArray[i].resolve(), ref = "m" + util.safeProp(field.name);
        if (field.optional) gen("if(%s!=null&&Object.hasOwnProperty.call(m,%j)){", ref, field.name);
        if (field.map) {
          gen("if(!util.isObject(%s))", ref)("return%j", invalid(field, "object"))("var k=Object.keys(%s)", ref)("for(var i=0;i<k.length;++i){");
          genVerifyKey(gen, field, "k[i]");
          genVerifyValue(gen, field, i, ref + "[k[i]]")("}");
        } else if (field.repeated) {
          gen("if(!Array.isArray(%s))", ref)("return%j", invalid(field, "array"))("for(var i=0;i<%s.length;++i){", ref);
          genVerifyValue(gen, field, i, ref + "[i]")("}");
        } else {
          if (field.partOf) {
            var oneofProp = util.safeProp(field.partOf.name);
            if (seenFirstField[field.partOf.name] === 1) gen("if(p%s===1)", oneofProp)("return%j", field.partOf.name + ": multiple values");
            seenFirstField[field.partOf.name] = 1;
            gen("p%s=1", oneofProp);
          }
          genVerifyValue(gen, field, i, ref);
        }
        if (field.optional) gen("}");
      }
      return gen("return null");
    }
  }
});

// node_modules/protobufjs/src/converter.js
var require_converter = __commonJS({
  "node_modules/protobufjs/src/converter.js"(exports) {
    "use strict";
    var converter = exports;
    var Enum = require_enum();
    var types = require_types();
    var util = require_util();
    function genValuePartial_fromObject(gen, field, fieldIndex, prop, dstProp) {
      if (field.resolvedType) {
        if (field.resolvedType instanceof Enum) {
          var dst = dstProp ? "m" + dstProp + "[m" + dstProp + ".length]" : "m" + prop;
          gen("switch(d%s){", prop);
          for (var values = field.resolvedType.values, keys = Object.keys(values), i = 0; i < keys.length; ++i) {
            gen("case%j:", keys[i])("case %i:", values[keys[i]])("%s=%j", dst, values[keys[i]])("break");
          }
          gen("default:");
          if (field.resolvedType._features.enum_type !== "CLOSED") {
            gen('if(typeof d%s==="number"&&(d%s|0)===d%s)', prop, prop, prop)("%s=d%s", dst, prop);
          }
          gen("}");
        } else gen("if(!util.isObject(d%s))", prop)("throw TypeError(%j)", field.fullName + ": object expected")("m%s=types[%i].fromObject(d%s,q+1)", prop, fieldIndex, prop);
      } else {
        var isUnsigned = false;
        switch (field.type) {
          case "double":
          case "float":
            gen("m%s=Number(d%s)", prop, prop);
            break;
          case "uint32":
          case "fixed32":
            gen("m%s=d%s>>>0", prop, prop);
            break;
          case "int32":
          case "sint32":
          case "sfixed32":
            gen("m%s=d%s|0", prop, prop);
            break;
          case "uint64":
          case "fixed64":
            isUnsigned = true;
          // eslint-disable-next-line no-fallthrough
          case "int64":
          case "sint64":
          case "sfixed64":
            gen("if(util.Long)")("m%s=util.Long.fromValue(d%s,%j)", prop, prop, isUnsigned)('else if(typeof d%s==="string")', prop)("m%s=parseInt(d%s,10)", prop, prop)('else if(typeof d%s==="number")', prop)("m%s=d%s", prop, prop)('else if(typeof d%s==="object")', prop)("m%s=new util.LongBits(d%s.low>>>0,d%s.high>>>0).toNumber(%s)", prop, prop, prop, isUnsigned ? "true" : "");
            break;
          case "bytes":
            gen('if(typeof d%s==="string")', prop)("util.base64.decode(d%s,m%s=util.newBuffer(util.base64.length(d%s)),0)", prop, prop, prop)("else if(d%s.length>=0)", prop)("m%s=d%s", prop, prop);
            break;
          case "string":
            gen("m%s=String(d%s)", prop, prop);
            break;
          case "bool":
            gen("m%s=Boolean(d%s)", prop, prop);
            break;
        }
      }
      return gen;
    }
    converter.fromObject = function fromObject(mtype) {
      var fields = mtype.fieldsArray;
      var gen = util.codegen(["d", "q"])("if(d instanceof C)")("return d")("if(!util.isObject(d))")("throw TypeError(%j)", mtype.fullName + ": object expected")("if(q===undefined)q=0")("if(q>util.recursionLimit)")('throw Error("max depth exceeded")');
      if (!fields.length) return gen("return new C");
      gen("var m=new C");
      for (var i = 0; i < fields.length; ++i) {
        var field = fields[i].resolve(), prop = util.safeProp(field.name), implicitPresence = !field.hasPresence && !field.repeated && !field.map && (field.resolvedType instanceof Enum || types.basic[field.type] !== void 0);
        if (field.map) {
          gen("if(d%s){", prop)("if(!util.isObject(d%s))", prop)("throw TypeError(%j)", field.fullName + ": object expected")("m%s={}", prop)("for(var ks=Object.keys(d%s),i=0;i<ks.length;++i){", prop);
          gen('if(ks[i]==="__proto__")')("util.makeProp(m%s,ks[i])", prop);
          genValuePartial_fromObject(
            gen,
            field,
            /* not sorted */
            i,
            prop + "[ks[i]]"
          )("}")("}");
        } else if (field.repeated) {
          gen("if(d%s){", prop)("if(!Array.isArray(d%s))", prop)("throw TypeError(%j)", field.fullName + ": array expected");
          if (field.resolvedType instanceof Enum) gen("m%s=[]", prop);
          else gen("m%s=Array(d%s.length)", prop, prop);
          gen("for(var i=0;i<d%s.length;++i){", prop);
          genValuePartial_fromObject(
            gen,
            field,
            /* not sorted */
            i,
            prop + "[i]",
            field.resolvedType instanceof Enum ? prop : void 0
          )("}")("}");
        } else {
          if (!(field.resolvedType instanceof Enum)) gen("if(d%s!=null){", prop);
          if (implicitPresence) {
            if (field.resolvedType instanceof Enum) gen('if(d%s!==%j&&(typeof d%s!=="string"||types[%i].values[d%s]!==%j)){', prop, field.typeDefault, prop, i, prop, field.typeDefault);
            else if (field.type === "string") gen('if(typeof d%s!=="string"||d%s.length){', prop, prop);
            else if (field.type === "bytes") gen("if(d%s.length){", prop);
            else if (field.type === "bool") gen("if(d%s){", prop);
            else if (field.type === "double" || field.type === "float") gen("if(!Object.is(Number(d%s),0)){", prop);
            else if (types.long[field.type] !== void 0) gen('if(typeof d%s==="object"?d%s.low||d%s.high:Number(d%s)!==0){', prop, prop, prop, prop);
            else gen("if(Number(d%s)!==0){", prop);
          }
          genValuePartial_fromObject(
            gen,
            field,
            /* not sorted */
            i,
            prop
          );
          if (implicitPresence) gen("}");
          if (!(field.resolvedType instanceof Enum)) gen("}");
        }
      }
      return gen("return m");
    };
    function genValuePartial_toObject(gen, field, fieldIndex, dstProp, srcProp) {
      if (!srcProp)
        srcProp = dstProp;
      if (field.resolvedType) {
        if (field.resolvedType instanceof Enum) gen("d%s=o.enums===String?(types[%i].values[m%s]===undefined?m%s:types[%i].values[m%s]):m%s", dstProp, fieldIndex, srcProp, srcProp, fieldIndex, srcProp, srcProp);
        else gen("d%s=types[%i].toObject(m%s,o,q+1)", dstProp, fieldIndex, srcProp);
      } else {
        var isUnsigned = false;
        switch (field.type) {
          case "double":
          case "float":
            gen("d%s=o.json&&!isFinite(m%s)?String(m%s):m%s", dstProp, srcProp, srcProp, srcProp);
            break;
          case "uint64":
          case "fixed64":
            isUnsigned = true;
          // eslint-disable-next-line no-fallthrough
          case "int64":
          case "sint64":
          case "sfixed64":
            gen('if(typeof BigInt!=="undefined"&&o.longs===BigInt)')('d%s=typeof m%s==="number"?BigInt(m%s):util.Long.fromBits(m%s.low>>>0,m%s.high>>>0,%j).toBigInt()', dstProp, srcProp, srcProp, srcProp, srcProp, isUnsigned)('else if(typeof m%s==="number")', srcProp)("d%s=o.longs===String?String(m%s):m%s", dstProp, srcProp, srcProp)("else")("d%s=o.longs===String?util.Long.prototype.toString.call(m%s):o.longs===Number?new util.LongBits(m%s.low>>>0,m%s.high>>>0).toNumber(%s):m%s", dstProp, srcProp, srcProp, srcProp, isUnsigned ? "true" : "", srcProp);
            break;
          case "bytes":
            gen("d%s=o.bytes===String?util.base64.encode(m%s,0,m%s.length):o.bytes===Array?Array.prototype.slice.call(m%s):m%s", dstProp, srcProp, srcProp, srcProp, srcProp);
            break;
          default:
            gen("d%s=m%s", dstProp, srcProp);
            break;
        }
      }
      return gen;
    }
    converter.toObject = function toObject(mtype) {
      var fields = mtype.fieldsArray.slice().sort(util.compareFieldsById);
      if (!fields.length)
        return util.codegen()("return {}");
      var gen = util.codegen(["m", "o", "q"])("if(!o)")("o={}")("if(q===undefined)q=0")("if(q>util.recursionLimit)")('throw Error("max depth exceeded")')("var d={}");
      var repeatedFields = [], mapFields = [], normalFields = [], i = 0;
      for (; i < fields.length; ++i)
        if (!fields[i].partOf)
          (fields[i].resolve().repeated ? repeatedFields : fields[i].map ? mapFields : normalFields).push(fields[i]);
      if (repeatedFields.length) {
        gen("if(o.arrays||o.defaults){");
        for (i = 0; i < repeatedFields.length; ++i) gen("d%s=[]", util.safeProp(repeatedFields[i].name));
        gen("}");
      }
      if (mapFields.length) {
        gen("if(o.objects||o.defaults){");
        for (i = 0; i < mapFields.length; ++i) gen("d%s={}", util.safeProp(mapFields[i].name));
        gen("}");
      }
      if (normalFields.length) {
        gen("if(o.defaults){");
        for (i = 0; i < normalFields.length; ++i) {
          var field = normalFields[i], prop = util.safeProp(field.name);
          if (field.resolvedType instanceof Enum) gen("d%s=o.enums===String?%j:%j", prop, field.resolvedType.valuesById[field.typeDefault], field.typeDefault);
          else if (field.long) gen("if(util.Long){")("var n=new util.Long(%i,%i,%j)", field.typeDefault.low, field.typeDefault.high, field.typeDefault.unsigned)('d%s=o.longs===String?n.toString():o.longs===Number?n.toNumber():typeof BigInt!=="undefined"&&o.longs===BigInt?n.toBigInt():n', prop)("}else")('d%s=o.longs===String?%j:typeof BigInt!=="undefined"&&o.longs===BigInt?BigInt(%j):%i', prop, field.typeDefault.toString(), field.typeDefault.toString(), field.typeDefault.toNumber());
          else if (field.bytes) {
            var arrayDefault = Array.prototype.slice.call(field.typeDefault);
            gen("if(o.bytes===String)d%s=%j", prop, util.base64.encode(field.typeDefault, 0, field.typeDefault.length))("else{")("d%s=%j", prop, arrayDefault)("if(o.bytes!==Array)d%s=util.newBuffer(d%s)", prop, prop)("}");
          } else if ((field.type === "double" || field.type === "float") && typeof field.typeDefault === "number" && (!isFinite(field.typeDefault) || Object.is(field.typeDefault, -0))) gen("d%s=%f", prop, field.typeDefault)("if(o.json&&!isFinite(d%s))d%s=String(d%s)", prop, prop, prop);
          else gen("d%s=%j", prop, field.typeDefault);
        }
        gen("}");
      }
      var hasKs2 = false;
      for (i = 0; i < fields.length; ++i) {
        var field = fields[i], index = mtype._fieldsArray.indexOf(field), prop = util.safeProp(field.name);
        if (field.map) {
          if (!hasKs2) {
            hasKs2 = true;
            gen("var ks2");
          }
          gen("if(m%s&&(ks2=Object.keys(m%s)).length){", prop, prop)("d%s={}", prop);
          var longKey = types.long[field.keyType] !== void 0, srcProp = prop + "[ks2[j]]";
          gen("for(var j=0;j<ks2.length;++j){");
          if (longKey) gen("var k2=util.longFromKey(ks2[j],%j).toString()", field.keyType === "uint64" || field.keyType === "fixed64");
          gen('if(ks2[j]==="__proto__")')("util.makeProp(d%s,ks2[j])", prop);
          genValuePartial_toObject(
            gen,
            field,
            /* sorted */
            index,
            longKey ? prop + "[k2]" : srcProp,
            srcProp
          )("}");
        } else if (field.repeated) {
          gen("if(m%s&&m%s.length){", prop, prop)("d%s=Array(m%s.length)", prop, prop)("for(var j=0;j<m%s.length;++j){", prop);
          genValuePartial_toObject(
            gen,
            field,
            /* sorted */
            index,
            prop + "[j]"
          )("}");
        } else {
          gen("if(m%s!=null&&Object.hasOwnProperty.call(m,%j)){", prop, field.name);
          genValuePartial_toObject(
            gen,
            field,
            /* sorted */
            index,
            prop
          );
          if (field.partOf && !field.partOf.isProto3Optional) gen("if(o.oneofs)")("d%s=%j", util.safeProp(field.partOf.name), field.name);
        }
        gen("}");
      }
      return gen("return d");
    };
  }
});

// node_modules/protobufjs/src/wrappers.js
var require_wrappers = __commonJS({
  "node_modules/protobufjs/src/wrappers.js"(exports) {
    "use strict";
    var wrappers = exports;
    var Message = require_message();
    var util = require_minimal();
    wrappers[".google.protobuf.Any"] = {
      fromObject: function(object, depth) {
        if (depth === void 0)
          depth = 0;
        if (depth > util.recursionLimit)
          throw Error("max depth exceeded");
        if (object && object["@type"]) {
          var name = object["@type"].substring(object["@type"].lastIndexOf("/") + 1);
          var type = this.lookup(name, [this.constructor]);
          if (type) {
            var type_url = object["@type"].charAt(0) === "." ? object["@type"].slice(1) : object["@type"];
            if (type_url.indexOf("/") === -1) {
              type_url = "/" + type_url;
            }
            return this.create({
              type_url,
              value: type.encode(type.fromObject(object, depth + 1)).finish()
            });
          }
        }
        return this.fromObject(object, depth);
      },
      toObject: function(message, options, depth) {
        if (depth === void 0)
          depth = 0;
        if (depth > util.recursionLimit)
          throw Error("max depth exceeded");
        var googleApi = "type.googleapis.com/";
        var prefix = "";
        var name = "";
        if (options && options.json && message.type_url && message.value) {
          name = message.type_url.substring(message.type_url.lastIndexOf("/") + 1);
          prefix = message.type_url.substring(0, message.type_url.lastIndexOf("/") + 1);
          var type = this.lookup(name, [this.constructor]);
          if (type)
            message = type.decode(message.value, void 0, void 0, depth + 1);
        }
        if (!(message instanceof this.ctor) && message instanceof Message) {
          var object = message.$type.toObject(message, options, depth + 1);
          var messageName = message.$type.fullName[0] === "." ? message.$type.fullName.slice(1) : message.$type.fullName;
          if (prefix === "") {
            prefix = googleApi;
          }
          name = prefix + messageName;
          object["@type"] = name;
          return object;
        }
        return this.toObject(message, options, depth);
      }
    };
  }
});

// node_modules/protobufjs/src/type.js
var require_type = __commonJS({
  "node_modules/protobufjs/src/type.js"(exports, module) {
    "use strict";
    module.exports = Type;
    var Namespace = require_namespace();
    Type.prototype = Object.create(Namespace.prototype, {
      constructor: {
        value: Type,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    Type.className = "Type";
    var Enum = require_enum();
    var OneOf = require_oneof();
    var Field = require_field();
    var MapField = require_mapfield();
    var Service = require_service2();
    var Message = require_message();
    var Reader = require_reader();
    var Writer = require_writer();
    var util = require_util();
    var encoder = require_encoder();
    var decoder = require_decoder();
    var verifier = require_verifier();
    var converter = require_converter();
    var wrappers = require_wrappers();
    function Type(name, options) {
      name = name.replace(/\W/g, "");
      Namespace.call(this, name, options);
      this.fields = {};
      this.oneofs = void 0;
      this.extensions = void 0;
      this.reserved = void 0;
      this.group = void 0;
      this.visibility = void 0;
      this._fieldsById = null;
      this._fieldsArray = null;
      this._oneofsArray = null;
      this._ctor = null;
      this._fieldsByJsonName = null;
    }
    Object.defineProperties(Type.prototype, {
      /**
       * Message fields by id.
       * @name Type#fieldsById
       * @type {Object.<number,Field>}
       * @readonly
       */
      fieldsById: {
        get: function() {
          if (this._fieldsById)
            return this._fieldsById;
          this._fieldsById = {};
          for (var names = Object.keys(this.fields), i = 0; i < names.length; ++i) {
            var field = this.fields[names[i]], id = field.id;
            if (this._fieldsById[id])
              throw Error("duplicate id " + id + " in " + this);
            this._fieldsById[id] = field;
          }
          return this._fieldsById;
        }
      },
      /**
       * Fields of this message as an array for iteration.
       * @name Type#fieldsArray
       * @type {Field[]}
       * @readonly
       */
      fieldsArray: {
        get: function() {
          return this._fieldsArray || (this._fieldsArray = util.toArray(this.fields));
        }
      },
      /**
       * Oneofs of this message as an array for iteration.
       * @name Type#oneofsArray
       * @type {OneOf[]}
       * @readonly
       */
      oneofsArray: {
        get: function() {
          return this._oneofsArray || (this._oneofsArray = util.toArray(this.oneofs));
        }
      },
      /**
       * The registered constructor, if any registered, otherwise a generic constructor.
       * Assigning a function replaces the internal constructor. If the function does not extend {@link Message} yet, its prototype will be setup accordingly and static methods will be populated. If it already extends {@link Message}, it will just replace the internal constructor.
       * When assigning manually, add the type to its parent namespace/root first if fields reference other reflected types, because constructor setup resolves field defaults.
       * @name Type#ctor
       * @type {Constructor<{}>}
       */
      ctor: {
        get: function() {
          return this._ctor || (this.ctor = Type.generateConstructor(this)());
        },
        set: function(ctor) {
          var prototype = ctor.prototype;
          if (!(prototype instanceof Message)) {
            ctor.prototype = new Message();
            Object.defineProperty(ctor.prototype, "constructor", {
              value: ctor,
              writable: true,
              enumerable: false,
              configurable: true
            });
            util.merge(ctor.prototype, prototype);
          }
          ctor.$type = ctor.prototype.$type = this;
          util.merge(ctor, Message, true);
          this._ctor = ctor;
          delete this.decode;
          delete this.fromObject;
          var i = 0;
          for (var field; i < /* initializes */
          this.fieldsArray.length; ++i) {
            field = this._fieldsArray[i].resolve();
            ctor.prototype[field.name] = field.defaultValue;
          }
          var ctorProperties = {};
          for (i = 0; i < /* initializes */
          this.oneofsArray.length; ++i)
            ctorProperties[this._oneofsArray[i].resolve().name] = {
              get: util.oneOfGetter(this._oneofsArray[i].oneof),
              set: util.oneOfSetter(this._oneofsArray[i].oneof)
            };
          if (i)
            Object.defineProperties(ctor.prototype, ctorProperties);
        }
      }
    });
    Type.generateConstructor = function generateConstructor(mtype) {
      var gen = util.codegen(["p"]);
      for (var i = 0, field; i < mtype.fieldsArray.length; ++i)
        if ((field = mtype._fieldsArray[i]).map) gen("this%s={}", util.safeProp(field.name));
        else if (field.repeated) gen("this%s=[]", util.safeProp(field.name));
      return gen('if(p)for(var ks=Object.keys(p),i=0;i<ks.length;++i)if(p[ks[i]]!=null&&ks[i]!=="__proto__")')("this[ks[i]]=p[ks[i]]");
    };
    function clearCache(type) {
      type._fieldsById = type._fieldsArray = type._oneofsArray = type._fieldsByJsonName = null;
      delete type.encode;
      delete type.decode;
      delete type.verify;
      return type;
    }
    Type.fromJSON = function fromJSON(name, json, depth) {
      if (depth === void 0)
        depth = 0;
      if (depth > util.nestingLimit)
        throw Error("max depth exceeded");
      var type = new Type(name, json.options);
      type.extensions = json.extensions;
      type.reserved = json.reserved;
      var names = Object.keys(json.fields), i = 0;
      for (; i < names.length; ++i)
        type.add(
          (typeof json.fields[names[i]].keyType !== "undefined" ? MapField.fromJSON : Field.fromJSON)(names[i], json.fields[names[i]])
        );
      if (json.oneofs)
        for (names = Object.keys(json.oneofs), i = 0; i < names.length; ++i)
          type.add(OneOf.fromJSON(names[i], json.oneofs[names[i]]));
      if (json.nested)
        for (names = Object.keys(json.nested), i = 0; i < names.length; ++i) {
          var nested = json.nested[names[i]];
          type.add(
            // most to least likely
            (nested.id !== void 0 ? Field.fromJSON : nested.fields !== void 0 ? Type.fromJSON : nested.values !== void 0 ? Enum.fromJSON : nested.methods !== void 0 ? Service.fromJSON : Namespace.fromJSON)(names[i], nested, depth + 1)
          );
        }
      if (json.extensions && json.extensions.length)
        type.extensions = json.extensions;
      if (json.reserved && json.reserved.length)
        type.reserved = json.reserved;
      if (json.group)
        type.group = true;
      if (json.visibility)
        type.visibility = json.visibility;
      if (json.comment)
        type.comment = json.comment;
      if (json.edition)
        type._edition = json.edition;
      type._defaultEdition = "proto3";
      return type;
    };
    Type.prototype.toJSON = function toJSON(toJSONOptions) {
      var inherited = Namespace.prototype.toJSON.call(this, toJSONOptions);
      var keepComments = toJSONOptions ? Boolean(toJSONOptions.keepComments) : false;
      return util.toObject([
        "edition",
        this._editionToJSON(),
        "options",
        inherited && inherited.options || void 0,
        "oneofs",
        Namespace.arrayToJSON(this.oneofsArray, toJSONOptions),
        "fields",
        Namespace.arrayToJSON(this.fieldsArray.filter(function(obj) {
          return !obj.declaringField;
        }), toJSONOptions) || {},
        "extensions",
        this.extensions && this.extensions.length ? this.extensions : void 0,
        "reserved",
        this.reserved && this.reserved.length ? this.reserved : void 0,
        "group",
        this.group || void 0,
        "visibility",
        this.visibility,
        "nested",
        inherited && inherited.nested || void 0,
        "comment",
        keepComments ? this.comment : void 0
      ]);
    };
    Type.prototype.resolveAll = function resolveAll() {
      if (!this._needsRecursiveResolve) return this;
      Namespace.prototype.resolveAll.call(this);
      var oneofs = this.oneofsArray;
      i = 0;
      while (i < oneofs.length)
        oneofs[i++].resolve();
      var fields = this.fieldsArray, i = 0;
      while (i < fields.length)
        fields[i++].resolve();
      return this;
    };
    Type.prototype._resolveFeaturesRecursive = function _resolveFeaturesRecursive(edition) {
      if (!this._needsRecursiveFeatureResolution) return this;
      edition = this._edition || edition;
      Namespace.prototype._resolveFeaturesRecursive.call(this, edition);
      this.oneofsArray.forEach((oneof) => {
        oneof._resolveFeatures(edition);
      });
      this.fieldsArray.forEach((field) => {
        field._resolveFeatures(edition);
      });
      return this;
    };
    Type.prototype.get = function get(name) {
      if (Object.prototype.hasOwnProperty.call(this.fields, name))
        return this.fields[name];
      if (this.oneofs && Object.prototype.hasOwnProperty.call(this.oneofs, name))
        return this.oneofs[name];
      if (this.nested && Object.prototype.hasOwnProperty.call(this.nested, name))
        return this.nested[name];
      return null;
    };
    Type.prototype.add = function add(object) {
      if (this.get(object.name))
        throw Error("duplicate name '" + object.name + "' in " + this);
      if (object instanceof Field && object.extend === void 0) {
        if (this._fieldsById ? (
          /* istanbul ignore next */
          this._fieldsById[object.id]
        ) : this.fieldsById[object.id])
          throw Error("duplicate id " + object.id + " in " + this);
        if (this.isReservedId(object.id))
          throw Error("id " + object.id + " is reserved in " + this);
        if (this.isReservedName(object.name) || object.name.charAt(0) === "$")
          throw Error("name '" + object.name + "' is reserved in " + this);
        if (object.name === "__proto__")
          return this;
        if (object.parent)
          object.parent.remove(object);
        this.fields[object.name] = object;
        object.message = this;
        object.onAdd(this);
        return clearCache(this);
      }
      if (object instanceof OneOf) {
        if (object.name.charAt(0) === "$")
          throw Error("name '" + object.name + "' is reserved in " + this);
        if (object.name === "__proto__")
          return this;
        if (!this.oneofs)
          this.oneofs = {};
        this.oneofs[object.name] = object;
        object.onAdd(this);
        return clearCache(this);
      }
      return Namespace.prototype.add.call(this, object);
    };
    Type.prototype.remove = function remove(object) {
      if (object instanceof Field && object.extend === void 0) {
        if (!util.remove(this.fields, object, object.name))
          throw Error(object + " is not a member of " + this);
        object.parent = null;
        object.onRemove(this);
        return clearCache(this);
      }
      if (object instanceof OneOf) {
        if (!util.remove(this.oneofs, object, object.name))
          throw Error(object + " is not a member of " + this);
        object.parent = null;
        object.onRemove(this);
        return clearCache(this);
      }
      return Namespace.prototype.remove.call(this, object);
    };
    Type.prototype.isReservedId = function isReservedId(id) {
      return Namespace.isReservedId(this.reserved, id);
    };
    Type.prototype.isReservedName = function isReservedName(name) {
      return Namespace.isReservedName(this.reserved, name);
    };
    Type.prototype.create = function create(properties) {
      return new this.ctor(properties);
    };
    Type.prototype.setup = function setup() {
      var root2 = this.root;
      if (root2 && root2._needsRecursiveFeatureResolution) {
        var edition = root2._edition || this._edition;
        if (edition)
          root2._resolveFeaturesRecursive(edition);
      }
      var fullName = this.fullName, types = [];
      for (var i = 0; i < /* initializes */
      this.fieldsArray.length; ++i)
        types.push(this._fieldsArray[i].resolve().resolvedType);
      this.encode = encoder(this)({
        Writer,
        types,
        util
      });
      this.decode = decoder(this)({
        Reader,
        types,
        util,
        C: this.ctor
      });
      this.verify = verifier(this)({
        types,
        util
      });
      this.fromObject = converter.fromObject(this)({
        types,
        util,
        C: this.ctor
      });
      this.toObject = converter.toObject(this)({
        types,
        util
      });
      var wrapper = wrappers[fullName];
      if (wrapper) {
        var wrapperThis = Object.create(this);
        wrapperThis._ctor = this.ctor;
        wrapperThis.fromObject = this.fromObject;
        this.fromObject = wrapper.fromObject.bind(wrapperThis);
        wrapperThis.toObject = this.toObject;
        this.toObject = wrapper.toObject.bind(wrapperThis);
      }
      return this;
    };
    Type.prototype.encode = function encode_setup(message, writer) {
      return this.setup().encode.apply(this, arguments);
    };
    Type.prototype.encodeDelimited = function encodeDelimited(message, writer) {
      return this.encode(message, (writer || Writer.create()).fork()).ldelim();
    };
    Type.prototype.decode = function decode_setup(reader, length) {
      return this.setup().decode.apply(this, arguments);
    };
    Type.prototype.decodeDelimited = function decodeDelimited(reader) {
      if (!(reader instanceof Reader))
        reader = Reader.create(reader);
      return this.decode(reader, reader.size());
    };
    Type.prototype.verify = function verify_setup(message) {
      return this.setup().verify.apply(this, arguments);
    };
    Type.prototype.fromObject = function fromObject(object) {
      return this.setup().fromObject.apply(this, arguments);
    };
    Type.prototype.toObject = function toObject(message, options) {
      return this.setup().toObject.apply(this, arguments);
    };
    Type.prototype.getTypeUrl = function getTypeUrl(prefix) {
      if (prefix === void 0)
        prefix = "type.googleapis.com";
      var fullName = this.fullName;
      return prefix + "/" + (fullName.charAt(0) === "." ? fullName.substring(1) : fullName);
    };
    Type.d = function decorateType(typeName) {
      return function typeDecorator(target) {
        util.decorateType(target, typeName);
      };
    };
  }
});

// node_modules/protobufjs/src/root.js
var require_root = __commonJS({
  "node_modules/protobufjs/src/root.js"(exports, module) {
    "use strict";
    module.exports = Root;
    var Namespace = require_namespace();
    Root.prototype = Object.create(Namespace.prototype, {
      constructor: {
        value: Root,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    Root.className = "Root";
    var Field = require_field();
    var Enum = require_enum();
    var OneOf = require_oneof();
    var util = require_util();
    var Type;
    var parse;
    var common;
    function Root(options) {
      Namespace.call(this, "", options);
      this.deferred = [];
      this.files = [];
      this._edition = "proto2";
      this._fullyQualifiedObjects = {};
    }
    Root.fromJSON = function fromJSON(json, root2, depth) {
      if (depth === void 0)
        depth = 0;
      if (depth > util.recursionLimit)
        throw Error("max depth exceeded");
      if (!root2)
        root2 = new Root();
      if (json.options)
        root2.setOptions(json.options);
      return root2.addJSON(json.nested, depth).resolveAll();
    };
    Root.prototype.resolvePath = util.path.resolve;
    Root.prototype.fetch = util.fetch;
    function SYNC() {
    }
    Root.prototype.load = function load(filename, options, callback) {
      if (typeof options === "function") {
        callback = options;
        options = void 0;
      }
      var self2 = this;
      if (!callback) {
        return util.asPromise(load, self2, filename, options);
      }
      var sync = callback === SYNC;
      function finish(err2, root2) {
        if (!callback) {
          return;
        }
        if (sync) {
          throw err2;
        }
        if (root2) {
          root2.resolveAll();
        }
        var cb = callback;
        callback = null;
        cb(err2, root2);
      }
      function getBundledFileName(filename2) {
        var idx = filename2.lastIndexOf("google/protobuf/");
        if (idx > -1) {
          var altname = filename2.substring(idx);
          if (Object.prototype.hasOwnProperty.call(common, altname)) return altname;
        }
        if (Object.prototype.hasOwnProperty.call(common, filename2)) return filename2;
        return null;
      }
      function process2(filename2, source, depth) {
        if (depth === void 0)
          depth = 0;
        try {
          if (depth > util.recursionLimit)
            throw Error("max depth exceeded");
          if (util.isString(source) && source.charAt(0) === "{")
            source = JSON.parse(source);
          if (!util.isString(source))
            self2.setOptions(source.options).addJSON(source.nested);
          else {
            parse.filename = filename2;
            var parsed = parse(source, self2, options), resolved2, i2 = 0;
            if (parsed.imports) {
              for (; i2 < parsed.imports.length; ++i2)
                if (resolved2 = getBundledFileName(parsed.imports[i2]) || self2.resolvePath(filename2, parsed.imports[i2]))
                  fetch2(resolved2, false, depth + 1);
            }
            if (parsed.weakImports) {
              for (i2 = 0; i2 < parsed.weakImports.length; ++i2)
                if (resolved2 = getBundledFileName(parsed.weakImports[i2]) || self2.resolvePath(filename2, parsed.weakImports[i2]))
                  fetch2(resolved2, true, depth + 1);
            }
          }
        } catch (err2) {
          finish(err2);
        }
        if (!sync && !queued) {
          finish(null, self2);
        }
      }
      function fetch2(filename2, weak, depth) {
        if (depth === void 0)
          depth = 0;
        filename2 = getBundledFileName(filename2) || filename2;
        if (self2.files.indexOf(filename2) > -1) {
          return;
        }
        self2.files.push(filename2);
        if (Object.prototype.hasOwnProperty.call(common, filename2)) {
          if (sync) {
            process2(filename2, common[filename2], depth);
          } else {
            ++queued;
            setTimeout(function() {
              --queued;
              process2(filename2, common[filename2], depth);
            });
          }
          return;
        }
        if (sync) {
          var source;
          try {
            source = util.fs.readFileSync(filename2).toString("utf8");
          } catch (err2) {
            if (!weak)
              finish(err2);
            return;
          }
          process2(filename2, source, depth);
        } else {
          ++queued;
          self2.fetch(filename2, function(err2, source2) {
            --queued;
            if (!callback) {
              return;
            }
            if (err2) {
              if (!weak)
                finish(err2);
              else if (!queued)
                finish(null, self2);
              return;
            }
            process2(filename2, source2, depth);
          });
        }
      }
      var queued = 0;
      if (util.isString(filename)) {
        filename = [filename];
      }
      for (var i = 0, resolved; i < filename.length; ++i)
        if (resolved = self2.resolvePath("", filename[i]))
          fetch2(resolved);
      if (sync) {
        self2.resolveAll();
        return self2;
      }
      if (!queued) {
        finish(null, self2);
      }
      return self2;
    };
    Root.prototype.loadSync = function loadSync(filename, options) {
      if (!util.isNode)
        throw Error("not supported");
      return this.load(filename, options, SYNC);
    };
    Root.prototype.resolveAll = function resolveAll() {
      if (!this._needsRecursiveResolve) return this;
      if (this.deferred.length)
        throw Error("unresolvable extensions: " + this.deferred.map(function(field) {
          return "'extend " + field.extend + "' in " + field.parent.fullName;
        }).join(", "));
      return Namespace.prototype.resolveAll.call(this);
    };
    var exposeRe = /^[A-Z]/;
    function tryHandleExtension(root2, field) {
      var extendedType = field.parent.lookup(field.extend);
      if (extendedType) {
        var sisterField = new Field(field.fullName, field.id, field.type, field.rule, void 0, field.options);
        if (extendedType.get(sisterField.name)) {
          return true;
        }
        sisterField.declaringField = field;
        field.extensionField = sisterField;
        extendedType.add(sisterField);
        return true;
      }
      return false;
    }
    Root.prototype._handleAdd = function _handleAdd(object) {
      if (object instanceof Field) {
        if (
          /* an extension field (implies not part of a oneof) */
          object.extend !== void 0 && /* not already handled */
          !object.extensionField
        ) {
          if (!tryHandleExtension(this, object))
            this.deferred.push(object);
        }
      } else if (object instanceof Enum) {
        if (exposeRe.test(object.name))
          object.parent[object.name] = object.values;
      } else if (!(object instanceof OneOf)) {
        if (object instanceof Type)
          for (var i = 0; i < this.deferred.length; )
            if (tryHandleExtension(this, this.deferred[i]))
              this.deferred.splice(i, 1);
            else
              ++i;
        for (var j = 0; j < /* initializes */
        object.nestedArray.length; ++j)
          this._handleAdd(object._nestedArray[j]);
        if (exposeRe.test(object.name))
          object.parent[object.name] = object;
      }
      if (object instanceof Type || object instanceof Enum || object instanceof Field) {
        this._fullyQualifiedObjects[object.fullName] = object;
      }
    };
    Root.prototype._handleRemove = function _handleRemove(object) {
      if (object instanceof Field) {
        if (
          /* an extension field */
          object.extend !== void 0
        ) {
          if (
            /* already handled */
            object.extensionField
          ) {
            object.extensionField.parent.remove(object.extensionField);
            object.extensionField = null;
          } else {
            var index = this.deferred.indexOf(object);
            if (index > -1)
              this.deferred.splice(index, 1);
          }
        }
      } else if (object instanceof Enum) {
        if (exposeRe.test(object.name))
          delete object.parent[object.name];
      } else if (object instanceof Namespace) {
        for (var i = 0; i < /* initializes */
        object.nestedArray.length; ++i)
          this._handleRemove(object._nestedArray[i]);
        if (exposeRe.test(object.name))
          delete object.parent[object.name];
      }
      delete this._fullyQualifiedObjects[object.fullName];
    };
    Root._configure = function(Type_, parse_, common_) {
      Type = Type_;
      parse = parse_;
      common = common_;
    };
  }
});

// node_modules/protobufjs/src/util.js
var require_util = __commonJS({
  "node_modules/protobufjs/src/util.js"(exports, module) {
    "use strict";
    var util = module.exports = require_minimal();
    var roots = require_roots();
    var Type;
    var Enum;
    util.codegen = require_codegen();
    util.fetch = require_fetch();
    util.path = require_path();
    util.patterns = require_patterns();
    var reservedRe = util.patterns.reservedRe;
    util.fs = require_fs();
    util.toArray = function toArray(object) {
      if (object) {
        var keys = Object.keys(object), array = new Array(keys.length), index = 0;
        while (index < keys.length)
          array[index] = object[keys[index++]];
        return array;
      }
      return [];
    };
    util.toObject = function toObject(array) {
      var object = {}, index = 0;
      while (index < array.length) {
        var key = array[index++], val = array[index++];
        if (val !== void 0)
          object[key] = val;
      }
      return object;
    };
    util.remove = function remove(object, value, key) {
      if (!object)
        return false;
      if (key !== void 0 && Object.prototype.hasOwnProperty.call(object, key) && object[key] === value) {
        delete object[key];
        return true;
      }
      for (var names = Object.keys(object), i = 0; i < names.length; ++i)
        if (object[names[i]] === value) {
          delete object[names[i]];
          return true;
        }
      return false;
    };
    util.isReserved = function isReserved(name) {
      return reservedRe.test(name);
    };
    util.safeProp = function safeProp(prop) {
      if (!/^[$\w_]+$/.test(prop) || reservedRe.test(prop))
        return "[" + JSON.stringify(prop) + "]";
      return "." + prop;
    };
    util.ucFirst = function ucFirst(str) {
      return str.charAt(0).toUpperCase() + str.substring(1);
    };
    var camelCaseRe = /_([a-z])/g;
    util.camelCase = function camelCase(str) {
      return str.substring(0, 1) + str.substring(1).replace(camelCaseRe, function($0, $1) {
        return $1.toUpperCase();
      });
    };
    util.jsonName = function jsonName(str) {
      var result = "", upperNext = false, i = 0;
      for (; i < str.length; ++i) {
        var ch = str.charAt(i);
        if (ch === "_")
          upperNext = true;
        else if (upperNext) {
          result += ch.toUpperCase();
          upperNext = false;
        } else
          result += ch;
      }
      return result;
    };
    util.compareFieldsById = function compareFieldsById(a, b) {
      return a.id - b.id;
    };
    util.decorateType = function decorateType(ctor, typeName) {
      if (ctor.$type) {
        if (typeName && ctor.$type.name !== typeName) {
          util.decorateRoot.remove(ctor.$type);
          ctor.$type.name = typeName;
          util.decorateRoot.add(ctor.$type);
        }
        return ctor.$type;
      }
      if (!Type)
        Type = require_type();
      var type = new Type(typeName || ctor.name);
      util.decorateRoot.add(type);
      type.ctor = ctor;
      Object.defineProperty(ctor, "$type", { value: type, enumerable: false });
      Object.defineProperty(ctor.prototype, "$type", { value: type, enumerable: false });
      return type;
    };
    var decorateEnumIndex = 0;
    util.decorateEnum = function decorateEnum(object) {
      if (object.$type)
        return object.$type;
      if (!Enum)
        Enum = require_enum();
      var enm = new Enum("Enum" + decorateEnumIndex++, object);
      util.decorateRoot.add(enm);
      Object.defineProperty(object, "$type", { value: enm, enumerable: false });
      return enm;
    };
    util.setProperty = function setProperty(dst, path, value, ifNotSet) {
      function setProp(dst2, path2, value2) {
        var part = path2.shift();
        if (util.isUnsafeProperty(part))
          return dst2;
        if (path2.length > 0) {
          dst2[part] = setProp(dst2[part] || {}, path2, value2);
        } else {
          var prevValue = dst2[part];
          if (prevValue && ifNotSet)
            return dst2;
          if (prevValue)
            value2 = [].concat(prevValue).concat(value2);
          dst2[part] = value2;
        }
        return dst2;
      }
      if (typeof dst !== "object")
        throw TypeError("dst must be an object");
      if (!path)
        throw TypeError("path must be specified");
      path = path.split(".");
      if (path.length > util.recursionLimit)
        throw Error("max depth exceeded");
      return setProp(dst, path, value);
    };
    Object.defineProperty(util, "decorateRoot", {
      get: function() {
        return roots["decorated"] || (roots["decorated"] = new (require_root())());
      }
    });
  }
});

// node_modules/protobufjs/src/types.js
var require_types = __commonJS({
  "node_modules/protobufjs/src/types.js"(exports) {
    "use strict";
    var types = exports;
    var util = require_util();
    var s2 = [
      "double",
      // 0
      "float",
      // 1
      "int32",
      // 2
      "uint32",
      // 3
      "sint32",
      // 4
      "fixed32",
      // 5
      "sfixed32",
      // 6
      "int64",
      // 7
      "uint64",
      // 8
      "sint64",
      // 9
      "fixed64",
      // 10
      "sfixed64",
      // 11
      "bool",
      // 12
      "string",
      // 13
      "bytes"
      // 14
    ];
    function bake(values, offset) {
      var i = 0, o = /* @__PURE__ */ Object.create(null);
      offset |= 0;
      while (i < values.length) o[s2[i + offset]] = values[i++];
      return o;
    }
    types.basic = bake([
      /* double   */
      1,
      /* float    */
      5,
      /* int32    */
      0,
      /* uint32   */
      0,
      /* sint32   */
      0,
      /* fixed32  */
      5,
      /* sfixed32 */
      5,
      /* int64    */
      0,
      /* uint64   */
      0,
      /* sint64   */
      0,
      /* fixed64  */
      1,
      /* sfixed64 */
      1,
      /* bool     */
      0,
      /* string   */
      2,
      /* bytes    */
      2
    ]);
    types.defaults = bake([
      /* double   */
      0,
      /* float    */
      0,
      /* int32    */
      0,
      /* uint32   */
      0,
      /* sint32   */
      0,
      /* fixed32  */
      0,
      /* sfixed32 */
      0,
      /* int64    */
      0,
      /* uint64   */
      0,
      /* sint64   */
      0,
      /* fixed64  */
      0,
      /* sfixed64 */
      0,
      /* bool     */
      false,
      /* string   */
      "",
      /* bytes    */
      util.emptyArray,
      /* message  */
      null
    ]);
    types.long = bake([
      /* int64    */
      0,
      /* uint64   */
      0,
      /* sint64   */
      0,
      /* fixed64  */
      1,
      /* sfixed64 */
      1
    ], 7);
    types.mapKey = bake([
      /* int32    */
      0,
      /* uint32   */
      0,
      /* sint32   */
      0,
      /* fixed32  */
      5,
      /* sfixed32 */
      5,
      /* int64    */
      0,
      /* uint64   */
      0,
      /* sint64   */
      0,
      /* fixed64  */
      1,
      /* sfixed64 */
      1,
      /* bool     */
      0,
      /* string   */
      2
    ], 2);
    types.packed = bake([
      /* double   */
      1,
      /* float    */
      5,
      /* int32    */
      0,
      /* uint32   */
      0,
      /* sint32   */
      0,
      /* fixed32  */
      5,
      /* sfixed32 */
      5,
      /* int64    */
      0,
      /* uint64   */
      0,
      /* sint64   */
      0,
      /* fixed64  */
      1,
      /* sfixed64 */
      1,
      /* bool     */
      0
    ]);
  }
});

// node_modules/protobufjs/src/field.js
var require_field = __commonJS({
  "node_modules/protobufjs/src/field.js"(exports, module) {
    "use strict";
    module.exports = Field;
    var ReflectionObject = require_object();
    Field.prototype = Object.create(ReflectionObject.prototype, {
      constructor: {
        value: Field,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    Field.className = "Field";
    var Enum = require_enum();
    var types = require_types();
    var util = require_util();
    var Type;
    var ruleRe = /^(?:required|optional|repeated)$/;
    Field.fromJSON = function fromJSON(name, json) {
      var field = new Field(name, json.id, json.type, json.rule, json.extend, json.options, json.comment);
      if (json.edition)
        field._edition = json.edition;
      if (json.protoName)
        field.protoName = json.protoName;
      if (json.jsonName !== void 0)
        field.jsonName = json.jsonName;
      else if (json.options && json.options.json_name !== void 0)
        field.jsonName = json.options.json_name;
      field._defaultEdition = "proto3";
      return field;
    };
    function Field(name, id, type, rule, extend, options, comment) {
      if (util.isObject(rule)) {
        comment = extend;
        options = rule;
        rule = extend = void 0;
      } else if (util.isObject(extend)) {
        comment = options;
        options = extend;
        extend = void 0;
      }
      ReflectionObject.call(this, name, options);
      if (!util.isInteger(id) || id < 0)
        throw TypeError("id must be a non-negative integer");
      if (!util.isString(type))
        throw TypeError("type must be a string");
      if (rule !== void 0 && !ruleRe.test(rule = rule.toString().toLowerCase()))
        throw TypeError("rule must be a string rule");
      if (extend !== void 0 && !util.isString(extend))
        throw TypeError("extend must be a string");
      this.rule = rule && rule !== "optional" ? rule : void 0;
      this.type = type;
      this.id = id;
      this.extend = extend || void 0;
      this.repeated = rule === "repeated";
      this.map = false;
      this.message = null;
      this.partOf = null;
      this.typeDefault = null;
      this.defaultValue = null;
      this.long = util.Long ? types.long[type] !== void 0 : (
        /* istanbul ignore next */
        false
      );
      this.bytes = type === "bytes";
      this.resolvedType = null;
      this.extensionField = null;
      this.declaringField = null;
      this.comment = comment;
      this.protoName = void 0;
      this.jsonName = void 0;
    }
    Object.defineProperty(Field.prototype, "required", {
      get: function() {
        return this._features.field_presence === "LEGACY_REQUIRED";
      }
    });
    Object.defineProperty(Field.prototype, "optional", {
      get: function() {
        return !this.required;
      }
    });
    Object.defineProperty(Field.prototype, "delimited", {
      get: function() {
        return this.resolvedType instanceof Type && this._features.message_encoding === "DELIMITED";
      }
    });
    Object.defineProperty(Field.prototype, "packed", {
      get: function() {
        return this._features.repeated_field_encoding === "PACKED";
      }
    });
    Object.defineProperty(Field.prototype, "hasPresence", {
      get: function() {
        if (this.repeated || this.map) {
          return false;
        }
        return this.partOf || // oneofs
        this.declaringField || this.extensionField || // extensions
        this._features.field_presence !== "IMPLICIT";
      }
    });
    Field.prototype.setOption = function setOption(name, value, ifNotSet) {
      return ReflectionObject.prototype.setOption.call(this, name, value, ifNotSet);
    };
    Field.prototype.toJSON = function toJSON(toJSONOptions) {
      var keepComments = toJSONOptions ? Boolean(toJSONOptions.keepComments) : false;
      return util.toObject([
        "edition",
        this._editionToJSON(),
        "rule",
        this.rule !== "optional" && this.rule || void 0,
        "type",
        this.type,
        "id",
        this.id,
        "extend",
        this.extend,
        "protoName",
        this.protoName !== this.name ? this.protoName : void 0,
        "jsonName",
        this.jsonName !== util.jsonName(this.protoName || this.name) ? this.jsonName : void 0,
        "options",
        this.options,
        "comment",
        keepComments ? this.comment : void 0
      ]);
    };
    Field.prototype.resolve = function resolve() {
      if (this.resolved)
        return this;
      if ((this.typeDefault = types.defaults[this.type]) === void 0) {
        this.resolvedType = (this.declaringField ? this.declaringField.parent : this.parent).lookupTypeOrEnum(this.type);
        if (this.resolvedType instanceof Type)
          this.typeDefault = null;
        else
          this.typeDefault = this.resolvedType.values[Object.keys(this.resolvedType.values)[0]];
      } else if (this.options && this.options.proto3_optional) {
        this.typeDefault = null;
      }
      if (this.options && this.options["default"] != null) {
        this.typeDefault = this.options["default"];
        if (this.resolvedType instanceof Enum && typeof this.typeDefault === "string")
          this.typeDefault = this.resolvedType.values[this.typeDefault];
      }
      if (this.options) {
        if (this.options.packed !== void 0 && this.resolvedType && !(this.resolvedType instanceof Enum))
          delete this.options.packed;
        if (!Object.keys(this.options).length)
          this.options = void 0;
      }
      if (this.long) {
        var unsigned = this.type === "uint64" || this.type === "fixed64";
        this.typeDefault = typeof this.typeDefault === "string" ? util.Long.fromString(this.typeDefault, unsigned) : util.Long.fromNumber(this.typeDefault, unsigned);
        if (Object.freeze)
          Object.freeze(this.typeDefault);
      } else if (types.long[this.type] !== void 0 && typeof this.typeDefault === "string") {
        this.typeDefault = parseInt(this.typeDefault, 10);
      } else if (this.bytes && typeof this.typeDefault === "string") {
        var buf;
        if (util.base64.test(this.typeDefault))
          util.base64.decode(this.typeDefault, buf = util.newBuffer(util.base64.length(this.typeDefault)), 0);
        else
          util.utf8.write(this.typeDefault, buf = util.newBuffer(util.utf8.length(this.typeDefault)), 0);
        this.typeDefault = buf;
      }
      if (this.map)
        this.defaultValue = util.emptyObject;
      else if (this.repeated)
        this.defaultValue = util.emptyArray;
      else
        this.defaultValue = this.typeDefault;
      if (this.parent instanceof Type && this.parent._ctor)
        this.parent._ctor.prototype[this.name] = this.defaultValue;
      if (this.protoName === void 0)
        this.protoName = this.name;
      if (this.jsonName === void 0)
        this.jsonName = util.jsonName(this.protoName);
      return ReflectionObject.prototype.resolve.call(this);
    };
    Field.prototype._inferLegacyProtoFeatures = function _inferLegacyProtoFeatures(edition) {
      if (edition !== "proto2" && edition !== "proto3") {
        return {};
      }
      var features = {};
      if (this.rule === "required") {
        features.field_presence = "LEGACY_REQUIRED";
      }
      if (this.parent && types.defaults[this.type] === void 0) {
        var type = this.parent.get(this.type.split(".").pop());
        if (type && type instanceof Type && type.group) {
          features.message_encoding = "DELIMITED";
        }
      }
      if (this.getOption("packed") === true) {
        features.repeated_field_encoding = "PACKED";
      } else if (this.getOption("packed") === false) {
        features.repeated_field_encoding = "EXPANDED";
      }
      return features;
    };
    Field.prototype._resolveFeatures = function _resolveFeatures(edition) {
      return ReflectionObject.prototype._resolveFeatures.call(this, this._edition || edition);
    };
    Field.d = function decorateField(fieldId, fieldType, fieldRule, defaultValue) {
      if (typeof fieldType === "function")
        fieldType = util.decorateType(fieldType).name;
      else if (fieldType && typeof fieldType === "object")
        fieldType = util.decorateEnum(fieldType).name;
      return function fieldDecorator(prototype, fieldName) {
        util.decorateType(prototype.constructor).add(new Field(fieldName, fieldId, fieldType, fieldRule, { "default": defaultValue }));
      };
    };
    Field._configure = function configure(Type_) {
      Type = Type_;
    };
  }
});

// node_modules/protobufjs/src/oneof.js
var require_oneof = __commonJS({
  "node_modules/protobufjs/src/oneof.js"(exports, module) {
    "use strict";
    module.exports = OneOf;
    var ReflectionObject = require_object();
    OneOf.prototype = Object.create(ReflectionObject.prototype, {
      constructor: {
        value: OneOf,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    OneOf.className = "OneOf";
    var Field = require_field();
    var util = require_util();
    function OneOf(name, fieldNames, options, comment) {
      if (!Array.isArray(fieldNames)) {
        options = fieldNames;
        fieldNames = void 0;
      }
      ReflectionObject.call(this, name, options);
      if (!(fieldNames === void 0 || Array.isArray(fieldNames)))
        throw TypeError("fieldNames must be an Array");
      this.oneof = fieldNames || [];
      this.fieldsArray = [];
      this.comment = comment;
    }
    OneOf.fromJSON = function fromJSON(name, json) {
      return new OneOf(name, json.oneof, json.options, json.comment);
    };
    OneOf.prototype.toJSON = function toJSON(toJSONOptions) {
      var keepComments = toJSONOptions ? Boolean(toJSONOptions.keepComments) : false;
      return util.toObject([
        "options",
        this.options,
        "oneof",
        this.oneof,
        "comment",
        keepComments ? this.comment : void 0
      ]);
    };
    function addFieldsToParent(oneof) {
      if (oneof.parent) {
        for (var i = 0; i < oneof.fieldsArray.length; ++i)
          if (!oneof.fieldsArray[i].parent)
            oneof.parent.add(oneof.fieldsArray[i]);
      }
    }
    OneOf.prototype.add = function add(field) {
      if (!(field instanceof Field))
        throw TypeError("field must be a Field");
      if (field.parent && field.parent !== this.parent)
        field.parent.remove(field);
      this.oneof.push(field.name);
      this.fieldsArray.push(field);
      field.partOf = this;
      addFieldsToParent(this);
      return this;
    };
    OneOf.prototype.remove = function remove(field) {
      if (!(field instanceof Field))
        throw TypeError("field must be a Field");
      var index = this.fieldsArray.indexOf(field);
      if (index < 0)
        throw Error(field + " is not a member of " + this);
      this.fieldsArray.splice(index, 1);
      index = this.oneof.indexOf(field.name);
      if (index > -1)
        this.oneof.splice(index, 1);
      field.partOf = null;
      return this;
    };
    OneOf.prototype.onAdd = function onAdd(parent) {
      ReflectionObject.prototype.onAdd.call(this, parent);
      var self2 = this;
      for (var i = 0; i < this.oneof.length; ++i) {
        var field = parent.get(this.oneof[i]);
        if (field && !field.partOf) {
          field.partOf = self2;
          self2.fieldsArray.push(field);
        }
      }
      addFieldsToParent(this);
    };
    OneOf.prototype.onRemove = function onRemove(parent) {
      for (var i = 0, field; i < this.fieldsArray.length; ++i)
        if ((field = this.fieldsArray[i]).parent)
          field.parent.remove(field);
      ReflectionObject.prototype.onRemove.call(this, parent);
    };
    Object.defineProperty(OneOf.prototype, "isProto3Optional", {
      get: function() {
        if (this.fieldsArray == null || this.fieldsArray.length !== 1) {
          return false;
        }
        var field = this.fieldsArray[0];
        return field.options != null && field.options["proto3_optional"] === true;
      }
    });
    OneOf.d = function decorateOneOf() {
      var fieldNames = new Array(arguments.length), index = 0;
      while (index < arguments.length)
        fieldNames[index] = arguments[index++];
      return function oneOfDecorator(prototype, oneofName) {
        util.decorateType(prototype.constructor).add(new OneOf(oneofName, fieldNames));
        Object.defineProperty(prototype, oneofName, {
          get: util.oneOfGetter(fieldNames),
          set: util.oneOfSetter(fieldNames)
        });
      };
    };
  }
});

// node_modules/protobufjs/src/object.js
var require_object = __commonJS({
  "node_modules/protobufjs/src/object.js"(exports, module) {
    "use strict";
    module.exports = ReflectionObject;
    ReflectionObject.className = "ReflectionObject";
    var OneOf = require_oneof();
    var util = require_util();
    var Root;
    var proto2Defaults = { enum_type: "CLOSED", field_presence: "EXPLICIT", json_format: "LEGACY_BEST_EFFORT", message_encoding: "LENGTH_PREFIXED", repeated_field_encoding: "EXPANDED", utf8_validation: "NONE", enforce_naming_style: "STYLE_LEGACY", default_symbol_visibility: "EXPORT_ALL" };
    var proto3Defaults = { enum_type: "OPEN", field_presence: "IMPLICIT", json_format: "ALLOW", message_encoding: "LENGTH_PREFIXED", repeated_field_encoding: "PACKED", utf8_validation: "VERIFY", enforce_naming_style: "STYLE_LEGACY", default_symbol_visibility: "EXPORT_ALL" };
    var editions2023Defaults = { enum_type: "OPEN", field_presence: "EXPLICIT", json_format: "ALLOW", message_encoding: "LENGTH_PREFIXED", repeated_field_encoding: "PACKED", utf8_validation: "VERIFY", enforce_naming_style: "STYLE_LEGACY", default_symbol_visibility: "EXPORT_ALL" };
    var editions2024Defaults = { enum_type: "OPEN", field_presence: "EXPLICIT", json_format: "ALLOW", message_encoding: "LENGTH_PREFIXED", repeated_field_encoding: "PACKED", utf8_validation: "VERIFY", enforce_naming_style: "STYLE2024", default_symbol_visibility: "EXPORT_TOP_LEVEL" };
    var editions2026Defaults = { enum_type: "OPEN", field_presence: "EXPLICIT", json_format: "ALLOW", message_encoding: "LENGTH_PREFIXED", repeated_field_encoding: "PACKED", utf8_validation: "VERIFY", enforce_naming_style: "STYLE2026", default_symbol_visibility: "STRICT", enforce_proto_limits: "PROTO_LIMITS2026" };
    function ReflectionObject(name, options) {
      if (!util.isString(name))
        throw TypeError("name must be a string");
      if (options && !util.isObject(options))
        throw TypeError("options must be an object");
      this.options = options;
      this.parsedOptions = null;
      this.name = name;
      this._edition = null;
      this._defaultEdition = "proto2";
      this._features = {};
      this._featuresResolved = false;
      this.parent = null;
      this.resolved = false;
      this.comment = null;
      this.filename = null;
    }
    Object.defineProperties(ReflectionObject.prototype, {
      /**
       * Reference to the root namespace.
       * @name ReflectionObject#root
       * @type {Root}
       * @readonly
       */
      root: {
        get: function() {
          var ptr = this;
          while (ptr.parent !== null)
            ptr = ptr.parent;
          return ptr;
        }
      },
      /**
       * Full name including leading dot.
       * @name ReflectionObject#fullName
       * @type {string}
       * @readonly
       */
      fullName: {
        get: function() {
          var path = [this.name], ptr = this.parent;
          while (ptr) {
            path.unshift(ptr.name);
            ptr = ptr.parent;
          }
          return path.join(".");
        }
      }
    });
    ReflectionObject.prototype.toJSON = /* istanbul ignore next */
    function toJSON() {
      throw Error();
    };
    ReflectionObject.prototype.onAdd = function onAdd(parent) {
      if (this.parent && this.parent !== parent)
        this.parent.remove(this);
      this.parent = parent;
      this.resolved = false;
      var root2 = parent.root;
      if (root2 instanceof Root)
        root2._handleAdd(this);
    };
    ReflectionObject.prototype.onRemove = function onRemove(parent) {
      var root2 = parent.root;
      if (root2 instanceof Root)
        root2._handleRemove(this);
      this.parent = null;
      this.resolved = false;
    };
    ReflectionObject.prototype.resolve = function resolve() {
      if (this.resolved)
        return this;
      if (this.root instanceof Root)
        this.resolved = true;
      return this;
    };
    ReflectionObject.prototype._resolveFeaturesRecursive = function _resolveFeaturesRecursive(edition) {
      return this._resolveFeatures(this._edition || edition);
    };
    ReflectionObject.prototype._resolveFeatures = function _resolveFeatures(edition) {
      if (this._featuresResolved) {
        return;
      }
      var defaults = {};
      if (!edition) {
        throw new Error("Unknown edition for " + this.fullName);
      }
      var protoFeatures = util.merge(
        {},
        this.options && this.options.features,
        this._inferLegacyProtoFeatures(edition)
      );
      if (this._edition) {
        if (edition === "proto2") {
          defaults = Object.assign({}, proto2Defaults);
        } else if (edition === "proto3") {
          defaults = Object.assign({}, proto3Defaults);
        } else if (edition === "2023") {
          defaults = Object.assign({}, editions2023Defaults);
        } else if (edition === "2024") {
          defaults = Object.assign({}, editions2024Defaults);
        } else if (edition === "2026") {
          defaults = Object.assign({}, editions2026Defaults);
        } else {
          throw new Error("Unknown edition: " + edition);
        }
        this._features = util.merge(defaults, protoFeatures);
      } else {
        if (this.partOf instanceof OneOf) {
          var lexicalParentFeaturesCopy = util.merge({}, this.partOf._features);
          this._features = util.merge(lexicalParentFeaturesCopy, protoFeatures);
        } else if (this.declaringField) {
        } else if (this.parent) {
          var parentFeaturesCopy = util.merge({}, this.parent._features);
          this._features = util.merge(parentFeaturesCopy, protoFeatures);
        } else {
          throw new Error("Unable to find a parent for " + this.fullName);
        }
      }
      if (this.extensionField) {
        this.extensionField._features = this._features;
      }
      this._featuresResolved = true;
    };
    ReflectionObject.prototype._inferLegacyProtoFeatures = function _inferLegacyProtoFeatures() {
      return {};
    };
    ReflectionObject.prototype.getOption = function getOption(name) {
      if (this.options && Object.prototype.hasOwnProperty.call(this.options, name))
        return this.options[name];
      return void 0;
    };
    ReflectionObject.prototype.setOption = function setOption(name, value, ifNotSet) {
      if (name === "__proto__")
        return this;
      if (!this.options)
        this.options = {};
      if (/^features\./.test(name)) {
        util.setProperty(this.options, name, value, ifNotSet);
      } else {
        var prev = this.getOption(name);
        if (!ifNotSet || prev === void 0) {
          if (prev !== value) this.resolved = false;
          this.options[name] = value;
        }
      }
      return this;
    };
    ReflectionObject.prototype.setParsedOption = function setParsedOption(name, value, propName) {
      if (name === "__proto__")
        return this;
      if (!this.parsedOptions) {
        this.parsedOptions = [];
      }
      var parsedOptions = this.parsedOptions;
      if (propName) {
        var opt = parsedOptions.find(function(opt2) {
          return Object.prototype.hasOwnProperty.call(opt2, name);
        });
        if (opt) {
          var newValue = opt[name];
          util.setProperty(newValue, propName, value);
        } else {
          opt = {};
          opt[name] = util.setProperty({}, propName, value);
          parsedOptions.push(opt);
        }
      } else {
        var newOpt = {};
        newOpt[name] = value;
        parsedOptions.push(newOpt);
      }
      return this;
    };
    ReflectionObject.prototype.setOptions = function setOptions(options, ifNotSet) {
      if (options)
        for (var keys = Object.keys(options), i = 0; i < keys.length; ++i)
          this.setOption(keys[i], options[keys[i]], ifNotSet);
      return this;
    };
    Object.defineProperty(ReflectionObject.prototype, "toString", {
      value: function toString() {
        var className = this.constructor.className, fullName = this.fullName;
        if (fullName.length)
          return className + " " + fullName;
        return className;
      },
      writable: true,
      enumerable: false,
      configurable: true
    });
    ReflectionObject.prototype._editionToJSON = function _editionToJSON() {
      if (!this._edition || this._edition === "proto3") {
        return void 0;
      }
      return this._edition;
    };
    ReflectionObject._configure = function(Root_) {
      Root = Root_;
    };
  }
});

// node_modules/protobufjs/src/enum.js
var require_enum = __commonJS({
  "node_modules/protobufjs/src/enum.js"(exports, module) {
    "use strict";
    module.exports = Enum;
    var ReflectionObject = require_object();
    Enum.prototype = Object.create(ReflectionObject.prototype, {
      constructor: {
        value: Enum,
        writable: true,
        enumerable: false,
        configurable: true
      }
    });
    Enum.className = "Enum";
    var Namespace = require_namespace();
    var util = require_util();
    function Enum(name, values, options, comment, comments, valuesOptions) {
      ReflectionObject.call(this, name, options);
      if (values && typeof values !== "object")
        throw TypeError("values must be an object");
      this.valuesById = /* @__PURE__ */ Object.create(null);
      this.values = Object.create(this.valuesById);
      this.comment = comment;
      this.comments = comments || {};
      this.valuesOptions = valuesOptions;
      this._valuesFeatures = {};
      this.reserved = void 0;
      this.visibility = void 0;
      if (values) {
        for (var keys = Object.keys(values), i = 0; i < keys.length; ++i)
          if (keys[i] !== "__proto__" && typeof values[keys[i]] === "number") {
            this.values[keys[i]] = values[keys[i]];
            if (this.valuesById[values[keys[i]]] === void 0)
              this.valuesById[values[keys[i]]] = keys[i];
          }
      }
    }
    Enum.prototype._resolveFeatures = function _resolveFeatures(edition) {
      edition = this._edition || edition;
      ReflectionObject.prototype._resolveFeatures.call(this, edition);
      Object.keys(this.values).forEach((key) => {
        var parentFeaturesCopy = util.merge({}, this._features);
        this._valuesFeatures[key] = util.merge(parentFeaturesCopy, this.valuesOptions && this.valuesOptions[key] && this.valuesOptions[key].features || {});
      });
      return this;
    };
    Enum.fromJSON = function fromJSON(name, json) {
      var enm = new Enum(name, json.values, json.options, json.comment, json.comments, json.valuesOptions);
      enm.reserved = json.reserved;
      if (json.visibility)
        enm.visibility = json.visibility;
      if (json.edition)
        enm._edition = json.edition;
      enm._defaultEdition = "proto3";
      return enm;
    };
    Enum.prototype.toJSON = function toJSON(toJSONOptions) {
      var keepComments = toJSONOptions ? Boolean(toJSONOptions.keepComments) : false;
      return util.toObject([
        "edition",
        this._editionToJSON(),
        "options",
        this.options,
        "valuesOptions",
        this.valuesOptions,
        "values",
        this.values,
        "reserved",
        this.reserved && this.reserved.length ? this.reserved : void 0,
        "visibility",
        this.visibility,
        "comment",
        keepComments ? this.comment : void 0,
        "comments",
        keepComments ? this.comments : void 0
      ]);
    };
    Enum.prototype.add = function add(name, id, comment, options) {
      if (!util.isString(name))
        throw TypeError("name must be a string");
      if (!util.isInteger(id))
        throw TypeError("id must be an integer");
      if (name === "__proto__")
        return this;
      if (this.values[name] !== void 0)
        throw Error("duplicate name '" + name + "' in " + this);
      if (this.isReservedId(id))
        throw Error("id " + id + " is reserved in " + this);
      if (this.isReservedName(name))
        throw Error("name '" + name + "' is reserved in " + this);
      if (this.valuesById[id] !== void 0) {
        if (!(this.options && this.options.allow_alias))
          throw Error("duplicate id " + id + " in " + this);
        this.values[name] = id;
      } else
        this.valuesById[this.values[name] = id] = name;
      if (options) {
        if (this.valuesOptions === void 0)
          this.valuesOptions = {};
        this.valuesOptions[name] = options || null;
      }
      this.comments[name] = comment || null;
      return this;
    };
    Enum.prototype.remove = function remove(name) {
      if (!util.isString(name))
        throw TypeError("name must be a string");
      var val = this.values[name];
      if (val == null)
        throw Error("name '" + name + "' does not exist in " + this);
      delete this.valuesById[val];
      delete this.values[name];
      delete this.comments[name];
      if (this.valuesOptions)
        delete this.valuesOptions[name];
      return this;
    };
    Enum.prototype.isReservedId = function isReservedId(id) {
      return Namespace.isReservedId(this.reserved, id);
    };
    Enum.prototype.isReservedName = function isReservedName(name) {
      return Namespace.isReservedName(this.reserved, name);
    };
  }
});

// node_modules/protobufjs/src/encoder.js
var require_encoder = __commonJS({
  "node_modules/protobufjs/src/encoder.js"(exports, module) {
    "use strict";
    module.exports = encoder;
    var Enum = require_enum();
    var types = require_types();
    var util = require_util();
    function genTypePartial(gen, field, fieldIndex, ref) {
      return field.delimited ? gen("types[%i].encode(%s,w.uint32(%i),q+1).uint32(%i)", fieldIndex, ref, (field.id << 3 | 3) >>> 0, (field.id << 3 | 4) >>> 0) : gen("types[%i].encode(%s,w.uint32(%i).fork(),q+1).ldelim()", fieldIndex, ref, (field.id << 3 | 2) >>> 0);
    }
    function encoder(mtype) {
      var gen = util.codegen(["m", "w", "q"])("if(!w)")("w=Writer.create()")("if(q===undefined)q=0")("if(q>util.recursionLimit)")('throw Error("max depth exceeded")');
      var i, ref;
      var fields = (
        /* initializes */
        mtype.fieldsArray.slice().sort(util.compareFieldsById)
      );
      for (var i = 0; i < fields.length; ++i) {
        var field = fields[i].resolve(), index = mtype._fieldsArray.indexOf(field), type = field.resolvedType instanceof Enum ? "int32" : field.type, wireType = types.basic[type];
        ref = "m" + util.safeProp(field.name);
        if (field.map) {
          gen("if(%s!=null&&Object.hasOwnProperty.call(m,%j)){", ref, field.name)("for(var ks=Object.keys(%s),i=0;i<ks.length;++i){", ref);
          if (field.keyType === "bool") gen("w.uint32(%i).fork().uint32(%i).bool(util.boolFromKey(ks[i]))", (field.id << 3 | 2) >>> 0, 8 | types.mapKey[field.keyType]);
          else if (types.long[field.keyType] !== void 0) gen("w.uint32(%i).fork().uint32(%i).%s(util.longFromKey(ks[i],%j))", (field.id << 3 | 2) >>> 0, 8 | types.mapKey[field.keyType], field.keyType, field.keyType === "uint64" || field.keyType === "fixed64");
          else gen("w.uint32(%i).fork().uint32(%i).%s(ks[i])", (field.id << 3 | 2) >>> 0, 8 | types.mapKey[field.keyType], field.keyType);
          if (wireType === void 0) gen("types[%i].encode(%s[ks[i]],w.uint32(18).fork(),q+1).ldelim().ldelim()", index, ref);
          else gen(".uint32(%i).%s(%s[ks[i]]).ldelim()", 16 | wireType, type, ref);
          gen("}")("}");
        } else if (field.repeated) {
          gen("if(%s!=null&&%s.length){", ref, ref);
          if (field.packed && types.packed[type] !== void 0) {
            gen("w.uint32(%i).%ss(%s)", (field.id << 3 | 2) >>> 0, type, ref);
          } else {
            gen("for(var i=0;i<%s.length;++i)", ref);
            if (wireType === void 0)
              genTypePartial(gen, field, index, ref + "[i]");
            else gen("w.uint32(%i).%s(%s[i])", (field.id << 3 | wireType) >>> 0, type, ref);
          }
          gen("}");
        } else {
          if (!field.required)
            if (field.hasPresence || !(field.resolvedType instanceof Enum || types.basic[type] !== void 0)) gen("if(%s!=null&&Object.hasOwnProperty.call(m,%j))", ref, field.name);
            else if (field.resolvedType instanceof Enum) gen("if(%s!=null&&Object.hasOwnProperty.call(m,%j)&&%s!==%j)", ref, field.name, ref, field.typeDefault);
            else if (type === "bool") gen("if(%s!=null&&Object.hasOwnProperty.call(m,%j)&&%s!==false)", ref, field.name, ref);
            else if (type === "string") gen('if(%s!=null&&Object.hasOwnProperty.call(m,%j)&&%s!=="")', ref, field.name, ref);
            else if (type === "bytes") gen("if(%s!=null&&Object.hasOwnProperty.call(m,%j)&&%s.length)", ref, field.name, ref);
            else if (type === "double" || type === "float") gen("if(%s!=null&&Object.hasOwnProperty.call(m,%j)&&!Object.is(%s,0))", ref, field.name, ref);
            else if (types.long[type] !== void 0) gen('if(%s!=null&&Object.hasOwnProperty.call(m,%j)&&(typeof %s==="object"?%s.low||%s.high:%s!==0))', ref, field.name, ref, ref, ref, ref);
            else gen("if(%s!=null&&Object.hasOwnProperty.call(m,%j)&&%s!==0)", ref, field.name, ref);
          if (wireType === void 0)
            genTypePartial(gen, field, index, ref);
          else gen("w.uint32(%i).%s(%s)", (field.id << 3 | wireType) >>> 0, type, ref);
        }
      }
      return gen('if(m.$unknowns!=null&&Object.hasOwnProperty.call(m,"$unknowns"))')("for(var i=0;i<m.$unknowns.length;++i)")("w.raw(m.$unknowns[i])")("return w");
    }
  }
});

// node_modules/protobufjs/src/index-light.js
var require_index_light = __commonJS({
  "node_modules/protobufjs/src/index-light.js"(exports, module) {
    "use strict";
    exports = module.exports = require_index_minimal();
    exports.build = "light";
    function load(filename, root2, callback) {
      if (typeof root2 === "function") {
        callback = root2;
        root2 = new exports.Root();
      } else if (!root2)
        root2 = new exports.Root();
      return root2.load(filename, callback);
    }
    exports.load = load;
    function loadSync(filename, root2) {
      if (!root2)
        root2 = new exports.Root();
      return root2.loadSync(filename);
    }
    exports.loadSync = loadSync;
    exports.encoder = require_encoder();
    exports.decoder = require_decoder();
    exports.verifier = require_verifier();
    exports.converter = require_converter();
    exports.ReflectionObject = require_object();
    exports.Namespace = require_namespace();
    exports.Root = require_root();
    exports.Enum = require_enum();
    exports.Type = require_type();
    exports.Field = require_field();
    exports.OneOf = require_oneof();
    exports.MapField = require_mapfield();
    exports.Service = require_service2();
    exports.Method = require_method();
    exports.Message = require_message();
    exports.wrappers = require_wrappers();
    exports.types = require_types();
    exports.util = require_util();
    exports.ReflectionObject._configure(exports.Root);
    exports.Namespace._configure(exports.Type, exports.Service, exports.Enum);
    exports.Root._configure(exports.Type, void 0, {});
    exports.Field._configure(exports.Type);
  }
});

// node_modules/protobufjs/light.js
var require_light = __commonJS({
  "node_modules/protobufjs/light.js"(exports, module) {
    "use strict";
    module.exports = require_index_light();
  }
});

// src/steam/proto.gen.json
var proto_gen_default;
var init_proto_gen = __esm({
  "src/steam/proto.gen.json"() {
    proto_gen_default = { nested: { CMsgProtoBufHeader: { edition: "proto2", oneofs: { ip_addr: { oneof: ["ip", "ip_v6"] } }, fields: { steamid: { type: "fixed64", id: 1 }, client_sessionid: { type: "int32", id: 2 }, routing_appid: { type: "uint32", id: 3 }, jobid_source: { type: "fixed64", id: 10, options: { default: 18446744073709552e3 } }, jobid_target: { type: "fixed64", id: 11, options: { default: 18446744073709552e3 } }, target_job_name: { type: "string", id: 12 }, seq_num: { type: "int32", id: 24 }, eresult: { type: "int32", id: 13, options: { default: 2 } }, error_message: { type: "string", id: 14 }, auth_account_flags: { type: "uint32", id: 16 }, token_source: { type: "uint32", id: 22 }, admin_spoofing_user: { type: "bool", id: 23 }, transport_error: { type: "int32", id: 17, options: { default: 1 } }, messageid: { type: "uint64", id: 18, options: { default: 18446744073709552e3 } }, publisher_group_id: { type: "uint32", id: 19 }, sysid: { type: "uint32", id: 20 }, webapi_key_id: { type: "uint32", id: 25 }, is_from_external_source: { type: "bool", id: 26 }, forward_to_sysid: { rule: "repeated", type: "uint32", id: 27 }, cm_sysid: { type: "uint32", id: 28 }, launcher_type: { type: "uint32", id: 31, options: { default: 0 } }, realm: { type: "uint32", id: 32, options: { default: 0 } }, timeout_ms: { type: "int32", id: 33, options: { default: -1 } }, debug_source: { type: "string", id: 34 }, debug_source_string_index: { type: "uint32", id: 35 }, token_id: { type: "uint64", id: 36 }, routing_gc: { type: ".CMsgGCRoutingProtoBufHeader", id: 37 }, session_disposition: { type: ".CMsgProtoBufHeader.ESessionDisposition", id: 38, options: { default: "k_ESessionDispositionNormal" } }, wg_token: { type: "string", id: 39 }, webui_auth_key: { type: "string", id: 40 }, exclude_client_sessionids: { rule: "repeated", type: "int32", id: 41 }, admin_request_spoofing_steamid: { type: "fixed64", id: 43 }, is_valveds: { type: "bool", id: 44 }, trace_tag: { type: "fixed64", id: 45 }, wg_msg_trace_flags: { type: "uint32", id: 46 }, wg_msg_trace_instance: { type: "uint32", id: 47 }, wg_msg_trace_gid: { type: "uint32", id: 48 }, wg_msg_trace_token: { type: "string", id: 49 }, wg_msg_trace_steamid: { type: "fixed64", id: 50 }, wg_msg_trace_status: { type: "string", id: 51 }, trace_flags: { type: "uint32", id: 52 }, browserapi_site: { type: "string", id: 53 }, ip: { type: "uint32", id: 15 }, ip_v6: { type: "bytes", id: 29 } }, nested: { ESessionDisposition: { values: { k_ESessionDispositionNormal: 0, k_ESessionDispositionDisconnect: 1 } } } }, CMsgGCRoutingProtoBufHeader: { edition: "proto2", fields: { dst_gcid_queue: { type: "uint64", id: 1 }, dst_gc_dir_index: { type: "uint32", id: 2 } } }, CMsgMulti: { edition: "proto2", fields: { size_unzipped: { type: "uint32", id: 1 }, message_body: { type: "bytes", id: 2 } } }, CMsgClientLogon: { edition: "proto2", fields: { protocol_version: { type: "uint32", id: 1 }, deprecated_obfustucated_private_ip: { type: "uint32", id: 2 }, cell_id: { type: "uint32", id: 3 }, last_session_id: { type: "uint32", id: 4 }, client_package_version: { type: "uint32", id: 5 }, client_language: { type: "string", id: 6 }, client_os_type: { type: "uint32", id: 7 }, should_remember_password: { type: "bool", id: 8, options: { default: false } }, wine_version: { type: "string", id: 9 }, deprecated_10: { type: "uint32", id: 10 }, obfuscated_private_ip: { type: ".CMsgIPAddress", id: 11 }, deprecated_public_ip: { type: "uint32", id: 20 }, qos_level: { type: "uint32", id: 21 }, client_supplied_steam_id: { type: "fixed64", id: 22 }, public_ip: { type: ".CMsgIPAddress", id: 23 }, machine_id: { type: "bytes", id: 30 }, launcher_type: { type: "uint32", id: 31, options: { default: 0 } }, ui_mode: { type: "uint32", id: 32, options: { default: 0 } }, chat_mode: { type: "uint32", id: 33, options: { default: 0 } }, steam2_auth_ticket: { type: "bytes", id: 41 }, email_address: { type: "string", id: 42 }, rtime32_account_creation: { type: "fixed32", id: 43 }, account_name: { type: "string", id: 50 }, password: { type: "string", id: 51 }, game_server_token: { type: "string", id: 52 }, login_key: { type: "string", id: 60 }, was_converted_deprecated_msg: { type: "bool", id: 70, options: { default: false } }, anon_user_target_account_name: { type: "string", id: 80 }, resolved_user_steam_id: { type: "fixed64", id: 81 }, eresult_sentryfile: { type: "int32", id: 82 }, sha_sentryfile: { type: "bytes", id: 83 }, auth_code: { type: "string", id: 84 }, otp_type: { type: "int32", id: 85 }, otp_value: { type: "uint32", id: 86 }, otp_identifier: { type: "string", id: 87 }, steam2_ticket_request: { type: "bool", id: 88 }, sony_psn_ticket: { type: "bytes", id: 90 }, sony_psn_service_id: { type: "string", id: 91 }, create_new_psn_linked_account_if_needed: { type: "bool", id: 92, options: { default: false } }, sony_psn_name: { type: "string", id: 93 }, game_server_app_id: { type: "int32", id: 94 }, steamguard_dont_remember_computer: { type: "bool", id: 95 }, machine_name: { type: "string", id: 96 }, machine_name_userchosen: { type: "string", id: 97 }, country_override: { type: "string", id: 98 }, client_instance_id: { type: "uint64", id: 100 }, two_factor_code: { type: "string", id: 101 }, supports_rate_limit_response: { type: "bool", id: 102 }, web_logon_nonce: { type: "string", id: 103 }, priority_reason: { type: "int32", id: 104 }, embedded_client_secret: { type: ".CMsgClientSecret", id: 105 }, disable_partner_autogrants: { type: "bool", id: 106 }, access_token: { type: "string", id: 108 }, is_chrome_os: { type: "bool", id: 109 }, gaming_device_type: { type: "uint32", id: 111 } } }, CMsgIPAddress: { edition: "proto2", oneofs: { ip: { oneof: ["v4", "v6"] } }, fields: { v4: { type: "fixed32", id: 1 }, v6: { type: "bytes", id: 2 } } }, CMsgClientSecret: { edition: "proto2", fields: { version: { type: "uint32", id: 1 }, appid: { type: "uint32", id: 2 }, deviceid: { type: "uint32", id: 3 }, nonce: { type: "fixed64", id: 4 }, hmac: { type: "bytes", id: 5 } } }, CMsgClientLogonResponse: { edition: "proto2", fields: { eresult: { type: "int32", id: 1, options: { default: 2 } }, legacy_out_of_game_heartbeat_seconds: { type: "int32", id: 2 }, heartbeat_seconds: { type: "int32", id: 3 }, deprecated_public_ip: { type: "uint32", id: 4 }, rtime32_server_time: { type: "fixed32", id: 5 }, account_flags: { type: "uint32", id: 6 }, cell_id: { type: "uint32", id: 7 }, email_domain: { type: "string", id: 8 }, steam2_ticket: { type: "bytes", id: 9 }, eresult_extended: { type: "int32", id: 10 }, cell_id_ping_threshold: { type: "uint32", id: 12 }, deprecated_use_pics: { type: "bool", id: 13 }, vanity_url: { type: "string", id: 14 }, public_ip: { type: ".CMsgIPAddress", id: 15 }, user_country: { type: "string", id: 16 }, client_supplied_steamid: { type: "fixed64", id: 20 }, ip_country_code: { type: "string", id: 21 }, parental_settings: { type: "bytes", id: 22 }, parental_setting_signature: { type: "bytes", id: 23 }, count_loginfailures_to_migrate: { type: "int32", id: 24 }, count_disconnects_to_migrate: { type: "int32", id: 25 }, ogs_data_report_time_window: { type: "int32", id: 26 }, client_instance_id: { type: "uint64", id: 27 }, force_client_update_check: { type: "bool", id: 28 }, agreement_session_url: { type: "string", id: 29 }, token_id: { type: "uint64", id: 30 }, family_group_id: { type: "uint64", id: 31 }, login_credential_type: { type: "int32", id: 32 } } }, CAuthentication_GetPasswordRSAPublicKey_Request: { edition: "proto2", fields: { account_name: { type: "string", id: 1 } } }, CAuthentication_GetPasswordRSAPublicKey_Response: { edition: "proto2", fields: { publickey_mod: { type: "string", id: 1 }, publickey_exp: { type: "string", id: 2 }, timestamp: { type: "uint64", id: 3 } } }, CAuthentication_BeginAuthSessionViaCredentials_Request: { edition: "proto2", fields: { device_friendly_name: { type: "string", id: 1 }, account_name: { type: "string", id: 2 }, encrypted_password: { type: "string", id: 3 }, encryption_timestamp: { type: "uint64", id: 4 }, remember_login: { type: "bool", id: 5 }, platform_type: { type: ".EAuthTokenPlatformType", id: 6, options: { default: "k_EAuthTokenPlatformType_Unknown" } }, persistence: { type: ".ESessionPersistence", id: 7, options: { default: "k_ESessionPersistence_Persistent" } }, website_id: { type: "string", id: 8, options: { default: "Unknown" } }, device_details: { type: ".CAuthentication_DeviceDetails", id: 9 }, guard_data: { type: "string", id: 10 }, language: { type: "uint32", id: 11 }, qos_level: { type: "int32", id: 12, options: { default: 2 } } } }, EAuthTokenPlatformType: { edition: "proto2", values: { k_EAuthTokenPlatformType_Unknown: 0, k_EAuthTokenPlatformType_SteamClient: 1, k_EAuthTokenPlatformType_WebBrowser: 2, k_EAuthTokenPlatformType_MobileApp: 3, k_EAuthTokenPlatformType_PAT: 4 } }, ESessionPersistence: { edition: "proto2", values: { k_ESessionPersistence_Invalid: -1, k_ESessionPersistence_Ephemeral: 0, k_ESessionPersistence_Persistent: 1 } }, CAuthentication_DeviceDetails: { edition: "proto2", fields: { device_friendly_name: { type: "string", id: 1 }, platform_type: { type: ".EAuthTokenPlatformType", id: 2, options: { default: "k_EAuthTokenPlatformType_Unknown" } }, os_type: { type: "int32", id: 3 }, gaming_device_type: { type: "uint32", id: 4 }, client_count: { type: "uint32", id: 5 }, machine_id: { type: "bytes", id: 6 }, app_type: { type: ".EAuthTokenAppType", id: 7, options: { default: "k_EAuthTokenAppType_Unknown" } } } }, EAuthTokenAppType: { edition: "proto2", values: { k_EAuthTokenAppType_Unknown: 0, k_EAuthTokenAppType_Mobile_SteamApp: 1, k_EAuthTokenAppType_Mobile_ChatApp: 2 } }, CAuthentication_BeginAuthSessionViaCredentials_Response: { edition: "proto2", fields: { client_id: { type: "uint64", id: 1 }, request_id: { type: "bytes", id: 2 }, interval: { type: "float", id: 3 }, allowed_confirmations: { rule: "repeated", type: ".CAuthentication_AllowedConfirmation", id: 4 }, steamid: { type: "uint64", id: 5 }, weak_token: { type: "string", id: 6 }, agreement_session_url: { type: "string", id: 7 }, extended_error_message: { type: "string", id: 8 } } }, CAuthentication_AllowedConfirmation: { edition: "proto2", fields: { confirmation_type: { type: ".EAuthSessionGuardType", id: 1, options: { default: "k_EAuthSessionGuardType_Unknown" } }, associated_message: { type: "string", id: 2 } } }, EAuthSessionGuardType: { edition: "proto2", values: { k_EAuthSessionGuardType_Unknown: 0, k_EAuthSessionGuardType_None: 1, k_EAuthSessionGuardType_EmailCode: 2, k_EAuthSessionGuardType_DeviceCode: 3, k_EAuthSessionGuardType_DeviceConfirmation: 4, k_EAuthSessionGuardType_EmailConfirmation: 5, k_EAuthSessionGuardType_MachineToken: 6, k_EAuthSessionGuardType_LegacyMachineAuth: 7 } }, CAuthentication_PollAuthSessionStatus_Request: { edition: "proto2", fields: { client_id: { type: "uint64", id: 1 }, request_id: { type: "bytes", id: 2 }, token_to_revoke: { type: "fixed64", id: 3 } } }, CAuthentication_PollAuthSessionStatus_Response: { edition: "proto2", fields: { new_client_id: { type: "uint64", id: 1 }, new_challenge_url: { type: "string", id: 2 }, refresh_token: { type: "string", id: 3 }, access_token: { type: "string", id: 4 }, had_remote_interaction: { type: "bool", id: 5 }, account_name: { type: "string", id: 6 }, new_guard_data: { type: "string", id: 7 }, agreement_session_url: { type: "string", id: 8 } } }, CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request: { edition: "proto2", fields: { client_id: { type: "uint64", id: 1 }, steamid: { type: "fixed64", id: 2 }, code: { type: "string", id: 3 }, code_type: { type: ".EAuthSessionGuardType", id: 4, options: { default: "k_EAuthSessionGuardType_Unknown" } } } }, CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response: { edition: "proto2", fields: { agreement_session_url: { type: "string", id: 7 } } }, CMsgClientPICSAccessTokenRequest: { edition: "proto2", fields: { packageids: { rule: "repeated", type: "uint32", id: 1 }, appids: { rule: "repeated", type: "uint32", id: 2 } } }, CMsgClientPICSAccessTokenResponse: { edition: "proto2", fields: { package_access_tokens: { rule: "repeated", type: ".CMsgClientPICSAccessTokenResponse.PackageToken", id: 1 }, package_denied_tokens: { rule: "repeated", type: "uint32", id: 2 }, app_access_tokens: { rule: "repeated", type: ".CMsgClientPICSAccessTokenResponse.AppToken", id: 3 }, app_denied_tokens: { rule: "repeated", type: "uint32", id: 4 } }, nested: { PackageToken: { fields: { packageid: { type: "uint32", id: 1 }, access_token: { type: "uint64", id: 2 } } }, AppToken: { fields: { appid: { type: "uint32", id: 1 }, access_token: { type: "uint64", id: 2 } } } } }, CMsgClientPICSProductInfoRequest: { edition: "proto2", fields: { packages: { rule: "repeated", type: ".CMsgClientPICSProductInfoRequest.PackageInfo", id: 1 }, apps: { rule: "repeated", type: ".CMsgClientPICSProductInfoRequest.AppInfo", id: 2 }, meta_data_only: { type: "bool", id: 3 }, num_prev_failed: { type: "uint32", id: 4 }, OBSOLETE_supports_package_tokens: { type: "uint32", id: 5 }, sequence_number: { type: "uint32", id: 6 }, single_response: { type: "bool", id: 7 } }, nested: { AppInfo: { fields: { appid: { type: "uint32", id: 1 }, access_token: { type: "uint64", id: 2 }, only_public_obsolete: { type: "bool", id: 3 } } }, PackageInfo: { fields: { packageid: { type: "uint32", id: 1 }, access_token: { type: "uint64", id: 2 } } } } }, CMsgClientPICSProductInfoResponse: { edition: "proto2", options: { "(msgpool_hard_limit)": 0 }, fields: { apps: { rule: "repeated", type: ".CMsgClientPICSProductInfoResponse.AppInfo", id: 1 }, unknown_appids: { rule: "repeated", type: "uint32", id: 2 }, packages: { rule: "repeated", type: ".CMsgClientPICSProductInfoResponse.PackageInfo", id: 3 }, unknown_packageids: { rule: "repeated", type: "uint32", id: 4 }, meta_data_only: { type: "bool", id: 5 }, response_pending: { type: "bool", id: 6 }, http_min_size: { type: "uint32", id: 7 }, http_host: { type: "string", id: 8 } }, nested: { AppInfo: { fields: { appid: { type: "uint32", id: 1 }, change_number: { type: "uint32", id: 2 }, missing_token: { type: "bool", id: 3 }, sha: { type: "bytes", id: 4 }, buffer: { type: "bytes", id: 5 }, only_public: { type: "bool", id: 6 }, size: { type: "uint32", id: 7 } } }, PackageInfo: { fields: { packageid: { type: "uint32", id: 1 }, change_number: { type: "uint32", id: 2 }, missing_token: { type: "bool", id: 3 }, sha: { type: "bytes", id: 4 }, buffer: { type: "bytes", id: 5 }, size: { type: "uint32", id: 6 } } } } }, CMsgClientGetDepotDecryptionKey: { edition: "proto2", fields: { depot_id: { type: "uint32", id: 1 }, app_id: { type: "uint32", id: 2 } } }, CMsgClientGetDepotDecryptionKeyResponse: { edition: "proto2", fields: { eresult: { type: "int32", id: 1, options: { default: 2 } }, depot_id: { type: "uint32", id: 2 }, depot_encryption_key: { type: "bytes", id: 3 } } }, CContentServerDirectory_GetServersForSteamPipe_Request: { edition: "proto2", fields: { cell_id: { type: "uint32", id: 1 }, max_servers: { type: "uint32", id: 2, options: { default: 20 } }, ip_override: { type: "string", id: 3, options: { default: "" } }, launcher_type: { type: "int32", id: 4, options: { default: 0 } }, ipv6_public: { type: "string", id: 5, options: { default: "" } }, current_connections: { rule: "repeated", type: ".CContentServerDirectory_ConnectedSteamPipeServerInfo", id: 6 } } }, CContentServerDirectory_ConnectedSteamPipeServerInfo: { edition: "proto2", fields: { type: { type: "string", id: 1 }, source_id: { type: "int32", id: 2 }, hostname: { type: "string", id: 3 } } }, CContentServerDirectory_GetServersForSteamPipe_Response: { edition: "proto2", fields: { servers: { rule: "repeated", type: ".CContentServerDirectory_ServerInfo", id: 1 }, no_change: { type: "bool", id: 2 } } }, CContentServerDirectory_ServerInfo: { edition: "proto2", fields: { type: { type: "string", id: 1 }, source_id: { type: "int32", id: 2 }, cell_id: { type: "int32", id: 3 }, load: { type: "int32", id: 4 }, weighted_load: { type: "float", id: 5 }, num_entries_in_client_list: { type: "int32", id: 6 }, steam_china_only: { type: "bool", id: 7 }, host: { type: "string", id: 8 }, vhost: { type: "string", id: 9 }, use_as_proxy: { type: "bool", id: 10 }, proxy_request_path_template: { type: "string", id: 11 }, https_support: { type: "string", id: 12 }, allowed_app_ids: { rule: "repeated", type: "uint32", id: 13 }, priority_class: { type: "uint32", id: 15 }, bypass_proxies_of_type: { rule: "repeated", type: "string", id: 16 }, group: { type: "string", id: 17 } } }, CContentServerDirectory_GetManifestRequestCode_Request: { edition: "proto2", fields: { app_id: { type: "uint32", id: 1 }, depot_id: { type: "uint32", id: 2 }, manifest_id: { type: "uint64", id: 3 }, app_branch: { type: "string", id: 4 }, branch_password_hash: { type: "string", id: 5 } } }, CContentServerDirectory_GetManifestRequestCode_Response: { edition: "proto2", fields: { manifest_request_code: { type: "uint64", id: 1 } } }, CContentServerDirectory_GetCDNAuthToken_Request: { edition: "proto2", fields: { depot_id: { type: "uint32", id: 1 }, host_name: { type: "string", id: 2 }, app_id: { type: "uint32", id: 3 } } }, CContentServerDirectory_GetCDNAuthToken_Response: { edition: "proto2", fields: { token: { type: "string", id: 1 }, expiration_time: { type: "uint32", id: 2 } } }, ContentManifestPayload: { edition: "proto2", fields: { mappings: { rule: "repeated", type: ".ContentManifestPayload.FileMapping", id: 1 } }, nested: { FileMapping: { fields: { filename: { type: "string", id: 1 }, size: { type: "uint64", id: 2 }, flags: { type: "uint32", id: 3 }, sha_filename: { type: "bytes", id: 4 }, sha_content: { type: "bytes", id: 5 }, chunks: { rule: "repeated", type: ".ContentManifestPayload.FileMapping.ChunkData", id: 6 }, linktarget: { type: "string", id: 7 } }, nested: { ChunkData: { fields: { sha: { type: "bytes", id: 1 }, crc: { type: "fixed32", id: 2 }, offset: { type: "uint64", id: 3 }, cb_original: { type: "uint32", id: 4 }, cb_compressed: { type: "uint32", id: 5 } } } } } } }, ContentManifestMetadata: { edition: "proto2", fields: { depot_id: { type: "uint32", id: 1 }, gid_manifest: { type: "uint64", id: 2 }, creation_time: { type: "uint32", id: 3 }, filenames_encrypted: { type: "bool", id: 4 }, cb_disk_original: { type: "uint64", id: 5 }, cb_disk_compressed: { type: "uint64", id: 6 }, unique_chunks: { type: "uint32", id: 7 }, crc_encrypted: { type: "uint32", id: 8 }, crc_clear: { type: "uint32", id: 9 } } }, ContentManifestSignature: { edition: "proto2", fields: { signature: { type: "bytes", id: 1 } } }, CMsgClientLoggedOff: { edition: "proto2", fields: { eresult: { type: "int32", id: 1, options: { default: 2 } } } }, CMsgClientHeartBeat: { edition: "proto2", fields: { send_reply: { type: "bool", id: 1 } } }, CMsgClientHello: { edition: "proto2", fields: { protocol_version: { type: "uint32", id: 1 } } }, CAuthentication_AccessToken_GenerateForApp_Request: { edition: "proto2", fields: { refresh_token: { type: "string", id: 1 }, steamid: { type: "fixed64", id: 2 }, renewal_type: { type: ".ETokenRenewalType", id: 3, options: { default: "k_ETokenRenewalType_None" } } } }, ETokenRenewalType: { edition: "proto2", values: { k_ETokenRenewalType_None: 0, k_ETokenRenewalType_Allow: 1 } }, CAuthentication_AccessToken_GenerateForApp_Response: { edition: "proto2", fields: { access_token: { type: "string", id: 1 }, refresh_token: { type: "string", id: 2 } } } } };
  }
});

// src/steam/proto.js
var import_light, root, T, enc, dec, decBytes;
var init_proto = __esm({
  "src/steam/proto.js"() {
    import_light = __toESM(require_light(), 1);
    init_proto_gen();
    root = import_light.default.Root.fromJSON(proto_gen_default);
    T = (n) => root.lookupType(n);
    enc = (name, obj) => {
      const t = T(name);
      const m = t.fromObject(obj);
      return t.encode(m).finish();
    };
    dec = (name, bytes2) => {
      const t = T(name);
      return t.toObject(t.decode(bytes2), { longs: String, enums: Number, defaults: true, arrays: true });
    };
    decBytes = (name, bytes2) => {
      const t = T(name);
      return t.toObject(t.decode(bytes2), { longs: String, enums: Number, defaults: true, arrays: true });
    };
  }
});

// src/steam/cm.js
var EMSG, PROTO, ERESULT, eresultName, CM;
var init_cm = __esm({
  "src/steam/cm.js"() {
    init_esm();
    init_proto();
    EMSG = { Multi: 1, ServiceMethod: 146, ServiceMethodResponse: 147, ServiceMethodCallFromClient: 151, ClientHeartBeat: 703, ClientLogOff: 706, ClientLogOnResponse: 751, ClientLoggedOff: 757, ClientGetDepotDecryptionKey: 5438, ClientGetDepotDecryptionKeyResponse: 5439, ClientLogon: 5514, ClientPICSProductInfoRequest: 8903, ClientPICSProductInfoResponse: 8904, ClientPICSAccessTokenRequest: 8905, ClientPICSAccessTokenResponse: 8906, ServiceMethodCallFromClientNonAuthed: 9804, ClientHello: 9805 };
    PROTO = 2147483648;
    ERESULT = { OK: 1, Fail: 2, InvalidPassword: 5, AccessDenied: 15, Timeout: 16, TwoFactorCodeMismatch: 88, InvalidLoginAuthCode: 65, RateLimitExceeded: 84 };
    eresultName = (n) => Object.keys(ERESULT).find((k) => ERESULT[k] === n) || "EResult " + n;
    CM = class {
      constructor({ log = () => {
      }, WS = globalThis.WebSocket } = {}) {
        this.log = log;
        this.WS = WS;
        this.ws = null;
        this.sessionId = 0;
        this.steamId = "0";
        this.jobs = /* @__PURE__ */ new Map();
        this.nextJob = 1n;
        this.waiters = [];
        this.heartbeat = null;
        this.onClose = null;
      }
      open(url, timeoutMs = 12e3) {
        return new Promise((resolve, reject) => {
          let done = false;
          const ws = new this.WS(url);
          ws.binaryType = "arraybuffer";
          const timer = setTimeout(() => {
            if (!done) {
              done = true;
              try {
                ws.close();
              } catch {
              }
              reject(new Error("connect timeout"));
            }
          }, timeoutMs);
          ws.onopen = () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            this.ws = ws;
            resolve();
          };
          ws.onerror = () => {
            if (!done) {
              done = true;
              clearTimeout(timer);
              reject(new Error("websocket error"));
            }
          };
          ws.onclose = (e) => {
            clearTimeout(timer);
            if (!done) {
              done = true;
              reject(new Error("closed before open (code " + (e && e.code) + ")"));
              return;
            }
            this._closed(e);
          };
          ws.onmessage = (e) => {
            try {
              this._packet(new Uint8Array(e.data));
            } catch (err2) {
              this.log("cm: bad packet " + err2.message);
            }
          };
        });
      }
      _closed(e) {
        this.ws = null;
        clearInterval(this.heartbeat);
        for (const [, j] of this.jobs) j.reject(new Error("connection closed"));
        this.jobs.clear();
        if (this.onClose) this.onClose(e);
      }
      close() {
        clearInterval(this.heartbeat);
        try {
          this.ws && this.ws.close();
        } catch {
        }
      }
      startHeartbeat(seconds) {
        clearInterval(this.heartbeat);
        this.heartbeat = setInterval(() => {
          try {
            this.send(EMSG.ClientHeartBeat, "CMsgClientHeartBeat", {});
          } catch {
          }
        }, Math.max(5, seconds || 30) * 1e3);
      }
      _frame(emsg, header, body) {
        const h = enc("CMsgProtoBufHeader", header);
        const out = new Uint8Array(8 + h.length + body.length);
        const dv = new DataView(out.buffer);
        dv.setUint32(0, (emsg | PROTO) >>> 0, true);
        dv.setUint32(4, h.length, true);
        out.set(h, 8);
        out.set(body, 8 + h.length);
        return out;
      }
      send(emsg, bodyType, body, header = {}) {
        if (!this.ws) throw new Error("not connected");
        const hdr = { steamid: this.steamId, client_sessionid: this.sessionId, ...header };
        this.ws.send(this._frame(emsg, hdr, bodyType ? enc(bodyType, body) : new Uint8Array(0)));
      }
      // Send and wait for the reply carrying our job id. `many` lets a handler collect several replies.
      request(emsg, bodyType, body, respType, { header = {}, timeoutMs = 3e4, until = null } = {}) {
        return new Promise((resolve, reject) => {
          const id = (this.nextJob++).toString();
          const parts = [];
          const timer = setTimeout(() => {
            this.jobs.delete(id);
            reject(new Error("timeout waiting for reply to emsg " + emsg));
          }, timeoutMs);
          this.jobs.set(id, {
            reject: (e) => {
              clearTimeout(timer);
              reject(e);
            },
            got: (h, b) => {
              const msg = respType ? dec(respType, b) : null;
              parts.push({ header: h, body: msg });
              if (until && !until(msg)) return;
              clearTimeout(timer);
              this.jobs.delete(id);
              resolve(until ? parts : parts[0]);
            }
          });
          try {
            this.send(emsg, bodyType, body, { jobid_source: id, ...header });
          } catch (e) {
            clearTimeout(timer);
            this.jobs.delete(id);
            reject(e);
          }
        });
      }
      // Unified service call, e.g. service('Authentication.GetPasswordRSAPublicKey#1', 'CAuthentication_..._Request', {...}, '..._Response')
      async service(method, reqType, req, respType, { authed = true, timeoutMs } = {}) {
        const r3 = await this.request(authed ? EMSG.ServiceMethodCallFromClient : EMSG.ServiceMethodCallFromClientNonAuthed, reqType, req, respType, { header: { target_job_name: method }, timeoutMs });
        const eresult = r3.header.eresult === void 0 ? 1 : r3.header.eresult;
        if (eresult !== 1) {
          const e = new Error(method + " failed: " + eresultName(eresult) + (r3.header.error_message ? " (" + r3.header.error_message + ")" : ""));
          e.eresult = eresult;
          throw e;
        }
        return r3.body;
      }
      waitFor(emsg, timeoutMs = 3e4) {
        return new Promise((resolve, reject) => {
          const w = { emsg, resolve: (m) => {
            clearTimeout(w.timer);
            resolve(m);
          } };
          w.timer = setTimeout(() => {
            this.waiters = this.waiters.filter((x) => x !== w);
            reject(new Error("timeout waiting for emsg " + emsg));
          }, timeoutMs);
          this.waiters.push(w);
        });
      }
      _packet(buf) {
        const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        const raw = dv.getUint32(0, true);
        const emsg = (raw & ~PROTO) >>> 0;
        if (!(raw & PROTO)) return;
        const hl = dv.getUint32(4, true);
        const header = dec("CMsgProtoBufHeader", buf.subarray(8, 8 + hl));
        const body = buf.subarray(8 + hl);
        if (emsg === EMSG.Multi) {
          this._multi(body);
          return;
        }
        this._dispatch(emsg, header, body);
      }
      _multi(body) {
        const m = dec("CMsgMulti", body);
        let data = new Uint8Array(m.message_body);
        if (m.size_unzipped) data = gunzipSync(data);
        const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
        for (let p = 0; p + 4 <= data.length; ) {
          const len = dv.getUint32(p, true);
          p += 4;
          this._packet(data.subarray(p, p + len));
          p += len;
        }
      }
      _dispatch(emsg, header, body) {
        if (header.client_sessionid && emsg === EMSG.ClientLogOnResponse) {
          this.sessionId = header.client_sessionid;
          this.steamId = String(header.steamid);
        }
        const tgt = String(header.jobid_target);
        const job = this.jobs.get(tgt);
        if (job) {
          try {
            job.got(header, body);
          } catch (e) {
            job.reject(e);
          }
          return;
        }
        const i = this.waiters.findIndex((w) => w.emsg === emsg);
        if (i >= 0) {
          const [w] = this.waiters.splice(i, 1);
          w.resolve({ header, body });
          return;
        }
        if (emsg === EMSG.ClientLoggedOff) this.log("steam: logged off");
      }
    };
  }
});

// node_modules/aes-js/index.js
var require_aes_js = __commonJS({
  "node_modules/aes-js/index.js"(exports, module) {
    (function(root2) {
      "use strict";
      function checkInt(value) {
        return parseInt(value) === value;
      }
      function checkInts(arrayish) {
        if (!checkInt(arrayish.length)) {
          return false;
        }
        for (var i = 0; i < arrayish.length; i++) {
          if (!checkInt(arrayish[i]) || arrayish[i] < 0 || arrayish[i] > 255) {
            return false;
          }
        }
        return true;
      }
      function coerceArray(arg, copy) {
        if (arg.buffer && arg.name === "Uint8Array") {
          if (copy) {
            if (arg.slice) {
              arg = arg.slice();
            } else {
              arg = Array.prototype.slice.call(arg);
            }
          }
          return arg;
        }
        if (Array.isArray(arg)) {
          if (!checkInts(arg)) {
            throw new Error("Array contains invalid value: " + arg);
          }
          return new Uint8Array(arg);
        }
        if (checkInt(arg.length) && checkInts(arg)) {
          return new Uint8Array(arg);
        }
        throw new Error("unsupported array-like object");
      }
      function createArray(length) {
        return new Uint8Array(length);
      }
      function copyArray(sourceArray, targetArray, targetStart, sourceStart, sourceEnd) {
        if (sourceStart != null || sourceEnd != null) {
          if (sourceArray.slice) {
            sourceArray = sourceArray.slice(sourceStart, sourceEnd);
          } else {
            sourceArray = Array.prototype.slice.call(sourceArray, sourceStart, sourceEnd);
          }
        }
        targetArray.set(sourceArray, targetStart);
      }
      var convertUtf8 = /* @__PURE__ */ (function() {
        function toBytes(text) {
          var result = [], i = 0;
          text = encodeURI(text);
          while (i < text.length) {
            var c = text.charCodeAt(i++);
            if (c === 37) {
              result.push(parseInt(text.substr(i, 2), 16));
              i += 2;
            } else {
              result.push(c);
            }
          }
          return coerceArray(result);
        }
        function fromBytes(bytes2) {
          var result = [], i = 0;
          while (i < bytes2.length) {
            var c = bytes2[i];
            if (c < 128) {
              result.push(String.fromCharCode(c));
              i++;
            } else if (c > 191 && c < 224) {
              result.push(String.fromCharCode((c & 31) << 6 | bytes2[i + 1] & 63));
              i += 2;
            } else {
              result.push(String.fromCharCode((c & 15) << 12 | (bytes2[i + 1] & 63) << 6 | bytes2[i + 2] & 63));
              i += 3;
            }
          }
          return result.join("");
        }
        return {
          toBytes,
          fromBytes
        };
      })();
      var convertHex = /* @__PURE__ */ (function() {
        function toBytes(text) {
          var result = [];
          for (var i = 0; i < text.length; i += 2) {
            result.push(parseInt(text.substr(i, 2), 16));
          }
          return result;
        }
        var Hex = "0123456789abcdef";
        function fromBytes(bytes2) {
          var result = [];
          for (var i = 0; i < bytes2.length; i++) {
            var v = bytes2[i];
            result.push(Hex[(v & 240) >> 4] + Hex[v & 15]);
          }
          return result.join("");
        }
        return {
          toBytes,
          fromBytes
        };
      })();
      var numberOfRounds = { 16: 10, 24: 12, 32: 14 };
      var rcon = [1, 2, 4, 8, 16, 32, 64, 128, 27, 54, 108, 216, 171, 77, 154, 47, 94, 188, 99, 198, 151, 53, 106, 212, 179, 125, 250, 239, 197, 145];
      var S2 = [99, 124, 119, 123, 242, 107, 111, 197, 48, 1, 103, 43, 254, 215, 171, 118, 202, 130, 201, 125, 250, 89, 71, 240, 173, 212, 162, 175, 156, 164, 114, 192, 183, 253, 147, 38, 54, 63, 247, 204, 52, 165, 229, 241, 113, 216, 49, 21, 4, 199, 35, 195, 24, 150, 5, 154, 7, 18, 128, 226, 235, 39, 178, 117, 9, 131, 44, 26, 27, 110, 90, 160, 82, 59, 214, 179, 41, 227, 47, 132, 83, 209, 0, 237, 32, 252, 177, 91, 106, 203, 190, 57, 74, 76, 88, 207, 208, 239, 170, 251, 67, 77, 51, 133, 69, 249, 2, 127, 80, 60, 159, 168, 81, 163, 64, 143, 146, 157, 56, 245, 188, 182, 218, 33, 16, 255, 243, 210, 205, 12, 19, 236, 95, 151, 68, 23, 196, 167, 126, 61, 100, 93, 25, 115, 96, 129, 79, 220, 34, 42, 144, 136, 70, 238, 184, 20, 222, 94, 11, 219, 224, 50, 58, 10, 73, 6, 36, 92, 194, 211, 172, 98, 145, 149, 228, 121, 231, 200, 55, 109, 141, 213, 78, 169, 108, 86, 244, 234, 101, 122, 174, 8, 186, 120, 37, 46, 28, 166, 180, 198, 232, 221, 116, 31, 75, 189, 139, 138, 112, 62, 181, 102, 72, 3, 246, 14, 97, 53, 87, 185, 134, 193, 29, 158, 225, 248, 152, 17, 105, 217, 142, 148, 155, 30, 135, 233, 206, 85, 40, 223, 140, 161, 137, 13, 191, 230, 66, 104, 65, 153, 45, 15, 176, 84, 187, 22];
      var Si = [82, 9, 106, 213, 48, 54, 165, 56, 191, 64, 163, 158, 129, 243, 215, 251, 124, 227, 57, 130, 155, 47, 255, 135, 52, 142, 67, 68, 196, 222, 233, 203, 84, 123, 148, 50, 166, 194, 35, 61, 238, 76, 149, 11, 66, 250, 195, 78, 8, 46, 161, 102, 40, 217, 36, 178, 118, 91, 162, 73, 109, 139, 209, 37, 114, 248, 246, 100, 134, 104, 152, 22, 212, 164, 92, 204, 93, 101, 182, 146, 108, 112, 72, 80, 253, 237, 185, 218, 94, 21, 70, 87, 167, 141, 157, 132, 144, 216, 171, 0, 140, 188, 211, 10, 247, 228, 88, 5, 184, 179, 69, 6, 208, 44, 30, 143, 202, 63, 15, 2, 193, 175, 189, 3, 1, 19, 138, 107, 58, 145, 17, 65, 79, 103, 220, 234, 151, 242, 207, 206, 240, 180, 230, 115, 150, 172, 116, 34, 231, 173, 53, 133, 226, 249, 55, 232, 28, 117, 223, 110, 71, 241, 26, 113, 29, 41, 197, 137, 111, 183, 98, 14, 170, 24, 190, 27, 252, 86, 62, 75, 198, 210, 121, 32, 154, 219, 192, 254, 120, 205, 90, 244, 31, 221, 168, 51, 136, 7, 199, 49, 177, 18, 16, 89, 39, 128, 236, 95, 96, 81, 127, 169, 25, 181, 74, 13, 45, 229, 122, 159, 147, 201, 156, 239, 160, 224, 59, 77, 174, 42, 245, 176, 200, 235, 187, 60, 131, 83, 153, 97, 23, 43, 4, 126, 186, 119, 214, 38, 225, 105, 20, 99, 85, 33, 12, 125];
      var T1 = [3328402341, 4168907908, 4000806809, 4135287693, 4294111757, 3597364157, 3731845041, 2445657428, 1613770832, 33620227, 3462883241, 1445669757, 3892248089, 3050821474, 1303096294, 3967186586, 2412431941, 528646813, 2311702848, 4202528135, 4026202645, 2992200171, 2387036105, 4226871307, 1101901292, 3017069671, 1604494077, 1169141738, 597466303, 1403299063, 3832705686, 2613100635, 1974974402, 3791519004, 1033081774, 1277568618, 1815492186, 2118074177, 4126668546, 2211236943, 1748251740, 1369810420, 3521504564, 4193382664, 3799085459, 2883115123, 1647391059, 706024767, 134480908, 2512897874, 1176707941, 2646852446, 806885416, 932615841, 168101135, 798661301, 235341577, 605164086, 461406363, 3756188221, 3454790438, 1311188841, 2142417613, 3933566367, 302582043, 495158174, 1479289972, 874125870, 907746093, 3698224818, 3025820398, 1537253627, 2756858614, 1983593293, 3084310113, 2108928974, 1378429307, 3722699582, 1580150641, 327451799, 2790478837, 3117535592, 0, 3253595436, 1075847264, 3825007647, 2041688520, 3059440621, 3563743934, 2378943302, 1740553945, 1916352843, 2487896798, 2555137236, 2958579944, 2244988746, 3151024235, 3320835882, 1336584933, 3992714006, 2252555205, 2588757463, 1714631509, 293963156, 2319795663, 3925473552, 67240454, 4269768577, 2689618160, 2017213508, 631218106, 1269344483, 2723238387, 1571005438, 2151694528, 93294474, 1066570413, 563977660, 1882732616, 4059428100, 1673313503, 2008463041, 2950355573, 1109467491, 537923632, 3858759450, 4260623118, 3218264685, 2177748300, 403442708, 638784309, 3287084079, 3193921505, 899127202, 2286175436, 773265209, 2479146071, 1437050866, 4236148354, 2050833735, 3362022572, 3126681063, 840505643, 3866325909, 3227541664, 427917720, 2655997905, 2749160575, 1143087718, 1412049534, 999329963, 193497219, 2353415882, 3354324521, 1807268051, 672404540, 2816401017, 3160301282, 369822493, 2916866934, 3688947771, 1681011286, 1949973070, 336202270, 2454276571, 201721354, 1210328172, 3093060836, 2680341085, 3184776046, 1135389935, 3294782118, 965841320, 831886756, 3554993207, 4068047243, 3588745010, 2345191491, 1849112409, 3664604599, 26054028, 2983581028, 2622377682, 1235855840, 3630984372, 2891339514, 4092916743, 3488279077, 3395642799, 4101667470, 1202630377, 268961816, 1874508501, 4034427016, 1243948399, 1546530418, 941366308, 1470539505, 1941222599, 2546386513, 3421038627, 2715671932, 3899946140, 1042226977, 2521517021, 1639824860, 227249030, 260737669, 3765465232, 2084453954, 1907733956, 3429263018, 2420656344, 100860677, 4160157185, 470683154, 3261161891, 1781871967, 2924959737, 1773779408, 394692241, 2579611992, 974986535, 664706745, 3655459128, 3958962195, 731420851, 571543859, 3530123707, 2849626480, 126783113, 865375399, 765172662, 1008606754, 361203602, 3387549984, 2278477385, 2857719295, 1344809080, 2782912378, 59542671, 1503764984, 160008576, 437062935, 1707065306, 3622233649, 2218934982, 3496503480, 2185314755, 697932208, 1512910199, 504303377, 2075177163, 2824099068, 1841019862, 739644986];
      var T2 = [2781242211, 2230877308, 2582542199, 2381740923, 234877682, 3184946027, 2984144751, 1418839493, 1348481072, 50462977, 2848876391, 2102799147, 434634494, 1656084439, 3863849899, 2599188086, 1167051466, 2636087938, 1082771913, 2281340285, 368048890, 3954334041, 3381544775, 201060592, 3963727277, 1739838676, 4250903202, 3930435503, 3206782108, 4149453988, 2531553906, 1536934080, 3262494647, 484572669, 2923271059, 1783375398, 1517041206, 1098792767, 49674231, 1334037708, 1550332980, 4098991525, 886171109, 150598129, 2481090929, 1940642008, 1398944049, 1059722517, 201851908, 1385547719, 1699095331, 1587397571, 674240536, 2704774806, 252314885, 3039795866, 151914247, 908333586, 2602270848, 1038082786, 651029483, 1766729511, 3447698098, 2682942837, 454166793, 2652734339, 1951935532, 775166490, 758520603, 3000790638, 4004797018, 4217086112, 4137964114, 1299594043, 1639438038, 3464344499, 2068982057, 1054729187, 1901997871, 2534638724, 4121318227, 1757008337, 0, 750906861, 1614815264, 535035132, 3363418545, 3988151131, 3201591914, 1183697867, 3647454910, 1265776953, 3734260298, 3566750796, 3903871064, 1250283471, 1807470800, 717615087, 3847203498, 384695291, 3313910595, 3617213773, 1432761139, 2484176261, 3481945413, 283769337, 100925954, 2180939647, 4037038160, 1148730428, 3123027871, 3813386408, 4087501137, 4267549603, 3229630528, 2315620239, 2906624658, 3156319645, 1215313976, 82966005, 3747855548, 3245848246, 1974459098, 1665278241, 807407632, 451280895, 251524083, 1841287890, 1283575245, 337120268, 891687699, 801369324, 3787349855, 2721421207, 3431482436, 959321879, 1469301956, 4065699751, 2197585534, 1199193405, 2898814052, 3887750493, 724703513, 2514908019, 2696962144, 2551808385, 3516813135, 2141445340, 1715741218, 2119445034, 2872807568, 2198571144, 3398190662, 700968686, 3547052216, 1009259540, 2041044702, 3803995742, 487983883, 1991105499, 1004265696, 1449407026, 1316239930, 504629770, 3683797321, 168560134, 1816667172, 3837287516, 1570751170, 1857934291, 4014189740, 2797888098, 2822345105, 2754712981, 936633572, 2347923833, 852879335, 1133234376, 1500395319, 3084545389, 2348912013, 1689376213, 3533459022, 3762923945, 3034082412, 4205598294, 133428468, 634383082, 2949277029, 2398386810, 3913789102, 403703816, 3580869306, 2297460856, 1867130149, 1918643758, 607656988, 4049053350, 3346248884, 1368901318, 600565992, 2090982877, 2632479860, 557719327, 3717614411, 3697393085, 2249034635, 2232388234, 2430627952, 1115438654, 3295786421, 2865522278, 3633334344, 84280067, 33027830, 303828494, 2747425121, 1600795957, 4188952407, 3496589753, 2434238086, 1486471617, 658119965, 3106381470, 953803233, 334231800, 3005978776, 857870609, 3151128937, 1890179545, 2298973838, 2805175444, 3056442267, 574365214, 2450884487, 550103529, 1233637070, 4289353045, 2018519080, 2057691103, 2399374476, 4166623649, 2148108681, 387583245, 3664101311, 836232934, 3330556482, 3100665960, 3280093505, 2955516313, 2002398509, 287182607, 3413881008, 4238890068, 3597515707, 975967766];
      var T3 = [1671808611, 2089089148, 2006576759, 2072901243, 4061003762, 1807603307, 1873927791, 3310653893, 810573872, 16974337, 1739181671, 729634347, 4263110654, 3613570519, 2883997099, 1989864566, 3393556426, 2191335298, 3376449993, 2106063485, 4195741690, 1508618841, 1204391495, 4027317232, 2917941677, 3563566036, 2734514082, 2951366063, 2629772188, 2767672228, 1922491506, 3227229120, 3082974647, 4246528509, 2477669779, 644500518, 911895606, 1061256767, 4144166391, 3427763148, 878471220, 2784252325, 3845444069, 4043897329, 1905517169, 3631459288, 827548209, 356461077, 67897348, 3344078279, 593839651, 3277757891, 405286936, 2527147926, 84871685, 2595565466, 118033927, 305538066, 2157648768, 3795705826, 3945188843, 661212711, 2999812018, 1973414517, 152769033, 2208177539, 745822252, 439235610, 455947803, 1857215598, 1525593178, 2700827552, 1391895634, 994932283, 3596728278, 3016654259, 695947817, 3812548067, 795958831, 2224493444, 1408607827, 3513301457, 0, 3979133421, 543178784, 4229948412, 2982705585, 1542305371, 1790891114, 3410398667, 3201918910, 961245753, 1256100938, 1289001036, 1491644504, 3477767631, 3496721360, 4012557807, 2867154858, 4212583931, 1137018435, 1305975373, 861234739, 2241073541, 1171229253, 4178635257, 33948674, 2139225727, 1357946960, 1011120188, 2679776671, 2833468328, 1374921297, 2751356323, 1086357568, 2408187279, 2460827538, 2646352285, 944271416, 4110742005, 3168756668, 3066132406, 3665145818, 560153121, 271589392, 4279952895, 4077846003, 3530407890, 3444343245, 202643468, 322250259, 3962553324, 1608629855, 2543990167, 1154254916, 389623319, 3294073796, 2817676711, 2122513534, 1028094525, 1689045092, 1575467613, 422261273, 1939203699, 1621147744, 2174228865, 1339137615, 3699352540, 577127458, 712922154, 2427141008, 2290289544, 1187679302, 3995715566, 3100863416, 339486740, 3732514782, 1591917662, 186455563, 3681988059, 3762019296, 844522546, 978220090, 169743370, 1239126601, 101321734, 611076132, 1558493276, 3260915650, 3547250131, 2901361580, 1655096418, 2443721105, 2510565781, 3828863972, 2039214713, 3878868455, 3359869896, 928607799, 1840765549, 2374762893, 3580146133, 1322425422, 2850048425, 1823791212, 1459268694, 4094161908, 3928346602, 1706019429, 2056189050, 2934523822, 135794696, 3134549946, 2022240376, 628050469, 779246638, 472135708, 2800834470, 3032970164, 3327236038, 3894660072, 3715932637, 1956440180, 522272287, 1272813131, 3185336765, 2340818315, 2323976074, 1888542832, 1044544574, 3049550261, 1722469478, 1222152264, 50660867, 4127324150, 236067854, 1638122081, 895445557, 1475980887, 3117443513, 2257655686, 3243809217, 489110045, 2662934430, 3778599393, 4162055160, 2561878936, 288563729, 1773916777, 3648039385, 2391345038, 2493985684, 2612407707, 505560094, 2274497927, 3911240169, 3460925390, 1442818645, 678973480, 3749357023, 2358182796, 2717407649, 2306869641, 219617805, 3218761151, 3862026214, 1120306242, 1756942440, 1103331905, 2578459033, 762796589, 252780047, 2966125488, 1425844308, 3151392187, 372911126];
      var T4 = [1667474886, 2088535288, 2004326894, 2071694838, 4075949567, 1802223062, 1869591006, 3318043793, 808472672, 16843522, 1734846926, 724270422, 4278065639, 3621216949, 2880169549, 1987484396, 3402253711, 2189597983, 3385409673, 2105378810, 4210693615, 1499065266, 1195886990, 4042263547, 2913856577, 3570689971, 2728590687, 2947541573, 2627518243, 2762274643, 1920112356, 3233831835, 3082273397, 4261223649, 2475929149, 640051788, 909531756, 1061110142, 4160160501, 3435941763, 875846760, 2779116625, 3857003729, 4059105529, 1903268834, 3638064043, 825316194, 353713962, 67374088, 3351728789, 589522246, 3284360861, 404236336, 2526454071, 84217610, 2593830191, 117901582, 303183396, 2155911963, 3806477791, 3958056653, 656894286, 2998062463, 1970642922, 151591698, 2206440989, 741110872, 437923380, 454765878, 1852748508, 1515908788, 2694904667, 1381168804, 993742198, 3604373943, 3014905469, 690584402, 3823320797, 791638366, 2223281939, 1398011302, 3520161977, 0, 3991743681, 538992704, 4244381667, 2981218425, 1532751286, 1785380564, 3419096717, 3200178535, 960056178, 1246420628, 1280103576, 1482221744, 3486468741, 3503319995, 4025428677, 2863326543, 4227536621, 1128514950, 1296947098, 859002214, 2240123921, 1162203018, 4193849577, 33687044, 2139062782, 1347481760, 1010582648, 2678045221, 2829640523, 1364325282, 2745433693, 1077985408, 2408548869, 2459086143, 2644360225, 943212656, 4126475505, 3166494563, 3065430391, 3671750063, 555836226, 269496352, 4294908645, 4092792573, 3537006015, 3452783745, 202118168, 320025894, 3974901699, 1600119230, 2543297077, 1145359496, 387397934, 3301201811, 2812801621, 2122220284, 1027426170, 1684319432, 1566435258, 421079858, 1936954854, 1616945344, 2172753945, 1330631070, 3705438115, 572679748, 707427924, 2425400123, 2290647819, 1179044492, 4008585671, 3099120491, 336870440, 3739122087, 1583276732, 185277718, 3688593069, 3772791771, 842159716, 976899700, 168435220, 1229577106, 101059084, 606366792, 1549591736, 3267517855, 3553849021, 2897014595, 1650632388, 2442242105, 2509612081, 3840161747, 2038008818, 3890688725, 3368567691, 926374254, 1835907034, 2374863873, 3587531953, 1313788572, 2846482505, 1819063512, 1448540844, 4109633523, 3941213647, 1701162954, 2054852340, 2930698567, 134748176, 3132806511, 2021165296, 623210314, 774795868, 471606328, 2795958615, 3031746419, 3334885783, 3907527627, 3722280097, 1953799400, 522133822, 1263263126, 3183336545, 2341176845, 2324333839, 1886425312, 1044267644, 3048588401, 1718004428, 1212733584, 50529542, 4143317495, 235803164, 1633788866, 892690282, 1465383342, 3115962473, 2256965911, 3250673817, 488449850, 2661202215, 3789633753, 4177007595, 2560144171, 286339874, 1768537042, 3654906025, 2391705863, 2492770099, 2610673197, 505291324, 2273808917, 3924369609, 3469625735, 1431699370, 673740880, 3755965093, 2358021891, 2711746649, 2307489801, 218961690, 3217021541, 3873845719, 1111672452, 1751693520, 1094828930, 2576986153, 757954394, 252645662, 2964376443, 1414855848, 3149649517, 370555436];
      var T5 = [1374988112, 2118214995, 437757123, 975658646, 1001089995, 530400753, 2902087851, 1273168787, 540080725, 2910219766, 2295101073, 4110568485, 1340463100, 3307916247, 641025152, 3043140495, 3736164937, 632953703, 1172967064, 1576976609, 3274667266, 2169303058, 2370213795, 1809054150, 59727847, 361929877, 3211623147, 2505202138, 3569255213, 1484005843, 1239443753, 2395588676, 1975683434, 4102977912, 2572697195, 666464733, 3202437046, 4035489047, 3374361702, 2110667444, 1675577880, 3843699074, 2538681184, 1649639237, 2976151520, 3144396420, 4269907996, 4178062228, 1883793496, 2403728665, 2497604743, 1383856311, 2876494627, 1917518562, 3810496343, 1716890410, 3001755655, 800440835, 2261089178, 3543599269, 807962610, 599762354, 33778362, 3977675356, 2328828971, 2809771154, 4077384432, 1315562145, 1708848333, 101039829, 3509871135, 3299278474, 875451293, 2733856160, 92987698, 2767645557, 193195065, 1080094634, 1584504582, 3178106961, 1042385657, 2531067453, 3711829422, 1306967366, 2438237621, 1908694277, 67556463, 1615861247, 429456164, 3602770327, 2302690252, 1742315127, 2968011453, 126454664, 3877198648, 2043211483, 2709260871, 2084704233, 4169408201, 0, 159417987, 841739592, 504459436, 1817866830, 4245618683, 260388950, 1034867998, 908933415, 168810852, 1750902305, 2606453969, 607530554, 202008497, 2472011535, 3035535058, 463180190, 2160117071, 1641816226, 1517767529, 470948374, 3801332234, 3231722213, 1008918595, 303765277, 235474187, 4069246893, 766945465, 337553864, 1475418501, 2943682380, 4003061179, 2743034109, 4144047775, 1551037884, 1147550661, 1543208500, 2336434550, 3408119516, 3069049960, 3102011747, 3610369226, 1113818384, 328671808, 2227573024, 2236228733, 3535486456, 2935566865, 3341394285, 496906059, 3702665459, 226906860, 2009195472, 733156972, 2842737049, 294930682, 1206477858, 2835123396, 2700099354, 1451044056, 573804783, 2269728455, 3644379585, 2362090238, 2564033334, 2801107407, 2776292904, 3669462566, 1068351396, 742039012, 1350078989, 1784663195, 1417561698, 4136440770, 2430122216, 775550814, 2193862645, 2673705150, 1775276924, 1876241833, 3475313331, 3366754619, 270040487, 3902563182, 3678124923, 3441850377, 1851332852, 3969562369, 2203032232, 3868552805, 2868897406, 566021896, 4011190502, 3135740889, 1248802510, 3936291284, 699432150, 832877231, 708780849, 3332740144, 899835584, 1951317047, 4236429990, 3767586992, 866637845, 4043610186, 1106041591, 2144161806, 395441711, 1984812685, 1139781709, 3433712980, 3835036895, 2664543715, 1282050075, 3240894392, 1181045119, 2640243204, 25965917, 4203181171, 4211818798, 3009879386, 2463879762, 3910161971, 1842759443, 2597806476, 933301370, 1509430414, 3943906441, 3467192302, 3076639029, 3776767469, 2051518780, 2631065433, 1441952575, 404016761, 1942435775, 1408749034, 1610459739, 3745345300, 2017778566, 3400528769, 3110650942, 941896748, 3265478751, 371049330, 3168937228, 675039627, 4279080257, 967311729, 135050206, 3635733660, 1683407248, 2076935265, 3576870512, 1215061108, 3501741890];
      var T6 = [1347548327, 1400783205, 3273267108, 2520393566, 3409685355, 4045380933, 2880240216, 2471224067, 1428173050, 4138563181, 2441661558, 636813900, 4233094615, 3620022987, 2149987652, 2411029155, 1239331162, 1730525723, 2554718734, 3781033664, 46346101, 310463728, 2743944855, 3328955385, 3875770207, 2501218972, 3955191162, 3667219033, 768917123, 3545789473, 692707433, 1150208456, 1786102409, 2029293177, 1805211710, 3710368113, 3065962831, 401639597, 1724457132, 3028143674, 409198410, 2196052529, 1620529459, 1164071807, 3769721975, 2226875310, 486441376, 2499348523, 1483753576, 428819965, 2274680428, 3075636216, 598438867, 3799141122, 1474502543, 711349675, 129166120, 53458370, 2592523643, 2782082824, 4063242375, 2988687269, 3120694122, 1559041666, 730517276, 2460449204, 4042459122, 2706270690, 3446004468, 3573941694, 533804130, 2328143614, 2637442643, 2695033685, 839224033, 1973745387, 957055980, 2856345839, 106852767, 1371368976, 4181598602, 1033297158, 2933734917, 1179510461, 3046200461, 91341917, 1862534868, 4284502037, 605657339, 2547432937, 3431546947, 2003294622, 3182487618, 2282195339, 954669403, 3682191598, 1201765386, 3917234703, 3388507166, 0, 2198438022, 1211247597, 2887651696, 1315723890, 4227665663, 1443857720, 507358933, 657861945, 1678381017, 560487590, 3516619604, 975451694, 2970356327, 261314535, 3535072918, 2652609425, 1333838021, 2724322336, 1767536459, 370938394, 182621114, 3854606378, 1128014560, 487725847, 185469197, 2918353863, 3106780840, 3356761769, 2237133081, 1286567175, 3152976349, 4255350624, 2683765030, 3160175349, 3309594171, 878443390, 1988838185, 3704300486, 1756818940, 1673061617, 3403100636, 272786309, 1075025698, 545572369, 2105887268, 4174560061, 296679730, 1841768865, 1260232239, 4091327024, 3960309330, 3497509347, 1814803222, 2578018489, 4195456072, 575138148, 3299409036, 446754879, 3629546796, 4011996048, 3347532110, 3252238545, 4270639778, 915985419, 3483825537, 681933534, 651868046, 2755636671, 3828103837, 223377554, 2607439820, 1649704518, 3270937875, 3901806776, 1580087799, 4118987695, 3198115200, 2087309459, 2842678573, 3016697106, 1003007129, 2802849917, 1860738147, 2077965243, 164439672, 4100872472, 32283319, 2827177882, 1709610350, 2125135846, 136428751, 3874428392, 3652904859, 3460984630, 3572145929, 3593056380, 2939266226, 824852259, 818324884, 3224740454, 930369212, 2801566410, 2967507152, 355706840, 1257309336, 4148292826, 243256656, 790073846, 2373340630, 1296297904, 1422699085, 3756299780, 3818836405, 457992840, 3099667487, 2135319889, 77422314, 1560382517, 1945798516, 788204353, 1521706781, 1385356242, 870912086, 325965383, 2358957921, 2050466060, 2388260884, 2313884476, 4006521127, 901210569, 3990953189, 1014646705, 1503449823, 1062597235, 2031621326, 3212035895, 3931371469, 1533017514, 350174575, 2256028891, 2177544179, 1052338372, 741876788, 1606591296, 1914052035, 213705253, 2334669897, 1107234197, 1899603969, 3725069491, 2631447780, 2422494913, 1635502980, 1893020342, 1950903388, 1120974935];
      var T7 = [2807058932, 1699970625, 2764249623, 1586903591, 1808481195, 1173430173, 1487645946, 59984867, 4199882800, 1844882806, 1989249228, 1277555970, 3623636965, 3419915562, 1149249077, 2744104290, 1514790577, 459744698, 244860394, 3235995134, 1963115311, 4027744588, 2544078150, 4190530515, 1608975247, 2627016082, 2062270317, 1507497298, 2200818878, 567498868, 1764313568, 3359936201, 2305455554, 2037970062, 1047239e3, 1910319033, 1337376481, 2904027272, 2892417312, 984907214, 1243112415, 830661914, 861968209, 2135253587, 2011214180, 2927934315, 2686254721, 731183368, 1750626376, 4246310725, 1820824798, 4172763771, 3542330227, 48394827, 2404901663, 2871682645, 671593195, 3254988725, 2073724613, 145085239, 2280796200, 2779915199, 1790575107, 2187128086, 472615631, 3029510009, 4075877127, 3802222185, 4107101658, 3201631749, 1646252340, 4270507174, 1402811438, 1436590835, 3778151818, 3950355702, 3963161475, 4020912224, 2667994737, 273792366, 2331590177, 104699613, 95345982, 3175501286, 2377486676, 1560637892, 3564045318, 369057872, 4213447064, 3919042237, 1137477952, 2658625497, 1119727848, 2340947849, 1530455833, 4007360968, 172466556, 266959938, 516552836, 0, 2256734592, 3980931627, 1890328081, 1917742170, 4294704398, 945164165, 3575528878, 958871085, 3647212047, 2787207260, 1423022939, 775562294, 1739656202, 3876557655, 2530391278, 2443058075, 3310321856, 547512796, 1265195639, 437656594, 3121275539, 719700128, 3762502690, 387781147, 218828297, 3350065803, 2830708150, 2848461854, 428169201, 122466165, 3720081049, 1627235199, 648017665, 4122762354, 1002783846, 2117360635, 695634755, 3336358691, 4234721005, 4049844452, 3704280881, 2232435299, 574624663, 287343814, 612205898, 1039717051, 840019705, 2708326185, 793451934, 821288114, 1391201670, 3822090177, 376187827, 3113855344, 1224348052, 1679968233, 2361698556, 1058709744, 752375421, 2431590963, 1321699145, 3519142200, 2734591178, 188127444, 2177869557, 3727205754, 2384911031, 3215212461, 2648976442, 2450346104, 3432737375, 1180849278, 331544205, 3102249176, 4150144569, 2952102595, 2159976285, 2474404304, 766078933, 313773861, 2570832044, 2108100632, 1668212892, 3145456443, 2013908262, 418672217, 3070356634, 2594734927, 1852171925, 3867060991, 3473416636, 3907448597, 2614737639, 919489135, 164948639, 2094410160, 2997825956, 590424639, 2486224549, 1723872674, 3157750862, 3399941250, 3501252752, 3625268135, 2555048196, 3673637356, 1343127501, 4130281361, 3599595085, 2957853679, 1297403050, 81781910, 3051593425, 2283490410, 532201772, 1367295589, 3926170974, 895287692, 1953757831, 1093597963, 492483431, 3528626907, 1446242576, 1192455638, 1636604631, 209336225, 344873464, 1015671571, 669961897, 3375740769, 3857572124, 2973530695, 3747192018, 1933530610, 3464042516, 935293895, 3454686199, 2858115069, 1863638845, 3683022916, 4085369519, 3292445032, 875313188, 1080017571, 3279033885, 621591778, 1233856572, 2504130317, 24197544, 3017672716, 3835484340, 3247465558, 2220981195, 3060847922, 1551124588, 1463996600];
      var T8 = [4104605777, 1097159550, 396673818, 660510266, 2875968315, 2638606623, 4200115116, 3808662347, 821712160, 1986918061, 3430322568, 38544885, 3856137295, 718002117, 893681702, 1654886325, 2975484382, 3122358053, 3926825029, 4274053469, 796197571, 1290801793, 1184342925, 3556361835, 2405426947, 2459735317, 1836772287, 1381620373, 3196267988, 1948373848, 3764988233, 3385345166, 3263785589, 2390325492, 1480485785, 3111247143, 3780097726, 2293045232, 548169417, 3459953789, 3746175075, 439452389, 1362321559, 1400849762, 1685577905, 1806599355, 2174754046, 137073913, 1214797936, 1174215055, 3731654548, 2079897426, 1943217067, 1258480242, 529487843, 1437280870, 3945269170, 3049390895, 3313212038, 923313619, 679998e3, 3215307299, 57326082, 377642221, 3474729866, 2041877159, 133361907, 1776460110, 3673476453, 96392454, 878845905, 2801699524, 777231668, 4082475170, 2330014213, 4142626212, 2213296395, 1626319424, 1906247262, 1846563261, 562755902, 3708173718, 1040559837, 3871163981, 1418573201, 3294430577, 114585348, 1343618912, 2566595609, 3186202582, 1078185097, 3651041127, 3896688048, 2307622919, 425408743, 3371096953, 2081048481, 1108339068, 2216610296, 0, 2156299017, 736970802, 292596766, 1517440620, 251657213, 2235061775, 2933202493, 758720310, 265905162, 1554391400, 1532285339, 908999204, 174567692, 1474760595, 4002861748, 2610011675, 3234156416, 3693126241, 2001430874, 303699484, 2478443234, 2687165888, 585122620, 454499602, 151849742, 2345119218, 3064510765, 514443284, 4044981591, 1963412655, 2581445614, 2137062819, 19308535, 1928707164, 1715193156, 4219352155, 1126790795, 600235211, 3992742070, 3841024952, 836553431, 1669664834, 2535604243, 3323011204, 1243905413, 3141400786, 4180808110, 698445255, 2653899549, 2989552604, 2253581325, 3252932727, 3004591147, 1891211689, 2487810577, 3915653703, 4237083816, 4030667424, 2100090966, 865136418, 1229899655, 953270745, 3399679628, 3557504664, 4118925222, 2061379749, 3079546586, 2915017791, 983426092, 2022837584, 1607244650, 2118541908, 2366882550, 3635996816, 972512814, 3283088770, 1568718495, 3499326569, 3576539503, 621982671, 2895723464, 410887952, 2623762152, 1002142683, 645401037, 1494807662, 2595684844, 1335535747, 2507040230, 4293295786, 3167684641, 367585007, 3885750714, 1865862730, 2668221674, 2960971305, 2763173681, 1059270954, 2777952454, 2724642869, 1320957812, 2194319100, 2429595872, 2815956275, 77089521, 3973773121, 3444575871, 2448830231, 1305906550, 4021308739, 2857194700, 2516901860, 3518358430, 1787304780, 740276417, 1699839814, 1592394909, 2352307457, 2272556026, 188821243, 1729977011, 3687994002, 274084841, 3594982253, 3613494426, 2701949495, 4162096729, 322734571, 2837966542, 1640576439, 484830689, 1202797690, 3537852828, 4067639125, 349075736, 3342319475, 4157467219, 4255800159, 1030690015, 1155237496, 2951971274, 1757691577, 607398968, 2738905026, 499347990, 3794078908, 1011452712, 227885567, 2818666809, 213114376, 3034881240, 1455525988, 3414450555, 850817237, 1817998408, 3092726480];
      var U1 = [0, 235474187, 470948374, 303765277, 941896748, 908933415, 607530554, 708780849, 1883793496, 2118214995, 1817866830, 1649639237, 1215061108, 1181045119, 1417561698, 1517767529, 3767586992, 4003061179, 4236429990, 4069246893, 3635733660, 3602770327, 3299278474, 3400528769, 2430122216, 2664543715, 2362090238, 2193862645, 2835123396, 2801107407, 3035535058, 3135740889, 3678124923, 3576870512, 3341394285, 3374361702, 3810496343, 3977675356, 4279080257, 4043610186, 2876494627, 2776292904, 3076639029, 3110650942, 2472011535, 2640243204, 2403728665, 2169303058, 1001089995, 899835584, 666464733, 699432150, 59727847, 226906860, 530400753, 294930682, 1273168787, 1172967064, 1475418501, 1509430414, 1942435775, 2110667444, 1876241833, 1641816226, 2910219766, 2743034109, 2976151520, 3211623147, 2505202138, 2606453969, 2302690252, 2269728455, 3711829422, 3543599269, 3240894392, 3475313331, 3843699074, 3943906441, 4178062228, 4144047775, 1306967366, 1139781709, 1374988112, 1610459739, 1975683434, 2076935265, 1775276924, 1742315127, 1034867998, 866637845, 566021896, 800440835, 92987698, 193195065, 429456164, 395441711, 1984812685, 2017778566, 1784663195, 1683407248, 1315562145, 1080094634, 1383856311, 1551037884, 101039829, 135050206, 437757123, 337553864, 1042385657, 807962610, 573804783, 742039012, 2531067453, 2564033334, 2328828971, 2227573024, 2935566865, 2700099354, 3001755655, 3168937228, 3868552805, 3902563182, 4203181171, 4102977912, 3736164937, 3501741890, 3265478751, 3433712980, 1106041591, 1340463100, 1576976609, 1408749034, 2043211483, 2009195472, 1708848333, 1809054150, 832877231, 1068351396, 766945465, 599762354, 159417987, 126454664, 361929877, 463180190, 2709260871, 2943682380, 3178106961, 3009879386, 2572697195, 2538681184, 2236228733, 2336434550, 3509871135, 3745345300, 3441850377, 3274667266, 3910161971, 3877198648, 4110568485, 4211818798, 2597806476, 2497604743, 2261089178, 2295101073, 2733856160, 2902087851, 3202437046, 2968011453, 3936291284, 3835036895, 4136440770, 4169408201, 3535486456, 3702665459, 3467192302, 3231722213, 2051518780, 1951317047, 1716890410, 1750902305, 1113818384, 1282050075, 1584504582, 1350078989, 168810852, 67556463, 371049330, 404016761, 841739592, 1008918595, 775550814, 540080725, 3969562369, 3801332234, 4035489047, 4269907996, 3569255213, 3669462566, 3366754619, 3332740144, 2631065433, 2463879762, 2160117071, 2395588676, 2767645557, 2868897406, 3102011747, 3069049960, 202008497, 33778362, 270040487, 504459436, 875451293, 975658646, 675039627, 641025152, 2084704233, 1917518562, 1615861247, 1851332852, 1147550661, 1248802510, 1484005843, 1451044056, 933301370, 967311729, 733156972, 632953703, 260388950, 25965917, 328671808, 496906059, 1206477858, 1239443753, 1543208500, 1441952575, 2144161806, 1908694277, 1675577880, 1842759443, 3610369226, 3644379585, 3408119516, 3307916247, 4011190502, 3776767469, 4077384432, 4245618683, 2809771154, 2842737049, 3144396420, 3043140495, 2673705150, 2438237621, 2203032232, 2370213795];
      var U2 = [0, 185469197, 370938394, 487725847, 741876788, 657861945, 975451694, 824852259, 1483753576, 1400783205, 1315723890, 1164071807, 1950903388, 2135319889, 1649704518, 1767536459, 2967507152, 3152976349, 2801566410, 2918353863, 2631447780, 2547432937, 2328143614, 2177544179, 3901806776, 3818836405, 4270639778, 4118987695, 3299409036, 3483825537, 3535072918, 3652904859, 2077965243, 1893020342, 1841768865, 1724457132, 1474502543, 1559041666, 1107234197, 1257309336, 598438867, 681933534, 901210569, 1052338372, 261314535, 77422314, 428819965, 310463728, 3409685355, 3224740454, 3710368113, 3593056380, 3875770207, 3960309330, 4045380933, 4195456072, 2471224067, 2554718734, 2237133081, 2388260884, 3212035895, 3028143674, 2842678573, 2724322336, 4138563181, 4255350624, 3769721975, 3955191162, 3667219033, 3516619604, 3431546947, 3347532110, 2933734917, 2782082824, 3099667487, 3016697106, 2196052529, 2313884476, 2499348523, 2683765030, 1179510461, 1296297904, 1347548327, 1533017514, 1786102409, 1635502980, 2087309459, 2003294622, 507358933, 355706840, 136428751, 53458370, 839224033, 957055980, 605657339, 790073846, 2373340630, 2256028891, 2607439820, 2422494913, 2706270690, 2856345839, 3075636216, 3160175349, 3573941694, 3725069491, 3273267108, 3356761769, 4181598602, 4063242375, 4011996048, 3828103837, 1033297158, 915985419, 730517276, 545572369, 296679730, 446754879, 129166120, 213705253, 1709610350, 1860738147, 1945798516, 2029293177, 1239331162, 1120974935, 1606591296, 1422699085, 4148292826, 4233094615, 3781033664, 3931371469, 3682191598, 3497509347, 3446004468, 3328955385, 2939266226, 2755636671, 3106780840, 2988687269, 2198438022, 2282195339, 2501218972, 2652609425, 1201765386, 1286567175, 1371368976, 1521706781, 1805211710, 1620529459, 2105887268, 1988838185, 533804130, 350174575, 164439672, 46346101, 870912086, 954669403, 636813900, 788204353, 2358957921, 2274680428, 2592523643, 2441661558, 2695033685, 2880240216, 3065962831, 3182487618, 3572145929, 3756299780, 3270937875, 3388507166, 4174560061, 4091327024, 4006521127, 3854606378, 1014646705, 930369212, 711349675, 560487590, 272786309, 457992840, 106852767, 223377554, 1678381017, 1862534868, 1914052035, 2031621326, 1211247597, 1128014560, 1580087799, 1428173050, 32283319, 182621114, 401639597, 486441376, 768917123, 651868046, 1003007129, 818324884, 1503449823, 1385356242, 1333838021, 1150208456, 1973745387, 2125135846, 1673061617, 1756818940, 2970356327, 3120694122, 2802849917, 2887651696, 2637442643, 2520393566, 2334669897, 2149987652, 3917234703, 3799141122, 4284502037, 4100872472, 3309594171, 3460984630, 3545789473, 3629546796, 2050466060, 1899603969, 1814803222, 1730525723, 1443857720, 1560382517, 1075025698, 1260232239, 575138148, 692707433, 878443390, 1062597235, 243256656, 91341917, 409198410, 325965383, 3403100636, 3252238545, 3704300486, 3620022987, 3874428392, 3990953189, 4042459122, 4227665663, 2460449204, 2578018489, 2226875310, 2411029155, 3198115200, 3046200461, 2827177882, 2743944855];
      var U3 = [0, 218828297, 437656594, 387781147, 875313188, 958871085, 775562294, 590424639, 1750626376, 1699970625, 1917742170, 2135253587, 1551124588, 1367295589, 1180849278, 1265195639, 3501252752, 3720081049, 3399941250, 3350065803, 3835484340, 3919042237, 4270507174, 4085369519, 3102249176, 3051593425, 2734591178, 2952102595, 2361698556, 2177869557, 2530391278, 2614737639, 3145456443, 3060847922, 2708326185, 2892417312, 2404901663, 2187128086, 2504130317, 2555048196, 3542330227, 3727205754, 3375740769, 3292445032, 3876557655, 3926170974, 4246310725, 4027744588, 1808481195, 1723872674, 1910319033, 2094410160, 1608975247, 1391201670, 1173430173, 1224348052, 59984867, 244860394, 428169201, 344873464, 935293895, 984907214, 766078933, 547512796, 1844882806, 1627235199, 2011214180, 2062270317, 1507497298, 1423022939, 1137477952, 1321699145, 95345982, 145085239, 532201772, 313773861, 830661914, 1015671571, 731183368, 648017665, 3175501286, 2957853679, 2807058932, 2858115069, 2305455554, 2220981195, 2474404304, 2658625497, 3575528878, 3625268135, 3473416636, 3254988725, 3778151818, 3963161475, 4213447064, 4130281361, 3599595085, 3683022916, 3432737375, 3247465558, 3802222185, 4020912224, 4172763771, 4122762354, 3201631749, 3017672716, 2764249623, 2848461854, 2331590177, 2280796200, 2431590963, 2648976442, 104699613, 188127444, 472615631, 287343814, 840019705, 1058709744, 671593195, 621591778, 1852171925, 1668212892, 1953757831, 2037970062, 1514790577, 1463996600, 1080017571, 1297403050, 3673637356, 3623636965, 3235995134, 3454686199, 4007360968, 3822090177, 4107101658, 4190530515, 2997825956, 3215212461, 2830708150, 2779915199, 2256734592, 2340947849, 2627016082, 2443058075, 172466556, 122466165, 273792366, 492483431, 1047239e3, 861968209, 612205898, 695634755, 1646252340, 1863638845, 2013908262, 1963115311, 1446242576, 1530455833, 1277555970, 1093597963, 1636604631, 1820824798, 2073724613, 1989249228, 1436590835, 1487645946, 1337376481, 1119727848, 164948639, 81781910, 331544205, 516552836, 1039717051, 821288114, 669961897, 719700128, 2973530695, 3157750862, 2871682645, 2787207260, 2232435299, 2283490410, 2667994737, 2450346104, 3647212047, 3564045318, 3279033885, 3464042516, 3980931627, 3762502690, 4150144569, 4199882800, 3070356634, 3121275539, 2904027272, 2686254721, 2200818878, 2384911031, 2570832044, 2486224549, 3747192018, 3528626907, 3310321856, 3359936201, 3950355702, 3867060991, 4049844452, 4234721005, 1739656202, 1790575107, 2108100632, 1890328081, 1402811438, 1586903591, 1233856572, 1149249077, 266959938, 48394827, 369057872, 418672217, 1002783846, 919489135, 567498868, 752375421, 209336225, 24197544, 376187827, 459744698, 945164165, 895287692, 574624663, 793451934, 1679968233, 1764313568, 2117360635, 1933530610, 1343127501, 1560637892, 1243112415, 1192455638, 3704280881, 3519142200, 3336358691, 3419915562, 3907448597, 3857572124, 4075877127, 4294704398, 3029510009, 3113855344, 2927934315, 2744104290, 2159976285, 2377486676, 2594734927, 2544078150];
      var U4 = [0, 151849742, 303699484, 454499602, 607398968, 758720310, 908999204, 1059270954, 1214797936, 1097159550, 1517440620, 1400849762, 1817998408, 1699839814, 2118541908, 2001430874, 2429595872, 2581445614, 2194319100, 2345119218, 3034881240, 3186202582, 2801699524, 2951971274, 3635996816, 3518358430, 3399679628, 3283088770, 4237083816, 4118925222, 4002861748, 3885750714, 1002142683, 850817237, 698445255, 548169417, 529487843, 377642221, 227885567, 77089521, 1943217067, 2061379749, 1640576439, 1757691577, 1474760595, 1592394909, 1174215055, 1290801793, 2875968315, 2724642869, 3111247143, 2960971305, 2405426947, 2253581325, 2638606623, 2487810577, 3808662347, 3926825029, 4044981591, 4162096729, 3342319475, 3459953789, 3576539503, 3693126241, 1986918061, 2137062819, 1685577905, 1836772287, 1381620373, 1532285339, 1078185097, 1229899655, 1040559837, 923313619, 740276417, 621982671, 439452389, 322734571, 137073913, 19308535, 3871163981, 4021308739, 4104605777, 4255800159, 3263785589, 3414450555, 3499326569, 3651041127, 2933202493, 2815956275, 3167684641, 3049390895, 2330014213, 2213296395, 2566595609, 2448830231, 1305906550, 1155237496, 1607244650, 1455525988, 1776460110, 1626319424, 2079897426, 1928707164, 96392454, 213114376, 396673818, 514443284, 562755902, 679998e3, 865136418, 983426092, 3708173718, 3557504664, 3474729866, 3323011204, 4180808110, 4030667424, 3945269170, 3794078908, 2507040230, 2623762152, 2272556026, 2390325492, 2975484382, 3092726480, 2738905026, 2857194700, 3973773121, 3856137295, 4274053469, 4157467219, 3371096953, 3252932727, 3673476453, 3556361835, 2763173681, 2915017791, 3064510765, 3215307299, 2156299017, 2307622919, 2459735317, 2610011675, 2081048481, 1963412655, 1846563261, 1729977011, 1480485785, 1362321559, 1243905413, 1126790795, 878845905, 1030690015, 645401037, 796197571, 274084841, 425408743, 38544885, 188821243, 3613494426, 3731654548, 3313212038, 3430322568, 4082475170, 4200115116, 3780097726, 3896688048, 2668221674, 2516901860, 2366882550, 2216610296, 3141400786, 2989552604, 2837966542, 2687165888, 1202797690, 1320957812, 1437280870, 1554391400, 1669664834, 1787304780, 1906247262, 2022837584, 265905162, 114585348, 499347990, 349075736, 736970802, 585122620, 972512814, 821712160, 2595684844, 2478443234, 2293045232, 2174754046, 3196267988, 3079546586, 2895723464, 2777952454, 3537852828, 3687994002, 3234156416, 3385345166, 4142626212, 4293295786, 3841024952, 3992742070, 174567692, 57326082, 410887952, 292596766, 777231668, 660510266, 1011452712, 893681702, 1108339068, 1258480242, 1343618912, 1494807662, 1715193156, 1865862730, 1948373848, 2100090966, 2701949495, 2818666809, 3004591147, 3122358053, 2235061775, 2352307457, 2535604243, 2653899549, 3915653703, 3764988233, 4219352155, 4067639125, 3444575871, 3294430577, 3746175075, 3594982253, 836553431, 953270745, 600235211, 718002117, 367585007, 484830689, 133361907, 251657213, 2041877159, 1891211689, 1806599355, 1654886325, 1568718495, 1418573201, 1335535747, 1184342925];
      function convertToInt32(bytes2) {
        var result = [];
        for (var i = 0; i < bytes2.length; i += 4) {
          result.push(
            bytes2[i] << 24 | bytes2[i + 1] << 16 | bytes2[i + 2] << 8 | bytes2[i + 3]
          );
        }
        return result;
      }
      var AES = function(key) {
        if (!(this instanceof AES)) {
          throw Error("AES must be instanitated with `new`");
        }
        Object.defineProperty(this, "key", {
          value: coerceArray(key, true)
        });
        this._prepare();
      };
      AES.prototype._prepare = function() {
        var rounds = numberOfRounds[this.key.length];
        if (rounds == null) {
          throw new Error("invalid key size (must be 16, 24 or 32 bytes)");
        }
        this._Ke = [];
        this._Kd = [];
        for (var i = 0; i <= rounds; i++) {
          this._Ke.push([0, 0, 0, 0]);
          this._Kd.push([0, 0, 0, 0]);
        }
        var roundKeyCount = (rounds + 1) * 4;
        var KC = this.key.length / 4;
        var tk = convertToInt32(this.key);
        var index;
        for (var i = 0; i < KC; i++) {
          index = i >> 2;
          this._Ke[index][i % 4] = tk[i];
          this._Kd[rounds - index][i % 4] = tk[i];
        }
        var rconpointer = 0;
        var t = KC, tt;
        while (t < roundKeyCount) {
          tt = tk[KC - 1];
          tk[0] ^= S2[tt >> 16 & 255] << 24 ^ S2[tt >> 8 & 255] << 16 ^ S2[tt & 255] << 8 ^ S2[tt >> 24 & 255] ^ rcon[rconpointer] << 24;
          rconpointer += 1;
          if (KC != 8) {
            for (var i = 1; i < KC; i++) {
              tk[i] ^= tk[i - 1];
            }
          } else {
            for (var i = 1; i < KC / 2; i++) {
              tk[i] ^= tk[i - 1];
            }
            tt = tk[KC / 2 - 1];
            tk[KC / 2] ^= S2[tt & 255] ^ S2[tt >> 8 & 255] << 8 ^ S2[tt >> 16 & 255] << 16 ^ S2[tt >> 24 & 255] << 24;
            for (var i = KC / 2 + 1; i < KC; i++) {
              tk[i] ^= tk[i - 1];
            }
          }
          var i = 0, r3, c;
          while (i < KC && t < roundKeyCount) {
            r3 = t >> 2;
            c = t % 4;
            this._Ke[r3][c] = tk[i];
            this._Kd[rounds - r3][c] = tk[i++];
            t++;
          }
        }
        for (var r3 = 1; r3 < rounds; r3++) {
          for (var c = 0; c < 4; c++) {
            tt = this._Kd[r3][c];
            this._Kd[r3][c] = U1[tt >> 24 & 255] ^ U2[tt >> 16 & 255] ^ U3[tt >> 8 & 255] ^ U4[tt & 255];
          }
        }
      };
      AES.prototype.encrypt = function(plaintext) {
        if (plaintext.length != 16) {
          throw new Error("invalid plaintext size (must be 16 bytes)");
        }
        var rounds = this._Ke.length - 1;
        var a = [0, 0, 0, 0];
        var t = convertToInt32(plaintext);
        for (var i = 0; i < 4; i++) {
          t[i] ^= this._Ke[0][i];
        }
        for (var r3 = 1; r3 < rounds; r3++) {
          for (var i = 0; i < 4; i++) {
            a[i] = T1[t[i] >> 24 & 255] ^ T2[t[(i + 1) % 4] >> 16 & 255] ^ T3[t[(i + 2) % 4] >> 8 & 255] ^ T4[t[(i + 3) % 4] & 255] ^ this._Ke[r3][i];
          }
          t = a.slice();
        }
        var result = createArray(16), tt;
        for (var i = 0; i < 4; i++) {
          tt = this._Ke[rounds][i];
          result[4 * i] = (S2[t[i] >> 24 & 255] ^ tt >> 24) & 255;
          result[4 * i + 1] = (S2[t[(i + 1) % 4] >> 16 & 255] ^ tt >> 16) & 255;
          result[4 * i + 2] = (S2[t[(i + 2) % 4] >> 8 & 255] ^ tt >> 8) & 255;
          result[4 * i + 3] = (S2[t[(i + 3) % 4] & 255] ^ tt) & 255;
        }
        return result;
      };
      AES.prototype.decrypt = function(ciphertext) {
        if (ciphertext.length != 16) {
          throw new Error("invalid ciphertext size (must be 16 bytes)");
        }
        var rounds = this._Kd.length - 1;
        var a = [0, 0, 0, 0];
        var t = convertToInt32(ciphertext);
        for (var i = 0; i < 4; i++) {
          t[i] ^= this._Kd[0][i];
        }
        for (var r3 = 1; r3 < rounds; r3++) {
          for (var i = 0; i < 4; i++) {
            a[i] = T5[t[i] >> 24 & 255] ^ T6[t[(i + 3) % 4] >> 16 & 255] ^ T7[t[(i + 2) % 4] >> 8 & 255] ^ T8[t[(i + 1) % 4] & 255] ^ this._Kd[r3][i];
          }
          t = a.slice();
        }
        var result = createArray(16), tt;
        for (var i = 0; i < 4; i++) {
          tt = this._Kd[rounds][i];
          result[4 * i] = (Si[t[i] >> 24 & 255] ^ tt >> 24) & 255;
          result[4 * i + 1] = (Si[t[(i + 3) % 4] >> 16 & 255] ^ tt >> 16) & 255;
          result[4 * i + 2] = (Si[t[(i + 2) % 4] >> 8 & 255] ^ tt >> 8) & 255;
          result[4 * i + 3] = (Si[t[(i + 1) % 4] & 255] ^ tt) & 255;
        }
        return result;
      };
      var ModeOfOperationECB = function(key) {
        if (!(this instanceof ModeOfOperationECB)) {
          throw Error("AES must be instanitated with `new`");
        }
        this.description = "Electronic Code Block";
        this.name = "ecb";
        this._aes = new AES(key);
      };
      ModeOfOperationECB.prototype.encrypt = function(plaintext) {
        plaintext = coerceArray(plaintext);
        if (plaintext.length % 16 !== 0) {
          throw new Error("invalid plaintext size (must be multiple of 16 bytes)");
        }
        var ciphertext = createArray(plaintext.length);
        var block = createArray(16);
        for (var i = 0; i < plaintext.length; i += 16) {
          copyArray(plaintext, block, 0, i, i + 16);
          block = this._aes.encrypt(block);
          copyArray(block, ciphertext, i);
        }
        return ciphertext;
      };
      ModeOfOperationECB.prototype.decrypt = function(ciphertext) {
        ciphertext = coerceArray(ciphertext);
        if (ciphertext.length % 16 !== 0) {
          throw new Error("invalid ciphertext size (must be multiple of 16 bytes)");
        }
        var plaintext = createArray(ciphertext.length);
        var block = createArray(16);
        for (var i = 0; i < ciphertext.length; i += 16) {
          copyArray(ciphertext, block, 0, i, i + 16);
          block = this._aes.decrypt(block);
          copyArray(block, plaintext, i);
        }
        return plaintext;
      };
      var ModeOfOperationCBC = function(key, iv) {
        if (!(this instanceof ModeOfOperationCBC)) {
          throw Error("AES must be instanitated with `new`");
        }
        this.description = "Cipher Block Chaining";
        this.name = "cbc";
        if (!iv) {
          iv = createArray(16);
        } else if (iv.length != 16) {
          throw new Error("invalid initialation vector size (must be 16 bytes)");
        }
        this._lastCipherblock = coerceArray(iv, true);
        this._aes = new AES(key);
      };
      ModeOfOperationCBC.prototype.encrypt = function(plaintext) {
        plaintext = coerceArray(plaintext);
        if (plaintext.length % 16 !== 0) {
          throw new Error("invalid plaintext size (must be multiple of 16 bytes)");
        }
        var ciphertext = createArray(plaintext.length);
        var block = createArray(16);
        for (var i = 0; i < plaintext.length; i += 16) {
          copyArray(plaintext, block, 0, i, i + 16);
          for (var j = 0; j < 16; j++) {
            block[j] ^= this._lastCipherblock[j];
          }
          this._lastCipherblock = this._aes.encrypt(block);
          copyArray(this._lastCipherblock, ciphertext, i);
        }
        return ciphertext;
      };
      ModeOfOperationCBC.prototype.decrypt = function(ciphertext) {
        ciphertext = coerceArray(ciphertext);
        if (ciphertext.length % 16 !== 0) {
          throw new Error("invalid ciphertext size (must be multiple of 16 bytes)");
        }
        var plaintext = createArray(ciphertext.length);
        var block = createArray(16);
        for (var i = 0; i < ciphertext.length; i += 16) {
          copyArray(ciphertext, block, 0, i, i + 16);
          block = this._aes.decrypt(block);
          for (var j = 0; j < 16; j++) {
            plaintext[i + j] = block[j] ^ this._lastCipherblock[j];
          }
          copyArray(ciphertext, this._lastCipherblock, 0, i, i + 16);
        }
        return plaintext;
      };
      var ModeOfOperationCFB = function(key, iv, segmentSize) {
        if (!(this instanceof ModeOfOperationCFB)) {
          throw Error("AES must be instanitated with `new`");
        }
        this.description = "Cipher Feedback";
        this.name = "cfb";
        if (!iv) {
          iv = createArray(16);
        } else if (iv.length != 16) {
          throw new Error("invalid initialation vector size (must be 16 size)");
        }
        if (!segmentSize) {
          segmentSize = 1;
        }
        this.segmentSize = segmentSize;
        this._shiftRegister = coerceArray(iv, true);
        this._aes = new AES(key);
      };
      ModeOfOperationCFB.prototype.encrypt = function(plaintext) {
        if (plaintext.length % this.segmentSize != 0) {
          throw new Error("invalid plaintext size (must be segmentSize bytes)");
        }
        var encrypted = coerceArray(plaintext, true);
        var xorSegment;
        for (var i = 0; i < encrypted.length; i += this.segmentSize) {
          xorSegment = this._aes.encrypt(this._shiftRegister);
          for (var j = 0; j < this.segmentSize; j++) {
            encrypted[i + j] ^= xorSegment[j];
          }
          copyArray(this._shiftRegister, this._shiftRegister, 0, this.segmentSize);
          copyArray(encrypted, this._shiftRegister, 16 - this.segmentSize, i, i + this.segmentSize);
        }
        return encrypted;
      };
      ModeOfOperationCFB.prototype.decrypt = function(ciphertext) {
        if (ciphertext.length % this.segmentSize != 0) {
          throw new Error("invalid ciphertext size (must be segmentSize bytes)");
        }
        var plaintext = coerceArray(ciphertext, true);
        var xorSegment;
        for (var i = 0; i < plaintext.length; i += this.segmentSize) {
          xorSegment = this._aes.encrypt(this._shiftRegister);
          for (var j = 0; j < this.segmentSize; j++) {
            plaintext[i + j] ^= xorSegment[j];
          }
          copyArray(this._shiftRegister, this._shiftRegister, 0, this.segmentSize);
          copyArray(ciphertext, this._shiftRegister, 16 - this.segmentSize, i, i + this.segmentSize);
        }
        return plaintext;
      };
      var ModeOfOperationOFB = function(key, iv) {
        if (!(this instanceof ModeOfOperationOFB)) {
          throw Error("AES must be instanitated with `new`");
        }
        this.description = "Output Feedback";
        this.name = "ofb";
        if (!iv) {
          iv = createArray(16);
        } else if (iv.length != 16) {
          throw new Error("invalid initialation vector size (must be 16 bytes)");
        }
        this._lastPrecipher = coerceArray(iv, true);
        this._lastPrecipherIndex = 16;
        this._aes = new AES(key);
      };
      ModeOfOperationOFB.prototype.encrypt = function(plaintext) {
        var encrypted = coerceArray(plaintext, true);
        for (var i = 0; i < encrypted.length; i++) {
          if (this._lastPrecipherIndex === 16) {
            this._lastPrecipher = this._aes.encrypt(this._lastPrecipher);
            this._lastPrecipherIndex = 0;
          }
          encrypted[i] ^= this._lastPrecipher[this._lastPrecipherIndex++];
        }
        return encrypted;
      };
      ModeOfOperationOFB.prototype.decrypt = ModeOfOperationOFB.prototype.encrypt;
      var Counter = function(initialValue) {
        if (!(this instanceof Counter)) {
          throw Error("Counter must be instanitated with `new`");
        }
        if (initialValue !== 0 && !initialValue) {
          initialValue = 1;
        }
        if (typeof initialValue === "number") {
          this._counter = createArray(16);
          this.setValue(initialValue);
        } else {
          this.setBytes(initialValue);
        }
      };
      Counter.prototype.setValue = function(value) {
        if (typeof value !== "number" || parseInt(value) != value) {
          throw new Error("invalid counter value (must be an integer)");
        }
        if (value > Number.MAX_SAFE_INTEGER) {
          throw new Error("integer value out of safe range");
        }
        for (var index = 15; index >= 0; --index) {
          this._counter[index] = value % 256;
          value = parseInt(value / 256);
        }
      };
      Counter.prototype.setBytes = function(bytes2) {
        bytes2 = coerceArray(bytes2, true);
        if (bytes2.length != 16) {
          throw new Error("invalid counter bytes size (must be 16 bytes)");
        }
        this._counter = bytes2;
      };
      Counter.prototype.increment = function() {
        for (var i = 15; i >= 0; i--) {
          if (this._counter[i] === 255) {
            this._counter[i] = 0;
          } else {
            this._counter[i]++;
            break;
          }
        }
      };
      var ModeOfOperationCTR = function(key, counter) {
        if (!(this instanceof ModeOfOperationCTR)) {
          throw Error("AES must be instanitated with `new`");
        }
        this.description = "Counter";
        this.name = "ctr";
        if (!(counter instanceof Counter)) {
          counter = new Counter(counter);
        }
        this._counter = counter;
        this._remainingCounter = null;
        this._remainingCounterIndex = 16;
        this._aes = new AES(key);
      };
      ModeOfOperationCTR.prototype.encrypt = function(plaintext) {
        var encrypted = coerceArray(plaintext, true);
        for (var i = 0; i < encrypted.length; i++) {
          if (this._remainingCounterIndex === 16) {
            this._remainingCounter = this._aes.encrypt(this._counter._counter);
            this._remainingCounterIndex = 0;
            this._counter.increment();
          }
          encrypted[i] ^= this._remainingCounter[this._remainingCounterIndex++];
        }
        return encrypted;
      };
      ModeOfOperationCTR.prototype.decrypt = ModeOfOperationCTR.prototype.encrypt;
      function pkcs7pad(data) {
        data = coerceArray(data, true);
        var padder = 16 - data.length % 16;
        var result = createArray(data.length + padder);
        copyArray(data, result);
        for (var i = data.length; i < result.length; i++) {
          result[i] = padder;
        }
        return result;
      }
      function pkcs7strip(data) {
        data = coerceArray(data, true);
        if (data.length < 16) {
          throw new Error("PKCS#7 invalid length");
        }
        var padder = data[data.length - 1];
        if (padder > 16) {
          throw new Error("PKCS#7 padding byte out of range");
        }
        var length = data.length - padder;
        for (var i = 0; i < padder; i++) {
          if (data[length + i] !== padder) {
            throw new Error("PKCS#7 invalid padding byte");
          }
        }
        var result = createArray(length);
        copyArray(data, result, 0, 0, length);
        return result;
      }
      var aesjs2 = {
        AES,
        Counter,
        ModeOfOperation: {
          ecb: ModeOfOperationECB,
          cbc: ModeOfOperationCBC,
          cfb: ModeOfOperationCFB,
          ofb: ModeOfOperationOFB,
          ctr: ModeOfOperationCTR
        },
        utils: {
          hex: convertHex,
          utf8: convertUtf8
        },
        padding: {
          pkcs7: {
            pad: pkcs7pad,
            strip: pkcs7strip
          }
        },
        _arrayTest: {
          coerceArray,
          createArray,
          copyArray
        }
      };
      if (typeof exports !== "undefined") {
        module.exports = aesjs2;
      } else if (typeof define === "function" && define.amd) {
        define([], function() {
          return aesjs2;
        });
      } else {
        if (root2.aesjs) {
          aesjs2._aesjs = root2.aesjs;
        }
        root2.aesjs = aesjs2;
      }
    })(exports);
  }
});

// src/steam/crypto.js
function unpad(b) {
  const n = b[b.length - 1];
  if (!n || n > 16 || n > b.length) throw new Error("bad padding (wrong depot key?)");
  return b.subarray(0, b.length - n);
}
function decryptSmall(input, key) {
  const iv = new import_aes_js.default.ModeOfOperation.ecb(key).decrypt(input.subarray(0, 16));
  const body = new import_aes_js.default.ModeOfOperation.cbc(key, iv).decrypt(input.subarray(16));
  return unpad(body);
}
async function decryptChunk(input, key) {
  const iv = new import_aes_js.default.ModeOfOperation.ecb(key).decrypt(input.subarray(0, 16));
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (subtle) {
    const kid = hex(key);
    let k = keyCache.get(kid);
    if (!k) {
      k = await subtle.importKey("raw", key, "AES-CBC", false, ["decrypt"]);
      keyCache.set(kid, k);
    }
    return new Uint8Array(await subtle.decrypt({ name: "AES-CBC", iv }, k, input.subarray(16)));
  }
  return unpad(new import_aes_js.default.ModeOfOperation.cbc(key, iv).decrypt(input.subarray(16)));
}
function modPow(b, e, m) {
  let r3 = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r3 = r3 * b % m;
    e >>= 1n;
    b = b * b % m;
  }
  return r3;
}
function rsaEncrypt(modHex2, expHex2, msg) {
  const n = BigInt("0x" + modHex2), e = BigInt("0x" + expHex2);
  const k = Math.ceil(modHex2.length / 2);
  if (msg.length > k - 11) throw new Error("rsa: message too long");
  const em = new Uint8Array(k);
  em[1] = 2;
  const ps = em.subarray(2, k - msg.length - 1);
  crypto.getRandomValues(ps);
  for (let i = 0; i < ps.length; i++) while (!ps[i]) ps[i] = crypto.getRandomValues(new Uint8Array(1))[0];
  em.set(msg, k - msg.length);
  const c = modPow(BigInt("0x" + hex(em)), e, n);
  return unhex(c.toString(16).padStart(k * 2, "0"));
}
function adler32(b) {
  let s1 = 0, s2 = 0;
  for (let i = 0; i < b.length; ) {
    const end = Math.min(i + 3800, b.length);
    for (; i < end; i++) {
      s1 += b[i];
      s2 += s1;
    }
    s1 %= 65521;
    s2 %= 65521;
  }
  return (s2 << 16 | s1) >>> 0;
}
var import_aes_js, hex, unhex, b64, unb64, keyCache;
var init_crypto = __esm({
  "src/steam/crypto.js"() {
    import_aes_js = __toESM(require_aes_js(), 1);
    hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    unhex = (s2) => {
      const o = new Uint8Array(s2.length >> 1);
      for (let i = 0; i < o.length; i++) o[i] = parseInt(s2.substr(i * 2, 2), 16);
      return o;
    };
    b64 = (b) => {
      let s2 = "";
      for (let i = 0; i < b.length; i += 32768) s2 += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
      return btoa(s2);
    };
    unb64 = (s2) => {
      const t = atob(s2), o = new Uint8Array(t.length);
      for (let i = 0; i < t.length; i++) o[i] = t.charCodeAt(i);
      return o;
    };
    keyCache = /* @__PURE__ */ new Map();
  }
});

// src/steam/kv.js
function parseKV(text) {
  let i = 0;
  const n = text.length;
  function ws() {
    for (; ; ) {
      while (i < n && text.charCodeAt(i) <= 32) i++;
      if (text[i] === "/" && text[i + 1] === "/") {
        while (i < n && text[i] !== "\n") i++;
      } else break;
    }
  }
  function str() {
    ws();
    if (text[i] === '"') {
      i++;
      let s2 = "";
      while (i < n && text[i] !== '"') {
        if (text[i] === "\\" && i + 1 < n) {
          i++;
          const c = text[i];
          s2 += c === "n" ? "\n" : c === "t" ? "	" : c === "\\" ? "\\" : c === '"' ? '"' : "\\" + c;
        } else s2 += text[i];
        i++;
      }
      i++;
      return s2;
    }
    const st = i;
    while (i < n && text.charCodeAt(i) > 32 && text[i] !== "{" && text[i] !== "}") i++;
    return text.slice(st, i);
  }
  function obj() {
    const o = {};
    for (; ; ) {
      ws();
      if (i >= n || text[i] === "}") {
        i++;
        return o;
      }
      const k = str();
      ws();
      if (text[i] === "{") {
        i++;
        o[k] = obj();
      } else o[k] = str();
    }
  }
  const out = {};
  for (; ; ) {
    ws();
    if (i >= n) break;
    const k = str();
    ws();
    if (text[i] === "{") {
      i++;
      out[k] = obj();
    } else out[k] = str();
  }
  return out;
}
var init_kv = __esm({
  "src/steam/kv.js"() {
  }
});

// src/steam/manifest.js
function parseManifest(zipBytes, depotKey2) {
  let raw;
  if (zipBytes[0] === 80 && zipBytes[1] === 75) {
    const files3 = unzipSync(zipBytes);
    raw = Object.values(files3)[0];
  } else raw = zipBytes;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let p = 0, payload = null, meta = null;
  for (; ; ) {
    if (p + 4 > raw.length) throw new Error("manifest: truncated");
    const magic = dv.getUint32(p, true);
    p += 4;
    if (magic === END) break;
    if (magic !== PAYLOAD && magic !== METADATA && magic !== SIGNATURE) throw new Error("manifest: unknown section 0x" + magic.toString(16));
    const len = dv.getUint32(p, true);
    p += 4;
    const body = raw.subarray(p, p + len);
    p += len;
    if (magic === PAYLOAD) payload = decBytes("ContentManifestPayload", body);
    else if (magic === METADATA) meta = decBytes("ContentManifestMetadata", body);
  }
  if (!payload || !meta) throw new Error("manifest: missing sections");
  const encrypted = !!meta.filenames_encrypted;
  if (encrypted && !depotKey2) throw new Error("manifest: filenames are encrypted but no depot key");
  const name = (s2) => {
    if (!encrypted) return s2.replace(/\\/g, "/");
    const out = decryptSmall(unb64(s2), depotKey2);
    let n = out.length;
    if (n && out[n - 1] === 0) n--;
    return td2.decode(out.subarray(0, n)).replace(/\\/g, "/");
  };
  const files2 = payload.mappings.map((m) => ({
    name: name(m.filename || ""),
    size: Number(m.size || 0),
    flags: m.flags || 0,
    link: m.linktarget ? name(m.linktarget) : "",
    sha: m.sha_content && m.sha_content.length ? hex(m.sha_content) : "",
    chunks: (m.chunks || []).map((c) => ({ sha: hex(c.sha), crc: c.crc >>> 0, offset: Number(c.offset), size: c.cb_original, csize: c.cb_compressed }))
  }));
  files2.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return {
    depot: meta.depot_id,
    id: String(meta.gid_manifest),
    time: meta.creation_time,
    bytes: Number(meta.cb_disk_original || 0),
    cbytes: Number(meta.cb_disk_compressed || 0),
    chunks: meta.unique_chunks || 0,
    files: files2
  };
}
var PAYLOAD, METADATA, SIGNATURE, END, td2, isDir;
var init_manifest = __esm({
  "src/steam/manifest.js"() {
    init_esm();
    init_proto();
    init_crypto();
    PAYLOAD = 1911953360;
    METADATA = 524817086;
    SIGNATURE = 461486103;
    END = 851711403;
    td2 = new TextDecoder();
    isDir = (f) => (f.flags & 64) !== 0;
  }
});

// src/steam/lzma.js
function lzmaDecode(props, input, outSize) {
  let d = props[0];
  if (d >= 9 * 5 * 5) throw new Error("lzma: bad properties");
  const lc2 = d % 9;
  d = d / 9 | 0;
  const lp = d % 5, pb = d / 5 | 0;
  const out = new Uint8Array(outSize);
  const inp = input;
  let ip = 0, range = 4294967295, code = 0;
  if (inp[0] !== 0) throw new Error("lzma: bad stream start");
  code = (inp[1] << 24 | inp[2] << 16 | inp[3] << 8 | inp[4]) >>> 0;
  ip = 5;
  const mk = (n) => new Uint16Array(n).fill(1024);
  const isMatch = mk(12 << 4), isRep = mk(12), isRepG0 = mk(12), isRepG1 = mk(12), isRepG2 = mk(12), isRep0Long = mk(12 << 4);
  const posSlot = mk(4 << 6), specPos = mk(1 + 114), align = mk(16);
  const lenA = mk(2 + (16 << 3) * 2 + 256 + 2);
  const lenB = mk(2 + (16 << 3) * 2 + 256 + 2);
  const lit = mk(768 << lc2 + lp);
  function bit(probs, i) {
    const p = probs[i];
    const bound = (range >>> 11) * p >>> 0;
    let b;
    if (code < bound) {
      range = bound;
      probs[i] = p + (2048 - p >> 5);
      b = 0;
    } else {
      range = range - bound >>> 0;
      code = code - bound >>> 0;
      probs[i] = p - (p >> 5);
      b = 1;
    }
    if (range < 16777216) {
      range = range << 8 >>> 0;
      code = (code << 8 | inp[ip++]) >>> 0;
    }
    return b;
  }
  function tree(probs, base, n) {
    let m = 1;
    for (let i = 0; i < n; i++) m = m << 1 | bit(probs, base + m);
    return m - (1 << n);
  }
  function treeRev(probs, base, n) {
    let m = 1, s2 = 0;
    for (let i = 0; i < n; i++) {
      const b = bit(probs, base + m);
      m = m << 1 | b;
      s2 |= b << i;
    }
    return s2;
  }
  function direct(n) {
    let r3 = 0;
    while (n-- > 0) {
      range >>>= 1;
      let b = 0;
      if (code >= range) {
        code = code - range >>> 0;
        b = 1;
      }
      r3 = (r3 << 1 | b) >>> 0;
      if (range < 16777216) {
        range = range << 8 >>> 0;
        code = (code << 8 | inp[ip++]) >>> 0;
      }
    }
    return r3;
  }
  function len(m, ps) {
    if (!bit(m, 0)) return tree(m, 2 + (ps << 3) - 0, 3) | 0;
    if (!bit(m, 1)) return 8 + tree(m, 2 + 128 + (ps << 3), 3);
    return 16 + tree(m, 2 + 256, 8);
  }
  const pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
  let state = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0, pos = 0;
  while (pos < outSize) {
    const ps = pos & pbMask;
    if (!bit(isMatch, (state << 4) + ps)) {
      const prev = pos ? out[pos - 1] : 0;
      const base = 768 * (((pos & lpMask) << lc2) + (prev >> 8 - lc2));
      let sym = 1;
      if (state >= 7) {
        let mb2 = out[pos - rep0 - 1];
        do {
          const mbit = mb2 >> 7 & 1;
          mb2 <<= 1;
          const b = bit(lit, base + (1 + mbit << 8) + sym);
          sym = sym << 1 | b;
          if (mbit !== b) break;
        } while (sym < 256);
      }
      while (sym < 256) sym = sym << 1 | bit(lit, base + sym);
      out[pos++] = sym & 255;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let l;
    if (!bit(isRep, state)) {
      rep3 = rep2;
      rep2 = rep1;
      rep1 = rep0;
      l = len(lenA, ps);
      state = state < 7 ? 7 : 10;
      const ls = l < 4 ? l : 3;
      const slot = tree(posSlot, ls << 6, 6);
      if (slot < 4) rep0 = slot;
      else {
        const nd = (slot >> 1) - 1;
        let dist = (2 | slot & 1) << nd >>> 0;
        if (slot < 14) dist = dist + treeRev(specPos, dist - slot, nd) >>> 0;
        else {
          dist = dist + (direct(nd - 4) << 4 >>> 0) >>> 0;
          dist = dist + treeRev(align, 0, 4) >>> 0;
        }
        rep0 = dist;
        if (rep0 === 4294967295) break;
      }
    } else {
      if (!bit(isRepG0, state)) {
        if (!bit(isRep0Long, (state << 4) + ps)) {
          state = state < 7 ? 9 : 11;
          if (rep0 >= pos) throw new Error("lzma: bad distance");
          out[pos] = out[pos - rep0 - 1];
          pos++;
          continue;
        }
      } else {
        let dist;
        if (!bit(isRepG1, state)) dist = rep1;
        else {
          if (!bit(isRepG2, state)) dist = rep2;
          else {
            dist = rep3;
            rep3 = rep2;
          }
          rep2 = rep1;
        }
        rep1 = rep0;
        rep0 = dist;
      }
      l = len(lenB, ps);
      state = state < 7 ? 8 : 11;
    }
    l += 2;
    if (rep0 >= pos) throw new Error("lzma: bad distance");
    let n = Math.min(l, outSize - pos), src = pos - rep0 - 1;
    while (n-- > 0) out[pos++] = out[src++];
  }
  if (pos !== outSize) throw new Error("lzma: short output " + pos + "/" + outSize);
  return out;
}
function vzipDecode(buf) {
  if (buf.length < 22 || buf[0] !== 86 || buf[1] !== 90) throw new Error("vzip: bad header");
  if (buf[2] !== 97) throw new Error("vzip: bad version");
  const n = buf.length;
  if (buf[n - 2] !== 122 || buf[n - 1] !== 118) throw new Error("vzip: bad footer");
  const size = (buf[n - 6] | buf[n - 5] << 8 | buf[n - 4] << 16 | buf[n - 3] << 24) >>> 0;
  return lzmaDecode(buf.subarray(7, 12), buf.subarray(12, n - 10), size);
}
var LEN_SIZE;
var init_lzma = __esm({
  "src/steam/lzma.js"() {
    LEN_SIZE = 256 + 256;
  }
});

// src/steam/client.js
function summariseApp(appId, kv) {
  const common = kv.common || {};
  const d = kv.depots || {};
  const branches = {};
  for (const [name, b] of Object.entries(d.branches || {})) branches[name] = { buildid: b.buildid || "", time: b.timeupdated ? Number(b.timeupdated) : 0, pwd: b.pwdrequired === "1", desc: b.description || "" };
  const depots = [];
  for (const [id, v] of Object.entries(d)) {
    if (!/^\d+$/.test(id) || typeof v !== "object") continue;
    const man2 = {};
    for (const [bn, m] of Object.entries(v.manifests || {})) man2[bn] = typeof m === "string" ? { gid: m } : { gid: m.gid, size: Number(m.size || 0), download: Number(m.download || 0) };
    const cfg = v.config || {};
    depots.push({ id: Number(id), name: v.name || "", os: cfg.oslist || "", arch: cfg.osarch || "", lang: cfg.language || "", dlc: v.dlcappid || "", shared: v.depotfromapp || "", manifests: man2 });
  }
  depots.sort((a, b) => a.id - b.id);
  return { appId, name: common.name || "", type: common.type || "", branches, depots };
}
var FALLBACK_CMS, sleep, td3, CDN_FALLBACK, PROTOCOL, STEAMID_INDIVIDUAL, GUARD, Steam;
var init_client = __esm({
  "src/steam/client.js"() {
    init_cm();
    init_proto();
    init_crypto();
    init_kv();
    init_manifest();
    init_lzma();
    init_esm();
    FALLBACK_CMS = ["cmp1-sea1.steamserver.net:443", "cmp2-sea1.steamserver.net:443", "cmp1-lhr1.steamserver.net:443", "cmp1-fra1.steamserver.net:443", "cmp1-ams1.steamserver.net:443", "cmp1-sto1.steamserver.net:443"];
    sleep = (ms) => new Promise((r3) => setTimeout(r3, ms));
    td3 = new TextDecoder();
    CDN_FALLBACK = ["cdn.cloudflare.steamstatic.com", "steamcdn-a.akamaihd.net", "cache1-lon1.steamcontent.com"];
    PROTOCOL = 65580;
    STEAMID_INDIVIDUAL = String(1n << 56n | 1n << 52n | 1n << 32n);
    GUARD = { None: 1, EmailCode: 2, DeviceCode: 3, DeviceConfirmation: 4, EmailConfirmation: 5 };
    Steam = class {
      constructor({ net: net3, log = () => {
      }, WS } = {}) {
        this.net = net3;
        this.log = log;
        this.WS = WS;
        this.cm = null;
        this.account = null;
        this.loggedOn = false;
        this.cell = 0;
        this.cdn = [];
        this.depotKeys = /* @__PURE__ */ new Map();
        this.appTokens = /* @__PURE__ */ new Map();
      }
      // The server list needs a plain web request (no CORS on Valve's API); WebSockets don't need CORS, so if the
      // request is blocked fall back to well-known Steam servers (what SteamKit does too).
      async cmList(cell = 0) {
        try {
          const r3 = await this.net.get("https://api.steampowered.com/ISteamDirectory/GetCMListForConnect/v1/?cellid=" + cell + "&cmtype=websockets&format=json");
          if (r3.status !== 200) throw new Error("CM list HTTP " + r3.status);
          const j = JSON.parse(td3.decode(r3.data));
          const list = (j.response && j.response.serverlist || []).filter((s2) => s2.type === "websockets" || !s2.type);
          if (!list.length) throw new Error("empty list");
          list.sort((a, b) => (a.wtd_load || 0) - (b.wtd_load || 0));
          this.listSource = "Steam directory";
          return list.map((s2) => s2.endpoint);
        } catch (e) {
          this.log("steam: server list unavailable (" + e.message + "); using built-in servers");
          this.listSource = "built-in servers (directory request failed)";
          return FALLBACK_CMS;
        }
      }
      async connect() {
        if (this.cm && this.cm.ws) return;
        const eps = await this.cmList(this.cell);
        let last = null;
        for (const ep of eps.slice(0, 6)) {
          const cm = new CM({ log: this.log, WS: this.WS });
          try {
            this.log("steam: connecting to " + ep);
            await cm.open("wss://" + ep + "/cmsocket/");
            cm.onClose = () => {
              this.loggedOn = false;
              this.log("steam: connection closed");
            };
            this.cm = cm;
            cm.send(EMSG.ClientHello, "CMsgClientHello", { protocol_version: PROTOCOL }, { steamid: "0", client_sessionid: 0 });
            return;
          } catch (e) {
            last = e;
            this.log("steam: " + ep + " failed: " + e.message);
          }
        }
        throw new Error("Could not connect to any Steam server (" + (last && last.message) + "). Steam may be rejecting browser connections.");
      }
      // Credentials -> refresh token. onGuard({type, hint}) must resolve to the code the user entered (or '' to wait for approval in the Steam app).
      async authenticate(username, password, { onGuard, guardData = "" } = {}) {
        await this.connect();
        const call = async (...args) => {
          for (let i = 0; ; i++) {
            try {
              await this.connect();
              return await this.cm.service(...args);
            } catch (e) {
              if (i > 0 || !/not connected|connection closed|timed out/i.test(e.message)) throw e;
              this.log("steam: reconnecting");
              this.cm = null;
            }
          }
        };
        const keepAlive = () => setInterval(() => {
          if (this.cm && this.cm.ws) this.cm.service("Authentication.GetPasswordRSAPublicKey#1", "CAuthentication_GetPasswordRSAPublicKey_Request", { account_name: username }, "CAuthentication_GetPasswordRSAPublicKey_Response", { authed: false }).catch(() => {
          });
        }, 8e3);
        const key = await call("Authentication.GetPasswordRSAPublicKey#1", "CAuthentication_GetPasswordRSAPublicKey_Request", { account_name: username }, "CAuthentication_GetPasswordRSAPublicKey_Response", { authed: false });
        const encrypted = b64(rsaEncrypt(key.publickey_mod, key.publickey_exp, new TextEncoder().encode(password)));
        const begin = await call("Authentication.BeginAuthSessionViaCredentials#1", "CAuthentication_BeginAuthSessionViaCredentials_Request", {
          account_name: username,
          encrypted_password: encrypted,
          encryption_timestamp: key.timestamp,
          remember_login: true,
          platform_type: 1,
          persistence: 1,
          website_id: "Client",
          guard_data: guardData,
          device_friendly_name: "mac-decomp-tools",
          device_details: { device_friendly_name: "mac-decomp-tools", platform_type: 1, os_type: 16 }
        }, "CAuthentication_BeginAuthSessionViaCredentials_Response", { authed: false });
        let clientId = begin.client_id;
        const steamid = begin.steamid;
        const types = (begin.allowed_confirmations || []).map((c) => c.confirmation_type);
        this.log("steam: guard options " + JSON.stringify(types));
        const codeType = types.includes(GUARD.DeviceCode) ? GUARD.DeviceCode : types.includes(GUARD.EmailCode) ? GUARD.EmailCode : 0;
        if (codeType && onGuard) {
          const ka = keepAlive();
          let code;
          try {
            code = await onGuard({ type: codeType === GUARD.DeviceCode ? "device" : "email", canApprove: types.includes(GUARD.DeviceConfirmation) });
          } finally {
            clearInterval(ka);
          }
          if (code) {
            await call("Authentication.UpdateAuthSessionWithSteamGuardCode#1", "CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request", { client_id: clientId, steamid, code, code_type: codeType }, "CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response", { authed: false });
          }
        }
        const interval = Math.max(1, Number(begin.interval) || 5) * 1e3;
        const deadline = Date.now() + 5 * 60 * 1e3;
        while (Date.now() < deadline) {
          const poll = await call("Authentication.PollAuthSessionStatus#1", "CAuthentication_PollAuthSessionStatus_Request", { client_id: clientId, request_id: begin.request_id }, "CAuthentication_PollAuthSessionStatus_Response", { authed: false });
          if (poll.new_client_id && poll.new_client_id !== "0") clientId = poll.new_client_id;
          if (poll.refresh_token) return { refreshToken: poll.refresh_token, account: poll.account_name || username, guardData: poll.new_guard_data || "" };
          await sleep(interval);
        }
        throw new Error("Timed out waiting for Steam Guard approval");
      }
      async logonToken(account, refreshToken) {
        await this.connect();
        const cm = this.cm;
        const wait = cm.waitFor(EMSG.ClientLogOnResponse, 3e4);
        cm.send(EMSG.ClientLogon, "CMsgClientLogon", {
          protocol_version: PROTOCOL,
          client_os_type: 16,
          client_language: "english",
          cell_id: this.cell,
          account_name: account,
          access_token: refreshToken,
          should_remember_password: true,
          supports_rate_limit_response: true,
          machine_name: "mac-decomp-tools"
        }, { steamid: STEAMID_INDIVIDUAL, client_sessionid: 0 });
        const m = await wait;
        const r3 = dec("CMsgClientLogonResponse", m.body);
        if (r3.eresult !== 1) {
          const e = new Error("Steam logon failed: " + eresultName(r3.eresult));
          e.eresult = r3.eresult;
          throw e;
        }
        this.cell = r3.cell_id || this.cell;
        this.account = account;
        this.loggedOn = true;
        cm.startHeartbeat(r3.heartbeat_seconds || r3.legacy_out_of_game_heartbeat_seconds || 9);
        return { cell: this.cell };
      }
      async login(username, password, opts = {}) {
        const a = await this.authenticate(username, password, opts);
        await this.logonToken(a.account, a.refreshToken);
        return a;
      }
      logout() {
        if (this.cm) this.cm.close();
        this.cm = null;
        this.loggedOn = false;
      }
      // ---- app / depot info ----
      async appInfo(appId) {
        const tok = await this.cm.request(EMSG.ClientPICSAccessTokenRequest, "CMsgClientPICSAccessTokenRequest", { appids: [appId], packageids: [] }, "CMsgClientPICSAccessTokenResponse");
        const t = (tok.body.app_access_tokens || []).find((x) => x.appid === appId);
        const token = t ? t.access_token : "0";
        this.appTokens.set(appId, token);
        const parts = await this.cm.request(EMSG.ClientPICSProductInfoRequest, "CMsgClientPICSProductInfoRequest", { apps: [{ appid: appId, access_token: token }], meta_data_only: false }, "CMsgClientPICSProductInfoResponse", { timeoutMs: 6e4, until: (m) => !m.response_pending });
        for (const p of parts) for (const a of p.body.apps || []) {
          if (a.appid !== appId || !a.buffer || !a.buffer.length) continue;
          let b = a.buffer;
          if (b[b.length - 1] === 0) b = b.subarray(0, b.length - 1);
          const kv = parseKV(td3.decode(b));
          return summariseApp(appId, kv.appinfo || kv);
        }
        const missing = parts.some((p) => (p.body.apps || []).some((a) => a.missing_token));
        throw new Error(missing ? "Steam says this app needs an access token your account does not have" : "Steam returned no info for app " + appId);
      }
      async depotKey(appId, depotId) {
        const k = appId + ":" + depotId;
        if (this.depotKeys.has(k)) return this.depotKeys.get(k);
        const r3 = await this.cm.request(EMSG.ClientGetDepotDecryptionKey, "CMsgClientGetDepotDecryptionKey", { depot_id: depotId, app_id: appId }, "CMsgClientGetDepotDecryptionKeyResponse");
        if (r3.body.eresult !== 1) throw new Error("Depot key refused: " + eresultName(r3.body.eresult) + (r3.body.eresult === 2 || r3.body.eresult === 5 || r3.body.eresult === 15 ? " (does this account own the game?)" : ""));
        const key = new Uint8Array(r3.body.depot_encryption_key);
        this.depotKeys.set(k, key);
        return key;
      }
      async cdnServers() {
        if (this.cdn.length) return this.cdn;
        const r3 = await this.cm.service("ContentServerDirectory.GetServersForSteamPipe#1", "CContentServerDirectory_GetServersForSteamPipe_Request", { cell_id: this.cell, max_servers: 20 }, "CContentServerDirectory_GetServersForSteamPipe_Response");
        const list = (r3.servers || []).filter((s2) => (s2.type === "SteamCache" || s2.type === "CDN") && s2.https_support !== "NA" && s2.host);
        list.sort((a, b) => a.weighted_load - b.weighted_load);
        this.cdn = list.map((s2) => ({ host: s2.vhost || s2.host, type: s2.type }));
        if (!this.cdn.length) throw new Error("Steam returned no content servers");
        return this.cdn;
      }
      async manifestRequestCode(appId, depotId, manifestId, branch = "public") {
        const r3 = await this.cm.service("ContentServerDirectory.GetManifestRequestCode#1", "CContentServerDirectory_GetManifestRequestCode_Request", { app_id: appId, depot_id: depotId, manifest_id: manifestId, app_branch: branch }, "CContentServerDirectory_GetManifestRequestCode_Response");
        return r3.manifest_request_code;
      }
      async cdnGet(path, { binary = true, tries = 40 } = {}) {
        const servers = [...await this.cdnServers()];
        const bad2 = /* @__PURE__ */ new Set();
        const errs = [];
        for (let i = 0; i < tries; i++) {
          const s2 = servers.find((x) => !bad2.has(x.host));
          if (!s2) break;
          try {
            const r3 = await this.net.get("https://" + s2.host + "/" + path, { binary });
            if (r3.status === 200) {
              this.cdn = [s2, ...servers.filter((x) => x !== s2)];
              return r3.data;
            }
            errs.push(s2.host + ": HTTP " + r3.status);
            if (r3.status === 401 || r3.status === 403) {
              if (i >= 2) break;
            } else bad2.add(s2.host);
            if (r3.status === 404) bad2.add(s2.host);
          } catch (e) {
            bad2.add(s2.host);
            errs.push(s2.host + ": " + String(e.message).slice(0, 40));
            this.log("steam: " + s2.host + " unreachable, trying the next server");
          }
          await sleep(200);
        }
        throw new Error("No content server answered. " + errs.filter((e, i, a) => a.findIndex((x) => x.split(":")[0] === e.split(":")[0]) === i).slice(-8).join("; "));
      }
      async manifest(appId, depotId, manifestId, branch = "public") {
        const key = await this.depotKey(appId, depotId);
        const code = await this.manifestRequestCode(appId, depotId, manifestId, branch);
        const z = await this.cdnGet("depot/" + depotId + "/manifest/" + manifestId + "/5/" + code);
        return parseManifest(z, key);
      }
      // Download, decrypt, decompress and verify one chunk.
      async chunk(appId, depotId, c) {
        const key = await this.depotKey(appId, depotId);
        const enc2 = await this.cdnGet("depot/" + depotId + "/chunk/" + c.sha);
        const dec2 = await decryptChunk(enc2, key);
        let out;
        if (dec2[0] === 86 && dec2[1] === 90 && dec2[2] === 97) out = vzipDecode(dec2);
        else if (dec2[0] === 80 && dec2[1] === 75) out = Object.values(unzipSync(dec2))[0];
        else if (dec2[0] === 86 && dec2[1] === 83 && dec2[2] === 90) throw new Error("chunk uses Zstandard (VSZ), which is not supported yet");
        else throw new Error("unknown chunk compression " + hex(dec2.subarray(0, 4)));
        if (out.length !== c.size) throw new Error("chunk size mismatch " + out.length + " != " + c.size);
        if (adler32(out) !== c.crc) throw new Error("chunk checksum mismatch (wrong depot key?)");
        return out;
      }
      // Assemble a whole file from its chunks, reporting progress as bytes arrive.
      async file(appId, depotId, f, { onBytes = () => {
      }, concurrency = 4 } = {}) {
        const out = new Uint8Array(f.size);
        let next = 0;
        const worker = async () => {
          for (; ; ) {
            const i = next++;
            if (i >= f.chunks.length) return;
            const c = f.chunks[i];
            const d = await this.chunk(appId, depotId, c);
            out.set(d, c.offset);
            onBytes(d.length);
          }
        };
        await Promise.all(Array.from({ length: Math.min(concurrency, f.chunks.length || 1) }, worker));
        return out;
      }
    };
  }
});

// src/steam/webclient.js
function jwt(t) {
  const p = String(t).split(".");
  if (p.length !== 3) throw new Error("not a Steam token");
  const j = p[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(decodeURIComponent(escape(atob(j + "=".repeat((4 - j.length % 4) % 4)))));
}
function parseHeaders(s2) {
  const o = {};
  for (const l of String(s2 || "").split(/\r?\n/)) {
    const i = l.indexOf(":");
    if (i > 0) o[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
  }
  return o;
}
var WEBAPI, GUARD2, sleep2, PLATFORMS, EResultNames, SteamWeb;
var init_webclient = __esm({
  "src/steam/webclient.js"() {
    init_client();
    init_client();
    init_proto();
    init_crypto();
    WEBAPI = "https://api.steampowered.com";
    GUARD2 = { EmailCode: 2, DeviceCode: 3, DeviceConfirmation: 4, EmailConfirmation: 5 };
    sleep2 = (ms) => new Promise((r3) => setTimeout(r3, ms));
    PLATFORMS = {
      mobile: { type: 3, website: "Mobile", headers: { "user-agent": "okhttp/4.9.2", cookie: "mobileClient=android; mobileClientVersion=777777 3.10.3", accept: "application/json, text/plain, */*" }, device: { device_friendly_name: "Galaxy S25", platform_type: 3, os_type: -500, gaming_device_type: 528 } },
      web: { type: 2, website: "Community", headers: { origin: "https://steamcommunity.com", referer: "https://steamcommunity.com", accept: "application/json, text/plain, */*" }, device: { device_friendly_name: "Safari", platform_type: 2 } }
    };
    EResultNames = { 1: "OK", 2: "Fail", 5: "InvalidPassword", 15: "AccessDenied", 16: "Timeout", 18: "InvalidState", 20: "ServiceUnavailable", 24: "Expired", 29: "DuplicateRequest", 65: "InvalidLoginAuthCode", 84: "RateLimitExceeded", 88: "TwoFactorCodeMismatch", 107: "AccountLoginDeniedNeedTwoFactor" };
    SteamWeb = class extends Steam {
      constructor(o) {
        super(o);
        this.platform = o && o.platform || "mobile";
        this.refreshToken = null;
        this.accessToken = null;
        this.accessExp = 0;
        this.steamId = null;
        this.loggedOn = false;
      }
      // One unified-service call. GET for the RSA key, POST (multipart) for the rest, like steam-session's WebApiTransport.
      async api(iface, method, reqType, req, respType, { token = null, get = false, version = 1 } = {}) {
        let url = `${WEBAPI}/I${iface}Service/${method}/v${version}/`;
        const q = [];
        if (token) q.push("access_token=" + encodeURIComponent(token));
        const body = reqType ? b64(enc(reqType, req)) : "";
        let opts;
        if (get) {
          if (body) q.push("input_protobuf_encoded=" + encodeURIComponent(body));
          opts = { method: "GET", headers: { ...PLATFORMS[this.platform].headers } };
          if (this.platform === "mobile") q.push("origin=SteamMobile");
        } else {
          const bnd = "----dc" + Math.random().toString(16).slice(2);
          opts = { method: "POST", headers: { ...PLATFORMS[this.platform].headers, "content-type": "multipart/form-data; boundary=" + bnd }, body: body ? `--${bnd}\r
Content-Disposition: form-data; name="input_protobuf_encoded"\r
\r
${body}\r
--${bnd}--\r
` : "" };
        }
        if (q.length) url += "?" + q.join("&");
        const r3 = await this.net.request(url, opts);
        const h = parseHeaders(r3.headers);
        const er = h["x-eresult"] === void 0 ? r3.status >= 200 && r3.status < 300 ? 1 : 2 : parseInt(h["x-eresult"], 10);
        if (r3.status < 200 || r3.status >= 300) {
          const e = new Error(`Steam web API ${iface}/${method}: HTTP ${r3.status}${h["x-error_message"] ? " " + h["x-error_message"] : ""}`);
          e.status = r3.status;
          throw e;
        }
        if (er !== 1) {
          const e = new Error(`${iface}.${method} failed: ${EResultNames[er] || "EResult " + er}${h["x-error_message"] ? " (" + h["x-error_message"] + ")" : ""}`);
          e.eresult = er;
          throw e;
        }
        return respType ? dec(respType, r3.data) : null;
      }
      async connect() {
      }
      async authenticate(username, password, { onGuard, guardData = "" } = {}) {
        const key = await this.api("Authentication", "GetPasswordRSAPublicKey", "CAuthentication_GetPasswordRSAPublicKey_Request", { account_name: username }, "CAuthentication_GetPasswordRSAPublicKey_Response", { get: true });
        const encrypted = b64(rsaEncrypt(key.publickey_mod, key.publickey_exp, new TextEncoder().encode(password)));
        const P = PLATFORMS[this.platform];
        const begin = await this.api("Authentication", "BeginAuthSessionViaCredentials", "CAuthentication_BeginAuthSessionViaCredentials_Request", {
          account_name: username,
          encrypted_password: encrypted,
          encryption_timestamp: key.timestamp,
          remember_login: true,
          persistence: 1,
          website_id: P.website,
          guard_data: guardData,
          device_friendly_name: P.device.device_friendly_name,
          device_details: P.device
        }, "CAuthentication_BeginAuthSessionViaCredentials_Response");
        let clientId = begin.client_id;
        const types = (begin.allowed_confirmations || []).map((c) => c.confirmation_type);
        this.log("steam: guard options " + JSON.stringify(types));
        const codeType = types.includes(GUARD2.DeviceCode) ? GUARD2.DeviceCode : types.includes(GUARD2.EmailCode) ? GUARD2.EmailCode : 0;
        if (codeType && onGuard) {
          const code = await onGuard({ type: codeType === GUARD2.DeviceCode ? "device" : "email", canApprove: types.includes(GUARD2.DeviceConfirmation) });
          if (code) await this.api("Authentication", "UpdateAuthSessionWithSteamGuardCode", "CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request", { client_id: clientId, steamid: begin.steamid, code, code_type: codeType }, "CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response");
        }
        const interval = Math.max(1, Number(begin.interval) || 5) * 1e3;
        const deadline = Date.now() + 5 * 60 * 1e3;
        while (Date.now() < deadline) {
          const poll = await this.api("Authentication", "PollAuthSessionStatus", "CAuthentication_PollAuthSessionStatus_Request", { client_id: clientId, request_id: begin.request_id }, "CAuthentication_PollAuthSessionStatus_Response");
          if (poll.new_client_id && poll.new_client_id !== "0") clientId = poll.new_client_id;
          if (poll.refresh_token) return { refreshToken: poll.refresh_token, account: poll.account_name || username, guardData: poll.new_guard_data || "" };
          await sleep2(interval);
        }
        throw new Error("Timed out waiting for Steam Guard approval");
      }
      // Refresh token -> short-lived access token for the web API.
      async logonToken(account, refreshToken) {
        this.refreshToken = refreshToken;
        this.account = account;
        const sub = jwt(refreshToken).sub;
        this.steamId = sub;
        await this.access(true);
        this.loggedOn = true;
        return {};
      }
      async access(force = false) {
        if (!force && this.accessToken && Date.now() / 1e3 < this.accessExp - 60) return this.accessToken;
        const r3 = await this.api("Authentication", "GenerateAccessTokenForApp", "CAuthentication_AccessToken_GenerateForApp_Request", { refresh_token: this.refreshToken, steamid: this.steamId, renewal_type: 0 }, "CAuthentication_AccessToken_GenerateForApp_Response");
        this.accessToken = r3.access_token;
        try {
          this.accessExp = jwt(r3.access_token).exp || 0;
        } catch {
          this.accessExp = 0;
        }
        return this.accessToken;
      }
      logout() {
        this.loggedOn = false;
        this.accessToken = null;
      }
      async appInfo() {
        throw new Error("App info needs the Steam WebSocket (blocked from browsers). Enter the depot ID, manifest ID and depot key from SteamDB instead.");
      }
      setDepotKey(appId, depotId, hex2) {
        const h = String(hex2 || "").trim().toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(h)) throw new Error("The depot key must be 64 hex characters (from the depot page on SteamDB).");
        this.depotKeys.set(appId + ":" + depotId, unhex(h));
      }
      async depotKey(appId, depotId) {
        const k = this.depotKeys.get(appId + ":" + depotId);
        if (!k) throw new Error("No depot key for depot " + depotId + ". Paste it from SteamDB (depot page \u2192 decryption key).");
        return k;
      }
      async cdnServers() {
        if (this.cdn.length) return this.cdn;
        const token = await this.access();
        const r3 = await this.api("ContentServerDirectory", "GetServersForSteamPipe", "CContentServerDirectory_GetServersForSteamPipe_Request", { cell_id: this.cell, max_servers: 20 }, "CContentServerDirectory_GetServersForSteamPipe_Response", { token, get: true });
        const list = (r3.servers || []).filter((s2) => (s2.type === "SteamCache" || s2.type === "CDN") && s2.https_support !== "NA" && s2.host);
        list.sort((a, b) => (a.type === "CDN" ? 0 : 1) - (b.type === "CDN" ? 0 : 1) || a.weighted_load - b.weighted_load);
        const all = list.map((s2) => ({ host: s2.vhost || s2.host, type: s2.type })), fb = CDN_FALLBACK.map((host) => ({ host, type: "fallback" }));
        this.cdn = [...all.filter((x) => x.type === "CDN"), ...all.filter((x) => x.type !== "CDN").slice(0, 2), ...fb, ...all.filter((x) => x.type !== "CDN").slice(2)];
        if (!this.cdn.length) throw new Error("Steam returned no content servers");
        return this.cdn;
      }
      async manifestRequestCode(appId, depotId, manifestId, branch = "public") {
        const token = await this.access();
        const args = ["ContentServerDirectory", "GetManifestRequestCode", "CContentServerDirectory_GetManifestRequestCode_Request", { app_id: appId, depot_id: depotId, manifest_id: manifestId, app_branch: branch }, "CContentServerDirectory_GetManifestRequestCode_Response"];
        let err2;
        for (const get of [true, false]) {
          try {
            const r3 = await this.api(...args, { token, get });
            if (r3.manifest_request_code && String(r3.manifest_request_code) !== "0") return r3.manifest_request_code;
          } catch (e) {
            err2 = e;
          }
        }
        const c = this.codes && this.codes[depotId + ":" + manifestId];
        if (c) return c.code;
        throw new Error((err2 ? err2.message + ". " : "") + "The web API would not give a manifest code. Open the Steam tab and tap \u201CGet keys and app info\u201D (it fetches codes for the current builds), then try again right away.");
      }
    };
  }
});

// src/store.js
function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r3 = indexedDB.open(DB, 2);
    r3.onupgradeneeded = () => {
      const d = r3.result;
      if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv");
      if (!d.objectStoreNames.contains("blobs")) d.createObjectStore("blobs");
      if (!d.objectStoreNames.contains("kb")) d.createObjectStore("kb");
      if (!d.objectStoreNames.contains("kblog")) d.createObjectStore("kblog");
    };
    r3.onsuccess = () => resolve(r3.result);
    r3.onerror = () => reject(r3.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s2 = t.objectStore(store);
    const req = fn(s2);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error("IndexedDB transaction aborted"));
  });
}
var DB, dbp, kvGet, kvSet, kvDel, blobGet, blobSet, blobDel;
var init_store = __esm({
  "src/store.js"() {
    DB = "mac-decomp";
    dbp = null;
    kvGet = (k) => tx("kv", "readonly", (s2) => s2.get(k));
    kvSet = (k, v) => tx("kv", "readwrite", (s2) => s2.put(v, k));
    kvDel = (k) => tx("kv", "readwrite", (s2) => s2.delete(k));
    blobGet = (k) => tx("blobs", "readonly", (s2) => s2.get(k));
    blobSet = (k, v) => tx("blobs", "readwrite", (s2) => s2.put(v, k));
    blobDel = (k) => tx("blobs", "readwrite", (s2) => s2.delete(k));
  }
});

// src/steam/shared.js
var shared_exports = {};
__export(shared_exports, {
  BRIDGE_AUTH: () => BRIDGE_AUTH,
  BRIDGE_KEY: () => BRIDGE_KEY,
  sharedGet: () => sharedGet,
  sharedSet: () => sharedSet
});
async function sharedGet(k) {
  try {
    if (has()) {
      const v = await GM.getValue(k);
      return v == null ? null : typeof v === "string" ? JSON.parse(v) : v;
    }
  } catch (e) {
    console.warn("[DC] shared get", e);
  }
  return null;
}
async function sharedSet(k, v) {
  if (!has()) throw new Error("This userscript manager does not give the script shared storage (GM.setValue)");
  await GM.setValue(k, JSON.stringify(v));
}
var has, BRIDGE_KEY, BRIDGE_AUTH;
var init_shared = __esm({
  "src/steam/shared.js"() {
    has = () => typeof GM !== "undefined" && GM.getValue && GM.setValue;
    BRIDGE_KEY = "dc-steam-bridge";
    BRIDGE_AUTH = "dc-steam-cm-auth";
  }
});

// src/steam/session.js
var session_exports = {};
__export(session_exports, {
  DEFAULT_APP: () => DEFAULT_APP,
  S: () => S,
  choose: () => choose,
  codeFiles: () => codeFiles,
  deleteFile: () => deleteFile,
  downloadFiles: () => downloadFiles,
  ensureOnline: () => ensureOnline,
  fetchManifest: () => fetchManifest,
  findFile: () => findFile,
  forget: () => forget,
  hex: () => hex,
  hooks: () => hooks,
  importBridge: () => importBridge,
  init: () => init,
  isCode: () => isCode,
  loadApp: () => loadApp,
  net: () => net,
  openSteamTab: () => openSteamTab,
  pickDepot: () => pickDepot,
  readFile: () => readFile,
  reconnect: () => reconnect,
  resolveFile: () => resolveFile,
  setKey: () => setKey,
  setTarget: () => setTarget,
  signIn: () => signIn,
  signOut: () => signOut,
  testConnection: () => testConnection
});
function gmOnce(api, url, kind2, extra = {}) {
  return new Promise((resolve, reject) => {
    const opts = {
      method: extra.method || "GET",
      url,
      anonymous: true,
      timeout: 12e4,
      ...extra.headers ? { headers: extra.headers } : {},
      ...extra.body ? { data: extra.body } : {},
      onload: async (r3) => {
        try {
          let data;
          if (kind2 === "arraybuffer") data = new Uint8Array(r3.response || 0);
          else if (kind2 === "blob") data = new Uint8Array(await r3.response.arrayBuffer());
          else {
            const t = r3.responseText || "";
            data = new Uint8Array(t.length);
            for (let i = 0; i < t.length; i++) data[i] = t.charCodeAt(i) & 255;
          }
          resolve({ status: r3.status, data, headers: r3.responseHeaders || "" });
        } catch (e) {
          reject(new Error("bad response: " + e.message));
        }
      },
      onerror: (e) => {
        let d = "";
        try {
          d = JSON.stringify(e, Object.getOwnPropertyNames(Object(e))).slice(0, 160);
        } catch {
        }
        reject(new Error("network error" + (e && e.error ? " (" + e.error + ")" : "") + (d && d !== "{}" ? " " + d : "")));
      },
      ontimeout: () => reject(new Error("timed out"))
    };
    if (kind2 === "text") opts.overrideMimeType = "text/plain; charset=x-user-defined";
    else opts.responseType = kind2;
    try {
      api(opts);
    } catch (e) {
      reject(new Error("GM request threw: " + e.message));
    }
  });
}
function client() {
  if (!S.steam) S.steam = hooks.make();
  S.steam.codes = S.codes;
  return S.steam;
}
async function importBridge({ quiet = false } = {}) {
  const r3 = await sharedGet(BRIDGE_KEY);
  if (!r3 || !r3.app) {
    if (!quiet) note("nothing from the Steam tab yet");
    return false;
  }
  let n = 0;
  for (const [d, k] of Object.entries(r3.keys || {})) if (S.keys[d] !== k) {
    S.keys[d] = k;
    n++;
  }
  await kvSet("steam:keys", S.keys);
  S.app = r3.app;
  S.appId = r3.app.appId;
  S.bridgeAt = r3.at;
  Object.assign(S.codes, r3.codes || {});
  pickDepot();
  await saveSel();
  if (n || !quiet) note(`from the Steam tab: ${Object.keys(r3.keys || {}).length} depot keys, ${r3.app.depots.length} depots`);
  S.onChange();
  return true;
}
function openSteamTab() {
  window.open("https://steamcommunity.com/?dc=1", "_blank");
}
async function init() {
  S.remembered = await kvGet("steam:auth") || null;
  S.keys = await kvGet("steam:keys") || {};
  const sel = await kvGet("steam:sel") || {};
  Object.assign(S, { appId: sel.appId || DEFAULT_APP, branch: sel.branch || "public", depotId: sel.depotId || 0, manifestId: sel.manifestId || "" });
  if (sel.app) S.app = sel.app;
  if (S.depotId && S.manifestId) await openManifest(S.depotId, S.manifestId, { quiet: true });
  await importBridge({ quiet: true }).catch(() => {
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) importBridge({ quiet: true }).catch(() => {
    });
  });
  S.onChange();
}
function run(label, fn) {
  S.queued = (S.queued || 0) + 1;
  S.onChange();
  const job = chain.then(async () => {
    S.queued--;
    set({ busy: label, err: "" });
    try {
      return await fn();
    } catch (e) {
      set({ err: String(e.message || e) });
      note("error: " + (e.message || e));
      throw e;
    } finally {
      set({ busy: "", progress: null });
    }
  });
  chain = job.catch(() => {
  });
  return job;
}
async function ensureOnline() {
  if (S.steam && S.steam.loggedOn) return;
  if (!S.remembered) throw new Error("Not signed in to Steam. Open DC \u2192 Assets and sign in.");
  S.signedIn = false;
  await reconnect();
}
async function forget() {
  if (S.steam) S.steam.logout();
  S.steam = null;
  S.remembered = null;
  await kvDel("steam:auth");
  set({ signedIn: false, account: null });
}
function signOut() {
  if (S.steam) S.steam.logout();
  S.steam = null;
  set({ signedIn: false });
}
async function setKey(depotId, hex2) {
  S.keys[depotId] = String(hex2 || "").trim().toLowerCase();
  await kvSet("steam:keys", S.keys);
  S.onChange();
}
function setTarget({ appId, depotId, manifestId, branch }) {
  if (appId) S.appId = appId;
  if (depotId !== void 0) S.depotId = depotId;
  if (manifestId !== void 0) S.manifestId = String(manifestId).trim();
  if (branch) S.branch = branch;
  saveSel();
  S.onChange();
}
async function ensureOnlineInner() {
  if (!(S.steam && S.steam.loggedOn)) {
    if (!S.remembered) throw new Error("Not signed in to Steam.");
    if (S.steam) S.steam.logout();
    S.steam = null;
    const c = client();
    await c.logonToken(S.remembered.account, S.remembered.refreshToken);
    S.signedIn = true;
    S.account = S.remembered.account;
  }
}
function pickDepot() {
  const a = S.app;
  if (!a) return;
  const has2 = (d2) => d2.manifests[S.branch] && d2.manifests[S.branch].gid;
  let d = a.depots.find((x) => x.id === S.depotId && has2(x)) || a.depots.find((x) => /mac/i.test(x.os) && has2(x)) || a.depots.find((x) => /mac/i.test(x.os)) || a.depots.find(has2) || a.depots[0];
  if (d) {
    S.depotId = d.id;
    const m = d.manifests[S.branch];
    if (m && m.gid) S.manifestId = m.gid;
  }
}
function choose({ branch, depotId, manifestId }) {
  if (branch !== void 0) {
    S.branch = branch;
    pickDepot();
  }
  if (depotId !== void 0) {
    S.depotId = depotId;
    const d = S.app && S.app.depots.find((x) => x.id === depotId);
    const m = d && d.manifests[S.branch];
    S.manifestId = m && m.gid ? m.gid : "";
  }
  if (manifestId !== void 0) S.manifestId = String(manifestId).trim();
  saveSel();
  S.onChange();
}
async function haveIndex(depot, mid) {
  return await kvGet(`steam:have:${depot}:${mid}`) || {};
}
async function openManifest(depot, mid, { quiet } = {}) {
  const m = await kvGet(`steam:man:${depot}:${mid}`);
  if (!m) return false;
  S.manifest = m;
  S.have = await haveIndex(depot, mid);
  if (!quiet) note(`manifest ${mid}: ${m.files.length} files (from this device)`);
  return true;
}
function resolveFile(p) {
  if (!S.manifest) return null;
  const want = p.replace(/^\/+/, "").replace(/\\/g, "/");
  const files2 = S.manifest.files;
  const exact = files2.find((f) => f.name === want);
  if (exact) return exact;
  const lw = want.toLowerCase();
  const sfx = files2.filter((f) => !isDir(f) && f.name.toLowerCase().endsWith("/" + lw) || f.name.toLowerCase() === lw);
  return sfx.length === 1 ? sfx[0] : null;
}
async function readFile(name) {
  const m = S.manifest;
  if (!m) return null;
  return await blobGet(fileKey(m.depot, m.id, name)) || null;
}
async function deleteFile(name) {
  const m = S.manifest;
  if (!m) return;
  await blobDel(fileKey(m.depot, m.id, name));
  delete S.have[name];
  await kvSet(`steam:have:${m.depot}:${m.id}`, S.have);
  S.onChange();
}
function wsProbe(url, ms = 7e3) {
  return new Promise((resolve) => {
    let ws, done = false;
    const fin = (r3) => {
      if (!done) {
        done = true;
        clearTimeout(t);
        try {
          ws && ws.close();
        } catch {
        }
        resolve(r3);
      }
    };
    const t = setTimeout(() => fin({ ok: false, why: "timed out" }), ms);
    try {
      ws = new WebSocket(url);
    } catch (e) {
      return fin({ ok: false, why: "constructor threw: " + e.message });
    }
    ws.onopen = () => fin({ ok: true });
    ws.onerror = () => {
    };
    ws.onclose = (e) => fin({ ok: false, why: "closed, code " + e.code + (e.reason ? " " + e.reason : "") });
  });
}
function iframeWs(url, ms = 9e3) {
  return new Promise((resolve) => {
    const f = document.createElement("iframe");
    f.setAttribute("sandbox", "allow-scripts");
    f.style.display = "none";
    const done = (r3) => {
      window.removeEventListener("message", on);
      clearTimeout(t);
      f.remove();
      resolve(r3);
    };
    const on = (e) => {
      if (e.source === f.contentWindow && e.data && e.data.dcws) done(e.data.dcws);
    };
    const t = setTimeout(() => done({ ok: false, why: "timed out" }), ms);
    window.addEventListener("message", on);
    f.srcdoc = "<script>try{var w=new WebSocket(" + JSON.stringify(url) + ');w.onopen=function(){parent.postMessage({dcws:{ok:true}},"*")};w.onclose=function(e){parent.postMessage({dcws:{ok:false,why:"closed, code "+e.code}},"*")}}catch(e){parent.postMessage({dcws:{ok:false,why:String(e)}},"*")}</script>';
    document.body.append(f);
  });
}
async function testConnection() {
  const steps = [];
  const add = (ok2, msg) => {
    steps.push({ ok: ok2, msg });
    S.diag = steps.slice();
    S.onChange();
  };
  const viol = [];
  const onViol = (e) => viol.push(`${e.effectiveDirective} blocked ${e.blockedURI}`);
  document.addEventListener("securitypolicyviolation", onViol);
  try {
    const r3 = await fetch(location.href, { method: "HEAD", cache: "no-store" });
    const csp = r3.headers.get("content-security-policy");
    const cn = csp && /connect-src[^;]*/.exec(csp);
    add(true, csp ? "Page CSP: " + (cn ? cn[0].slice(0, 260) : "no connect-src (falls back to default-src)") : "Page sends no Content-Security-Policy header");
  } catch (e) {
    add(false, "Could not read the page headers: " + e.message);
  }
  const api = gmApi();
  if (!api) add(false, "No GM.xmlHttpRequest in this script (the manager did not grant it)");
  else {
    for (const u of ["https://api.github.com/zen", "https://store.steampowered.com/", "https://api.steampowered.com/ISteamWebAPIUtil/GetServerInfo/v1/", "https://cmp1-sea1.steamserver.net/cmsocket/", "https://steamcdn-a.akamaihd.net/", "https://cdn.cloudflare.steamstatic.com/", "https://cache1-lon1.steamcontent.com/", "https://cache8-fra1.steamcontent.com/", "https://cache2-waw2.steamcontent.com/", "https://api.steampowered.com/ISteamDirectory/GetCMListForConnect/v1/?cellid=0&cmtype=websockets"]) {
      let res = null;
      const errs = [];
      for (const kind2 of ["arraybuffer", "text"]) {
        try {
          res = await gmOnce(api, u, kind2);
          break;
        } catch (e) {
          errs.push(kind2 + ": " + e.message);
        }
      }
      add(!!res && res.status < 500, res ? `Manager request to ${new URL(u).host}${/cmsocket/.test(u) ? "/cmsocket/" : ""}: HTTP ${res.status}${/cmsocket/.test(u) ? " " + String(res.headers).replace(/\s+/g, " ").slice(0, 200) : ""}` : `Manager request to ${new URL(u).host} failed (${errs.join("; ")})`);
    }
  }
  for (const u of ["https://store.steampowered.com/", "https://api.steampowered.com/", "https://cmp1-sea1.steamserver.net/", "https://steamcdn-a.akamaihd.net/", "https://cdn.cloudflare.steamstatic.com/", "https://cache1-lon1.steamcontent.com/", "https://cache2-waw2.steamcontent.com/"]) {
    try {
      await fetch(u, { mode: "no-cors", cache: "no-store" });
      add(true, "Page reaches " + new URL(u).host);
    } catch (e) {
      add(false, "Page cannot reach " + new URL(u).host + ": " + e.message);
    }
  }
  if (api && steps.some((x) => !x.ok && /Manager request to (store|api)\.steampowered/.test(x.msg)) && steps.some((x) => x.ok && /Manager request to api\.github/.test(x.msg))) add(false, "The manager reaches GitHub but not Steam: likely Safari\u2019s per-site permission for the Userscripts extension. Settings \u2192 Safari \u2192 Extensions \u2192 Userscripts \u2192 set other websites to Allow, then rerun.");
  try {
    const w = new SteamWeb({ net, log: () => {
    } });
    const k = await w.api("Authentication", "GetPasswordRSAPublicKey", "CAuthentication_GetPasswordRSAPublicKey_Request", { account_name: "steam" }, "CAuthentication_GetPasswordRSAPublicKey_Response", { get: true });
    add(true, "Steam web API login service answers (RSA key " + (k.publickey_mod || "").length * 4 + " bit) \u2014 sign-in by password will work");
  } catch (e) {
    add(false, "Steam web API login service: " + e.message);
  }
  try {
    const r3 = await net.request("https://api.steampowered.com/IContentServerDirectoryService/GetServersForSteamPipe/v1/?cell_id=0&max_servers=3", { headers: { origin: "https://steamcommunity.com" } });
    add(r3.status === 200 || r3.status === 401 || r3.status === 403, "Content-server directory without a token: HTTP " + r3.status + (r3.status === 200 ? " (public)" : " (needs your sign-in token, as expected)"));
  } catch (e) {
    add(false, "Content-server directory: " + e.message);
  }
  const echo = await wsProbe("wss://ws.postman-echo.com/raw");
  add(echo.ok, echo.ok ? "WebSocket to an unrelated server works (page allows WebSockets)" : "WebSocket to an unrelated server also fails: " + echo.why);
  const c = new Steam({ net, log: () => {
  } });
  let eps = await c.cmList(0);
  add(true, `Server list: ${eps.length} servers from ${c.listSource}`);
  let opened = null;
  for (const ep of [...eps.slice(0, 2), "cmp1-sea1.steamserver.net:27018", "cmp1-sea1.steamserver.net:27021"]) {
    const r3 = await wsProbe("wss://" + ep + "/cmsocket/");
    add(r3.ok, `WebSocket to ${ep}: ${r3.ok ? "opened" : r3.why}`);
    if (r3.ok) {
      opened = ep;
      break;
    }
  }
  if (!opened) {
    const r3 = await iframeWs("wss://" + eps[0] + "/cmsocket/");
    add(r3.ok, "WebSocket to Steam from a sandboxed frame (no origin): " + (r3.ok ? "opened" : r3.why));
    if (r3.ok) add(true, "Steam accepts connections without an origin; the script can use that route.");
  }
  document.removeEventListener("securitypolicyviolation", onViol);
  if (viol.length) add(false, "The page\u2019s security policy blocked: " + [...new Set(viol)].join("; "));
  if (!opened) {
    add(false, viol.length ? "The page blocks the connection (see above)." : "No policy block was reported, so Steam itself (or the network) is refusing browser WebSocket connections.");
    return steps;
  }
  try {
    const cm = new CM({});
    await cm.open("wss://" + opened + "/cmsocket/", 8e3);
    cm.send(EMSG.ClientHello, "CMsgClientHello", { protocol_version: PROTOCOL }, { steamid: "0", client_sessionid: 0 });
    const r3 = await cm.service("Authentication.GetPasswordRSAPublicKey#1", "CAuthentication_GetPasswordRSAPublicKey_Request", { account_name: "steam" }, "CAuthentication_GetPasswordRSAPublicKey_Response", { authed: false, timeoutMs: 1e4 });
    add(true, "Steam answered a protocol request (RSA key " + (r3.publickey_mod || "").length / 2 * 8 + " bit)");
    cm.close();
  } catch (e) {
    add(false, "Steam did not answer: " + e.message);
  }
  return steps;
}
var gmApi, net, DEFAULT_APP, fileKey, S, note, set, hooks, saveSel, chain, signIn, reconnect, loadApp, fetchManifest, findFile, downloadFiles, isCode, codeFiles;
var init_session = __esm({
  "src/steam/session.js"() {
    init_client();
    init_webclient();
    init_cm();
    init_store();
    init_manifest();
    init_crypto();
    init_shared();
    gmApi = () => typeof GM !== "undefined" && GM.xmlHttpRequest ? GM.xmlHttpRequest : typeof GM_xmlhttpRequest !== "undefined" ? GM_xmlhttpRequest : null;
    net = {
      async get(url) {
        const errs = [];
        try {
          const r3 = await fetch(url, { cache: "no-store" });
          return { status: r3.status, data: new Uint8Array(await r3.arrayBuffer()) };
        } catch (e) {
          errs.push("fetch: " + e.message);
        }
        const api = gmApi();
        if (api) for (const kind2 of ["arraybuffer", "blob", "text"]) {
          try {
            return await gmOnce(api, url, kind2);
          } catch (e) {
            errs.push(kind2 + ": " + e.message);
          }
        }
        else errs.push("no userscript-manager request API");
        throw new Error(new URL(url).host + " unreachable (" + errs.join("; ") + ")");
      },
      // Any method, headers and body, through the userscript manager only (no CORS).
      async request(url, { method = "GET", headers, body } = {}) {
        const api = gmApi();
        if (!api) throw new Error("This userscript manager gives the script no request API");
        const errs = [];
        for (const kind2 of ["arraybuffer", "blob", "text"]) {
          try {
            return await gmOnce(api, url, kind2, { method, headers, body });
          } catch (e) {
            errs.push(kind2 + ": " + e.message);
          }
        }
        throw new Error(new URL(url).host + " unreachable (" + errs.join("; ") + ")");
      }
    };
    DEFAULT_APP = 324510;
    fileKey = (depot, mid, name) => `sf:${depot}:${mid}:${name}`;
    S = {
      codes: {},
      steam: null,
      signedIn: false,
      account: null,
      remembered: null,
      // {account, refreshToken}
      appId: DEFAULT_APP,
      app: null,
      branch: "public",
      depotId: 0,
      manifestId: "",
      keys: {},
      manifest: null,
      have: {},
      busy: "",
      err: "",
      log: [],
      guard: null,
      progress: null,
      onChange: () => {
      }
    };
    note = (m) => {
      S.log.push((/* @__PURE__ */ new Date()).toLocaleTimeString("en-GB") + " " + m);
      if (S.log.length > 80) S.log.shift();
      S.onChange();
    };
    set = (patch) => {
      Object.assign(S, patch);
      S.onChange();
    };
    hooks = { make: () => new SteamWeb({ net, log: note }) };
    saveSel = () => kvSet("steam:sel", { appId: S.appId, branch: S.branch, depotId: S.depotId, manifestId: S.manifestId, app: S.app });
    chain = Promise.resolve();
    signIn = (username, password, onGuard) => run("Signing in\u2026 (approve it in the Steam app if it asks)", async () => {
      const c = client();
      c.logout();
      S.steam = null;
      const cc = client();
      note(`signing in as ${username} (password: ${[...password].length} characters)`);
      const a = await cc.authenticate(username, password, { onGuard });
      S.remembered = { account: a.account, refreshToken: a.refreshToken, platform: cc.platform };
      await kvSet("steam:auth", S.remembered);
      await cc.logonToken(a.account, a.refreshToken);
      set({ signedIn: true, account: a.account });
      note("signed in as " + a.account);
    });
    reconnect = () => run("Reconnecting\u2026", async () => {
      if (!S.remembered) throw new Error("No saved sign-in. Sign in with your password once.");
      if (S.steam) S.steam.logout();
      S.steam = null;
      const c = client();
      try {
        await c.logonToken(S.remembered.account, S.remembered.refreshToken);
      } catch (e) {
        if (e.eresult === 5 || e.eresult === 8 || /AccessDenied|Expired|InvalidPassword/.test(e.message)) {
          await forget();
          throw new Error("Steam rejected the saved sign-in; sign in with your password again.");
        }
        throw e;
      }
      set({ signedIn: true, account: S.remembered.account });
      note("signed in as " + S.remembered.account + " (saved sign-in)");
    });
    loadApp = (appId) => run("Loading app info\u2026", async () => {
      await ensureOnlineInner();
      const info = await client().appInfo(appId);
      S.appId = appId;
      S.app = info;
      if (!info.branches[S.branch]) S.branch = "public";
      pickDepot();
      await saveSel();
      S.onChange();
      note(`app ${appId}: ${info.name || "?"} \xB7 ${info.depots.length} depots \xB7 ${Object.keys(info.branches).length} branches`);
      return info;
    });
    fetchManifest = ({ force = false } = {}) => run("Fetching the file list\u2026", async () => {
      const depot = S.depotId, mid = S.manifestId;
      if (!depot || !mid) throw new Error("Pick a depot and manifest first.");
      if (!force && await openManifest(depot, mid)) {
        S.onChange();
        return S.manifest;
      }
      await ensureOnlineInner();
      if (client().setDepotKey) client().setDepotKey(S.appId, depot, S.keys[depot]);
      const m = await client().manifest(S.appId, depot, mid, S.branch);
      const slim = { depot: m.depot, id: m.id, time: m.time, bytes: m.bytes, cbytes: m.cbytes, chunks: m.chunks, files: m.files };
      await kvSet(`steam:man:${depot}:${m.id}`, slim);
      S.manifest = slim;
      S.have = await haveIndex(depot, m.id);
      await saveSel();
      note(`manifest ${m.id}: ${m.files.length} files, ${(m.bytes / 1048576).toFixed(0)} MB`);
      return slim;
    });
    findFile = (name) => S.manifest && S.manifest.files.find((f) => f.name === name);
    downloadFiles = (names, { maxBytes = Infinity } = {}) => run("Downloading\u2026", async () => {
      const m = S.manifest;
      if (!m) throw new Error("Fetch the file list first.");
      await ensureOnlineInner();
      if (client().setDepotKey) client().setDepotKey(S.appId, m.depot, S.keys[m.depot]);
      const todo = names.map((n) => findFile(n)).filter((f) => f && !isDir(f) && !S.have[f.name]);
      const total = todo.reduce((a, f) => a + f.size, 0);
      if (total > maxBytes) throw new Error(`That is ${(total / 1048576).toFixed(0)} MB, over the ${(maxBytes / 1048576).toFixed(0)} MB limit for one request. Ask for fewer or smaller files.`);
      let done = 0;
      const out = { ok: [], failed: [] };
      for (const f of todo) {
        try {
          set({ progress: { label: f.name, f: total ? done / total : 0 } });
          const bytes2 = await client().file(S.appId, m.depot, f, { onBytes: (n) => {
            done += n;
            S.progress = { label: f.name, f: total ? done / total : 0 };
            S.onChange();
          } });
          await blobSet(fileKey(m.depot, m.id, f.name), bytes2);
          S.have[f.name] = f.size;
          await kvSet(`steam:have:${m.depot}:${m.id}`, S.have);
          out.ok.push(f.name);
        } catch (e) {
          out.failed.push(`${f.name}: ${e.message}`);
          note("download failed: " + f.name + ": " + e.message);
        }
      }
      S.onChange();
      return out;
    });
    isCode = (f) => !isDir(f) && (/\.(dylib|so)$/i.test(f.name) || /\.app\/Contents\/MacOS\//.test(f.name) || /\.app\/Contents\/Info\.plist$/.test(f.name) || /\.app\/Contents\/Frameworks\/[^/]+\.framework\/Versions\/[^/]+\/[^/.]+$/.test(f.name));
    codeFiles = () => S.manifest ? S.manifest.files.filter(isCode) : [];
  }
});

// src/steam/msgpack.js
function decodeMsgpack(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const td4 = new TextDecoder();
  let p = 0;
  const str = (n) => {
    const s2 = td4.decode(buf.subarray(p, p + n));
    p += n;
    return s2;
  };
  const arr = (n) => {
    const a = [];
    for (let i = 0; i < n; i++) a.push(val());
    return a;
  };
  const map = (n) => {
    const o = {};
    for (let i = 0; i < n; i++) {
      const k = val();
      o[typeof k === "object" ? JSON.stringify(k) : String(k)] = val();
    }
    return o;
  };
  const bin = (n) => {
    const s2 = `<bin ${n} bytes>`;
    p += n;
    return s2;
  };
  function val() {
    const t = buf[p++];
    if (t <= 127) return t;
    if (t >= 224) return t - 256;
    if (t >= 160 && t <= 191) return str(t & 31);
    if (t >= 144 && t <= 159) return arr(t & 15);
    if (t >= 128 && t <= 143) return map(t & 15);
    switch (t) {
      case 192:
        return null;
      case 194:
        return false;
      case 195:
        return true;
      case 196: {
        const n = buf[p++];
        return bin(n);
      }
      case 197: {
        const n = dv.getUint16(p);
        p += 2;
        return bin(n);
      }
      case 198: {
        const n = dv.getUint32(p);
        p += 4;
        return bin(n);
      }
      case 202: {
        const v = dv.getFloat32(p);
        p += 4;
        return v;
      }
      case 203: {
        const v = dv.getFloat64(p);
        p += 8;
        return v;
      }
      case 204:
        return buf[p++];
      case 205: {
        const v = dv.getUint16(p);
        p += 2;
        return v;
      }
      case 206: {
        const v = dv.getUint32(p);
        p += 4;
        return v;
      }
      case 207: {
        const v = dv.getBigUint64(p);
        p += 8;
        return v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : String(v);
      }
      case 208:
        return dv.getInt8(p++);
      case 209: {
        const v = dv.getInt16(p);
        p += 2;
        return v;
      }
      case 210: {
        const v = dv.getInt32(p);
        p += 4;
        return v;
      }
      case 211: {
        const v = dv.getBigInt64(p);
        p += 8;
        return Math.abs(Number(v)) <= Number.MAX_SAFE_INTEGER ? Number(v) : String(v);
      }
      case 217: {
        const n = buf[p++];
        return str(n);
      }
      case 218: {
        const n = dv.getUint16(p);
        p += 2;
        return str(n);
      }
      case 219: {
        const n = dv.getUint32(p);
        p += 4;
        return str(n);
      }
      case 220: {
        const n = dv.getUint16(p);
        p += 2;
        return arr(n);
      }
      case 221: {
        const n = dv.getUint32(p);
        p += 4;
        return arr(n);
      }
      case 222: {
        const n = dv.getUint16(p);
        p += 2;
        return map(n);
      }
      case 223: {
        const n = dv.getUint32(p);
        p += 4;
        return map(n);
      }
      case 212:
      case 213:
      case 214:
      case 215:
      case 216: {
        const n = 1 << t - 212;
        p += 1 + n;
        return `<ext ${n} bytes>`;
      }
      case 199: {
        const n = buf[p++];
        p += 1 + n;
        return `<ext ${n} bytes>`;
      }
      default:
        throw new Error("msgpack: unsupported type 0x" + t.toString(16) + " at " + (p - 1));
    }
  }
  return val();
}
var init_msgpack = __esm({
  "src/steam/msgpack.js"() {
  }
});

// src/steam/assettools.js
var assettools_exports = {};
__export(assettools_exports, {
  getAsset: () => getAsset,
  makeAssetTools: () => makeAssetTools
});
function kind(b) {
  const h = (n) => hex(b.subarray(0, n));
  if (b.length >= 4) {
    const m4 = h(4);
    if (m4 === "cffaedfe") return "Mach-O 64-bit (x86-64)";
    if (m4 === "cefaedfe") return "Mach-O 32-bit";
    if (m4 === "cafebabe") return "Mach-O universal / Java class";
    if (m4 === "89504e47") return "PNG image";
    if (m4 === "504b0304") return "zip archive";
    if (b[0] === 255 && b[1] === 216) return "JPEG image";
    if (m4 === "1f8b0808" || h(2) === "1f8b") return "gzip";
    if (String.fromCharCode(...b.subarray(0, 4)) === "BKHD") return "Wwise sound bank (BKHD)";
    if (String.fromCharCode(...b.subarray(0, 4)) === "RIFF") return "RIFF (wav/webp)";
    if (String.fromCharCode(...b.subarray(0, 8)) === "bplist00") return "binary plist";
    if (String.fromCharCode(...b.subarray(0, 4)) === "DDS ") return "DDS texture";
  }
  return null;
}
function isText(b) {
  const n = Math.min(b.length, 4096);
  let ctrl = 0;
  for (let i = 0; i < n; i++) {
    const c = b[i];
    if (c === 0) return false;
    if (c < 9 || c > 13 && c < 32) ctrl++;
  }
  return ctrl / (n || 1) < 0.02;
}
function dump(b, off, len) {
  const out = [];
  for (let i = off; i < Math.min(b.length, off + len); i += 16) {
    const row = b.subarray(i, Math.min(b.length, i + 16));
    out.push(i.toString(16).padStart(8, "0") + "  " + Array.from(row, (x) => x.toString(16).padStart(2, "0")).join(" ").padEnd(48) + " " + Array.from(row, (x) => x >= 32 && x < 127 ? String.fromCharCode(x) : ".").join(""));
  }
  return out.join("\n");
}
function strings(b, min) {
  const out = [];
  let s2 = "", st = 0;
  for (let i = 0; i <= b.length; i++) {
    const c = b[i];
    if (c >= 32 && c < 127) {
      if (!s2) st = i;
      s2 += String.fromCharCode(c);
    } else {
      if (s2.length >= min) out.push(st.toString(16).padStart(8, "0") + "  " + s2);
      s2 = "";
    }
  }
  return out;
}
async function getAsset(path) {
  if (!S.manifest) throw new Error("No Steam file list on the device yet (DC \u2192 Assets).");
  S.asked ||= [];
  if (!S.asked.includes(path)) {
    S.asked.push(path);
    if (S.asked.length > 200) S.asked.shift();
  }
  const f = resolveFile(path);
  if (!f) {
    const near = S.manifest.files.filter((x) => !isDir(x) && x.name.toLowerCase().includes(path.toLowerCase())).slice(0, 8);
    throw new Error(`No file "${path}" in the file list.` + (near.length ? " Did you mean:\n  " + near.map((x) => x.name).join("\n  ") : ""));
  }
  if (isDir(f)) throw new Error(f.name + " is a directory; use `assets " + f.name + "`.");
  let b = await readFile(f.name);
  let fetched = "";
  if (!b) {
    if (f.size > MAX_REQUEST) throw new Error(`${f.name} is ${mb(f.size)}; too big to fetch in one go.`);
    await ensureOnline();
    const r3 = await downloadFiles([f.name], { maxBytes: MAX_REQUEST });
    if (r3.failed.length) throw new Error(r3.failed.join("\n"));
    b = await readFile(f.name);
    fetched = `(downloaded ${mb(f.size)} from Steam)
`;
  }
  return { f, b, fetched };
}
function makeAssetTools() {
  return {
    async steam() {
      const m = S.manifest, a = S.app;
      const lines = [
        `Steam: ${S.signedIn || S.steam && S.steam.loggedOn ? "signed in as " + S.account : S.remembered ? "saved sign-in for " + S.remembered.account + " (reconnects on demand)" : "not signed in"}`,
        a ? `App ${a.appId} ${a.name}; branches: ${Object.entries(a.branches).map(([n, b]) => n + (b.pwd ? " (password)" : "") + (b.buildid ? " build " + b.buildid : "")).join(", ")}` : "No app loaded yet.",
        `Selected: branch ${S.branch}, depot ${S.depotId || "-"}, manifest ${S.manifestId || "-"}`
      ];
      if (m) lines.push(`File list: ${m.files.length} entries, ${mb(m.bytes)} on Steam; downloaded to this device: ${Object.keys(S.have).length} files (${mb(Object.values(S.have).reduce((x, y) => x + y, 0))}).`);
      else lines.push("No file list yet.");
      if (a) lines.push("Depots:\n" + a.depots.map((d) => `  ${d.id}  ${d.os || "all"}${d.name ? "  " + d.name : ""}  manifests: ${Object.entries(d.manifests).map(([b, x]) => b + "=" + x.gid).join(" ") || "-"}`).join("\n"));
      return { output: lines.join("\n"), summary: m ? `${m.files.length} files` : "no file list" };
    },
    async assets({ args }) {
      const m = need();
      const q = (args || "").trim();
      const files2 = m.files.filter((f) => !isDir(f));
      if (!q) {
        const byExt = /* @__PURE__ */ new Map(), byDir = /* @__PURE__ */ new Map();
        for (const f of files2) {
          const e = (/\.([A-Za-z0-9_]+)$/.exec(f.name) || [, "(none)"])[1].toLowerCase();
          const x = byExt.get(e) || { n: 0, b: 0 };
          x.n++;
          x.b += f.size;
          byExt.set(e, x);
          const d = f.name.split("/").slice(0, 4).join("/");
          const y = byDir.get(d) || { n: 0, b: 0 };
          y.n++;
          y.b += f.size;
          byDir.set(d, y);
        }
        const fmt = (mp, k) => [...mp.entries()].sort((a, b) => b[1].b - a[1].b).slice(0, k).map(([n, x]) => `  ${String(x.n).padStart(6)} files  ${mb(x.b).padStart(9)}  ${n}`).join("\n");
        return { output: `${files2.length} files, ${mb(files2.reduce((a, f) => a + f.size, 0))} (manifest ${m.id}, depot ${m.depot})

By extension:
${fmt(byExt, 30)}

By folder (top 4 levels):
${fmt(byDir, 40)}

Use \`assets <regex>\` to search paths, \`asset <path>\` to read one, \`assetfetch <regex>\` to download several.`, summary: `${files2.length} files` };
      }
      let re;
      try {
        re = new RegExp(q, "i");
      } catch {
        re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      }
      const hits = files2.filter((f) => re.test(f.name));
      const show = hits.slice(0, 120);
      return { output: `${hits.length} match${hits.length === 1 ? "" : "es"}${hits.length > show.length ? ` (first ${show.length})` : ""}:
` + show.map((f) => `${mb(f.size).padStart(9)}  ${S.have[f.name] ? "\u2713 " : "  "}${f.name}`).join("\n") + "\n(\u2713 = already on the device)", summary: `${hits.length} files` };
    },
    async asset({ args }) {
      need();
      const parts = (args || "").trim().split(/\s+/);
      const path = parts.shift();
      if (!path) throw new Error("usage: asset <path> [info|hex <offset> <length>|text <firstLine> <lines>|strings <minLen>|msgpack|json]");
      const { f, b, fetched } = await getAsset(path);
      const mode = (parts.shift() || "").toLowerCase();
      const head = `${f.name}  ${mb(b.length)}${kind(b) ? "  \xB7 " + kind(b) : ""}
${fetched}`;
      if (mode === "info" || !mode && !isText(b) && !/\.(msgpack|mp)$/i.test(f.name)) {
        return { output: head + `chunks: ${f.chunks.length}
first bytes:
${dump(b, 0, 128)}`, summary: kind(b) || mb(b.length) };
      }
      if (mode === "hex") {
        const off = parseInt(parts[0] || "0", 0) || 0, len = Math.min(parseInt(parts[1] || "512", 0) || 512, 8192);
        return { output: head + dump(b, off, len), summary: `hex ${off}+${len}` };
      }
      if (mode === "strings") {
        const min = parseInt(parts[0] || "6", 10) || 6;
        const s2 = strings(b, min);
        return { output: head + s2.slice(0, 600).join("\n") + (s2.length > 600 ? `
\u2026 ${s2.length - 600} more` : ""), summary: `${s2.length} strings` };
      }
      if (mode === "msgpack" || !mode && /\.(msgpack|mp)$/i.test(f.name)) {
        const v = decodeMsgpack(b);
        const text2 = JSON.stringify(v, null, 1);
        return { output: head + text2.slice(0, 2e4) + (text2.length > 2e4 ? `
\u2026 ${text2.length - 2e4} more characters` : ""), summary: "msgpack" };
      }
      const text = new TextDecoder().decode(b);
      if (mode === "json") {
        try {
          return { output: head + JSON.stringify(JSON.parse(text), null, 1).slice(0, 2e4), summary: "json" };
        } catch (e) {
          throw new Error("not valid JSON: " + e.message);
        }
      }
      const lines = text.split("\n");
      const first = Math.max(1, parseInt(parts[0] || "1", 10) || 1), count = Math.min(parseInt(parts[1] || "200", 10) || 200, 1e3);
      return { output: head + lines.slice(first - 1, first - 1 + count).map((l, i) => `${String(first + i).padStart(5)}  ${l}`).join("\n") + (first - 1 + count < lines.length ? `
\u2026 lines ${first + count}\u2013${lines.length} not shown (asset ${f.name} text ${first + count} ${count})` : ""), summary: `${lines.length} lines` };
    },
    async assetfetch({ args }) {
      const m = need();
      const q = (args || "").trim();
      if (!q) {
        const code = codeFiles();
        return { output: "usage: assetfetch <regex>   (or `assetfetch code` for the executable, dylibs and Info.plist)\nCode files in this depot:\n" + code.map((f) => `  ${mb(f.size).padStart(9)}  ${S.have[f.name] ? "\u2713 " : "  "}${f.name}`).join("\n"), summary: `${code.length} code files` };
      }
      let list;
      if (q === "code") list = codeFiles();
      else {
        let re;
        try {
          re = new RegExp(q, "i");
        } catch {
          throw new Error("bad regex");
        }
        list = m.files.filter((f) => !isDir(f) && re.test(f.name));
      }
      if (!list.length) return { output: "Nothing matches.", summary: "0 files" };
      const todo = list.filter((f) => !S.have[f.name]);
      const size = todo.reduce((a, f) => a + f.size, 0);
      if (size > MAX_REQUEST) throw new Error(`${list.length} files match, ${todo.length} not yet here, ${mb(size)} in total; the limit is ${mb(MAX_REQUEST)} per request. Narrow the pattern (try a folder or extension).`);
      await ensureOnline();
      const r3 = await downloadFiles(todo.map((f) => f.name), { maxBytes: MAX_REQUEST });
      return { output: `${list.length} match; downloaded ${r3.ok.length}, already here ${list.length - todo.length}${r3.failed.length ? ", failed " + r3.failed.length + ":\n" + r3.failed.slice(0, 10).join("\n") : ""}`, summary: `${r3.ok.length} downloaded` };
    }
  };
}
var mb, need, MAX_REQUEST;
var init_assettools = __esm({
  "src/steam/assettools.js"() {
    init_session();
    init_manifest();
    init_crypto();
    init_msgpack();
    mb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? (n / 1024).toFixed(1) + " KB" : n + " B";
    need = () => {
      if (!S.manifest) throw new Error('No game files listed yet. In DC \u2192 Assets: sign in to Steam, pick the branch and depot, then "Fetch file list".');
      return S.manifest;
    };
    MAX_REQUEST = 400 * 1048576;
  }
});

// test/steam-mock.mjs
init_esm();
init_client();
init_webclient();
init_proto();
init_cm();
init_crypto();
import "fake-indexeddb/auto";
import http from "node:http";
import nodeCrypto from "node:crypto";
import zlib from "node:zlib";
import { WebSocketServer } from "ws";
import fs from "node:fs";
var gmStore = /* @__PURE__ */ new Map();
globalThis.GM = { getValue: async (k) => gmStore.get(k), setValue: async (k, v) => {
  gmStore.set(k, v);
} };
var ok = (c, m) => {
  if (!c) {
    console.error("FAIL", m);
    process.exitCode = 1;
  } else console.log("ok  ", m);
};
var depotKey = nodeCrypto.randomBytes(32);
function symEnc(plain, key) {
  const iv = nodeCrypto.randomBytes(16);
  const e = nodeCrypto.createCipheriv("aes-256-ecb", key, null);
  e.setAutoPadding(false);
  const c = nodeCrypto.createCipheriv("aes-256-cbc", key, iv);
  return Buffer.concat([e.update(iv), e.final(), c.update(plain), c.final()]);
}
var fx = new URL("./fixtures/", import.meta.url).pathname;
var vzData = fs.readFileSync(fx + "mid.raw");
var vzBlob = fs.readFileSync(fx + "mid.vz");
var small = Buffer.from("hello boundless ".repeat(50));
var zipBlob = Buffer.from(zipSync({ z: new Uint8Array(small) }));
var chunks = {};
var mkChunk = (plain, blob) => {
  const e = symEnc(blob, depotKey);
  const sha = nodeCrypto.createHash("sha1").update(e).digest("hex");
  chunks[sha] = e;
  return { sha, crc: adler32(new Uint8Array(plain)), size: plain.length, csize: e.length };
};
var cA = mkChunk(vzData, vzBlob);
var cB = mkChunk(small, zipBlob);
var files = [
  { name: "Boundless.app/Contents/MacOS/Boundless", chunks: [{ ...cA, offset: 0 }], size: vzData.length, flags: 32 },
  { name: "Boundless.app/Contents/Info.plist", chunks: [{ ...cB, offset: 0 }], size: small.length, flags: 0 },
  { name: "Boundless.app/Contents/Resources", chunks: [], size: 0, flags: 64 }
];
function manifestZip() {
  const sec = (magic, body) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(magic, 0);
    h.writeUInt32LE(body.length, 4);
    return Buffer.concat([h, Buffer.from(body)]);
  };
  const T2 = (n) => n;
  const payload = enc("ContentManifestPayload", { mappings: files.map((f) => ({ filename: symEnc(Buffer.from(f.name.replace(/\//g, "\\") + "\0"), depotKey).toString("base64"), size: f.size, flags: f.flags, chunks: f.chunks.map((c) => ({ sha: Buffer.from(c.sha, "hex"), crc: c.crc, offset: c.offset, cb_original: c.size, cb_compressed: c.csize })) })) });
  const meta = enc("ContentManifestMetadata", { depot_id: 324512, gid_manifest: "7000000000000000001", creation_time: 1, filenames_encrypted: true, cb_disk_original: 1, cb_disk_compressed: 1, unique_chunks: 2 });
  const sig = enc("ContentManifestSignature", { signature: Buffer.alloc(4) });
  const end = Buffer.alloc(4);
  end.writeUInt32LE(851711403, 0);
  return Buffer.from(zipSync({ z: new Uint8Array(Buffer.concat([sec(1911953360, payload), sec(524817086, meta), sec(461486103, sig), end])) }));
}
var mz = manifestZip();
var cdnPort = 0;
var jwtOf = (o) => "h." + Buffer.from(JSON.stringify(o)).toString("base64url") + ".s";
var webSeen = { pw: null, code: null, origin: null, polls: 0, tokenUsed: [] };
var webApi = (req, res, body) => {
  const url = new URL(req.url, "http://x");
  const parts = url.pathname.split("/").filter(Boolean);
  const iface = parts[0], method = parts[1];
  let input = url.searchParams.get("input_protobuf_encoded");
  if (!input && body) {
    const m = /name="input_protobuf_encoded"\r\n\r\n([^\r]*)/.exec(body);
    input = m && m[1];
  }
  const bytes2 = input ? Buffer.from(input, "base64") : Buffer.alloc(0);
  webSeen.origin = req.headers.origin;
  webSeen.ua = req.headers["user-agent"];
  const out = (type, obj) => {
    res.writeHead(200, { "x-eresult": "1", "content-type": "application/octet-stream" });
    res.end(Buffer.from(enc(type, obj)));
  };
  if (iface === "IAuthenticationService") {
    if (method === "GetPasswordRSAPublicKey") return out("CAuthentication_GetPasswordRSAPublicKey_Response", { publickey_mod: modHex, publickey_exp: expHex, timestamp: "12345" });
    if (method === "BeginAuthSessionViaCredentials") {
      const r3 = dec("CAuthentication_BeginAuthSessionViaCredentials_Request", bytes2);
      webSeen.pw = nodeCrypto.privateDecrypt({ key: rsa.privateKey, padding: nodeCrypto.constants.RSA_PKCS1_PADDING }, Buffer.from(r3.encrypted_password, "base64")).toString();
      return out("CAuthentication_BeginAuthSessionViaCredentials_Response", { client_id: "99", request_id: Buffer.from("rq"), interval: 0.1, allowed_confirmations: [{ confirmation_type: 3 }], steamid: "76561198000000000" });
    }
    if (method === "UpdateAuthSessionWithSteamGuardCode") {
      webSeen.code = dec("CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request", bytes2).code;
      return out("CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response", {});
    }
    if (method === "PollAuthSessionStatus") {
      webSeen.polls++;
      return out("CAuthentication_PollAuthSessionStatus_Response", webSeen.polls < 2 ? {} : { refresh_token: jwtOf({ sub: "76561198000000000", aud: ["web", "derive"] }), account_name: "tester" });
    }
    if (method === "GenerateAccessTokenForApp") {
      const r3 = dec("CAuthentication_AccessToken_GenerateForApp_Request", bytes2);
      if (r3.steamid !== "76561198000000000") {
        res.writeHead(200, { "x-eresult": "2" });
        return res.end();
      }
      return out("CAuthentication_AccessToken_GenerateForApp_Response", { access_token: jwtOf({ sub: "76561198000000000", exp: Math.floor(Date.now() / 1e3) + 3600 }) });
    }
  }
  if (iface === "IContentServerDirectoryService") {
    webSeen.tokenUsed.push(!!url.searchParams.get("access_token"));
    if (!url.searchParams.get("access_token")) {
      res.writeHead(401, { "x-eresult": "15" });
      return res.end();
    }
    if (method === "GetServersForSteamPipe") return out("CContentServerDirectory_GetServersForSteamPipe_Response", { servers: [{ type: "SteamCache", host: "127.0.0.1:" + cdnPort, vhost: "127.0.0.1:" + cdnPort, https_support: "optional", weighted_load: 1 }] });
    if (method === "GetManifestRequestCode") return out("CContentServerDirectory_GetManifestRequestCode_Response", { manifest_request_code: "4242" });
  }
  res.writeHead(404);
  res.end();
};
var cdn = http.createServer((req, res) => {
  const u = req.url;
  let m;
  if (u.startsWith("/I")) {
    let b = "";
    req.on("data", (d) => {
      b += d;
    });
    req.on("end", () => webApi(req, res, b));
    return;
  }
  if (m = u.match(/^\/depot\/324512\/manifest\/7000000000000000001\/5\/(\d+)$/)) {
    if (m[1] !== "4242") {
      res.writeHead(403);
      return res.end();
    }
    res.writeHead(200);
    return res.end(mz);
  }
  if ((m = u.match(/^\/depot\/324512\/chunk\/([0-9a-f]{40})$/)) && chunks[m[1]]) {
    res.writeHead(200);
    return res.end(chunks[m[1]]);
  }
  res.writeHead(404);
  res.end();
});
await new Promise((r3) => cdn.listen(0, "127.0.0.1", r3));
cdnPort = cdn.address().port;
var rsa = nodeCrypto.generateKeyPairSync("rsa", { modulusLength: 1024 });
var jwk = rsa.publicKey.export({ format: "jwk" });
var modHex = Buffer.from(jwk.n, "base64url").toString("hex");
var expHex = Buffer.from(jwk.e, "base64url").toString("hex");
var seenPassword = null;
var guardCode = null;
var polls = 0;
var logonSeen = null;
var wss = new WebSocketServer({ port: 0 });
await new Promise((r3) => wss.on("listening", r3));
var cmPort = wss.address().port;
var frame = (emsg, header, body) => {
  const h = enc("CMsgProtoBufHeader", header);
  const o = Buffer.alloc(8 + h.length + body.length);
  o.writeUInt32LE((emsg | PROTO) >>> 0, 0);
  o.writeUInt32LE(h.length, 4);
  Buffer.from(h).copy(o, 8);
  Buffer.from(body).copy(o, 8 + h.length);
  return o;
};
wss.on("connection", (ws) => {
  ws.on("message", (buf) => {
    const raw = buf.readUInt32LE(0), emsg = (raw & ~PROTO) >>> 0, hl = buf.readUInt32LE(4);
    const h = dec("CMsgProtoBufHeader", buf.subarray(8, 8 + hl)), b = buf.subarray(8 + hl);
    const reply = (emsg2, header, body) => ws.send(frame(emsg2, { jobid_target: h.jobid_source, ...header }, body));
    const svc = (type, obj) => reply(EMSG.ServiceMethodResponse, { eresult: 1 }, enc(type, obj));
    if (emsg === EMSG.ServiceMethodCallFromClientNonAuthed || emsg === EMSG.ServiceMethodCallFromClient) {
      const m = h.target_job_name;
      if (m === "Authentication.GetPasswordRSAPublicKey#1") return svc("CAuthentication_GetPasswordRSAPublicKey_Response", { publickey_mod: modHex, publickey_exp: expHex, timestamp: "12345" });
      if (m === "Authentication.BeginAuthSessionViaCredentials#1") {
        const r3 = dec("CAuthentication_BeginAuthSessionViaCredentials_Request", b);
        seenPassword = nodeCrypto.privateDecrypt({ key: rsa.privateKey, padding: nodeCrypto.constants.RSA_PKCS1_PADDING }, Buffer.from(r3.encrypted_password, "base64")).toString();
        return svc("CAuthentication_BeginAuthSessionViaCredentials_Response", { client_id: "99", request_id: Buffer.from("rq"), interval: 0.1, allowed_confirmations: [{ confirmation_type: 3 }], steamid: "76561198000000000" });
      }
      if (m === "Authentication.UpdateAuthSessionWithSteamGuardCode#1") {
        guardCode = dec("CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request", b).code;
        return svc("CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response", {});
      }
      if (m === "Authentication.PollAuthSessionStatus#1") {
        polls++;
        return svc("CAuthentication_PollAuthSessionStatus_Response", polls < 2 ? {} : { refresh_token: "REFRESH.TOKEN", account_name: "tester" });
      }
      if (m === "ContentServerDirectory.GetServersForSteamPipe#1") return svc("CContentServerDirectory_GetServersForSteamPipe_Response", { servers: [{ type: "SteamCache", host: "127.0.0.1:" + cdnPort, vhost: "127.0.0.1:" + cdnPort, https_support: "optional", weighted_load: 1 }] });
      if (m === "ContentServerDirectory.GetManifestRequestCode#1") return svc("CContentServerDirectory_GetManifestRequestCode_Response", { manifest_request_code: "4242" });
      return reply(EMSG.ServiceMethodResponse, { eresult: 2 }, new Uint8Array(0));
    }
    if (emsg === EMSG.ClientLogon) {
      logonSeen = dec("CMsgClientLogon", b);
      const inner = frame(EMSG.ClientLogOnResponse, { eresult: 1, client_sessionid: 777, steamid: "76561198000000000" }, enc("CMsgClientLogonResponse", { eresult: 1, heartbeat_seconds: 60, cell_id: 5 }));
      const len = Buffer.alloc(4);
      len.writeUInt32LE(inner.length, 0);
      const packed = Buffer.concat([len, inner]);
      return ws.send(frame(EMSG.Multi, {}, enc("CMsgMulti", { size_unzipped: packed.length, message_body: zlib.gzipSync(packed) })));
    }
    if (emsg === EMSG.ClientPICSAccessTokenRequest) return reply(EMSG.ClientPICSAccessTokenResponse, {}, enc("CMsgClientPICSAccessTokenResponse", { app_access_tokens: [{ appid: 324510, access_token: "55" }] }));
    if (emsg === EMSG.ClientPICSProductInfoRequest) {
      const vdf = '"appinfo"\n{\n	"appid"	"324510"\n	"common"\n	{\n		"name"	"Boundless"\n	}\n	"depots"\n	{\n		"324512"\n		{\n			"config"\n			{\n				"oslist"	"macos"\n			}\n			"manifests"\n			{\n				"public"\n				{\n					"gid"	"7000000000000000001"\n					"size"	"100"\n				}\n			}\n		}\n		"branches"\n		{\n			"public"\n			{\n				"buildid"	"1234"\n			}\n			"beta"\n			{\n				"buildid"	"1200"\n				"pwdrequired"	"1"\n			}\n		}\n	}\n}\n\0';
      return reply(EMSG.ClientPICSProductInfoResponse, {}, enc("CMsgClientPICSProductInfoResponse", { apps: [{ appid: 324510, buffer: Buffer.from(vdf) }], response_pending: false }));
    }
    if (emsg === EMSG.ClientGetDepotDecryptionKey) return reply(EMSG.ClientGetDepotDecryptionKeyResponse, {}, enc("CMsgClientGetDepotDecryptionKeyResponse", { eresult: 1, depot_id: 324512, depot_encryption_key: depotKey }));
  });
});
var net2 = { async get(url) {
  const r3 = await fetch(url.replace("https://", "http://"));
  return { status: r3.status, data: new Uint8Array(await r3.arrayBuffer()) };
} };
var s = new Steam({ net: net2, log: (m) => console.log("   ", m) });
s.cmList = async () => ["127.0.0.1:" + cmPort];
var NativeWS = globalThis.WebSocket;
s.WS = class extends NativeWS {
  constructor(u) {
    super(u.replace("wss://", "ws://").replace("/cmsocket/", ""));
  }
};
var auth = await s.login("tester", "p@ss w\xF6rd", { onGuard: async ({ type }) => {
  ok(type === "device", "asked for a device code");
  return "12345";
} });
ok(seenPassword === "p@ss w\xF6rd", "password RSA-encrypted correctly");
ok(guardCode === "12345", "guard code delivered");
ok(auth.refreshToken === "REFRESH.TOKEN", "refresh token returned after polling");
ok(logonSeen && logonSeen.access_token === "REFRESH.TOKEN" && logonSeen.account_name === "tester", "logon uses the refresh token");
ok(s.cm.sessionId === 777 && s.loggedOn, "session id learned from logon response inside a Multi");
var app = await s.appInfo(324510);
ok(app.name === "Boundless" && app.depots.length === 1 && app.depots[0].os === "macos" && app.depots[0].manifests.public.gid === "7000000000000000001", "app info parsed (depots, manifests)");
ok(app.branches.public.buildid === "1234" && app.branches.beta.pwd === true, "branches parsed");
var man = await s.manifest(324510, 324512, "7000000000000000001");
ok(man.files.length === 3 && man.files[0].name.startsWith("Boundless.app/Contents/Info.plist"), "manifest parsed with decrypted names");
var exe = man.files.find((f) => f.name.endsWith("MacOS/Boundless"));
var bytes = await s.file(324510, 324512, exe);
ok(Buffer.compare(Buffer.from(bytes), vzData) === 0, "vzip chunk downloaded, decrypted, decompressed, verified");
var plist = await s.file(324510, 324512, man.files.find((f) => f.name.endsWith("Info.plist")));
ok(Buffer.compare(Buffer.from(plist), small) === 0, "zip chunk downloaded and verified");
s.logout();
var SS = await Promise.resolve().then(() => (init_session(), session_exports));
var { makeAssetTools: makeAssetTools2 } = await Promise.resolve().then(() => (init_assettools(), assettools_exports));
SS.hooks.make = () => {
  const c = new Steam({ net: net2, log: () => {
  } });
  c.cmList = async () => ["127.0.0.1:" + cmPort];
  c.WS = s.WS;
  return c;
};
await SS.signIn("tester", "p@ss w\xF6rd", async () => "12345");
ok(SS.S.signedIn && SS.S.remembered.refreshToken === "REFRESH.TOKEN", "session signed in and kept the refresh token");
await SS.loadApp(324510);
ok(SS.S.depotId === 324512 && SS.S.manifestId === "7000000000000000001", "macOS depot and the branch manifest picked automatically");
await SS.fetchManifest();
ok(SS.S.manifest.files.length === 3, "session fetched the file list");
var tl = makeAssetTools2();
var r = await tl.assets({ args: "" });
ok(/2 files/.test(r.output), "assets overview: " + r.summary);
r = await tl.assets({ args: "plist" });
ok(/Info\.plist/.test(r.output) && !/✓/.test(r.output.split("\n")[1]), "assets search finds the plist (not yet downloaded)");
r = await tl.asset({ args: "Info.plist" });
ok(/downloaded/.test(r.output) && /hello boundless/.test(r.output), "asset fetched the plist on demand and showed its text");
r = await tl.asset({ args: "Info.plist hex 0 32" });
ok(/68 65 6c 6c 6f/.test(r.output), "asset hex dump");
r = await tl.assetfetch({ args: "code" });
ok(/downloaded 1/.test(r.output), "assetfetch code downloaded the executable: " + r.output.split("\n")[0]);
var exeBytes = await SS.readFile("Boundless.app/Contents/MacOS/Boundless");
ok(exeBytes && exeBytes.length === vzData.length, "executable stored on the device");
await SS.deleteFile("Boundless.app/Contents/Info.plist");
await SS.deleteFile("Boundless.app/Contents/MacOS/Boundless");
var both = await Promise.all([tl.asset({ args: "Info.plist" }), tl.asset({ args: "Boundless.app/Contents/MacOS/Boundless info" })]);
ok(both.every((x) => /downloaded/.test(x.output)), "two asset requests at once are queued and both download");
if (!both.every((x) => /downloaded/.test(x.output))) console.log(both.map((x) => x.output.slice(0, 200)));
r = await tl.steam();
ok(/signed in as tester/.test(r.output) && /Boundless/.test(r.output), "steam status tool");
SS.signOut();
await SS.reconnect();
ok(SS.S.signedIn, "reconnect with the saved token (no password)");
SS.signOut();
await SS.forget();
await SS.setKey(324512, hex(depotKey));
SS.S.manifest = null;
SS.S.have = {};
var toLocal = (u) => u.replace("https://api.steampowered.com", "http://127.0.0.1:" + cdnPort);
net2.request = async (url, { method = "GET", headers, body } = {}) => {
  const r3 = await fetch(toLocal(url), { method, headers, body: method === "POST" ? body : void 0 });
  const h = [];
  r3.headers.forEach((v, k) => h.push(k + ": " + v));
  return { status: r3.status, data: new Uint8Array(await r3.arrayBuffer()), headers: h.join("\r\n") };
};
SS.hooks.make = () => new SteamWeb({ net: net2, log: () => {
} });
await SS.signIn("tester", "p@ss w\xF6rd", async ({ type }) => "54321");
ok(webSeen.pw === "p@ss w\xF6rd" && webSeen.code === "54321" && SS.S.signedIn, "web route: password RSA-encrypted, guard code sent, signed in");
ok(/okhttp/.test(webSeen.ua), "web route: signs in as the Steam mobile app (so access tokens can be generated)");
SS.setTarget({ appId: 324510, depotId: 324512, manifestId: "7000000000000000001" });
await SS.fetchManifest({ force: true });
ok(SS.S.manifest.files.length === 3, "web route: manifest via request code and CDN, names decrypted with the pasted key");
ok(webSeen.tokenUsed.every(Boolean) && webSeen.tokenUsed.length >= 2, "web route: access token attached to content-server calls");
var r2 = await makeAssetTools2().asset({ args: "Info.plist" });
ok(/hello boundless/.test(r2.output), "web route: file downloaded and decrypted");
var bad = await SS.setKey(324512, "zz").then(() => SS.fetchManifest({ force: true })).then(() => "no error", (e) => e.message);
ok(/64 hex/.test(bad), "web route: a malformed depot key is rejected clearly");
var { sharedSet: sharedSet2, BRIDGE_KEY: BRIDGE_KEY2 } = await Promise.resolve().then(() => (init_shared(), shared_exports));
await sharedSet2(BRIDGE_KEY2, { at: Date.now(), account: "tester", app, keys: { 324512: hex(await s.depotKey(324510, 324512)) }, refused: {} });
SS.S.keys = {};
SS.S.app = null;
SS.S.depotId = 0;
ok(await SS.importBridge(), "helper hand-over read from shared storage");
ok(SS.S.keys[324512] === hex(depotKey) && SS.S.depotId === 324512 && SS.S.manifestId === "7000000000000000001", "hand-over fills the key, depot and manifest");
wss.close();
cdn.close();
setTimeout(() => process.exit(process.exitCode || 0), 100);
/*! Bundled license information:

long/umd/index.js:
  (**
   * @license
   * Copyright 2009 The Closure Library Authors
   * Copyright 2020 Daniel Wirtz / The long.js Authors.
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *     http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *
   * SPDX-License-Identifier: Apache-2.0
   *)

aes-js/index.js:
  (*! MIT License. Copyright 2015-2018 Richard Moore <me@ricmoo.com>. See LICENSE.txt. *)
*/
