/* UniHub AI engine: offline summariser, MCQ generator and note Q&A.
   Pure functions, no network. Exposed as window.UHAI. */
(function () {
  'use strict';

  const STOP = new Set(('a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just me more most my no nor not of off on once only or other our out over own same she should so some such than that the their theirs them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours may might shall etc one two use used using called known often usually however thus hence therefore').split(' '));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const words = (s) => (String(s).match(/\S+/g) || []).length;
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const BIGO = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)', 'O(n^2)', 'O(2^n)', 'O(n!)'];

  function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const shuffle = (arr, rnd) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function stem(w) {
    w = String(w).toLowerCase();
    if (w.length < 4) return w;
    w = w.replace(/ies$/, 'y').replace(/sses$/, 'ss');
    if (/[^s]s$/.test(w)) w = w.slice(0, -1);
    if (w.length > 6) w = w.replace(/(ing|ed|ly|ment|ness)$/, '');
    return w;
  }
  const toks = (s) => (String(s).match(/[A-Za-z][A-Za-z0-9'+#-]*/g) || []).filter((w) => w.length > 2 && !STOP.has(w.toLowerCase()));
  const stems = (s) => toks(s).map(stem);

  // ---------- note text -> structured items ----------
  // ---------- plain text (paste, .txt, PDF) -> structured HTML ----------
  // Pasted and PDF text arrives as bare lines: hard-wrapped mid-sentence, with page headers and no real headings.
  // This rebuilds paragraphs, headings and bullets so the rest of the engine sees the same structure as an editor note.
  const LIGS = { 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬀ': 'ff', 'ﬃ': 'ffi', 'ﬄ': 'ffl' };
  const BULLET = /^\s*(?:[•◦▪■●○▫➢➤✓✔►–·]|[-*]|\d{1,2}[.)]|[a-z][.)])\s+/;
  const HEAD_KW = /^(?:chapter|unit|module|section|lecture|topic|week|part)\s+(?:\d+|[ivxlc]+)\b[\s:.\-–—]*/i;
  const HEAD_GEN = /^(?:advantages?|disadvantages?|benefits?|types?|kinds?|examples?|applications?|uses?|features?|properties|characteristics|overview|introduction|summary)\s+(?:of|to)\s+/i;
  const escRe = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const defLike = (t) => /^[^:]{1,45}:\s+\S/.test(t) || /(?:=|->|→)/.test(t);
  function cleanHead(t) {
    const orig = t.trim();
    t = orig.replace(/^#{1,6}\s+/, '').replace(HEAD_KW, '').replace(/^\d+(?:\.\d+)*\.?\s+/, '').replace(/[\s:.]+$/, '').trim();
    if (!t) return orig.replace(/[\s:.]+$/, '');
    if (/[A-Z]/.test(t) && t === t.toUpperCase() && words(t) >= 2) t = t.split(/\s+/).map((w, n) => (n && STOP.has(w.toLowerCase()) ? w.toLowerCase() : w.length > 4 ? cap(w.toLowerCase()) : w)).join(' ');
    return t;
  }
  function isHeading(t, prevBlank, next, isFirst) {
    const w = words(t);
    if (isFirst && w <= 10 && /^[A-Z0-9]/.test(t) && !/[.!?;,:]$/.test(t) && !BULLET.test(t) && !defLike(t) && !/\b(?:is|are|was|were|has|have|can|will|does|do|uses?|means)\b/i.test(t)) return true;
    if (/^#{1,6}\s+\S/.test(t)) return true;
    if (HEAD_KW.test(t) && w <= 12 && !/[.!?]$/.test(t)) return true;
    if (/^\d+(?:\.\d+)+\.?\s+[A-Za-z]/.test(t) && w <= 12 && !/[.!?]$/.test(t)) return true;
    const letters = t.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 4 && w <= 10 && letters === letters.toUpperCase() && !/[.!?;,]$/.test(t) && !BULLET.test(t)) return true;
    if (prevBlank && w <= 8 && t.length <= 70 && /^[A-Z0-9]/.test(t) && !/[.!?;,:]$/.test(t) && !BULLET.test(t) && !defLike(t)
      && !/\b(?:is|are|was|were|has|have|can|will|does|do|uses?|means)\b/i.test(t) && next && next.trim()) return true;
    return false;
  }
  const T2H = new Map();
  function textToHTML(raw) {
    const key = String(raw || ''); if (T2H.has(key)) return T2H.get(key);
    let lines = key.replace(/\r\n?/g, '\n').replace(/[ﬁﬂﬀﬃﬄ]/g, (c) => LIGS[c]).replace(/\u00a0/g, ' ').replace(/\f/g, '\n\n').replace(/\t/g, '  ')
      .split('\n').map((l) => l.replace(/\s+$/, '').replace(/\s+(?:page|slide)\s+\d+(?:\s*(?:of|\/)\s*\d+)?$/i, ''));
    // drop page numbers and running headers/footers
    const seen = {}; lines.forEach((l) => { const k = l.trim().toLowerCase().replace(/\d+/g, '#'); if (k && k.length < 80) seen[k] = (seen[k] || 0) + 1; });
    lines = lines.filter((l) => {
      const t = l.trim(); if (!t) return true;
      if (/^(?:terms?|concepts?|words?|names?|items?|keywords?)\s*\|\s*(?:meaning|definitions?|description|explanation|details?|notes?)$/i.test(t)) return false;
      if (/^(?:page|slide)?\s*\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?$/i.test(t) || (/^(?:page|slide)\s+\d+/i.test(t) && words(t) <= 5)) return false;
      if (/\s\|\s/.test(t) && words(t) <= 10 && !/[.!?]$/.test(t) && /\b(?:lecture|page|slide|week|semester|course|university|confidential)\b|©/i.test(t)) return false;
      const k = t.toLowerCase().replace(/\d+/g, '#');
      return !(seen[k] >= 3 && words(t) <= 10 && /[|©\d]/.test(t) && !BULLET.test(t));
    }).map((l) => {
      if (!/\s\|\s/.test(l)) return l;
      const cells = l.trim().split(/\s*\|\s*/).filter(Boolean);
      return cells.length === 2 && words(cells[0]) <= 5 ? cells[0] + ': ' + cells[1] : cells.join(', ');
    });
    const L = lines.map((l) => l.trim());
    // detect text that was hard-wrapped at a margin (typical of PDFs)
    const lens = L.filter((l) => l && !BULLET.test(l)).map((l) => l.length).sort((a, b) => a - b), p90 = lens[Math.floor(lens.length * 0.9)] || 0;
    const nearMargin = lens.filter((n) => n >= p90 * 0.85 && n <= p90).length, hard = p90 >= 55 && lens.length >= 6 && nearMargin / lens.length >= 0.25, wrapLen = p90 * 0.8;
    const wrapped = (a, b) => !/[.!?:]["”)]?$/.test(a) && (/^[a-z(]/.test(b) || (hard && a.length >= wrapLen) || /(?:[,;]|-|\b(?:and|or|of|the|a|an|to|in|with|for|by|that|which|as))$/i.test(a));
    const inline = (t) => esc(t).replace(/\*\*([^*]+?)\*\*/g, '<b>$1</b>');
    const out = []; let cur = null, prev = '', inList = false;
    const flush = () => {
      if (!cur) return;
      if (cur.k === 'li') { if (!inList) { out.push('<ul>'); inList = true; } out.push('<li>' + inline(cur.t) + '</li>'); }
      else { if (inList) { out.push('</ul>'); inList = false; } out.push('<p>' + inline(cur.t) + '</p>'); }
      cur = null;
    };
    const end = () => { flush(); if (inList) { out.push('</ul>'); inList = false; } };
    L.forEach((t, i) => {
      if (!t) { end(); prev = ''; return; }
      if (isHeading(t, i === 0 || !L[i - 1], L[i + 1] || '', !L.slice(0, i).some(Boolean))) { end(); out.push('<h3>' + esc(cleanHead(t)) + '</h3>'); prev = ''; return; }
      if (BULLET.test(t)) { flush(); cur = { k: 'li', t: t.replace(BULLET, '') }; prev = t; return; }
      if (cur && wrapped(prev, t)) { cur.t = /[a-z]-$/.test(cur.t) && /^[a-z]/.test(t) ? cur.t.slice(0, -1) + t : cur.t + ' ' + t; prev = t; return; }
      flush(); cur = { k: 'p', t }; prev = t;
    });
    end();
    const html = out.join('');
    if (T2H.size > 8) T2H.clear(); T2H.set(key, html);
    return html;
  }
  const docHTML = (d) => (d.html != null ? d.html : textToHTML(d.text));
  function blocksOf(html) {
    const root = document.createElement('div'); root.innerHTML = html || '';
    const out = []; let buf = '', cur = 'p';
    const flush = () => { const t = buf.replace(/\s+/g, ' ').trim(); if (t) out.push({ k: cur, text: t }); buf = ''; cur = 'p'; };
    const BLK = /^(H[1-6]|P|DIV|LI|BLOCKQUOTE|PRE|TR|UL|OL|TABLE|SECTION|TD|TH)$/;
    (function walk(n) {
      n.childNodes.forEach((c) => {
        if (c.nodeType === 3) buf += c.nodeValue;
        else if (c.nodeType === 1) {
          const tg = c.tagName;
          if (tg === 'BR') flush();
          else if (BLK.test(tg)) { flush(); if (/^H[1-6]$/.test(tg)) cur = 'h'; else if (tg === 'LI') cur = 'li'; walk(c); flush(); }
          else walk(c);
        }
      });
    })(root);
    flush();
    return out;
  }
  const ABBR = /\b(e\.g|i\.e|etc|vs|fig|eq|dr|prof|no|approx|st)\./gi;
  function sentences(t) {
    const m = t.replace(ABBR, (x) => x.replace('.', '\u0001'));
    return m.split(/(?<=[.!?])\s+(?=[A-Z0-9(“"'])/).map((s) => s.replace(/\u0001/g, '.').trim()).filter(Boolean);
  }
  const BUL = /^\s*(?:[-*•–·]|\d{1,2}[.)])\s+/;

  function parse(doc) {
    const blocks = blocksOf(docHTML(doc)), emph = new Set(), items = [], heads = [];
    try {
      const r = document.createElement('div'); r.innerHTML = docHTML(doc);
      r.querySelectorAll('b,strong,mark,u,[style*="background"]').forEach((e) => { const t = e.textContent.trim(); if (t.length > 1 && t.length < 60) emph.add(t); });
    } catch (e) { /* ignore */ }
    let sec = '';
    blocks.forEach((b) => {
      let k = b.k, t = b.text;
      if (k !== 'h' && BUL.test(t)) { k = 'li'; t = t.replace(BUL, ''); }
      if (k === 'p' && /:$/.test(t) && words(t) <= 8) k = 'h';
      if (k === 'h') { sec = t.replace(/:$/, ''); heads.push(sec); return; }
      if (k === 'li') items.push({ k, text: t, sec, doc: doc.title });
      else sentences(t).forEach((s) => items.push({ k: 'p', text: s, sec, doc: doc.title }));
    });
    return { items, emph: [...emph], heads, title: doc.title || '', words: words(blocks.map((b) => b.text).join(' ')) };
  }

  // ---------- detectors ----------
  const VERBY = /\b(is|are|was|were|can|will|does|do|have|has|should|must|would)\b/i;
const BADSUBJ = /^(this|that|it|there|these|those|which|what|here|they|he|she|we|you|i)\b/i;
  const DET = /^(?:a|an|the|any|one|each|every|that|those|used|when|where|how|what|made|composed|responsible|defined|set|process|type|kind|method|technique|measure|property|relationship)\b/i;
  const BADSTART = /^(?:for|in|on|at|if|when|as|by|with|because|since|while|although|during|after|before|to|from|every|each|all|some|many|most|there|once|unless|whenever)\b/i;
  const isEq = (d) => /(?:=|->|→)/.test(d) && words(d.replace(/[=\->→]/g, ' ')) <= 8;
  function defOf(t) {
    let m = t.match(/^([A-Za-z][\w\s\-/()+']{1,48}?)\s*[:–—-]\s+(.{12,})$/);
    if (m && words(m[1]) <= 5 && words(m[2]) >= 5 && !BADSUBJ.test(m[1]) && !BADSTART.test(m[1]) && !VERBY.test(m[1]) && !/[.!?]$/.test(m[1]) && !isEq(m[2])) return { term: m[1].replace(/^(the|a|an)\s+/i, '').trim(), def: m[2].trim() };
    m = t.match(/^([A-Za-z][\w\s\-/()+']{1,48}?)\s+(?:is defined as|is known as|is called|can be defined as|refers to|stands for|means|denotes)\s+(.{12,})$/i);
    if (m && words(m[1]) <= 5 && !/^\w+:\s/.test(m[2]) && !BADSUBJ.test(m[1]) && !BADSTART.test(m[1]) && !VERBY.test(m[1]) && toks(m[1]).length && !isEq(m[2])) return { term: m[1].replace(/^(the|a|an)\s+/i, '').trim(), def: m[2].trim() };
    m = t.match(/^([A-Za-z][\w\s\-/()+']{1,48}?)\s+(?:is|are)\s+(.{12,})$/i);
    if (m && words(m[1]) <= 5 && DET.test(m[2]) && !/^\w+:\s/.test(m[2]) && !BADSUBJ.test(m[1]) && !BADSTART.test(m[1]) && !VERBY.test(m[1]) && toks(m[1]).length && !isEq(m[2])) return { term: m[1].replace(/^(the|a|an)\s+/i, '').trim(), def: m[2].trim() };
    return null;
  }
  const CHEM = /\b\d*[A-Z][A-Za-z0-9()]*(?:\s*\+\s*\d*[A-Z][A-Za-z0-9()]*)*\s*(?:→|->|=|⇌)\s*\d*[A-Z][A-Za-z0-9()]*(?:\s*\+\s*\d*[A-Z][A-Za-z0-9()]*)*/;
  function formulaOf(t) {
    const c = t.match(CHEM);
    if (c && /\d/.test(c[0]) && /\+/.test(c[0])) { const [l, r] = c[0].split(/\s*(?:→|->|=|⇌)\s*/); return { lhs: l.trim(), rhs: r.trim(), expr: c[0].trim(), chem: true }; }
    const m = t.match(/((?:[A-Za-z][A-Za-z0-9_]*\s+){0,2}[A-Za-z][A-Za-z0-9_]*(?:\([^)]{0,20}\))?)\s*=\s*([^=\s][^.;,]{0,80}?)(?=$|[;,]|\.\s|\.$|\s+(?:where|and|for|if|when|then)\b)/);
    if (m && /[0-9+\-*/^×÷√∑∫()²³]/.test(m[2]) && m[2].trim().length > 1) { const l = m[1].replace(/^(?:(?:where|and|then|if|so|thus|the|a|an|is|that|with|also|hence)\s+)+/i, ''); if (l) return { lhs: l, rhs: m[2].trim(), expr: `${l} = ${m[2].trim()}` }; }
    return null;
  }
  const bigO = (t) => (t.match(/\bO\([^)]{1,25}\)/) || [])[0] || null;
  const CUE = /\b(important|key|remember|note that|must|always|never|essential|main|primary|critical|in summary|in conclusion|advantages?|disadvantages?|benefits?|drawbacks?|types? of|rule|principle|law|theorem|property|difference|unlike|compared)\b/i;
  const CAUSE = /\b(because|so that|therefore|since|due to|leads? to|results? in|allows?|enables?|which means|as a result)\b/i;

  function tidy(t, max = 170) {
    t = t.replace(/^(?:also|additionally|moreover|furthermore|however|in addition|so|then|basically|actually|now|firstly|secondly|finally|next),?\s+/i, '').replace(/[.\s]+$/, '');
    t = cap(t);
    if (t.length <= max) return t;
    const cut = t.slice(0, max), at = Math.max(cut.lastIndexOf('; '), cut.lastIndexOf(', which'), cut.lastIndexOf(', while'), cut.lastIndexOf(', and '), cut.lastIndexOf(', '));
    return (at > 60 ? cut.slice(0, at) : cut.slice(0, cut.lastIndexOf(' '))) + '…';
  }

  // ---------- analysis shared by every feature ----------
  function analyse(docs) {
    const ps = docs.map(parse), items = [], emph = [], heads = [];
    ps.forEach((p) => { p.items.forEach((i) => items.push(i)); p.emph.forEach((e) => emph.push(e)); p.heads.forEach((h) => heads.push(h)); });
    const tf = {}; items.forEach((i) => stems(i.text).forEach((s) => { tf[s] = (tf[s] || 0) + 1; }));
    heads.forEach((h) => stems(h).forEach((s) => { tf[s] = (tf[s] || 0) + 2; }));
    const emSt = new Set(emph.flatMap((e) => stems(e)));
    items.forEach((i, n) => {
      const m = i.text.match(/^(?:this|that|it|these|those|such)\b[^.]*?\b(?:is|are) (?:called|known as|termed|referred to as)\s+(?:the\s+)?(.{3,40}?)[.]?$/i), pv = items[n - 1];
      if (m && pv && pv.sec === i.sec && words(pv.text) >= 6 && !defOf(pv.text) && !defOf(i.text)) { i.def = { term: m[1].trim(), def: pv.text.replace(/[.\s]+$/, '') }; pv.absorbed = true; }
    });
    items.forEach((i, idx) => {
      i.idx = idx; i.def = defOf(i.text) || i.def; i.formula = formulaOf(i.text); i.bigO = bigO(i.text); i.st = stems(i.text);
      const w = i.st.reduce((a, s) => a + (1 + Math.log(tf[s] || 1)) * (emSt.has(s) ? 1.4 : 1), 0);
      i.score = w / Math.sqrt(Math.max(i.st.length, 4)) + (CUE.test(i.text) ? 1.5 : 0) + (i.def ? 2 : 0) + (i.formula ? 2 : 0) + (i.k === 'li' ? 0.5 : 0) + (/\d/.test(i.text) ? 0.4 : 0)
        + (words(i.text) < 4 ? -2 : words(i.text) > 45 ? -1 : 0);
    });
    const firstOf = {}; items.forEach((i) => { if (!(i.sec in firstOf)) { firstOf[i.sec] = i; i.score += 1; } });
    // keyword surface forms
    const surf = {};
    items.forEach((i) => (i.text.match(/[A-Za-z][A-Za-z0-9'+#-]*/g) || []).forEach((w, n) => { const s = stem(w); if (w.length > 3 && !STOP.has(w.toLowerCase())) { const o = surf[s] || (surf[s] = { forms: {}, n: 0 }); o.forms[w] = (o.forms[w] || 0) + 1; o.n++; } }));
    const kws = Object.keys(surf).map((s) => { const f = Object.entries(surf[s].forms).sort((a, b) => b[1] - a[1])[0][0]; return { s, w: f, n: surf[s].n, w2: (tf[s] || 0) + (emSt.has(s) ? 3 : 0) }; }).sort((a, b) => b.w2 - a.w2);
    const caps = [];
    items.forEach((i) => (i.text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g) || []).forEach((c) => {
      const ws = c.split(/\s+/); while (ws.length && STOP.has(ws[0].toLowerCase())) ws.shift();
      if (ws.length < 2) return; c = ws.join(' '); if (!caps.includes(c)) caps.push(c);
    }));
    const defs = items.filter((i) => i.def), forms = items.filter((i) => i.formula);
    return { items, emph, heads, tf, kws, caps, defs, forms, words: ps.reduce((a, p) => a + p.words, 0), title: ps[0] ? ps[0].title : '' };
  }

  // ---------- summariser ----------
  const GENERIC = /^(applications?|summary|introduction|overview|examples?|notes?|conclusion|recap|topics?|contents?|references?|advantages?|disadvantages?|benefits?|drawbacks?|features?|properties|characteristics|types?|uses|steps|stages|questions|exercises|problems|definitions?|formulas?)$/i;
  const LOWV = new Set(('means takes place process identifies requires applied includes include contains called used uses makes based applies example examples using becomes holds gives given whose there those these their where while when often usually generally mainly because therefore however between within across around about after before other another several various certain specific general common simple different similar important possible large small high many first second third also each every must should would could might since than then thus hence both either neither only just even still already always never later earlier following above below same such like unlike really very quite most more less much part parts number numbers value values thing things way ways kind kinds type types form forms case cases need needs help helps allow allows ensure ensures provide provides produce produces occur occurs result results lead leads cause causes show shows describe describes represent represents refer refers apply define defines stored store').split(' '));
  function keyTerms(A) {
    const out = [], seen = new Set(), src = {};
    const add = (t, kind) => {
      t = String(t || '').replace(HEAD_GEN, '').replace(/^(the|a|an)\s+/i, '').trim();
      if (t.length < 3 || t.length > 40 || words(t) > 5 || GENERIC.test(t)) return;
      const k = stems(t).join(' ') || t.toLowerCase(); if (!k || seen.has(k)) return; seen.add(k); out.push(t); src[t] = kind;
    };
    A.defs.forEach((d) => add(d.def.term, 'def')); A.emph.forEach((e) => add(e, 'emph')); A.heads.filter((h) => A.items.some((i) => i.sec === h)).forEach((h) => add(h, 'head')); A.caps.forEach((c) => add(c, 'cap'));
    const ac = {}; A.items.forEach((i) => (i.text.match(/\b[A-Z][A-Z0-9]{2,6}\b/g) || []).forEach((a) => { if (/[A-Z]{2}/.test(a) && !STOP.has(a.toLowerCase())) ac[a] = (ac[a] || 0) + 1; }));
    Object.keys(ac).filter((a) => ac[a] >= 2).sort((a, b) => ac[b] - ac[a]).slice(0, 10).forEach((a) => add(a, 'acr'));
    A.kws.filter((k) => k.w.length >= 5 && k.n >= 2 && !LOWV.has(k.w.toLowerCase()) && !/ly$/i.test(k.w)).slice(0, 20).forEach((k) => add(k.w, 'kw'));
    out.src = src; return out;
  }
  function conceptList(A) {
    const out = [], all = keyTerms(A), pri = all.filter((t) => all.src[t] !== 'kw'), ks = pri.length >= 4 ? pri : pri.concat(all.filter((t) => all.src[t] === 'kw').slice(0, 4 - pri.length));
    ks.forEach((t) => { const k = stems(t).join(' '); if (out.length < 8 && !out.some((o) => { const q = stems(o).join(' '); return q.includes(k) || k.includes(q); })) out.push(t); });
    return out;
  }
  function boldTerms(text, terms, max = 2) {
    let n = 0; const done = [];
    for (const t of terms) {
      if (n >= max) break; if (t.length < 4) continue;
      const lo = t.toLowerCase(); if (done.some((d) => d.includes(lo) || lo.includes(d))) continue;
      const re = new RegExp('(^|[^\\w*])(' + escRe(t) + ')(?![\\w*])', 'i');
      if (re.test(text)) { text = text.replace(re, (m, a, b) => a + '**' + b + '**'); done.push(lo); n++; }
    }
    return text;
  }
  function summarize(docs) {
    const A = analyse(docs);
    if (A.words < 25 || A.items.length < 2) return { ok: false, text: `That text is too short to summarize (${A.words} word${A.words === 1 ? '' : 's'}). Add more detail to the note, or choose another one.` };
    const rest = A.items.filter((i) => !i.def && !i.formula && !i.bigO && !i.absorbed), allT = keyTerms(A), terms = allT.filter((t) => allT.src[t] !== 'kw');
    const k = A.items.length <= 12 ? rest.length : Math.min(rest.length, Math.max(8, Math.min(16, Math.round(A.items.length * 0.4))));
    const pick = new Set();
    // 1. the strongest fact of every section, so no topic is skipped
    const best = new Map(); rest.forEach((i) => { const b = best.get(i.sec); if (!b || i.score > b.score) best.set(i.sec, i); }); best.forEach((i) => pick.add(i.idx));
    // 2. short lists under a heading (advantages, types, steps…) are high-yield, so keep them whole
    const lists = new Map(); rest.filter((i) => i.k === 'li' && i.sec && words(i.text) <= 16).forEach((i) => { if (!lists.has(i.sec)) lists.set(i.sec, []); lists.get(i.sec).push(i); });
    lists.forEach((l) => { if (l.length >= 2 && l.length <= 8) l.forEach((i) => pick.add(i.idx)); });
    // 3. fill the remaining space with the highest-scoring sentences
    [...rest].sort((a, b) => b.score - a.score).forEach((i) => { if (pick.size < k) pick.add(i.idx); });
    const keep = rest.filter((i) => pick.has(i.idx)), bySec = new Map();
    keep.forEach((i) => { if (!bySec.has(i.sec)) bySec.set(i.sec, []); bySec.get(i.sec).push(i); });
    const out = [], concepts = conceptList(A), seenD = new Set(), defs = A.defs.filter((d) => { const t = d.def.term.toLowerCase(); if (seenD.has(t)) return false; seenD.add(t); return true; });
    if (concepts.length) out.push('### Key concepts', ...concepts.map((c) => `- ${c}`), '');
    if (defs.length) out.push('### Definitions', ...defs.slice(0, 10).map((d) => `- **${cap(d.def.term)}:** ${tidy(d.def.def, 150)}`), '');
    const fx = A.items.filter((i) => (i.formula || i.bigO) && !i.def);
    if (fx.length) out.push('### Formulas & rules', ...fx.slice(0, 8).map((i) => {
      const e = i.formula ? i.formula.expr : i.bigO;
      if (words(i.text) <= words(e) + 1) return `- \`${e}\``;
      const ctx = tidy(i.text, 150);
      return ctx.includes(e) ? `- ${ctx.replace(e, '`' + e + '`')}` : `- \`${e}\`: ${ctx}`;
    }), '');
    if (keep.length) {
      out.push('### Key points');
      const grouped = bySec.size > 1 || (bySec.size === 1 && [...bySec.keys()][0]);
      bySec.forEach((list, sec) => { if (grouped && sec) out.push(`**${sec}**`); list.forEach((i) => out.push(`- ${boldTerms(tidy(i.text), terms)}`)); });
      out.push('');
    }
    const bw = words(out.join(' ').replace(/[#*`>-]/g, ''));
    out.push(`> ${bw < A.words * 0.85 ? `Condensed ${A.words} words into about ${bw}.` : `Organised ${A.words} words of notes by concept, definition, formula and key point.`} Offline mode picks the most important sentences from your own notes, so check them against your slides.`);
    return { ok: true, kind: 'text', text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
  }

  // ---------- MCQ generator ----------
  function distract(correct, pool, rnd, n = 3, sameSet) {
    const seen = new Set([String(correct).toLowerCase()]), out = [];
    const cs = stems(String(correct)).join(' ');
    shuffle(pool, rnd).forEach((p) => { const k = String(p).toLowerCase(); if (out.length < n && p && !seen.has(k) && !(sameSet && sameSet.has(k)) && !(cs && stems(String(p)).join(' ') === cs)) { seen.add(k); out.push(p); } });
    return out;
  }
  function mutate(rhs) {
    const set = new Set(), tries = [[/\+/, '-'], [/-/, '+'], [/\*/, '/'], [/\//, '*'], [/\^2/, '^3'], [/×/, '÷'], [/÷/, '×'], [/\^(\d)/, (m, d) => '^' + (+d + 1)]];
    tries.forEach(([re, to]) => { if (re.test(rhs)) { const r = rhs.replace(re, to); if (r !== rhs) set.add(r); } });
    const v = rhs.match(/[a-zA-Z]/g);
    if (v && new Set(v).size > 1) { const [a, b] = [...new Set(v)]; set.add(rhs.replace(new RegExp(a, 'g'), '\u0002').replace(new RegExp(b, 'g'), a).replace(/\u0002/g, b)); }
    set.delete(rhs); return [...set];
  }
  const numRe = /\b\d+(?:[.,]\d+)?(?:\s?(?:%|ms|s|kg|m|cm|km|mb|gb|kb|hz|°c|years?|days?|hours?|minutes?))?\b/i;
  function numDistractors(target) {
    const m = target.match(/^(\d+(?:[.,]\d+)?)(.*)$/); if (!m) return [];
    const n = parseFloat(m[1].replace(',', '.')), unit = m[2], dec = /[.,]\d/.test(m[1]), pct = /%/.test(unit);
    const fmt = (x) => (dec ? String(+x.toFixed(1)) : String(Math.round(x))) + unit;
    const offs = !dec && n >= 1000 && n <= 2100 ? [-10, -5, -2, -1, 1, 2, 5, 10] : n >= 100 ? [-0.1, 0.1, -0.25, 0.25, 0.5, 2].map((f) => n * f) : [1, -1, 2, -2, n, n >= 4 ? -Math.round(n / 2) : 3, 5, -5, 10];
    return [...new Set(offs.map((o) => fmt(n + o)))].filter((x) => x !== target && parseFloat(x) > 0 && !(pct && parseFloat(x) > 100));
  }
  const matchCase = (p, real) => (/^[a-z]/.test(real) && !/[A-Z0-9]/.test(p.slice(1)) ? p[0].toLowerCase() + p.slice(1) : p);
  const sameTerm = (a, b) => { a = a.toLowerCase(); b = b.toLowerCase(); return a.includes(b) || b.includes(a); };

  function quiz(docs, o = {}) {
    const want = Math.min(15, Math.max(3, o.n || 7)), rnd = mulberry(o.seed || (Date.now() ^ 0x9e3779b9)), A = analyse(docs);
    if (A.words < 40 || A.items.length < 3) return { ok: false, text: `I need a little more to work with. This text has ${A.words} words and a good quiz needs at least 40. Add more detail to the note, or choose another one.` };
    const KT = keyTerms(A), cands = { def: [], cloze: [], formula: [], odd: [], topic: [] }, shortCtx = (i) => tidy(i.text, 190);
    // A. definitions: describe -> term, or term -> description
    A.defs.forEach((d, n) => {
      const term = cap(d.def.term), def = tidy(d.def.def, 130);
      if (term.length > 40 || def.length < 20) return;
      const others = A.defs.filter((x) => x !== d && x.def.term.toLowerCase() !== d.def.term.toLowerCase());
      if (n % 2 === 0) {
        const ok = (p) => p.length < 40 && !sameTerm(term, p);
        let ds = distract(term, others.map((x) => cap(x.def.term)).concat(A.emph.map(cap), A.heads.filter((h) => !GENERIC.test(h) && A.items.some((i) => i.sec === h)).map(cap)).filter(ok), rnd);
        if (ds.length < 3) ds = ds.concat(distract(term, KT.map(cap).filter(ok).filter((p) => !ds.includes(p)), rnd, 3 - ds.length));
        if (ds.length < 3) ds = ds.concat(distract(term, A.caps.filter(ok).filter((p) => !ds.includes(p)), rnd, 3 - ds.length));
        const stem = def.replace(new RegExp(escRe(d.def.term), 'ig'), '_____');
        if (ds.length === 3) cands.def.push({ q: `Which term is described by: “${stem}”?`, a: term, ds, why: shortCtx(d), pos: d.idx, topic: term.toLowerCase() });
      } else {
        const ds = distract(def, others.map((x) => tidy(x.def.def, 130)), rnd);
        if (ds.length === 3) cands.def.push({ q: `Which statement best describes “${term}”?`, a: def, ds, why: shortCtx(d), pos: d.idx, topic: term.toLowerCase() });
      }
    });
    // B. fill-in-the-blank on the key term of a sentence (or a Big-O / number)
    [...A.items].filter((i) => !i.def && !i.absorbed && !i.formula && words(i.text) >= 7 && words(i.text) <= 36).sort((a, b) => b.score - a.score).slice(0, 30).forEach((i) => {
      const txt = i.text.replace(/[.\s]+$/, ''), low = txt.toLowerCase();
      let target = null, ds = [];
      if (i.bigO) { target = i.bigO; ds = distract(target, BIGO, rnd, 3, new Set(BIGO.filter((p) => low.includes(p.toLowerCase())).map((p) => p.toLowerCase()))); }
      if (!target || ds.length < 3) {
        target = null;
        for (const t of KT) {
          if (KT.src[t] === 'cap') continue; // names and other capitalised phrases make poor blanks
          const re = new RegExp('(^|[^\\w])(' + escRe(t) + ')(?![\\w])', 'i'), m = txt.match(re);
          if (!m || m.index + m[1].length === 0) continue;
          const real = m[2], at = m.index + m[1].length, one = words(real) === 1;
          if (one && /^[A-Z]/.test(real) && (/\b[A-Z][a-z]+\s+$/.test(txt.slice(0, at)) || /^\s+[A-Z][a-z]+/.test(txt.slice(at + real.length)))) continue; // part of a longer title such as “First Normal Form”
          const pool = KT.filter((p) => KT.src[p] !== 'cap' && !LOWV.has(p.toLowerCase()) && !low.includes(p.toLowerCase()) && (one ? words(p) === 1 && /(?:ed|ing)$/i.test(p) === /(?:ed|ing)$/i.test(real) : words(p) >= 2 && Math.abs(words(p) - words(real)) <= 1) && Math.abs(p.length - real.length) < 16).map((p) => (one ? matchCase(p, real) : p));
          const kind = KT.src[t], near = pool.filter((p) => KT.src[KT.find((x) => matchCase(x, real) === p) || ''] === kind);
          let d3 = distract(real, near, rnd); if (d3.length < 3) d3 = d3.concat(distract(real, pool.filter((p) => !d3.includes(p)), rnd, 3 - d3.length));
          if (d3.length === 3) { target = real; ds = d3; break; }
        }
      }
      if (!target) { const m = txt.match(numRe); if (m && m.index > 0 && !new RegExp('\\d' + escRe(m[0]) + '|' + escRe(m[0]) + '\\d').test(txt.replace(m[0], ''))) { const d3 = distract(m[0], numDistractors(m[0]), rnd); if (d3.length === 3) { target = m[0]; ds = d3; } } }
      if (!target) return;
      const idx = txt.indexOf(target); if (idx < 0) return;
      const stemTxt = txt.split(target).join('_____');
      cands.cloze.push({ q: `Fill in the blank: ${stemTxt}.`, a: target, ds, why: shortCtx(i), pos: i.idx });
    });
    // C. formulas (chemical equations are skipped: mutating them makes nonsense)
    A.forms.filter((f) => !f.formula.chem).forEach((f) => {
      const { lhs, rhs } = f.formula, others = A.forms.filter((x) => x !== f && !x.formula.chem && x.formula.rhs !== rhs).map((x) => x.formula.rhs);
      const ds = distract(rhs, others.concat(mutate(rhs)), rnd);
      if (ds.length === 3) cands.formula.push({ q: `Which expression correctly gives ${lhs}?`, a: rhs, ds, why: `${f.formula.expr}. ${tidy(f.text.replace(f.formula.expr, ''), 120)}`.replace(/\.\s*\.$/, '.').trim(), pos: f.idx });
    });
    // D. "which is listed under …"
    const secs = {}; A.items.filter((i) => i.k === 'li' && i.sec && words(i.text) <= 12 && i.text.length < 80).forEach((i) => { (secs[i.sec] = secs[i.sec] || []).push(i); });
    Object.keys(secs).forEach((sec) => {
      if (secs[sec].length < 2) return;
      const a = secs[sec][Math.floor(rnd() * secs[sec].length)], useTerm = !!a.def;
      const ans = useTerm ? cap(a.def.term) : cap(a.text.replace(/[.\s]+$/, ''));
      const outside = (useTerm ? A.defs.filter((d) => d.sec !== sec).map((d) => cap(d.def.term)) : A.items.filter((i) => i.k === 'li' && i.sec !== sec && !i.def && i.text.length < 80).map((i) => cap(i.text.replace(/[.\s]+$/, ''))))
        .filter((x) => Math.abs(words(x) - words(ans)) <= Math.max(3, Math.ceil(words(ans) * 0.6)));
      const ds = distract(ans, outside, rnd);
      if (ds.length === 3) cands.odd.push({ q: `Which of these ${useTerm ? 'terms ' : ''}is listed under “${sec}” in your notes?`, a: ans, ds, why: `Your notes list “${ans}” under ${sec}.`, pos: a.idx, topic: useTerm ? ans.toLowerCase() : '' });
    });
    // E. which section of the notes does a statement belong to
    const secNames = [...new Set(A.items.filter((i) => i.sec && !GENERIC.test(i.sec)).map((i) => i.sec))];
    if (secNames.length >= 4) A.items.filter((i) => i.sec && secNames.includes(i.sec) && !i.def && !i.formula && !i.absorbed && words(i.text) >= 6 && words(i.text) <= 30).forEach((i) => {
      const hs = stems(i.sec); if (hs.length && hs.every((h) => i.st.includes(h))) return; // the heading words would give the answer away
      const ds = distract(i.sec, secNames.filter((n) => !sameTerm(n, i.sec)), rnd);
      if (ds.length === 3) cands.topic.push({ q: `Which section of your notes covers this statement: “${tidy(i.text, 150)}”?`, a: i.sec, ds, why: `It is under “${i.sec}” in your notes.`, pos: i.idx });
    });
    // balanced pick across types
    const lists = Object.values(cands).map((l) => shuffle(l, rnd)), chosen = [], usedA = new Set(), usedPos = new Set(), usedTopic = new Set();
    let guard = 0;
    while (chosen.length < want && lists.some((l) => l.length) && guard++ < 200) {
      for (const l of lists) {
        if (chosen.length >= want) break;
        while (l.length) { const c = l.shift(), k = c.a.toLowerCase(); if (!usedA.has(k) && !usedPos.has(c.pos + c.q.slice(0, 12)) && !(c.topic && usedTopic.has(c.topic))) { usedA.add(k); usedPos.add(c.pos + c.q.slice(0, 12)); if (c.topic) usedTopic.add(c.topic); chosen.push(c); break; } }
      }
    }
    if (!chosen.length) return { ok: false, text: 'I couldn’t build good questions from this text. Notes that use full sentences, definitions like “Term: meaning”, or formulas like “v = d / t” work best.' };
    chosen.sort((a, b) => a.pos - b.pos);
    const qs = chosen.map((c) => { const opts = shuffle([c.a, ...c.ds], rnd); return { q: c.q, opts, ans: opts.indexOf(c.a), why: c.why }; });
    const fewer = qs.length < want;
    return { ok: true, kind: 'mcq', qs, intro: `Here ${qs.length === 1 ? 'is 1 question' : `are ${qs.length} questions`} from ${A.title ? '“' + A.title + '”' : 'your text'}, built only from what the text says. Pick an answer to check it.${fewer ? ` You asked for ${want}, but this text only has enough distinct facts for ${qs.length}. More definitions, formulas or full sentences will give you more.` : ''}` };
  }

  // ---------- Q&A over notes ----------
  const GREET = /^\s*(hi|hello|hey|thanks|thank you|good (morning|afternoon|evening))\b/i;
  function ask(q, docs) {
    const A = analyse(docs), ql = q.toLowerCase();
    if (GREET.test(q) && words(q) <= 5) return { ok: true, kind: 'text', text: 'Hi! Ask me anything about your notes, or use the buttons on the left to summarize them or build a practice quiz.' };
    if (/\b(quiz me|test me|practice (questions|mcqs?)|mcqs?)\b/.test(ql)) return { redirect: 'mcq' };
    if (/\b(summari[sz]e|summary|overview|tl;?dr|recap|key points|main points)\b/.test(ql)) return { redirect: 'summary' };
    if (/^\s*(please\s+)?(explain|describe|go over|teach me)\s+(this|it|the note|my notes?|everything)\b/.test(ql) || /\b(in simple terms|simply|eli5)\b/.test(ql) && stems(q).filter((x) => !/^(explain|simple|term|simply|eli5|this|note|easy)/.test(x)).length === 0) return { redirect: 'summary' };
    if (!A.items.length) return { ok: true, kind: 'text', text: 'That note is empty, so there is nothing for me to search. Write something in it or pick another note.' };
    const qs = stems(q), N = A.items.length, df = {};
    A.items.forEach((i) => new Set(i.st).forEach((s) => { df[s] = (df[s] || 0) + 1; }));
    const idf = (s) => Math.log(1 + N / (1 + (df[s] || 0)));
    const intent = { def: /^(what('s| is| are| does)|define|meaning of|explain|describe|tell me about)\b/.test(ql), formula: /formula|equation|calculate|compute|expression/.test(ql), list: /\b(list|types?|kinds?|steps?|stages?|advantages?|disadvantages?|benefits?|features?|properties|characteristics|components|examples?|applications?|uses)\b/.test(ql), why: /^(why|how)\b/.test(ql), cmp: /\b(difference|differences|compare|versus|vs\.?|differ)\b/.test(ql) };
    const score = (i, set) => {
      let s = 0, hit = 0; const sec = new Set(stems(i.sec || ''));
      set.forEach((t) => { if (i.st.includes(t)) { s += idf(t); hit++; } else if (sec.has(t)) { s += idf(t) * 0.5; } });
      s /= Math.sqrt(Math.max(i.st.length, 6)) / 2;
      if (intent.def && i.def && set.some((t) => stems(i.def.term).includes(t))) s += 3;
      if (intent.formula && (i.formula || i.bigO)) s += 1.5;
      if (intent.list && i.k === 'li') s += 0.8;
      if (intent.why && CAUSE.test(i.text)) s += 1;
      return { s, hit };
    };
    const multi = new Set(A.items.map((i) => i.doc)).size > 1, src = (i) => (multi ? ` _(${i.doc})_` : '');
    const rank = (set) => A.items.map((i) => ({ i, ...score(i, set) })).filter((r) => r.hit > 0).sort((a, b) => b.s - a.s);
    const need = qs.length >= 3 ? Math.ceil(qs.length * 0.4) : 1;
    // compare: "difference between X and Y"
    const cm = intent.cmp && q.match(/(?:between|compare|of)\s+(.+?)\s+(?:and|vs\.?|versus|with|to)\s+(.+?)[?.!]*$/i);
    if (cm) {
      const sideOf = (t) => {
        t = t.replace(/^(a|an|the)\s+/i, '').trim(); const ss = stems(t);
        const byDef = ss.length ? A.items.filter((i) => i.def && ss.every((x) => stems(i.def.term).includes(x))) : [];
        const r = byDef.length ? byDef.slice(0, 2).map((i) => ({ i, s: 9 })) : rank(ss).filter((x) => x.hit >= ss.length && x.s > 0.5).slice(0, 3);
        return { t, r };
      };
      const sides = [sideOf(cm[1]), sideOf(cm[2])];
      if (sides.every((x) => x.r.length)) {
        const out = [`Here is what your notes say about each.`, ''];
        sides.forEach((x) => { out.push(`**${cap(x.t)}**`); x.r.forEach((r) => out.push(`- ${r.i.def ? tidy(r.i.def.def, 200) : tidy(r.i.text)}${src(r.i)}`)); out.push(''); });
        out.push('> Compare the two lists above to spot the differences. Offline mode shows what each side says but doesn’t write the contrast for you.');
        return { ok: true, kind: 'text', text: out.join('\n') };
      }
    }
    // a heading that matches the question: answer with that whole section
    const plural = /^(what are|which are|list|name|state|enumerate|give|outline|show)\b/.test(ql);
    {
      const hs = A.heads.map((h) => ({ h, o: stems(h).filter((s) => qs.includes(s)).length / Math.max(1, stems(h).length) })).filter((x) => x.o >= 0.5 && (intent.list || plural || x.o === 1)).sort((a, b) => b.o - a.o)[0];
      const hSt = hs ? stems(hs.h) : [], defCovers = hs && A.defs.some((d) => hSt.length && hSt.every((s) => stems(d.def.term).includes(s)));
      if (hs && (intent.list || plural || (!defCovers && qs.every((t) => hSt.includes(t)))) && !(intent.formula && !intent.list)) { const li = A.items.filter((i) => i.sec === hs.h).slice(0, 10); if (li.length) return { ok: true, kind: 'text', text: [`**${cap(hs.h)}** in your notes:`, '', ...li.map((i) => `- ${tidy(i.text)}${src(i)}`)].join('\n') }; }
    }
    const fxs0 = A.items.filter((i) => (i.formula || i.bigO) && !i.def), want0 = qs.filter((t) => !/^(formula|equation|calculat|comput|expression|use|find|work|solv)/.test(t));
    if (intent.formula && fxs0.length && want0.length) {
      const fr = fxs0.map((f) => { const ctx = A.items.filter((x) => x.sec === f.sec && Math.abs(x.idx - f.idx) <= 2), st = new Set(ctx.flatMap((x) => x.st).concat(stems(f.formula ? f.formula.lhs : ''))); const own = new Set(f.st.concat(stems(f.formula ? f.formula.lhs : ''))); return { f, ctx, hit: want0.filter((t) => own.has(t)).length * 3 + want0.filter((t) => st.has(t)).length }; }).filter((x) => x.hit > 0).sort((a, b) => b.hit - a.hit);
      if (fr.length) {
        const f = fr[0].f, e = f.formula ? f.formula.expr : f.bigO, ctx = fr[0].ctx.filter((x) => x !== f && !x.formula && !x.bigO).slice(0, 2);
        return { ok: true, kind: 'text', text: [`\`${e}\`${src(f)}`, ...(ctx.length ? ['', ...ctx.map((x) => `- ${tidy(x.text)}`)] : []), '', `> Based on: ${f.doc || 'your notes'}${f.sec ? ' › ' + f.sec : ''}`].join('\n') };
      }
    }
    const bare = qs.every((x) => /^(definit|glossary|key|term|formula|equation|remember|important|note|main|need|know|should|list|rule|memori)/.test(x));
    if (bare && /\b(definitions?|glossary|key terms)\b/.test(ql) && A.defs.length) return { ok: true, kind: 'text', text: ['**Definitions in your notes**', '', ...A.defs.slice(0, 12).map((d) => `- **${cap(d.def.term)}:** ${tidy(d.def.def, 170)}${src(d)}`)].join('\n') };
    const fxs = A.items.filter((i) => (i.formula || i.bigO) && !i.def);
    if (bare && intent.formula && fxs.length) return { ok: true, kind: 'text', text: ['**Formulas and rules in your notes**', '', ...fxs.slice(0, 12).map((i) => { const e = i.formula ? i.formula.expr : i.bigO, c = tidy(i.text, 150); return `- ${c.includes(e) ? c.replace(e, '`' + e + '`') : '`' + e + '`: ' + c}${src(i)}`; })].join('\n') };
    const r = rank(qs).filter((x) => x.hit >= need && x.s > 0.6);
    if (!r.length) {
      const sug = conceptList(A).slice(0, 5);
      return { ok: true, kind: 'text', text: [`I couldn’t find “${tidy(q, 80).replace(/[?.]+$/, '')}” in ${multi ? 'your notes' : 'this note'}.`, '', 'Try:', '- Using a word that appears in the note', '- Choosing **All my notes** as the source', '- Adding an API key in Settings, so Claude or OpenAI can answer general questions', ...(sug.length ? ['', `Topics this ${multi ? 'set of notes' : 'note'} covers: ${sug.join(', ')}.`] : [])].join('\n') };
    }
    const top = r[0].i, out = [];
    if (intent.def && top.def) out.push(`**${cap(top.def.term)}:** ${tidy(top.def.def, 260)}${src(top)}`);
    else out.push(`${tidy(top.text, 260)}${src(top)}`);
    if (top.formula && top.text.replace(/[.\s]+$/, '') !== top.formula.expr) out.push('', `Formula: \`${top.formula.expr}\``);
    const nx = intent.why ? A.items.find((i) => i.idx === top.idx + 1 && i.sec === top.sec && i.k === top.k) : null;
    if (nx) out.push('', tidy(nx.text, 260));
    const more = r.slice(1).filter((x) => x.i !== top && x.i.text !== top.text && x.i !== nx).slice(0, intent.list ? 6 : 3);
    if (more.length) { out.push('', '**More from your notes**'); more.forEach((x) => out.push(`- ${tidy(x.i.text)}${src(x.i)}`)); }
    const docsUsed = [...new Set([top, ...more.map((x) => x.i)].map((i) => (i.doc || '') + (i.sec ? ' › ' + i.sec : '')))].filter(Boolean).slice(0, 3);
    if (docsUsed.length) out.push('', `> Based on: ${docsUsed.join('; ')}`);
    return { ok: true, kind: 'text', text: out.join('\n') };
  }

  // ---------- parse a quiz returned by an online model ----------
  function parseQuiz(raw) {
    let t = String(raw || '').replace(/```(?:json)?/gi, '').trim();
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('the reply was not valid quiz JSON');
    const j = JSON.parse(t.slice(a, b + 1)), list = j.questions || j.mcqs || [];
    const qs = list.map((x) => ({ q: String(x.q || x.question || '').trim(), opts: (x.options || x.choices || []).map((o) => String(o).replace(/^[A-D][).:]\s+/, '').trim()), ans: Number.isInteger(x.answer) ? x.answer : 'ABCD'.indexOf(String(x.answer || '').trim().toUpperCase()), why: String(x.why || x.explanation || '').trim() }))
      .filter((x) => x.q && x.opts.length === 4 && x.ans >= 0 && x.ans < 4);
    if (!qs.length) throw new Error('no usable questions in the reply');
    return qs;
  }

  const plain = (d) => blocksOf(docHTML(d)).map((b) => (b.k === 'h' ? '\n# ' + b.text : b.k === 'li' ? '- ' + b.text : b.text)).join('\n').trim();

  function run(mode, docs, o = {}) {
    if (mode === 'summary') return summarize(docs);
    if (mode === 'mcq') return quiz(docs, o);
    return ask(o.q || '', docs);
  }

  // quick scan result shown under the study-material box
  function stats(docs) {
    const A = analyse(docs);
    return { words: A.words, heads: A.heads.length, bullets: A.items.filter((i) => i.k === 'li').length, defs: A.defs.length, forms: A.forms.length, terms: keyTerms(A).length };
  }
  window.UHAI = { run, summarize, quiz, ask, parseQuiz, plain, analyse, words, stats, keyTerms };
})();