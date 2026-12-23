/* Generic NGPC save updater core (same logic as _Tools/ngpc_save_update.py).
 *
 * Every ngpc-dev.com game keeps its save in the two 8 KB blocks near the top of its cart image, 0x8000 and
 * 0x6000 below the end: 0x078000/0x07A000 on a 512 KB cart, 0x0F8000/0x0FA000 on 1 MB, 0x1F8000/0x1FA000
 * on 2 MB (older builds always used the 2 MB place):
 *   upper block: ngpc_flash.c's append-only slots (magic CA FE 20 26, then the game's own data),
 *   lower block: the multipack journal's second block ('PPJ1' records) and Nocturne's added content.
 * Flashing a new build rewrites the whole image, so those blocks are copied byte for byte from a dump of the
 * old cart into the place the new build's size uses. The new build's own loader then reads (and, if its format
 * grew, upgrades) the save. The system block at the very top is never touched. */
(function (root) {
  "use strict";
  var ROM_SIZE = 0x200000, MAX_SIZE = 0x400000, BLK = 0x2000, SIZES = [0x80000, 0x100000, 0x200000];
  /* The top flash blocks of the first chip on a 2 MB or bigger cart. Our games use the last two; other games also
   * save in the two below (0x1E0000, 0x1F0000), where a large game may instead have code. So each block is carried
   * on its own: only if the dump has data there and the new build leaves it empty. */
  var TOP = [[0x1E0000, 0x10000], [0x1F0000, 0x8000], [0x1F8000, 0x2000], [0x1FA000, 0x2000]];
  function empty(b, o, n) { for (var i = o; i < o + n; i++) if (b[i] !== 0xFF) return false; return true; }
  function title(b) { var s = "", i; for (i = 0x24; i < 0x30; i++) s += String.fromCharCode(b[i]); return s; }
  function area(n) { return { b32: n - 0x8000, b33: n - 0x6000 }; }
  /* Neo Turf Masters (retail, the leaderboard patch and the 5-course 4 MB build): the game's own flash save is the
   * 64 KB block at 0x1E0000 (it starts with the text "SAURUS GOLF"). The patch uses blocks 32/33 for code, so on
   * these images ONLY that block is carried. The new build already holds default slots there, so it is never blank. */
  var TM_OFF = 0x1E0000, TM_LEN = 0x10000, TM_SIG = [0x53, 0x41, 0x55, 0x52, 0x55, 0x53, 0x20, 0x47, 0x4F, 0x4C, 0x46];

  function blank(b, o) { for (var i = 0; i < BLK; i++) if (b[o + i] !== 0xFF) return false; return true; }
  function at(b, o, s) { for (var i = 0; i < s.length; i++) if (b[o + i] !== s[i]) return false; return true; }
  var MAGIC = [0xCA, 0xFE, 0x20, 0x26], PPJ = [0x50, 0x50, 0x4A, 0x31];

  /* what the save blocks of a dump hold */
  function isTM(rom) { return rom.length >= TM_OFF + TM_LEN && at(rom, TM_OFF, TM_SIG); }

  /* the save blocks as a cart of `size` bytes lays them out */
  function scan(rom, size) {
    var a = area(size);
    var d = { size: size, b32: !blank(rom, a.b32), b33: !blank(rom, a.b33), records: 0, tags: {}, journal: 0 }, o, t, c, rs;
    for (o = a.b33; o < a.b33 + BLK; o += 256) {
      if (!at(rom, o, MAGIC)) continue;
      d.records++;
      c = [rom[o + 4], rom[o + 5]];
      t = (c[0] >= 0x20 && c[0] < 0x7F && c[1] >= 0x20 && c[1] < 0x7F) ? String.fromCharCode(c[0], c[1]) : null;
      if (t) d.tags[t] = (d.tags[t] || 0) + 1;
    }
    for (rs = 512; rs <= 1024; rs *= 2)                     /* multipack journal records: tag at rec + size - 16 */
      for (o = a.b32; o < a.b33 + BLK; o += rs) if (at(rom, o + rs - 16, PPJ)) d.journal++;
    d.kind = d.journal ? "multipack" : d.records ? "game" : (d.b33 || d.b32) ? "unknown" : "none";
    d.tagList = Object.keys(d.tags);
    return d;
  }

  /* The dump's own size decides where to look. A flasher may read a whole 2 MB chip that holds a smaller build,
   * so if that place has no save records, a smaller size's place is used when it has real ones. */
  function inspect(rom) {
    if (isTM(rom)) return { kind: "turfmasters", b32: false, b33: false, records: 0, tags: {}, tagList: [], journal: 0 };
    if (SIZES.indexOf(rom.length) < 0 && rom.length < ROM_SIZE) return null;
    var top = Math.min(rom.length, ROM_SIZE), own = scan(rom, top), i, d;
    if (own.records || own.journal) return own;
    for (i = SIZES.length - 1; i >= 0; i--) {
      if (SIZES[i] >= top) continue;
      d = scan(rom, SIZES[i]);
      if (d.records || d.journal) return d;
    }
    if (top === ROM_SIZE && !empty(rom, TOP[0][0], 0x18000)) own.kind = "large";
    return own;
  }

  /* old: the old cart's dump; nw: the new build. A 512 KB / 1 MB / 2 MB build keeps its size; any other length
   * is an older fixed-address build and is padded to 2 MB. -> { rom, info, copied32, padded, size } */
  function updateRom(old, nw, opt) {
    opt = opt || {};
    if (nw.length > MAX_SIZE) throw new Error("the new build is larger than 4 MB");
    var info = inspect(old);
    if (!info) throw new Error("the old ROM is not a whole cart image (512 KB, 1 MB or 2 MB), so it holds no save: read the WHOLE cart with your flasher");
    if (info.kind === "turfmasters") {
      if (!isTM(nw)) throw new Error("the old ROM holds a Neo Turf Masters save but the new build is not a Turf Masters build");
      var tsize = nw.length < ROM_SIZE ? ROM_SIZE : nw.length, tout = new Uint8Array(tsize).fill(0xFF);
      tout.set(nw, 0);
      tout.set(old.subarray(TM_OFF, TM_OFF + TM_LEN), TM_OFF);
      return { rom: tout, info: info, copied32: false, padded: nw.length < ROM_SIZE, skipped32: false, size: tsize };
    }
    var big = nw.length > ROM_SIZE;
    if (big && old.length <= ROM_SIZE) throw new Error("the new build is over 2 MB, so the old ROM must be a dump of the whole 4 MB cart");
    if (big && title(old) !== title(nw)) throw new Error("the old ROM and the new build are not the same game");
    if (info.kind === "none") throw new Error("the old ROM's save blocks are empty: there is no save to carry");
    var size = big ? MAX_SIZE : SIZES.indexOf(nw.length) >= 0 ? nw.length : ROM_SIZE;
    var out = new Uint8Array(size).fill(0xFF), from = area(info.size), to = area(size);
    out.set(nw, 0);
    var moves = info.size >= ROM_SIZE && size >= ROM_SIZE
      ? TOP.map(function (t) { return [t[0], t[0], t[1]]; })
      : [[from.b32, to.b32, BLK], [from.b33, to.b33, BLK]];
    var carried = 0, skipped32 = false, replaced = false;
    /* some released builds ship with a save already in the block: same 4-byte marker = save data, not code */
    function sameMarker(a, b) { for (var i = 0; i < 4; i++) if (old[a + i] !== out[b + i]) return false; return true; }
    moves.forEach(function (m) {
      if (empty(old, m[0], m[2])) return;
      if (opt.force || empty(out, m[1], m[2])) { out.set(old.subarray(m[0], m[0] + m[2]), m[1]); carried++; return; }
      if (m[1] === to.b33 && sameMarker(m[0], m[1])) { out.set(old.subarray(m[0], m[0] + m[2]), m[1]); carried++; replaced = true; return; }
      if (m[1] === to.b33) throw new Error("the new build already holds a save (or data where the save goes): use a fresh copy of the build");
      if (m[1] === to.b32) skipped32 = true;
    });
    if (!carried) throw new Error("there is no save to carry: the save blocks of the old ROM are empty, or the new build uses them itself");
    return { rom: out, info: info, copied32: info.b32 && !skipped32, padded: size !== nw.length, skipped32: skipped32, size: size, replaced: replaced };
  }

  var api = { inspect: inspect, updateRom: updateRom, ROM_SIZE: ROM_SIZE, MAX_SIZE: MAX_SIZE, SIZES: SIZES, area: area, BLK: BLK };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.NgpcSaveCore = api;
})(typeof window !== "undefined" ? window : this);
