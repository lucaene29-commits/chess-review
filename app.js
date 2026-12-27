/* Chess Game Review · V3
 * chess.js + chessboard.js + Stockfish 19 lite (single) in a Web Worker.
 * Fully client-side. */
(function () {
'use strict';

/* ======================================================================
 * CONFIG
 * ==================================================================== */
const ENGINE_FILE = 'stockfish-19-lite-single.js';
const LIVE_DEPTH = 12;
const REVIEW_DEPTH = 12;
const REVIEW_MPV = 2;
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const CACHE_KEY = 'chessReview.cache.v3';
const CACHE_MAX = 4000;
const BOOK_MAX_PLY = 20; // "move ~10"

const $ = (s, r) => (r || document).querySelector(s);

/* ======================================================================
 * MOVE CLASSES + SVG BADGES
 * ==================================================================== */
const CLASSES = {
  brilliant:  { label: 'Brilliant',         color: '#1baca6' },
  great:      { label: 'Great',             color: '#5c8bb0' },
  best:       { label: 'Best',              color: '#96bc4b' },
  excellent:  { label: 'Excellent',         color: '#a7c957' },
  good:       { label: 'Good',              color: '#95b368' },
  book:       { label: 'Book',              color: '#a88865' },
  tricky:     { label: 'Tricky',            color: '#9b59b6' },
  inaccuracy: { label: 'Inaccuracy',        color: '#f7c631' },
  mistake:    { label: 'Mistake',           color: '#e58f2a' },
  miss:       { label: 'Miss',              color: '#e05a47' },
  blunder:    { label: 'Blunder',           color: '#ca3431' },
  defeating:  { label: 'Defeating Blunder', color: '#1a1a1a' }
};
const CLASS_ORDER = ['brilliant','great','best','excellent','good','book','tricky','inaccuracy','mistake','miss','blunder','defeating'];
const ARROW_CLASSES = new Set(['inaccuracy','mistake','miss','blunder','defeating']);
const GRAPH_DOT_CLASSES = new Set(['defeating','blunder','miss','great','brilliant','tricky']);

const bang = (x, sw, y1, y2, dy, dr) =>
  `<path d="M${x} ${y1}V${y2}" stroke="#fff" stroke-width="${sw}" stroke-linecap="round" fill="none"/>` +
  `<circle cx="${x}" cy="${dy}" r="${dr}" fill="#fff"/>`;
const qMark = (tx, ty, s, sw) =>
  `<g transform="translate(${tx} ${ty}) scale(${s})">` +
  `<path d="M8.3 8.8c0-2.3 1.6-3.6 3.7-3.6s3.7 1.3 3.7 3.3c0 2.9-3.7 2.9-3.7 6" fill="none" stroke="#fff" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<circle cx="12" cy="18.7" r="${(sw * 0.6).toFixed(2)}" fill="#fff"/></g>`;

const ICONS = {
  brilliant: () => bang(8.4, 3, 5.2, 13, 18.3, 1.75) + bang(15.6, 3, 5.2, 13, 18.3, 1.75),
  great:     () => bang(12, 3.4, 4.8, 13.2, 18.5, 1.95),
  best:      () => '<polygon points="12,5.8 13.65,10.33 18.47,10.5 14.66,13.47 16,18.1 12,15.4 8,18.1 9.34,13.47 5.53,10.5 10.35,10.33" fill="#fff" stroke="#fff" stroke-width="1" stroke-linejoin="round"/>',
  excellent: () => '<path d="M6.6 12.6l3.7 3.8 7.1-7.9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  good:      () => '<path d="M7.4 12.4l3.3 3.2 6-6.6" fill="none" stroke="#fff" stroke-opacity=".92" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  book:      (c) => '<path d="M12 8.5c-1.6-1.1-3.6-1.5-6-1.3v8.6c2.4-.2 4.4.2 6 1.3 1.6-1.1 3.6-1.5 6-1.3V7.2c-2.4-.2-4.4.2-6 1.3z" fill="#fff"/>' +
             `<path d="M12 8.9v8.2" stroke="${c}" stroke-width="1.1" stroke-linecap="round"/>`,
  tricky:    () => '<polygon points="13.4,4.6 7.2,13.3 11.5,13.3 10.4,19.6 16.8,10.5 12.4,10.5" fill="#fff" stroke="#fff" stroke-width=".8" stroke-linejoin="round"/>',
  inaccuracy:() => qMark(-1, 1.8, 0.8, 3) + bang(16.9, 2.8, 6.2, 12.2, 16.8, 1.5),
  mistake:   () => qMark(0, 0, 1, 2.9),
  miss:      () => '<path d="M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/>',
  blunder:   () => qMark(0.3, 4.3, 0.6, 4.2) + qMark(9.3, 4.3, 0.6, 4.2),
  defeating: () => qMark(0.3, 4.3, 0.6, 4.2) + qMark(9.3, 4.3, 0.6, 4.2)
};

function badgeSVG(cls, size) {
  const c = CLASSES[cls];
  const circle = cls === 'defeating'
    ? '<circle cx="12" cy="12" r="10.9" fill="#1a1a1a" stroke="#d2d6dc" stroke-width="1.5"/>'
    : `<circle cx="12" cy="12" r="11.5" fill="${c.color}"/>`;
  const dim = size ? ` width="${size}" height="${size}"` : '';
  return `<svg class="badge badge-${cls}"${dim} viewBox="0 0 24 24" role="img" aria-label="${c.label}">${circle}${ICONS[cls](c.color)}</svg>`;
}

/* ======================================================================
 * OPENING BOOK  [ECO, name, SAN line]
 * ==================================================================== */
const OPENINGS = [
  ['B00', "King's Pawn Game", 'e4'],
  ['C20', "King's Pawn Game", 'e4 e5'],
  ['C23', "Bishop's Opening", 'e4 e5 Bc4'],
  ['C25', 'Vienna Game', 'e4 e5 Nc3'],
  ['C30', "King's Gambit", 'e4 e5 f4'],
  ['C33', "King's Gambit Accepted", 'e4 e5 f4 exf4'],
  ['C30', "King's Gambit Declined", 'e4 e5 f4 Bc5'],
  ['C21', 'Center Game', 'e4 e5 d4 exd4 Qxd4'],
  ['C21', 'Danish Gambit', 'e4 e5 d4 exd4 c3'],
  ['C40', "King's Knight Opening", 'e4 e5 Nf3'],
  ['C40', 'Latvian Gambit', 'e4 e5 Nf3 f5'],
  ['C41', 'Philidor Defense', 'e4 e5 Nf3 d6'],
  ['C42', "Petrov's Defense", 'e4 e5 Nf3 Nf6'],
  ['C42', "Petrov's Defense: Classical", 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4'],
  ['C44', 'Ponziani Opening', 'e4 e5 Nf3 Nc6 c3'],
  ['C44', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4'],
  ['C45', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'],
  ['C46', 'Three Knights Game', 'e4 e5 Nf3 Nc6 Nc3'],
  ['C47', 'Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6'],
  ['C50', 'Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
  ['C51', 'Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4'],
  ['C53', 'Italian Game: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3'],
  ['C54', 'Italian Game: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4'],
  ['C50', 'Italian Game: Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3'],
  ['C55', 'Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
  ['C57', 'Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7'],
  ['C60', 'Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5'],
  ['C63', 'Ruy Lopez: Schliemann Defense', 'e4 e5 Nf3 Nc6 Bb5 f5'],
  ['C65', 'Ruy Lopez: Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6'],
  ['C68', 'Ruy Lopez: Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'],
  ['C78', 'Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'],
  ['C84', 'Ruy Lopez: Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'],
  ['B20', 'Sicilian Defense', 'e4 c5'],
  ['B21', 'Sicilian Defense: Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3'],
  ['B22', 'Sicilian Defense: Alapin Variation', 'e4 c5 c3'],
  ['B23', 'Sicilian Defense: Closed', 'e4 c5 Nc3'],
  ['B27', 'Sicilian Defense: Hyperaccelerated Dragon', 'e4 c5 Nf3 g6'],
  ['B28', "Sicilian Defense: O'Kelly Variation", 'e4 c5 Nf3 a6'],
  ['B30', 'Sicilian Defense: Old Sicilian', 'e4 c5 Nf3 Nc6'],
  ['B31', 'Sicilian Defense: Rossolimo Variation', 'e4 c5 Nf3 Nc6 Bb5'],
  ['B33', 'Sicilian Defense: Sveshnikov Variation', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'],
  ['B40', 'Sicilian Defense: French Variation', 'e4 c5 Nf3 e6'],
  ['B44', 'Sicilian Defense: Taimanov Variation', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6'],
  ['B50', 'Sicilian Defense: Modern Variations', 'e4 c5 Nf3 d6'],
  ['B60', 'Sicilian Defense: Richter-Rauzer', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5'],
  ['B70', 'Sicilian Defense: Dragon Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'],
  ['B80', 'Sicilian Defense: Scheveningen Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6'],
  ['B90', 'Sicilian Defense: Najdorf Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],
  ['C00', 'French Defense', 'e4 e6'],
  ['C00', 'French Defense', 'e4 e6 d4 d5'],
  ['C01', 'French Defense: Exchange Variation', 'e4 e6 d4 d5 exd5'],
  ['C02', 'French Defense: Advance Variation', 'e4 e6 d4 d5 e5'],
  ['C03', 'French Defense: Tarrasch Variation', 'e4 e6 d4 d5 Nd2'],
  ['C10', 'French Defense: Rubinstein Variation', 'e4 e6 d4 d5 Nc3 dxe4'],
  ['C11', 'French Defense: Classical Variation', 'e4 e6 d4 d5 Nc3 Nf6'],
  ['C15', 'French Defense: Winawer Variation', 'e4 e6 d4 d5 Nc3 Bb4'],
  ['B10', 'Caro-Kann Defense', 'e4 c6'],
  ['B12', 'Caro-Kann Defense', 'e4 c6 d4 d5'],
  ['B12', 'Caro-Kann Defense: Advance Variation', 'e4 c6 d4 d5 e5'],
  ['B13', 'Caro-Kann Defense: Exchange Variation', 'e4 c6 d4 d5 exd5 cxd5'],
  ['B14', 'Caro-Kann Defense: Panov-Botvinnik Attack', 'e4 c6 d4 d5 exd5 cxd5 c4'],
  ['B15', 'Caro-Kann Defense: Main Line', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4'],
  ['B18', 'Caro-Kann Defense: Classical Variation', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'],
  ['B02', "Alekhine's Defense", 'e4 Nf6'],
  ['B02', "Alekhine's Defense", 'e4 Nf6 e5 Nd5'],
  ['B03', "Alekhine's Defense", 'e4 Nf6 e5 Nd5 d4 d6'],
  ['B04', "Alekhine's Defense: Modern Variation", 'e4 Nf6 e5 Nd5 d4 d6 Nf3'],
  ['B01', 'Scandinavian Defense', 'e4 d5'],
  ['B01', 'Scandinavian Defense: Main Line', 'e4 d5 exd5 Qxd5 Nc3 Qa5'],
  ['B01', 'Scandinavian Defense: Modern Variation', 'e4 d5 exd5 Nf6'],
  ['B06', 'Modern Defense', 'e4 g6'],
  ['B07', 'Pirc Defense', 'e4 d6 d4 Nf6 Nc3'],
  ['B08', 'Pirc Defense: Classical Variation', 'e4 d6 d4 Nf6 Nc3 g6 Nf3'],
  ['B09', 'Pirc Defense: Austrian Attack', 'e4 d6 d4 Nf6 Nc3 g6 f4'],
  ['B00', 'Nimzowitsch Defense', 'e4 Nc6'],
  ['B00', "Owen's Defense", 'e4 b6'],
  ['D00', "Queen's Pawn Game", 'd4'],
  ['D00', 'London System', 'd4 d5 Bf4'],
  ['D02', 'London System', 'd4 d5 Nf3 Nf6 Bf4'],
  ['A45', 'London System', 'd4 Nf6 Bf4'],
  ['D04', 'Colle System', 'd4 d5 Nf3 Nf6 e3'],
  ['D00', 'Blackmar-Diemer Gambit', 'd4 d5 e4 dxe4 Nc3 Nf6 f3'],
  ['D01', 'Veresov Attack', 'd4 d5 Nc3 Nf6 Bg5'],
  ['D06', "Queen's Gambit", 'd4 d5 c4'],
  ['D07', 'Chigorin Defense', 'd4 d5 c4 Nc6'],
  ['D08', 'Albin Countergambit', 'd4 d5 c4 e5'],
  ['D20', "Queen's Gambit Accepted", 'd4 d5 c4 dxc4'],
  ['D30', "Queen's Gambit Declined", 'd4 d5 c4 e6'],
  ['D35', "Queen's Gambit Declined: Exchange", 'd4 d5 c4 e6 Nc3 Nf6 cxd5'],
  ['D10', 'Slav Defense', 'd4 d5 c4 c6'],
  ['D11', 'Slav Defense', 'd4 d5 c4 c6 Nf3'],
  ['D15', 'Slav Defense: Accepted', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4'],
  ['D43', 'Semi-Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6'],
  ['A40', 'Englund Gambit', 'd4 e5'],
  ['A46', 'Indian Game', 'd4 Nf6 Nf3'],
  ['A45', 'Trompowsky Attack', 'd4 Nf6 Bg5'],
  ['A80', 'Dutch Defense', 'd4 f5'],
  ['A57', 'Benko Gambit', 'd4 Nf6 c4 c5 d5 b5'],
  ['A60', 'Benoni Defense', 'd4 Nf6 c4 c5 d5 e6'],
  ['E00', "Catalan Opening", 'd4 Nf6 c4 e6 g3'],
  ['E11', 'Bogo-Indian Defense', 'd4 Nf6 c4 e6 Nf3 Bb4'],
  ['E12', "Queen's Indian Defense", 'd4 Nf6 c4 e6 Nf3 b6'],
  ['E20', 'Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4'],
  ['E60', "King's Indian Defense", 'd4 Nf6 c4 g6'],
  ['E70', "King's Indian Defense", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'],
  ['E80', "King's Indian Defense: Samisch Variation", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3'],
  ['D80', 'Grunfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5'],
  ['A10', 'English Opening', 'c4'],
  ['A20', 'English Opening: Reversed Sicilian', 'c4 e5'],
  ['A30', 'English Opening: Symmetrical Variation', 'c4 c5'],
  ['A04', 'Reti Opening', 'Nf3'],
  ['A09', 'Reti Opening', 'Nf3 d5 c4'],
  ['A07', "King's Indian Attack", 'Nf3 d5 g3'],
  ['A02', "Bird's Opening", 'f4'],
  ['A01', 'Nimzo-Larsen Attack', 'b3'],
  ['A00', 'Polish Opening', 'b4'],
  ['A00', 'Grob Opening', 'g4']
];

const normSan = (s) => s.replace(/[+#!?]+$/g, '');
const TRIE = { children: {}, info: null };
OPENINGS.forEach(([eco, name, line]) => {
  let n = TRIE;
  line.split(' ').forEach((m) => {
    n = n.children[m] || (n.children[m] = { children: {}, info: null });
  });
  n.info = { eco, name };
});

/** Deepest named opening along the first `ply` moves; sticks once the game leaves theory. */
function openingAt(sans, ply) {
  let n = TRIE, last = null;
  for (let k = 0; k < ply && k < sans.length; k++) {
    n = n.children[normSan(sans[k])];
    if (!n) break;
    if (n.info) last = n.info;
  }
  return last;
}
/** True if the first `ply` moves are all still inside a known line. */
function inBook(sans, ply) {
  if (ply > BOOK_MAX_PLY) return false;
  let n = TRIE;
  for (let k = 0; k < ply; k++) {
    n = n.children[normSan(sans[k])];
    if (!n) return false;
  }
  return true;
}
const pillHTML = (info, emptyText) => info
  ? `<span class="pill" title="${info.eco} · ${info.name}"><b>${info.eco}</b> · ${info.name}</span>`
  : `<span class="pill muted">${emptyText || 'No opening detected'}</span>`;

/* ======================================================================
 * CACHE (positions -> engine lines), memory + localStorage
 * ==================================================================== */
const Cache = {
  map: new Map(),
  timer: null,
  load() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) JSON.parse(raw).forEach(([k, v]) => this.map.set(k, v));
    } catch (e) { /* ignore */ }
  },
  key(fen, d, m) { return fen.split(' ').slice(0, 4).join(' ') + '|' + d + '|' + m; },
  get(fen, d, m) {
    let v = this.map.get(this.key(fen, d, m));
    if (!v && m < REVIEW_MPV) {
      const w = this.map.get(this.key(fen, d, REVIEW_MPV));
      if (w) v = w.slice(0, m);
    }
    return v ? v.map((l) => ({ score: { type: l[0], value: l[1] }, pv: l[2] ? l[2].split(' ') : [], depth: l[3] })) : null;
  },
  set(fen, d, m, lines) {
    const packed = lines.map((l) => [l.score.type, l.score.value, l.pv.join(' '), l.depth]);
    const k = this.key(fen, d, m);
    this.map.delete(k);
    this.map.set(k, packed);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.persist(), 800);
  },
  persist() {
    let entries = Array.from(this.map.entries());
    if (entries.length > CACHE_MAX) entries = entries.slice(-CACHE_MAX);
    for (let tries = 0; tries < 4; tries++) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(entries)); return; }
      catch (e) { entries = entries.slice(Math.floor(entries.length / 2)); }
    }
  }
};

/* ======================================================================
 * ENGINE (Stockfish Web Worker, job queue with stop support)
 * ==================================================================== */
class Engine {
  constructor(file, onStatus) {
    this.cur = null;
    this.pending = null;
    this.ready = false;
    this.readyP = new Promise((res) => { this._res = res; });
    try {
      this.w = new Worker(file);
    } catch (e) {
      onStatus('Engine failed to start — open this page through a local web server.', 'err');
      return;
    }
    this.w.onmessage = (e) => this.onMsg(typeof e.data === 'string' ? e.data : String(e.data));
    this.w.onerror = () => onStatus('Engine error — make sure stockfish-19-lite-single.js/.wasm are in this folder (and use a local web server).', 'err');
    this.onStatus = onStatus;
    this.w.postMessage('uci');
  }
  onMsg(line) {
    if (line === 'uciok') {
      this.w.postMessage('setoption name Hash value 32');
      this.w.postMessage('isready');
      return;
    }
    if (line === 'readyok') {
      if (!this.ready) { this.ready = true; this._res(); this.onStatus('Engine ready', 'ok'); }
      return;
    }
    const job = this.cur;
    if (!job) return;
    if (line.startsWith('info')) this.onInfo(job, line);
    else if (line.startsWith('bestmove')) {
      this.cur = null;
      const lines = Object.keys(job.lines).map(Number).sort((a, b) => a - b).map((k) => job.lines[k]);
      job.resolve(job.cancelled ? null : { lines, best: line.split(' ')[1] });
      if (this.pending) { const p = this.pending; this.pending = null; this.start(p); }
    }
  }
  onInfo(job, line) {
    if (line.includes('lowerbound') || line.includes('upperbound')) return;
    const t = line.split(' ');
    const g = (name) => { const i = t.indexOf(name); return i < 0 ? null : t[i + 1]; };
    const si = t.indexOf('score');
    if (si < 0) return;
    const pvi = t.indexOf('pv');
    const mpv = parseInt(g('multipv') || '1', 10);
    job.lines[mpv] = {
      depth: parseInt(g('depth') || '0', 10),
      score: { type: t[si + 1] === 'mate' ? 'mate' : 'cp', value: parseInt(t[si + 2], 10) },
      pv: pvi < 0 ? [] : t.slice(pvi + 1)
    };
    if (mpv === 1 && job.onInfo && !job.cancelled) {
      job.onInfo(Object.keys(job.lines).map(Number).sort((a, b) => a - b).map((k) => job.lines[k]));
    }
  }
  analyze(fen, depth, mpv, onInfo) {
    return new Promise((resolve) => {
      const job = { fen, depth, mpv, onInfo, resolve, lines: {}, cancelled: false };
      this.readyP.then(() => this.enqueue(job));
    });
  }
  enqueue(job) {
    if (this.pending) { this.pending.resolve(null); this.pending = null; }
    if (this.cur) {
      this.pending = job;
      this.cur.cancelled = true;
      this.w.postMessage('stop');
    } else this.start(job);
  }
  start(job) {
    this.cur = job;
    this.w.postMessage('setoption name MultiPV value ' + job.mpv);
    this.w.postMessage('position fen ' + job.fen);
    this.w.postMessage('go depth ' + job.depth);
  }
  cancelAll() {
    if (this.pending) { this.pending.resolve(null); this.pending = null; }
    if (this.cur) { this.cur.cancelled = true; this.w.postMessage('stop'); }
  }
}

/* ======================================================================
 * SCORE HELPERS
 * ==================================================================== */
const epFromScore = (s) => s.type === 'mate' ? (s.value > 0 ? 1 : 0) : 1 / (1 + Math.exp(-0.00368208 * s.value));
const stmOf = (fen) => fen.split(' ')[1];
const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const PIECE_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const uciParts = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

function scoreText(score, fen) {
  const white = stmOf(fen) === 'w';
  if (score.type === 'mate') {
    if (score.value === 0) return white ? '0-1' : '1-0';
    const v = white ? score.value : -score.value;
    return (v > 0 ? '+' : '-') + 'M' + Math.abs(v);
  }
  const v = (white ? score.value : -score.value) / 100;
  return (v > 0 ? '+' : v < 0 ? '' : '') + v.toFixed(2);
}

/* ======================================================================
 * STATE
 * ==================================================================== */
const state = {
  startFen: START_FEN, customFen: false,
  moves: [], sans: [], fens: [START_FEN],
  ply: 0, orientation: 'white',
  review: null, reviewing: false, cancelled: false, token: 0
};
let board, engine, liveTok = 0, liveTimer = null;

/* ======================================================================
 * ANALYSIS WRAPPER (terminal positions, cache)
 * ==================================================================== */
async function analyzePosition(fen, depth, mpv, onInfo) {
  const g = new Chess(fen);
  if (g.in_checkmate()) return { lines: [{ score: { type: 'mate', value: 0 }, pv: [], depth: 0 }], terminal: 'mate' };
  if (g.in_draw() || g.in_stalemate()) return { lines: [{ score: { type: 'cp', value: 0 }, pv: [], depth: 0 }], terminal: 'draw' };
  const hit = Cache.get(fen, depth, mpv);
  if (hit) return { lines: hit };
  const res = await engine.analyze(fen, depth, mpv, onInfo);
  if (!res) return null;
  if (!res.lines.length) return { lines: [{ score: { type: 'cp', value: 0 }, pv: [], depth: 0 }], terminal: 'draw' };
  Cache.set(fen, depth, mpv, res.lines);
  return { lines: res.lines };
}

/* ======================================================================
 * LOAD GAME
 * ==================================================================== */
function showMessage(msg) {
  const m = $('#message');
  if (!msg) { m.hidden = true; return; }
  m.textContent = msg; m.hidden = false;
}

function loadGame() {
  showMessage('');
  const pgn = $('#pgnInput').value.trim();
  const fenIn = $('#fenInput').value.trim();
  const g = new Chess();
  let startFen = START_FEN;
  try {
    if (fenIn) {
      const v = g.validate_fen(fenIn);
      if (!v.valid) throw new Error('Invalid FEN: ' + v.error);
      startFen = fenIn;
      const body = pgn.replace(/^\s*\[.*\]\s*$/gm, '').trim();
      if (body) {
        const text = `[SetUp "1"]\n[FEN "${fenIn}"]\n\n${body}`;
        if (!g.load_pgn(text, { sloppy: true })) throw new Error('Could not read those moves from the custom FEN position.');
      } else g.load(fenIn);
    } else if (pgn) {
      if (!g.load_pgn(pgn, { sloppy: true })) throw new Error('Could not parse that PGN.');
      const h = g.header();
      if (h && h.FEN) startFen = h.FEN;
    }
  } catch (e) { showMessage(e.message); return; }

  // cancel any running work
  stopSpeech();
  state.token++; state.cancelled = true; liveTok++;
  if (engine) engine.cancelAll();
  state.reviewing = false;

  const verbose = g.history({ verbose: true });
  const r = new Chess(startFen);
  const fens = [r.fen()], sans = [], moves = [];
  for (const mv of verbose) {
    const done = r.move({ from: mv.from, to: mv.to, promotion: mv.promotion });
    if (!done) break;
    moves.push(done); sans.push(done.san); fens.push(r.fen());
  }
  Object.assign(state, { startFen, customFen: startFen.split(' ').slice(0, 4).join(' ') !== START_FEN.split(' ').slice(0, 4).join(' '),
    moves, sans, fens, ply: 0, review: null });
  board.position(fens[0], false);
  setBusy(false);
  $('#progressWrap').hidden = true;
  $('#summaryCard').hidden = true;
  $('#btnReview').disabled = moves.length === 0;
  renderMoveList();
  goTo(0, true);
}

/* ======================================================================
 * REVIEW
 * ==================================================================== */
function setBusy(b) {
  $('#btnReview').disabled = b || state.moves.length === 0;
  $('#btnLoad').disabled = false; // loading a new game simply cancels a review
  $('#btnCancel').hidden = !b;
}
function setProgress(i, n, text) {
  $('#progressWrap').hidden = false;
  $('#progressBar').style.width = Math.round((i / n) * 100) + '%';
  $('#progressText').textContent = text;
}
const tick = () => new Promise((r) => setTimeout(r, 0));

async function runReview() {
  if (state.reviewing || !state.moves.length) return;
  stopSpeech();
  const tok = ++state.token;
  state.reviewing = true; state.cancelled = false; liveTok++;
  engine.cancelAll();
  setBusy(true);
  const N = state.fens.length, A = [];
  for (let i = 0; i < N; i++) {
    if (state.cancelled || tok !== state.token) break;
    setProgress(i, N, `Analyzing position ${i + 1} of ${N}…`);
    const r = await analyzePosition(state.fens[i], REVIEW_DEPTH, REVIEW_MPV);
    if (!r || state.cancelled || tok !== state.token) break;
    A.push(r);
    await tick();
  }
  if (tok !== state.token) return; // a new game was loaded
  state.reviewing = false;
  setBusy(false);
  if (A.length < N) {
    setProgress(A.length, N, 'Review cancelled (analysis so far is cached, so re-running is faster).');
    scheduleLive();
    return;
  }
  setProgress(N, N, 'Review complete.');
  setTimeout(() => { if (!state.reviewing) $('#progressWrap').hidden = true; }, 1800);
  state.review = buildReview(A);
  renderSummary();
  renderMoveList();
  goTo(state.ply, true);
}

function buildReview(A) {
  const info = [null];
  const acc = { w: [], b: [] };
  const counts = { w: {}, b: {} };
  CLASS_ORDER.forEach((c) => { counts.w[c] = 0; counts.b[c] = 0; });
  for (let i = 1; i < A.length; i++) {
    const m = analyseMove(A, i);
    info.push(m);
    counts[m.color][m.cls]++;
    acc[m.color].push(m.accuracy);
  }
  const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  return { A, info, counts, acc: { w: avg(acc.w), b: avg(acc.b) } };
}

function analyseMove(A, i) {
  const mv = state.moves[i - 1];
  const prev = A[i - 1], curr = A[i];
  const pBest = prev.lines[0], cBest = curr.lines[0];
  const prevBestEP = epFromScore(pBest.score);
  const playedEP = 1 - epFromScore(cBest.score);
  const uci = mv.from + mv.to + (mv.promotion || '');
  const bestUci = pBest.pv[0] || null;
  const isTop = bestUci === uci;
  const epLoss = isTop ? 0 : Math.max(0, prevBestEP - playedEP);

  // best move SAN
  let bestSan = null;
  if (bestUci) {
    try { const g = new Chess(state.fens[i - 1]); const r = g.move(uciParts(bestUci)); bestSan = r ? r.san : null; } catch (e) { /* ignore */ }
  }
  // opponent's best reply after the played move
  let reply = null;
  if (!curr.terminal && cBest.pv[0]) {
    try {
      const g = new Chess(state.fens[i]);
      const r = g.move(uciParts(cBest.pv[0]));
      if (r) reply = { san: r.san, to: r.to, captured: r.captured || null };
    } catch (e) { /* ignore */ }
  }
  const mateIn = (!curr.terminal && cBest.score.type === 'mate' && cBest.score.value > 0) ? cBest.score.value : null;
  const prevMated = pBest.score.type === 'mate' && pBest.score.value < 0;
  const prevMove = i > 1 ? state.moves[i - 2] : null;
  const isRecapture = !!(mv.captured && prevMove && prevMove.to === mv.to);

  const capVal = mv.captured ? PIECE_VAL[mv.captured] : 0;
  const sacDiff = (reply && reply.captured && reply.to === mv.to) ? PIECE_VAL[mv.piece] - capVal : 0;
  const isSac = mv.piece !== 'p' && mv.piece !== 'k' && sacDiff >= 2;
  const riskySac = mv.piece !== 'k' && sacDiff >= 1;

  const gapMover = prev.lines[1] ? prevBestEP - epFromScore(prev.lines[1].score) : 0;
  const gapOpp = curr.lines[1] ? epFromScore(cBest.score) - epFromScore(curr.lines[1].score) : 0;

  let cls;
  if (!state.customFen && inBook(state.sans, i)) cls = 'book';
  else if (mateIn && !prevMated) cls = 'defeating';
  else if (isSac && epLoss <= 0.02 && playedEP >= 0.5 && prevBestEP < 0.92 && !prevMated) cls = 'brilliant';
  else if (epLoss <= 0.02 && gapMover >= 0.15 && prevBestEP < 0.92 && !isRecapture) cls = 'great';
  else if (((epLoss > 0.05 && epLoss <= 0.20) || (riskySac && epLoss <= 0.20)) &&
           gapOpp >= 0.20 && playedEP >= 0.40 && prevBestEP < 0.92) cls = 'tricky';
  else if (prevBestEP >= 0.70 && playedEP <= 0.55) cls = 'miss';
  else if (isTop || epLoss <= 0.005) cls = 'best';
  else if (epLoss <= 0.02) cls = 'excellent';
  else if (epLoss <= 0.05) cls = 'good';
  else if (epLoss <= 0.10) cls = 'inaccuracy';
  else if (epLoss <= 0.20) cls = 'mistake';
  else cls = 'blunder';

  const lossPct = (cls === 'book') ? 0 : epLoss * 100;
  const accuracy = cls === 'book' ? 100 : Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * lossPct) - 3.1669));

  const m = {
    ply: i, san: mv.san, color: mv.color, piece: mv.piece, captured: mv.captured || null,
    from: mv.from, to: mv.to, cls, epLoss, prevBestEP, playedEP, isTop, bestUci, bestSan,
    reply, mateIn, gapMover, gapOpp, accuracy, isSac,
    opening: openingAt(state.sans, i)
  };
  m.reason = buildMoveReason(m);
  return m;
}

/* ======================================================================
 * MOVE-SPECIFIC REASONING
 * ==================================================================== */
function buildMoveReason(m) {
  const who = m.color === 'w' ? 'White' : 'Black';
  const opp = m.color === 'w' ? 'Black' : 'White';
  const best = (m.bestSan && !m.isTop) ? m.bestSan : null;
  const pct = Math.max(1, Math.round(m.epLoss * 100));
  const lost = (m.reply && m.reply.captured && PIECE_VAL[m.reply.captured] >= 1) ? m.reply : null;
  const lostText = lost ? `a ${PIECE_NAME[lost.captured]}` : '';
  const betterText = best ? ` ${best} was the stronger continuation.` : '';

  switch (m.cls) {
    case 'defeating':
      return `${m.san} allows a forced checkmate${m.mateIn ? ` (mate in ${m.mateIn})` : ''}${m.reply ? `, starting with ${m.reply.san}` : ''}.` +
        (best ? ` ${best} was the better defense.` : ' The position was already hard to hold.');
    case 'blunder':
    case 'mistake':
    case 'inaccuracy': {
      const head = lost && PIECE_VAL[lost.captured] >= 3
        ? `${m.san} drops ${lostText} — ${lost.san} wins it.`
        : lost
          ? `${m.san} loses material: ${lost.san} picks off ${lostText}.`
          : `${m.san} gives away about ${pct}% of ${who}'s winning chances.`;
      return head + (best ? ` ${best} kept far more of the position.` : '');
    }
    case 'miss':
      return `${opp} left a winning chance, but ${m.san} lets it slip (about ${pct}% of the advantage is gone).` +
        (best ? ` ${best} kept the pressure on.` : '');
    case 'brilliant':
      return `${m.san} is a sharp sacrifice — it gives up ${m.isSac ? 'a ' + PIECE_NAME[m.piece] : 'material'} for a strong initiative, and the engine confirms ${who} comes out ${m.playedEP >= 0.8 ? 'winning' : m.playedEP >= 0.6 ? 'clearly better' : 'fine'}.`;
    case 'great':
      return `${m.san} is the critical move here: it's the only way to keep the balance, and the alternatives cost around ${Math.round(m.gapMover * 100)}% in winning chances.`;
    case 'tricky':
      return `${m.san} isn't the engine's first choice, but it sets a trap — ${opp} has to find ${m.reply ? m.reply.san : 'the only move'}, and natural-looking replies lose about ${Math.round(m.gapOpp * 100)}% of their chances.`;
    case 'book':
      return `${m.san} follows known opening theory${m.opening ? ` — ${m.opening.eco} · ${m.opening.name}` : ''}.`;
    case 'best':
      return `${m.san} is the engine's top choice${m.captured ? ' and wins material cleanly' : ''}.`;
    case 'excellent':
      return `${m.san} is almost as good as the best move${m.bestSan && !m.isTop ? ` (${m.bestSan})` : ''}.`;
    case 'good':
      return `${m.san} is a solid move, though ${best || 'another move'} was slightly more accurate.`;
  }
  return '';
}

/* ======================================================================
 * RENDERING
 * ==================================================================== */
function moveLabel(ply) {
  const mv = state.moves[ply - 1];
  const full = parseInt(state.startFen.split(' ')[5] || '1', 10) || 1;
  const startBlack = stmOf(state.startFen) === 'b';
  const idx = ply - 1 + (startBlack ? 1 : 0);
  const num = full + Math.floor(idx / 2);
  return mv.color === 'w' ? `${num}. ${mv.san}` : `${num}… ${mv.san}`;
}

function renderMoveList() {
  const el = $('#moveList');
  if (!state.moves.length) { el.innerHTML = '<div class="muted">No moves loaded.</div>'; return; }
  const rev = state.review;
  const cell = (p) => {
    if (!p) return '<span></span>';
    const info = rev && rev.info[p];
    return `<button class="mv" data-ply="${p}"><span>${state.moves[p - 1].san}</span>${info ? badgeSVG(info.cls, 18) : ''}</button>`;
  };
  const startNum = parseInt(state.startFen.split(' ')[5] || '1', 10) || 1;
  const rows = [];
  let row = null;
  state.moves.forEach((mv, k) => {
    const p = k + 1;
    if (mv.color === 'w') { row = { num: startNum + rows.length, w: p, b: 0 }; rows.push(row); }
    else if (row && !row.b && row.w) { row.b = p; }
    else { row = { num: startNum + rows.length, w: 0, b: p }; rows.push(row); }
  });
  el.innerHTML = rows.map((r) => `<div class="mv-row"><span class="mv-num">${r.num}.</span>${cell(r.w)}${cell(r.b)}</div>`).join('');
  updateMoveListActive();
}
function updateMoveListActive() {
  const el = $('#moveList');
  el.querySelectorAll('.mv.active').forEach((b) => b.classList.remove('active'));
  const b = el.querySelector(`.mv[data-ply="${state.ply}"]`);
  if (b) {
    b.classList.add('active');
    const top = b.offsetTop - el.offsetTop, bottom = top + b.offsetHeight;
    if (top < el.scrollTop) el.scrollTop = top - 4;
    else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight + 4;
  }
}

function renderSummary() {
  const rev = state.review;
  if (!rev) { $('#summaryCard').hidden = true; return; }
  $('#summaryCard').hidden = false;
  $('#summaryOpening').innerHTML = pillHTML(openingAt(state.sans, state.sans.length), state.customFen ? 'Custom position' : 'No opening detected');
  const f = (v) => v == null ? '—' : v.toFixed(1);
  let h = '<table class="summary-table"><thead><tr><th></th><th>White</th><th>Black</th></tr></thead><tbody>';
  h += `<tr class="acc"><td>Accuracy</td><td>${f(rev.acc.w)}</td><td>${f(rev.acc.b)}</td></tr>`;
  CLASS_ORDER.forEach((c) => {
    const w = rev.counts.w[c], b = rev.counts.b[c];
    h += `<tr class="${w + b ? '' : 'zero'}"><td><span class="cls">${badgeSVG(c, 20)}${CLASSES[c].label}</span></td><td>${w}</td><td>${b}</td></tr>`;
  });
  $('#summaryTable').innerHTML = h + '</tbody></table>';
}

function updateOpeningPills() {
  $('#moveOpening').innerHTML = state.ply === 0
    ? pillHTML(null, state.customFen ? 'Custom position' : 'Start position')
    : pillHTML(state.customFen ? null : openingAt(state.sans, state.ply), state.customFen ? 'Custom position' : 'Out of book');
}

function renderCallout() {
  const c = $('#callout');
  const rev = state.review;
  if (!state.moves.length && !state.customFen) {
    c.style.setProperty('--c', '#3a404a');
    $('#calloutBadge').innerHTML = '';
    $('#calloutTitle').textContent = 'Load a game to begin';
    $('#calloutText').textContent = 'Paste a PGN (or a FEN) on the right, then press Review Game.';
    return;
  }
  if (state.ply === 0) {
    c.style.setProperty('--c', '#3a404a');
    $('#calloutBadge').innerHTML = '';
    $('#calloutTitle').textContent = state.customFen ? 'Custom start position' : 'Start position';
    $('#calloutText').textContent = !state.moves.length ? 'Engine analysis of this position is shown above.' : rev ? 'Step through the moves to see why each one got its rating.' : 'Press Review Game to rate every move.';
    return;
  }
  const mv = state.moves[state.ply - 1];
  const info = rev && rev.info[state.ply];
  if (!info) {
    c.style.setProperty('--c', '#3a404a');
    $('#calloutBadge').innerHTML = '';
    $('#calloutTitle').textContent = moveLabel(state.ply);
    $('#calloutText').textContent = state.reviewing ? 'Review in progress…' : 'Press Review Game to rate this move.';
    return;
  }
  const col = info.cls === 'defeating' ? '#8a8f98' : CLASSES[info.cls].color;
  c.style.setProperty('--c', col);
  $('#calloutBadge').innerHTML = badgeSVG(info.cls, 30);
  $('#calloutTitle').textContent = `${moveLabel(state.ply)} — ${CLASSES[info.cls].label}`;
  $('#calloutText').textContent = info.reason;
}

/* ---- board overlay: highlight, arrow, corner badge ---- */
function sqXY(sq) {
  const f = sq.charCodeAt(0) - 97, r = parseInt(sq[1], 10) - 1;
  return state.orientation === 'white' ? [f, 7 - r] : [7 - f, r];   // unit squares (viewBox 0 0 8 8)
}
function renderOverlay() {
  const svg = $('#overlay'), bd = $('#boardBadge');
  bd.innerHTML = '';
  svg.innerHTML = '';
  if (state.ply === 0) return;
  const mv = state.moves[state.ply - 1];
  const info = state.review && state.review.info[state.ply];
  const [fx, fy] = sqXY(mv.from), [tx, ty] = sqXY(mv.to);
  const hl = info ? (info.cls === 'defeating' ? '#ca3431' : CLASSES[info.cls].color) : '#f5d76e';
  let h = `<rect x="${fx}" y="${fy}" width="1" height="1" fill="${hl}" opacity=".22"/>` +
          `<rect x="${tx}" y="${ty}" width="1" height="1" fill="${hl}" opacity=".5"/>`;
  if (info && ARROW_CLASSES.has(info.cls) && info.bestUci) {
    const u = uciParts(info.bestUci);
    const [ax, ay] = sqXY(u.from), [bx, by] = sqXY(u.to);
    const x1 = ax + 0.5, y1 = ay + 0.5, x2 = bx + 0.5, y2 = by + 0.5;
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len, head = 0.36, half = 0.26;
    const bxh = x2 - ux * head, byh = y2 - uy * head;
    h += `<g opacity=".72" fill="#7cc23a" stroke="none">` +
         `<line x1="${x1 + ux * 0.08}" y1="${y1 + uy * 0.08}" x2="${bxh}" y2="${byh}" stroke="#7cc23a" stroke-width="0.18" stroke-linecap="round"/>` +
         `<polygon points="${x2 - ux * 0.02},${y2 - uy * 0.02} ${bxh - uy * half},${byh + ux * half} ${bxh + uy * half},${byh - ux * half}"/></g>`;
  }
  svg.innerHTML = h;
  if (info) {
    const b = document.createElement('div');
    b.innerHTML = badgeSVG(info.cls);
    const node = b.firstChild;
    node.style.left = ((tx + 0.8) / 8 * 100) + '%';
    node.style.top = ((ty + 0.2) / 8 * 100) + '%';
    bd.appendChild(node);
  }
}

/* ---- evaluation graph ---- */
function whiteEPAt(A, i) {
  const ep = epFromScore(A[i].lines[0].score);
  return stmOf(state.fens[i]) === 'w' ? ep : 1 - ep;
}
function renderGraph() {
  const svg = $('#evalGraph'), wrap = $('#graphWrap');
  const rev = state.review;
  if (!rev) { svg.innerHTML = ''; wrap.classList.remove('has-data'); return; }
  wrap.classList.add('has-data');
  const W = Math.max(200, svg.clientWidth || wrap.clientWidth || 600), H = 110, mid = H / 2, pad = 8;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const n = rev.A.length;
  const x = (i) => pad + (W - 2 * pad) * (n === 1 ? 0 : i / (n - 1));
  const y = (i) => mid - (2 * whiteEPAt(rev.A, i) - 1) * (mid - 7);
  let line = '';
  for (let i = 0; i < n; i++) line += (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(i).toFixed(1);
  const area = `M${x(0).toFixed(1)} ${mid}` + line.replace(/^M/, 'L') + `L${x(n - 1).toFixed(1)} ${mid}Z`;
  let h = `<defs><clipPath id="gTop"><rect x="0" y="0" width="${W}" height="${mid}"/></clipPath>` +
          `<clipPath id="gBot"><rect x="0" y="${mid}" width="${W}" height="${mid}"/></clipPath></defs>` +
          `<rect x="0" y="0" width="${W}" height="${H}" fill="#2a2d33"/>` +
          `<path d="${area}" fill="#e9ebee" clip-path="url(#gTop)"/>` +
          `<path d="${area}" fill="#0e0f11" clip-path="url(#gBot)"/>` +
          `<line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="#6b7280" stroke-width="1" stroke-dasharray="3 3"/>` +
          `<path d="${line}" fill="none" stroke="#9aa3b2" stroke-width="1.2"/>`;
  for (let i = 1; i < n; i++) {
    const info = rev.info[i];
    if (!GRAPH_DOT_CLASSES.has(info.cls)) continue;
    const c = info.cls === 'defeating' ? '#111' : CLASSES[info.cls].color;
    h += info.cls === 'defeating'
      ? `<circle cx="${x(i).toFixed(1)}" cy="${y(i).toFixed(1)}" r="4.4" fill="#111" stroke="#fff" stroke-width="1.5"/>`
      : `<circle cx="${x(i).toFixed(1)}" cy="${y(i).toFixed(1)}" r="3.6" fill="${c}" stroke="#15171a" stroke-width=".8"/>`;
  }
  const px = x(state.ply).toFixed(1), py = y(state.ply).toFixed(1);
  h += `<line x1="${px}" y1="0" x2="${px}" y2="${H}" stroke="#ffd166" stroke-width="1.5"/>` +
       `<circle cx="${px}" cy="${py}" r="4.8" fill="#fff" stroke="#ffd166" stroke-width="2"/>`;
  svg.innerHTML = h;
}
function graphPlyFromEvent(ev) {
  const svg = $('#evalGraph'), rev = state.review;
  if (!rev) return null;
  const r = svg.getBoundingClientRect();
  const W = r.width, pad = 8, n = rev.A.length;
  const t = (ev.clientX - r.left - pad) / Math.max(1, (W - 2 * pad));
  return Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
}

/* ---- engine panel + eval bar ---- */
function pvToText(fen, pv, max) {
  const g = new Chess(fen);
  const parts = [];
  let num = parseInt(fen.split(' ')[5] || '1', 10) || 1;
  let white = stmOf(fen) === 'w';
  for (let k = 0; k < pv.length && k < max; k++) {
    const r = g.move(uciParts(pv[k]));
    if (!r) break;
    if (white) parts.push(num + '.');
    else if (k === 0) parts.push(num + '…');
    parts.push(r.san);
    if (!white) num++;
    white = !white;
  }
  return parts.join(' ');
}
function showLines(fen, lines, terminal) {
  if (!lines || !lines.length) return;
  const l = lines[0];
  const ep = epFromScore(l.score);
  const whiteEP = stmOf(fen) === 'w' ? ep : 1 - ep;
  $('#evalBar').style.setProperty('--ep', (whiteEP * 100).toFixed(1) + '%');
  const txt = scoreText(l.score, fen);
  $('#evalLabel').textContent = txt.replace('+', '');
  $('#evalBar').classList.toggle('black-ahead', whiteEP < 0.5);
  $('#engEval').textContent = txt;
  $('#engDepth').textContent = l.depth ? `depth ${l.depth}` : '';
  if (!l.pv.length) {
    const g = new Chess(fen);
    $('#engBest').textContent = g.in_checkmate() ? 'checkmate' : '—';
    $('#engPv').textContent = g.in_checkmate() ? 'Game over' : (terminal === 'draw' ? 'Drawn position' : '');
    return;
  }
  let best = '—';
  try { const g = new Chess(fen); const r = g.move(uciParts(l.pv[0])); best = r ? r.san : l.pv[0]; } catch (e) { best = l.pv[0]; }
  $('#engBest').textContent = best;
  $('#engPv').textContent = pvToText(fen, l.pv, 8);
}
function clearEngineLine() {
  $('#engEval').textContent = '…'; $('#engDepth').textContent = ''; $('#engBest').textContent = '—'; $('#engPv').textContent = '';
}

function scheduleLive() {
  clearTimeout(liveTimer);
  const rev = state.review;
  if (rev) { showLines(state.fens[state.ply], rev.A[state.ply].lines, rev.A[state.ply].terminal); return; }
  if (state.reviewing || !engine) return;
  const fen = state.fens[state.ply];
  const tok = ++liveTok;
  liveTimer = setTimeout(async () => {
    if (tok !== liveTok || state.reviewing) return;
    const res = await analyzePosition(fen, LIVE_DEPTH, 1, (lines) => { if (tok === liveTok) showLines(fen, lines); });
    if (res && tok === liveTok) showLines(fen, res.lines, res.terminal);
  }, 150);
}

/* ---- voice narration (Web Speech API) ---- */
const SPEECH_OK = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined';
const VOICE_KEY = 'chessReview.voice.v1';
const voice = { on: false, speaking: false, tok: 0, timer: null, utt: null };
const SAN_RE = /\b(O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?)/g;

function sanSpeech(san) {
  const tail = san.endsWith('#') ? ' checkmate' : san.endsWith('+') ? ' check' : '';
  let s = san.replace(/[+#]$/, '');
  if (s === 'O-O-O') return 'castles long' + tail;
  if (s === 'O-O') return 'castles short' + tail;
  const promo = s.match(/=([QRBN])$/);
  if (promo) s = s.slice(0, -2);
  let piece = '';
  if (/^[KQRBN]/.test(s)) { piece = PIECE_NAME[s[0].toLowerCase()] + ' '; s = s.slice(1); }
  s = s.replace('x', ' takes ').replace(/([a-h])([1-8])/g, '$1 $2');
  return (piece + s).replace(/\s+/g, ' ').trim() +
    (promo ? ' promotes to ' + PIECE_NAME[promo[1].toLowerCase()] : '') + tail;
}
/** Rating + explanation, rewritten so a speech engine reads it naturally. */
function narrationFor(info) {
  const r = info.reason
    .replace(/\b[A-E]\d\d · /g, '')
    .replace(/%/g, ' percent')
    .replace(/\s*—\s*/g, ', ')
    .replace(SAN_RE, (m) => sanSpeech(m))
    .replace(/\s+,/g, ',')
    .replace(/\s+/g, ' ');
  return `${CLASSES[info.cls].label}. ${r}`.replace(/(^|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase());
}
function currentNarration() {
  if (!state.moves.length) return state.customFen ? 'Custom start position.' : '';
  if (state.ply === 0) return state.customFen ? 'Custom start position.' : 'Start position.';
  const info = state.review && state.review.info[state.ply];
  return info ? narrationFor(info) : 'Run a review to hear why this move was rated.';
}
function setSpeaking(b) {
  voice.speaking = b;
  const btn = $('#btnSpeak');
  btn.classList.toggle('speaking', b);
  $('#speakLabel').textContent = b ? 'Stop' : 'Speak move';
  $('#speakIcon').setAttribute('d', b ? 'M7 7h10v10H7z' : 'M8 5.5v13l11-6.5z');
  btn.setAttribute('aria-label', b ? 'Stop speaking' : "Speak this move's rating and explanation");
}
function stopSpeech() {
  voice.tok++;
  clearTimeout(voice.timer);
  if (SPEECH_OK) { try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
  setSpeaking(false);
}
function speakText(text) {
  if (!SPEECH_OK || !text) return;
  const tok = ++voice.tok;
  clearTimeout(voice.timer);
  try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }   // never queue overlapping speech
  setSpeaking(false);
  voice.timer = setTimeout(() => {                                       // short gap: some browsers drop speak() right after cancel()
    if (tok !== voice.tok) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.rate = 1; u.pitch = 1;
      const end = () => { if (tok === voice.tok) setSpeaking(false); };
      u.onstart = () => { if (tok === voice.tok) setSpeaking(true); };
      u.onend = end; u.onerror = end;
      voice.utt = u;                                                     // keep a reference so it isn't garbage-collected mid-speech
      window.speechSynthesis.speak(u);
    } catch (e) { setSpeaking(false); }
  }, 60);
}
function updateVoiceUI() {
  const b = $('#btnVoice');
  b.setAttribute('aria-pressed', voice.on ? 'true' : 'false');
  b.setAttribute('aria-label', voice.on ? 'Voice narration is on. Press to turn off.' : 'Voice narration is off. Press to turn on.');
  $('#voiceLabel').textContent = voice.on ? 'Voice: On' : 'Voice: Off';
}
function initVoice() {
  if (!SPEECH_OK) {
    ['#btnVoice', '#btnSpeak'].forEach((id) => {
      const b = $(id);
      b.disabled = true;
      b.title = 'Speech synthesis is not supported in this browser';
      b.setAttribute('aria-label', 'Voice narration unavailable: speech synthesis is not supported in this browser');
    });
    $('#voiceLabel').textContent = 'Voice: N/A';
    return;
  }
  try { voice.on = localStorage.getItem(VOICE_KEY) === '1'; } catch (e) { voice.on = false; }
  updateVoiceUI();
  $('#btnVoice').addEventListener('click', () => {
    voice.on = !voice.on;
    try { localStorage.setItem(VOICE_KEY, voice.on ? '1' : '0'); } catch (e) { /* ignore */ }
    updateVoiceUI();
    if (voice.on) speakText(currentNarration() || 'Voice narration on.');
    else stopSpeech();
  });
  $('#btnSpeak').addEventListener('click', () => {
    if (voice.speaking) stopSpeech();
    else speakText(currentNarration());
  });
  window.addEventListener('beforeunload', stopSpeech);
}

/* ---- keep overlay layers exactly on the drawn board ---- */
// chessboard.js draws squares in whole multiples of 8px, so the board can be a few px
// smaller than #board. Measure it and size the SVG/badge layers (and eval bar) to match.
function syncBoardLayer() {
  const be = $('#board .board-b72b1');
  const px = be ? be.offsetWidth : 0;
  const row = $('.board-row');
  if (px > 0) row.style.setProperty('--bw', px + 'px');
  else row.style.removeProperty('--bw');
}
function relayoutBoard() {
  if (board) board.resize();
  syncBoardLayer();
  renderOverlay();
  renderGraph();
}

/* ---- navigation ---- */
function goTo(p, force) {
  p = Math.max(0, Math.min(state.moves.length, p));
  const prevPly = state.ply;
  state.ply = p;
  if (!force || prevPly !== p) board.position(state.fens[p], Math.abs(p - prevPly) === 1);
  renderOverlay();
  renderCallout();
  updateMoveListActive();
  updateOpeningPills();
  renderGraph();
  if (!state.review) clearEngineLine();
  scheduleLive();
  if (!force && voice.on) {
    const info = state.ply > 0 && state.review && state.review.info[state.ply];
    if (info) speakText(narrationFor(info)); else stopSpeech();
  }
  $('#btnStart').disabled = $('#btnPrev').disabled = p === 0;
  $('#btnNext').disabled = $('#btnEnd').disabled = p === state.moves.length;
}

/* ======================================================================
 * INIT / EVENTS
 * ==================================================================== */
function setStatus(text, cls) {
  const s = $('#engineStatus');
  s.textContent = text; s.className = 'status ' + (cls || '');
}

function init() {
  Cache.load();
  board = Chessboard('board', {
    position: 'start', draggable: false, showNotation: true,
    pieceTheme: 'https://chessboardjs.com/img/chesspieces/wikipedia/{piece}.png'
  });
  syncBoardLayer();
  engine = new Engine(ENGINE_FILE, setStatus);

  $('#btnLoad').addEventListener('click', loadGame);
  $('#btnReview').addEventListener('click', runReview);
  $('#btnCancel').addEventListener('click', () => {
    state.cancelled = true;
    engine.cancelAll();
  });
  $('#btnStart').addEventListener('click', () => goTo(0));
  $('#btnPrev').addEventListener('click', () => goTo(state.ply - 1));
  $('#btnNext').addEventListener('click', () => goTo(state.ply + 1));
  $('#btnEnd').addEventListener('click', () => goTo(state.moves.length));
  $('#btnFlip').addEventListener('click', () => {
    board.flip();
    state.orientation = board.orientation();
    $('#evalBar').classList.toggle('flipped', state.orientation === 'black');
    renderOverlay();
  });
  $('#moveList').addEventListener('click', (e) => {
    const b = e.target.closest('.mv');
    if (b) goTo(parseInt(b.dataset.ply, 10));
  });
  document.querySelectorAll('.samples .link').forEach((b) => b.addEventListener('click', () => {
    $('#pgnInput').value = b.dataset.pgn;
    $('#fenInput').value = '';
    loadGame();
  }));

  // clickable / draggable graph
  const gsvg = $('#evalGraph');
  let dragging = false;
  gsvg.addEventListener('pointerdown', (e) => {
    const p = graphPlyFromEvent(e);
    if (p == null) return;
    dragging = true; gsvg.setPointerCapture(e.pointerId); goTo(p);
  });
  gsvg.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const p = graphPlyFromEvent(e);
    if (p != null && p !== state.ply) goTo(p);
  });
  const stopDrag = () => { dragging = false; };
  gsvg.addEventListener('pointerup', stopDrag);
  gsvg.addEventListener('pointercancel', stopDrag);

  document.addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test((e.target.tagName || ''))) return;
    if (e.key === 'ArrowLeft') { goTo(state.ply - 1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { goTo(state.ply + 1); e.preventDefault(); }
    else if (e.key === 'Home') { goTo(0); e.preventDefault(); }
    else if (e.key === 'End') { goTo(state.moves.length); e.preventDefault(); }
  });

  let rz = null;
  const schedule = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(relayoutBoard); };
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  if ('ResizeObserver' in window) new ResizeObserver(schedule).observe($('#board'));   // also catches layout-driven size changes

  initVoice();
  loadGame();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

})();
