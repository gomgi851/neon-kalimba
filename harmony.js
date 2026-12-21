// 자동 화음 넣기: harmony-rules.json 에서 규칙을 찾아 멜로디에 화음을 붙인다.
// 멜로디: [시작 박, 길이 박, 음높이(MIDI)] 목록. 결과: 고른 화음과 더할 음 목록.
(function (root) {
  const KEYS = [86, 83, 79, 76, 72, 69, 65, 62, 60, 64, 67, 71, 74, 77, 81, 84, 88];
  const STEP = [0, 2, 4, 5, 7, 9, 11];
  const pitch = s => { const m = String(s).match(/([1-7])(°*)/); return 60 + STEP[m[1] - 1] + 12 * m[2].length; };
  const label = p => [1, 0, 2, 0, 3, 4, 0, 5, 0, 6, 0, 7][p % 12] + '°'.repeat(Math.max(0, Math.floor(p / 12) - 5));
  const side = p => { const i = KEYS.indexOf(p); return i < 8 ? -1 : i > 8 ? 1 : 0; };

  // 칼림바 규칙 검사 (규칙 모음의 intervals)
  const clash = (ns, max = 2) => ns.some((a, i) => ns.some((b, j) => j > i && a !== b && Math.abs(a - b) <= max));
  function playable(ns) {
    for (const sd of [-1, 1]) {
      const idx = [...new Set(ns)].map(m => KEYS.indexOf(m)).filter(i => sd < 0 ? i < 8 : i > 8).sort((a, b) => a - b);
      for (let k = 1; k < idx.length; k++) if (idx[k] - idx[k - 1] !== 1) return false;
    }
    return ns.every(m => KEYS.includes(m));
  }
  const ok = (ns, R) => playable(ns) && !clash(ns, R.intervals.find(r => r.max_semitones_clash)?.max_semitones_clash ?? 2);

  /* ---------- 화음 고르기 ---------- */
  function chooseChords(R, mel, { per, pickup, end }) {
    const seg = per === 3 ? 3 : per % 2 ? per : 2, segs = [];
    for (let t0 = pickup; t0 < end - 1e-6; t0 += seg) segs.push([t0, Math.min(end, t0 + seg)]);
    const names = Object.keys(R.chords), P = R.progression;
    let prev = null;
    return segs.map(([t0, t1], si) => {
      let best = P.start, bs = -1e9;
      for (const c of names) {
        const ch = R.chords[c]; let v = P.prior[c] ?? 0;
        for (const [t, d, p] of mel) {
          const s = Math.max(t, t0), e = Math.min(t + d, t1); if (e <= s) continue;
          const beat = s - t0, strong = beat < .01 ? 2 : Math.abs(beat - Math.round(beat)) < .01 ? 1 : .3, w = (e - s) * .6 + strong;
          const pc = p % 12;
          if (ch.tones.includes(pc)) v += w; else if (ch.seventh === pc) v += w * .5; else v -= w * (strong >= 1 ? .9 : .3);
        }
        if (prev && prev === c) v += P.stay ?? .4;
        if (prev && P.next[prev]?.includes(c)) v += P.move ?? .2;
        if (si === 0 && c === P.start) v += 1;
        if (si === segs.length - 1 && c === P.end) v += 3;
        if (si === segs.length - 2 && c === P.before_end) v += .8;
        if (v > bs) { bs = v; best = c; }
      }
      prev = best;
      return { t0, t1, c: best };
    });
  }

  /* ---------- 규칙 찾기 ---------- */
  // 짝 화음: 표에서 멜로디 음의 짝을 찾는다. 없으면 같은 쪽 안쪽으로 붙은 화음 음을 찾는다
  function pairFor(R, c, m) {
    const t = R.pairs[c]?.[label(m)];
    if (t) { const v = t.split(' ').map(pitch).filter(p => p < m); if (ok([m, ...v], R)) return v; }
    const tones = [...R.chords[c].tones, ...(R.chords[c].seventh != null ? [R.chords[c].seventh] : [])], i = KEYS.indexOf(m), sd = side(m), v = [];
    if (!sd) return [];
    for (let k = i - sd; k >= 0 && k < 17 && (side(KEYS[k]) === sd || k === 8) && v.length < 2; k -= sd) { if (!tones.includes(KEYS[k] % 12)) break; v.push(KEYS[k]); if (k === 8) break; }
    return ok([m, ...v], R) ? v : [];
  }
  const low = (R, c, role) => pitch(R.chords[c].low[role]);

  /* ---------- 스타일 ---------- */
  function arrange(R, mel, opt) {
    const per = Math.max(1, opt.per || 4), pickup = Math.max(0, opt.pickup || 0);
    const end = Math.max(...mel.map(([t, d]) => t + d));
    const chords = opt.chords || chooseChords(R, mel, { per, pickup, end });
    const at = t => chords.find(c => t >= c.t0 - 1e-6 && t < c.t1 - 1e-6);
    const melAt = t => mel.find(([s]) => Math.abs(s - t) < 1e-3);
    const sounding = t => mel.filter(([s, d]) => s < t + 1e-3 && s + d > t + 1e-3).map(n => n[2]);
    const add = [], style = opt.style || 'pair';
    const put = (t, d, ps) => { for (const p of ps) add.push([+t.toFixed(4), d, p]); };

    if (style === 'pair' || style === 'pair+lh') {
      chords.forEach((c, i) => {
        const barStart = Math.abs(((c.t0 - pickup) % per + per) % per) < 1e-6;
        if (!barStart && chords[i - 1]?.c === c.c) return;
        const on = melAt(c.t0); if (!on) return;
        const v = pairFor(R, c.c, on[2]); if (v.length) put(c.t0, Math.min(on[1], c.t1 - c.t0), v);
      });
    }
    if (style === 'third') {
      for (const [t, d, m] of mel) {
        if (d < R.styles.third.min_beats - 1e-6) continue;
        const c = at(t); if (!c) continue;
        const i = KEYS.indexOf(m), sd = side(m); if (!sd) continue;
        const q = KEYS[i - sd]; if (q == null || side(q) !== sd && q !== 60) continue;
        if (R.chords[c.c].tones.includes(q % 12) && ok([m, q], R)) put(t, d, [q]);
      }
    }
    if (style === 'lh' || style === 'pair+lh') {
      const pats = R.styles.lh.patterns;
      const name = opt.pattern && pats[opt.pattern] ? opt.pattern : per === 3 ? 'waltz' : 'alt';
      const pat = pats[name];
      for (const c of chords) {
        // 멜로디가 낮게 내려오는 구간은 반주를 쉰다
        if (mel.some(([t, d, p]) => t < c.t1 - 1e-6 && t + d > c.t0 + 1e-6 && p < 72)) continue;
        let k = 0;
        for (let t = c.t0; t < c.t1 - 1e-6; t += pat.step, k++) {
          if (style === 'pair+lh' && add.some(n => Math.abs(n[0] - t) < 1e-3)) continue;
          const roles = [].concat(pat.seq[k % pat.seq.length]);
          const ps = roles.map(r => low(R, c.c, r));
          const melNow = sounding(t), onset = melAt(t);
          const keep = ps.filter(p => !melNow.includes(p) && !clash([...melNow, p]) && (!onset || ok([onset[2], ...ps.filter(x => !melNow.includes(x))], R)));
          if (keep.length) put(t, pat.step, keep);
        }
      }
    }
    if (opt.ending !== false) {
      // 끝맺음: 마지막 음이 1° 이고 2박 이상이면 1°+1 3 5 다음 1°°+1°
      const last = mel[mel.length - 1], E = R.endings[0];
      if (last && label(last[2]) === E.steps[0][0] && last[1] >= 2 - 1e-6) {
        const t = last[0], half = last[1] / 2;
        for (let i = add.length - 1; i >= 0; i--) if (add[i][0] >= t - 1e-6) add.splice(i, 1);
        put(t, half, E.steps[0][1].split(' ').map(pitch));
        return { chords, add, ending: { t: t + half, d: half, top: pitch(E.steps[1][0]), with: E.steps[1][1].split(' ').map(pitch) } };
      }
    }
    return { chords, add };
  }

  const api = { arrange, chooseChords, pairFor, pitch, label, playable, clash, KEYS };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Harmony = api;
})(typeof self !== 'undefined' ? self : this);
