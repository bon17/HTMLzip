// ===== ENGINE v4.2 =====
// HTMLzip 슬라이드 엔진: 이동·필기·칠판·타이머·뽑기·화면 가리기·발표자 창·전체 화면·모션·수업 위젯·모션 장면·상호작용·편집·그림 넣기·저장·점검
// 디자인은 정하지 않는다. 덱 디자인의 CSS 변수(--bg, --fg, --muted, --accent, --accent-2)를 읽어 쓴다.
(() => {
'use strict';
const VERSION = '4.2';
if (window.__hzEngine) return;
window.__hzEngine = VERSION;

const W = 1920, H = 1080;
const doc = document, root = doc.documentElement;
const deck = doc.getElementById('deck');
if (!deck) { console.warn('[HTMLzip] <main id="deck">를 찾지 못했습니다.'); return; }
// 발표자 창: 같은 파일을 ?hz-presenter로 연 두 번째 창 (§3.4)
const IS_PW = /(^|&)hz-presenter(=|&|$)/.test(location.search.slice(1));

/* ------------------------------------------------------------------ */
/* 유틸리티                                                            */
/* ------------------------------------------------------------------ */
const $ = (s, r = doc) => r.querySelector(s);
const $$ = (s, r = doc) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d = 0) => { const n = parseFloat(v); return isNaN(n) ? d : n; };
const round1 = v => Math.round(v * 10) / 10;
const rand = (a, b) => a + Math.random() * (b - a);
const wait = ms => new Promise(r => setTimeout(r, ms));
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const EASE_BACK = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
const EASE_IO = 'cubic-bezier(0.65, 0, 0.35, 1)';

function h(tag, attrs, ...kids) {
  const el = doc.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : doc.createTextNode(String(c)));
  return el;
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function accent() { return (getComputedStyle(root).getPropertyValue('--accent') || '').trim() || '#f26b3a'; }
function accent2() { return (getComputedStyle(root).getPropertyValue('--accent-2') || '').trim() || '#ffd34d'; }

/* ------------------------------------------------------------------ */
/* 저장소·설정                                                         */
/* ------------------------------------------------------------------ */
const DECK_ID = deck.dataset.deckId || decodeURIComponent(location.pathname.split('/').pop() || 'deck');
const KEY = k => `htmlzip:${DECK_ID}:${k}`;
const store = {
  get(k, d) { try { const v = localStorage.getItem(KEY(k)); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(KEY(k), JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(KEY(k)); } catch (e) { /* 저장소 없음 */ } }
};
const REDUCE = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const S = Object.assign({
  strength: REDUCE ? 'calm' : 'rich', speed: 1, caseVertical: false, caseAt: null, caseFolded: false, navArrows: true, pageInFull: true,
  timerMin: 10, color: 0, width: 1, eraserMode: 'stroke', eraserSize: 1, theme: null, view: 'basic',
  sound: true, laserTrail: true, pickList: null, pickSet: null, pickRemove: false
}, (() => {
  // v2.0부터 툴바 대신 필통·메뉴 서랍을 쓴다: 예전 툴바 설정은 버린다
  const saved = store.get('settings', {}) || {};
  if (saved._v !== 3 && saved._v !== 4) { ['quick', 'pos', 'collapsed'].forEach(k => delete saved[k]); }
  // v2.2부터 모션 강도 기본값은 '화려'다: 예전 기본값('default')으로 저장된 설정도 옮긴다
  if (saved._v !== 4) { if (saved.strength === 'default') saved.strength = 'rich'; saved._v = 4; }
  return saved;
})());
const saveSettings = () => store.set('settings', S);

const COLORS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#ffffff', '#1c1c1e'];
const COLOR_NAMES = ['빨강', '노랑', '초록', '파랑', '흰색', '검정'];
const WIDTHS = [4, 8, 14];
const ERASERS = [26, 52, 100];
const ORIG_THEME = root.getAttribute('data-theme');
const THEMES = (deck.dataset.themes || '').split(/\s+/).filter(Boolean);
const T = ms => ms * S.speed;
let forceMotion = false; // 편집 모드 미리보기는 설정과 상관없이 실제 효과를 보여 준다
const strength = () => forceMotion ? 'default' : S.strength;

/* ------------------------------------------------------------------ */
/* 아이콘 (인라인 SVG)                                                 */
/* ------------------------------------------------------------------ */
const P = {
  prev: '<path d="M15 18l-6-6 6-6"/>',
  next: '<path d="M9 18l6-6-6-6"/>',
  hand: '<path d="M5 3l6.5 17 2.4-7.1L21 10.5z"/>',
  pen: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/><path d="M15 5l4 4"/>',
  hl: '<path d="M9 11l-6 6v3h9l3-3"/><path d="M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
  eraser: '<path d="M7 21l-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21z"/><path d="M22 21H7"/><path d="M5 11l9 9"/>',
  laser: '<circle cx="12" cy="12" r="2.2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
  trashAll: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
  slides: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 9h10M7 12h6M12 16v4M8 20h8"/>',
  board: '<rect x="3" y="3" width="18" height="13" rx="1.5"/><path d="M7 20l3-4M17 20l-3-4M7 8l3 3 3-3 3 3"/>',
  view: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  edit: '<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M10 2h4"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  party: '<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  toc: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  full: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  pos: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 15.5h18"/>',
  collapse: '<path d="M6 9l6 6 6-6"/>',
  expand: '<path d="M18 15l-6-6-6 6"/>',
  settings: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4.5M12 17.5h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
  text: '<path d="M4 7V5h16v2M12 5v14M9 19h6"/>',
  rect: '<rect x="3" y="6" width="18" height="12" rx="2.5"/>',
  circle: '<circle cx="12" cy="12" r="8.5"/>',
  arrow: '<path d="M4 12h15M14 6l6 6-6 6"/>',
  line: '<path d="M5 19L19 5"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14.5s1.5 2 4 2 4-2 4-2M9 9.5h.01M15 9.5h.01"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  front: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>',
  back: '<rect x="3" y="3" width="13" height="13" rx="2"/><path d="M20 8v11a1 1 0 0 1-1 1H8"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 22 12a14 14 0 0 1-2.6 3.4M6.6 6.6A14 14 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  done: '<path d="M20 6L9 17l-5-5"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  swap: '<path d="M7 7h13l-4-4M17 17H4l4 4"/>',
  alL: '<path d="M4 3v18"/><rect x="8" y="6" width="12" height="4" rx="1"/><rect x="8" y="14" width="7" height="4" rx="1"/>',
  alC: '<path d="M12 3v18"/><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
  alR: '<path d="M20 3v18"/><rect x="4" y="6" width="12" height="4" rx="1"/><rect x="9" y="14" width="7" height="4" rx="1"/>',
  alT: '<path d="M3 4h18"/><rect x="6" y="8" width="4" height="12" rx="1"/><rect x="14" y="8" width="4" height="7" rx="1"/>',
  alM: '<path d="M3 12h18"/><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="4" height="8" rx="1"/>',
  alB: '<path d="M3 20h18"/><rect x="6" y="4" width="4" height="12" rx="1"/><rect x="14" y="9" width="4" height="7" rx="1"/>',
  disH: '<path d="M4 3v18M20 3v18"/><rect x="9" y="8" width="6" height="8" rx="1"/>',
  disV: '<path d="M3 4h18M3 20h18"/><rect x="8" y="9" width="8" height="6" rx="1"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  minimize: '<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>',
  dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" stroke-width="3"/>',
  blank: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/><path d="M6 7.5l12 6.5" opacity=".55"/>',
  pwin: '<rect x="2.5" y="4" width="12" height="9" rx="1.5"/><rect x="11.5" y="9" width="10" height="11" rx="1.5"/><path d="M14 13h5M14 16h3.5"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
  camera: '<path d="M4 8h3l1.8-2.5h6.4L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  send: '<path d="M21 3L10.5 13.5"/><path d="M21 3l-6.5 18-4-7.5L3 9.5 21 3z"/>',
  video: '<rect x="2.5" y="5.5" width="13.5" height="13" rx="2"/><path d="M16 10.5l5.5-3v9l-5.5-3"/><path d="M3 3l18 18" opacity=".6"/>'
};
const icon = n => `<svg class="hz-i" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

/* ------------------------------------------------------------------ */
/* UI 골격                                                             */
/* ------------------------------------------------------------------ */
const ui = h('div', { id: 'hz-ui' });
const runtimeStyle = h('style', { id: 'hz-runtime-style', 'data-hz-runtime': '' });
doc.head.appendChild(runtimeStyle);

const overlay = h('div', { class: 'hz-overlay' });
const boardBg = h('div', { class: 'hz-board-bg' });
const inkC = h('canvas', { class: 'hz-ink' });
const liveC = h('canvas', { class: 'hz-live' });
const laserC = h('canvas', { class: 'hz-laser' });
const fxLayer = h('div', { class: 'hz-fx-layer' });
const pageTxt = h('b');
const pageLine = h('span');
const pageno = h('div', { class: 'hz-page' }, pageTxt, h('i', {}, pageLine));
const selLayer = h('div', { class: 'hz-sel-layer' });
const input = h('div', { class: 'hz-input' });
overlay.append(boardBg, inkC, liveC, fxLayer, pageno, laserC, selLayer, input);
const ictx = inkC.getContext('2d'), lctx = liveC.getContext('2d'), zctx = laserC.getContext('2d');

const SHORT = {
  prev: '←', next: '→', hand: 'V', pen: 'P', hl: 'H', eraser: 'E', laser: 'L', color: 'C', undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z',
  clear: 'X', clearAll: 'Shift+X', board: 'B', edit: 'Shift+E', timer: 'T', celebrate: 'G', toc: 'O', full: 'F', help: '?',
  pick: 'R', covers: 'A', blank: '. 검은 화면 · , 흰 화면', pwin: 'S', sound: 'M', photos: 'I'
};
const tip = (cmd, label) => label + (SHORT[cmd] ? ` (${SHORT[cmd]})` : '');
/* 편집 도구 막대 버튼 (아이콘 + 이름) */
function btn(cmd, label, ic, extra = '') {
  const b = h('button', { class: 'hz-btn ' + extra, 'data-cmd': cmd, type: 'button', title: tip(cmd, label), 'aria-label': label });
  b.innerHTML = icon(ic) + `<span class="hz-lbl">${label}</span>`;
  return b;
}
const sep = () => h('span', { class: 'hz-sep' });
/* 필통 버튼 (아이콘만) */
function tbtn(cmd, label, ic) {
  const b = h('button', { class: 'hz-tb', 'data-cmd': cmd, type: 'button', title: tip(cmd, label), 'aria-label': label });
  b.innerHTML = ic === 'swatch' ? '<span class="hz-swatch"></span>' : icon(ic);
  return b;
}
/* 메뉴 서랍 타일 (아이콘 + 큰 이름) */
function tile(cmd, label, ic) {
  const b = h('button', { class: 'hz-tile', 'data-cmd': cmd, type: 'button', title: tip(cmd, label) });
  b.innerHTML = icon(ic) + `<span class="hz-lbl">${label}</span>`;
  return b;
}

/* 필통 */
const caseGrip = h('span', { class: 'hz-grip', title: '끌어서 옮기기 · 두 번 누르면 가로/세로' }, ...Array.from({ length: 6 }, () => h('i')));
const caseBar = h('div', { class: 'hz-case hz-chrome', role: 'toolbar', 'aria-label': '필통' }, caseGrip,
  tbtn('hand', '손', 'hand'), tbtn('pen', '펜', 'pen'), tbtn('hl', '형광펜', 'hl'), tbtn('eraser', '지우개', 'eraser'),
  tbtn('laser', '레이저', 'laser'), tbtn('color', '색·굵기', 'swatch'), tbtn('undo', '되돌리기', 'undo'), tbtn('fold', '필통 접기', 'minimize'));
const caseMini = h('button', { class: 'hz-case-mini hz-chrome', type: 'button', 'data-cmd': 'unfold', title: '필통 펼치기', 'aria-label': '필통 펼치기' });
/* 메뉴 버튼·넘김 화살표 */
const menuBtn = h('button', { class: 'hz-menu-btn hz-chrome', type: 'button', 'data-cmd': 'menu', title: '메뉴 (도구·슬라이드·설정)', 'aria-label': '메뉴' });
menuBtn.innerHTML = icon('menu') + '<span class="hz-dot"></span>';
const navPrev = h('button', { class: 'hz-nav hz-nav-l hz-chrome', type: 'button', 'data-cmd': 'prev', title: '이전 (←)', 'aria-label': '이전', html: icon('prev') });
const navNext = h('button', { class: 'hz-nav hz-nav-r hz-chrome', type: 'button', 'data-cmd': 'next', title: '다음 (→)', 'aria-label': '다음', html: icon('next') });
/* 메뉴 서랍 */
// 점검 숨기기 (§3.8): main에 data-check="off"면 메뉴의 점검 타일과 메뉴 버튼의 점을 숨긴다. HTMLzip.check()는 그대로 동작한다
const checkHidden = () => deck.dataset.check === 'off';
// 힌트 배지 숨기기 (§4.2): main에 data-hints="off"면 상호작용 요소의 힌트 배지(눌러서 뒤집기 등)를 붙이지 않는다. 교사가 강의로 진행하는 덱에 쓴다
// 리모컨 기본 (§4.2, v3.7): 상호작용은 '다음'으로 열린다. 학생이 직접 누르는 덱은 main에 data-remote="off"
const remoteOff = () => deck.dataset.remote === 'off';
// 리모컨 기본인 덱은 힌트 배지를 붙이지 않는다(data-hints="on"으로 다시 켠다). 요소 하나만 끌 때는 그 요소에 data-hint="off" (v3.4)
const hintsHidden = () => deck.dataset.hints === 'off' || (deck.dataset.hints !== 'on' && !remoteOff());
const drawer = h('aside', { class: 'hz-drawer', 'aria-label': '메뉴 서랍' });
const drTabs = h('div', { class: 'hz-dr-tabs', role: 'tablist' });
const drMenu = h('div', { class: 'hz-dr-body', 'data-tab': 'menu' });
const drSlides = h('div', { class: 'hz-dr-body', 'data-tab': 'slides' });
const drClose = h('button', { class: 'hz-x', type: 'button', 'data-cmd': 'closeMenu', title: '닫기 (Esc)', 'aria-label': '닫기', html: icon('x') });
[['menu', '메뉴'], ['slides', '슬라이드']].forEach(([k, l]) => drTabs.appendChild(h('button', { type: 'button', role: 'tab', 'data-tab': k }, l)));
drawer.append(h('div', { class: 'hz-dr-head' }, drTabs, drClose), drMenu, drSlides);
const section = (title, ...tiles) => h('div', { class: 'hz-dr-sec' }, h('h4', {}, title), h('div', { class: 'hz-tiles' }, ...tiles));
drMenu.append(
  section('수업', tile('toc', '목차', 'toc'), tile('board', '칠판', 'board'), tile('blank', '가리기', 'blank'),
    tile('timer', '타이머', 'timer'), tile('pick', '뽑기', 'dice'), tile('celebrate', '축하', 'party'), tile('covers', '가리개', 'eye'),
    tile('view', '발표자 보기', 'view'), tile('pwin', '발표자 창', 'pwin'), tile('full', '전체 화면', 'full')),
  section('필기', tile('clear', '이 장 지우기', 'trash'), tile('clearAll', '전체 지우기', 'trashAll'), tile('redo', '다시 하기', 'redo')),
  section('만들기', tile('edit', '편집', 'edit'), tile('photos', '그림 넣기', 'image'), ...(checkHidden() ? [] : [tile('check', '점검', 'check')]), tile('settings', '설정', 'settings'), tile('help', '단축키', 'help')));

const boardBar = h('div', { class: 'hz-boardbar hz-chrome' });
const timerEl = h('div', { class: 'hz-timer' });
const toastEl = h('div', { class: 'hz-toast', role: 'status' });
const modalWrap = h('div', { class: 'hz-modal-wrap' });
const colorPop = h('div', { class: 'hz-pop' });
const emojiPop = h('div', { class: 'hz-pop' });
const presenterCol = h('div', { class: 'hz-presenter-col hz-chrome' });
const editBar = h('div', { class: 'hz-editbar' });
const propsPanel = h('aside', { class: 'hz-props' });
const confettiC = h('canvas', { class: 'hz-confetti' });
const blankEl = h('div', { class: 'hz-blank', title: '누르면 돌아와요' });
const phBar = h('div', { class: 'hz-phbar hz-chrome', role: 'status' });

ui.append(overlay, navPrev, navNext, caseBar, caseMini, menuBtn, boardBar, timerEl, drawer,
  presenterCol, editBar, propsPanel, colorPop, emojiPop, confettiC, blankEl, phBar, toastEl, modalWrap);
doc.body.appendChild(ui);
root.classList.add('hz-on');

/* 토스트 */
let toastT = 0;
function toast(msg, ms = 1400) {
  toastEl.textContent = msg; toastEl.classList.add('hz-show');
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('hz-show'), ms);
}

/* ------------------------------------------------------------------ */
/* 배치: 무대를 화면에 맞춘다                                         */
/* ------------------------------------------------------------------ */
const DRAWER_W = 340;
// 태블릿처럼 폭이 좁은 화면에서는 편집 화면을 촘촘하게 쓴다 (서랍·속성 패널을 줄이고 도구 막대는 아이콘만)
const COMPACT_W = 1400, DRAWER_W_C = 236, PROPS_W = 320, PROPS_W_C = 272;
let scale = 1, stageX = 0, stageY = 0;
function layout() {
  const vw = innerWidth, vh = innerHeight;
  const compact = vw < COMPACT_W;
  root.classList.toggle('hz-compact', compact);
  const full = root.classList.contains('hz-full');
  const editing = root.classList.contains('hz-editing');
  let L = 12, T0 = 12, R = 12, B = 12, pcol = 380;
  if (full) { L = T0 = R = B = 0; }
  else if (editing) { T0 = 60 + 14; R = (compact ? PROPS_W_C : PROPS_W) + 14; L = (compact ? DRAWER_W_C : DRAWER_W) + 14; }
  else if (root.classList.contains('hz-presenter')) {
    const col = pcol = clamp((vw - L - R) * 0.32, 260, 440);
    R += col + 16;
  }
  const aw = Math.max(100, vw - L - R), ah = Math.max(100, vh - T0 - B);
  scale = Math.min(aw / W, ah / H);
  stageX = L + (aw - W * scale) / 2; stageY = T0 + (ah - H * scale) / 2;
  runtimeStyle.textContent = `:root{--hz-x:${stageX}px;--hz-y:${stageY}px;--hz-s:${scale};--hz-inv:${1 / scale};--hz-pcol:${pcol}px}`;
  sizeCanvases();
  placeCase();
  if (typeof renderSelBoxes === 'function') renderSelBoxes();
}
/* 필통 자리: 화면 비율로 기억해서 창 크기가 바뀌어도 같은 쪽에 있게 */
function placeCase() {
  const vw = innerWidth, vh = innerHeight;
  const el = S.caseFolded ? caseMini : caseBar;
  const r = el.getBoundingClientRect();
  const w = r.width || 60, hh = r.height || 60;
  let x = 18, y = vh - hh - 18;
  if (S.caseAt) { x = S.caseAt.x * (vw - w); y = S.caseAt.y * (vh - hh); }
  x = clamp(x, 6, Math.max(6, vw - w - 6)); y = clamp(y, 6, Math.max(6, vh - hh - 6));
  [caseBar, caseMini].forEach(e => { e.style.left = Math.round(x) + 'px'; e.style.top = Math.round(y) + 'px'; });
}
function applyCase() {
  root.classList.toggle('hz-case-v', !!S.caseVertical);
  root.classList.toggle('hz-case-folded', !!S.caseFolded);
  requestAnimationFrame(placeCase);
}
let gripTap = 0;
caseGrip.addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation();
  const r = caseBar.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
  let moved = false;
  try { caseGrip.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
  const mv = ev => {
    if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
    moved = true;
    const x = clamp(ev.clientX - ox, 6, innerWidth - r.width - 6), y = clamp(ev.clientY - oy, 6, innerHeight - r.height - 6);
    [caseBar, caseMini].forEach(el => { el.style.left = x + 'px'; el.style.top = y + 'px'; });
  };
  const up = () => {
    caseGrip.removeEventListener('pointermove', mv); caseGrip.removeEventListener('pointerup', up); caseGrip.removeEventListener('pointercancel', up);
    if (moved) {
      const rr = caseBar.getBoundingClientRect();
      S.caseAt = { x: rr.left / Math.max(1, innerWidth - rr.width), y: rr.top / Math.max(1, innerHeight - rr.height) };
      saveSettings(); return;
    }
    const now = Date.now();
    if (now - gripTap < 380) { gripTap = 0; toggleCaseDir(); } else gripTap = now;
  };
  caseGrip.addEventListener('pointermove', mv); caseGrip.addEventListener('pointerup', up); caseGrip.addEventListener('pointercancel', up);
});
function toggleCaseDir() {
  S.caseVertical = !S.caseVertical; saveSettings(); applyCase(); closePops();
  toast(S.caseVertical ? '필통: 세로' : '필통: 가로', 900);
}
function setCaseFolded(v) { S.caseFolded = v; saveSettings(); closePops(); applyCase(); updateChrome(); }

/* 메뉴 서랍 */
let drawerTab = 'menu';
const drawerOpen = () => drawer.classList.contains('hz-open');
function openDrawer(tab = drawerTab) {
  drawerTab = tab;
  drawer.classList.add('hz-open'); root.classList.add('hz-drawer-open');
  $$('button', drTabs).forEach(b => b.classList.toggle('hz-sel', b.dataset.tab === tab));
  [drMenu, drSlides].forEach(b => b.classList.toggle('hz-sel', b.dataset.tab === tab));
  closePops();
  if (tab === 'slides' && typeof renderThumbs === 'function') renderThumbs();
  layout();
}
function closeDrawer(force = false) {
  if (!drawerOpen() || (root.classList.contains('hz-editing') && !force)) return;
  drawer.classList.remove('hz-open'); root.classList.remove('hz-drawer-open');
  layout();
}
drTabs.addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) openDrawer(b.dataset.tab); });

function toStage(e) { return { x: (e.clientX - stageX) / scale, y: (e.clientY - stageY) / scale }; }
function stageRect(el) {
  const r = el.getBoundingClientRect();
  return { x: (r.left - stageX) / scale, y: (r.top - stageY) / scale, w: r.width / scale, h: r.height / scale };
}

/* ------------------------------------------------------------------ */
/* 모션 실행 기반: 진행 중인 모션을 모아 두고 한 번에 끝낼 수 있게    */
/* ------------------------------------------------------------------ */
const running = new Set();   // 끝이 있는 애니메이션·트윈
const timers = new Set();    // 예약된 모션
const tweens = new Set();
function anim(el, k, o) {
  let a;
  try { a = el.animate(k, o); } catch (e) { return null; }
  if (o.iterations !== Infinity) {
    running.add(a);
    const done = () => running.delete(a);
    a.finished.then(done, done);
  }
  return a;
}
function later(ms, fn, flush = true) {
  const t = { fn, flush };
  t.id = setTimeout(() => { timers.delete(t); fn(); }, Math.max(0, ms));
  timers.add(t);
  return t;
}
function tween(el, delay, dur, upd, onFinish, onCancel) {
  const tw = { el, done: false, raf: 0, t: 0 };
  const stop = () => { tw.done = true; cancelAnimationFrame(tw.raf); clearTimeout(tw.t); running.delete(tw); tweens.delete(tw); };
  tw.finish = () => { if (tw.done) return; stop(); upd(1); onFinish && onFinish(); };
  tw.cancel = () => { if (tw.done) return; stop(); onCancel && onCancel(); };
  running.add(tw); tweens.add(tw); upd(0);
  tw.t = setTimeout(() => {
    const t0 = performance.now();
    const step = now => {
      if (tw.done) return;
      const p = Math.min(1, (now - t0) / Math.max(1, dur));
      upd(p);
      if (p < 1) tw.raf = requestAnimationFrame(step); else tw.finish();
    };
    tw.raf = requestAnimationFrame(step);
  }, Math.max(0, delay));
  return tw;
}
function finishAll() {
  for (let i = 0; i < 6 && (timers.size || running.size); i++) {
    const ts = [...timers]; timers.clear();
    ts.forEach(t => { clearTimeout(t.id); if (t.flush) t.fn(); });
    [...running].forEach(a => { try { a.finish(); } catch (e) { try { a.cancel(); } catch (_) { /* 무시 */ } } });
    running.clear();
  }
}
const isCssAnim = a => ('animationName' in a) || ('transitionProperty' in a);

/* 런타임으로 넣은 것(글자 나누기, 효과 요소, 상태 클래스)을 원래대로 */
const RUNTIME_CLASSES = ['hz-pre', 'hz-gone', 'hz-struck', 'hz-fx-color', 'hz-fx-rel', 'hz-fx-host', 'hz-flipped', 'hz-correct', 'hz-wrong', 'hz-zoomed',
  'hz-typing', 'hz-locked', 'hz-ac-pick', 'hz-dimmed', 'hz-pick-dim', 'hz-picked', 'hz-roll-on', 'hz-mtop', 'hz-mflick'];
function unwrapIn(r) {
  const wraps = $$('[data-hz-wrap]', r).reverse();
  const parents = new Set();
  wraps.forEach(w => { const p = w.parentNode; if (!p) return; while (w.firstChild) p.insertBefore(w.firstChild, w); p.removeChild(w); parents.add(p); });
  parents.forEach(p => p.normalize && p.normalize());
  $$('[data-hz-split]', r).forEach(e => e.removeAttribute('data-hz-split'));
  if (r.removeAttribute) r.removeAttribute('data-hz-split');
}
function numText(el) {
  const w = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (/\d/.test(w.currentNode.nodeValue)) return w.currentNode;
  return null;
}
function restoreCounts(r) {
  const list = $$('[data-hz-text]', r);
  if (r.hasAttribute && r.hasAttribute('data-hz-text')) list.push(r);
  list.forEach(el => { const tn = numText(el); if (tn) tn.nodeValue = el.getAttribute('data-hz-text'); el.removeAttribute('data-hz-text'); });
}
function cleanEl(el, keepAnims = false) {
  if (!keepAnims) el.getAnimations({ subtree: true }).forEach(a => { if (!isCssAnim(a)) a.cancel(); });
  [...tweens].forEach(t => { if (el.contains(t.el)) t.cancel(); });
  $$('[data-hz-runtime]', el).forEach(n => n.remove());
  unwrapIn(el); restoreCounts(el);
  el.classList.remove(...RUNTIME_CLASSES);
  $$('.' + RUNTIME_CLASSES.join(',.'), el).forEach(n => n.classList.remove(...RUNTIME_CLASSES));
  const c = circleOf.get(el); if (c) { c.remove(); circleOf.delete(el); }
  decorateIn(el); // 수업 위젯·그림 자리표시·영상 안내는 쉬는 상태에서도 보여야 한다
}
function ensureHost(el) {
  if (getComputedStyle(el).position === 'static') el.classList.add('hz-fx-rel');
  el.classList.add('hz-fx-host');
}

/* 글자를 단어·글자 단위로 나눈다 (끝나면 unwrapIn으로 원상복구) */
function splitText(el, mode) {
  const out = [];
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: n => (n.nodeValue.trim() && !n.parentElement.closest('[data-hz-runtime],svg,script,style')) ? 1 : 3
  });
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(n => {
    const frag = doc.createDocumentFragment();
    n.nodeValue.split(/(\s+)/).forEach(part => {
      if (!part) return;
      if (/^\s+$/.test(part)) { frag.appendChild(doc.createTextNode(part)); return; }
      const w = h('span', { class: 'hz-w', 'data-hz-wrap': '' });
      if (mode === 'w') { w.textContent = part; out.push(w); }
      else [...part].forEach(ch => { const c = h('span', { class: 'hz-c', 'data-hz-wrap': '' }, ch); w.appendChild(c); out.push(c); });
      frag.appendChild(w);
    });
    n.parentNode.replaceChild(frag, n);
  });
  el.setAttribute('data-hz-split', '');
  return out;
}

/* 줄 단위 글자 영역 (형광펜·밑줄·취소선 위치 계산) */
function lineRects(el) {
  const lines = [];
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.nodeValue.trim() && !n.parentElement.closest('[data-hz-runtime]')) ? 1 : 3 });
  const range = doc.createRange();
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      const l = lines.find(L => Math.abs(L.top - r.top) < r.height * 0.5);
      if (l) { l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); l.top = Math.min(l.top, r.top); l.bottom = Math.max(l.bottom, r.bottom); }
      else lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
  }
  // 기준점은 절대 위치 자식의 실제 원점으로 잰다. 줄이 바뀐 인라인 요소(<b> 등)는 첫 줄 조각이 원점이라
  // 감싸는 상자의 왼쪽과 다르다 (v3.9: 두 줄에 걸친 형광펜·밑줄·취소선이 오른쪽으로 밀리던 문제)
  const probe = h('span', { 'data-hz-runtime': '' });
  Object.assign(probe.style, { position: 'absolute', left: '0px', top: '0px', width: '0px', height: '0px' });
  el.appendChild(probe);
  const o = probe.getBoundingClientRect();
  probe.remove();
  return lines.map(l => ({ x: (l.left - o.left) / scale, y: (l.top - o.top) / scale, w: (l.right - l.left) / scale, h: (l.bottom - l.top) / scale }));
}

/* ------------------------------------------------------------------ */
/* 모션 라이브러리 (docs/PRINCIPLES.md §4.3과 같아야 한다)             */
/* ------------------------------------------------------------------ */
const LIB = {
  transition: ['fade', 'slide', 'push', 'cover', 'zoom', 'flip', 'wipe', 'circle', 'morph', 'none'],
  anim: ['fade', 'fade-up', 'fade-down', 'fade-left', 'fade-right', 'slide-left', 'slide-right', 'scale-in', 'pop', 'drop', 'flip-in', 'rotate-in', 'blur-in', 'wipe', 'split-words', 'split-chars', 'typewriter', 'stagger', 'count-up', 'bar-grow', 'draw', 'progress-ring', 'connect', 'flow', 'montage'],
  emphasis: ['pulse', 'shake', 'wiggle', 'bounce', 'glow', 'highlight', 'underline', 'circle', 'color-shift', 'spotlight', 'zoom-focus', 'pick'],
  exit: ['fade-out', 'scale-out', 'slide-out-left', 'slide-out-right', 'drop-out', 'strike', 'dim'],
  ambient: ['float', 'drift', 'gradient', 'particles', 'sparkle'],
  interact: ['flip', 'reveal', 'quiz', 'zoom', 'hotspot', 'gallery'],
  celebrate: ['confetti', 'stars'],
  widget: ['chapter', 'chat', 'autocomplete', 'unlock', 'scene']
};
const LABEL = {
  fade: '서서히', slide: '옆으로', push: '밀어내기', cover: '덮기', zoom: '확대', flip: '뒤집기', wipe: '쓸어내기', circle: '원형', morph: '모프', none: '없음',
  'fade-up': '아래에서 위로', 'fade-down': '위에서 아래로', 'fade-left': '오른쪽에서 왼쪽으로', 'fade-right': '왼쪽에서 오른쪽으로',
  'slide-left': '오른쪽에서 밀려 들어옴', 'slide-right': '왼쪽에서 밀려 들어옴', 'scale-in': '커지며', pop: '톡 튀어나옴', drop: '떨어져 튐',
  'flip-in': '돌며 나타남', 'rotate-in': '회전하며', 'blur-in': '흐릿 → 선명', 'split-words': '단어씩', 'split-chars': '글자씩', typewriter: '타자기',
  stagger: '자식 차례로', 'count-up': '숫자 올라가기', 'bar-grow': '막대 자라기', draw: '선 그리기', 'progress-ring': '원형 진행', connect: '선 잇기', flow: '흐름',
  pulse: '두근', shake: '흔들기', wiggle: '꿈틀', bounce: '통통', glow: '빛나기', highlight: '형광펜', underline: '밑줄', 'color-shift': '강조색으로', spotlight: '스포트라이트', 'zoom-focus': '확대해서 보기',
  'fade-out': '서서히 사라짐', 'scale-out': '작아지며', 'slide-out-left': '왼쪽으로 나감', 'slide-out-right': '오른쪽으로 나감', 'drop-out': '떨어지며', strike: '취소선',
  float: '둥실둥실', drift: '떠다니는 도형', gradient: '흐르는 배경색', particles: '입자', sparkle: '반짝임',
  reveal: '가리개', quiz: '퀴즈', hotspot: '핫스팟', confetti: '색종이', stars: '별',
  dim: '흐려지며 남음', pick: '하나 고르기', montage: '사진 몽타주', gallery: '사진 카드 덱'
};
const lbl = n => (LABEL[n] ? `${LABEL[n]} (${n})` : n);

const ENTER = {
  fade: [{ opacity: 0 }, { opacity: 1 }],
  'fade-up': [{ opacity: 0, transform: 'translateY(48px)' }, { opacity: 1, transform: 'none' }],
  'fade-down': [{ opacity: 0, transform: 'translateY(-48px)' }, { opacity: 1, transform: 'none' }],
  'fade-left': [{ opacity: 0, transform: 'translateX(60px)' }, { opacity: 1, transform: 'none' }],
  'fade-right': [{ opacity: 0, transform: 'translateX(-60px)' }, { opacity: 1, transform: 'none' }],
  'slide-left': [{ opacity: 0, transform: 'translateX(340px)' }, { opacity: 1, transform: 'none' }],
  'slide-right': [{ opacity: 0, transform: 'translateX(-340px)' }, { opacity: 1, transform: 'none' }],
  'scale-in': [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }],
  pop: [{ opacity: 0, transform: 'scale(.35)' }, { opacity: 1, transform: 'scale(1)' }],
  drop: [
    { opacity: 0, transform: 'translateY(-170px)', easing: 'cubic-bezier(.5,0,1,.5)' },
    { opacity: 1, transform: 'translateY(0)', offset: .5, easing: 'cubic-bezier(0,.5,.5,1)' },
    { transform: 'translateY(-38px)', offset: .7, easing: 'cubic-bezier(.5,0,1,.5)' },
    { transform: 'translateY(0)', offset: .85, easing: 'cubic-bezier(0,.5,.5,1)' },
    { transform: 'translateY(-10px)', offset: .93, easing: 'cubic-bezier(.5,0,1,.5)' },
    { opacity: 1, transform: 'none' }],
  'flip-in': [{ opacity: 0, transform: 'perspective(1400px) rotateY(-85deg)' }, { opacity: 1, transform: 'perspective(1400px) rotateY(0deg)' }],
  'rotate-in': [{ opacity: 0, transform: 'rotate(-160deg) scale(.5)' }, { opacity: 1, transform: 'none' }],
  'blur-in': [{ opacity: 0, filter: 'blur(18px)', transform: 'scale(1.06)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }],
  wipe: [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }]
};
const EASE_OF = { pop: EASE_BACK, drop: 'linear', wipe: EASE_IO, 'rotate-in': EASE_BACK };
const DUR = { montage: 2600, 'hz-chat': 520, pop: 620, drop: 950, 'flip-in': 820, 'blur-in': 900, wipe: 900, 'split-words': 620, 'split-chars': 520, 'count-up': 1600, 'bar-grow': 950, draw: 1300, 'progress-ring': 1500, connect: 900, flow: 700, 'rotate-in': 800 };

const CUSTOM = {
  stagger(el, delay) {
    const kids = [...el.children].filter(c => c.dataset.step == null && !c.hasAttribute('data-hz-runtime'));
    const gap = T(num(el.dataset.gap, 110));
    let end = delay;
    kids.forEach((c, i) => {
      const nm = c.dataset.anim && c.dataset.anim !== 'stagger' ? c.dataset.anim : 'fade-up';
      end = Math.max(end, enter(c, nm, delay + i * gap));
    });
    return end;
  },
  'split-words': (el, delay, dur) => splitAnim(el, delay, dur, 'w'),
  'split-chars': (el, delay, dur) => splitAnim(el, delay, dur, 'c'),
  typewriter(el, delay) {
    const chars = splitText(el, 'c');
    const n = chars.length;
    if (!n) return delay;
    const sp = T(num(el.dataset.speed, 42));
    chars.forEach((c, i) => anim(c, [{ opacity: 0 }, { opacity: 1 }], { duration: 1, delay: delay + i * sp, fill: 'backwards', easing: 'steps(1, end)' }));
    const caret = h('span', { class: 'hz-caret', 'data-hz-runtime': '' });
    chars[0].before(caret);
    tween(el, delay, n * sp, p => { const i = Math.min(n, Math.round(p * n)); const ref = chars[i - 1]; if (ref) ref.after(caret); });
    return delay + n * sp;
  },
  'count-up'(el, delay, dur) {
    const tn = numText(el);
    if (!tn) return CUSTOM.fallback(el, delay, dur);
    const orig = tn.nodeValue;
    const m = orig.match(/-?\d[\d,]*(\.\d+)?/);
    const target = el.dataset.to != null ? num(el.dataset.to) : num(m[0].replace(/,/g, ''));
    const decimals = el.dataset.to != null ? ((el.dataset.to.split('.')[1] || '').length) : ((m[1] || '').length ? m[1].length - 1 : 0);
    const comma = m[0].includes(',') || target >= 10000;
    const pre = orig.slice(0, m.index), post = orig.slice(m.index + m[0].length);
    const fmt = v => pre + (comma ? v.toLocaleString('ko-KR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : v.toFixed(decimals)) + post;
    el.setAttribute('data-hz-text', orig);
    anim(el, ENTER['fade-up'], { duration: T(450), delay, easing: EASE, fill: 'backwards' });
    tween(el, delay, dur, p => { tn.nodeValue = fmt(target * (1 - Math.pow(1 - p, 3))); },
      () => { if (el.dataset.to == null) tn.nodeValue = orig; },
      () => { tn.nodeValue = orig; el.removeAttribute('data-hz-text'); });
    return delay + dur;
  },
  'bar-grow'(el, delay, dur) {
    const vertical = el.dataset.axis ? el.dataset.axis === 'y' : el.offsetHeight > el.offsetWidth;
    const k = vertical
      ? [{ transform: 'scaleY(0)', transformOrigin: '50% 100%' }, { transform: 'scaleY(1)', transformOrigin: '50% 100%' }]
      : [{ transform: 'scaleX(0)', transformOrigin: '0% 50%' }, { transform: 'scaleX(1)', transformOrigin: '0% 50%' }];
    anim(el, k, { duration: dur, delay, easing: EASE, fill: 'backwards' });
    return delay + dur;
  },
  draw: (el, delay, dur) => drawShapes(el, delay, dur, {}),
  connect: (el, delay, dur) => drawShapes(el, delay, dur, { ease: EASE_IO }),
  'progress-ring'(el, delay, dur) {
    const end = drawShapes(el, delay, dur, { ring: true });
    $$('[data-to]', el).forEach(n => CUSTOM['count-up'](n, delay, dur));
    return end;
  },
  flow(el, delay, dur) {
    anim(el, ENTER.fade, { duration: dur, delay, easing: EASE, fill: 'backwards' });
    svgShapes(el).forEach(sh => {
      const cs = getComputedStyle(sh);
      if (cs.stroke === 'none') return;
      const da = cs.strokeDasharray !== 'none' ? cs.strokeDasharray : '10 14';
      const len = da.split(/[\s,]+/).reduce((s, v) => s + num(v), 0) || 24;
      anim(sh, [{ strokeDasharray: da, strokeDashoffset: 0 }, { strokeDasharray: da, strokeDashoffset: -len * 2 }],
        { duration: 1100, delay, iterations: Infinity, easing: 'linear' });
    });
    return delay + dur;
  },
  // 사진 몽타주 (§4.3, v3.7): 덱의 사진이 영화 인트로처럼 빠르게 지나가고 글자 속에도 비친 뒤, 글자가 번쩍이며 남는다
  montage(el, delay, dur) {
    const L = montagePhotos();
    if (L.length < 3) return CUSTOM.fallback(el, delay, dur);
    const slide = el.closest('.slide');
    const img = h('img', { alt: '' }), layer = h('div', { class: 'hz-montage', 'data-hz-runtime': '' }, img);
    slide.appendChild(layer);
    el.classList.add('hz-mtop', 'hz-mflick');
    anim(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: T(260), delay, fill: 'backwards' });
    anim(el, ENTER.fade, { duration: T(300), delay, fill: 'backwards' });
    const n = 9, slow = Math.max(160, dur * 0.15), fast = Math.max(110, dur * 0.09), order = shuffled(L);
    let at = delay;
    for (let j = 0; j < n; j++) {
      const d = slow - (slow - fast) * j / (n - 1), src = order[j % order.length], dir = j % 2 ? 1 : -1;
      later(at, () => {
        img.src = src; el.style.setProperty('--hz-mimg', `url("${src}")`);
        anim(img, [{ transform: `perspective(1600px) rotateY(${dir * 9}deg) scale(1.18)`, filter: 'brightness(1.45)' }, { transform: 'perspective(1600px) rotateY(0deg) scale(1.03)', filter: 'brightness(1)' }], { duration: d + 80, easing: EASE });
      });
      at += d;
    }
    later(at, () => {
      el.classList.remove('hz-mflick'); el.style.removeProperty('--hz-mimg');
      const rm = () => { layer.remove(); el.classList.remove('hz-mtop'); };
      const a = anim(layer, [{ opacity: 1 }, { opacity: 0 }], { duration: T(420), fill: 'forwards' });
      if (a) a.finished.then(rm, rm); else rm();
      anim(el, [{ filter: 'brightness(2.4)' }, { filter: 'brightness(1)' }], { duration: T(760), easing: EASE });
    });
    return at + T(760);
  },
  fallback(el, delay, dur) { anim(el, ENTER.fade, { duration: dur, delay, easing: EASE, fill: 'backwards' }); return delay + dur; },
  // 아래 둘은 위젯 전용(덱에서 data-anim으로 쓰는 이름이 아니다)
  'hz-chat'(el, delay, dur) {
    const o = el.dataset.from === 'ai' ? '0% 100%' : '100% 100%';
    anim(el, [{ opacity: 0, transform: 'translateY(26px) scale(.8)', transformOrigin: o }, { opacity: 1, transform: 'none', transformOrigin: o }],
      { duration: dur, delay, easing: EASE_BACK, fill: 'backwards' });
    return delay + dur;
  },
  'hz-chapter': (el, delay) => chapterFx(el, delay)
};
const shuffled = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// 몽타주에 쓸 덱의 사진 (그림 자리표시·SVG 그림은 뺀다)
function montagePhotos() {
  const set = new Set();
  $$('#deck > .slide img').forEach(i => {
    if (i.closest('[data-hz-runtime],template')) return;
    const s = i.currentSrc || i.getAttribute('src');
    if (s && !isPhSrc(s) && i.naturalWidth > 1 && !/^data:image\/svg|\.svg(\?|#|$)/i.test(s)) set.add(s);
  });
  return [...set];
}

/* 굴러가는 낱말 (§4.2, v3.7): data-roll="?|지식|AI|연대". 낱말이 슬롯머신처럼 굴러 바뀐다.
   ~로 시작하는 낱말은 굴러가는 동안에만 스쳐 지나간다. 상자 안 원래 글자(저장·썸네일·인쇄에 보이는 모습)는 마지막 낱말로 쓴다 */
const rollWords = el => (el.dataset.roll || '').split('|').map(w => w.trim()).filter(Boolean);
const rollStops = el => rollWords(el).filter(w => !w.startsWith('~'));
function rollSteps(el) {
  if (el.dataset.roll == null) return [];
  const n = Math.max(0, rollStops(el).length - 1);
  const out = (el.dataset.rollStep || '').split(/[\s,]+/).map(parseFloat).filter(v => !isNaN(v)).slice(0, n);
  if (!out.length) return [];
  while (out.length < n) out.push(out[out.length - 1] + 1);
  return out;
}
function rollInit(el) {
  const o = el.__hzRoll;
  if (o && el.contains(o.box)) return o;
  // 원래 글자는 data-hz-wrap으로 감싸 숨긴다(정리하면 그대로 돌아온다)
  const wrap = h('span', { class: 'hz-roll-orig', 'data-hz-wrap': '' });
  while (el.firstChild) wrap.appendChild(el.firstChild);
  const reel = h('span', { class: 'hz-reel' }), meas = h('span', { class: 'hz-roll-m' });
  const box = h('span', { class: 'hz-roll-box', 'data-hz-runtime': '' }, reel, meas);
  el.append(wrap, box); el.classList.add('hz-roll-on');
  const cs = getComputedStyle(el);
  let lh = parseFloat(cs.lineHeight); if (isNaN(lh)) lh = num(cs.fontSize, 16) * 1.25;
  box.style.setProperty('--hz-lh', lh + 'px');
  return (el.__hzRoll = { box, reel, meas, lh, i: -1 });
}
function rollW(r, w) { r.meas.textContent = w; return Math.ceil(r.meas.offsetWidth); }
function rollShow(r, w) { r.reel.innerHTML = ''; r.reel.appendChild(h('span', { class: 'hz-rw' }, w)); }
function rollSet(el, i, animate) {
  const stops = rollStops(el);
  if (!stops.length) return 0;
  i = clamp(i, 0, stops.length - 1);
  const r = rollInit(el), from = r.i, st = strength();
  r.reel.getAnimations().forEach(a => a.cancel()); r.box.getAnimations().forEach(a => a.cancel());
  r.i = i;
  const wTo = rollW(r, stops[i]);
  if (!animate || from < 0 || from === i || st === 'off' || st === 'calm') { rollShow(r, stops[i]); r.box.style.width = wTo ? wTo + 'px' : ''; return 0; } // 숨은 슬라이드에서는 폭을 잴 수 없으니 글자 폭을 따른다 (v3.9)
  // 스쳐 지나갈 낱말: 두 멈춤 사이의 ~낱말, 없으면 다른 멈춤 낱말(최대 3개)
  const words = rollWords(el), a = words.indexOf(stops[from]), b = words.indexOf(stops[i]);
  let via = words.slice(Math.min(a, b) + 1, Math.max(a, b)).filter(w => w.startsWith('~')).map(w => w.slice(1));
  if (a > b) via.reverse();
  if (!via.length) via = stops.filter((w, k) => k !== from && k !== i).slice(0, 3);
  const seq = [stops[from], ...via, stops[i]];
  r.reel.innerHTML = '';
  seq.forEach((w, k) => r.reel.appendChild(h('span', { class: 'hz-rw' + (k && k < seq.length - 1 ? ' hz-rw-via' : '') }, w)));
  const dist = (seq.length - 1) * r.lh, dur = T(num(el.dataset.duration, 900 + seq.length * 120));
  const wFrom = rollW(r, stops[from]);
  r.box.style.width = wTo + 'px';
  const an = anim(r.reel, [{ transform: 'translateY(0px)', filter: 'blur(0px)' }, { filter: 'blur(5px)', offset: .35 },
    { transform: `translateY(${-dist - r.lh * 0.14}px)`, filter: 'blur(0px)', offset: .82 }, { transform: `translateY(${-dist}px)`, filter: 'blur(0px)' }],
  { duration: dur, easing: 'cubic-bezier(.55,.05,.25,1)', fill: 'forwards' });
  if (an) an.finished.then(() => { if (r.i === i) rollShow(r, stops[i]); an.cancel(); }, () => {});
  else rollShow(r, stops[i]);
  anim(r.box, [{ width: wFrom + 'px' }, { width: wTo + 'px' }], { duration: dur * 0.8, delay: dur * 0.15, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' });
  return dur;
}

function splitAnim(el, delay, dur, mode) {
  const parts = splitText(el, mode);
  const n = parts.length;
  if (!n) return CUSTOM.fallback(el, delay, dur);
  const gap = Math.min(mode === 'w' ? 95 : 42, 1500 / n);
  const k = mode === 'w'
    ? [{ opacity: 0, transform: 'translateY(.5em)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }]
    : [{ opacity: 0, transform: 'translateY(.35em) scale(.3)' }, { opacity: 1, transform: 'none' }];
  parts.forEach((p, i) => anim(p, k, { duration: dur, delay: delay + i * gap, easing: mode === 'w' ? EASE : EASE_BACK, fill: 'backwards' }));
  return delay + (n - 1) * gap + dur;
}
const svgShapes = el => (el.matches('path,line,polyline,polygon,circle,ellipse,rect') ? [el] : $$('path,line,polyline,polygon,circle,ellipse,rect', el)).filter(s => s.closest('svg'));
function drawShapes(el, delay, dur, o) {
  const shapes = svgShapes(el);
  if (!shapes.length) return CUSTOM.fallback(el, delay, dur);
  let end = delay;
  shapes.forEach((sh, i) => {
    const cs = getComputedStyle(sh);
    const sd = delay + i * Math.min(dur * 0.25, 220);
    if (!cs.stroke || cs.stroke === 'none') {
      anim(sh, [{ opacity: 0 }, { opacity: 1 }], { duration: T(320), delay: sd + dur * 0.7, fill: 'backwards' });
      end = Math.max(end, sd + dur * 0.7 + T(320));
      return;
    }
    let L = 1000;
    const pl = sh.getAttribute('pathLength');
    try { L = pl ? num(pl, 100) : sh.getTotalLength(); } catch (e) { /* 길이를 모름 */ }
    const authored = cs.strokeDasharray && cs.strokeDasharray !== 'none';
    if (authored && o.ring) {
      anim(sh, [{ strokeDashoffset: L }, { strokeDashoffset: num(cs.strokeDashoffset) }], { duration: dur, delay: sd, easing: EASE, fill: 'backwards' });
    } else if (authored) {
      anim(sh, [{ opacity: 0 }, { opacity: 1 }], { duration: dur * 0.6, delay: sd, fill: 'backwards' });
    } else {
      anim(sh, [{ strokeDasharray: `${L} ${L}`, strokeDashoffset: L }, { strokeDasharray: `${L} ${L}`, strokeDashoffset: 0 }],
        { duration: dur, delay: sd, easing: o.ease || 'cubic-bezier(.45,.05,.25,1)', fill: 'backwards' });
    }
    end = Math.max(end, sd + dur);
  });
  $$('text', el).forEach(t => anim(t, [{ opacity: 0 }, { opacity: 1 }], { duration: T(400), delay: delay + dur * 0.6, fill: 'backwards' }));
  return end;
}

/* 등장 */
function enter(el, name, extra = 0) {
  const chat = isChatBubble(el);
  name = name || el.dataset.anim || (chat ? 'hz-chat' : isChapter(el) ? 'hz-chapter' : 'fade');
  const st = strength();
  const delay = T(num(el.dataset.delay)) + extra;
  const dur = T(num(el.dataset.duration, DUR[name] || 700));
  el.classList.remove('hz-pre');
  let end = delay;
  const sp = enterSpecial(el, delay, st);
  if (sp != null) end = sp;
  else if (wOf(el) && !el.dataset.anim) end = wPlay(el, delay, st);
  else {
    if (st === 'off') {
      if (name === 'stagger') [...el.children].forEach(c => c.classList.remove('hz-pre'));
    } else if (st === 'calm') {
      if (name === 'stagger') [...el.children].forEach(c => c.classList.remove('hz-pre'));
      anim(el, ENTER.fade, { duration: dur * 0.6, delay, easing: EASE, fill: 'backwards' });
      end = delay + dur * 0.6;
    } else if (CUSTOM[name]) end = CUSTOM[name](el, delay, dur);
    else {
      anim(el, ENTER[name] || ENTER.fade, { duration: dur, delay, easing: EASE_OF[name] || EASE, fill: 'backwards' });
      end = delay + dur;
    }
    if (wOf(el)) end = Math.max(end, wPlay(el, end, st));
  }
  if (chat && el.dataset.from === 'ai' && (st === 'rich' || st === 'default')) end = Math.max(end, chatTyping(el, delay + T(120)));
  if (el.dataset.emphasis && el.dataset.emphasisStep == null) later(end + 60, () => emphasize(el));
  // 안쪽 요소의 강조(단계 없음)는 이 요소가 나타난 직후에
  $$('[data-emphasis]', el).forEach(d => {
    if (d.dataset.emphasisStep == null && !isEntrance(d) && entranceAncestor(d) === el) later(end + 60, () => emphasize(d));
  });
  return end;
}
function entranceAncestor(el) {
  for (let p = el.parentElement; p && !p.classList.contains('slide'); p = p.parentElement) if (isEntrance(p)) return p;
  return null;
}

/* 강조 */
const EMPH = {
  pulse: { k: [{ transform: 'none' }, { transform: 'scale(1.12)' }, { transform: 'none' }], d: 650, it: 2, add: true },
  shake: { k: [{ transform: 'none' }, { transform: 'translateX(-16px)' }, { transform: 'translateX(14px)' }, { transform: 'translateX(-10px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-4px)' }, { transform: 'none' }], d: 650, add: true },
  wiggle: { k: [{ transform: 'none' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(3deg)' }, { transform: 'none' }], d: 800, add: true },
  bounce: { k: [{ transform: 'none' }, { transform: 'translateY(-34px)', offset: .3 }, { transform: 'none', offset: .55 }, { transform: 'translateY(-14px)', offset: .75 }, { transform: 'none' }], d: 900, add: true },
  glow: { k: () => [{ filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))' }, { filter: `drop-shadow(0 0 26px ${accent()})` }, { filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))' }], d: 1100, it: 2 }
};
const circleOf = new WeakMap();
let spot = null;
function emphasize(el, name = el.dataset.emphasis, instant = false) {
  if (!name || !el.isConnected) return 0;
  const st = strength();
  const still = instant || st === 'off' || st === 'calm';
  switch (name) {
    case 'highlight': case 'underline': return lineFx(el, name === 'highlight' ? 'hl' : 'ul', still);
    case 'circle': return circleFx(el, still);
    case 'color-shift': {
      const prev = getComputedStyle(el).color;
      el.classList.add('hz-fx-color');
      if (!still) anim(el, [{ color: prev }, { color: accent() }], { duration: T(600), easing: EASE });
      return T(600);
    }
    case 'spotlight': if (instant) return 0; showSpot(el, still); return T(450);
    case 'pick': { // 하나 고르기 (§4.3, v3.7): 같은 묶음의 나머지는 흐려지고 고른 것만 강조색으로
      const sibs = pickSibs(el);
      el.classList.add('hz-picked'); sibs.forEach(s => s.classList.add('hz-pick-dim'));
      if (!still) {
        sibs.forEach(s => anim(s, [{ opacity: 1 }, { opacity: 0.3 }], { duration: T(500), easing: EASE }));
        anim(el, [{ transform: 'none' }, { transform: 'scale(1.03)' }, { transform: 'none' }], { duration: T(500), easing: EASE, composite: 'add' });
      }
      return T(500);
    }
    case 'zoom-focus': {
      if (still) return 0;
      const slide = el.closest('.slide'), r = stageRect(el);
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, k = clamp(Math.min(1500 / r.w, 800 / r.h), 1.15, 1.8);
      anim(slide, [{ transformOrigin: `${cx}px ${cy}px`, transform: 'scale(1)' }, { transformOrigin: `${cx}px ${cy}px`, transform: `scale(${k})`, offset: .3 },
        { transformOrigin: `${cx}px ${cy}px`, transform: `scale(${k})`, offset: .72 }, { transformOrigin: `${cx}px ${cy}px`, transform: 'scale(1)' }],
      { duration: T(2600), easing: EASE_IO });
      return T(2600);
    }
    default: {
      if (still) return 0;
      const e = EMPH[name];
      if (!e) return 0;
      anim(el, typeof e.k === 'function' ? e.k() : e.k, { duration: T(e.d), iterations: e.it || 1, easing: 'ease-in-out', composite: e.add ? 'add' : 'replace' });
      return T(e.d) * (e.it || 1);
    }
  }
}
function lineFx(el, kind, still) {
  ensureHost(el);
  const rects = lineRects(el);
  rects.forEach((r, i) => {
    const s = h('span', { class: kind === 'hl' ? 'hz-fx-hl' : 'hz-fx-ul', 'data-hz-runtime': '' });
    if (kind === 'hl') Object.assign(s.style, { left: r.x - 6 + 'px', top: r.y + r.h * 0.1 + 'px', width: r.w + 12 + 'px', height: r.h * 0.84 + 'px' });
    else { const th = Math.max(5, r.h * 0.09); Object.assign(s.style, { left: r.x + 'px', top: r.y + r.h - th * 0.6 + 'px', width: r.w + 'px', height: th + 'px' }); }
    el.appendChild(s);
    if (!still) anim(s, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: T(560), delay: i * T(260), easing: EASE_IO, fill: 'backwards' });
  });
  return T(560) + rects.length * T(260);
}
function circleFx(el, still) {
  const old = circleOf.get(el); if (old) old.remove();
  const r = stageRect(el), pad = 26;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rx = r.w / 2 + pad, ry = r.h / 2 + pad * 0.85;
  const pts = [];
  const a0 = -2.3;
  for (let i = 0; i <= 64; i++) {
    const a = a0 + (Math.PI * 2 + 0.45) * (i / 64);
    const k = 1 + 0.035 * Math.sin(a * 3) + (i / 64) * 0.06;
    pts.push(`${(cx + Math.cos(a) * rx * k).toFixed(1)} ${(cy + Math.sin(a) * ry * k).toFixed(1)}`);
  }
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'hz-fx-circle');
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.style.left = '0px'; svg.style.top = '0px';
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M' + pts.join(' L'));
  svg.appendChild(path); fxLayer.appendChild(svg); circleOf.set(el, svg);
  if (!still) { const L = path.getTotalLength(); anim(path, [{ strokeDasharray: `${L} ${L}`, strokeDashoffset: L }, { strokeDasharray: `${L} ${L}`, strokeDashoffset: 0 }], { duration: T(800), easing: EASE_IO }); }
  return T(800);
}
function showSpot(el, still) {
  clearSpot();
  const r = stageRect(el), pad = 22;
  spot = h('div', { class: 'hz-spotlight' });
  Object.assign(spot.style, { left: r.x - pad + 'px', top: r.y - pad + 'px', width: r.w + pad * 2 + 'px', height: r.h + pad * 2 + 'px' });
  fxLayer.appendChild(spot);
  if (!still) anim(spot, [{ opacity: 0 }, { opacity: 1 }], { duration: T(450), easing: EASE });
}
function clearSpot() { if (spot) { spot.remove(); spot = null; } }
const pickSibs = el => (el.parentElement ? [...el.parentElement.children] : []).filter(c => c !== el && !c.hasAttribute('data-hz-runtime') && !c.classList.contains('notes') && !/^(TEMPLATE|SCRIPT|STYLE)$/.test(c.tagName));
function removeEmphasis(el) {
  if (el.classList.contains('hz-picked')) { el.classList.remove('hz-picked'); pickSibs(el).forEach(s => s.classList.remove('hz-pick-dim')); }
  $$(':scope > .hz-fx-hl, :scope > .hz-fx-ul', el).forEach(n => n.remove());
  el.classList.remove('hz-fx-color');
  const c = circleOf.get(el); if (c) { c.remove(); circleOf.delete(el); }
}

/* 퇴장 */
const EXIT = {
  'fade-out': [{ opacity: 1 }, { opacity: 0 }],
  'scale-out': [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.6)' }],
  'slide-out-left': [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-340px)' }],
  'slide-out-right': [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(340px)' }],
  'drop-out': [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(240px) rotate(10deg)' }]
};
function exitEl(el, name = el.dataset.exit, instant = false) {
  const st = strength();
  const still = instant || st === 'off';
  if (name === 'strike') {
    ensureHost(el);
    const rects = lineRects(el);
    rects.forEach((r, i) => {
      const th = Math.max(4, r.h * 0.07);
      const s = h('span', { class: 'hz-fx-strike', 'data-hz-runtime': '' });
      Object.assign(s.style, { left: r.x - 4 + 'px', top: r.y + r.h * 0.52 - th / 2 + 'px', width: r.w + 8 + 'px', height: th + 'px' });
      el.appendChild(s);
      if (!still) anim(s, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: T(420), delay: i * T(180), easing: EASE_IO, fill: 'backwards' });
    });
    if (still) el.classList.add('hz-struck');
    else later(T(420) + rects.length * T(180), () => el.classList.add('hz-struck'));
    return T(800);
  }
  if (name === 'dim') { // 흐려지며 남음 (§4.3, v3.7)
    if (still || st === 'calm') { el.classList.add('hz-dimmed'); return 0; }
    const a = anim(el, [{ opacity: 1 }, { opacity: 0.3 }], { duration: T(520), easing: EASE, fill: 'forwards' });
    if (a) a.finished.then(() => { el.classList.add('hz-dimmed'); a.cancel(); }, () => {}); else el.classList.add('hz-dimmed');
    return T(520);
  }
  if (still) { el.classList.add('hz-gone'); return 0; }
  const k = st === 'calm' ? EXIT['fade-out'] : (EXIT[name] || EXIT['fade-out']);
  const d = T(st === 'calm' ? 320 : 520);
  const a = anim(el, k, { duration: d, easing: name === 'drop-out' ? 'cubic-bezier(.5,0,.75,0)' : EASE, fill: 'forwards' });
  if (a) a.finished.then(() => { el.classList.add('hz-gone'); a.cancel(); }, () => {});
  else el.classList.add('hz-gone');
  return d;
}

/* ------------------------------------------------------------------ */
/* 슬라이드 전환                                                       */
/* ------------------------------------------------------------------ */
function boxesOf(slide) { return [...slide.children].filter(c => !c.classList.contains('notes') && !c.hasAttribute('data-hz-runtime') && c.tagName !== 'TEMPLATE' && c.tagName !== 'SCRIPT' && c.tagName !== 'STYLE'); }
function transit(from, to, type, dir, onDone) {
  return new Promise(res => {
    let finished = false;
    const resolve = () => { if (finished) return; finished = true; running.delete(tracker); if (onDone) onDone(); res(); };
    const tracker = { finish: () => end(), cancel: () => end() };
    const st = strength();
    const t = st === 'off' ? 'none' : (st === 'calm' && type !== 'none') ? 'fade' : (LIB.transition.includes(type) ? type : 'fade');
    to.classList.add('hz-active', 'hz-top');
    if (!from || from === to || t === 'none') {
      if (from && from !== to) from.classList.remove('hz-active');
      to.classList.remove('hz-top');
      resolve(); return;
    }
    from.classList.remove('hz-active'); from.classList.add('hz-leaving');
    const d = T({ flip: 820, circle: 820, wipe: 760, morph: 820, cover: 700, push: 680 }[t] || 600) * (st === 'calm' ? 0.6 : 1);
    const A = [];
    const go = (el, k, o = {}) => { const a = anim(el, k, Object.assign({ duration: d, easing: EASE, fill: 'both' }, o)); if (a) A.push(a); };
    const fwd = dir > 0;
    switch (t) {
      case 'fade':
        go(to, [{ opacity: 0 }, { opacity: 1 }]); go(from, [{ opacity: 1 }, { opacity: 0 }]); break;
      case 'slide':
        go(to, [{ opacity: 0, transform: `translateX(${dir * 10}%)` }, { opacity: 1, transform: 'none' }]);
        go(from, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-dir * 10}%)` }]); break;
      case 'push':
        go(to, [{ transform: `translateX(${dir * 100}%)` }, { transform: 'none' }], { easing: EASE_IO });
        go(from, [{ transform: 'none' }, { transform: `translateX(${-dir * 100}%)` }], { easing: EASE_IO }); break;
      case 'cover':
        if (fwd) {
          go(to, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { easing: EASE_IO });
          go(from, [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(.92)', filter: 'brightness(.45)' }], { easing: EASE_IO });
        } else {
          to.classList.remove('hz-top'); from.classList.add('hz-top');
          go(from, [{ transform: 'none' }, { transform: 'translateY(100%)' }], { easing: EASE_IO });
          go(to, [{ transform: 'scale(.92)', filter: 'brightness(.45)' }, { transform: 'none', filter: 'brightness(1)' }], { easing: EASE_IO });
        }
        break;
      case 'zoom':
        go(to, [{ opacity: 0, transform: `scale(${fwd ? .6 : 1.4})` }, { opacity: 1, transform: 'none' }]);
        go(from, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(${fwd ? 1.4 : .6})` }]); break;
      case 'flip':
        go(from, [{ transform: 'perspective(2600px) rotateY(0deg)' }, { transform: `perspective(2600px) rotateY(${-dir * 90}deg)` }], { duration: d / 2, easing: 'cubic-bezier(.5,0,1,1)' });
        go(to, [{ transform: `perspective(2600px) rotateY(${dir * 90}deg)` }, { transform: 'perspective(2600px) rotateY(0deg)' }], { duration: d / 2, delay: d / 2, easing: 'cubic-bezier(0,0,.5,1)' }); break;
      case 'wipe':
        go(to, [{ clipPath: fwd ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], { easing: EASE_IO }); break;
      case 'circle':
        go(to, [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], { easing: EASE_IO }); break;
      case 'morph': {
        const matched = new Set();
        $$('[data-morph]', to).forEach(n => {
          const o = from.querySelector(`[data-morph="${CSS.escape(n.dataset.morph)}"]`);
          if (!o) return;
          const r1 = stageRect(o), r2 = stageRect(n), c1 = getComputedStyle(o), c2 = getComputedStyle(n);
          const sx = r1.w / Math.max(1, r2.w), sy = r1.h / Math.max(1, r2.h);
          n.classList.remove('hz-pre'); n.__hzMorphed = true;
          go(n, [
            { transformOrigin: '0 0', transform: `translate(${r1.x - r2.x}px, ${r1.y - r2.y}px) scale(${sx}, ${sy})`, color: c1.color, backgroundColor: c1.backgroundColor, borderRadius: c1.borderRadius, opacity: c1.opacity },
            { transformOrigin: '0 0', transform: 'none', color: c2.color, backgroundColor: c2.backgroundColor, borderRadius: c2.borderRadius, opacity: c2.opacity }
          ], { easing: EASE_IO });
          matched.add(n);
        });
        boxesOf(to).forEach(b => { if (![...matched].some(m => b === m || b.contains(m))) go(b, [{ opacity: 0 }, { opacity: 1 }], { duration: d * 0.5, delay: d * 0.5 }); });
        go(to, [{ opacity: 0 }, { opacity: 1 }], { duration: d * 0.25 });
        break;
      }
    }
    function end() {
      if (finished) return;
      from.classList.remove('hz-leaving', 'hz-top'); to.classList.remove('hz-top');
      A.forEach(a => { try { a.cancel(); } catch (e) { /* 무시 */ } });
      resolve();
    }
    running.add(tracker);
    Promise.all(A.map(a => a.finished.catch(() => {}))).then(end);
  });
}

/* ------------------------------------------------------------------ */
/* 배경 움직임                                                         */
/* ------------------------------------------------------------------ */
const ambStops = new Map();
function ambLayer(slide) { const l = h('div', { class: 'hz-amb', 'data-hz-runtime': '' }); slide.prepend(l); anim(l, [{ opacity: 0 }, { opacity: 1 }], { duration: 1000, easing: 'ease-out' }); return l; }
const AMB_SLIDE = {
  drift(slide, rich) {
    const l = ambLayer(slide);
    for (let i = 0; i < (rich ? 8 : 5); i++) {
      const s = rand(260, 540);
      const b = h('div', { class: 'hz-blob' });
      Object.assign(b.style, { width: s + 'px', height: s + 'px', left: rand(-8, 88) + '%', top: rand(-12, 78) + '%', opacity: rand(.16, rich ? .4 : .28) });
      l.appendChild(b);
      anim(b, [{ translate: '0 0' }, { translate: `${rand(-260, 260)}px ${rand(-160, 160)}px` }], { duration: rand(12000, 22000), iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
    }
  },
  gradient(slide, rich) {
    const l = ambLayer(slide);
    const g = h('div', { class: 'hz-amb-grad', style: `opacity:${rich ? 1 : .8}` });
    l.appendChild(g);
    anim(g, [{ transform: 'translate(0,0) rotate(0deg)' }, { transform: 'translate(-10%, 7%) rotate(28deg)' }], { duration: 17000, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
  },
  particles(slide, rich) {
    const l = ambLayer(slide);
    const c = h('canvas', { width: 960, height: 540 });
    l.appendChild(c);
    const ctx = c.getContext('2d');
    const cols = [accent(), (getComputedStyle(slide).color || '#fff')];
    const ps = Array.from({ length: rich ? 90 : 50 }, () => ({ x: rand(0, 960), y: rand(0, 540), r: rand(.8, 2.6), vy: rand(.12, .45), ph: rand(0, 6.28), c: cols[Math.random() < .55 ? 0 : 1], a: rand(.2, .55) }));
    let raf = 0;
    const frame = t => {
      ctx.clearRect(0, 0, 960, 540);
      ps.forEach(p => {
        p.y -= p.vy; if (p.y < -6) { p.y = 546; p.x = rand(0, 960); }
        ctx.globalAlpha = p.a; ctx.fillStyle = p.c; ctx.beginPath();
        ctx.arc(p.x + Math.sin(t / 1600 + p.ph) * 8, p.y, p.r, 0, 6.283); ctx.fill();
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }
};
const AMB_EL = {
  float(el) { anim(el, [{ translate: '0 0' }, { translate: '0 -18px' }, { translate: '0 0' }], { duration: 4200, iterations: Infinity, easing: 'ease-in-out' }); },
  sparkle(el, slide, rich) {
    const iv = setInterval(() => {
      if (!el.isConnected) return;
      const r = stageRect(el);
      const s = h('span', { class: 'hz-sparkle', 'data-hz-runtime': '' }, '✦');
      Object.assign(s.style, { left: r.x + rand(-20, r.w) + 'px', top: r.y + rand(-20, r.h) + 'px', fontSize: rand(22, 44) + 'px' });
      slide.appendChild(s);
      const a = anim(s, [{ opacity: 0, transform: 'scale(0) rotate(0deg)' }, { opacity: 1, transform: 'scale(1) rotate(90deg)', offset: .4 }, { opacity: 0, transform: 'scale(0) rotate(180deg)' }], { duration: 1000, easing: 'ease-in-out' });
      if (a) a.finished.then(() => s.remove(), () => s.remove()); else s.remove();
    }, rich ? 520 : 950);
    return () => clearInterval(iv);
  }
};
function startAmbient(slide) {
  stopAmbient(slide);
  const st = strength();
  if (st === 'off' || st === 'calm') return;
  const rich = st === 'rich', fns = [];
  const nm = slide.dataset.ambient;
  if (nm && AMB_SLIDE[nm]) fns.push(AMB_SLIDE[nm](slide, rich));
  $$('[data-ambient]', slide).forEach(el => { const f = AMB_EL[el.dataset.ambient]; if (f) fns.push(f(el, slide, rich)); });
  ambStops.set(slide, fns.filter(f => typeof f === 'function'));
}
function stopAmbient(slide) {
  (ambStops.get(slide) || []).forEach(f => { try { f(); } catch (e) { /* 무시 */ } });
  ambStops.delete(slide);
  $$(':scope > .hz-amb', slide).forEach(n => n.remove());
  $$('[data-ambient]', slide).forEach(el => el.getAnimations().forEach(a => { if (!isCssAnim(a)) a.cancel(); }));
}

/* ------------------------------------------------------------------ */
/* 상호작용                                                            */
/* ------------------------------------------------------------------ */
const HINT = { flip: '눌러서 뒤집기', quiz: '골라 보세요', zoom: '눌러서 크게 보기', gallery: '눌러서 사진 보기' };
function armInteractions(slide) {
  $$('[data-interact]', slide).forEach(el => {
    const t = el.dataset.interact;
    el.classList.remove('hz-flipped');
    if (t === 'quiz') $$('[data-option]', el).forEach(o => o.classList.remove('hz-correct', 'hz-wrong'));
    // 점 숨김 (§4.2): data-spots="tap"이면 처음엔 그림만 보이고, 그림을 한 번 누르면 점이 나타난다
    if (t === 'hotspot') el.classList.toggle('hz-spots-hidden', el.dataset.spots === 'tap' && strength() !== 'off');
    // 크게 보기 단추 (§4.2): 점 없이 원본 그림만 크게 본다
    if (t === 'hotspot' && el.dataset.spots === 'tap') { $$(':scope > .hz-spot-zoom', el).forEach(n => n.remove()); el.appendChild(h('button', { class: 'hz-spot-zoom', type: 'button', 'data-hz-runtime': '', 'aria-label': '그림 크게 보기', title: '그림 크게 보기' }, '⤢')); }
    if (t === 'reveal') { ensureHost(el); el.appendChild(h('div', { class: 'hz-cover', 'data-hz-runtime': '' }, el.dataset.coverText || '클릭해서 확인')); }
    if (HINT[t] && el.tagName !== 'IMG' && strength() !== 'off' && !hintsHidden() && el.dataset.hint !== 'off') { ensureHost(el); el.appendChild(h('span', { class: 'hz-hint', 'data-hz-runtime': '' }, HINT[t])); }
  });
}
const dropHint = el => $$(':scope > .hz-hint', el).forEach(n => n.remove());
let zoomed = null;
function handleInteract(target) {
  if (!(target instanceof Element)) return false;
  if (sceneTap(target)) return true;
  const sp = target.closest('[data-spot]');
  if (sp) { toggleTip(sp); return true; }
  if (gal) { next(); return true; }
  const zb = target.closest('.hz-spot-zoom');
  if (zb) { const hs = zb.closest('[data-interact="hotspot"]'); hideTips(); hs.classList.add('hz-spots-hidden'); toggleZoom(hs); return true; }
  const opt = target.closest('[data-option]');
  const quiz = opt && opt.closest('[data-interact="quiz"]');
  if (quiz) { answer(quiz, opt); return true; }
  const cover = target.closest('.hz-cover');
  if (cover) { uncover(cover); return true; }
  if (zoomed) { toggleZoom(zoomed); return true; }
  const it = target.closest('[data-interact]');
  if (it) {
    const t = it.dataset.interact;
    if (t === 'flip') {
      // data-then="zoom": 뒤집은 카드를 다시 누르면 뒷면 그림을 크게 본다
      if (it.dataset.then === 'zoom' && it.classList.contains('hz-flipped')) toggleZoom(it);
      else { it.classList.toggle('hz-flipped'); dropHint(it); if (it.dataset.then === 'zoom' && it.classList.contains('hz-flipped')) thenZoom(it); }
    }
    else if (t === 'zoom') toggleZoom(it);
    else if (t === 'gallery') galOpen(it, 0);
    else if (t === 'hotspot') {
      // data-spots="tap": 그림만 → 점 보이기 → (말풍선 닫기) → 그림만, 누를 때마다 번갈아
      if (it.classList.contains('hz-spots-hidden')) it.classList.remove('hz-spots-hidden');
      else if ($('#deck .hz-tip')) hideTips();
      else if (it.dataset.spots === 'tap') it.classList.add('hz-spots-hidden');
    }
    return true;
  }
  return !!target.closest('a[href],button,input,select,textarea,label,video,audio,summary,.hz-video-missing');
}
/* 리모컨 기본 (§4.2, v3.7): 상호작용은 '다음'으로 열린다.
   data-interact-step="N"이면 N번째 '다음'에서, 없으면 그 요소가 나타난 바로 다음 '다음'에서 저절로 열린다(문서 순서).
   한 요소가 여러 번 열리면(카드 덱의 사진, 점 설명) 작은 소수 단계로 잇는다. data-interact-step="off"나 main의 data-remote="off"면 누를 때만 */
const isAutoVideo = v => v.hasAttribute('autoplay') || v.hasAttribute('data-autoplay');
function interactEls(slide) {
  return $$('[data-interact],video', slide).filter(el => !el.closest('template,.notes,[data-hz-runtime]') &&
    !(el.tagName === 'VIDEO' && (isAutoVideo(el) || el.parentElement.closest('[data-interact]'))));
}
function interactCount(el) {
  const t = el.tagName === 'VIDEO' ? 'video' : el.dataset.interact;
  if (t === 'gallery') return galItems(el).length;
  if (t === 'hotspot') return (el.dataset.spots === 'tap' ? 1 : 0) + (el.dataset.tips === 'step' ? $$('[data-spot]', el).length : 0);
  return LIB.interact.includes(t) || t === 'video' ? 1 : 0;
}
function assignRemote(slide) {
  const seen = new Map();
  interactEls(slide).forEach(el => {
    el.__hzIS = null;
    const v = el.dataset.interactStep;
    if (v === 'off') return;
    let base = stepVal(v), n = interactCount(el);
    if (isNaN(base)) {
      if (remoteOff() || !n) return;
      let a = 0; // 그 요소(또는 감싼 상자)가 나타나는 단계
      for (let p = el; p && p !== slide; p = p.parentElement) { const s = stepVal(p.dataset.step); if (!isNaN(s)) { a = s; break; } }
      const k = seen.get(a) || 0; seen.set(a, k + 1);
      base = a + 0.5 + k * 0.01;
    }
    el.__hzIS = Array.from({ length: Math.max(1, n) }, (_, i) => Math.round((base + i * 0.0001) * 1e6) / 1e6);
  });
}
const iSteps = el => el.__hzIS || [];
// 뒤집은 다음 뒷면 그림 크게 보기 (data-then="zoom"). '다음'을 바로 또 누르면 크게 보기는 건너뛴다
function thenZoom(el) { later(T(700), () => { if (el.isConnected && el.classList.contains('hz-flipped') && zoomed !== el && !gal) toggleZoom(el); }, false); }
// 그 단계에서 그 요소를 누른 것처럼 동작한다. k: 몇 번째 열기인지(카드 덱의 사진, 점 설명).
// '이전'(on=false)이면 되돌리고, quiet면 움직임 없이 끝난 모습만 만든다
function stepInteract(el, on, quiet, k = 0) {
  const t = el.tagName === 'VIDEO' ? 'video' : el.dataset.interact;
  if (t === 'flip') { el.classList.toggle('hz-flipped', on); dropHint(el); if (on && !quiet && el.dataset.then === 'zoom') { thenZoom(el); return T(700); } }
  else if (t === 'gallery') {
    if (on) { if (quiet) return 0; return gal && gal.el === el ? galGo(k) : galOpen(el, k); }
    if (gal && gal.el === el) { if (k === 0) galClose(); else galGo(k - 1); }
  }
  else if (t === 'reveal') {
    const c = $(':scope > .hz-cover', el);
    if (on && c) { if (quiet || strength() === 'off') c.remove(); else { uncover(c); return T(560); } }
    if (!on && !c) { ensureHost(el); el.appendChild(h('div', { class: 'hz-cover', 'data-hz-runtime': '' }, el.dataset.coverText || '클릭해서 확인')); }
  } else if (t === 'zoom') {
    if (on && !quiet && zoomed !== el) { toggleZoom(el); return T(480); }
    if (!on && zoomed === el) toggleZoom(el);
  } else if (t === 'quiz') {
    $$('[data-option]', el).forEach(o => o.classList.remove('hz-correct', 'hz-wrong'));
    if (on) { dropHint(el); $$('[data-option][data-correct]', el).forEach(o => { if (quiet) o.classList.add('hz-correct'); else answer(el, o); }); }
  } else if (t === 'hotspot') {
    // data-spots="tap"이면 첫 열기에 점이 나타나고, data-tips="step"이면 그다음부터 점 설명이 하나씩 열린다
    const tap = el.dataset.spots === 'tap', spots = $$('[data-spot]', el), ti = k - (tap ? 1 : 0);
    if (on) {
      if (tap) el.classList.remove('hz-spots-hidden');
      if (ti >= 0 && spots[ti] && !quiet) { hideTips(); toggleTip(spots[ti]); }
    } else {
      hideTips();
      if (ti < 0 && tap) el.classList.add('hz-spots-hidden');
      else if (ti > 0 && spots[ti - 1]) toggleTip(spots[ti - 1]);
    }
  }
  else if (t === 'video') {
    try {
      if (on && !quiet) { const p = el.play(); if (p && p.catch) p.catch(() => toast('영상을 재생하지 못했어요. 영상을 눌러 재생해 주세요')); }
      if (!on) { el.pause(); el.currentTime = 0; }
    } catch (e) { /* 영상 없음 */ }
  }
  return 0;
}
function answer(quiz, opt) {
  dropHint(quiz);
  if (opt.hasAttribute('data-correct')) {
    opt.classList.remove('hz-wrong'); opt.classList.add('hz-correct');
    if (strength() !== 'off') anim(opt, [{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: T(500), easing: EASE_BACK, composite: 'add' });
    const r = opt.getBoundingClientRect();
    celebrate('confetti', false, { x: r.left + r.width / 2, y: r.top + r.height / 2, small: true });
  } else {
    opt.classList.add('hz-wrong');
    if (strength() !== 'off') anim(opt, EMPH.shake.k, { duration: T(520), easing: 'ease-in-out', composite: 'add' });
  }
}
// 가리개 모두 열기·닫기 (§3.4): 지금 장의 가리개를 한꺼번에 열거나 다시 덮는다
function toggleCovers() {
  const sl = slides[cur]; if (!sl || boardMode) return;
  const rv = $$('[data-interact="reveal"]', sl); if (!rv.length) { toast('이 장에는 가리개가 없어요'); return; }
  const covers = $$('.hz-cover', sl);
  if (covers.length) { covers.forEach(c => uncover(c)); toast('가리개 모두 열기'); }
  else { rv.forEach(el => { ensureHost(el); el.appendChild(h('div', { class: 'hz-cover', 'data-hz-runtime': '' }, el.dataset.coverText || '클릭해서 확인')); }); toast('가리개 모두 가리기'); }
}
function uncover(cover) {
  const host = cover.parentElement;
  const done = () => cover.remove();
  if (strength() === 'off') return done();
  const a = anim(cover, [{ clipPath: 'inset(0 0 0 0)', opacity: 1 }, { clipPath: 'inset(0 0 100% 0)', opacity: .6 }], { duration: T(520), easing: EASE_IO, fill: 'forwards' });
  if (a) a.finished.then(done, done); else done();
  if (host) later(T(560), () => { if (host.dataset.emphasis && host.dataset.emphasisStep == null) emphasize(host); });
}
function toggleZoom(el) {
  if (zoomed === el && el.__hzLb) { lbClose(el); return; }
  if (zoomed !== el) { const src = zoomSrc(el); if (src) { if (zoomed) toggleZoom(zoomed); lbOpen(el, src); return; } }
  const slide = el.closest('.slide');
  if (zoomed === el) {
    const bd = $(':scope > .hz-backdrop', slide);
    const fin = () => { el.getAnimations().forEach(a => { if (!isCssAnim(a)) a.cancel(); }); el.classList.remove('hz-zoomed'); if (bd) bd.remove(); };
    zoomed = null;
    const cur = el.getAnimations().find(a => !isCssAnim(a));
    if (cur && strength() !== 'off') { cur.reverse(); cur.finished.then(fin, fin); if (bd) anim(bd, [{ opacity: 1 }, { opacity: 0 }], { duration: T(350), fill: 'forwards' }); }
    else fin();
    return;
  }
  if (zoomed) toggleZoom(zoomed);
  dropHint(el);
  const r = stageRect(el);
  const k = clamp(Math.min(1640 / r.w, 920 / r.h), 1, 4);
  const dx = W / 2 - (r.x + r.w / 2), dy = H / 2 - (r.y + r.h / 2);
  ensureHost(el); el.classList.add('hz-zoomed');
  const bd = h('div', { class: 'hz-backdrop', 'data-hz-runtime': '' });
  slide.appendChild(bd);
  zoomed = el;
  const dur = strength() === 'off' ? 1 : T(480);
  anim(bd, [{ opacity: 0 }, { opacity: 1 }], { duration: dur, fill: 'forwards' });
  const cs = getComputedStyle(el).transformOrigin;
  el.animate([{ transformOrigin: cs, transform: 'none' }, { transformOrigin: '50% 50%', transform: `translate(${dx}px, ${dy}px) scale(${k})` }], { duration: dur, easing: EASE, fill: 'forwards' });
}
function closeZoom() { if (zoomed && zoomed.__hzLb) { lbClose(zoomed, true); return; } if (zoomed) { const el = zoomed; zoomed = null; el.getAnimations().forEach(a => { if (!isCssAnim(a)) a.cancel(); }); el.classList.remove('hz-zoomed'); $$('.hz-backdrop').forEach(b => b.remove()); } }
function toggleTip(sp) {
  const open = sp.nextElementSibling && sp.nextElementSibling.classList.contains('hz-tip');
  hideTips();
  if (open) return;
  const tip = h('div', { class: 'hz-tip', 'data-hz-runtime': '' }, sp.dataset.tip || '');
  const left = sp.offsetLeft + 30, top = sp.offsetTop - 20;
  Object.assign(tip.style, { left: left + 'px', top: top + 'px' });
  sp.after(tip);
  const host = sp.parentElement;
  if (host && left + tip.offsetWidth > host.clientWidth) tip.style.left = Math.max(0, sp.offsetLeft - 30 - tip.offsetWidth) + 'px';
  if (strength() !== 'off') anim(tip, [{ opacity: 0, transform: 'translateY(8px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: T(260), easing: EASE });
}
function hideTips() { $$('#deck .hz-tip').forEach(t => t.remove()); }

/* 크게 보기 (§4.3, v3.7): 그림 하나가 주인공인 상자는, 잘려 보이던 그 자리에서 잘리지 않은 원본 그림이 커져 나온다 */
function zoomSrc(el) {
  if (/^(IMG|VIDEO)$/.test(el.tagName)) return el;
  const flip = el.dataset.interact === 'flip';
  const scope = flip ? $(el.classList.contains('hz-flipped') ? ':scope > .back' : ':scope > .front', el) : el;
  if (!scope) return null;
  const media = $$('img,video', scope).filter(m => !m.closest('[data-hz-runtime]'));
  if (flip) return media.length ? media[media.length - 1] : null;
  return media.length === 1 && !scope.textContent.trim() ? media[0] : null;
}
function mediaSize(m) {
  return { w: m.naturalWidth || m.videoWidth || num(m.getAttribute('width')) || m.offsetWidth || W,
    h: m.naturalHeight || m.videoHeight || num(m.getAttribute('height')) || m.offsetHeight || H };
}
function cloneMedia(src) {
  if (src.tagName === 'VIDEO') {
    const v = h('video', { playsinline: '', poster: src.getAttribute('poster'), 'aria-label': src.getAttribute('aria-label') });
    v.muted = true; v.loop = src.loop; v.preload = 'auto'; v.src = src.currentSrc || src.src; return v;
  }
  return h('img', { src: src.currentSrc || src.getAttribute('src'), alt: src.getAttribute('alt') || '' });
}
const posOff = (v, free) => (/%$/.test(v) ? free * num(v) / 100 : num(v));
// 잘려 보이던 모습(object-fit·object-position) → 판 가운데 T 자리. 변형 기준점은 0 0
function cropKF(src, T0, rad) {
  const A = stageRect(src), n = mediaSize(src), cs = getComputedStyle(src), isM = /^(IMG|VIDEO)$/.test(src.tagName);
  const fit = isM ? cs.objectFit : 'cover';
  const c = (fit === 'contain' || fit === 'scale-down') ? Math.min(A.w / n.w, A.h / n.h) : Math.max(A.w / n.w, A.h / n.h);
  const dw = n.w * c, dh = n.h * c, [px, py] = ((isM && cs.objectPosition) || '50% 50%').split(/\s+/);
  const D = { x: A.x + posOff(px || '50%', A.w - dw), y: A.y + posOff(py || '50%', A.h - dh) };
  const s = dw / T0.w;
  const ins = [A.y - D.y, D.x + dw - A.x - A.w, D.y + dh - A.y - A.h, A.x - D.x].map(v => Math.max(0, v / s).toFixed(1) + 'px');
  return [{ transform: `translate(${D.x - T0.x}px, ${D.y - T0.y}px) scale(${s})`, clipPath: `inset(${ins.join(' ')} round ${(num(cs.borderTopLeftRadius) / s).toFixed(1)}px)` },
    { transform: 'translate(0px, 0px) scale(1)', clipPath: `inset(0px 0px 0px 0px round ${rad}px)` }];
}
function lbOpen(el, src) {
  const slide = el.closest('.slide'), n = mediaSize(src), f = Math.min((W - 120) / n.w, (H - 120) / n.h);
  const T0 = { w: n.w * f, h: n.h * f }; T0.x = (W - T0.w) / 2; T0.y = (H - T0.h) / 2;
  const m = cloneMedia(src); m.classList.add('hz-lb-m');
  Object.assign(m.style, { left: T0.x + 'px', top: T0.y + 'px', width: T0.w + 'px', height: T0.h + 'px' });
  const lb = h('div', { class: 'hz-lb', 'data-hz-runtime': '' }, m);
  slide.appendChild(lb); dropHint(el);
  zoomed = el; el.__hzLb = { lb, m, src, T0 };
  if (m.tagName === 'VIDEO') { try { const p = m.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 무시 */ } }
  if (strength() === 'off') return;
  anim(lb, [{ backgroundColor: 'rgba(0, 0, 0, 0)' }, {}], { duration: T(480), easing: EASE });
  if (strength() === 'calm' || !src.isConnected) { anim(m, ENTER.fade, { duration: T(300) }); return; }
  anim(m, cropKF(src, T0, 10), { duration: T(640), easing: EASE });
}
function lbClose(el, instant) {
  const z = el.__hzLb; el.__hzLb = null; if (zoomed === el) zoomed = null;
  if (!z) return;
  const done = () => z.lb.remove();
  if (instant || strength() === 'off' || strength() === 'calm' || !z.src.isConnected || !z.src.getClientRects().length) return done();
  z.m.getAnimations().forEach(a => a.cancel());
  const [k0, k1] = cropKF(z.src, z.T0, 10);
  anim(z.lb, [{}, { backgroundColor: 'rgba(0, 0, 0, 0)' }], { duration: T(460), fill: 'forwards' });
  const a = anim(z.m, [k1, k0], { duration: T(500), easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
  if (a) a.finished.then(done, done); else done();
}

/* 사진 카드 덱 (§4.2, v3.7): data-interact="gallery" 상자 안의 그림·영상이 썸네일 자리에서 커져 나와,
   '다음'마다 앞 카드가 왼쪽으로 빠지고 뒤 카드가 올라온다. 마지막 카드 뒤의 '다음'은 덱을 닫는다(크게 보기와 같다) */
let gal = null;
const GAL = { w: 1640, h: 790, cy: 590 };
const GPOS = [
  { t: 'translate(0px, 0px) rotate(0deg) scale(1)', f: 'brightness(1)', o: 1, z: 30 },
  { t: 'translate(52px, -28px) rotate(2.2deg) scale(.95)', f: 'brightness(.55)', o: 1, z: 20 },
  { t: 'translate(-46px, -52px) rotate(-2.6deg) scale(.9)', f: 'brightness(.38)', o: 1, z: 10 },
  { t: 'translate(-46px, -52px) rotate(-2.6deg) scale(.9)', f: 'brightness(.38)', o: 0, z: 5 }];
const GOUT = { t: 'translate(-1480px, 70px) rotate(-9deg) scale(.96)', f: 'brightness(1)', o: 0, z: 40 };
const gPos = p => (p < 0 ? GOUT : GPOS[Math.min(p, 3)]);
const galItems = el => $$('img,video', el).filter(m => !m.closest('[data-hz-runtime]'));
function gSet(c, p) { Object.assign(c.style, { transform: p.t, filter: p.f, opacity: p.o, zIndex: p.z }); }
function gNow(c) { const cs = getComputedStyle(c); return { transform: cs.transform === 'none' ? 'translate(0px, 0px)' : cs.transform, filter: cs.filter === 'none' ? 'brightness(1)' : cs.filter, opacity: +cs.opacity }; }
function gPlay(c, on) {
  const m = c && c.firstChild; if (!m || m.tagName !== 'VIDEO') return;
  try { if (on) { m.currentTime = 0; const p = m.play(); if (p && p.catch) p.catch(() => {}); } else m.pause(); } catch (e) { /* 무시 */ }
}
const gThumb = el => galItems(el).find(m => m.getClientRects().length && m.offsetWidth > 0) || el;
// 썸네일 자리 모습: 카드를 썸네일 칸에 꽉 차게(가운데 기준) 줄이고 칸 밖은 잘라 낸다
function gFromKF(c, from) {
  const A = stageRect(from), cw = c.offsetWidth, ch = c.offsetHeight, s = Math.max(A.w / cw, A.h / ch);
  const ix = Math.max(0, (cw - A.w / s) / 2), iy = Math.max(0, (ch - A.h / s) / 2);
  return { transform: `translate(${A.x + A.w / 2 - (c.offsetLeft + cw / 2)}px, ${A.y + A.h / 2 - (c.offsetTop + ch / 2)}px) rotate(0deg) scale(${s})`,
    clipPath: `inset(${iy}px ${ix}px round ${12 / s}px)`, filter: 'brightness(1)' };
}
function gLabel() { if (gal) gal.label.lastChild.textContent = `${gal.i + 1} / ${gal.cards.length}`; }
function galOpen(el, i = 0, quiet = false) {
  if (gal) galClose(true);
  if (zoomed) closeZoom();
  const items = galItems(el); if (!items.length) return 0;
  i = clamp(i, 0, items.length - 1);
  const layer = h('div', { class: 'hz-gal', 'data-hz-runtime': '' });
  const cards = items.map(m => {
    const n = mediaSize(m), f = Math.min(GAL.w / n.w, GAL.h / n.h), cw = Math.round(n.w * f), ch = Math.round(n.h * f);
    const c = h('div', { class: 'hz-gcard' }, cloneMedia(m));
    Object.assign(c.style, { left: Math.round((W - cw) / 2) + 'px', top: Math.round(GAL.cy - ch / 2) + 'px', width: cw + 'px', height: ch + 'px' });
    layer.appendChild(c); return c;
  });
  const [lk, lt] = (el.dataset.label || '').split('|');
  const label = h('div', { class: 'hz-gal-label' }, h('span', { class: 'hz-gal-k' }, lt == null ? '' : lk), h('b', { class: 'hz-gal-t' }, lt == null ? (lk || '') : lt), h('span', { class: 'hz-gal-n' }));
  layer.appendChild(label);
  el.closest('.slide').appendChild(layer);
  gal = { el, layer, cards, label, i, from: gThumb(el) };
  cards.forEach((c, j) => gSet(c, gPos(j - i)));
  gLabel(); gPlay(cards[i], true); dropHint(el);
  const st = strength();
  if (quiet || st === 'off') return 0;
  anim(layer, [{ backgroundColor: 'rgba(0, 0, 0, 0)' }, {}], { duration: T(480), easing: EASE });
  if (st === 'calm') { anim(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: T(300) }); return T(300); }
  const front = cards[i];
  anim(front, [gFromKF(front, gal.from), { transform: GPOS[0].t, clipPath: 'inset(0px 0px round 12px)', filter: GPOS[0].f }], { duration: T(760), easing: EASE });
  cards.forEach((c, j) => {
    const p = j - i; if (p <= 0) return;
    const P = gPos(p);
    anim(c, [{ transform: GPOS[0].t, filter: 'brightness(.6)', opacity: 0 }, { transform: P.t, filter: P.f, opacity: P.o }], { duration: T(680), delay: T(240 + 80 * (p - 1)), easing: EASE, fill: 'backwards' });
  });
  anim(label, [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], { duration: T(400), delay: T(300), easing: EASE, fill: 'backwards' });
  return T(760);
}
function galGo(j) {
  const g = gal; if (!g) return 0;
  j = clamp(j, 0, g.cards.length - 1); if (j === g.i) return 0;
  const fwd = j > g.i, st = strength();
  g.cards.forEach((c, k) => {
    const p0 = k - g.i, p1 = k - j, P = gPos(p1);
    if (p0 < 0 && p1 < 0) { gSet(c, GOUT); return; }
    const now = gNow(c); c.getAnimations().forEach(a => a.cancel()); gSet(c, P);
    if (st === 'off') return;
    if (st === 'calm') { anim(c, [{ opacity: now.opacity }, { opacity: P.o }], { duration: T(260) }); return; }
    if (p1 < 0) anim(c, [now, { opacity: 1, offset: .5 }, { transform: P.t, filter: P.f, opacity: 0 }], { duration: T(560), easing: 'cubic-bezier(.55,0,.8,.3)' });
    else if (p0 < 0) anim(c, [{ transform: GOUT.t, filter: 'brightness(1)', opacity: 0 }, { opacity: 1, offset: .35 }, { transform: P.t, filter: P.f, opacity: P.o }], { duration: T(720), easing: EASE });
    else anim(c, [now, { transform: P.t, filter: P.f, opacity: P.o }], { duration: T(p1 === 0 ? 760 : 680), delay: fwd ? T(p1 === 0 ? 60 : 110) : 0, easing: EASE, fill: 'backwards' });
  });
  gPlay(g.cards[g.i], false); g.i = j; gPlay(g.cards[j], true); gLabel();
  return T(760);
}
function galClose(quiet) {
  const g = gal; gal = null; if (!g) return 0;
  g.cards.forEach(c => gPlay(c, false));
  const done = () => g.layer.remove(), st = strength();
  if (quiet || st === 'off' || !g.layer.isConnected) { done(); return 0; }
  if (st === 'calm' || !g.from.isConnected) { const a = anim(g.layer, [{ opacity: 1 }, { opacity: 0 }], { duration: T(240), fill: 'forwards' }); if (a) a.finished.then(done, done); else done(); return T(240); }
  const front = g.cards[g.i], now = gNow(front);
  g.cards.forEach(c => { const n = gNow(c); c.getAnimations().forEach(a => a.cancel()); if (c !== front) anim(c, [n, { opacity: 0 }], { duration: T(300), fill: 'forwards' }); });
  anim(g.layer, [{}, { backgroundColor: 'rgba(0, 0, 0, 0)' }], { duration: T(460), fill: 'forwards' });
  anim(g.label, [{ opacity: 1 }, { opacity: 0 }], { duration: T(200), fill: 'forwards' });
  const a = anim(front, [{ transform: now.transform, filter: now.filter, clipPath: 'inset(0px 0px round 12px)' }, gFromKF(front, g.from)], { duration: T(540), easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
  if (a) a.finished.then(done, done); else done();
  return T(540);
}
// 이 단계가 어느 카드 덱의 몇 번째 사진인지
function galOfStep(slide, s) {
  for (const el of $$('[data-interact="gallery"]', slide)) { const k = iSteps(el).indexOf(s); if (k >= 0) return { el, k }; }
  return null;
}

/* ------------------------------------------------------------------ */
/* 수업 위젯 (docs/PRINCIPLES.md §4.6). 모양은 engine.css, 여기서는 움직임만 */
/* ------------------------------------------------------------------ */
// chat·chapter·unlock은 CSS만으로 그린다. autocomplete만 입력창·추천 단어·키보드를 엔진이 붙인다
// (data-hz-runtime="w": 저장할 때 빠지고, 썸네일·인쇄·발표자 창에서는 다시 붙여 보여 준다).
const svgIcon = (n, cls = '') => `<svg class="hz-wi ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;
function wpart(tag, cls, ...kids) { return h(tag, { class: cls, 'data-hz-runtime': 'w', contenteditable: 'false', 'aria-hidden': 'true' }, ...kids); }
const isChatBubble = el => el.hasAttribute('data-from') && !!el.parentElement && el.parentElement.dataset.widget === 'chat';
const isChapter = el => el.dataset.widget === 'chapter';
const isCard = el => el.hasAttribute('data-card') && !!el.parentElement && el.parentElement.dataset.widget === 'unlock';
const wOf = el => WIDGETS[el.dataset.widget] || null;
// 단계가 있어도 처음부터 보이는 것: 단계에서 '움직이기'만 하는 자동완성 상자와 잠금 카드
const keepVisible = el => !el.dataset.anim && ((wOf(el) && wOf(el).keep) || isCard(el));
const widgetsOf = r => { const l = $$('[data-widget]', r); if (r.matches && r.matches('[data-widget]')) l.unshift(r); return l; };
function decorateIn(r) {
  if (!r || !r.querySelectorAll) return;
  const host = r.parentElement && r.parentElement.closest('[data-widget]');
  if (host && wOf(host)) decorate(host);
  widgetsOf(r).forEach(w => { if (wOf(w)) decorate(w); });
  watchImages(r); watchVideos(r);
}
function decorate(el) {
  $$('[data-hz-runtime="w"]', el).forEach(n => n.remove());
  const w = wOf(el);
  if (w && w.build) w.build(el);
}
function wInit(el) { const w = wOf(el); if (w && w.init) w.init(el); }
function wPlay(el, delay, st) { const w = wOf(el); return w && w.play ? w.play(el, delay, st) : delay; }
// 위젯 상자를 처음 상태로 되돌린다 (뒤로 갈 때)
function resetWidget(el) {
  el.getAnimations({ subtree: true }).forEach(a => { if (!isCssAnim(a)) a.cancel(); });
  [...tweens].forEach(t => { if (el.contains(t.el)) t.cancel(); });
  $$('[data-hz-runtime]', el).forEach(n => n.remove());
  unwrapIn(el); restoreCounts(el);
  $$('.' + RUNTIME_CLASSES.join(',.'), el).forEach(n => n.classList.remove(...RUNTIME_CLASSES));
  decorate(el); wInit(el);
}
function enterSpecial(el, delay, st) {
  if (isCard(el) && hasStep(el)) return unlockCard(el, delay, st); // 단계가 있는 카드만 '열리며' 등장한다
  return null;
}

/* chat: AI 답은 '입력 중' 점이 잠깐 보인 뒤 글이 나타난다 */
function chatTyping(el, delay) {
  const ms = T(900);
  el.classList.add('hz-typing');
  const dots = h('span', { class: 'hz-dots', 'data-hz-runtime': '' }, h('i'), h('i'), h('i'));
  el.appendChild(dots);
  later(delay + ms, () => { el.classList.remove('hz-typing'); dots.remove(); });
  return delay + ms;
}
/* chapter: 색 띠가 휩쓸고 지나가며 화면이 열리고, 큰 번호·꼬리표가 튀어나오고,
   제목 글자가 하나씩 떨어진 뒤 색종이 조각과 도형이 터진다 */
function chapterFx(el, delay) {
  const big = strength() === 'rich';
  const slide = el.closest('.slide') || el.parentElement;
  const bands = h('div', { class: 'hz-ch-bands', 'data-hz-runtime': '' });
  ['var(--accent-2, #ffd34d)', 'var(--accent-ink, #fff)', 'var(--fg, #111)', 'var(--accent, #3b6cf6)', 'var(--bg, #fff)'].forEach((c, i) => {
    const b = h('i', { style: 'background:' + c });
    bands.appendChild(b);
    anim(b, [{ transform: 'translateX(0) skewX(-14deg)' }, { transform: 'translateX(560%) skewX(-14deg)' }],
      { duration: T(950), delay: delay + T(i * 70), easing: 'cubic-bezier(.7, 0, .25, 1)', fill: 'both' });
  });
  slide.appendChild(bands);
  later(delay + T(1300), () => bands.remove());

  const open = delay + T(260);
  anim(el, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], { duration: T(700), delay: open, easing: EASE_IO, fill: 'backwards' });
  const numOp = getComputedStyle(el, '::before').opacity || '1';
  anim(el, [{ opacity: 0, transform: 'translateY(180px) scale(.55) rotate(-10deg)' }, { opacity: numOp, transform: 'none' }],
    { duration: T(950), delay: open + T(340), easing: EASE_BACK, fill: 'backwards', pseudoElement: '::before' });
  anim(el, [{ opacity: 0, transform: 'translateY(-60px) scale(.6)' }, { opacity: 1, transform: 'none' }],
    { duration: T(620), delay: open + T(420), easing: EASE_BACK, fill: 'backwards', pseudoElement: '::after' });

  const kids = [...el.children].filter(c => !c.hasAttribute('data-hz-runtime'));
  const title = kids.find(c => /^H[1-6]$/.test(c.tagName)) || kids[0];
  let end = open + T(1000), burstAt = end;
  if (title) {
    const chars = splitText(title, 'c');
    const gap = Math.min(55, 900 / Math.max(1, chars.length));
    const t0 = open + T(520);
    chars.forEach((c, i) => anim(c, [{ opacity: 0, transform: 'translateY(-1.1em) rotate(-14deg)' }, { opacity: 1, transform: 'none' }],
      { duration: T(640), delay: t0 + T(i * gap), easing: EASE_BACK, fill: 'backwards' }));
    burstAt = t0 + T(chars.length * gap * .6 + 200);
    end = Math.max(end, t0 + T(chars.length * gap + 640));
  }
  kids.filter(c => c !== title).forEach((c, i) => {
    const d = end - T(220) + T(i * 140);
    anim(c, ENTER['fade-up'], { duration: T(620), delay: d, easing: EASE, fill: 'backwards' });
    end = Math.max(end, d + T(620));
  });

  const fx = h('div', { class: 'hz-ch-fx', 'data-hz-runtime': '' });
  el.appendChild(fx);
  const ew = el.offsetWidth || W, eh = el.offsetHeight || H;
  let ox = ew * .45, oy = eh * .5;
  if (title && scale) {
    const er = el.getBoundingClientRect(), tr = title.getBoundingClientRect();
    if (tr.width) { ox = (tr.right - er.left) / scale; oy = (tr.top + tr.height / 2 - er.top) / scale; }
  }
  const cols = ['var(--accent-ink, #fff)', 'var(--accent-2, #ffd34d)', 'var(--fg, #111)', 'var(--bg, #fff)'];
  const nBits = big ? 36 : 14;
  for (let i = 0; i < nBits; i++) {
    const a = (i / nBits) * Math.PI * 2 + rand(-.2, .2), dist = rand(260, big ? 760 : 460);
    const bit = h('i', { class: 'hz-ch-bit', style: `left:${ox}px;top:${oy}px;background:${cols[i % cols.length]}` });
    fx.appendChild(bit);
    anim(bit, [
      { opacity: 1, transform: 'translate(-50%, -50%) rotate(0deg) scale(.4)' },
      { opacity: 1, transform: `translate(calc(-50% + ${Math.cos(a) * dist * .8}px), calc(-50% + ${Math.sin(a) * dist * .6}px)) rotate(${rand(180, 540)}deg) scale(1)`, offset: .7 },
      { opacity: 0, transform: `translate(calc(-50% + ${Math.cos(a) * dist}px), calc(-50% + ${Math.sin(a) * dist * .75 + 120}px)) rotate(${rand(540, 900)}deg) scale(.9)` }
    ], { duration: T(1500), delay: burstAt + T(i % 6 * 25), easing: 'cubic-bezier(.15, .7, .3, 1)', fill: 'both' });
  }
  const SH = [[.80, .14, 'ring', 150, 0], [.93, .40, 'dot', 56, 1], [.70, .80, 'plus', 92, 0], [.55, .10, 'dot', 34, 0], [.90, .80, 'ring', 96, 1], [.05, .12, 'plus', 64, 1], [.04, .84, 'ring', 120, 0]];
  SH.slice(0, big ? SH.length : 4).forEach(([x, y, k, sz, ci], i) => {
    const s = h('div', { class: 'hz-ch-shape hz-ch-' + k, style: `left:${x * ew - sz / 2}px;top:${y * eh - sz / 2}px;width:${sz}px;height:${sz}px;color:${ci ? 'var(--accent-2, #ffd34d)' : 'var(--accent-ink, #fff)'}` }, h('i'));
    fx.appendChild(s);
    anim(s.firstChild, [{ opacity: 0, transform: 'scale(0) rotate(-90deg)' }, { opacity: 1, transform: 'none' }],
      { duration: T(700), delay: burstAt + T(i * 80), easing: EASE_BACK, fill: 'backwards' });
    anim(s, [{ transform: 'translateY(0)' }, { transform: `translateY(${i % 2 ? -18 : 18}px)` }],
      { duration: 3200 + i * 450, delay: burstAt + T(800), iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
  });
  return Math.max(end, burstAt + T(900));
}

/* unlock: 잠긴 카드(hz-locked)가 흔들리다가 자물쇠가 날아가고 빛과 조각이 터진다 */
function unlockCard(c, delay, st) {
  c.classList.add('hz-locked');
  if (st === 'off') { c.classList.remove('hz-locked'); return delay; }
  if (st === 'calm') {
    later(delay, () => { c.classList.remove('hz-locked'); anim(c, [{ opacity: .5 }, { opacity: 1 }], { duration: T(380), easing: EASE }); });
    return delay + T(380);
  }
  const d = T(1050);
  later(delay, () => {
    anim(c, [{ transform: 'none' }, { transform: 'rotate(-5deg) scale(1.04)', offset: .1 }, { transform: 'rotate(5deg) scale(1.04)', offset: .2 },
      { transform: 'rotate(-4deg) scale(1.03)', offset: .3 }, { transform: 'scale(.93)', offset: .45 }, { transform: 'scale(1.13)', offset: .68 }, { transform: 'none' }],
    { duration: d, easing: 'ease-out', composite: 'add' });
    later(d * 0.45, () => {
      c.classList.remove('hz-locked');
      const fly = h('span', { class: 'hz-ul-fly', 'data-hz-runtime': '' });
      const burst = h('span', { class: 'hz-ul-burst', 'data-hz-runtime': '' });
      c.append(burst, fly);
      const a1 = anim(fly, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate(46px, -110px) rotate(38deg) scale(1.35)' }], { duration: T(650), easing: EASE, fill: 'forwards' });
      const a2 = anim(burst, [{ opacity: .95, transform: 'scale(.25)' }, { opacity: 0, transform: 'scale(1.9)' }], { duration: T(850), easing: 'ease-out', fill: 'forwards' });
      [[a1, fly], [a2, burst]].forEach(([a, n]) => { if (a) a.finished.then(() => n.remove(), () => n.remove()); else n.remove(); });
      const r = c.getBoundingClientRect();
      celebrate('confetti', false, { x: r.left + r.width / 2, y: r.top + r.height * 0.4, small: true });
    });
  });
  return delay + d;
}

/* autocomplete: 가운데 추천 단어가 차례로 눌리며 문장이 만들어진다 */
const acWords = el => (el.dataset.words || '').trim().split(/\s+/).filter(Boolean);
const acPool = el => { const p = (el.dataset.pool || '').trim().split(/\s+/).filter(Boolean); return p.length ? p : ['그리고', '나는', '근데', '너무', '우리', '진짜']; };
function acSugg(el, i) {
  const w = acWords(el), pool = acPool(el), x = w[i];
  // 서로 다른 추천 단어 세 개 (가운데는 다음에 올 단어)
  const used = new Set(x == null ? [] : [x]);
  const pickW = k => { for (let j = 0; j < pool.length; j++) { const c = pool[(k + j) % pool.length]; if (!used.has(c)) { used.add(c); return c; } } return ''; };
  const a = pickW(i * 3 + 1), mid = x == null ? pickW(i * 5 + 2) : x, b = pickW(i * 7 + 4);
  return [a, mid, b];
}
function acSet(el, n, pick) {
  const tx = $('.hz-ac-typed', el), chips = $$('.hz-ac-sugg > span', el);
  if (tx) tx.textContent = acWords(el).slice(0, n).join(' ');
  const s = acSugg(el, n);
  chips.forEach((c, k) => { c.textContent = s[k] || ''; c.classList.toggle('hz-ac-pick', !!pick && k === 1); });
}
const KB_ROWS = ['ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ', 'ㅋㅌㅊㅍㅠㅜㅡ'];

/* ------------------------------------------------------------------ */
/* 모션 장면 (§4.7): data-widget="scene"                               */
/* 상자 안의 장면 자료(JSON) 하나로 캔버스 모션그래픽을 그린다.         */
/* 종류(kind): dots timeline map network morph source flow fork        */
/* (9번부터는 아래 '모션 장면 2'에 이어진다)                            */
/* steps의 첫 칸은 슬라이드에 들어올 때, 다음 칸부터는 '다음'마다 나온다. */
/* 같은 객체가 사라지지 않고 다음 모양으로 옮겨 간다.                    */
/* 색·글꼴은 덱 변수(--bg --fg --muted --accent --surface)를 따른다.     */
/* ------------------------------------------------------------------ */
const SCENES = new WeakMap();
const SC_SEL = '[data-widget="scene"]';
const sceneEls = r => { const l = $$(SC_SEL, r).filter(el => !el.closest('template,.notes')); if (r.matches && r.matches(SC_SEL)) l.unshift(r); return l; };
function sceneSpec(el) {
  const s = $(':scope > script[type="application/json"]', el);
  if (!s) return null;
  try { const o = JSON.parse(s.textContent); return o && typeof o === 'object' && Array.isArray(o.steps) && o.steps.length ? o : null; } catch (e) { return null; }
}
// 장면의 둘째 칸부터가 슬라이드의 몇 번째 단계인지 (data-scene-step, 기본 1)
function sceneSteps(el) {
  const sp = sceneSpec(el), b = num(el.dataset.sceneStep, 1);
  return sp ? sp.steps.slice(1).map((_, i) => b + i) : [];
}
function scRand(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let scPx = null;
function scRgb(c, d) {
  try {
    if (!scPx) { const x = doc.createElement('canvas'); x.width = x.height = 1; scPx = x.getContext('2d', { willReadFrequently: true }); }
    scPx.clearRect(0, 0, 1, 1); scPx.fillStyle = '#000'; scPx.fillStyle = c; scPx.fillRect(0, 0, 1, 1);
    const p = scPx.getImageData(0, 0, 1, 1).data;
    return [p[0], p[1], p[2]];
  } catch (e) { return d; }
}
// 어두운 바탕(어두운 덱, 위성 지도 위)에서 쓰는 밝은 색
const SC_BRIGHT = { blue: [74, 168, 255], gold: [255, 184, 76], teal: [67, 201, 180], purple: [197, 139, 242], green: [166, 204, 85], red: [255, 99, 82], gray: [190, 196, 210] };
// 지도 창고 (§4.7): <script type="application/json" id="hz-maps">에 든 지역별 위성 지도.
// 지역마다 범위(w e s n)와 그림(src)이 있고, 그림은 경도·위도가 가로·세로에 고르게 비례한다
let scMapLib = null;
const scMapImgs = new Map();
function scMaps() {
  if (scMapLib) return scMapLib;
  scMapLib = {};
  const s = doc.getElementById('hz-maps');
  if (s) { try { const o = JSON.parse(s.textContent); if (o && typeof o === 'object') scMapLib = o; } catch (e) { /* 무시 */ } }
  return scMapLib;
}
function scMapImg(key) {
  const r = scMaps()[key];
  if (!r || !r.src) return null;
  let im = scMapImgs.get(key);
  if (!im) {
    im = new Image(); scMapImgs.set(key, im);
    // 그림이 다 읽히면 쉬고 있는 장면과 썸네일을 다시 그린다 (움직이는 장면은 다음 프레임에 저절로 쓴다)
    im.addEventListener('load', () => {
      $$('#deck ' + SC_SEL).forEach(el => { const sp = sceneSpec(el), p = SCENES.get(el); if (sp && sp.region === key && !(p && p.live && !p.dead)) decorate(el); });
      refreshThumbs();
    });
    im.src = r.src;
  }
  return im;
}
function sceneTheme(el) {
  const cs = getComputedStyle(el.isConnected ? el : deck);
  const v = (n, d) => { const s = (cs.getPropertyValue(n) || '').trim(); return s ? scRgb(s, d) : d; };
  const mix = (a, b, k) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
  const bg = v('--bg', [255, 255, 255]), ink = v('--fg', [24, 26, 32]);
  const dark = bg[0] * .299 + bg[1] * .587 + bg[2] * .114 < 128;
  const N = dark
    ? Object.assign({}, SC_BRIGHT)
    : { blue: [29, 111, 214], gold: [201, 122, 0], teal: [14, 140, 125], purple: [132, 72, 200], green: [86, 138, 20], red: [214, 58, 46], gray: [110, 117, 133] };
  N.bg = bg; N.ink = N.white = ink;
  N.mute = v('--muted', mix(ink, bg, .4)); N.panel = v('--surface', mix(bg, ink, .06));
  N.accent = v('--accent', N.gold); N.accent2 = v('--accent-2', N.blue);
  return { dark, N, font: cs.fontFamily || 'sans-serif' };
}

const SC_PAL = ['blue', 'gold', 'teal', 'purple', 'green', 'red', 'gray'];
const scArr = v => Array.isArray(v) ? v : [];
const scNum = v => v !== null && v !== '' && isFinite(+v);
const scFocus = s => Array.isArray(s.focus) && s.focus.length ? s.focus.map(String) : null;

const SCENE_KIND = {
  /* 1 점 입자: 같은 점이 구름 → 막대 → 격자로 */
  dots(E) {
    const { g, spec, N, col, text, disc, ease, INK, MUTE } = E;
    const G = scArr(spec.groups).filter(q => q && +q.n >= 1).slice(0, 8).map(q => Object.assign({}, q, { n: Math.round(+q.n), name: String(q.name == null ? '' : q.name) }));
    const total = G.reduce((a, q) => a + q.n, 0);
    if (!G.length || total > 4000) throw new Error('groups');
    const grp = []; G.forEach((q, i) => { for (let j = 0; j < q.n; j++) grp.push(i); });
    const n = grp.length, kk = G.length, cOf = i => N[G[i].color] ? G[i].color : SC_PAL[i % SC_PAL.length];
    const shown = q => q.value || q.n.toLocaleString('en-US') + (spec.suffix || '');
    const rnd = scRand(7);
    const cnt = G.map(() => 0), within = grp.map(gi => cnt[gi]++);
    const D = grp.map(gi => {
      const an = rnd() * 6.2832, rr = Math.sqrt(rnd()), cx = 960 + Math.cos(an) * rr * 800, cy = 425 + Math.sin(an) * rr * 250;
      return { gi, cx, cy, x: cx, y: cy, vx: 0, vy: 0, r: 0, a: 0, tx: cx, ty: cy, tr: 3, nx: 0, ny: 0, nr: 3, at: 0, j: rnd() };
    });
    const gap = kk <= 3 ? 90 : kk <= 5 ? 50 : 26, bw = Math.min(300, (1700 - gap * (kk - 1)) / kk), maxN = Math.max(...G.map(q => q.n));
    let bp = 3; for (let p = 40; p >= 3; p--) if (Math.ceil(maxN / Math.max(1, Math.floor(bw / p))) * p <= 440) { bp = p; break; }
    const per = Math.max(1, Math.floor(bw / bp)), bx0 = 960 - (kk * bw + (kk - 1) * gap) / 2, base = 690;
    let gc = 10, gp = 0; for (let c = 4; c <= 160; c++) { const p = Math.min(1000 / c, 520 / Math.ceil(n / c)); if (p > gp) { gp = p; gc = c; } } gp = Math.min(gp, 36);
    const pos = {
      cloud: i => [D[i].cx, D[i].cy, Math.min(6, Math.max(2.2, 90 / Math.sqrt(n)))],
      bars: i => { const gi = grp[i], w = within[i]; return [bx0 + gi * (bw + gap) + (bw - per * bp) / 2 + (w % per) * bp + bp / 2, base - Math.floor(w / per) * bp - bp / 2, bp * .4]; },
      grid: i => [110 + (i % gc) * gp + gp / 2, 170 + Math.floor(i / gc) * gp + gp / 2, gp * .37]
    };
    let shape = '', focus = null, ts = 0;
    const aOf = d => (focus === null || focus === d.gi ? 1 : .13);
    return {
      go(s, i, prev, now) {
        const sh = pos[s.shape] ? s.shape : 'cloud';
        focus = Number.isInteger(s.focus) && G[s.focus] ? s.focus : null;
        if (sh !== shape) {
          D.forEach((d, j) => { const q = pos[sh](j); d.nx = q[0]; d.ny = q[1]; d.nr = q[2]; d.at = now + (sh === 'cloud' ? d.j * 500 : j * (1500 / n) + d.j * 120); });
          shape = sh; ts = now;
        }
      },
      settle() { D.forEach(d => { if (d.at) { d.tx = d.nx; d.ty = d.ny; d.tr = d.nr; d.at = 0; } d.x = d.tx; d.y = d.ty; d.r = d.tr; d.vx = d.vy = 0; d.a = aOf(d); }); },
      draw(t) {
        for (const d of D) {
          if (d.at && t >= d.at) { d.tx = d.nx; d.ty = d.ny; d.tr = d.nr; d.at = 0; }
          d.vx = (d.vx + (d.tx - d.x) * .035) * .84; d.vy = (d.vy + (d.ty - d.y) * .035) * .84; d.x += d.vx; d.y += d.vy; d.r += (d.tr - d.r) * .1;
          d.a += (aOf(d) - d.a) * .08;
          g.fillStyle = col(cOf(d.gi), d.a); disc(d.x, d.y, d.r); g.fill();
        }
        const a = ease((t - ts - 1500) / 700);
        if (shape === 'bars') G.forEach((q, i) => {
          const x = bx0 + i * (bw + gap) + bw / 2, top = base - Math.ceil(q.n / per) * bp;
          g.globalAlpha = a * (focus !== null && focus !== i ? .3 : 1);
          text(shown(q), x, top - 18, kk <= 4 ? 54 : 40, 800, col(cOf(i), 1), 'center', bw + gap - 8);
          text(q.name, x, base + 44, kk <= 4 ? 32 : 26, 600, INK, 'center', bw + gap - 8);
        });
        if (shape === 'grid') {
          const lh = Math.min(92, 520 / kk), fs = kk <= 5 ? 38 : 30;
          G.forEach((q, i) => {
            const y = 215 + i * lh; g.globalAlpha = a * (focus !== null && focus !== i ? .3 : 1);
            g.fillStyle = col(cOf(i), 1); disc(1236, y - fs * .32, 11); g.fill();
            text(q.name, 1264, y, fs, 700, INK, 'left', 380); text(shown(q), 1810, y, fs, 700, col(cOf(i), 1), 'right');
          });
        }
        g.globalAlpha = 1; if (spec.unit) text(String(spec.unit), 110, 136, 28, 500, MUTE);
      }
    };
  },

  /* 2 연표 이동: 시간축을 따라 화면이 움직인다 */
  timeline(E) {
    const { g, spec, col, text, label, box, disc, INK, MUTE, PANEL, vx0, vx1 } = E;
    const EV = scArr(spec.events).filter(e => e && scNum(e.year)).slice(0, 40).map(e => Object.assign({}, e, { year: +e.year, name: String(e.name == null ? '' : e.name) })).sort((a, b) => a.year - b.year);
    if (EV.length < 2) throw new Error('events');
    const lanes = scArr(spec.lanes).length ? spec.lanes.slice(0, 2).map(String) : [''];
    const L = lanes.length, lo = EV[0].year, hi = EV[EV.length - 1].year, ay = L > 1 ? 440 : 540, full = (hi - lo) * 1.3 || 10, idx = [0, 0];
    EV.forEach(e => { e.ln = L > 1 && +e.lane === 1 ? 1 : 0; e.lv = idx[e.ln]++ % 3; });
    const LC = ['hi', E.N.hi === E.N.blue ? 'gold' : 'blue'];
    const cam = { c: (lo + hi) / 2, s: full }; let tg = { c: cam.c, s: cam.s }, foc = null;
    const X = y => 960 + (y - cam.c) / cam.s * 1700;
    return {
      go(s) { tg = { c: scNum(s.year) ? +s.year : (lo + hi) / 2, s: +s.span > 0 ? +s.span : full }; foc = scFocus(s); },
      settle() { cam.c = tg.c; cam.s = tg.s; },
      draw() {
        cam.c += (tg.c - cam.c) * .05; cam.s += (tg.s - cam.s) * .05;
        g.strokeStyle = col('ink', .35); g.lineWidth = 2; g.beginPath(); g.moveTo(vx0, ay); g.lineTo(vx1, ay); g.stroke();
        const iv = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find(v => v >= cam.s / 14) || 2000;
        for (let y = Math.ceil((cam.c - cam.s * .7) / iv) * iv; y <= cam.c + cam.s * .7; y += iv) {
          const x = X(y);
          g.fillStyle = col('bg', .92); g.fillRect(x - 36, ay - 15, 72, 30); text(String(y), x, ay + 9, 24, 500, MUTE, 'center');
        }
        const vis = [];
        for (const e of EV) {
          const x = X(e.year); if (x < vx0 - 220 || x > vx1 + 220) continue;
          const up = e.ln === 0, top = L > 1 ? (up ? 322 - e.lv * 100 : 466 + e.lv * 100) : 408 - e.lv * 114, on = !foc || foc.includes(e.name), c = LC[e.ln];
          vis.push([e, x, up, top, on, c]);
          g.globalAlpha = on ? 1 : .26;
          g.strokeStyle = on && foc ? col(c, .9) : col('ink', .3); g.lineWidth = 2; g.beginPath(); g.moveTo(x, ay + (up ? -15 : 15)); g.lineTo(x, up ? top + 94 : top); g.stroke();
          g.fillStyle = col(c, 1); disc(x, ay + (up ? -15 : 15), 6); g.fill();
        }
        for (const [e, x, up, top, on, c] of vis) {
          g.globalAlpha = 1; box(x - 152, top, 304, 94, 12); g.fillStyle = col('bg', 1); g.fill();
          g.globalAlpha = on ? 1 : .26;
          box(x - 152, top, 304, 94, 12); g.fillStyle = PANEL; g.fill();
          g.strokeStyle = on && foc ? col(c, 1) : col('ink', .22); g.lineWidth = on && foc ? 3.5 : 1.5; g.stroke();
          text(e.when ? String(e.when) : String(Math.trunc(e.year)), x - 132, top + 31, 23, 700, col(c, 1));
          text(e.name, x - 132, top + (e.note ? 59 : 67), 29, 700, INK, 'left', 266);
          if (e.note) text(String(e.note), x - 132, top + 84, 21, 400, MUTE, 'left', 266);
        }
        g.globalAlpha = 1;
        if (L > 1) { g.fillStyle = col(LC[0], 1); label(lanes[0], vx0 + 40, ay - 28, 26); g.fillStyle = col(LC[1], 1); label(lanes[1], vx0 + 40, ay + 48, 26); }
      }
    };
  },

  /* 3 지도 변화: 지점·경로·영역이 위경도 좌표 위에 그려지고, 단계마다 지도가 확대·이동한다.
     바탕은 지도 창고의 위성 지도("region")다. 창고에 없는 범위는 상자 안의 <img>(bounds 범위를 꽉 채운 지도 그림)를 쓰고,
     그림이 없으면 land 윤곽과 경위선을 그린다 */
  map(E) {
    const { g, spec, items, el, col, label, disc, ease, lerp, cl, INK, bw: W_, bh: H_ } = E;
    const u = clamp(Math.min(W_ / 1700, H_ / 760), .55, 1.25);
    const pt = q => Array.isArray(q) && scNum(q[0]) && scNum(q[1]) ? [+q[0], +q[1]] : null;
    const all = [];
    items.forEach(it => {
      it.color = it.color || 'hi';
      if (it.points) it.points = scArr(it.points).map(pt).filter(Boolean);
      if (scNum(it.lon) && scNum(it.lat)) all.push([+it.lon, +it.lat]);
      scArr(it.points).forEach(q => all.push(q));
    });
    const land = scArr(spec.land).map(poly => scArr(poly).map(pt).filter(Boolean)).filter(p => p.length > 2);
    const okB = b => !!b && [b.w, b.e, b.s, b.n].every(scNum) && +b.e > +b.w && +b.n > +b.s;
    const reg = spec.region != null && okB(scMaps()[spec.region]) ? scMaps()[spec.region] : null;
    let B = reg || spec.bounds;
    if (!okB(B)) {
      if (!all.length) throw new Error('bounds');
      const xs = all.map(q => q[0]), ys = all.map(q => q[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), px = Math.max(1.5, (x1 - x0) * .3), py = Math.max(1.5, (y1 - y0) * .3);
      B = { w: x0 - px, e: x1 + px, s: Math.max(-85, y0 - py), n: Math.min(85, y1 + py) };
    }
    B = { w: +B.w, e: +B.e, s: +B.s, n: +B.n };
    const cosv = Math.max(.2, Math.cos((B.s + B.n) / 2 * Math.PI / 180)), asp = W_ / H_;
    const maxSpan = Math.min(B.e - B.w, (B.n - B.s) * asp / cosv), minSpan = maxSpan / 14;
    const target = v => {
      v = v || {};
      const span = clamp(+v.span > 0 ? +v.span : maxSpan, minSpan, maxSpan), hl = span / 2, hv = span * cosv / asp / 2;
      const lon = scNum(v.lon) ? +v.lon : (B.w + B.e) / 2, lat = scNum(v.lat) ? +v.lat : (B.s + B.n) / 2;
      return { lon: Math.min(B.e - hl, Math.max(B.w + hl, lon)), lat: Math.min(B.n - hv, Math.max(B.s + hv, lat)), span };
    };
    function smooth(p) {
      if (p.length < 3) return p.slice();
      const o = [];
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
        for (let j = 0; j < 16; j++) { const w = j / 16, w2 = w * w, w3 = w2 * w; o.push([0, 1].map(m => .5 * (2 * b[m] + (c[m] - a[m]) * w + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * w2 + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * w3))); }
      }
      o.push(p[p.length - 1]); return o;
    }
    items.forEach(it => { if (it.type === 'route') it.path = it.points && it.points.length > 1 ? smooth(it.points) : null; });
    const img = $(':scope > img', el), rimg = reg ? scMapImg(spec.region) : null;
    const okI = m => !!m && m.complete && m.naturalWidth > 0;
    const pic = () => (reg ? (okI(rimg) ? rimg : null) : okI(img) && !isPhSrc(img.getAttribute('src')) ? img : null);
    const credit = spec.credit != null ? String(spec.credit) : reg ? '위성 영상: NASA Blue Marble · 영역과 경로는 개략' : '';
    const bright = c => SC_BRIGHT[c === 'hi' && spec.accent ? spec.accent : c];
    let cam = null, tgt = null;
    const XY = (lon, lat) => { const pp = W_ / cam.span; return [W_ / 2 + (lon - cam.lon) * pp, H_ / 2 - (lat - cam.lat) * pp / cosv]; };
    return {
      full: true,
      go(s) { tgt = target(s.view); if (!cam) cam = Object.assign({}, tgt); },
      settle() { cam = Object.assign({}, tgt); },
      draw(t) {
        for (const kx of ['lon', 'lat', 'span']) cam[kx] += (tgt[kx] - cam[kx]) * .045;
        const im = pic(), step = E.step();
        const halo = im ? 'rgba(3,6,12,.85)' : col('bg', .88), ink = im ? '#fff' : INK, dot = im ? '255,255,255' : E.N.ink.join(',');
        const tint = (c, a) => { if (!im) return col(c, a); const q = c === 'ink' || c === 'white' ? [255, 255, 255] : bright(c); return q ? `rgba(${q[0]},${q[1]},${q[2]},${a})` : col(c, a); };
        if (im) {
          const a = XY(B.w, B.n), b = XY(B.e, B.s);
          g.drawImage(im, a[0], a[1], b[0] - a[0], b[1] - a[1]);
          g.fillStyle = 'rgba(4,8,16,.3)'; g.fillRect(0, 0, W_, H_);
        } else {
          g.fillStyle = col('bg', 1); g.fillRect(0, 0, W_, H_); g.fillStyle = col('blue', .16); g.fillRect(0, 0, W_, H_);
          g.lineJoin = 'round'; g.lineWidth = 2 * u;
          for (const poly of land) {
            g.beginPath(); poly.forEach((q, i) => { const p = XY(q[0], q[1]); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath();
            g.fillStyle = col('bg', .94); g.fill(); g.strokeStyle = col('ink', .42); g.stroke();
          }
          const iv = [1, 2, 5, 10, 15, 30].find(v => v >= cam.span / 7) || 45, hv = cam.span * cosv / asp / 2;
          g.strokeStyle = col('ink', .12); g.lineWidth = 1.5; g.font = `500 ${Math.round(20 * u)}px ${E.FONT}`; g.fillStyle = col('ink', .45);
          for (let x = Math.ceil((cam.lon - cam.span / 2) / iv) * iv; x <= cam.lon + cam.span / 2; x += iv) {
            const p = XY(x, cam.lat); g.beginPath(); g.moveTo(p[0], 0); g.lineTo(p[0], H_); g.stroke();
            g.textAlign = 'left'; g.fillText(Math.abs(x) + '°' + (x < 0 ? 'W' : 'E'), p[0] + 6 * u, 24 * u);
          }
          for (let y = Math.ceil((cam.lat - hv) / iv) * iv; y <= cam.lat + hv; y += iv) {
            const p = XY(cam.lon, y); g.beginPath(); g.moveTo(0, p[1]); g.lineTo(W_, p[1]); g.stroke();
            g.textAlign = 'left'; g.fillText(Math.abs(y) + '°' + (y < 0 ? 'S' : 'N'), 8 * u, p[1] - 6 * u);
          }
        }
        const ppLat = W_ / cam.span / cosv;
        for (const it of items) {
          if (it.si > step || it.type !== 'area') continue;
          const p = ease((t - it.t0) / 1700); if (p <= 0) continue;
          g.fillStyle = tint(it.color, .3); g.strokeStyle = tint(it.color, .95 * p); g.lineWidth = 2.5 * u;
          let cx, cy, ly = 10 * u;
          if (it.points && it.points.length > 2) {
            const pts = it.points.map(q => XY(q[0], q[1])), path = () => { g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); };
            cx = pts.reduce((a, q) => a + q[0], 0) / pts.length; cy = pts.reduce((a, q) => a + q[1], 0) / pts.length;
            const far = Math.max(...pts.map(q => Math.hypot(q[0] - cx, q[1] - cy)));
            path(); g.save(); g.clip(); disc(cx, cy, far * p); g.fill(); g.restore(); path(); g.stroke();
          } else if (scNum(it.lon) && scNum(it.lat) && +it.km > 0) {
            const c = XY(+it.lon, +it.lat); cx = c[0]; cy = c[1];
            const rr = +it.km / 111.32 * ppLat; ly = rr + 34 * u;
            disc(cx, cy, rr * p); g.fill(); g.stroke();
          } else continue;
          if (it.name) { g.globalAlpha = ease((t - it.t0 - 600) / 700); g.fillStyle = tint(it.color, 1); label(String(it.name), cx, cy + ly, Math.round(30 * u), 'center', halo); g.globalAlpha = 1; }
        }
        for (const it of items) {
          if (it.si > step || it.type !== 'route' || !it.path) continue;
          const p = cl((t - it.t0) / 2600); if (p <= 0) continue;
          const pts = it.path.map(q => XY(q[0], q[1])), f = (1 - Math.pow(1 - p, 2)) * (pts.length - 1), n = Math.floor(f), w = f - n;
          const end = n >= pts.length - 1 ? pts[pts.length - 1] : [lerp(pts[n][0], pts[n + 1][0], w), lerp(pts[n][1], pts[n + 1][1], w)];
          g.lineCap = g.lineJoin = 'round'; g.shadowColor = tint(it.color, .9); g.shadowBlur = im ? 16 : 0; g.strokeStyle = tint(it.color, .95); g.lineWidth = 4.5 * u;
          g.beginPath(); for (let i = 0; i <= Math.min(n, pts.length - 1); i++) { if (i) g.lineTo(pts[i][0], pts[i][1]); else g.moveTo(pts[i][0], pts[i][1]); } g.lineTo(end[0], end[1]); g.stroke();
          g.shadowBlur = 0; g.fillStyle = `rgba(${dot},1)`;
          if (p < 1) { disc(end[0], end[1], 7 * u); g.fill(); }
          else for (let j = 0; j < 7; j++) {
            const a = ((t - it.t0) * .00011 + j / 7) % 1 * (pts.length - 1), i = Math.floor(a), q = pts[i], q2 = pts[Math.min(pts.length - 1, i + 1)];
            disc(lerp(q[0], q2[0], a - i), lerp(q[1], q2[1], a - i), 4 * u); g.fill();
          }
          if (it.name) { const m = pts[Math.floor(pts.length / 2)]; g.globalAlpha = ease((t - it.t0 - 1400) / 700); g.fillStyle = tint(it.color, 1); label(String(it.name), m[0], m[1] - 18 * u, Math.round(28 * u), 'center', halo); g.globalAlpha = 1; }
        }
        for (const it of items) {
          if (it.si > step || it.type !== 'place' || !scNum(it.lon) || !scNum(it.lat)) continue;
          const p = ease((t - it.t0) / 600); if (p <= 0) continue;
          const q = XY(+it.lon, +it.lat), x = q[0], y = q[1], pulse = ((t - it.t0) % 2400) / 2400;
          g.strokeStyle = `rgba(${dot},${.7 * (1 - pulse)})`; g.lineWidth = 2 * u; disc(x, y, (8 + 26 * pulse) * u); g.stroke();
          g.fillStyle = `rgba(${dot},1)`; disc(x, y, 8 * u * p); g.fill();
          g.strokeStyle = halo; g.lineWidth = 2 * u; g.stroke();
          g.globalAlpha = p; const left = it.side === 'left' || x > W_ - 260 * u;
          g.fillStyle = ink; label(String(it.name || ''), x + (left ? -18 : 18) * u, y + 11 * u, Math.round(32 * u), left ? 'right' : 'left', halo); g.globalAlpha = 1;
        }
        if (credit) { g.fillStyle = im ? 'rgba(255,255,255,.78)' : col('ink', .6); label(credit, W_ - 16 * u, H_ - 14 * u, Math.round(20 * u), 'right', halo); }
      }
    };
  },

  /* 4 관계망: 노드가 뜨고 선이 이어진다 */
  network(E) {
    const { g, items, col, text, label, box, ease, lerp, cl, INK, PANEL, FONT } = E;
    const nodes = {}, links = [];
    items.forEach(it => {
      if (it.type === 'node' && it.id != null) { it.id = String(it.id); it.name = String(it.name == null ? it.id : it.name); it.px = 250 + cl((+it.x || 0) / 100) * 1420; it.py = 205 + cl((+it.y || 0) / 100) * 470; nodes[it.id] = it; }
      else if (it.type === 'link') links.push(it);
    });
    if (!Object.keys(nodes).length) throw new Error('nodes');
    const edge = (n, tx, ty) => { const dx = tx - n.px, dy = ty - n.py, k = Math.min((n.w / 2 + 10) / Math.abs(dx || 1e-6), 48 / Math.abs(dy || 1e-6)); return [n.px + dx * k, n.py + dy * k]; };
    let foc = null;
    return {
      go(s) { foc = scFocus(s); },
      settle() {},
      draw(t) {
        const step = E.step();
        g.font = `700 34px ${FONT}`; for (const id in nodes) nodes[id].w = g.measureText(nodes[id].name).width + 60;
        for (const l of links) {
          const a = nodes[l.from], b = nodes[l.to]; if (l.si > step || !a || !b || a.si > step || b.si > step) continue;
          const p = ease((t - l.t0) / 900); if (p <= 0) continue;
          const p1 = edge(a, b.px, b.py), p2 = edge(b, a.px, a.py), x1 = p1[0], y1 = p1[1], x2 = p2[0], y2 = p2[1], xe = lerp(x1, x2, p), ye = lerp(y1, y2, p);
          const c = l.kind === 'rival' ? 'red' : l.kind === 'cause' ? 'hi' : 'ink', dim = foc && !(foc.includes(String(l.from)) && foc.includes(String(l.to))) ? .18 : 1;
          g.globalAlpha = dim; g.strokeStyle = col(c, c === 'ink' ? .55 : .95); g.lineWidth = l.kind === 'cause' ? 5.5 : 3.5; g.lineCap = 'round';
          g.setLineDash(l.kind === 'rival' ? [16, 12] : []); g.beginPath(); g.moveTo(x1, y1); g.lineTo(xe, ye); g.stroke(); g.setLineDash([]);
          if (l.kind === 'cause' && p > .9) {
            const an = Math.atan2(y2 - y1, x2 - x1); g.fillStyle = col(c, 1); g.beginPath(); g.moveTo(x2, y2);
            g.lineTo(x2 - 24 * Math.cos(an - .42), y2 - 24 * Math.sin(an - .42)); g.lineTo(x2 - 24 * Math.cos(an + .42), y2 - 24 * Math.sin(an + .42)); g.closePath(); g.fill();
          }
          if (l.label && p > .6) { g.globalAlpha = dim * ease((p - .6) * 4); g.fillStyle = col(c, 1); label(String(l.label), (x1 + x2) / 2, (y1 + y2) / 2 - 12, 26, 'center'); }
        }
        for (const id in nodes) {
          const n = nodes[id]; if (n.si > step) continue; const p = ease((t - n.t0) / 600); if (p <= 0) continue;
          g.globalAlpha = p * (foc && !foc.includes(id) ? .25 : 1);
          box(n.px - n.w / 2, n.py - 38 + (1 - p) * 14, n.w, 76, 38); g.fillStyle = PANEL; g.fill(); g.strokeStyle = col(n.color || 'blue', 1); g.lineWidth = 4; g.stroke();
          text(n.name, n.px, n.py + 12 + (1 - p) * 14, 34, 700, INK, 'center');
        }
        g.globalAlpha = 1;
      }
    };
  },

  /* 5 전후 변형: 같은 상자가 새 구조로 옮겨 간다 */
  morph(E) {
    const { g, spec, N, col, text, label, box, ease, INK, MUTE, PANEL } = E;
    const B = scArr(spec.boxes).filter(b => b && b.id != null).slice(0, 16).map(b => Object.assign({}, b, { id: String(b.id), name: String(b.name == null ? b.id : b.name), x: 960, y: 420, w: 260, al: 0 }));
    if (!B.length) throw new Error('boxes');
    const byId = {}; B.forEach(b => { byId[b.id] = b; });
    const lay = st => {
      const rows = {}; B.forEach(b => { if (Number.isInteger(b[st])) (rows[b[st]] = rows[b[st]] || []).push(b); });
      const nR = Math.max(0, ...Object.keys(rows).map(Number)) + 1, rh = Math.min(172, 500 / nR), out = {};
      Object.keys(rows).forEach(r => { const list = rows[r], sp = Math.min(480, 1640 / list.length); list.forEach((b, i) => { out[b.id] = { x: 960 + (i - (list.length - 1) / 2) * sp, y: 236 + r * rh, w: Math.min(440, sp - 36) }; }); });
      return out;
    };
    const LA = lay('a'), LB = lay('b'); let st = '', foc = null, ts = 0;
    const lost = B.filter(b => LA[b.id] && !LB[b.id]), GONE = {}; lost.forEach((b, i) => { GONE[b.id] = { x: 960 + (i - (lost.length - 1) / 2) * 460, y: 742, w: 400 }; });
    B.forEach(b => { const q = LA[b.id] || LB[b.id]; if (q) { b.x = q.x; b.y = q.y; b.w = q.w; } });
    const L = spec.labels || {};
    return {
      go(s, i, prev, now) { const ns = s.state === 'b' ? 'b' : 'a'; if (ns !== st) { st = ns; ts = now; } foc = scFocus(s); },
      draw(t) {
        const Lc = st === 'a' ? LA : LB;
        B.forEach((b, i) => {
          const p = Lc[b.id], q = p || (st === 'b' ? GONE[b.id] : LB[b.id]) || LA[b.id]; if (!q) return;
          const k = t - ts > i * 90 ? .07 : 0; b.x += (q.x - b.x) * k; b.y += (q.y - b.y) * k; b.w += (q.w - b.w) * k;
          b.al += ((p ? (foc && !foc.includes(b.id) ? .3 : 1) : st === 'b' ? .6 : 0) - b.al) * .07;
        });
        B.forEach(b => {
          const pa = byId[st === 'a' ? b.parentA : b.parentB]; if (!pa || !Lc[b.id] || !Lc[pa.id]) return;
          g.globalAlpha = Math.min(b.al, pa.al) * ease((t - ts - 700) / 800); g.strokeStyle = col('ink', .45); g.lineWidth = 2.5;
          const my = (pa.y + b.y) / 2; g.beginPath(); g.moveTo(pa.x, pa.y + 60); g.lineTo(pa.x, my); g.lineTo(b.x, my); g.lineTo(b.x, b.y - 60); g.stroke();
        });
        B.forEach(b => {
          if (b.al < .01) return; const gone = !Lc[b.id], fresh = st === 'b' && !LA[b.id] && !gone;
          g.globalAlpha = b.al; box(b.x - b.w / 2, b.y - 60, b.w, 120, 16); g.fillStyle = PANEL;
          if (fresh) { g.shadowColor = col('hi', .9); g.shadowBlur = 22 + 10 * Math.sin(t * .004); } g.fill(); g.shadowBlur = 0;
          g.setLineDash(gone ? [10, 8] : []); g.strokeStyle = col(fresh ? 'hi' : (b.color || 'blue'), 1); g.lineWidth = 3.5; g.stroke(); g.setLineDash([]);
          text(b.name, b.x, b.y + (b.note ? -4 : 16), 46, 700, INK, 'center', b.w - 24); if (b.note) text(String(b.note), b.x, b.y + 38, 30, 500, MUTE, 'center', b.w - 20);
          // v4.2: '새로 생김'·'없어짐' 꼬리표는 상자 오른쪽 위 모서리 칩으로 (아래 줄 상자에 가려지지 않게)
          if (gone || fresh) {
            const tg = String(gone ? (L.gone || '없어짐') : (L.fresh || '새로 생김')); g.font = `800 28px ${E.FONT}`;
            const tw = g.measureText(tg).width + 34, tx = b.x + b.w / 2 - 18 - tw, ty = b.y - 60 - 30;
            g.globalAlpha = b.al; box(tx, ty, tw, 40, 20); g.fillStyle = col(gone ? 'red' : 'hi', 1); g.fill();
            text(tg, tx + tw / 2, ty + 30, 28, 800, col('bg', 1), 'center');
          }
        });
        // v4.0: 지금 상태 이름표를 왼쪽 위 큰 색 칩으로 (바뀌기 전 = 파랑, 바뀐 뒤 = 강조색)
        const nm = String((st === 'a' ? L.a : L.b) || (st === 'a' ? '바뀌기 전' : '바뀐 뒤')), cc = N[st === 'a' ? L.colorA : L.colorB] ? (st === 'a' ? L.colorA : L.colorB) : (st === 'a' ? 'blue' : 'hi'), la = ease((t - ts) / 500);
        g.font = `800 48px ${E.FONT}`; const cw = g.measureText(nm).width + 56, cx = Math.max(E.vx0 + 24, 60);
        g.globalAlpha = la; box(cx - (1 - la) * 30, 96, cw, 80, 12); g.fillStyle = col(cc, 1); g.fill(); text(nm, cx - (1 - la) * 30 + 28, 153, 48, 800, col('bg', 1), 'left'); g.globalAlpha = 1;
      }
    };
  },

  /* 6 사료 클로즈업: 전체를 보여 주고 한 구절로 다가간다 */
  source(E) {
    const { g, spec, col, text, box, ease, lerp, INK, MUTE, FONT } = E;
    const d = spec.doc || {}, LN = scArr(d.lines).map(String).filter(Boolean).slice(0, 12);
    if (!LN.length) throw new Error('doc');
    const F2 = spec.font === 'serif' ? '"Noto Serif KR", "Nanum Myeongjo", "Batang", serif' : FONT;
    const n = LN.length, fs = Math.min(48, Math.floor(480 / (n * 1.62))), lh = fs * 1.62, top = 215, X0 = 410, PW = 1100;
    let z = 1, zt = 1, cy = 450, cyt = 450, cur = null, ts = 0;
    return {
      go(s, i, prev, now) { cur = Number.isInteger(s.line) && LN[s.line] != null ? s : null; zt = cur ? 1.3 : 1; cyt = cur ? top + s.line * lh + lh / 2 : 450; ts = now; },
      settle() { z = zt; cy = cyt; },
      draw(t) {
        z += (zt - z) * .05; cy += (cyt - cy) * .05;
        g.save(); g.translate(960, 450); g.scale(z, z); g.translate(-960, -cy);
        box(X0 - 64, top - 64, PW + 128, n * lh + 150, 10); g.fillStyle = col('ink', .06); g.fill(); g.strokeStyle = col('ink', .28); g.lineWidth = 1.5; g.stroke();
        const dimA = cur ? lerp(1, .2, ease((t - ts) / 600)) : 1;
        LN.forEach((s, i) => {
          const y = top + i * lh + fs * .82, on = cur && cur.line === i;
          if (on) {
            g.font = `500 ${fs}px ${F2}`;
            const ph = cur.phrase && s.includes(cur.phrase) ? String(cur.phrase) : s, x1 = X0 + g.measureText(s.slice(0, s.indexOf(ph))).width, w = g.measureText(ph).width, p = ease((t - ts - 500) / 900);
            g.fillStyle = col('hi', .3); g.fillRect(x1 - 6, y - fs * .9, (w + 12) * p, fs * 1.22); g.fillStyle = col('hi', 1); g.fillRect(x1, y + fs * .2, w * p, 4);
          }
          g.globalAlpha = on ? 1 : dimA; text(s, X0, y, fs, 500, INK, 'left', 0, F2); g.globalAlpha = 1;
        });
        g.globalAlpha = dimA; text([d.title, d.meta].filter(Boolean).join(' · '), X0, top + n * lh + 46, 24, 500, MUTE); g.globalAlpha = 1;
        g.restore();
      }
    };
  },

  /* 7 흐름 입자: 띠의 굵기가 양이다 */
  flow(E) {
    const { g, spec, items, N, col, text, disc, ease, lerp, INK, MUTE } = E;
    const F = items.filter(it => it.from != null && it.to != null && +it.amount > 0), Ln = [], Rn = [];
    if (!F.length) throw new Error('flows');
    F.forEach(f => { f.from = String(f.from); f.to = String(f.to); f.amount = +f.amount; if (!Ln.includes(f.from)) Ln.push(f.from); if (!Rn.includes(f.to)) Rn.push(f.to); });
    const tot = (names, key) => names.map(nm => F.filter(f => f[key] === nm).reduce((a, f) => a + f.amount, 0)), LS = tot(Ln, 'from'), RS = tot(Rn, 'to');
    const GAP = 24, sum = a => a.reduce((x, y) => x + y, 0) || 1, sc = Math.min((500 - GAP * (Ln.length - 1)) / sum(LS), (500 - GAP * (Rn.length - 1)) / sum(RS));
    const stack = S_ => { const hs = S_.map(v => Math.max(18, v * sc)); let y = 440 - (sum(hs) + GAP * (S_.length - 1)) / 2; return hs.map(hh => { const o = { y, h: hh, used: 0 }; y += hh + GAP; return o; }); };
    const LP = stack(LS), RP = stack(RS), maxA = Math.max(...F.map(f => f.amount), 1), XL = 470, XR = 1330, rnd = scRand(11);
    const amt = v => (Math.round(v * 10) / 10).toLocaleString('en-US') + (spec.suffix || '');
    F.forEach((f, i) => {
      const a = LP[Ln.indexOf(f.from)], b = RP[Rn.indexOf(f.to)]; f.th = Math.max(3, f.amount * sc);
      const one = (key, nm) => F.filter(q => q[key] === nm).length === 1;
      f.y1 = one('from', f.from) ? a.y + a.h / 2 : a.y + a.used + f.th / 2; a.used += f.th; f.y2 = one('to', f.to) ? b.y + b.h / 2 : b.y + b.used + f.th / 2; b.used += f.th;
      f.c = N[f.color] ? f.color : SC_PAL[i % 6];
      f.seed = Array.from({ length: Math.max(2, Math.round(f.amount / maxA * 44)) }, () => [rnd(), rnd() - .5]);
    });
    const at = (f, w) => [lerp(XL, XR, w), lerp(f.y1, f.y2, w * w * (3 - 2 * w))];
    let foc = null;
    return {
      go(s) { foc = scFocus(s); },
      settle() {},
      draw(t) {
        const step = E.step(), vis = F.filter(f => f.si <= step);
        for (const f of vis) {
          const p = ease((t - f.t0) / 1500); if (p <= 0) continue; const dim = foc && !foc.includes(f.to) && !foc.includes(f.from) ? .22 : 1;
          g.strokeStyle = col(f.c, .3 * dim); g.lineWidth = f.th; g.lineCap = 'butt'; g.beginPath();
          for (let w = 0; w <= p + .001; w += .025) { const q = at(f, Math.min(w, p)); if (w) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); } g.stroke();
          g.fillStyle = col(f.c, .95 * dim);
          for (const sd of f.seed) { const w = (t * .00008 * (.6 + sd[0] * .8) + sd[0]) % 1; if (w > p) continue; const q = at(f, w); disc(q[0], q[1] + sd[1] * f.th * .82, 3.2); g.fill(); }
        }
        Ln.forEach((nm, i) => { const o = LP[i]; g.fillStyle = col('ink', .9); g.fillRect(XL - 20, o.y, 12, o.h); text(nm, XL - 40, o.y + o.h / 2 + 12, 36, 700, INK, 'right', 400); });
        Rn.forEach((nm, i) => {
          const fl = vis.filter(f => f.to === nm); if (!fl.length) return; const o = RP[i], a = ease((t - fl[0].t0 - 900) / 700), dim = foc && !foc.includes(nm) ? .3 : 1;
          g.globalAlpha = a * dim; g.fillStyle = col(fl[0].c, 1); g.fillRect(XR + 8, o.y, 12, o.h);
          text(nm, XR + 40, o.y + o.h / 2 + 11, 31, 700, INK); const w = g.measureText(nm).width;
          text(fl[0].label ? String(fl[0].label) : amt(fl.reduce((x, f) => x + f.amount, 0)), XR + 58 + w, o.y + o.h / 2 + 11, 29, 700, col(fl[0].c, 1)); g.globalAlpha = 1;
        });
        if (spec.unit) text(String(spec.unit), 110, 136, 28, 500, MUTE);
      }
    };
  },

  /* 8 갈림길: 선택지가 갈라지고, 반의 선택과 실제 역사를 견준다 */
  fork(E) {
    const { g, spec, col, text, label, wrap, box, disc, ease, INK, MUTE, PANEL, FONT } = E;
    const O = scArr(spec.options).filter(o => o && o.name).slice(0, 4), k = O.length, act = spec.actual;
    if (k < 2) throw new Error('options');
    const ys = O.map((_, i) => 215 + i * (440 / (k - 1))), LV = { situation: 0, options: 1, actual: 2 }, L = spec.labels || {};
    let lv = -1, pick = null; const tl = [0, 0, 0];
    const bz = (i, w) => { const v = 1 - w, y = ys[i]; return [v * v * v * 640 + 3 * v * v * w * 850 + 3 * v * w * w * 850 + w * w * w * 1050, v * v * v * 435 + 3 * v * v * w * 435 + 3 * v * w * w * y + w * w * w * y]; };
    return {
      go(s, i, prev, now) { const nl = LV[s.show] == null ? 0 : LV[s.show]; if (nl !== lv) { for (let j = Math.max(0, lv + 1); j <= nl; j++) tl[j] = now; lv = nl; } },
      settle() {},
      click(x, y) { if (lv !== 1) return false; const i = ys.findIndex(v => x >= 1070 && x <= 1800 && Math.abs(y - v) <= 54); if (i < 0) return false; pick = pick === i ? null : i; return true; },
      draw(t) {
        const p0 = ease((t - tl[0]) / 900); g.lineCap = 'round'; g.strokeStyle = col('gray', .9); g.lineWidth = 8; g.beginPath(); g.moveTo(130, 435); g.lineTo(130 + 510 * p0, 435); g.stroke();
        g.globalAlpha = ease((t - tl[0] - 300) / 800); g.font = `500 31px ${FONT}`; const sl = wrap(String(spec.situation || ''), 480);
        sl.forEach((ln, i) => text(ln, 130, 396 - (sl.length - 1 - i) * 45, 31, 500, INK)); g.globalAlpha = 1;
        if (lv >= 1) O.forEach((o, i) => {
          const p = ease((t - tl[1] - i * 220) / 900); if (p <= 0) return; const isAct = lv >= 2 && i === act, off = lv >= 2 && i !== act;
          g.strokeStyle = isAct ? col('hi', 1) : col('gray', off ? .25 : .9); g.lineWidth = isAct ? 10 : 7;
          if (isAct) { g.shadowColor = col('hi', .9); g.shadowBlur = 20; }
          g.beginPath(); for (let w = 0; w <= p + .001; w += .04) { const q = bz(i, Math.min(w, p)); if (w) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); } g.stroke(); g.shadowBlur = 0;
          g.globalAlpha = p * (off ? .4 : 1); box(1070, ys[i] - 54, 740, 108, 16); g.fillStyle = PANEL; g.fill();
          g.strokeStyle = isAct ? col('hi', 1) : pick === i ? col('blue', 1) : col('ink', .25); g.lineWidth = isAct || pick === i ? 4.5 : 1.5; g.stroke();
          text(String(o.name), 1100, ys[i] + (o.note ? -6 : 12), 34, 700, INK, 'left', 680); if (o.note) text(String(o.note), 1100, ys[i] + 32, 24, 400, MUTE, 'left', 680);
          g.globalAlpha = p; let tx = 1794;
          if (isAct) { g.fillStyle = col('hi', 1); label(String(L.actual || '실제 역사'), tx, ys[i] - 64, 25, 'right'); tx -= 140; }
          if (pick === i) { g.fillStyle = col('blue', 1); label(String(L.pick || '우리 반의 선택'), tx, ys[i] - 64, 25, 'right'); }
          g.globalAlpha = 1;
        });
        g.fillStyle = col('hi', 1); disc(640, 435, 11 * p0); g.fill();
        if (lv >= 2 && O[act]) { const q = bz(act, ease((t - tl[2]) / 1500)); g.fillStyle = INK; disc(q[0], q[1], 9); g.fill(); }
      }
    };
  }
};

// 상자에 장면을 올린다. live면 움직이고(지금 보는 슬라이드), 아니면 한 장면만 그려 둔다(쉬는 슬라이드·썸네일·인쇄).
// state: 보여 줄 칸(-1은 마지막 칸, null은 재생을 기다리는 빈 화면)
function sceneMount(el, cv, state, live) {
  const old = SCENES.get(el); if (old) old.dead = true;
  SCENES.delete(el);
  cv = cv || $(':scope > canvas.hz-sc-cv', el);
  if (!cv) return null;
  const onDeck = el.isConnected && !!el.closest('#deck');
  const wait = state == null;
  if (!onDeck) live = false;
  const bw = el.clientWidth || num(el.style.width), bh = el.clientHeight || num(el.style.height);
  if (bw < 20 || bh < 20) return null;
  const R = onDeck ? clamp(scale * (window.devicePixelRatio || 1), 1, 2) : .5;
  cv.width = Math.round(bw * R); cv.height = Math.round(bh * R);
  cv.classList.remove('hz-sc-wait');
  const g = cv.getContext('2d');
  const th = sceneTheme(el), N = th.N, FONT = th.font;
  const col = (c, a) => { const q = N[c] || N.hi; return `rgba(${q[0]},${q[1]},${q[2]},${a})`; };
  const fail = err => {
    const hint = err && /^[a-z]{2,12}$/i.test(String(err.message || '')) ? String(err.message) : '';
    try {
      g.setTransform(R, 0, 0, R, 0, 0); g.clearRect(0, 0, bw, bh); g.globalAlpha = 1; g.setLineDash([10, 8]); g.strokeStyle = `rgba(${N.mute.join(',')},.8)`; g.lineWidth = 3; g.strokeRect(6, 6, bw - 12, bh - 12); g.setLineDash([]);
      g.font = `600 ${Math.max(18, Math.min(30, bw / 28))}px ${FONT}`; g.textAlign = 'center'; g.fillStyle = `rgba(${N.mute.join(',')},1)`;
      g.fillText(hint ? '장면 자료(JSON)를 읽지 못했어요 · "' + hint + '" 부분이 비었거나 모자랍니다' : '장면 자료(JSON)를 읽지 못했어요 · kind와 steps를 확인하세요', bw / 2, bh / 2, bw - 40);
    } catch (e) { /* 무시 */ }
  };
  const spec = sceneSpec(el);
  N.hi = (spec && N[spec.accent]) || N.accent;
  if (!spec || !SCENE_KIND[spec.kind]) { fail(); return null; }
  const steps = spec.steps.map(s => (s && typeof s === 'object' ? s : {}));
  const k = Math.min(bw / 1920, bh / 700), ox = (bw - 1920 * k) / 2, oy = (bh - 700 * k) / 2 - 100 * k;
  const cl = x => Math.min(1, Math.max(0, x)), ease = x => 1 - Math.pow(1 - cl(x), 3), lerp = (a, b, w) => a + (b - a) * w;
  const text = (s, x, y, size, weight, fill, align, maxW, font) => { g.font = `${weight} ${size}px ${font || FONT}`; g.textAlign = align || 'left'; g.fillStyle = fill; if (maxW) g.fillText(s, x, y, maxW); else g.fillText(s, x, y); };
  const label = (s, x, y, size, align, halo) => { g.font = `700 ${size}px ${FONT}`; g.textAlign = align || 'left'; g.lineJoin = 'round'; g.strokeStyle = halo || col('bg', .88); g.lineWidth = size * .24; g.strokeText(s, x, y); g.fillText(s, x, y); };
  const wrap = (s, maxW) => { const out = []; let line = ''; for (const w of String(s).split(' ')) { const tt = line ? line + ' ' + w : w; if (line && g.measureText(tt).width > maxW) { out.push(line); line = w; } else line = tt; } out.push(line); return out; };
  const box = (x, y, w, hh, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, hh, r); else g.rect(x, y, w, hh); };
  const disc = (x, y, r) => { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, 6.2832); };
  const items = [];
  steps.forEach((s, si) => scArr(s.add).forEach(e => { if (e && typeof e === 'object') items.push(Object.assign({}, e, { si, t0: 0 })); }));
  const p = { el, cv, live, dead: false, step: -1, off: 0, n: steps.length, looping: false };
  const E = { el, g, spec: Object.assign({}, spec, { steps }), items, N, FONT, cl, ease, lerp, col, text, label, wrap, box, disc, bw, bh, step: () => p.step,
    vx0: -ox / k, vx1: (bw - ox) / k, INK: col('ink', 1), MUTE: col('mute', 1), PANEL: col('panel', .97), dark: th.dark };
  let K;
  try { K = SCENE_KIND[spec.kind](E); } catch (e) { fail(e); return null; }
  const clock = () => performance.now() + p.off;
  const frame = t => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.globalAlpha = 1; g.shadowBlur = 0; g.setLineDash([]); g.lineCap = 'butt';
    if (K.full) g.setTransform(R, 0, 0, R, 0, 0); else g.setTransform(R * k, 0, 0, R * k, R * ox, R * oy);
    K.draw(t);
    g.globalAlpha = 1; g.shadowBlur = 0; g.setLineDash([]);
  };
  const safe = t => { try { frame(t); return true; } catch (e) { p.dead = true; fail(); return false; } };
  p.go = n => {
    if (p.dead) return;
    n = clamp(n < 0 ? steps.length - 1 : n, 0, steps.length - 1);
    const now = clock(), prev = p.step; let c = 0;
    items.forEach(it => { if (it.si > prev && it.si <= n) it.t0 = now + 500 + (c++) * 220; });
    p.step = n;
    try { K.go(steps[n], n, prev, now); } catch (e) { p.dead = true; fail(); }
  };
  // 움직임을 건너뛰고 다 끝난 모습으로
  p.settle = () => {
    if (p.dead || p.step < 0) return;
    if (K.settle) K.settle();
    const t = clock() + 20000, n = K.settle ? 2 : 140;
    for (let i = 1; i <= n; i++) if (!safe(t + i * 50)) return;
    p.off += 20000 + n * 50;
  };
  p.loop = () => {
    if (p.looping || p.dead) return; p.looping = true;
    const tick = () => {
      if (p.dead || !cv.isConnected) { p.looping = false; return; }
      if (p.step >= 0 && !safe(clock())) return;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  p.click = (cx, cy) => {
    if (!K.click || p.step < 0 || p.dead) return false;
    const r = cv.getBoundingClientRect(); if (!r.width || !r.height) return false;
    const x = (cx - r.left) / r.width * bw, y = (cy - r.top) / r.height * bh;
    return !!K.click(K.full ? x : (x - ox) / k, K.full ? y : (y - oy) / k);
  };
  SCENES.set(el, p);
  if (live && wait) cv.classList.add('hz-sc-wait');
  else { p.go(wait ? 0 : state); p.settle(); }
  if (live && strength() !== 'off') p.loop();
  return p;
}
// 장면을 i번째 칸으로 옮긴다 ('다음'·'이전')
function sceneGo(el, i) {
  let p = SCENES.get(el);
  if (!p || p.dead || !p.live) { p = sceneMount(el, null, i, true); return 0; }
  p.cv.classList.remove('hz-sc-wait');
  p.go(i);
  if (strength() === 'off') { p.settle(); return 0; }
  return 1400;
}
// 갈림길 선택지처럼 장면 안에서 누르는 곳
let scPt = null;
if (deck) deck.addEventListener('pointerdown', e => { scPt = { x: e.clientX, y: e.clientY }; }, true);
function sceneTap(target) {
  const el = target.closest(SC_SEL), p = el && SCENES.get(el);
  return !!(p && p.live && !p.dead && scPt && p.click(scPt.x, scPt.y));
}
window.addEventListener('beforeprint', () => { $$('#deck ' + SC_SEL).forEach(el => { const p = SCENES.get(el); if (!p || p.dead || p.step < 0) decorate(el); }); });

/* ------------------------------------------------------------------ */
/* 모션 장면 2 (§4.7): 주제의 '주인공 사물'이 움직이는 장면들            */
/* pass seats shift patch cycle strata ladder throne grow streams stack */
/* scale counter tree pyramid tug                                       */
/* 모든 장면은 steps[0..i]만 보고 i번째 칸의 모습을 정한다(어느 칸으로    */
/* 바로 들어가도 같은 그림). 움직임은 시간의 함수라서 건너뛸 수 있다.     */
/* ------------------------------------------------------------------ */
// 시간만으로 정해지는 값: set으로 목표를 바꾸면 지금 값에서 새 값으로 부드럽게 옮겨 간다
function scTw() {
  const m = new Map();
  const val = (c, t) => { const x = (t - c.t0) / c.d, e = x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3); return c.a + (c.b - c.a) * e; };
  return {
    set(k, v, now, d, delay, from) { const c = m.get(k); m.set(k, { a: c ? val(c, now) : (from == null ? v : from), b: v, t0: now + (delay || 0), d: d || 900 }); },
    get(k, t, dflt) { const c = m.get(k); return c ? val(c, t) : (dflt == null ? 0 : dflt); },
    has(k) { return m.has(k); }
  };
}
// 몫 나누기: 비율(ws)대로 total개를 정수로 나눈다 (큰 나머지부터)
function scShare(ws, total) {
  const sum = ws.reduce((a, b) => a + Math.max(0, +b || 0), 0) || 1, raw = ws.map(w => Math.max(0, +w || 0) / sum * total), out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(q => { if (left > 0) { out[q[1]]++; left--; } });
  return out;
}
const scFmt = v => (Math.round(v * 10) / 10).toLocaleString('en-US');
// 작은 그림 기호. (x, y)가 가운데, s가 크기. fill로 칠하고 line으로 선을 긋는다
function scIcon(g, kind, x, y, s, fill, line) {
  const h = s / 2, P = (...a) => { g.beginPath(); a.forEach((q, i) => (i ? g.lineTo(x + q[0] * h, y + q[1] * h) : g.moveTo(x + q[0] * h, y + q[1] * h))); g.closePath(); };
  const L = (...a) => { g.beginPath(); for (let i = 0; i < a.length; i += 2) { g.moveTo(x + a[i][0] * h, y + a[i][1] * h); g.lineTo(x + a[i + 1][0] * h, y + a[i + 1][1] * h); } g.stroke(); };
  g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = Math.max(1.5, s * .045); g.fillStyle = fill; g.strokeStyle = line;
  if (kind === 'doc') {
    P([-.62, -.9], [.3, -.9], [.62, -.56], [.62, .9], [-.62, .9]); g.fill(); g.stroke();
    L([.3, -.9], [.3, -.56], [.3, -.56], [.62, -.56], [-.36, -.2], [.36, -.2], [-.36, .16], [.36, .16], [-.36, .52], [.1, .52]);
  } else if (kind === 'sack') {
    g.beginPath(); g.moveTo(x - .3 * h, y - .56 * h); g.bezierCurveTo(x - 1.1 * h, y - .1 * h, x - .95 * h, y + .95 * h, x, y + .92 * h); g.bezierCurveTo(x + .95 * h, y + .95 * h, x + 1.1 * h, y - .1 * h, x + .3 * h, y - .56 * h); g.closePath(); g.fill(); g.stroke();
    P([-.3, -.56], [-.5, -.95], [.5, -.95], [.3, -.56]); g.fill(); g.stroke(); L([-.34, -.56], [.34, -.56]);
  } else if (kind === 'person') {
    g.beginPath(); g.arc(x, y - .48 * h, .36 * h, 0, 6.2832); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - .72 * h, y + .9 * h); g.bezierCurveTo(x - .72 * h, y - .2 * h, x + .72 * h, y - .2 * h, x + .72 * h, y + .9 * h); g.closePath(); g.fill(); g.stroke();
  } else if (kind === 'house') {
    P([-.95, -.12], [0, -.92], [.95, -.12], [.7, -.12], [.7, .88], [-.7, .88], [-.7, -.12]); g.fill(); g.stroke(); L([-.18, .88], [-.18, .3], [-.18, .3], [.18, .3], [.18, .3], [.18, .88]);
  } else if (kind === 'field') {
    P([-.95, -.6], [.95, -.6], [.95, .6], [-.95, .6]); g.fill(); g.stroke(); L([-.95, -.2], [.95, -.2], [-.95, .2], [.95, .2], [-.32, -.6], [-.32, .6], [.32, -.6], [.32, .6]);
  } else if (kind === 'chair') {
    P([-.6, -.9], [.6, -.9], [.6, .1], [-.6, .1]); g.fill(); g.stroke(); P([-.8, .1], [.8, .1], [.8, .42], [-.8, .42]); g.fill(); g.stroke(); L([-.62, .42], [-.62, .92], [.62, .42], [.62, .92]);
  } else if (kind === 'crate') {
    P([-.96, -.62], [.96, -.62], [.96, .62], [-.96, .62]); g.fill(); g.stroke(); L([-.58, -.62], [-.58, .62], [-.2, -.62], [-.2, .62], [.2, -.62], [.2, .62], [.58, -.62], [.58, .62]);
  } else if (kind === 'bowl') {
    g.beginPath(); g.moveTo(x - .95 * h, y - .25 * h); g.bezierCurveTo(x - .8 * h, y + .9 * h, x + .8 * h, y + .9 * h, x + .95 * h, y - .25 * h); g.closePath(); g.fill(); g.stroke(); L([-.4, .68], [.4, .68]);
  } else if (kind === 'bundle') {
    g.beginPath(); if (g.roundRect) g.roundRect(x - .8 * h, y - .7 * h, 1.6 * h, 1.5 * h, .3 * h); else g.rect(x - .8 * h, y - .7 * h, 1.6 * h, 1.5 * h); g.fill(); g.stroke();
    L([0, -.7], [0, .8], [-.8, .05], [.8, .05]); g.beginPath(); g.arc(x - .16 * h, y - .84 * h, .16 * h, 0, 6.2832); g.stroke(); g.beginPath(); g.arc(x + .16 * h, y - .84 * h, .16 * h, 0, 6.2832); g.stroke();
  } else if (kind === 'roll') {
    P([-.95, -.5], [.6, -.5], [.6, .5], [-.95, .5]); g.fill(); g.stroke(); g.beginPath(); g.ellipse(x + .6 * h, y, .32 * h, .5 * h, 0, 0, 6.2832); g.fill(); g.stroke(); g.beginPath(); g.ellipse(x + .6 * h, y, .12 * h, .2 * h, 0, 0, 6.2832); g.stroke();
  } else if (kind === 'coin') {
    g.beginPath(); g.arc(x, y, .9 * h, 0, 6.2832); g.fill(); g.stroke(); g.strokeRect(x - .28 * h, y - .28 * h, .56 * h, .56 * h);
  } else if (kind === 'flag') {
    L([-.6, -.95], [-.6, .95]); P([-.6, -.9], [.85, -.55], [-.6, -.1]); g.fill(); g.stroke();
  } else if (kind === 'ship') {
    P([-.95, .1], [.95, .1], [.6, .75], [-.6, .75]); g.fill(); g.stroke(); L([0, .1], [0, -.9]); P([0, -.85], [.62, -.1], [0, -.1]); g.fill(); g.stroke();
  } else if (kind === 'sword') {
    L([0, -.95], [0, .5], [-.42, .32], [.42, .32], [0, .5], [0, .95]);
  } else { g.beginPath(); g.arc(x, y, .8 * h, 0, 6.2832); g.fill(); g.stroke(); }
}

Object.assign(SCENE_KIND, {
  /* 9 전달 경로: 문서(물건)가 길을 따라 건너가고, 길이 바뀌면 쌓이는 곳이 달라진다 */
  pass(E) {
    const { g, spec, col, text, box, disc, ease, lerp, cl, INK, MUTE, PANEL, FONT } = E;
    const ND = {}, list = scArr(spec.nodes).filter(n => n && n.id != null).slice(0, 14).map(n => {
      const o = Object.assign({}, n, { id: String(n.id), name: String(n.name == null ? n.id : n.name), px: 240 + cl((+n.x || 0) / 100) * 1440, py: 215 + cl((+n.y || 0) / 100) * 450, w: 200 });
      ND[o.id] = o; return o;
    });
    if (list.length < 2) throw new Error('nodes');
    const icon = String(spec.icon || 'doc'), tw = scTw(), small = list.length > 6;
    const read = s => scArr(s.paths).map(p => scArr(p).map(String).filter(id => ND[id])).filter(p => p.length > 1).slice(0, 12);
    const all = spec.steps.map(read), edgeAt = {};
    all.forEach((ps, si) => ps.forEach(p => { for (let i = 0; i < p.length - 1; i++) { const k = p[i] + '>' + p[i + 1]; if (edgeAt[k] == null) edgeAt[k] = si; } }));
    let paths = [], ts = 0, foc = null;
    const rim = (n, tx, ty) => { const dx = tx - n.px, dy = ty - n.py, hh = small ? 34 : 44, k = Math.min((n.w / 2 + 8) / Math.abs(dx || 1e-6), (hh + 8) / Math.abs(dy || 1e-6)); return [n.px + dx * k, n.py + dy * k]; };
    return {
      go(s, i, prev, now) {
        paths = all[i]; ts = now; foc = scFocus(s);
        const live = new Set(), recv = new Set(), onp = new Set();
        paths.forEach(p => { p.forEach((id, j) => { onp.add(id); if (j) recv.add(id); if (j) live.add(p[j - 1] + '>' + id); }); });
        Object.keys(edgeAt).forEach(k => tw.set('e' + k, live.has(k) ? 1 : 0, now, 700, 0, 0));
        list.forEach(n => { tw.set('n' + n.id, onp.has(n.id) ? 1 : .34, now, 600); tw.set('p' + n.id, recv.has(n.id) ? 1 : 0, now, recv.has(n.id) ? 5200 : 600, recv.has(n.id) ? 900 : 0, 0); });
      },
      settle() {},
      draw(t) {
        const step = E.step(), fs = small ? 28 : 34, hh = small ? 34 : 44;
        g.font = `700 ${fs}px ${FONT}`; list.forEach(n => { n.w = Math.max(small ? 120 : 170, g.measureText(n.name).width + 56); });
        Object.keys(edgeAt).forEach(k => {
          if (edgeAt[k] > step) return;
          const [a, b] = k.split('>').map(id => ND[id]), on = tw.get('e' + k, t), p1 = rim(a, b.px, b.py), p2 = rim(b, a.px, a.py);
          g.lineCap = 'round'; g.setLineDash(on < .5 ? [10, 12] : []); g.strokeStyle = on < .5 ? col('ink', .22) : col('hi', .35 + .6 * on); g.lineWidth = lerp(2.5, 6, on);
          g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke(); g.setLineDash([]);
          if (on > .5) { const an = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]); g.fillStyle = col('hi', on); g.beginPath(); g.moveTo(p2[0], p2[1]); g.lineTo(p2[0] - 22 * Math.cos(an - .45), p2[1] - 22 * Math.sin(an - .45)); g.lineTo(p2[0] - 22 * Math.cos(an + .45), p2[1] - 22 * Math.sin(an + .45)); g.closePath(); g.fill(); }
        });
        list.forEach(n => {
          const a = tw.get('n' + n.id, t, 1) * (foc && !foc.includes(n.id) ? .4 : 1), pile = tw.get('p' + n.id, t), cnt = Math.round(pile * 9);
          g.globalAlpha = a;
          for (let j = 0; j < cnt; j++) { g.globalAlpha = a; scIcon(g, icon, n.px + n.w / 2 - 6 - (j % 2) * 5, n.py - hh - 20 - j * 8, small ? 30 : 38, col('bg', 1), col('hi', 1)); }
          g.globalAlpha = a; box(n.px - n.w / 2, n.py - hh, n.w, hh * 2, 14); g.fillStyle = PANEL; g.fill(); g.strokeStyle = col(n.color || 'blue', 1); g.lineWidth = 3.5; g.stroke();
          text(n.name, n.px, n.py + fs * .36 - (n.note ? 9 : 0), fs, 700, INK, 'center'); if (n.note) text(String(n.note), n.px, n.py + hh - 9, small ? 17 : 20, 400, MUTE, 'center', n.w - 14);
        });
        g.globalAlpha = 1;
        paths.forEach((p, pi) => {
          const legs = p.length - 1, T_ = legs * 1500, n = Math.ceil(T_ / 1000) + 1, period = n * 1000;
          for (let k = 0; k < n; k++) {
            const age0 = t - ts - 600 - k * 1000 - pi * 170; if (age0 < 0) continue;
            const age = age0 % period; if (age > T_) continue;
            const li = Math.min(legs - 1, Math.floor(age / 1500)), w = age / 1500 - li, e = w * w * (3 - 2 * w), a = ND[p[li]], b = ND[p[li + 1]];
            g.globalAlpha = Math.min(1, age / 220, (T_ - age) / 220);
            const q1 = rim(a, b.px, b.py), q2 = rim(b, a.px, a.py); scIcon(g, icon, lerp(q1[0], q2[0], e), lerp(q1[1], q2[1], e) - 4, small ? 34 : 42, col('bg', 1), col('hi', 1));
          }
        });
        g.globalAlpha = 1;
      }
    };
  },

  /* 10 자리 색: 반원으로 놓인 자리들이 세력의 색으로 물들고, 한꺼번에 뒤집히거나 섞인다 */
  seats(E) {
    const { g, spec, N, col, text, ease, INK, MUTE } = E;
    const total = clamp(Math.round(+spec.count || 40), 6, 240);
    const G = scArr(spec.groups).filter(q => q && q.id != null).slice(0, 6).map((q, i) => ({ id: String(q.id), name: String(q.name == null ? q.id : q.name), c: N[q.color] ? q.color : SC_PAL[i % SC_PAL.length] }));
    if (!G.length) throw new Error('groups');
    const R = total <= 20 ? 2 : total <= 54 ? 3 : total <= 110 ? 4 : total <= 170 ? 5 : 6, CX = 960, CY = 730, r1 = 570, r0 = 290, dr = (r1 - r0) / (R - 1);
    const per = scShare(Array.from({ length: R }, (_, j) => r0 + j * dr), total), S = [];
    per.forEach((n, j) => { const r = r0 + j * dr; for (let i = 0; i < n; i++) { const an = Math.PI * (1 - (n === 1 ? .5 : (i + .5) / n)); S.push({ x: CX + Math.cos(an) * r, y: CY - Math.sin(an) * r, an, sz: Math.min(dr * .74, Math.PI * r / n * .78) }); } });
    const order = S.map((_, i) => i).sort((a, b) => S[b].an - S[a].an), rank = []; order.forEach((si, k) => { rank[si] = k; });
    const fillOf = s => { const f = s.fill; const o = Array.isArray(f) ? f : f && typeof f === 'object' ? Object.entries(f) : []; return G.map(q => { const hit = o.find(e => Array.isArray(e) && String(e[0]) === q.id); return hit ? Math.max(0, Math.round(+hit[1] || 0)) : 0; }); };
    const A = [], C = [];
    spec.steps.forEach((s, si) => {
      let cnt = fillOf(s); if (!s.fill && si) cnt = C[si - 1].slice();
      const seq = []; cnt.forEach((n, gi) => { for (let j = 0; j < n && seq.length < total; j++) seq.push(gi); });
      if (s.order === 'mix') { const rnd = scRand(31 + si); for (let i = seq.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), x = seq[i]; seq[i] = seq[j]; seq[j] = x; } }
      A.push(S.map((_, i) => (rank[i] < seq.length ? seq[rank[i]] : -1))); C.push(cnt);
    });
    const tw = scTw(); let cur = 0, old = 0, ts = 0, once = false, lab = '';
    return {
      go(s, i, prev, now) { cur = i; old = prev >= 0 ? prev : i; ts = now; once = s.at === 'once'; lab = s.label ? String(s.label) : ''; G.forEach((q, gi) => tw.set('c' + gi, C[i][gi], now, 1000, once ? 0 : 500)); },
      settle() {},
      draw(t) {
        S.forEach((s, i) => {
          const a = A[old][i], b = A[cur][i], x = a === b ? 1 : (t - ts - 300 - (once ? 0 : rank[i] * (1500 / total))) / 520, gi = x < .5 ? a : b, sx = x <= 0 || x >= 1 ? 1 : Math.abs(Math.cos(Math.PI * x));
          g.save(); g.translate(s.x, s.y); g.rotate(Math.PI / 2 - s.an); g.scale(Math.max(.04, sx), 1);
          g.beginPath(); if (g.roundRect) g.roundRect(-s.sz / 2, -s.sz / 2, s.sz, s.sz, s.sz * .26); else g.rect(-s.sz / 2, -s.sz / 2, s.sz, s.sz);
          if (gi >= 0) { g.fillStyle = col(G[gi].c, 1); g.fill(); } else { g.strokeStyle = col('ink', .28); g.lineWidth = 2; g.stroke(); }
          g.restore();
        });
        const vis = G.map((q, gi) => [q, gi]).filter(e => C[cur][e[1]] > 0 || C[old][e[1]] > 0), w = Math.min(190, 460 / Math.max(1, vis.length));
        vis.forEach((e, k) => {
          const x = CX + (k - (vis.length - 1) / 2) * w, v = Math.round(tw.get('c' + e[1], t));
          text(String(v), x, CY - 58, vis.length > 3 ? 54 : 68, 800, col(e[0].c, 1), 'center', w - 10); text(e[0].name, x, CY - 14, vis.length > 3 ? 24 : 28, 600, INK, 'center', w - 8);
        });
        if (lab) { g.globalAlpha = ease((t - ts) / 600); text(lab, 1810, 138, 38, 800, col('hi', 1), 'right'); g.globalAlpha = 1; }
        if (spec.unit) text(String(spec.unit), 110, 136, 28, 500, MUTE);
      }
    };
  },

  /* 11 짐 옮기기: 한 줄에 얹혀 있던 짐이 다른 줄로 옮겨 가고, 짐의 모양이 바뀐다 */
  shift(E) {
    const { g, spec, N, col, text, label, ease, lerp, INK, MUTE } = E;
    const rows = scArr(spec.rows).filter(r => r && r.id != null).slice(0, 2).map(r => {
      const ws = scArr(r.weights).map(v => Math.max(0, +v || 0)), n = clamp(ws.length || Math.round(+r.count || 6), 1, 14);
      return { id: String(r.id), name: String(r.name == null ? r.id : r.name), icon: String(r.icon || 'house'), n, ws: ws.length ? ws : null };
    });
    const LD = scArr(spec.loads).filter(l => l && l.id != null).slice(0, 4).map((l, i) => ({ id: String(l.id), name: String(l.name == null ? l.id : l.name), icon: String(l.icon || 'bundle'), c: N[l.color] ? l.color : SC_PAL[(i + 1) % SC_PAL.length] }));
    if (rows.length < 2 || !LD.length) throw new Error('rows');
    const total = clamp(Math.round(+spec.total || rows[0].n), 1, 40), maxW = Math.max(1, ...rows.map(r => (r.ws ? Math.max(...r.ws) : 1)));
    rows.forEach((r, ri) => { r.y = ri ? 650 : 360; r.u = Array.from({ length: r.n }, (_, i) => ({ x: 960 + (i - (r.n - 1) / 2) * Math.min(190, 1380 / r.n) + 60, s: r.ws ? 56 + 54 * Math.sqrt(r.ws[i] / maxW) : 92, z: !!r.ws && !r.ws[i] })); });
    const slots = ri => { const r = rows[ri], cnt = r.ws ? scShare(r.ws, total) : scShare(r.u.map(() => 1), total), out = []; r.u.forEach((u, i) => { for (let j = 0; j < cnt[i]; j++) out.push([u.x + (cnt[i] > 4 ? ((j % 2) - .5) * 44 : 0), r.y - u.s * .5 - 34 - (cnt[i] > 4 ? Math.floor(j / 2) : j) * 46]); }); return out; };
    const SL = rows.map((_, ri) => slots(ri));
    const st = spec.steps.map((s, si) => ({ row: Math.max(0, rows.findIndex(r => r.id === String(s.on))), load: Math.max(0, LD.findIndex(l => l.id === String(s.load))), swell: +s.swell > 0 ? +s.swell : 1, agent: s.agent ? String(s.agent) : '', note: s.note ? String(s.note) : '' }));
    const tw = scTw(); let cur = st[0], old = st[0], ts = 0;
    return {
      go(s, i, prev, now) {
        cur = st[i]; old = st[prev >= 0 ? prev : i]; ts = now;
        for (let j = 0; j < total; j++) { const q = SL[cur.row][j]; tw.set('x' + j, q[0], now, 1200, 300 + j * 110); tw.set('y' + j, q[1], now, 1200, 300 + j * 110); }
        tw.set('sw', cur.swell, now, 1000, 500, 1); tw.set('ag', cur.agent ? 1 : 0, now, 700, 0, 0); rows.forEach((r, ri) => tw.set('r' + ri, ri === cur.row ? 1 : .42, now, 800));
      },
      settle() {},
      draw(t) {
        rows.forEach((r, ri) => {
          const a = tw.get('r' + ri, t, 1); g.globalAlpha = a;
          text(r.name, 150, r.y + 12, 32, 700, ri === cur.row ? col('hi', 1) : INK, 'left', 250);
          r.u.forEach(u => { if (u.z) { g.setLineDash([7, 7]); g.strokeStyle = col('ink', .4); g.lineWidth = 2; g.strokeRect(u.x - 26, r.y - 17, 52, 34); g.setLineDash([]); } else scIcon(g, r.icon, u.x, r.y, u.s, col('ink', .08), col('ink', .7)); });
        });
        g.globalAlpha = 1;
        const sw = tw.get('sw', t, 1), big = sw > 1.02;
        for (let j = 0; j < total; j++) {
          const x = tw.get('x' + j, t), y = tw.get('y' + j, t), m = cur.load === old.load ? 1 : ease((t - ts - 500 - j * 110) / 900), sz = 40 * sw;
          if (m < 1) { g.globalAlpha = 1 - m; scIcon(g, LD[old.load].icon, x, y, sz, col(LD[old.load].c, .9), col('bg', 1)); }
          g.globalAlpha = m; if (big) { g.shadowColor = col('red', .9); g.shadowBlur = 16; }
          scIcon(g, LD[cur.load].icon, x, y, sz, col(LD[cur.load].c, .95), col('bg', 1)); g.shadowBlur = 0;
        }
        g.globalAlpha = 1;
        const ag = tw.get('ag', t);
        if (ag > .01) { const who = cur.agent || old.agent; g.globalAlpha = ag; scIcon(g, 'person', 1730, 505 + (1 - ag) * 20, 92, col('red', .9), col('bg', 1)); g.fillStyle = col('red', 1); label(who, 1730, 590, 28, 'center'); g.globalAlpha = 1; }
        const ld = LD[cur.load]; g.globalAlpha = ease((t - ts - 700) / 700);
        scIcon(g, ld.icon, 1560, 142, 38, col(ld.c, .95), col('bg', 1)); text(ld.name + (cur.note ? ' · ' + cur.note : ''), 1590, 154, 30, 700, col(ld.c, 1), 'left', 230); g.globalAlpha = 1;
        if (spec.unit) text(String(spec.unit), 110, 136, 28, 500, MUTE);
      }
    };
  },

  /* 12 자르고 메우기: 긴 띠가 잘려 구멍이 생기고, 다른 조각들이 그 구멍을 메운다 */
  patch(E) {
    const { g, spec, N, col, text, label, box, ease, lerp, cl, INK, MUTE } = E;
    const V = +spec.value > 0 ? +spec.value : 2, unit = String(spec.unit || ''), X0 = 260, X1 = 1660, W = X1 - X0, Y = 420, Hh = 130, c0 = N[spec.color] ? spec.color : 'hi';
    const X = v => X0 + v / V * W;
    const fills = []; let keep = V, cutAt = -1;
    spec.steps.forEach((s, si) => {
      if (scNum(s.keep) && +s.keep >= 0 && +s.keep < keep) { keep = +s.keep; cutAt = si; }
      scArr(s.fill).forEach(f => { if (f && +f.value > 0) fills.push({ si, name: String(f.name == null ? '' : f.name), v: +f.value, c: N[f.color] ? f.color : SC_PAL[(fills.length + 2) % SC_PAL.length] }); });
    });
    let a0 = keep; fills.forEach(f => { f.a = a0; a0 = Math.min(V, a0 + f.v); f.b = a0; });
    const tw = scTw(); let ts = 0;
    const weave = (x, w, c) => { g.save(); g.beginPath(); g.rect(x, Y, w, Hh); g.clip(); g.strokeStyle = c; g.lineWidth = 2; for (let i = -Hh; i < w; i += 22) { g.beginPath(); g.moveTo(x + i, Y + Hh); g.lineTo(x + i + Hh, Y); g.stroke(); } g.restore(); };
    return {
      go(s, i, prev, now) { ts = now; tw.set('cut', cutAt >= 0 && i >= cutAt ? 1 : 0, now, 1300, 300, 0); fills.forEach((f, k) => tw.set('f' + k, i >= f.si ? 1 : 0, now, 900, 300 + fills.filter((q, j) => j < k && q.si === f.si).length * 420, 0)); },
      settle() {},
      draw(t) {
        const step = E.step(), cut = tw.get('cut', t), kx = X(keep), nowKeep = cutAt >= 0 && step >= cutAt;
        for (let v = 0; v <= V + 1e-6; v += V <= 12 ? 1 : Math.ceil(V / 10)) { g.strokeStyle = col('ink', .3); g.lineWidth = 2; g.beginPath(); g.moveTo(X(v), Y + Hh + 10); g.lineTo(X(v), Y + Hh + 26); g.stroke(); text(scFmt(v) + unit, X(v), Y + Hh + 58, 24, 500, MUTE, 'center'); }
        g.fillStyle = col(c0, .9); g.fillRect(X0, Y, kx - X0, Hh); weave(X0, kx - X0, col('bg', .22));
        if (keep < V) {
          g.setLineDash([12, 10]); g.strokeStyle = col('ink', .45 * cut); g.lineWidth = 2.5; g.strokeRect(kx, Y, X1 - kx, Hh); g.setLineDash([]);
          if (cut < .995) { const dy = cut * cut * 190; g.globalAlpha = 1 - cut; g.fillStyle = col(c0, .9); g.fillRect(kx + cut * 30, Y + dy, X1 - kx, Hh); weave(kx + cut * 30, X1 - kx, col('bg', .22)); g.globalAlpha = 1; }
          if (cut > 0 && cut < .9) { g.strokeStyle = col('red', 1 - cut); g.lineWidth = 5; g.beginPath(); g.moveTo(kx, Y - 34); g.lineTo(kx, Y - 34 + (Hh + 68) * cl(cut * 3)); g.stroke(); }
        }
        let filled = keep;
        fills.forEach((f, k) => {
          const p = tw.get('f' + k, t); if (p <= .001) return; if (p > .5) filled = Math.max(filled, f.b);
          const x = X(f.a), w = X(f.b) - x, dy = (1 - p) * -210;
          g.globalAlpha = Math.min(1, p * 1.4); g.fillStyle = col(f.c, .92); g.fillRect(x + 2, Y + dy, w - 4, Hh); weave(x + 2, w - 4, col('bg', .2));
          g.fillStyle = col(f.c, 1); const up = k % 2 === 0, ly = up ? Y - 30 + dy : Y - 78 + dy;
          label(f.name, x + w / 2, ly, 28, 'center'); g.strokeStyle = col(f.c, .8); g.lineWidth = 2; g.beginPath(); g.moveTo(x + w / 2, ly + 8); g.lineTo(x + w / 2, Y + dy - 4); g.stroke();
          g.globalAlpha = 1;
        });
        const gap = V - Math.max(keep, filled);
        if (nowKeep && gap > V * .04) { const gx = (X(Math.max(keep, filled)) + X1) / 2; g.globalAlpha = ease((cut - .6) * 2.5); text(String((spec.labels || {}).gap || '모자란 몫'), gx, Y + Hh / 2 - 6, 28, 600, MUTE, 'center', X1 - X(filled) - 16); text(scFmt(gap) + unit, gx, Y + Hh / 2 + 32, 30, 800, col('red', 1), 'center'); g.globalAlpha = 1; }
        const shown = lerp(V, keep, cutAt >= 0 ? cut : 0);
        text(String(spec.name || ''), X0, Y - 150, 40, 800, INK); g.font = `800 40px ${E.FONT}`; const nw = g.measureText(String(spec.name || '')).width;
        text(scFmt(shown) + unit, X0 + nw + 22, Y - 150, 56, 800, col(c0, 1));
        if (cut > .5) { g.globalAlpha = ease((cut - .5) * 2); g.fillStyle = INK; label(scFmt(keep) + unit, (X0 + kx) / 2, Y + Hh / 2 + 14, 40, 'center'); g.globalAlpha = 1; }
      }
    };
  },

  /* 13 순환 고리: 물건이 고리를 따라 돌고, 단계마다 양이 불고 도는 속도가 빨라진다 */
  cycle(E) {
    const { g, spec, col, text, label, box, ease, lerp, INK, MUTE, PANEL, FONT } = E;
    const ND = scArr(spec.nodes).map(String).filter(Boolean).slice(0, 6), n = ND.length;
    if (n < 2) throw new Error('nodes');
    const legs = scArr(spec.legs).map(String), icon = String(spec.icon || 'sack'), unit = String(spec.unit || ''), CX = 960, CY = 455, RX = 560, RY = 235, span = 6.2832 / n;
    const at = th => [CX + Math.cos(th) * RX, CY + Math.sin(th) * RY];
    const st = spec.steps.map(s => ({ am: ND.map((_, i) => clamp(Math.round(+scArr(s.amounts)[i] || 0), 0, 24)), sp: +s.speed > 0 ? +s.speed : 1, lab: s.label ? String(s.label) : '' }));
    const tw = scTw(); let cur = st[0], ts = 0, ph0 = 0, sp0 = 1;
    const phase = t => ph0 + (t - ts) * .00011 * sp0;
    return {
      go(s, i, prev, now) { ph0 = ts ? phase(now) % 1 : 0; ts = now; cur = st[i]; sp0 = cur.sp; ND.forEach((_, k) => tw.set('a' + k, cur.am[k], now, 900)); },
      settle() {},
      draw(t) {
        const ph = phase(t);
        ND.forEach((_, i) => {
          const th0 = Math.PI + i * span, am = tw.get('a' + i, t);
          g.strokeStyle = col('hi', .22); g.lineWidth = 8 + am * 3.2; g.lineCap = 'butt'; g.beginPath(); g.ellipse(CX, CY, RX, RY, 0, th0 + .2, th0 + span - .2); g.stroke();
          const mid = at(th0 + span / 2), up = mid[1] < CY, lx = mid[0] + (Math.abs(mid[0] - CX) > 60 ? Math.sign(mid[0] - CX) * 20 : 0);
          const ly = up ? mid[1] - 44 - am * 1.6 : mid[1] + 70 + am * 1.6;
          text((legs[i] || '') + (cur.am[i] ? '  ' + cur.am[i] + unit : ''), lx, ly, 30, 700, INK, 'center', 760);
          const prevAm = cur.am[(i - 1 + n) % n], cnt = cur.am[i];
          for (let j = 0; j < cnt; j++) {
            const w = (j / cnt + ph) % 1, q = at(th0 + .2 + w * (span - .4)), extra = j >= prevAm && prevAm > 0;
            g.globalAlpha = Math.min(1, w * 9, (1 - w) * 9);
            scIcon(g, icon, q[0], q[1], 44, col(extra ? 'red' : 'hi', .95), col('bg', 1));
          }
          g.globalAlpha = 1;
        });
        g.font = `700 34px ${FONT}`;
        ND.forEach((nm, i) => {
          const q = at(Math.PI + i * span), w = Math.max(190, g.measureText(nm).width + 56);
          box(q[0] - w / 2, q[1] - 46, w, 92, 16); g.fillStyle = col('bg', 1); g.fill(); box(q[0] - w / 2, q[1] - 46, w, 92, 16); g.fillStyle = PANEL; g.fill(); g.strokeStyle = col('ink', .5); g.lineWidth = 3; g.stroke();
          text(nm, q[0], q[1] + 12, 34, 700, INK, 'center');
        });
        if (cur.lab) { g.globalAlpha = ease((t - ts - 200) / 700); text(cur.lab, CX, CY + 2, 40, 800, col('hi', 1), 'center', RX * 1.2); g.globalAlpha = 1; }
        if (spec.extra && ND.some((_, i) => cur.am[i] > cur.am[(i - 1 + n) % n] && cur.am[(i - 1 + n) % n] > 0)) { scIcon(g, icon, CX - 70, CY + 52, 30, col('red', .95), col('bg', 1)); text(String(spec.extra), CX - 44, CY + 62, 26, 600, col('red', 1)); }
      }
    };
  },

  /* 14 띠 비율: 사람들이 띠 사이를 건너가고, 시기마다 띠의 폭이 달라진다 */
  strata(E) {
    const { g, spec, N, col, text, ease, lerp, INK, MUTE } = E;
    const B = scArr(spec.bands).filter(b => b && (b.id != null || b.name != null)).slice(0, 6).map((b, i) => ({ name: String(b.name == null ? b.id : b.name), c: N[b.color] ? b.color : SC_PAL[i % SC_PAL.length] }));
    if (B.length < 2) throw new Error('bands');
    const P = clamp(Math.round(+spec.total || 100), 20, 400), rows = P <= 60 ? 4 : P <= 160 ? 5 : P <= 280 ? 7 : 8, cols = Math.ceil(P / rows), cell = Math.min(1620 / cols, 360 / rows);
    const GX = 960 - cols * cell / 2, GY = 300;
    const slotXY = k => [GX + Math.floor(k / rows) * cell + cell / 2, GY + (k % rows) * cell + cell / 2];
    const band = [], slot = [], cnts = [], moved = [];
    spec.steps.forEach((s, si) => {
      const c = s.shares ? scShare(B.map((_, i) => scArr(s.shares)[i]), P) : si ? cnts[si - 1].slice() : scShare(B.map(() => 1), P);
      let bd;
      if (!si) { bd = []; c.forEach((n, bi) => { for (let j = 0; j < n; j++) bd.push(bi); }); }
      else {
        bd = band[si - 1].slice(); const have = B.map((_, bi) => bd.filter(v => v === bi).length), pool = [];
        B.forEach((_, bi) => { let ex = have[bi] - c[bi]; for (let p = P - 1; p >= 0 && ex > 0; p--) if (bd[p] === bi) { pool.push(p); bd[p] = -1; ex--; } });
        B.forEach((_, bi) => { let need = c[bi] - (have[bi] - Math.max(0, have[bi] - c[bi])); while (need-- > 0 && pool.length) bd[pool.shift()] = bi; });
      }
      const ord = bd.map((_, p) => p).sort((a, b) => bd[a] - bd[b] || (si ? slot[si - 1][a] - slot[si - 1][b] : a - b)), sl = []; ord.forEach((p, k) => { sl[p] = k; });
      band.push(bd); slot.push(sl); cnts.push(c); moved.push(si ? bd.map((v, p) => v !== band[si - 1][p]) : bd.map(() => false));
    });
    const tw = scTw(); let cur = 0, old = 0, ts = 0;
    return {
      go(s, i, prev, now) { cur = i; old = prev >= 0 ? prev : i; ts = now; B.forEach((_, bi) => tw.set('c' + bi, cnts[i][bi] / P * 100, now, 1300, 300)); },
      settle() {},
      draw(t) {
        const fwd = cur === old + 1, mv = fwd ? moved[cur] : null, tick = spec.steps[cur].ticket, late = [];
        const one = (p, top) => {
          const a = slotXY(slot[old][p]), b = slotXY(slot[cur][p]), m = mv && mv[p], w = ease((t - ts - (m ? 500 + (p % 17) * 60 : 200)) / (m ? 1500 : 900));
          if (m && !top) { late.push(p); return; }
          const x = lerp(a[0], b[0], w), y = lerp(a[1], b[1], w) - (m ? Math.sin(Math.PI * w) * 70 : 0), bi = w < .5 ? band[old][p] : band[cur][p];
          scIcon(g, P > 200 ? 'dot' : 'person', x, y, cell * .82, col(B[bi].c, 1), col('bg', 1));
          if (m && tick && w > 0 && w < 1) scIcon(g, 'doc', x + cell * .34, y - cell * .5, cell * .5, col('bg', 1), col('hi', 1));
        };
        for (let p = 0; p < P; p++) one(p, false);
        late.forEach(p => one(p, true));
        let k0 = 0;
        B.forEach((b, bi) => {
          const n0 = lerp(cnts[old][bi], cnts[cur][bi], ease((t - ts - 300) / 1300)), xa = GX + k0 / rows * cell, xb = GX + (k0 + n0) / rows * cell; k0 += n0;
          if (xb - xa < 4) return;
          g.strokeStyle = col(b.c, 1); g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(xa + 8, GY - 22); g.lineTo(xb - 8, GY - 22); g.stroke();
          const cx = (xa + xb) / 2, pct = Math.round(tw.get('c' + bi, t));
          text(pct + '%', cx, GY - 44, 46, 800, col(b.c, 1), 'center', Math.max(60, xb - xa)); text(b.name, cx, GY + rows * cell + 50, 30, 700, INK, 'center', Math.max(70, xb - xa + 30));
        });
        const lab = spec.steps[cur].label; if (lab) { g.globalAlpha = ease((t - ts) / 600); text(String(lab), 1810, 138, 38, 800, col('hi', 1), 'right'); g.globalAlpha = 1; }
        if (tick && fwd) { g.globalAlpha = ease((t - ts - 300) / 600); scIcon(g, 'doc', 126, 128, 34, col('bg', 1), col('hi', 1)); text(String(tick), 152, 140, 28, 600, col('hi', 1)); g.globalAlpha = 1; }
        else if (spec.unit) text(String(spec.unit), 110, 136, 28, 500, MUTE);
      }
    };
  }
});
Object.assign(SCENE_KIND, {
  /* 15 계단과 천장: 여럿이 같은 계단을 오르다 각자 정해진 칸에서 천장에 막힌다 */
  ladder(E) {
    const { g, spec, N, col, text, label, ease, lerp, INK, MUTE } = E;
    const LV = scArr(spec.levels).map(String).slice(0, 24), L = LV.length;
    const C = scArr(spec.climbers).filter(c => c && c.name != null).slice(0, 6).map((c, i) => ({ name: String(c.name), max: clamp(Math.round(scNum(c.max) ? +c.max : L), 0, L), c: N[c.color] ? c.color : SC_PAL[i % SC_PAL.length] }));
    if (L < 2 || !C.length) throw new Error('levels');
    const rh = 530 / L, BASE = 730, X0 = 390, lw = Math.min(330, 1420 / C.length), suf = spec.limit == null ? '까지' : String(spec.limit), fs = Math.min(26, rh * .74);
    const yOf = v => BASE - v * rh, tw = scTw(); let to = 0, ts = 0;
    return {
      go(s, i, prev, now) { to = clamp(scNum(s.to) ? +s.to : 0, 0, L); ts = now; C.forEach((c, ci) => { tw.set('l' + ci, Math.min(to, c.max), now, 1500, 200 + ci * 120, 0); const blocked = to >= c.max && c.max < L && to > 0; tw.set('h' + ci, blocked ? 1 : 0, now, 500, blocked ? 1500 : 0, 0); }); },
      settle() {},
      draw(t) {
        LV.forEach((nm, i) => {
          const y = yOf(i + 1) + rh / 2, on = to === i + 1;
          g.strokeStyle = col('ink', .1); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X0 - 20, yOf(i)); g.lineTo(X0 + lw * C.length, yOf(i)); g.stroke();
          text(nm, X0 - 40, y + fs * .36, fs, on ? 800 : 500, on ? col('hi', 1) : MUTE, 'right', 250);
          if (spec.numbers !== false) text(String(L - i), 126, y + fs * .36, fs * .85, 500, col('ink', .4), 'left');
        });
        C.forEach((c, ci) => {
          const cx = X0 + lw * (ci + .5), hw = Math.min(70, lw * .26), lv = tw.get('l' + ci, t), hit = tw.get('h' + ci, t), top = yOf(c.max);
          g.strokeStyle = col(c.c, .55); g.lineWidth = 4; g.lineCap = 'round';
          g.beginPath(); g.moveTo(cx - hw, BASE); g.lineTo(cx - hw, top); g.moveTo(cx + hw, BASE); g.lineTo(cx + hw, top); g.stroke();
          g.lineWidth = 2.5; for (let i = 1; i < c.max; i++) { g.beginPath(); g.moveTo(cx - hw, yOf(i)); g.lineTo(cx + hw, yOf(i)); g.stroke(); }
          if (c.max < L) {
            g.fillStyle = col('ink', .055); g.fillRect(cx - hw - 26, yOf(L), hw * 2 + 52, top - yOf(L));
            g.strokeStyle = hit > .02 ? col('red', .5 + .5 * hit) : col('ink', .55); g.lineWidth = 7 + hit * 3; g.beginPath(); g.moveTo(cx - hw - 26, top); g.lineTo(cx + hw + 26, top); g.stroke();
            g.fillStyle = hit > .5 ? col('red', 1) : MUTE; label(LV[c.max - 1] ? LV[c.max - 1] + suf : '', cx, top - 14, 22, 'center');
          }
          const ps = clamp(rh * 1.5, 40, 60), py = (lv >= 1 ? yOf(lv) + rh / 2 : lerp(BASE + 36, yOf(1) + rh / 2, lv)) + (hit > 0 && hit < 1 ? Math.sin(hit * Math.PI) * 9 : 0);
          scIcon(g, 'person', cx, py, ps, col(c.c, 1), col('bg', 1));
          text(c.name, cx, 150, 34, 800, col(c.c, 1), 'center', lw - 16);
        });
      }
    };
  },

  /* 16 권좌 교대: 자리는 하나. 앉은 사람이 차례로 밀려나고, 자리를 받치는 기구가 바뀐다 */
  throne(E) {
    const { g, spec, col, text, label, box, ease, lerp, INK, MUTE, PANEL, FONT } = E;
    const H = spec.steps.map((s, i) => ({ i, name: s.name == null ? '' : String(s.name), when: s.when == null ? '' : String(s.when), note: s.note == null ? '' : String(s.note) }));
    const bases = []; spec.steps.forEach((s, i) => { bases.push(s.base != null ? String(s.base) : i ? bases[i - 1] : ''); });
    if (!H.some(h => h.name)) throw new Error('steps');
    const TX = 1230, TY = 400, tw = scTw(); let cur = 0, ts = 0, bts = -1e9;
    const pose = r => (r === 0 ? [TX, TY, 1, 1] : r > 0 ? [TX - 330 - (r - 1) * 215, TY + 44, .62, r > 4 ? 0 : 1 - r * .17] : [TX + 520, TY, 1, 0]);
    return {
      go(s, i, prev, now) {
        const first = prev < 0; if (!first && bases[i] !== bases[prev]) bts = now; cur = i; ts = now;
        H.forEach(h => { const q = pose(i - h.i), d = h.i === i ? 420 : 0; ['x', 'y', 's', 'a'].forEach((k, j) => tw.set(k + h.i, q[j], now, 1100, d, first ? q[j] : pose(-1)[j])); });
      },
      settle() {},
      draw(t) {
        scIcon(g, 'chair', TX, TY + 60, 400, col('ink', .05), col('ink', .4));
        if (spec.seat) text(String(spec.seat), TX, 150, 30, 700, MUTE, 'center');
        const bp = ease((t - bts) / 900), by = 640;
        box(TX - 290, by, 580, 92, 12); g.fillStyle = PANEL; if (bp < 1) { g.shadowColor = col('hi', .9); g.shadowBlur = 26 * (1 - bp); } g.fill(); g.shadowBlur = 0; g.strokeStyle = col('hi', 1); g.lineWidth = 4; g.stroke();
        g.globalAlpha = bp; text(bases[cur] || '', TX, by + 60 + (1 - bp) * 14, 40, 800, col('hi', 1), 'center', 540); g.globalAlpha = 1;
        if (spec.baseLabel) text(String(spec.baseLabel), TX, by + 128, 24, 600, MUTE, 'center');
        const chain = []; bases.slice(0, cur + 1).forEach(b => { if (b && chain[chain.length - 1] !== b) chain.push(b); });
        if (chain.length > 1) { text(chain.slice(0, -1).join('  →  ') + '  →', TX - 330, by + 58, 26, 500, MUTE, 'right', 760); }
        H.slice().sort((a, b) => (a.i === cur) - (b.i === cur)).forEach(h => {
          const a = tw.get('a' + h.i, t); if (a < .01 || !h.name) return;
          const x = tw.get('x' + h.i, t), y = tw.get('y' + h.i, t), sc = tw.get('s' + h.i, t), w = 330 * sc, hh = 150 * sc, on = h.i === cur;
          g.globalAlpha = a; box(x - w / 2, y - hh / 2, w, hh, 16 * sc); g.fillStyle = col('bg', 1); g.fill(); box(x - w / 2, y - hh / 2, w, hh, 16 * sc); g.fillStyle = PANEL; g.fill();
          g.strokeStyle = on ? col('hi', 1) : col('ink', .35); g.lineWidth = on ? 5 : 2; g.stroke();
          text(h.name, x, y + (h.when || h.note ? -2 : 16) * sc, 50 * sc, 800, INK, 'center', w - 20);
          if (h.when || h.note) text([h.when, h.note].filter(Boolean).join(' · '), x, y + 42 * sc, 25 * sc + 3, 500, MUTE, 'center', w - 16);
          if (!on) { g.strokeStyle = col('ink', .5); g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - w / 2 + 14, y + hh / 2 - 12); g.lineTo(x + w / 2 - 14, y - hh / 2 + 12); g.stroke(); }
          g.globalAlpha = 1;
        });
        if (spec.labels && spec.labels.past && cur > 0) text(String(spec.labels.past), TX - 330, TY - 70, 24, 600, MUTE, 'center');
      }
    };
  },

  /* 17 늘어나는 양: 여러 양이 서로 다른 빠르기로 늘고, 그 결과로 한 사람 몫의 그릇이 달라진다 */
  grow(E) {
    const { g, spec, N, col, text, label, box, ease, lerp, cl, INK, MUTE } = E;
    const S = scArr(spec.series).filter(q => q && q.name != null).slice(0, 4).map((q, i) => ({ name: String(q.name), c: N[q.color] ? q.color : SC_PAL[i % SC_PAL.length] }));
    if (!S.length) throw new Error('series');
    const st = spec.steps.map(s => ({ v: S.map((_, i) => Math.max(0, +scArr(s.values)[i] || 0)), b: scNum(s.bowl) ? Math.max(0, +s.bowl) : null, lab: s.label == null ? '' : String(s.label) }));
    st.forEach((q, i) => { if (!scArr(spec.steps[i].values).length && i) q.v = st[i - 1].v.slice(); if (q.b == null && i) q.b = st[i - 1].b; });
    const bowl = spec.bowl && st.some(q => q.b != null) ? spec.bowl : null, maxV = Math.max(1, ...st.map(q => Math.max(...q.v))), maxB = Math.max(1e-9, ...st.map(q => q.b || 0));
    const unit = String(spec.unit || ''), BASE = 690, HH = 440, AW = bowl ? 1000 : 1560, bw = Math.min(210, AW / S.length * .62), gap = AW / S.length, AX = 190;
    const tw = scTw(); let cur = 0, ts = 0;
    return {
      go(s, i, prev, now) { cur = i; ts = now; S.forEach((_, k) => tw.set('v' + k, st[i].v[k], now, 1500, 200 + k * 160, 0)); tw.set('b', st[i].b || 0, now, 1500, 700, st[i].b || 0); },
      settle() {},
      draw(t) {
        g.strokeStyle = col('ink', .4); g.lineWidth = 2.5; g.beginPath(); g.moveTo(AX - 30, BASE); g.lineTo(AX + AW, BASE); g.stroke();
        S.forEach((q, k) => {
          const cx = AX + gap * (k + .5), v = tw.get('v' + k, t), h = v / maxV * HH, h0 = st[0].v[k] / maxV * HH;
          g.fillStyle = col(q.c, .92); g.fillRect(cx - bw / 2, BASE - h, bw, h);
          if (cur > 0 && h0 > 0) { g.setLineDash([9, 8]); g.strokeStyle = col('bg', .95); g.lineWidth = 3; g.beginPath(); g.moveTo(cx - bw / 2, BASE - h0); g.lineTo(cx + bw / 2, BASE - h0); g.stroke(); g.setLineDash([]); if (h0 > 44) text(st[0].lab, cx, BASE - h0 + 30, 22, 600, col('bg', .95), 'center', bw - 8); }
          text(scFmt(v) + unit, cx, BASE - h - 18, 44, 800, col(q.c, 1), 'center', gap - 10);
          if (cur > 0 && st[0].v[k] > 0) { const m = st[cur].v[k] / st[0].v[k]; g.globalAlpha = ease((t - ts - 1500) / 600); g.fillStyle = INK; label('×' + (Math.round(m * 10) / 10), cx, BASE - h - 70, 32, 'center'); g.globalAlpha = 1; }
          text(q.name, cx, BASE + 46, 30, 700, INK, 'center', gap - 12);
        });
        if (bowl) {
          const cx = 1520, top = 380, rw = 230, rd = 250, b = tw.get('b', t), f = cl(b / maxB), c = N[bowl.color] ? bowl.color : 'hi';
          const path = () => { g.beginPath(); g.moveTo(cx - rw, top); g.bezierCurveTo(cx - rw * .86, top + rd * 1.12, cx + rw * .86, top + rd * 1.12, cx + rw, top); g.closePath(); };
          g.save(); path(); g.clip(); g.fillStyle = col('ink', .06); g.fillRect(cx - rw, top, rw * 2, rd); g.fillStyle = col(c, .9); g.fillRect(cx - rw, top + rd * .84 * (1 - f), rw * 2, rd); g.restore();
          if (f > .9) { g.fillStyle = col(c, .9); g.beginPath(); g.ellipse(cx, top, rw * .9, 46 * (f - .9) * 10, 0, Math.PI, 0); g.fill(); }
          path(); g.strokeStyle = col('ink', .75); g.lineWidth = 5; g.lineJoin = 'round'; g.stroke();
          g.strokeStyle = col('ink', .75); g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 80, top + rd * .84 + 4); g.lineTo(cx + 80, top + rd * .84 + 4); g.stroke();
          text(String(bowl.name || ''), cx, top - 96, 30, 700, INK, 'center', 520);
          text((Math.round(b * 100) / 100).toLocaleString('en-US') + String(bowl.unit || ''), cx, BASE + 46, 44, 800, col(c, 1), 'center');
          if (cur > 0 && st[0].b > 0) { const d = Math.round((st[cur].b / st[0].b - 1) * 100); g.globalAlpha = ease((t - ts - 2000) / 600); g.fillStyle = col(d < 0 ? 'red' : 'teal', 1); label((d < 0 ? '▼ ' : '▲ ') + Math.abs(d) + '%', cx + rw + 16, top + 40, 34, 'left'); g.globalAlpha = 1; }
        }
        if (st[cur].lab) { g.globalAlpha = ease((t - ts) / 600); text(st[cur].lab, 1810, 138, 38, 800, col('hi', 1), 'right'); g.globalAlpha = 1; }
        if (spec.note) text(String(spec.note), 110, 136, 26, 500, MUTE);
      }
    };
  },

  /* 18 물줄기 합류: 갈라져 흐르던 줄기들이 한곳에서 만나고, 다시 갈라지기도 한다 */
  streams(E) {
    const { g, spec, N, col, text, label, box, disc, ease, lerp, cl, INK, MUTE } = E;
    const S = scArr(spec.streams).filter(q => q && q.id != null).slice(0, 8).map((q, i) => ({ id: String(q.id), name: String(q.name == null ? q.id : q.name), c: N[q.color] ? q.color : SC_PAL[i % SC_PAL.length] }));
    const n = spec.steps.length, m = S.length;
    if (m < 2 || n < 2) throw new Error('streams');
    const XL = 400, XR = 1740, X = c => XL + c * (XR - XL) / (n - 1), lane = i => (m === 1 ? 450 : 215 + i * (470 / (m - 1))), TH = Math.min(20, 300 / m);
    const idx = id => S.findIndex(q => q.id === String(id));
    let groups = []; const Y = [], NODES = [];
    spec.steps.forEach((s, c) => {
      scArr(s.part).forEach(id => { const k = idx(id); groups = groups.map(gr => Object.assign({}, gr, { ids: gr.ids.filter(v => v !== k) })).filter(gr => gr.ids.length > 1); });
      scArr(s.join).forEach(j => {
        if (!j) return; const ids = scArr(j.ids).map(idx).filter(v => v >= 0); if (ids.length < 2) return;
        groups = groups.map(gr => Object.assign({}, gr, { ids: gr.ids.filter(v => !ids.includes(v)) })).filter(gr => gr.ids.length > 1);
        const gr = { ids: ids.slice().sort((a, b) => a - b), name: j.name == null ? '' : String(j.name), when: j.when == null ? '' : String(j.when), c }; groups.push(gr);
      });
      const y = S.map((_, i) => lane(i));
      groups.forEach(gr => { const cy = gr.ids.reduce((a, v) => a + lane(v), 0) / gr.ids.length; gr.ids.forEach((v, k) => { y[v] = cy + (k - (gr.ids.length - 1) / 2) * TH; }); if (gr.c === c) NODES.push({ c, y: cy, k: gr.ids.length, name: gr.name, when: gr.when }); });
      Y.push(y);
    });
    const yAt = (i, x) => { const f = cl((x - XL) / (XR - XL)) * (n - 1), c = Math.min(n - 2, Math.floor(f)), w = f - c, e = w * w * (3 - 2 * w); return lerp(Y[c][i], Y[c + 1][i], e); };
    const rnd = scRand(5), seeds = S.map(() => Array.from({ length: 5 }, () => rnd()));
    let cur = 0, old = 0, ts = 0;
    return {
      go(s, i, prev, now) { cur = i; old = prev >= 0 && prev < i ? prev : i; ts = now; },
      settle() {},
      draw(t) {
        const p = cur > old ? ease((t - ts - 200) / 1700) : 1, xe = lerp(X(old), X(cur), p) + (cur === n - 1 && p >= 1 ? 60 : 0);
        S.forEach((q, i) => {
          g.strokeStyle = col(q.c, .9); g.lineWidth = TH - 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(XL - 60, Y[0][i]);
          for (let x = XL; x < xe; x += 12) g.lineTo(x, yAt(i, x)); g.lineTo(xe, yAt(i, xe)); g.stroke();
          g.fillStyle = col('bg', .85); seeds[i].forEach(sd => { const x = XL - 60 + ((t * .00007 + sd) % 1) * (xe - XL + 60); disc(x, x < XL ? Y[0][i] : yAt(i, x), TH * .16); g.fill(); });
          text(q.name, XL - 84, Y[0][i] + 11, 30, 700, col(q.c, 1), 'right', 290);
        });
        spec.steps.forEach((s, c) => { if (c > cur || !s.label) return; g.globalAlpha = c === cur ? ease((t - ts) / 700) : 1; text(String(s.label), X(c), 140, 26, c === cur ? 800 : 500, c === cur ? col('hi', 1) : MUTE, c === n - 1 ? 'right' : c ? 'center' : 'left'); g.globalAlpha = 1; });
        NODES.forEach(nd => {
          if (nd.c > cur) return; const a = nd.c === cur && cur > old ? ease((t - ts - 1500) / 600) : 1; if (a <= 0) return;
          const x = X(nd.c), hh = nd.k * TH / 2 + 12; g.globalAlpha = a;
          box(x - 20, nd.y - hh, 40, hh * 2, 20); g.strokeStyle = INK; g.lineWidth = 3.5; g.stroke();
          const up = nd.y > 300; g.fillStyle = INK; label(nd.name, x, up ? nd.y - hh - 20 - (nd.when ? 0 : 0) : nd.y + hh + 40, 32, x > XR - 120 ? 'right' : 'center');
          if (nd.when) { g.fillStyle = MUTE; label(nd.when, x, up ? nd.y - hh - 58 : nd.y + hh + 74, 24, x > XR - 120 ? 'right' : 'center'); }
          g.globalAlpha = 1;
        });
      }
    };
  },

  /* 19 쌓이는 상자: 시기마다 상자에 든 것이 바뀌고 쌓이는 높이가 달라진다 */
  stack(E) {
    const { g, spec, N, col, text, label, ease, lerp, cl, INK, MUTE } = E;
    const n = spec.steps.length;
    const COLS = spec.steps.map((s, si) => { const list = []; scArr(s.boxes).forEach((b, bi) => { if (!b) return; const k = clamp(Math.round(+b.n || 1), 1, 30); for (let j = 0; j < k; j++) list.push({ name: String(b.name == null ? '' : b.name), c: N[b.color] ? b.color : SC_PAL[bi % SC_PAL.length], mid: j === Math.floor((k - 1) / 2), k }); }); return { list, lab: s.label == null ? '' : String(s.label), val: s.value == null ? '' : String(s.value) }; });
    const maxN = Math.max(1, ...COLS.map(c => c.list.length)), BASE = 660, bh = Math.min(70, 470 / maxN), gapX = 1560 / n, bw = Math.min(300, gapX * .72);
    if (!COLS.some(c => c.list.length)) throw new Error('boxes');
    let cur = 0, old = 0, ts = 0;
    return {
      go(s, i, prev, now) { cur = i; old = prev >= 0 && prev < i ? prev : i; ts = now; },
      settle() {},
      draw(t) {
        g.strokeStyle = col('ink', .45); g.lineWidth = 3; g.beginPath(); g.moveTo(150, BASE); g.lineTo(1770, BASE); g.stroke();
        COLS.forEach((c, ci) => {
          if (ci > cur) return; const cx = 180 + gapX * (ci + .5), fresh = ci > old, on = ci === cur;
          c.list.forEach((b, j) => {
            const p = fresh ? ease((t - ts - 300 - (ci - old - 1) * 500 - j * 150) / 650) : 1; if (p <= 0) return;
            const y = BASE - (j + .5) * bh - (1 - p) * 420;
            g.globalAlpha = Math.min(1, p * 2) * (on ? 1 : .6);
            g.fillStyle = col(b.c, .92); g.fillRect(cx - bw / 2, y - bh / 2 + 2, bw, bh - 4); g.strokeStyle = col('bg', .28); g.lineWidth = 2; for (let r = 1; r < 8; r++) { const rx = cx - bw / 2 + bw * r / 8; g.beginPath(); g.moveTo(rx, y - bh / 2 + 7); g.lineTo(rx, y + bh / 2 - 7); g.stroke(); }
          });
          g.globalAlpha = 1;
          const done = fresh ? ease((t - ts - 300 - (ci - old - 1) * 500 - c.list.length * 150 - 300) / 600) : 1;
          let j0 = 0; while (j0 < c.list.length) { const b = c.list[j0], y = BASE - (j0 + b.k / 2) * bh; g.globalAlpha = done * (on ? 1 : .7); g.fillStyle = INK; if (b.name) label(b.name, cx, y + 11, Math.min(32, Math.max(20, bh * b.k * .5)), 'center'); j0 += b.k; }
          g.globalAlpha = on ? 1 : .7;
          text(c.lab, cx, BASE + 48, 30, on ? 800 : 600, on ? col('hi', 1) : INK, 'center', gapX - 12);
          if (c.val) { g.globalAlpha *= done; text(c.val, cx, BASE + 88, 26, 600, MUTE, 'center', gapX - 12); }
          g.globalAlpha = 1;
        });
        if (spec.unit) text(String(spec.unit), 110, 136, 28, 500, MUTE);
      }
    };
  }
});
Object.assign(SCENE_KIND, {
  /* 20 저울: 양쪽 접시에 근거가 하나씩 올라가고 저울이 기운다 */
  scale(E) {
    const { g, spec, items, N, col, text, label, box, ease, lerp, INK, MUTE, PANEL } = E;
    const side = k => { const o = spec[k] || {}; return { name: String(o.name == null ? '' : o.name), c: N[o.color] ? o.color : k === 'left' ? 'red' : 'blue' }; };
    const SD = [side('left'), side('right')], W = items.filter(it => it.name != null).map(it => Object.assign(it, { sd: it.side === 'right' ? 1 : 0, w: +it.w > 0 ? +it.w : 1 }));
    if (!W.length) throw new Error('add');
    const PX = 960, PY = 205, HL = 520, STR = 300, tw = scTw(); let ts = 0;
    const sums = step => [0, 1].map(k => W.filter(w => w.sd === k && w.si <= step).reduce((a, w) => a + w.w, 0));
    return {
      go(s, i, prev, now) { ts = now; const q = sums(i), th = q[0] + q[1] ? clamp((q[1] - q[0]) / Math.max(q[0], q[1], 1) * .2, -.2, .2) : 0; tw.set('th', th, now, 1500, prev < i && prev >= 0 ? 900 : 0, 0); },
      settle() {},
      draw(t) {
        const step = E.step(), th = tw.get('th', t), ex = Math.cos(th) * HL, ey = Math.sin(th) * HL;
        g.strokeStyle = col('ink', .75); g.lineCap = 'round'; g.lineWidth = 12; g.beginPath(); g.moveTo(PX, PY); g.lineTo(PX, 742); g.stroke();
        g.lineWidth = 12; g.beginPath(); g.moveTo(PX - 150, 748); g.lineTo(PX + 150, 748); g.stroke();
        g.lineWidth = 10; g.beginPath(); g.moveTo(PX - ex, PY - ey); g.lineTo(PX + ex, PY + ey); g.stroke();
        g.fillStyle = col('hi', 1); g.beginPath(); g.arc(PX, PY, 17, 0, 6.2832); g.fill();
        [0, 1].forEach(k => {
          const x = PX + (k ? ex : -ex), y0 = PY + (k ? ey : -ey), py = y0 + STR, hw = 190;
          g.strokeStyle = col('ink', .5); g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y0); g.lineTo(x - hw, py); g.moveTo(x, y0); g.lineTo(x + hw, py); g.stroke();
          g.strokeStyle = col(SD[k].c, 1); g.lineWidth = 9; g.beginPath(); g.moveTo(x - hw - 16, py); g.lineTo(x + hw + 16, py); g.stroke();
          let n = 0;
          W.filter(w => w.sd === k && w.si <= step).slice(0, 4).forEach(w => {
            const p = ease((t - w.t0) / 700); if (p <= 0) return; const hh = 50, by = py - 8 - (n + 1) * (hh + 6) - (1 - p) * 160; n++;
            g.globalAlpha = Math.min(1, p * 1.6); box(x - hw + 8, by, hw * 2 - 16, hh, 10); g.fillStyle = col('bg', 1); g.fill(); g.fillStyle = col(SD[k].c, .16); g.fill(); box(x - hw + 8, by, hw * 2 - 16, hh, 10); g.strokeStyle = col(SD[k].c, .9); g.lineWidth = 2.5; g.stroke();
            text(String(w.name), x, by + 35, 27, 700, INK, 'center', hw * 2 - 36); g.globalAlpha = 1;
          });
          text(SD[k].name, x, py + 64, 42, 800, col(SD[k].c, 1), 'center', 460);
        });
        if (spec.question) text(String(spec.question), PX, 142, 30, 600, MUTE, 'center', 900);
      }
    };
  },

  /* 21 줄다리기: 두 세력 사이에서 매듭이 단계마다 이쪽저쪽으로 끌려간다 */
  tug(E) {
    const { g, spec, N, col, text, label, disc, ease, lerp, INK, MUTE } = E;
    const side = k => { const o = spec[k] || {}; return { name: String(o.name == null ? '' : o.name), c: N[o.color] ? o.color : k === 'left' ? 'purple' : 'teal' }; };
    const SD = [side('left'), side('right')], st = spec.steps.map((s, i) => ({ pos: clamp(scNum(s.pos) ? +s.pos : 0, -100, 100), lab: s.label == null ? '' : String(s.label) }));
    const Y = 380, X = p => 960 + p * 4.6, tw = scTw(); let cur = 0, ts = 0;
    return {
      go(s, i, prev, now) { cur = i; ts = now; tw.set('p', st[i].pos, now, 1500, 200, st[i].pos); },
      settle() {},
      draw(t) {
        const p = tw.get('p', t), kx = X(p), sh = kx - 960, pull = Math.sin(t * .009) * 3;
        g.setLineDash([10, 10]); g.strokeStyle = col('ink', .35); g.lineWidth = 2.5; g.beginPath(); g.moveTo(960, Y - 120); g.lineTo(960, Y + 190); g.stroke(); g.setLineDash([]);
        text(String((spec.labels || {}).center || '균형'), 960, Y - 134, 22, 500, MUTE, 'center');
        g.strokeStyle = col('ink', .8); g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(250 + sh + pull, Y); g.lineTo(1670 + sh + pull, Y); g.stroke();
        [0, 1].forEach(k => { for (let j = 0; j < 3; j++) { const x = (k ? 1420 + j * 95 : 500 - j * 95) + sh + pull; scIcon(g, 'person', x, Y - 34, 76, col(SD[k].c, 1), col('bg', 1)); } text(SD[k].name, (k ? 1515 : 405) + sh * .35, Y - 108, 44, 800, col(SD[k].c, 1), 'center', 420); });
        g.fillStyle = col('hi', 1); g.beginPath(); g.moveTo(kx + pull, Y + 8); g.lineTo(kx + pull - 22, Y + 62); g.lineTo(kx + pull + 22, Y + 62); g.closePath(); g.fill(); disc(kx + pull, Y, 15); g.fill();
        const TY = 590; g.strokeStyle = col('ink', .25); g.lineWidth = 2; g.beginPath(); g.moveTo(X(100), TY); g.lineTo(X(-100), TY); g.stroke();
        st.forEach((q, i) => {
          if (i > cur) return; const on = i === cur, x = X(q.pos), a = on ? ease((t - ts - 900) / 700) : 1, row = TY + 42 + (i % 4) * 38;
          g.globalAlpha = a * (on ? 1 : .6); g.fillStyle = col(on ? 'hi' : 'ink', on ? 1 : .55); disc(x, TY, on ? 10 : 7); g.fill();
          if (on) { if (q.lab) { g.fillStyle = col('hi', 1); label(q.lab, clamp(x, 400, 1520), Y + 112, 34, 'center'); } }
          else { g.strokeStyle = col('ink', .4); g.lineWidth = 2; g.beginPath(); g.moveTo(x, TY); g.lineTo(x, row - 24); g.stroke(); if (q.lab) { g.fillStyle = MUTE; label(q.lab, clamp(x, 330, 1590), row, 24, 'center'); } }
          g.globalAlpha = 1;
        });
      }
    };
  },

  /* 22 계보: 뿌리에서 가지가 갈라져 나온다 (왕위 계승, 붕당 분화, 학파) */
  tree(E) {
    const { g, spec, items, N, col, text, box, ease, lerp, cl, INK, MUTE, PANEL } = E;
    const ND = {}, list = items.filter(it => it.id != null && it.type !== 'link').slice(0, 40);
    list.forEach(it => { it.id = String(it.id); it.name = String(it.name == null ? it.id : it.name); ND[it.id] = it; });
    if (!list.length) throw new Error('nodes');
    const kids = {}; list.forEach(n => { const p = n.parent != null && ND[String(n.parent)] && String(n.parent) !== n.id ? String(n.parent) : null; n.par = p; if (p) (kids[p] = kids[p] || []).push(n); });
    let leaf = 0, maxD = 0; const seen = new Set();
    const place = (n, d) => { if (seen.has(n.id)) return; seen.add(n.id); n.d = d; maxD = Math.max(maxD, d); const ch = kids[n.id] || []; if (!ch.length) n.u = leaf++; else { ch.forEach(c => place(c, d + 1)); const us = ch.filter(c => c.u != null); n.u = us.length ? (us[0].u + us[us.length - 1].u) / 2 : leaf++; } };
    list.filter(n => !n.par).forEach(r => place(r, 0)); list.forEach(n => { if (n.u == null) place(n, 0); });
    const right = spec.dir === 'right', dn = Math.max(1, maxD);
    list.forEach(n => {
      if (right) { const sx = Math.min(480, 1440 / dn), sy = Math.min(120, 590 / leaf); n.w = Math.min(300, sx - 70); n.h = Math.min(74, sy - 12); n.px = 960 - dn * sx / 2 + n.d * sx; n.py = 455 + (n.u - (leaf - 1) / 2) * sy; }
      else { const sx = Math.min(330, 1680 / leaf), sy = Math.min(180, 520 / dn); n.w = Math.min(280, sx - 22); n.h = 72; n.px = 960 + (n.u - (leaf - 1) / 2) * sx; n.py = (maxD ? 455 - dn * sy / 2 : 455) + n.d * sy; }
    });
    let foc = null;
    return {
      go(s) { foc = scFocus(s); },
      settle() {},
      draw(t) {
        const step = E.step();
        list.forEach(n => {
          const pa = n.par && ND[n.par]; if (!pa || n.si > step || pa.si > step) return;
          const p = ease((t - n.t0 + 250) / 800); if (p <= 0) return;
          const pts = right ? [[pa.px + pa.w / 2, pa.py], [(pa.px + pa.w / 2 + n.px - n.w / 2) / 2, pa.py], [(pa.px + pa.w / 2 + n.px - n.w / 2) / 2, n.py], [n.px - n.w / 2, n.py]]
            : [[pa.px, pa.py + pa.h / 2], [pa.px, (pa.py + pa.h / 2 + n.py - n.h / 2) / 2], [n.px, (pa.py + pa.h / 2 + n.py - n.h / 2) / 2], [n.px, n.py - n.h / 2]];
          const seg = [0, 1, 2].map(i => Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])), tot = seg[0] + seg[1] + seg[2] || 1; let left = p * tot;
          const on = foc && foc.includes(n.id) && foc.includes(pa.id);
          g.globalAlpha = foc && !on ? .2 : 1; g.strokeStyle = on ? col('hi', 1) : col('ink', .5); g.lineWidth = on ? 5 : 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
          for (let i = 0; i < 3 && left > 0; i++) { const w = cl(left / (seg[i] || 1)); g.lineTo(lerp(pts[i][0], pts[i + 1][0], w), lerp(pts[i][1], pts[i + 1][1], w)); left -= seg[i]; }
          g.stroke(); g.globalAlpha = 1;
        });
        list.forEach(n => {
          if (n.si > step) return; const p = ease((t - n.t0) / 600); if (p <= 0) return; const on = foc && foc.includes(n.id), fs = Math.min(32, n.h * .44);
          g.globalAlpha = p * (foc && !on ? .28 : 1); box(n.px - n.w / 2, n.py - n.h / 2, n.w, n.h, 14); g.fillStyle = PANEL; g.fill();
          g.strokeStyle = col(on ? 'hi' : (N[n.color] ? n.color : 'blue'), 1); g.lineWidth = on ? 5 : 3.5; g.stroke();
          text(n.name, n.px, n.py + fs * .36 - (n.note ? fs * .32 : 0), fs, 700, INK, 'center', n.w - 18); if (n.note) text(String(n.note), n.px, n.py + n.h / 2 - 9, Math.min(20, fs * .66), 400, MUTE, 'center', n.w - 14);
          g.globalAlpha = 1;
        });
      }
    };
  },

  /* 23 피라미드: 층이 하나씩 쌓이며 위아래 구조가 드러난다 */
  pyramid(E) {
    const { g, spec, N, col, text, label, ease, lerp, INK, MUTE } = E;
    const LY = scArr(spec.layers).filter(l => l && l.name != null).slice(0, 7).map((l, i) => ({ name: String(l.name), note: l.note == null ? '' : String(l.note), val: l.value == null ? '' : String(l.value), c: N[l.color] ? l.color : SC_PAL[i % SC_PAL.length] }));
    const n = LY.length; if (n < 2) throw new Error('layers');
    const CX = 720, TOP = 175, BOT = 745, HW = 520, lh = (BOT - TOP) / n, fromTop = spec.order === 'top';
    const hwAt = y => (y - TOP) / (BOT - TOP) * HW * .88 + HW * .12;
    const vis = spec.steps.map((s, si) => { const sh = s.show; if (Array.isArray(sh)) return LY.map((_, i) => sh.map(Number).includes(i)); const k = scNum(sh) ? clamp(Math.round(+sh), 0, n) : n; return LY.map((_, i) => (fromTop ? i < k : i >= n - k)); });
    const tw = scTw(); let foc = null;
    return {
      go(s, i, prev, now) { foc = Array.isArray(s.focus) && s.focus.length ? s.focus.map(Number) : null; let c = 0; const ord = LY.map((_, k) => (fromTop ? k : n - 1 - k)); ord.forEach(k => { const fresh = vis[i][k] && !(prev >= 0 && vis[prev][k]); tw.set('v' + k, vis[i][k] ? 1 : 0, now, 800, fresh ? 250 + (c++) * 320 : 0, 0); }); },
      settle() {},
      draw(t) {
        LY.forEach((l, i) => {
          const p = tw.get('v' + i, t); if (p <= .005) return; const y0 = TOP + i * lh, y1 = y0 + lh - 6, dy = (1 - p) * (fromTop ? -40 : 40), a = p * (foc && !foc.includes(i) ? .28 : 1);
          g.globalAlpha = a; g.beginPath(); g.moveTo(CX - hwAt(y0), y0 + dy); g.lineTo(CX + hwAt(y0), y0 + dy); g.lineTo(CX + hwAt(y1), y1 + dy); g.lineTo(CX - hwAt(y1), y1 + dy); g.closePath(); g.fillStyle = col(l.c, .9); g.fill();
          const my = (y0 + y1) / 2 + dy, fs = Math.min(40, lh * .42); g.fillStyle = INK; label(l.name, CX, my + fs * .36, fs, 'center');
          const ex = CX + hwAt(my - dy) + 14; g.strokeStyle = col(l.c, .8); g.lineWidth = 2.5; g.beginPath(); g.moveTo(ex, my); g.lineTo(1290, my); g.stroke();
          if (l.val) text(l.val, 1310, my + (l.note ? -4 : 12), Math.min(38, lh * .4), 800, col(l.c, 1), 'left', 480);
          if (l.note) text(l.note, 1310, my + (l.val ? 30 : 10), Math.min(26, lh * .3), 500, l.val ? MUTE : INK, 'left', 500);
          g.globalAlpha = 1;
        });
        if (spec.unit) text(String(spec.unit), 110, 136, 28, 500, MUTE);
      }
    };
  },

  /* 24 큰 숫자: 숫자가 올라가며 멈춘다. 단계마다 값이 바뀌거나 새 숫자가 더해진다 */
  counter(E) {
    const { g, spec, N, col, text, box, ease, INK, MUTE, PANEL } = E;
    const IT = scArr(spec.items).filter(q => q && q.name != null).slice(0, 4).map((q, i) => ({ name: String(q.name), unit: q.unit == null ? '' : String(q.unit), pre: q.prefix == null ? '' : String(q.prefix), note: q.note == null ? '' : String(q.note), dec: clamp(Math.round(+q.decimals || 0), 0, 3), c: N[q.color] ? q.color : SC_PAL[i % SC_PAL.length] }));
    const n = IT.length; if (!n) throw new Error('items');
    const V = []; spec.steps.forEach((s, si) => { const a = scArr(s.values); V.push(IT.map((_, i) => (scNum(a[i]) ? +a[i] : si ? V[si - 1][i] : null))); });
    const cw = Math.min(760, 1660 / n), fs = n === 1 ? 190 : n === 2 ? 150 : n === 3 ? 112 : 88, tw = scTw(); let cur = 0, ts = 0;
    return {
      go(s, i, prev, now) { cur = i; ts = now; IT.forEach((_, k) => { const v = V[i][k]; tw.set('v' + k, v == null ? 0 : v, now, 1900, 250 + k * 220, prev >= 0 && V[prev][k] != null ? V[prev][k] : 0); tw.set('a' + k, v == null ? 0 : 1, now, 600, v == null ? 0 : k * 220, 0); }); },
      settle() {},
      draw(t) {
        IT.forEach((q, k) => {
          const a = tw.get('a' + k, t); if (a < .01) return; const cx = 960 + (k - (n - 1) / 2) * cw, v = tw.get('v' + k, t), y = 470 + (1 - a) * 26;
          g.globalAlpha = a; box(cx - cw / 2 + 16, 215, cw - 32, 480, 22); g.fillStyle = PANEL; g.fill(); g.strokeStyle = col(q.c, .5); g.lineWidth = 2.5; g.stroke();
          text(q.name, cx, 290, n > 2 ? 30 : 36, 700, INK, 'center', cw - 70);
          const num = q.pre + v.toLocaleString('en-US', { minimumFractionDigits: q.dec, maximumFractionDigits: q.dec });
          const fin = q.pre + (V[cur][k] == null ? 0 : V[cur][k]).toLocaleString('en-US', { minimumFractionDigits: q.dec, maximumFractionDigits: q.dec });
          g.font = `800 ${fs}px ${E.FONT}`; const full = g.measureText(fin).width + (q.unit ? fs * .42 * q.unit.length + 10 : 0), f2 = fs * Math.min(1, (cw - 84) / full);
          g.font = `800 ${f2}px ${E.FONT}`; const nw = g.measureText(fin).width, uw = q.unit ? f2 * .42 * q.unit.length + 10 : 0, x0 = cx - (nw + uw) / 2;
          text(num, x0 + nw, y + f2 * .34, f2, 800, col(q.c, 1), 'right'); if (q.unit) text(q.unit, x0 + nw + 10, y + f2 * .34, f2 * .4, 700, col(q.c, 1), 'left');
          if (q.note) text(q.note, cx, 640, n > 2 ? 24 : 28, 500, MUTE, 'center', cw - 70);
          g.globalAlpha = 1;
        });
        const lab = spec.steps[cur].label; if (lab) { g.globalAlpha = ease((t - ts) / 600); text(String(lab), 1810, 150, 38, 800, col('hi', 1), 'right'); g.globalAlpha = 1; }
      }
    };
  },

  /* 25 꺾은선: 선이 스스로 그려지며 나아가고, 고비마다 표시가 붙는다 */
  curve(E) {
    const { g, spec, items, N, col, text, label, disc, ease, lerp, cl, INK, MUTE } = E;
    const S = scArr(spec.series).filter(q => q && scArr(q.points).length > 1).slice(0, 4).map((q, i) => ({ name: String(q.name == null ? '' : q.name), c: N[q.color] ? q.color : SC_PAL[i % SC_PAL.length], pts: scArr(q.points).filter(p => Array.isArray(p) && scNum(p[0]) && scNum(p[1])).map(p => [+p[0], +p[1]]).sort((a, b) => a[0] - b[0]) })).filter(q => q.pts.length > 1);
    if (!S.length) throw new Error('series');
    const xs = S.flatMap(q => q.pts.map(p => p[0])), ys = S.flatMap(q => q.pts.map(p => p[1])), x0 = Math.min(...xs), x1 = Math.max(...xs), yLo = spec.zero === false ? Math.min(...ys) : Math.min(0, ...ys), yHi0 = Math.max(...ys);
    const stepv = (() => { const r = (yHi0 - yLo) / 4 || 1, m = Math.pow(10, Math.floor(Math.log10(r))), f = r / m; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * m; })(), yHi = yLo + Math.ceil((yHi0 - yLo) / stepv - 1e-9) * stepv;
    const AX = 250, AR = 1700, AT = 200, AB = 680, X = v => AX + (v - x0) / ((x1 - x0) || 1) * (AR - AX), Y = v => AB - (v - yLo) / ((yHi - yLo) || 1) * (AB - AT), unit = String(spec.unit || ''), f2 = v => (Math.round(v * 100) / 100).toLocaleString('en-US');
    const valAt = (q, x) => { const p = q.pts; if (x <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (x <= p[i][0]) return lerp(p[i - 1][1], p[i][1], (x - p[i - 1][0]) / ((p[i][0] - p[i - 1][0]) || 1)); return p[p.length - 1][1]; };
    const tos = spec.steps.map((s, i) => (scNum(s.to) ? clamp(+s.to, x0, x1) : i === spec.steps.length - 1 ? x1 : null)); tos.forEach((v, i) => { if (v == null) tos[i] = i ? tos[i - 1] : x0 + (x1 - x0) / spec.steps.length; });
    const marks = items.filter(it => scNum(it.x)), tw = scTw();
    return {
      go(s, i, prev, now) { tw.set('to', tos[i], now, 2200, 200, x0); },
      settle() {},
      draw(t) {
        const to = tw.get('to', t, x0), step = E.step();
        for (let v = yLo; v <= yHi + 1e-9; v += stepv) { g.strokeStyle = col('ink', v === yLo ? .45 : .12); g.lineWidth = v === yLo ? 2.5 : 1.5; g.beginPath(); g.moveTo(AX, Y(v)); g.lineTo(AR, Y(v)); g.stroke(); text(scFmt(v), AX - 18, Y(v) + 8, 24, 500, MUTE, 'right'); }
        const span = x1 - x0, iv = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find(v => v >= span / 9) || 2000;
        for (let v = Math.ceil(x0 / iv) * iv; v <= x1 + 1e-9; v += iv) text(String(v), X(v), AB + 40, 24, 500, MUTE, 'center');
        if (unit) text(unit, AX - 18, AT - 26, 24, 500, MUTE, 'right'); if (spec.xLabel) text(String(spec.xLabel), AR, AB + 78, 24, 500, MUTE, 'right');
        S.forEach((q, si) => {
          g.strokeStyle = col(q.c, 1); g.lineWidth = 6; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); g.moveTo(X(q.pts[0][0]), Y(q.pts[0][1]));
          for (const p of q.pts) { if (p[0] > to) break; g.lineTo(X(p[0]), Y(p[1])); }
          const ex = Math.min(to, q.pts[q.pts.length - 1][0]), ev = valAt(q, ex); if (ex >= q.pts[0][0]) g.lineTo(X(ex), Y(ev)); g.stroke();
          if (ex < q.pts[0][0]) return;
          g.fillStyle = col(q.c, 1); disc(X(ex), Y(ev), 10); g.fill(); g.strokeStyle = col('bg', 1); g.lineWidth = 3; g.stroke();
          const right = X(ex) > AR - 190; g.fillStyle = col(q.c, 1); label((q.name ? q.name + ' ' : '') + f2(ev) + unit, X(ex) + (right ? -18 : 18), Y(ev) - 18 - (S.length > 1 && si % 2 ? -52 : 0), 28, right ? 'right' : 'left');
        });
        marks.forEach(m => {
          if (m.si > step || +m.x > to + 1e-9) return; const q = S[clamp(Math.round(+m.series || 0), 0, S.length - 1)], x = X(+m.x), y = Y(valAt(q, +m.x)), p = ease((t - Math.max(m.t0, 0)) / 600); if (p <= 0) return;
          const up = m.side !== 'down', ly = up ? Math.max(AT - 30, y - 70) : Math.min(AB - 24, y + 84);
          g.globalAlpha = p; g.strokeStyle = col('ink', .5); g.lineWidth = 2; g.setLineDash([5, 6]); g.beginPath(); g.moveTo(x, y); g.lineTo(x, ly + (up ? 10 : -28)); g.stroke(); g.setLineDash([]);
          g.fillStyle = col('bg', 1); disc(x, y, 9); g.fill(); g.strokeStyle = INK; g.lineWidth = 3.5; g.stroke();
          g.fillStyle = INK; label(String(m.name || ''), clamp(x, AX + 120, AR - 120), ly, 26, 'center'); g.globalAlpha = 1;
        });
      }
    };
  },

  /* 26 순위 바뀜: 막대가 길어지고 짧아지며 서로 자리를 바꾼다 */
  race(E) {
    const { g, spec, N, col, text, ease, lerp, INK, MUTE } = E;
    const IT = scArr(spec.items).filter(q => q && q.name != null).slice(0, 10).map((q, i) => ({ name: String(q.name), c: N[q.color] ? q.color : SC_PAL[i % SC_PAL.length] }));
    const n = IT.length; if (n < 2) throw new Error('items');
    const V = []; spec.steps.forEach((s, si) => { const a = scArr(s.values); V.push(IT.map((_, i) => (scNum(a[i]) ? Math.max(0, +a[i]) : si ? V[si - 1][i] : 0))); });
    const R = V.map(v => { const ord = v.map((_, i) => i).sort((a, b) => v[b] - v[a] || a - b), r = []; ord.forEach((i, k) => { r[i] = k; }); return r; });
    const maxV = Math.max(1e-9, ...V.flat()), rows = Math.min(n, clamp(Math.round(+spec.top || n), 2, 10)), rh = Math.min(140, 520 / rows), X0 = 470, XW = 1150, Y0 = 205, unit = String(spec.unit || '');
    const tw = scTw(); let cur = 0, ts = 0;
    return {
      go(s, i, prev, now) { cur = i; ts = now; IT.forEach((_, k) => { tw.set('v' + k, V[i][k], now, 1400, 200, 0); tw.set('r' + k, R[i][k], now, 1100, 500); }); },
      settle() {},
      draw(t) {
        IT.forEach((q, k) => {
          const r = tw.get('r' + k, t); if (r > rows - .4) return; const v = tw.get('v' + k, t), y = Y0 + r * rh, w = Math.max(4, v / maxV * XW), a = Math.min(1, rows - .4 - r + .4);
          g.globalAlpha = Math.min(1, a); g.fillStyle = col(q.c, .92); g.fillRect(X0, y + 7, w, rh - 14);
          text(q.name, X0 - 22, y + rh / 2 + 11, Math.min(32, rh * .42), 700, INK, 'right', 330);
          text(scFmt(v) + unit, X0 + w + 16, y + rh / 2 + 11, Math.min(32, rh * .42), 800, col(q.c, 1), 'left');
          g.globalAlpha = 1;
        });
        for (let r = 0; r < rows; r++) text(String(r + 1), 122, Y0 + r * rh + rh / 2 + 10, Math.min(28, rh * .36), 700, col('ink', .4), 'left');
        const lab = spec.steps[cur].label; if (lab) { g.globalAlpha = ease((t - ts) / 600); text(String(lab), 1810, 150, 44, 800, col('hi', 1), 'right'); g.globalAlpha = 1; }
        if (spec.note) text(String(spec.note), 110, 136, 26, 500, MUTE);
      }
    };
  }
});
Object.assign(SCENE_KIND, {
  /* 27 관문 통과: 많은 사람이 관문을 하나씩 지나며 걸러진다 */
  funnel(E) {
    const { g, spec, N, col, text, disc, ease, lerp, INK, MUTE } = E;
    const ST = scArr(spec.stages).filter(s => s && s.name != null && +s.n >= 0).slice(0, 5).map(s => ({ name: String(s.name), n: Math.round(+s.n), note: s.note == null ? '' : String(s.note) }));
    const m = ST.length; if (m < 2 || ST[0].n < 1) throw new Error('stages');
    const per = Math.max(1, Math.ceil(ST[0].n / 280)), D = ST.map((s, k) => (s.n > 0 ? Math.max(1, Math.round(s.n / per)) : 0)); for (let k = 1; k < m; k++) D[k] = Math.min(D[k], D[k - 1]);
    const X = k => 300 + k * (1340 / (m - 1)), cw = Math.min(340, 1340 / (m - 1) - 90), unit = String(spec.unit || '');
    const lay = D.map(n => { const c = Math.max(1, Math.ceil(Math.sqrt(n * cw / 400))), r = Math.ceil(n / c), gp = Math.min(30, cw / c, 400 / r); return { c, r, gp }; });
    const pos = (k, j) => { const L = lay[k]; return [X(k) + ((j % L.c) - (L.c - 1) / 2) * L.gp, 455 + (Math.floor(j / L.c) - (L.r - 1) / 2) * L.gp, L.gp * .36]; };
    const last = j => { let k = 0; while (k + 1 < m && j < D[k + 1]) k++; return k; };
    const tos = spec.steps.map((s, i) => clamp(scNum(s.to) ? Math.round(+s.to) : i, 0, m - 1));
    let cur = 0, old = 0, ts = 0;
    return {
      go(s, i, prev, now) { cur = tos[i]; old = prev >= 0 ? tos[prev] : cur; ts = now; },
      settle() {},
      draw(t) {
        for (let k = 1; k < m; k++) { const x = (X(k - 1) + X(k)) / 2, a = k <= cur ? 1 : .3; g.strokeStyle = col('ink', .5 * a); g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, 215); g.lineTo(x, 415); g.moveTo(x, 495); g.lineTo(x, 695); g.stroke(); }
        for (let j = D[0] - 1; j >= 0; j--) {
          const lk = last(j), a = pos(Math.min(lk, old), j), b = pos(Math.min(lk, cur), j), w = ease((t - ts - 300 - (j % 40) * 22) / 1100), stuck = lk < cur;
          g.fillStyle = stuck ? col('gray', .45) : col('hi', 1); disc(lerp(a[0], b[0], w), lerp(a[1], b[1], w), lerp(a[2], b[2], w)); g.fill();
        }
        ST.forEach((s, k) => {
          const on = k <= cur, a = k === cur && cur > old ? ease((t - ts - 1200) / 600) : on ? 1 : .35;
          g.globalAlpha = on ? 1 : .35; text(s.name, X(k), 168, 32, 700, k === cur ? col('hi', 1) : INK, 'center', 1340 / (m - 1) - 20);
          g.globalAlpha = on ? a : 0; text(s.n.toLocaleString('en-US') + unit, X(k), 742, 40, 800, k === cur ? col('hi', 1) : INK, 'center');
          if (s.note) text(s.note, X(k), 778, 22, 500, MUTE, 'center', 1340 / (m - 1) - 20); g.globalAlpha = 1;
        });
        if (per > 1) text('점 하나 = ' + per.toLocaleString('en-US') + unit, 110, 136, 26, 500, MUTE);
      }
    };
  },

  /* 28 주고받기: 여러 곳 사이를 물건이 오가며 교역의 고리가 이어진다 */
  trade(E) {
    const { g, spec, items, N, col, text, label, box, ease, lerp, cl, INK, MUTE, PANEL, FONT } = E;
    const ND = {}, list = scArr(spec.nodes).filter(n => n && n.id != null).slice(0, 8).map(n => { const o = Object.assign({}, n, { id: String(n.id), name: String(n.name == null ? n.id : n.name), px: 270 + cl((+n.x || 0) / 100) * 1380, py: 225 + cl((+n.y || 0) / 100) * 450 }); ND[o.id] = o; return o; });
    const F = items.filter(it => ND[String(it.from)] && ND[String(it.to)] && String(it.from) !== String(it.to));
    if (list.length < 2 || !F.length) throw new Error('nodes');
    F.forEach((f, i) => {
      const a = ND[String(f.from)], b = ND[String(f.to)], dx = b.px - a.px, dy = b.py - a.py, len = Math.hypot(dx, dy) || 1, bend = (scNum(f.bend) ? +f.bend : .2) * len;
      f.a = a; f.b = b; f.cx = (a.px + b.px) / 2 + dy / len * bend; f.cy = (a.py + b.py) / 2 - dx / len * bend; f.c = N[f.color] ? f.color : SC_PAL[i % SC_PAL.length]; f.icon = String(f.icon || 'crate');
      f.at = w => { const v = 1 - w; return [v * v * a.px + 2 * v * w * f.cx + w * w * b.px, v * v * a.py + 2 * v * w * f.cy + w * w * b.py]; };
    });
    let foc = null;
    return {
      go(s) { foc = scFocus(s); },
      settle() {},
      draw(t) {
        const step = E.step();
        F.forEach(f => {
          if (f.si > step) return; const p = ease((t - f.t0) / 1300); if (p <= 0) return; const dim = foc && !(foc.includes(f.a.id) || foc.includes(f.b.id)) ? .2 : 1, w0 = .13, w1 = .87;
          g.globalAlpha = dim; g.strokeStyle = col(f.c, .85); g.lineWidth = 5; g.lineCap = 'round'; g.beginPath();
          for (let w = w0; w <= lerp(w0, w1, p) + 1e-6; w += .02) { const q = f.at(w); if (w === w0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]); } g.stroke();
          if (p > .96) {
            const e = f.at(w1), d = f.at(w1 - .03), an = Math.atan2(e[1] - d[1], e[0] - d[0]); g.fillStyle = col(f.c, 1); g.beginPath(); g.moveTo(e[0] + 14 * Math.cos(an), e[1] + 14 * Math.sin(an));
            g.lineTo(e[0] - 20 * Math.cos(an - .5), e[1] - 20 * Math.sin(an - .5)); g.lineTo(e[0] - 20 * Math.cos(an + .5), e[1] - 20 * Math.sin(an + .5)); g.closePath(); g.fill();
            for (let j = 0; j < 3; j++) { const w = lerp(w0, w1 - .05, ((t - f.t0) * .00011 + j / 3) % 1), q = f.at(w); scIcon(g, f.icon, q[0], q[1], 40, col(f.c, 1), col('bg', 1)); }
          }
          if (f.name) { const mq = f.at(.5), ox = f.cx - (f.a.px + f.b.px) / 2, oy = f.cy - (f.a.py + f.b.py) / 2, ol = Math.hypot(ox, oy) || 1; g.globalAlpha = dim * ease((t - f.t0 - 700) / 600); g.fillStyle = col(f.c, 1); const ux = ox / ol; label(String(f.name), mq[0] + ux * 40, mq[1] + oy / ol * 44 + 10, 28, ux > .5 ? 'left' : ux < -.5 ? 'right' : 'center'); }
          g.globalAlpha = 1;
        });
        g.font = `700 34px ${FONT}`;
        list.forEach(n => {
          const w = Math.max(180, g.measureText(n.name).width + 60), a = foc && !foc.includes(n.id) ? .35 : 1; g.globalAlpha = a;
          box(n.px - w / 2, n.py - 44, w, 88, 44); g.fillStyle = col('bg', 1); g.fill(); box(n.px - w / 2, n.py - 44, w, 88, 44); g.fillStyle = PANEL; g.fill(); g.strokeStyle = col(N[n.color] ? n.color : 'ink', N[n.color] ? 1 : .6); g.lineWidth = 3.5; g.stroke();
          text(n.name, n.px, n.py + (n.note ? 2 : 12), 34, 700, INK, 'center'); if (n.note) text(String(n.note), n.px, n.py + 32, 20, 400, MUTE, 'center', w - 20); g.globalAlpha = 1;
        });
      }
    };
  },

  /* 29 기간 막대: 나란한 막대가 시간축 위에서 자라 겹치는 때와 어긋나는 때가 보인다 */
  spans(E) {
    const { g, spec, items, N, col, text, label, ease, lerp, INK, MUTE } = E;
    const R = items.filter(it => it.name != null && scNum(it.from) && scNum(it.to) && +it.to > +it.from).slice(0, 10).map((it, i) => Object.assign(it, { from: +it.from, to: +it.to, c: N[it.color] ? it.color : SC_PAL[i % SC_PAL.length] }));
    if (!R.length) throw new Error('add');
    const lo0 = Math.min(...R.map(r => r.from)), hi0 = Math.max(...R.map(r => r.to)), pad = (hi0 - lo0) * .04, lo = lo0 - pad, hi = hi0 + pad, AX = 430, AR = 1760, X = v => AX + (v - lo) / (hi - lo) * (AR - AX);
    const rh = Math.min(92, 490 / R.length), Y0 = 205, yr = v => (v < 0 ? '기원전 ' + Math.abs(Math.round(v)) : String(Math.round(v)));
    const lines = spec.steps.map(s => (s.line && scNum(s.line.at) ? { at: +s.line.at, name: s.line.name == null ? '' : String(s.line.name) } : null));
    let lts = 0, lcur = null;
    return {
      go(s, i, prev, now) { let l = null; for (let k = 0; k <= i; k++) if (lines[k]) l = lines[k]; if (l !== lcur) { lcur = l; lts = prev >= 0 ? now + 600 : now - 1e5; } },
      settle() {},
      draw(t) {
        const step = E.step(), span = hi - lo, iv = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find(v => v >= span / 8) || 2000, AB = Y0 + R.length * rh + 14;
        g.strokeStyle = col('ink', .4); g.lineWidth = 2.5; g.beginPath(); g.moveTo(AX, AB); g.lineTo(AR, AB); g.stroke();
        for (let v = Math.ceil(lo / iv) * iv; v <= hi; v += iv) { g.strokeStyle = col('ink', .1); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(v), Y0 - 10); g.lineTo(X(v), AB); g.stroke(); text(v === 0 ? '1' : yr(v), X(v), AB + 36, 22, 500, MUTE, 'center'); }
        if (lcur) { const p = ease((t - lts) / 800), x = X(lcur.at); g.globalAlpha = p; g.strokeStyle = col('hi', 1); g.lineWidth = 3.5; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(x, Y0 - 16); g.lineTo(x, Y0 - 16 + (AB - Y0 + 16) * p); g.stroke(); g.setLineDash([]); g.fillStyle = col('hi', 1); label((lcur.name ? lcur.name + ' · ' : '') + yr(lcur.at), clamp(x, AX + 150, AR - 150), Y0 - 30, 28, 'center'); g.globalAlpha = 1; }
        R.forEach((r, i) => {
          if (r.si > step) return; const p = ease((t - r.t0) / 1200); if (p <= 0) return; const y = Y0 + i * rh, x0 = X(r.from), w = (X(r.to) - x0) * p, bh = rh * .56;
          g.fillStyle = col(r.c, .92); g.fillRect(x0, y + (rh - bh) / 2, w, bh);
          g.globalAlpha = Math.min(1, p * 2); text(String(r.name), AX - 150, y + rh / 2 + 11, Math.min(32, rh * .42), 700, INK, 'right', 260);
          g.fillStyle = MUTE; label(yr(r.from), x0 - 10, y + rh / 2 + 8, 21, 'right'); g.globalAlpha = ease((p - .8) * 5);
          const tl = yr(r.to) + (r.note ? ' · ' + r.note : ''); if (x0 + w > AR - 150) { g.fillStyle = col('bg', 1); text(tl, x0 + w - 12, y + rh / 2 + 8, 21, 700, col('bg', 1), 'right'); } else { g.fillStyle = col(r.c, 1); label(tl, x0 + w + 10, y + rh / 2 + 8, 22, 'left'); }
          g.globalAlpha = 1;
        });
      }
    };
  },

  /* 30 공통점과 차이점: 두 원이 겹치고, 낱말이 왼쪽·가운데·오른쪽에 놓인다 */
  venn(E) {
    const { g, spec, items, N, col, text, disc, ease, INK } = E;
    const side = k => { const o = spec[k] || {}; return { name: String(o.name == null ? '' : o.name), c: N[o.color] ? o.color : k === 'left' ? 'blue' : 'gold' }; };
    const L = side('left'), Rt = side('right'), IT = items.filter(it => it.name != null).map(it => Object.assign(it, { zone: it.in === 'both' ? 1 : it.in === 'right' ? 2 : 0 }));
    if (!IT.length) throw new Error('add');
    const CY = 470, RR = 300, CXL = 760, CXR = 1160, ZX = [612, 960, 1308], ZW = [280, 190, 280], tw = scTw();
    [0, 1, 2].forEach(z => { const l = IT.filter(it => it.zone === z).slice(0, 6), lh = z === 1 ? 62 : 58; l.forEach((it, k) => { it.x = ZX[z]; it.y = CY + (k - (l.length - 1) / 2) * lh + 10; it.ok = true; }); });
    return {
      go(s, i, prev, now) { tw.set('b', IT.some(it => it.zone === 1 && it.si <= i) ? 1 : 0, now, 900, 300, 0); },
      settle() {},
      draw(t) {
        const step = E.step(), b = tw.get('b', t);
        [[CXL, L], [CXR, Rt]].forEach(q => { g.fillStyle = col(q[1].c, .13); disc(q[0], CY, RR); g.fill(); g.strokeStyle = col(q[1].c, 1); g.lineWidth = 4.5; g.stroke(); });
        if (b > .01) { g.save(); disc(CXL, CY, RR); g.clip(); g.fillStyle = col('hi', .2 * b); disc(CXR, CY, RR); g.fill(); g.restore(); }
        text(L.name, CXL - 250, 176, 38, 800, col(L.c, 1), 'right', 420); text(Rt.name, CXR + 250, 176, 38, 800, col(Rt.c, 1), 'left', 420);
        if (b > .01) { g.globalAlpha = b; text(String((spec.labels || {}).both || '공통점'), 960, CY - 274, 26, 700, col('hi', 1), 'center'); g.globalAlpha = 1; }
        IT.forEach(it => { if (!it.ok || it.si > step) return; const p = ease((t - it.t0) / 600); if (p <= 0) return; g.globalAlpha = p; text(String(it.name), it.x, it.y + (1 - p) * 14, it.zone === 1 ? 25 : 28, it.zone === 1 ? 700 : 600, INK, 'center', ZW[it.zone]); g.globalAlpha = 1; });
      }
    };
  },

  /* 31 도미노: 한 사건이 넘어지며 다음 사건을 차례로 쓰러뜨린다 */
  domino(E) {
    // v4.1: 검은 패에 흰 점·가운데 선·옆면 두께, 넘어진 패는 강조색, 맞은 패는 살짝 흔들림.
    // 이름표는 그 패 위에 붙어 함께 넘어진다(서 있을 때는 패 윗부분, 넘어지면 패 가운데). 긴 이름은 두 줄로.
    // "labels":"fall"이면 이름은 그 패가 넘어지기 직전에 나타나고 연도(note)는 처음부터 보인다.
    const { g, spec, col, text, box, INK, MUTE, FONT } = E;
    const T = scArr(spec.tiles).filter(q => q && q.name != null).slice(0, 8).map(q => ({ name: String(q.name), note: q.note == null ? '' : String(q.note) }));
    const n = T.length; if (n < 2) throw new Error('tiles');
    const Hh = n <= 5 ? 420 : n === 6 ? 380 : 340, W = Math.round(Hh / 4), D = 18, BASE = 740, gap = Math.min(330, (1780 - Hh - W) / (n - 1)), X0 = (1920 - (gap * (n - 1) + Hh + W)) / 2 + W / 2;
    const th = Math.asin(Math.min(1, (gap - W) / Hh)), late = spec.labels === 'fall';
    const fallen = spec.steps.map((s, i) => clamp(scNum(s.fall) ? Math.round(+s.fall) : i, 0, n));
    const tw = scTw(), hit = [];
    const PIP = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
    const TOP = [6, 5, 4, 3, 2, 6, 5, 4], BOT = [3, 1, 6, 2, 5, 4, 1, 3];
    // 이름표 크기: 한 줄로 들어가면 한 줄, 아니면 두 줄(띄어쓰기에서 나눔). 옆 패의 이름표와 겹치지 않는 폭 안에서 글자를 줄인다
    const maxW = gap - 24;
    const fit = s => {
      const sp = [...s.matchAll(/ /g)].map(m => m.index), cuts = sp.length ? sp : [Math.ceil(s.length / 2)];
      for (let fs = 44; fs >= 28; fs -= 2) {
        g.font = `800 ${fs}px ${FONT}`;
        if (g.measureText(s).width + 44 <= maxW) return { fs, lines: [s] };
        let best = null;
        cuts.forEach(c => { const a = s.slice(0, c).trim(), b = s.slice(c).trim(), w = Math.max(g.measureText(a).width, g.measureText(b).width); if (!best || w < best.w) best = { w, lines: [a, b] }; });
        if (best.w + 40 <= maxW) return { fs, lines: best.lines };
      }
      return { fs: 28, lines: [s] };
    };
    const LB = T.map(q => fit(q.name));
    return {
      go(s, i, prev, now) {
        const f = fallen[i], pf = prev >= 0 ? fallen[prev] : f;
        T.forEach((_, k) => {
          const j = k - pf, dl = 120 + j * 760, df = (late ? dl + 520 : 250 + j * 620);
          const on = k < f && k >= pf;
          tw.set('f' + k, k < f ? 1 : 0, now, 700, on ? df : 0, 0);
          tw.set('L' + k, k < f || !late ? 1 : 0, now, 380, on && late ? dl : 0, late ? 0 : 1);
          if (on) hit[k + 1] = now + df + 640; else if (k >= f) hit[k + 1] = 0;
        });
      },
      settle() {},
      draw(t) {
        g.strokeStyle = col('ink', .5); g.lineWidth = 5; g.beginPath(); g.moveTo(X0 - W - 80, BASE); g.lineTo(Math.min(1900, X0 + gap * (n - 1) + Hh + 60), BASE); g.stroke();
        const tags = [];
        T.forEach((q, k) => {
          const f = tw.get('f' + k, t), e = f * f, x = X0 + k * gap, on = f > .5;
          let an = (k === n - 1 ? Math.PI / 2 : th) * e;
          const dt = hit[k] ? t - hit[k] : -1;
          if (f < .02 && dt > 0 && dt < 900) an += .09 * Math.sin(dt / 900 * Math.PI * 3) * (1 - dt / 900);
          const face = on ? col('hi', 1) : col('ink', 1), pr = W / 84 * 9;
          g.save(); g.translate(x + W / 2, BASE); g.rotate(an);
          // 옆면과 윗면 (두께)
          g.beginPath(); g.moveTo(0, -Hh); g.lineTo(D, -Hh - D * .7); g.lineTo(D, -D * .7); g.lineTo(0, 0); g.closePath(); g.fillStyle = face; g.fill(); g.fillStyle = 'rgba(0,0,0,.38)'; g.fill();
          g.beginPath(); g.moveTo(-W, -Hh); g.lineTo(-W + D, -Hh - D * .7); g.lineTo(D, -Hh - D * .7); g.lineTo(0, -Hh); g.closePath(); g.fillStyle = face; g.fill(); g.fillStyle = 'rgba(255,255,255,.2)'; g.fill();
          // 앞면, 가운데 선, 점
          box(-W, -Hh, W, Hh, 12); g.fillStyle = face; g.fill();
          g.strokeStyle = col('bg', .75); g.lineWidth = 4; g.beginPath(); g.moveTo(-W + 14, -Hh / 2); g.lineTo(-14, -Hh / 2); g.stroke();
          g.fillStyle = col('bg', .95);
          [[TOP[k % 8], -Hh * .75], [BOT[k % 8], -Hh * .25]].forEach(([c, cy]) => PIP[c].forEach(([px, py]) => { g.beginPath(); g.arc(-W / 2 + px * W * .27, cy + py * Hh * .14, pr, 0, 6.2832); g.fill(); }));
          g.restore();
          // 이름표가 붙는 자리: 패를 따라 서 있을 때는 위쪽(80%), 넘어지면 가운데(45%)
          const r = .8 - .35 * Math.min(1, f), ax = -W / 2, ay = -Hh * r, ca = Math.cos(an), sa = Math.sin(an);
          tags.push({ k, q, on, la: tw.get('L' + k, t, late ? 0 : 1), cx: x + W / 2 + ax * ca - ay * sa, cy: BASE + ax * sa + ay * ca });
          if (q.note) text(q.note, x, BASE + 50, 34, 700, on ? col('hi', 1) : MUTE, 'center', gap - 8);
        });
        // 이름표는 모든 패 위에 그린다
        tags.forEach(({ k, q, on, la, cx, cy }) => {
          if (la < .01) return;
          const L = LB[k], lh = L.fs * 1.16;
          g.font = `800 ${L.fs}px ${FONT}`;
          const cw = Math.max(...L.lines.map(s => g.measureText(s).width)) + (L.lines.length > 1 ? 40 : 44), ch = lh * L.lines.length + 26;
          const lx = clamp(cx, cw / 2 + 16, 1904 - cw / 2), sy = cy + (1 - la) * 16, s0 = .86 + .14 * la;
          g.save(); g.globalAlpha = la; g.translate(lx, sy); g.scale(s0, s0);
          g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
          box(-cw / 2, -ch / 2, cw, ch, 14); g.fillStyle = col('bg', 1); g.fill();
          g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
          g.strokeStyle = on ? col('hi', 1) : INK; g.lineWidth = 5; g.stroke();
          L.lines.forEach((s, i) => text(s, 0, -ch / 2 + 13 + lh * i + L.fs * .9, L.fs, 800, on ? col('hi', 1) : INK, 'center'));
          g.restore();
        });
      }
    };
  },

  /* 32 중심과 둘레: 가운데를 여러 겹의 고리가 둘러싼다 (중앙과 지방, 천하 질서) */
  orbit(E) {
    const { g, spec, N, col, text, label, box, disc, ease, INK, MUTE, PANEL, FONT } = E;
    const RG = scArr(spec.rings).filter(r => r).slice(0, 3).map((r, i) => ({ name: r.name == null ? '' : String(r.name), items: scArr(r.items).map(String).slice(0, 12), count: clamp(Math.round(+r.count || 0), 0, 400), c: N[r.color] ? r.color : SC_PAL[i % SC_PAL.length] }));
    const m = RG.length; if (!m) throw new Error('rings');
    const CX = 960, CY = 462, r1 = m === 1 ? 560 : 760, r0 = m === 1 ? 560 : m === 2 ? 400 : 310, shows = spec.steps.map((s, i) => clamp(scNum(s.show) ? Math.round(+s.show) : i, 0, m)), tw = scTw();
    const rx = k => (m === 1 ? r0 : r0 + (r1 - r0) * k / (m - 1)), ry = k => rx(k) * .375, cen = spec.center || {};
    return {
      go(s, i, prev, now) { RG.forEach((_, k) => tw.set('r' + k, k < shows[i] ? 1 : 0, now, 900, k < shows[i] ? 200 + k * 300 : 0, 0)); },
      settle() {},
      draw(t) {
        RG.forEach((r, k) => {
          const p = tw.get('r' + k, t); if (p < .01) return; const a = rx(k) * (.9 + .1 * p), b = ry(k) * (.9 + .1 * p), rot = t * .000022 * (k % 2 ? -1 : 1);
          g.globalAlpha = p; g.strokeStyle = col(r.c, .55); g.lineWidth = 2.5; g.setLineDash([8, 10]); g.beginPath(); g.ellipse(CX, CY, a, b, 0, 0, 6.2832); g.stroke(); g.setLineDash([]);
          if (r.count && !r.items.length) for (let j = 0; j < r.count; j++) { const an = rot + j / r.count * 6.2832, wob = ((j * 37) % 7 - 3) * 6; g.fillStyle = col(r.c, .9); disc(CX + Math.cos(an) * (a + wob), CY + Math.sin(an) * (b + wob * .4), 5); g.fill(); }
          g.font = `700 26px ${FONT}`;
          r.items.forEach((nm, j) => {
            const an = rot + (j + (k % 2 ? .5 : 0)) / r.items.length * 6.2832 - Math.PI / 2, x = CX + Math.cos(an) * a, y = CY + Math.sin(an) * b, w = g.measureText(nm).width + 36;
            box(x - w / 2, y - 25, w, 50, 25); g.fillStyle = col('bg', 1); g.fill(); box(x - w / 2, y - 25, w, 50, 25); g.fillStyle = PANEL; g.fill(); g.strokeStyle = col(r.c, 1); g.lineWidth = 3; g.stroke(); text(nm, x, y + 9, 26, 700, INK, 'center');
          });
          g.globalAlpha = 1;
        });
        g.font = `800 40px ${FONT}`; const nm = String(cen.name == null ? '' : cen.name), cw = Math.max(200, g.measureText(nm).width + 70);
        box(CX - cw / 2, CY - 52, cw, 104, 52); g.fillStyle = col('hi', 1); g.fill(); text(nm, CX, CY + (cen.note ? 4 : 14), 40, 800, col('bg', 1), 'center'); if (cen.note) text(String(cen.note), CX, CY + 36, 21, 600, col('bg', .9), 'center', cw - 30);
        const vis = RG.map((r, k) => [r, k]).filter(e => tw.get('r' + e[1], t) > .5 && e[0].name);
        vis.forEach((e, i) => { g.globalAlpha = tw.get('r' + e[1], t); g.fillStyle = col(e[0].c, 1); disc(128, 128 + i * 40, 9); g.fill(); text(e[0].name, 150, 137 + i * 40, 26, 700, col(e[0].c, 1)); g.globalAlpha = 1; });
      }
    };
  }
});
Object.assign(SCENE_KIND, {
  /* 33 몫 떼어 가기: 한 덩어리에서 몫이 차례로 떨어져 나가고 남는 것이 보인다 */
  slice(E) {
    const { g, spec, items, N, col, text, label, ease, INK, MUTE } = E;
    const tot = spec.total || {}, TV = +tot.value > 0 ? +tot.value : 100, unit = String(tot.unit == null ? '%' : tot.unit), X0 = 300, X1 = 1620, X = v => X0 + v / TV * (X1 - X0);
    let acc = 0; const P = items.filter(it => it.name != null && +it.value > 0).slice(0, 6).map((it, i) => { const v = Math.min(+it.value, TV - acc), e = TV - acc; acc += v; return Object.assign(it, { v, e, s: e - v, c: N[it.color] ? it.color : SC_PAL[(i + 5) % SC_PAL.length] }); }).filter(p => p.v > 0);
    if (!P.length) throw new Error('add');
    const tw = scTw(), BY = 250, BH = 120, DY = 250;
    return {
      go(s, i, prev, now) { tw.set('rem', TV - P.filter(p => p.si <= i).reduce((a, p) => a + p.v, 0), now, 900, 200, TV); },
      settle() {},
      draw(t) {
        const step = E.step(), taken = P.filter(p => p.si <= step), remEnd = taken.length ? taken[taken.length - 1].s : TV, rem = tw.get('rem', t, TV);
        g.strokeStyle = col('ink', .3); g.lineWidth = 2; g.setLineDash([8, 8]); g.strokeRect(X0, BY, X1 - X0, BH); g.setLineDash([]);
        if (remEnd > 0) { g.fillStyle = col('hi', .92); g.fillRect(X0, BY, X(remEnd) - X0, BH); }
        text(String(tot.name == null ? '' : tot.name) + ' ' + scFmt(TV) + unit, X0, BY - 26, 30, 700, INK, 'left');
        const rl = String(spec.remain || '남은 몫') + ' ' + scFmt(Math.round(rem * 10) / 10) + unit, rw = X(remEnd) - X0;
        if (rw > 330) text(rl, X0 + rw / 2, BY + BH / 2 + 14, 38, 800, col('bg', 1), 'center', rw - 30); else { g.fillStyle = col('hi', 1); label(rl, X0, BY + BH + 50, 34, 'left'); }
        P.forEach((p, k) => {
          const x = X(p.s), w = X(p.e) - x;
          if (p.si > step) { g.strokeStyle = col('bg', .55); g.lineWidth = 2; g.beginPath(); g.moveTo(x, BY); g.lineTo(x, BY + BH); g.stroke(); return; }
          const q = ease((t - p.t0) / 900), y = BY + q * DY; g.fillStyle = col(p.c, .92); g.fillRect(x + 3, y, w - 6, BH);
          g.globalAlpha = ease((t - p.t0 - 500) / 500); const mw = Math.max(w + 60, 190), lx = clamp(x + w / 2, X0 + 80, X1 - 60);
          if (w > 150) text(scFmt(p.v) + unit, x + w / 2, y + BH / 2 + 13, 36, 800, col('bg', 1), 'center', w - 20);
          text(String(p.name) + (w > 150 ? '' : ' ' + scFmt(p.v) + unit), lx, y + BH + 44, 28, 700, col(p.c, 1), 'center', mw);
          if (p.to) text('→ ' + p.to, lx, y + BH + 80, 23, 500, MUTE, 'center', mw); g.globalAlpha = 1;
        });
      }
    };
  },

  /* 34 번져 나가기: 한두 곳에서 시작한 불씨가 들판 전체로 번진다 */
  spread(E) {
    const { g, spec, N, col, text, label, disc, ease, INK, MUTE } = E;
    const total = clamp(Math.round(+spec.total || 200), 10, 400), unit = String(spec.unit || ''), FX0 = 150, FX1 = 1290, FY0 = 190, FY1 = 730;
    const cols = Math.ceil(Math.sqrt(total * (FX1 - FX0) / (FY1 - FY0))), rows = Math.ceil(total / cols), gx = (FX1 - FX0) / cols, gy = (FY1 - FY0) / rows, rnd = j => { const v = Math.sin(j * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
    const O = scArr(spec.origins).filter(o => o).slice(0, 5).map(o => ({ x: FX0 + clamp(+o.x || 0, 0, 100) / 100 * (FX1 - FX0), y: FY0 + clamp(+o.y || 0, 0, 100) / 100 * (FY1 - FY0), name: o.name == null ? '' : String(o.name) }));
    if (!O.length) O.push({ x: (FX0 + FX1) / 2, y: (FY0 + FY1) / 2, name: '' });
    const D = []; for (let j = 0; j < total; j++) { const x = FX0 + (j % cols + .5 + (rnd(j) - .5) * .6) * gx, y = FY0 + (Math.floor(j / cols) + .5 + (rnd(j + 999) - .5) * .6) * gy; D.push({ x, y, d: Math.min(...O.map(o => Math.hypot(o.x - x, o.y - y))) }); }
    D.sort((a, b) => a.d - b.d); const rr = Math.min(gx, gy) * .27;
    let r = 0; const reach = spec.steps.map(s => (r = scNum(s.reach) ? clamp(Math.round(+s.reach), 0, total) : r)), labs = spec.steps.map(s => (s.label == null ? '' : String(s.label)));
    let cur = 0, old = 0, ts = 0, lab = ''; const tw = scTw();
    return {
      go(s, i, prev, now) { cur = reach[i]; old = prev >= 0 ? reach[prev] : cur; ts = now; lab = ''; for (let k = 0; k <= i; k++) if (labs[k]) lab = labs[k]; tw.set('n', cur, now, 1500, 200, cur); },
      settle() {},
      draw(t) {
        D.forEach((d, j) => {
          const p = j < old ? 1 : j < cur ? ease((t - ts - 200 - (j - old) / Math.max(1, cur - old) * 1400) / 350) : 0;
          if (p < 1) { g.fillStyle = col('ink', .16); disc(d.x, d.y, rr); g.fill(); }
          if (p > 0) { g.fillStyle = col('hi', p); disc(d.x, d.y, rr * (1 + .5 * Math.sin(p * Math.PI))); g.fill(); }
        });
        O.forEach(o => { if (o.name && cur > 0) { g.fillStyle = INK; label(o.name, o.x, o.y - rr - 12, 26, 'center'); } });
        const cx = 1560; if (lab) text(lab, cx, 330, 34, 700, INK, 'center', 420);
        text(Math.round(tw.get('n', t, cur)).toLocaleString('en-US'), cx, 470, 120, 800, col('hi', 1), 'center', 420);
        text('/ ' + total.toLocaleString('en-US') + unit, cx, 530, 32, 500, MUTE, 'center');
        if (spec.note) text(String(spec.note), cx, 600, 22, 500, MUTE, 'center', 440);
      }
    };
  },

  /* 35 지층: 아래에서 위로 층이 쌓이며, 층마다 나온 유물이 놓인다 */
  dig(E) {
    const { g, spec, N, col, text, box, ease, INK, MUTE, PANEL, FONT } = E;
    const L = scArr(spec.layers).filter(l => l && l.name != null).slice(0, 6).map((l, i) => ({ name: String(l.name), note: l.note == null ? '' : String(l.note), when: l.when == null ? '' : String(l.when), items: scArr(l.items).map(String).slice(0, 5), c: N[l.color] ? l.color : SC_PAL[i % SC_PAL.length] }));
    const n = L.length; if (!n) throw new Error('layers');
    const BOT = 730, h = Math.min(130, 560 / n), X0 = 420, X1 = 1500, shows = spec.steps.map((s, i) => clamp(scNum(s.show) ? Math.round(+s.show) : i + 1, 0, n)), tw = scTw();
    return {
      go(s, i, prev, now) { L.forEach((_, k) => tw.set('l' + k, k < shows[i] ? 1 : 0, now, 800, k < shows[i] ? 150 + k * 250 : 0, 0)); },
      settle() {},
      draw(t) {
        const top = BOT - n * h; g.strokeStyle = col('ink', .3); g.lineWidth = 2; g.setLineDash([8, 8]); g.strokeRect(X0, top, X1 - X0, n * h); g.setLineDash([]);
        text('↓ 깊을수록 오래된 층', X0, BOT + 44, 23, 500, MUTE, 'left'); text('지표면', X0, top - 16, 23, 500, MUTE, 'left');
        L.forEach((l, k) => {
          const p = ease(tw.get('l' + k, t, 0)); if (p < .01) return; const y = BOT - (k + 1) * h - (1 - p) * 40; g.globalAlpha = p;
          g.fillStyle = col('bg', 1); g.fillRect(X0, y, X1 - X0, h); g.fillStyle = col(l.c, .24); g.fillRect(X0, y, X1 - X0, h); g.strokeStyle = col(l.c, .9); g.lineWidth = 3; g.strokeRect(X0, y, X1 - X0, h);
          text(l.name, X0 - 28, y + h / 2 + (l.note ? -2 : 11), 32, 800, col(l.c, 1), 'right', 300); if (l.note) text(l.note, X0 - 28, y + h / 2 + 30, 21, 500, MUTE, 'right', 300);
          if (l.when) text(l.when, X1 + 26, y + h / 2 + 9, 24, 600, MUTE, 'left', 300);
          g.font = `700 26px ${FONT}`; const ws = l.items.map(s => g.measureText(s).width + 40), gap = 22, tot = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1), sc = Math.min(1, (X1 - X0 - 50) / Math.max(1, tot)), ch = Math.min(54, h - 26);
          let x = (X0 + X1) / 2 - tot * sc / 2; l.items.forEach((s, j) => { const w = ws[j] * sc; box(x, y + h / 2 - ch / 2, w, ch, ch / 2); g.fillStyle = PANEL; g.fill(); g.strokeStyle = col(l.c, 1); g.lineWidth = 2.5; g.stroke(); text(s, x + w / 2, y + h / 2 + 9, 26, 700, INK, 'center', w - 18); x += w + gap * sc; });
          g.globalAlpha = 1;
        });
      }
    };
  },

  /* 36 맞대 보기: 두 편의 힘을 항목마다 좌우 막대로 견준다 */
  versus(E) {
    const { g, spec, items, N, col, text, ease, INK, MUTE } = E;
    const side = k => { const o = spec[k] || {}; return { name: String(o.name == null ? '' : o.name), c: N[o.color] ? o.color : k === 'left' ? 'blue' : 'red' }; };
    const A = side('left'), B = side('right'), R = items.filter(it => it.name != null && scNum(it.left) && scNum(it.right)).slice(0, 6);
    if (!R.length) throw new Error('add');
    const rh = Math.min(120, 500 / R.length), Y0 = 250, LX = 800, RX = 1120, LEN = 560, fm = v => (+v).toLocaleString('en-US', { maximumFractionDigits: 1 });
    return {
      go() {}, settle() {},
      draw(t) {
        const step = E.step(); text(A.name, LX - LEN / 2, 190, 44, 800, col(A.c, 1), 'center', LEN); text(B.name, RX + LEN / 2, 190, 44, 800, col(B.c, 1), 'center', LEN);
        R.forEach((r, i) => {
          if (r.si > step) return; const p = ease((t - r.t0 - (i ? 0 : 0)) / 1100); if (p <= 0) return; const y = Y0 + i * rh, bh = rh * .52, by = y + (rh - bh) / 2, mx = Math.max(+r.left, +r.right, 1e-9), u = String(r.unit || '');
          const wl = +r.left / mx * LEN * p, wr = +r.right / mx * LEN * p;
          g.fillStyle = col(A.c, .9); g.fillRect(LX - wl, by, wl, bh); g.fillStyle = col(B.c, .9); g.fillRect(RX, by, wr, bh);
          g.globalAlpha = Math.min(1, p * 2); text(String(r.name), (LX + RX) / 2, y + rh / 2 + 11, Math.min(32, rh * .34), 700, INK, 'center', RX - LX - 30);
          g.globalAlpha = ease((p - .7) * 3.4); text(fm(r.left) + u, LX - wl - 14, y + rh / 2 + 11, 30, 800, col(A.c, 1), 'right', 230); text(fm(r.right) + u, RX + wr + 14, y + rh / 2 + 11, 30, 800, col(B.c, 1), 'left', 230); g.globalAlpha = 1;
        });
        if (spec.note) text(String(spec.note), 960, Y0 + R.length * rh + 40, 22, 500, MUTE, 'center', 1500);
      }
    };
  },

  /* 37 채워지는 표: 가로줄과 세로줄이 만나는 칸이 차례로 채워진다 */
  matrix(E) {
    const { g, spec, items, N, col, text, box, ease, INK, MUTE, PANEL } = E;
    const C = scArr(spec.cols).map(String).slice(0, 5), Rw = scArr(spec.rows).map(String).slice(0, 6), nc = C.length, nr = Rw.length; if (!nc || !nr) throw new Error('cols');
    const ri = v => (scNum(v) ? Math.round(+v) : Rw.indexOf(String(v))), ci = v => (scNum(v) ? Math.round(+v) : C.indexOf(String(v))), cells = {};
    const put = (r, c, v, it) => { if (r < 0 || r >= nr || c < 0 || c >= nc || v == null || v === '') return; const a = Array.isArray(v) ? v.map(String) : [String(v)]; cells[r + '_' + c] = { t: a[0], note: a[1] || '', si: it.si, t0: it.t0 + c * 200 }; };
    items.forEach(it => { if (Array.isArray(it.cells)) { if (it.col != null && it.row == null) it.cells.forEach((v, r) => put(r, ci(it.col), v, { si: it.si, t0: it.t0 + r * 200 - ci(it.col) * 200 })); else it.cells.forEach((v, c) => put(ri(it.row), c, v, it)); } else put(ri(it.row), ci(it.col), it.text, it); });
    const X0 = 130, LW = 290, X1 = 1790, cw = (X1 - X0 - LW) / nc, HY = 140, HH = 84, rh = Math.min(155, 500 / nr), GY = HY + HH + 12;
    const his = spec.steps.map(s => (s.hi == null ? null : s.hi)); let hi = null;
    return {
      go(s, i) { hi = his[i]; }, settle() {},
      draw(t) {
        const step = E.step(), hr = hi == null ? -1 : ri(Array.isArray(hi) ? hi[0] : hi.row != null ? hi.row : hi), hc = hi == null ? -1 : Array.isArray(hi) ? ci(hi[1]) : hi.col != null ? ci(hi.col) : -1;
        C.forEach((c, j) => { const x = X0 + LW + j * cw; box(x + 6, HY, cw - 12, HH, 16); g.fillStyle = col(SC_PAL[j % SC_PAL.length], .92); g.fill(); text(c, x + cw / 2, HY + HH / 2 + 13, 36, 800, col('bg', 1), 'center', cw - 40); });
        Rw.forEach((r, i) => {
          const y = GY + i * rh; if (i === hr && hc < 0) { box(X0, y + 4, X1 - X0, rh - 8, 14); g.fillStyle = col('hi', .16); g.fill(); }
          g.strokeStyle = col('ink', .16); g.lineWidth = 2; g.beginPath(); g.moveTo(X0, y + rh); g.lineTo(X1, y + rh); g.stroke();
          text(r, X0 + 24, y + rh / 2 + 11, Math.min(32, rh * .32), 800, INK, 'left', LW - 40);
          for (let j = 0; j < nc; j++) {
            const c = cells[i + '_' + j], x = X0 + LW + j * cw; if (i === hr && j === hc) { box(x + 6, y + 4, cw - 12, rh - 8, 14); g.fillStyle = col('hi', .2); g.fill(); g.strokeStyle = col('hi', 1); g.lineWidth = 3; g.stroke(); }
            if (!c || c.si > step) { g.fillStyle = col('ink', .14); g.beginPath(); g.arc(x + cw / 2, y + rh / 2, 6, 0, 6.2832); g.fill(); continue; }
            const p = ease((t - c.t0) / 550); if (p <= 0) continue; g.globalAlpha = p; const dy = (1 - p) * 14;
            text(c.t, x + cw / 2, y + rh / 2 + (c.note ? -2 : 11) + dy, Math.min(30, rh * .3), 700, INK, 'center', cw - 30); if (c.note) text(c.note, x + cw / 2, y + rh / 2 + 30 + dy, 22, 500, MUTE, 'center', cw - 30); g.globalAlpha = 1;
          }
        });
      }
    };
  },

  /* 38 발자취: 굽은 길 위의 정거장을 한 사람이 차례로 지나간다 */
  journey(E) {
    const { g, spec, N, col, text, label, disc, ease, lerp, INK, MUTE, PANEL } = E;
    const S = scArr(spec.stops).filter(s => s && s.name != null).slice(0, 8).map(s => ({ name: String(s.name), when: s.when == null ? '' : String(s.when) }));
    const n = S.length; if (n < 2) throw new Error('stops');
    const gap = 1440 / (n - 1), X = k => 240 + k * gap, Y = k => (k % 2 ? 530 : 400), tos = spec.steps.map((s, i) => clamp(scNum(s.to) ? Math.round(+s.to) : i, 0, n - 1)), tw = scTw(), icon = String(spec.icon || 'person');
    const at = u => { const k = Math.min(n - 2, Math.floor(u)), f = u - k; return [lerp(X(k), X(k + 1), f), lerp(Y(k), Y(k + 1), (1 - Math.cos(f * Math.PI)) / 2)]; };
    const path = (a, b) => { g.beginPath(); for (let u = a; ; u += .04) { const q = at(Math.min(u, b)); if (u === a) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]); if (u >= b) break; } g.stroke(); };
    return {
      go(s, i, prev, now) { tw.set('u', tos[i], now, 600 + 700 * Math.abs(tos[i] - (prev >= 0 ? tos[prev] : tos[i])), 200, tos[i]); },
      settle() {},
      draw(t) {
        const u = clamp(tw.get('u', t, 0), 0, n - 1); g.lineCap = 'round';
        g.strokeStyle = col('ink', .28); g.lineWidth = 7; g.setLineDash([4, 16]); path(0, n - 1); g.setLineDash([]);
        if (u > .001) { g.strokeStyle = col('hi', 1); g.lineWidth = 9; path(0, u); }
        S.forEach((s, k) => {
          const on = u >= k - .02, now = Math.abs(u - k) < .05, up = k % 2 === 0, x = X(k), y = Y(k), lx = clamp(x, 210, 1710), mw = Math.min(gap * 2 - 30, 430);
          disc(x, y, now ? 20 : 15); g.fillStyle = on ? col('hi', 1) : PANEL; g.fill(); g.strokeStyle = on ? col('hi', 1) : col('ink', .5); g.lineWidth = 3.5; g.stroke();
          g.globalAlpha = on ? 1 : .42; const y1 = up ? y - 128 : y + 62, y2 = up ? y - 92 : y + 100;
          if (s.when) text(s.when, lx, y1, 30, 800, on ? col('hi', 1) : INK, 'center', mw); text(s.name, lx, s.when ? y2 : (up ? y - 100 : y + 70), 26, 600, INK, 'center', mw); g.globalAlpha = 1;
        });
        const q = at(u); scIcon(g, icon, q[0], q[1] - 44, 60, col('ink', 1), col('bg', 1));
      }
    };
  }
});
const WIDGETS = {
  autocomplete: {
    keep: true,
    build(el) {
      const kb = wpart('div', 'hz-ac-kb');
      KB_ROWS.forEach(r => kb.appendChild(h('div', {}, [...r].map(ch => h('span', {}, ch)))));
      el.append(wpart('div', 'hz-ac-field', h('span', { class: 'hz-ac-typed' }), h('span', { class: 'hz-ac-caret' })),
        wpart('div', 'hz-ac-sugg', h('span'), h('span'), h('span')), kb);
      acSet(el, acWords(el).length, false);
    },
    init(el) { acSet(el, 0, false); },
    play(el, delay, st) {
      const words = acWords(el), n = words.length;
      if (st === 'off' || !n) { acSet(el, n, false); return delay; }
      if (st === 'calm') {
        later(delay, () => { acSet(el, n, false); const f = $('.hz-ac-field', el); if (f) anim(f, [{ opacity: .3 }, { opacity: 1 }], { duration: T(400) }); });
        return delay + T(400);
      }
      acSet(el, 0, false);
      const per = clamp(T(num(el.dataset.duration, 6000)) / n, T(300), T(900));
      let t = delay + T(250);
      words.forEach((w, i) => {
        later(t, () => {
          acSet(el, i, true);
          const c = $$('.hz-ac-sugg > span', el)[1];
          if (c) anim(c, [{ transform: 'scale(1)' }, { transform: 'scale(.9)' }, { transform: 'scale(1)' }], { duration: per * 0.5, easing: EASE });
        });
        later(t + per * 0.55, () => acSet(el, i + 1, false));
        t += per;
      });
      return t;
    }
  },
  unlock: {
    // 모양은 CSS(단계 없는 카드는 늘 잠김, data-open은 열림). 단계가 있는 카드만 처음에 잠가 둔다
    init(el) { $$(':scope > [data-card]', el).forEach(c => { if (hasStep(c)) c.classList.add('hz-locked'); }); }
  },
  scene: {
    // 쉬는 상태(편집·썸네일·인쇄)에서는 마지막 칸의 모습을 그려 둔다
    build(el) {
      el.appendChild(wpart('canvas', 'hz-sc-cv'));
      sceneMount(el, null, -1, false);
      const im = $(':scope > img', el);
      if (im && !im.__hzSc) { im.__hzSc = true; im.addEventListener('load', () => { const p = SCENES.get(el); if (el.isConnected && !(p && p.live && !p.dead)) decorate(el); }); }
    },
    init(el) { sceneMount(el, null, null, true); },
    play(el, delay, st) {
      const p = SCENES.get(el);
      if (!p || !p.live || p.dead || p.step >= 0) return delay;
      later(delay, () => { if (p.dead || p.step >= 0) return; p.go(0); if (strength() === 'off') p.settle(); p.cv.classList.remove('hz-sc-wait'); });
      return delay + (st === 'off' ? 0 : T(1200));
    }
  }
};

/* 그림 자리표시 (§6.3): 그림 파일이 없으면 점선 상자에 설명을 보여 준다 */
const PH_MARK = 'hz-placeholder';
const isPhSrc = v => typeof v === 'string' && v.startsWith('data:image/svg+xml') && v.includes(PH_MARK);
function phWrap(t, max) {
  const out = []; let line = '';
  t.split(/\s+/).filter(Boolean).forEach(w => {
    if (line && (line + ' ' + w).length > max) { out.push(line); line = w; } else line = line ? line + ' ' + w : w;
    while (line.length > max * 1.4) { out.push(line.slice(0, max)); line = line.slice(max); }
  });
  if (line) out.push(line);
  return out.slice(0, 5);
}
// 그림 상자의 크기(px): 숨은 슬라이드에서도 알 수 있게 style 값을 먼저 보고, %면 부모 크기에서 계산한다
function pxOf(el, k) {
  let f = 1;
  for (let n = el, d = 0; n && n.nodeType === 1 && d < 6; n = n.parentElement, d++) {
    const v = n.style[k] || '';
    if (/px$/.test(v)) return num(v) * f;
    if (/%$/.test(v)) { f *= num(v) / 100; continue; }
    const a = n.getAttribute(k); if (a && /^\d+(\.\d+)?$/.test(a)) return num(a) * f;
    const o = k === 'width' ? n.offsetWidth : n.offsetHeight; if (o) return o * f;
    if (n === el && !v) return 0;
  }
  return 0;
}
function phSvg(img, src) {
  const w = Math.round(pxOf(img, 'width') || 800);
  const hh = Math.round(pxOf(img, 'height') || Math.round(w * 0.75));
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fs = Math.round(clamp(Math.min(w, hh) / 11, 20, 44));
  const lines = phWrap(img.dataset.placeholder || img.getAttribute('alt') || '그림', Math.max(4, Math.floor((w - 70) / (fs * 0.98))));
  const file = (src || '').split('/').pop();
  const ic = Math.round(clamp(Math.min(w, hh) / 5, 36, 110));
  const totalH = ic + 20 + lines.length * fs * 1.3 + (file ? fs * 0.7 + 14 : 0);
  let y = Math.max(16, (hh - totalH) / 2);
  const ix = w / 2 - ic / 2, iy = y; y += ic + 20 + fs;
  const txt = lines.map((l, i) => `<text x="${w / 2}" y="${(y + i * fs * 1.3).toFixed(1)}" font-size="${fs}" font-weight="800" fill="#2f3654" text-anchor="middle">${esc(l)}</text>`).join('');
  const fy = y + (lines.length - 1) * fs * 1.3 + fs * 0.7 + 14;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}"><!--${PH_MARK}-->` +
    `<rect x="4" y="4" width="${w - 8}" height="${hh - 8}" rx="26" fill="#f7f5ef" fill-opacity=".92" stroke="#7d849c" stroke-width="5" stroke-dasharray="20 14"/>` +
    `<g transform="translate(${ix.toFixed(1)} ${iy.toFixed(1)}) scale(${(ic / 24).toFixed(3)})" fill="none" stroke="#7d849c" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${P.image}</g>` +
    `<g font-family="Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, sans-serif">${txt}` +
    (file ? `<text x="${w / 2}" y="${fy.toFixed(1)}" font-size="${Math.round(fs * 0.62)}" font-weight="700" fill="#4a5170" text-anchor="middle">그림 없음 · ${esc(file)}</text>` : '') + '</g></svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function markPlaceholder(img) {
  if (isPhSrc(img.getAttribute('src'))) return;
  const src = img.getAttribute('src') || '';
  img.setAttribute('data-hz-src', src);
  img.setAttribute('src', phSvg(img, src));
}
function watchImages(r) {
  $$('img[data-placeholder]', r).forEach(img => {
    if (img.__hzW) return;
    img.__hzW = true;
    const fail = () => { if (!isPhSrc(img.getAttribute('src'))) markPlaceholder(img); };
    img.addEventListener('error', fail);
    if (!img.getAttribute('src') || (img.complete && img.naturalWidth === 0)) fail();
  });
}
/* 영상 안내 (§6.3): 영상 파일이 없으면 상자 자리에 안내를 보여 준다 */
function watchVideos(r) {
  $$('video', r).forEach(v => {
    if (v.__hzW) { if (v.__hzMissing) videoNote(v); return; }
    v.__hzW = true;
    const fail = () => { if (v.__hzMissing) return; v.__hzMissing = true; videoNote(v); };
    v.addEventListener('error', fail);
    $$('source', v).forEach(s => s.addEventListener('error', fail));
    if (v.error || v.networkState === 3) fail();
    else setTimeout(() => { if (v.error || v.networkState === 3) fail(); }, 1500);
  });
}
function videoNote(v) {
  const host = v.parentElement;
  if (!host || $(':scope > .hz-video-missing', host)) return;
  const sEl = $('source[src]', v);
  const src = v.getAttribute('src') || (sEl ? sEl.getAttribute('src') : '') || '';
  const n = h('div', { class: 'hz-video-missing', 'data-hz-runtime': 'w', contenteditable: 'false' },
    h('span', { html: svgIcon('video') }), h('b', {}, '영상 파일을 찾을 수 없어요'), h('small', {}, src));
  if (host.classList.contains('slide')) {
    ['left', 'top', 'width', 'height', 'rotate'].forEach(k => { if (v.style[k]) n.style[k] = v.style[k]; });
    n.style.inset = 'auto';
    if (!v.style.height) n.style.height = v.offsetHeight + 'px';
  } else if (getComputedStyle(host).position === 'static') host.classList.add('hz-fx-rel');
  v.after(n);
}

/* ------------------------------------------------------------------ */
/* 보상: 색종이·별                                                     */
/* ------------------------------------------------------------------ */
const cctx = confettiC.getContext('2d');
let parts = [], confRaf = 0;
function celebrate(name = 'confetti', manual = false, at = null) {
  const st = strength();
  if (st === 'off' || st === 'calm') { if (manual) toast('모션 강도가 ‘끄기’나 ‘차분’이라 축하 효과가 꺼져 있어요'); return; }
  const rich = st === 'rich';
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (confettiC.width !== Math.round(innerWidth * dpr)) { confettiC.width = Math.round(innerWidth * dpr); confettiC.height = Math.round(innerHeight * dpr); }
  const cols = [accent(), accent2(), '#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#af52de', '#ff9500'];
  const vw = innerWidth, vh = innerHeight, sp = vh / 900;
  const add = p => parts.push(Object.assign({ rot: rand(0, 6.28), vr: rand(-.25, .25), born: performance.now(), life: rand(2400, 3600), c: cols[(Math.random() * cols.length) | 0], s: rand(7, 14) * sp }, p));
  if (name === 'stars') {
    const x = at ? at.x : vw / 2, y = at ? at.y : vh / 2;
    for (let i = 0; i < (rich ? 40 : 26); i++) { const a = rand(0, 6.28), v = rand(4, 11) * sp; add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, shape: 'star', g: .08 * sp, drag: .95, s: rand(12, 24) * sp, c: [accent2(), '#ffd34d', '#fff'][i % 3] }); }
  } else if (at && at.small) {
    for (let i = 0; i < (rich ? 90 : 55); i++) { const a = rand(-Math.PI, 0), v = rand(5, 13) * sp; add({ x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3 * sp, shape: Math.random() < .5 ? 'rect' : 'circle', g: .32 * sp, drag: .975 }); }
  } else {
    const n = rich ? 300 : 170;
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0;
      const a = (left ? -60 : -120) * Math.PI / 180 + rand(-.32, .32), v = rand(15, 27) * sp;
      add({ x: left ? -10 : vw + 10, y: vh + 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v, shape: Math.random() < .6 ? 'rect' : 'circle', g: .36 * sp, drag: .983 });
    }
  }
  if (!confRaf) confRaf = requestAnimationFrame(confFrame);
}
function starPath(c, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * .45 : r; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); }
function confFrame(now) {
  const dpr = confettiC.width / innerWidth;
  cctx.setTransform(1, 0, 0, 1, 0, 0); cctx.clearRect(0, 0, confettiC.width, confettiC.height);
  cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  parts = parts.filter(p => now - p.born < p.life && p.y < innerHeight + 60);
  parts.forEach(p => {
    p.vx *= p.drag; p.vy = p.vy * p.drag + p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
    const age = (now - p.born) / p.life;
    cctx.globalAlpha = age > .75 ? (1 - age) / .25 : 1;
    cctx.fillStyle = p.c; cctx.save(); cctx.translate(p.x, p.y); cctx.rotate(p.rot);
    if (p.shape === 'rect') cctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2 * (0.6 + 0.4 * Math.abs(Math.sin(p.rot * 3))));
    else if (p.shape === 'star') { starPath(cctx, p.s / 2); cctx.fill(); }
    else { cctx.beginPath(); cctx.arc(0, 0, p.s / 3, 0, 6.283); cctx.fill(); }
    cctx.restore();
  });
  if (parts.length) confRaf = requestAnimationFrame(confFrame);
  else { confRaf = 0; cctx.setTransform(1, 0, 0, 1, 0, 0); cctx.clearRect(0, 0, confettiC.width, confettiC.height); }
}

/* ------------------------------------------------------------------ */
/* 슬라이드 상태·단계                                                  */
/* ------------------------------------------------------------------ */
let slides = [], cur = 0, stepIdx = 0, steps = [], navToken = 0;
let editing = false, boardMode = false, tool = 'hand';
const PERSIST = ['highlight', 'underline', 'circle', 'color-shift', 'pick'];

function scan() { slides = $$(':scope > section.slide', deck); ensureIds(); }
function ensureIds() {
  const seen = new Set();
  slides.forEach((s, i) => {
    let id = s.dataset.id;
    if (!id || seen.has(id)) {
      const base = id || 'auto-' + (i + 1);
      let cand = base, k = 2;
      while (seen.has(cand) || (cand !== id && slides.some(o => o !== s && o.dataset.id === cand))) cand = base + '-' + (k++);
      s.dataset.id = cand;
    }
    seen.add(s.dataset.id);
  });
}
const newId = () => { let id; do { id = 's-' + Math.random().toString(36).slice(2, 8); } while (deck.querySelector(`[data-id="${id}"]`)); return id; };
const hasStep = el => el.dataset.step != null && el.dataset.step !== '';
const isEntrance = el => el.dataset.anim != null || hasStep(el) || el.dataset.widget === 'chapter';
const staggerChildAuto = el => { const p = el.parentElement; return !!p && p.dataset.anim === 'stagger' && !hasStep(el); };
const stepVal = v => (v == null || v === '' ? NaN : parseFloat(v));
function motionEls(slide) {
  return $$('[data-anim],[data-step],[data-emphasis],[data-exit],[data-interact-step],[data-interact],video,[data-roll],[data-widget="chapter"]', slide).filter(el => !el.closest('template,.notes,[data-hz-runtime]'));
}
function stepsOf(slide) {
  assignRemote(slide);
  const set = new Set();
  motionEls(slide).forEach(el => {
    [el.dataset.step, el.dataset.emphasisStep, el.dataset.exitStep].forEach(v => { const n = stepVal(v); if (!isNaN(n)) set.add(n); });
    iSteps(el).forEach(n => set.add(n)); rollSteps(el).forEach(n => set.add(n));
  });
  sceneEls(slide).forEach(el => sceneSteps(el).forEach(n => set.add(n))); // 모션 장면의 칸도 단계다
  return [...set].sort((a, b) => a - b);
}
const visible = () => slides.filter(s => editing || !s.hasAttribute('data-hidden'));
function nextIndex(d) {
  for (let i = cur + d; i >= 0 && i < slides.length; i += d) if (editing || !slides[i].hasAttribute('data-hidden')) return i;
  return cur;
}

function setInitial(slide) {
  motionEls(slide).forEach(el => {
    if (el.dataset.anim === 'stagger') [...el.children].forEach(c => { if (!hasStep(c) && !c.hasAttribute('data-hz-runtime')) c.classList.add('hz-pre'); });
    else if (isEntrance(el) && !staggerChildAuto(el) && !keepVisible(el)) el.classList.add('hz-pre');
    if (el.dataset.roll != null) rollSet(el, 0, false);
  });
  widgetsOf(slide).forEach(wInit);
}
function finalPre(slide) {
  motionEls(slide).forEach(el => {
    el.classList.remove('hz-pre');
    if (el.dataset.exit && !isNaN(stepVal(el.dataset.exitStep)) && el.dataset.exit !== 'strike') el.classList.add(el.dataset.exit === 'dim' ? 'hz-dimmed' : 'hz-gone');
    if (el.dataset.roll != null) rollSet(el, rollStops(el).length - 1, false);
  });
  sceneEls(slide).forEach(el => sceneMount(el, null, -1, true)); // 뒤로 오면 장면은 마지막 칸에서 움직인다
}
function finalPost(slide) {
  motionEls(slide).forEach(el => {
    if (el.dataset.exit === 'strike' && !isNaN(stepVal(el.dataset.exitStep))) exitEl(el, 'strike', true);
    if (PERSIST.includes(el.dataset.emphasis)) emphasize(el, el.dataset.emphasis, true);
  });
}
function playAuto(slide) {
  let end = 0;
  motionEls(slide).forEach(el => {
    // 단계가 없는 굴러가는 낱말은 슬라이드에 들어오면 첫 낱말에서 마지막 낱말로 굴러간다(앞 장과 이어 보이기)
    if (el.dataset.roll != null && !rollSteps(el).length && rollStops(el).length > 1) {
      const d = T(num(el.dataset.delay, 380)); later(d, () => rollSet(el, rollStops(el).length - 1, true)); end = Math.max(end, d + 1200);
    }
    if (el.__hzMorphed) {
      delete el.__hzMorphed; el.classList.remove('hz-pre');
      if (el.dataset.emphasis && el.dataset.emphasisStep == null) later(300, () => emphasize(el));
      return;
    }
    if (isEntrance(el)) { if (!hasStep(el) && !staggerChildAuto(el)) end = Math.max(end, enter(el)); }
    else if (el.dataset.emphasis && el.dataset.emphasisStep == null && !entranceAncestor(el)) {
      const d = T(num(el.dataset.delay)) + 300;
      later(d, () => emphasize(el)); end = Math.max(end, d + 900);
    }
  });
  // 단계도 등장 효과도 없는 위젯은 슬라이드에 들어오면 바로 움직인다 (챕터 등)
  widgetsOf(slide).forEach(w => { if (wOf(w) && !isEntrance(w)) end = Math.max(end, wPlay(w, T(num(w.dataset.delay)), strength())); });
  return end;
}
function doStep(slide, s) {
  let end = 0;
  motionEls(slide).forEach(el => {
    if (stepVal(el.dataset.step) === s && isEntrance(el)) end = Math.max(end, enter(el));
    if (stepVal(el.dataset.emphasisStep) === s) end = Math.max(end, emphasize(el));
    if (stepVal(el.dataset.exitStep) === s) end = Math.max(end, exitEl(el));
    const k = iSteps(el).indexOf(s); if (k >= 0) end = Math.max(end, stepInteract(el, true, false, k));
    const r = rollSteps(el).indexOf(s); if (r >= 0) end = Math.max(end, rollSet(el, r + 1, true));
  });
  sceneEls(slide).forEach(el => { const i = sceneSteps(el).indexOf(s); if (i >= 0) end = Math.max(end, sceneGo(el, i + 1)); });
  return end;
}
function revertStep(slide, s) {
  sceneEls(slide).forEach(el => { const i = sceneSteps(el).indexOf(s); if (i >= 0) sceneGo(el, i); });
  motionEls(slide).forEach(el => {
    const k = iSteps(el).indexOf(s); if (k >= 0) stepInteract(el, false, false, k);
    const r = rollSteps(el).indexOf(s); if (r >= 0) rollSet(el, r, false);
    if (stepVal(el.dataset.exitStep) === s) {
      el.getAnimations().forEach(a => { if (!isCssAnim(a)) a.cancel(); });
      el.classList.remove('hz-gone', 'hz-struck', 'hz-dimmed');
      $$(':scope > .hz-fx-strike', el).forEach(n => n.remove());
    }
    if (stepVal(el.dataset.emphasisStep) === s) { removeEmphasis(el); clearSpot(); }
    if (stepVal(el.dataset.step) === s && isEntrance(el) && wOf(el)) { resetWidget(el); if (!keepVisible(el)) el.classList.add('hz-pre'); return; }
    if (stepVal(el.dataset.step) === s && isEntrance(el) && isCard(el)) {
      el.getAnimations({ subtree: true }).forEach(a => { if (!isCssAnim(a)) a.cancel(); });
      $$('[data-hz-runtime]:not([data-hz-runtime="w"])', el).forEach(n => n.remove());
      el.classList.add('hz-locked'); return;
    }
    if (stepVal(el.dataset.step) === s && isEntrance(el)) {
      el.getAnimations({ subtree: true }).forEach(a => { if (!isCssAnim(a)) a.cancel(); });
      [...tweens].forEach(t => { if (el.contains(t.el)) t.cancel(); });
      $$('[data-hz-runtime]', el).forEach(n => { if (!n.matches('.hz-cover,.hz-hint,[data-hz-runtime="w"]') && !n.closest('[data-hz-runtime="w"]')) n.remove(); });
      unwrapIn(el); restoreCounts(el); removeEmphasis(el); $$('[data-emphasis]', el).forEach(removeEmphasis);
      if (el.dataset.anim === 'stagger') [...el.children].forEach(c => { if (!hasStep(c) && !c.hasAttribute('data-hz-runtime')) c.classList.add('hz-pre'); });
      else el.classList.add('hz-pre');
    }
  });
}
function cleanupSlide(slide) {
  if (!slide) return;
  $$('video', slide).forEach(v => { try { if (!v.paused) v.pause(); } catch (e) { /* 영상 없음 */ } }); // 슬라이드를 떠나면 영상은 멈춘다 (§6.3)
  stopAmbient(slide);
  cleanEl(slide);
}

/* ------------------------------------------------------------------ */
/* 웹 화면 넣기 (§6.4): data-embed="https://주소"인 상자는 그 슬라이드를 보는 동안에만 웹 화면(iframe)을 연다  */
/* 주소 속 {이름}은 처음 한 번 입력받아 이 브라우저에만 저장한다(파일에는 남지 않는다)                     */
/* ------------------------------------------------------------------ */
const embedNames = url => [...new Set((url.match(/\{([^}]+)\}/g) || []).map(s => s.slice(1, -1)))];
function closeEmbeds() { $$('#deck .hz-embed, #deck .hz-embed-form').forEach(n => n.remove()); }
function openEmbeds(slide) {
  closeEmbeds();
  if (!slide || IS_PW || editing || navigator.onLine === false) return;
  $$('[data-embed]', slide).forEach(box => {
    const url = box.dataset.embed || '';
    if (!/^https:\/\//.test(url)) return;
    const sec = store.get('secrets', {}) || {};
    const miss = embedNames(url).filter(n => !sec[n]);
    ensureHost(box);
    if (miss.length) { box.appendChild(embedForm(miss[0], box.offsetHeight < 240 || box.offsetWidth < 420)); return; }
    const src = url.replace(/\{([^}]+)\}/g, (m, n) => encodeURIComponent(sec[n]));
    box.appendChild(h('iframe', { class: 'hz-embed', 'data-hz-runtime': '', src, title: box.dataset.embedTitle || '웹 화면', allow: 'clipboard-write' }));
  });
}
function embedForm(name, small) {
  const inp = h('input', { type: 'password', placeholder: name, autocomplete: 'off', 'aria-label': name });
  const save = () => {
    const v = inp.value.trim(); if (!v) { inp.focus(); return; }
    const sec = store.get('secrets', {}) || {}; sec[name] = v; store.set('secrets', sec);
    toast(`‘${name}’ 저장했어요 · 이 컴퓨터 브라우저에만 있어요`, 2400);
    openEmbeds(slides[cur]);
  };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); save(); } });
  // 작은 상자는 한 줄 이름 + 입력 칸만 (저장되는 곳은 저장 뒤 알림으로 알려 준다)
  return h('form', { class: 'hz-embed-form' + (small ? ' hz-small' : ''), 'data-hz-runtime': '', onsubmit: e => { e.preventDefault(); save(); } },
    h('b', { class: 'hz-ef-t' }, small ? `‘${name}’ 한 번만` : `‘${name}’ 한 번만 넣어 주세요`),
    small ? null : h('small', { class: 'hz-ef-s' }, '이 컴퓨터 브라우저에만 저장되고 파일에는 남지 않아요'),
    h('span', { class: 'hz-ef-row' }, inp, h('button', { class: 'hz-b', type: 'submit' }, '저장')));
}
// 웹 화면이 보내는 이동 키·값 오류 (이 슬라이드에서 연 웹 화면과 그 안쪽 화면이 보낸 것만 받는다)
window.addEventListener('message', e => {
  const d = e.data;
  if (IS_PW || !d || typeof d !== 'object' || (d.hz !== 'embed-key' && d.hz !== 'embed-secret-bad')) return;
  const frames = $$('#deck .hz-embed').map(f => f.contentWindow);
  let w = e.source, mine = false;
  for (let i = 0; i < 6 && w && !mine; i++) { mine = frames.includes(w); try { if (w === w.parent) break; w = w.parent; } catch (err) { break; } }
  if (!mine) return;
  if (d.hz === 'embed-secret-bad') {
    const sec = store.get('secrets', {}) || {}; delete sec[String(d.name)]; store.set('secrets', sec);
    toast(`‘${d.name}’이(가) 맞지 않아요 · 다시 넣어 주세요`, 3000); openEmbeds(slides[cur]); return;
  }
  try { window.focus(); } catch (err) { /* 무시 */ }
  if (editing || modalOpen()) return;
  const k = String(d.key);
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Spacebar', 'Enter'].includes(k)) next();
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) prev();
  else if (k === 'Home') go(nextIndexFrom(-1, 1));
  else if (k === 'End') go(nextIndexFrom(slides.length, -1));
});
function nextIndexFrom(i, d) { for (i += d; i >= 0 && i < slides.length; i += d) if (!slides[i].hasAttribute('data-hidden')) return i; return cur; }

/* ------------------------------------------------------------------ */
/* 이동                                                                */
/* ------------------------------------------------------------------ */
function go(n, o = {}) {
  if (!slides.length) return;
  n = clamp(n, 0, slides.length - 1);
  const from = slides[cur], to = slides[n];
  const same = from === to;
  if (same && !o.force) return;
  const dir = o.dir || (n >= cur ? 1 : -1);
  finishAll(); clearSpot(); closeZoom(); galClose(true); hideTips(); fxLayer.innerHTML = ''; closeEmbeds();
  if (boardMode) setBoard(false);
  const token = ++navToken;
  cleanupSlide(to);
  cur = n; steps = stepsOf(to); stepIdx = 0;
  if (editing) {
    slides.forEach(s => { if (s !== to) { s.classList.remove('hz-active', 'hz-leaving', 'hz-top'); cleanupSlide(s); } });
    to.classList.add('hz-active');
    afterNav(); return;
  }
  const forward = dir > 0 && !o.final;
  if (forward) setInitial(to); else { finalPre(to); stepIdx = steps.length; }
  armInteractions(to);
  if (!forward) motionEls(to).forEach(el => { const is = iSteps(el); if (is.length) stepInteract(el, true, true, is.length - 1); }); // 뒤로 오면 끝난 모습
  openEmbeds(to); playAutoVideos(to);
  startAmbient(to);
  const type = o.instant ? 'none' : (dir > 0 ? (to.dataset.transition || deck.dataset.transition || 'fade') : ((from && from.dataset.transition) || deck.dataset.transition || 'fade'));
  transit(same ? null : from, to, type, dir, () => {
    if (from && !same && from !== slides[cur]) cleanupSlide(from);
    if (token !== navToken) return;
    if (forward) {
      const end = playAuto(to);
      if (to.dataset.celebrate) later(end + 250, () => celebrate(to.dataset.celebrate), false);
    } else finalPost(to);
  });
  afterNav();
}
// 들어올 때마다 처음부터 재생하는 영상 (§6.3, v3.7): <video autoplay muted loop>
function playAutoVideos(slide) {
  if (IS_PW || editing) return;
  $$('video', slide).filter(isAutoVideo).forEach(v => {
    if (v.closest('[data-interact="gallery"],template')) return;
    try { v.currentTime = 0; const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 영상 없음 */ }
  });
}
function afterStep() { updateChrome(); updateHash(); renderPresenter(); }
function afterNav() {
  updateChrome(); renderInk(); updateHash(); syncThumbs(); renderPresenter();
  if (editing) { selectEls([]); }
}
function next() {
  if (modalOpen()) return;
  if (blankMode) return setBlank(null); // 가린 화면은 먼저 걷는다
  if (boardMode) return boardNav(1);
  if (editing) return go(nextIndex(1), { instant: true });
  if (zoomed) { toggleZoom(zoomed); return; } // 크게 보기 중이면 먼저 원래 크기로 (리모컨 강의, §3.1)
  if (gal) { // 카드 덱: 남은 사진이 있으면 다음 사진, 없으면 덱을 닫는다
    const is = iSteps(gal.el), s = steps[stepIdx];
    if (!(s != null && is.indexOf(s) === gal.i + 1)) { finishAll(); if (gal.i < gal.cards.length - 1) galGo(gal.i + 1); else galClose(); return; }
  }
  finishAll(); clearSpot(); closeZoom(); hideTips();
  if (stepIdx < steps.length) { doStep(slides[cur], steps[stepIdx++]); afterStep(); return; }
  const n = nextIndex(1);
  if (n !== cur) go(n, { dir: 1 });
}
function prev() {
  if (modalOpen()) return;
  if (blankMode) return setBlank(null);
  if (boardMode) return boardNav(-1);
  if (editing) return go(nextIndex(-1), { instant: true });
  if (gal) {
    const is = iSteps(gal.el), s = steps[stepIdx - 1];
    if (!(s != null && is.indexOf(s) === gal.i)) { finishAll(); if (gal.i > 0) galGo(gal.i - 1); else galClose(); return; }
  } else if (stepIdx > 0) {
    // 닫았던 카드 덱으로 돌아가면 마지막 사진에서 다시 연다
    const g = galOfStep(slides[cur], steps[stepIdx - 1]);
    if (g && g.k === iSteps(g.el).length - 1) { finishAll(); closeZoom(); hideTips(); galOpen(g.el, g.k); return; }
  }
  finishAll(); clearSpot(); closeZoom(); hideTips();
  if (stepIdx > 0) { revertStep(slides[cur], steps[--stepIdx]); afterStep(); return; }
  const n = nextIndex(-1);
  if (n !== cur) go(n, { dir: -1 });
}
function readHash() {
  const m = (location.hash || '').match(/^#(\d+)(?:\.(\d+|max))?/);
  return m ? { n: parseInt(m[1], 10), k: m[2] == null ? null : m[2] } : null;
}
// 주소의 단계까지 움직임 없이 진행한다
function hashSteps(k) {
  if (k == null || editing) return;
  const n = k === 'max' ? steps.length : clamp(parseInt(k, 10) || 0, 0, steps.length);
  for (let i = stepIdx; i < n; i++) {
    doStep(slides[cur], steps[stepIdx++]); finishAll();
    if (i < n - 1) { // 중간 단계에서 연 크게 보기·카드 덱은 닫고 간다 (같은 카드 덱의 다음 사진이면 그대로)
      if (zoomed) closeZoom();
      if (gal && iSteps(gal.el).indexOf(steps[stepIdx]) < 0) galClose(true);
    }
  }
  afterStep();
}
function goVisible(k) { const v = visible(); const s = v[clamp(k, 1, v.length) - 1]; if (s) go(slides.indexOf(s)); }
function replay() {
  if (editing) return previewSlide();
  go(cur, { force: true, dir: 1, instant: true });
}
// 주소: #5는 5번째 슬라이드, #5.2는 그 슬라이드의 2단계까지, #5.max는 모든 단계가 끝난 모습 (§3.1, v3.7)
function updateHash() {
  const hsh = '#' + (cur + 1) + (stepIdx > 0 && !editing ? '.' + stepIdx : '');
  if (location.hash !== hsh) { try { history.replaceState(null, '', hsh); } catch (e) { /* file:// 등 */ } }
}

/* ------------------------------------------------------------------ */
/* 필기                                                                */
/* ------------------------------------------------------------------ */
let ink = store.get('ink', {}); if (!ink || typeof ink !== 'object') ink = {};
let boards = store.get('boards', null); if (!Array.isArray(boards) || !boards.length) boards = ['b1'];
let boardIdx = 0, inkR = 0;
const inkUndo = [], inkRedo = [];
const surf = () => (boardMode ? boards[boardIdx] : (slides[cur] && slides[cur].dataset.id));
const strokesOf = id => ink[id] || [];
let inkWarned = false;
const saveInk = debounce(() => {
  for (const k in ink) if (!ink[k] || !ink[k].length) delete ink[k];
  if (!store.set('ink', ink) && !inkWarned) { inkWarned = true; toast('브라우저 저장 공간이 부족해 필기를 저장하지 못했어요'); }
}, 500);
function sizeCanvases() {
  const r = clamp(scale * (devicePixelRatio || 1), 0.5, 2);
  if (Math.abs(r - inkR) < 0.01) return;
  inkR = r;
  [inkC, liveC, laserC].forEach(c => { c.width = Math.round(W * r); c.height = Math.round(H * r); });
  renderInk();
}
function renderInk() {
  if (!inkR) return;
  ictx.setTransform(1, 0, 0, 1, 0, 0); ictx.clearRect(0, 0, inkC.width, inkC.height);
  if (editing) return;
  ictx.setTransform(inkR, 0, 0, inkR, 0, 0);
  strokesOf(surf()).forEach(s => drawStroke(ictx, s));
}
function drawStroke(c, s) {
  const p = s.p;
  if (!p || !p.length) return;
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = s.c;
  if (s.t === 'hl') {
    c.globalAlpha = 0.36; c.lineWidth = s.w; c.beginPath(); c.moveTo(p[0][0], p[0][1]);
    if (p.length === 1) c.lineTo(p[0][0] + 0.1, p[0][1]);
    for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
    if (p.length > 1) c.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
    c.stroke();
  } else {
    const wf = q => s.w * (0.35 + 1.3 * (q[2] == null ? 0.5 : q[2]));
    if (p.length === 1) { c.beginPath(); c.arc(p[0][0], p[0][1], wf(p[0]) / 2, 0, 6.283); c.fill(); }
    else {
      const mid = i => [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2];
      let a = p[0];
      for (let i = 1; i < p.length; i++) {
        c.lineWidth = wf(p[i]); c.beginPath(); c.moveTo(a[0], a[1]);
        if (i < p.length - 1) { const m = mid(i); c.quadraticCurveTo(p[i][0], p[i][1], m[0], m[1]); a = m; }
        else c.lineTo(p[i][0], p[i][1]);
        c.stroke();
      }
    }
  }
  c.restore();
}
function clearLive() { lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, liveC.width, liveC.height); }
function inkPush(change) { inkUndo.push(change); if (inkUndo.length > 200) inkUndo.shift(); inkRedo.length = 0; }
function inkApply(change, idx) { for (const id in change) ink[id] = change[id][idx].slice(); renderInk(); saveInk(); }
function inkUndoAct() { const c = inkUndo.pop(); if (!c) return toast('되돌릴 필기가 없어요'); inkApply(c, 0); inkRedo.push(c); }
function inkRedoAct() { const c = inkRedo.pop(); if (!c) return toast('다시 할 필기가 없어요'); inkApply(c, 1); inkUndo.push(c); }
function clearSurface() {
  const id = surf(), before = strokesOf(id);
  if (!before.length) return toast('이 장에는 지울 필기가 없어요');
  ink[id] = []; inkPush({ [id]: [before, []] }); renderInk(); saveInk(); toast('이 장의 필기를 지웠어요 · 되돌리기 가능');
}
async function clearAllInk() {
  const ids = Object.keys(ink).filter(k => ink[k] && ink[k].length);
  if (!ids.length) return toast('지울 필기가 없어요');
  const ok = await ask('모든 슬라이드와 칠판의 필기를 지울까요?', '지운 뒤에도 되돌리기(Ctrl+Z)로 복구할 수 있어요.', '전체 지우기', true);
  if (!ok) return;
  const change = {};
  ids.forEach(id => { change[id] = [ink[id], []]; ink[id] = []; });
  inkPush(change); renderInk(); saveInk(); toast('모든 필기를 지웠어요 · 되돌리기 가능');
}

let drawing = null, pdown = false, erBefore = null, lastEr = null;
const pres = e => (e.pointerType === 'pen' ? clamp(e.pressure || 0.5, 0.05, 1) : 0.5);
function drawLive() { clearLive(); if (!drawing) return; lctx.setTransform(inkR, 0, 0, inkR, 0, 0); drawStroke(lctx, drawing); }
function drawEraserRing(p) {
  clearLive(); lctx.setTransform(inkR, 0, 0, inkR, 0, 0);
  const R = ERASERS[S.eraserSize] / 2, lw = 2 / scale;
  lctx.lineWidth = lw; lctx.strokeStyle = 'rgba(0,0,0,.55)'; lctx.beginPath(); lctx.arc(p.x, p.y, R + lw, 0, 6.283); lctx.stroke();
  lctx.strokeStyle = 'rgba(255,255,255,.95)'; lctx.beginPath(); lctx.arc(p.x, p.y, R, 0, 6.283); lctx.stroke();
  if (S.eraserMode === 'part') { lctx.fillStyle = 'rgba(255,255,255,.18)'; lctx.fill(); }
}
function segDist(q, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((q.x - a[0]) * dx + (q.y - a[1]) * dy) / l2 : 0; t = clamp(t, 0, 1);
  return Math.hypot(q.x - (a[0] + t * dx), q.y - (a[1] + t * dy));
}
function densify(P, step) {
  if (P.length < 2) return P;
  const out = [P[0]];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], n = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    for (let k = 1; k < n; k++) { const t = k / n; out.push([round1(a[0] + (b[0] - a[0]) * t), round1(a[1] + (b[1] - a[1]) * t), (a[2] + b[2]) / 2]); }
    out.push(b);
  }
  return out;
}
function eraseLine(a, b) {
  const id = surf(), R = ERASERS[S.eraserSize] / 2;
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (R / 2)));
  const pts = []; for (let i = 0; i <= n; i++) pts.push({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n });
  const list = strokesOf(id);
  let changed = false;
  const out = [];
  list.forEach(s => {
    if (S.eraserMode !== 'part') {
      const rr = R + s.w / 2, P = s.p;
      const hit = pts.some(q => P.length === 1 ? Math.hypot(P[0][0] - q.x, P[0][1] - q.y) <= rr : P.some((pt, i) => i > 0 && segDist(q, P[i - 1], pt) <= rr));
      if (hit) changed = true; else out.push(s);
    } else {
      const rr = R + s.w * 0.3;
      const P = densify(s.p, Math.max(2, R / 3));
      const keep = P.map(pt => !pts.some(q => Math.hypot(pt[0] - q.x, pt[1] - q.y) <= rr));
      if (keep.every(Boolean)) { out.push(s); return; }
      changed = true;
      let run = [];
      P.forEach((pt, i) => { if (keep[i]) run.push(pt); else { if (run.length > 1) out.push(Object.assign({}, s, { p: run })); run = []; } });
      if (run.length > 1) out.push(Object.assign({}, s, { p: run }));
    }
  });
  if (changed) { ink[id] = out; renderInk(); }
}

/* 레이저 */
let laserPts = [], laserHead = null, laserLast = 0, laserRaf = 0;
function laserMove(p) {
  const now = performance.now();
  laserPts.push({ x: p.x, y: p.y, t: now }); laserHead = p; laserLast = now;
  if (!laserRaf) laserRaf = requestAnimationFrame(laserFrame);
}
function laserFrame(now) {
  // 레이저: 빨간 점 하나 + 매끈하게 가늘어지는 꼬리 한 줄 (§3.2). 설정에서 꼬리를 끌 수 있다
  const life = 200, trail = S.laserTrail !== false;
  laserPts = trail ? laserPts.filter(q => now - q.t < life) : [];
  zctx.setTransform(1, 0, 0, 1, 0, 0); zctx.clearRect(0, 0, laserC.width, laserC.height);
  zctx.setTransform(inkR, 0, 0, inkR, 0, 0); zctx.lineCap = 'round'; zctx.lineJoin = 'round';
  const pts = laserPts.length > 1 ? laserPts : [];
  if (pts.length > 1) {
    // 왼쪽·오른쪽 가장자리를 구해 하나의 채운 도형으로 그린다 (막대를 겹쳐 그리지 않아 점이 생기지 않는다)
    const L = [], R = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      const w = 7 * (i / (pts.length - 1));
      L.push([pts[i].x - dy * w, pts[i].y + dx * w]); R.push([pts[i].x + dy * w, pts[i].y - dx * w]);
    }
    const g = zctx.createLinearGradient(pts[0].x, pts[0].y, pts[pts.length - 1].x, pts[pts.length - 1].y);
    g.addColorStop(0, 'rgba(255,40,40,0)'); g.addColorStop(1, 'rgba(255,40,40,.7)');
    zctx.fillStyle = g; zctx.beginPath(); zctx.moveTo(L[0][0], L[0][1]);
    for (let i = 1; i < L.length; i++) zctx.lineTo(L[i][0], L[i][1]);
    for (let i = R.length - 1; i >= 0; i--) zctx.lineTo(R[i][0], R[i][1]);
    zctx.closePath(); zctx.fill();
  }
  const idle = now - laserLast, show = laserHead && tool === 'laser' && idle < 1300;
  if (show) {
    zctx.globalAlpha = idle > 1000 ? 1 - (idle - 1000) / 300 : 1;
    zctx.shadowColor = 'rgba(255,30,30,.75)'; zctx.shadowBlur = 18; zctx.fillStyle = '#ff2a2a';
    zctx.beginPath(); zctx.arc(laserHead.x, laserHead.y, 9, 0, 6.283); zctx.fill();
    zctx.shadowBlur = 0; zctx.globalAlpha = 1;
  }
  if (laserPts.length || show) laserRaf = requestAnimationFrame(laserFrame);
  else { laserRaf = 0; zctx.setTransform(1, 0, 0, 1, 0, 0); zctx.clearRect(0, 0, laserC.width, laserC.height); }
}


input.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (edgeTap(e)) return;
  e.preventDefault();
  try { input.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
  pdown = true;
  const p = toStage(e);
  if (tool === 'pen' || tool === 'hl') {
    drawing = { t: tool, c: COLORS[S.color], w: tool === 'hl' ? WIDTHS[S.width] * 3.4 : WIDTHS[S.width], p: [[round1(p.x), round1(p.y), pres(e)]] };
    drawLive();
  } else if (tool === 'eraser') { erBefore = strokesOf(surf()); lastEr = p; eraseLine(p, p); drawEraserRing(p); }
  else if (tool === 'laser') laserMove(p);
});
input.addEventListener('pointermove', e => {
  const p = toStage(e);
  if (tool === 'laser') { if (pdown || e.pointerType === 'mouse') laserMove(p); return; }
  if (tool === 'eraser') { drawEraserRing(p); if (pdown) { eraseLine(lastEr, p); lastEr = p; } return; }
  if (!drawing || !pdown) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of (evs.length ? evs : [e])) {
    const q = toStage(ev), last = drawing.p[drawing.p.length - 1];
    if (Math.hypot(q.x - last[0], q.y - last[1]) < 1.6) continue;
    drawing.p.push([round1(q.x), round1(q.y), pres(ev)]);
  }
  drawLive();
});
function endDraw() {
  if (!pdown) return;
  pdown = false;
  const id = surf();
  if (drawing) {
    const before = strokesOf(id), after = before.concat([drawing]);
    ink[id] = after; inkPush({ [id]: [before, after] });
    drawing = null; clearLive(); renderInk(); saveInk();
  } else if (tool === 'eraser' && erBefore) {
    const after = strokesOf(id);
    if (after !== erBefore) { inkPush({ [id]: [erBefore, after] }); saveInk(); }
    erBefore = null;
  }
}
input.addEventListener('pointerup', endDraw);
input.addEventListener('pointercancel', endDraw);
input.addEventListener('pointerleave', () => { if (tool === 'eraser' && !pdown) clearLive(); });

const TOOL_NAME = { hand: '손', pen: '펜', hl: '형광펜', eraser: '지우개', laser: '레이저' };
function setTool(t) {
  if (editing && t !== 'hand') return;
  tool = t;
  root.classList.remove('hz-tool-hand', 'hz-tool-pen', 'hz-tool-hl', 'hz-tool-eraser', 'hz-tool-laser');
  root.classList.add('hz-tool-' + t);
  root.classList.toggle('hz-drawing', t !== 'hand');
  if (t !== 'eraser') clearLive();
  if (t !== 'laser') laserHead = null;
  updateChrome();
  if (root.classList.contains('hz-full')) toast(TOOL_NAME[t] + (t === 'eraser' ? ' · ' + (S.eraserMode === 'part' ? '부분 지우개' : '획 지우개') : ''), 1000);
}
function toggleEraserMode() {
  S.eraserMode = S.eraserMode === 'part' ? 'stroke' : 'part'; saveSettings();
  toast(S.eraserMode === 'part' ? '부분 지우개: 문지른 부분만 지워요' : '획 지우개: 닿은 선을 통째로 지워요');
  updateChrome();
}
function cycleColor() {
  S.color = (S.color + 1) % COLORS.length; saveSettings();
  if (tool === 'hand' || tool === 'laser' || tool === 'eraser') setTool('pen');
  toast('펜 색: ' + COLOR_NAMES[S.color], 900);
  updateChrome(); renderColorPop();
}

/* ------------------------------------------------------------------ */
/* 칠판                                                                */
/* ------------------------------------------------------------------ */
function setBoard(on) {
  if (editing || on === boardMode) return;
  boardMode = on;
  root.classList.toggle('hz-boarding', on);
  if (on) { finishAll(); clearSpot(); closeZoom(); if (tool === 'hand') setTool('pen'); }
  renderBoardBar(); updateChrome(); renderInk();
}
function boardNav(d) { boardIdx = clamp(boardIdx + d, 0, boards.length - 1); renderBoardBar(); renderInk(); }
function addBoard() { boards.push('b' + Date.now().toString(36)); boardIdx = boards.length - 1; store.set('boards', boards); renderBoardBar(); renderInk(); toast('새 칠판을 추가했어요'); }
function mbtn(ic, label, fn, title) {
  const b = h('button', { class: 'hz-mini-btn', type: 'button', title: title || label || '' });
  b.innerHTML = icon(ic) + (label ? `<span>${label}</span>` : '');
  b.addEventListener('click', e => { e.stopPropagation(); fn(e); });
  return b;
}
function renderBoardBar() {
  boardBar.innerHTML = '';
  boardBar.append(h('span', {}, `칠판 ${boardIdx + 1} / ${boards.length}`),
    mbtn('prev', '', () => boardNav(-1), '이전 칠판'), mbtn('next', '', () => boardNav(1), '다음 칠판'),
    mbtn('plus', '새 칠판', addBoard), mbtn('slides', '슬라이드로', () => setBoard(false)));
}

/* ------------------------------------------------------------------ */
/* 타이머                                                              */
/* ------------------------------------------------------------------ */
const TM = { mode: 'up', run: false, acc: 0, t0: 0, iv: 0, shown: false, warned: false };
const tmNow = () => TM.acc + (TM.run ? Date.now() - TM.t0 : 0);
const fmtMs = ms => { const s = Math.max(0, Math.round(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
function tmText() {
  if (TM.mode === 'up') return fmtMs(tmNow());
  const left = S.timerMin * 60000 - tmNow();
  if (left <= 0 && TM.run && !TM.warned) { TM.warned = true; TM.shown = true; toast('시간이 다 됐어요', 2500); Sound.play('end'); }
  return fmtMs(left);
}
function renderTimer() {
  timerEl.classList.toggle('hz-show', TM.shown);
  timerEl.classList.toggle('hz-timeup', TM.mode === 'down' && S.timerMin * 60000 - tmNow() <= 0);
  const b = $('b', timerEl); if (b) b.textContent = tmText();
  const pc = $('.hz-pclock', presenterCol); if (pc) pc.textContent = tmText();
  pwSendSoon();
}
function buildTimer() {
  timerEl.innerHTML = '';
  timerEl.append(h('small', {}, TM.mode === 'up' ? '경과' : '남은 시간'), h('b', {}, tmText()),
    mbtn(TM.run ? 'pause' : 'play', '', tmToggle, TM.run ? '일시정지' : '시작'),
    mbtn('reset', '', tmReset, '초기화'),
    mbtn('swap', '', () => { TM.mode = TM.mode === 'up' ? 'down' : 'up'; tmReset(); }, '경과 ↔ 카운트다운'),
    mbtn('x', '', () => { TM.shown = false; renderTimer(); updateChrome(); }, '닫기'));
  renderTimer();
}
function tmToggle() {
  if (TM.run) { TM.acc = tmNow(); TM.run = false; clearInterval(TM.iv); }
  else { TM.t0 = Date.now(); TM.run = true; TM.iv = setInterval(renderTimer, 250); Sound.prime(); }
  buildTimer();
}
function tmReset() { TM.acc = 0; TM.t0 = Date.now(); TM.warned = false; buildTimer(); }
function toggleTimer() {
  TM.shown = !TM.shown;
  if (TM.shown && !TM.run && TM.acc === 0) tmToggle(); else buildTimer();
  updateChrome();
}

/* ------------------------------------------------------------------ */
/* 전체 화면                                                           */
/* ------------------------------------------------------------------ */
let realFS = false, revealT = 0, touchRevealT = 0, cursorT = 0, moveT = 0, suppressClick = false;
const fsEl = () => doc.fullscreenElement || doc.webkitFullscreenElement;
async function toggleFull(force) {
  const on = typeof force === 'boolean' ? force : !root.classList.contains('hz-full');
  closePops();
  if (on) {
    root.classList.add('hz-full');
    root.classList.toggle('hz-nopage', !S.pageInFull);
    try {
      const req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (req && !fsEl()) { await req.call(root); realFS = true; }
    } catch (e) { realFS = false; }
    toast('전체 화면 · 화면 가장자리에 마우스를 대면 필통과 메뉴가 나와요', 2400);
  } else {
    root.classList.remove('hz-full', 'hz-reveal', 'hz-nocursor');
    if (fsEl()) { try { await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc); } catch (e) { /* 무시 */ } }
    realFS = false;
  }
  layout(); updateChrome(); pokeCursor();
}
function onFsChange() {
  if (!fsEl() && realFS) { realFS = false; root.classList.remove('hz-full', 'hz-reveal', 'hz-nocursor'); updateChrome(); }
  setTimeout(layout, 60);
}
doc.addEventListener('fullscreenchange', onFsChange);
doc.addEventListener('webkitfullscreenchange', onFsChange);
function pokeCursor() {
  root.classList.remove('hz-nocursor'); clearTimeout(cursorT);
  if (root.classList.contains('hz-full')) cursorT = setTimeout(() => root.classList.add('hz-nocursor'), 2000);
}
/* 마우스를 움직이면 넘김 화살표가 잠깐 보인다 */
function pokeMove() {
  root.classList.add('hz-moving'); clearTimeout(moveT);
  moveT = setTimeout(() => root.classList.remove('hz-moving'), 2000);
}
const CHROME_SEL = '.hz-case,.hz-case-mini,.hz-menu-btn,.hz-drawer,.hz-pop,.hz-boardbar';
function nearEdge(x, y, d) { return x <= d || y <= d || x >= innerWidth - d || y >= innerHeight - d; }
function reveal(on) {
  if (!on && drawerOpen()) return; // 서랍을 연 동안은 그대로 둔다
  root.classList.toggle('hz-reveal', on);
  if (!on) closePops();
}
window.addEventListener('mousemove', e => {
  pokeCursor(); pokeMove();
  if (!root.classList.contains('hz-full') || pdown) return;
  const over = e.target instanceof Element && e.target.closest(CHROME_SEL);
  if (nearEdge(e.clientX, e.clientY, 16) || (over && root.classList.contains('hz-reveal'))) {
    reveal(true); clearTimeout(revealT); revealT = 0;
  } else if (root.classList.contains('hz-reveal') && !revealT) {
    revealT = setTimeout(() => { revealT = 0; reveal(false); }, 1000);
  }
}, { passive: true });
function edgeTap(e) {
  if (!root.classList.contains('hz-full') || e.pointerType === 'mouse') return false;
  if (!nearEdge(e.clientX, e.clientY, 40)) return false;
  e.preventDefault(); e.stopPropagation();
  suppressClick = true; reveal(true);
  clearTimeout(touchRevealT); touchRevealT = setTimeout(() => reveal(false), 3000);
  return true;
}
window.addEventListener('pointerdown', e => {
  if (!root.classList.contains('hz-full')) return;
  if (e.target instanceof Element && e.target.closest(CHROME_SEL)) {
    if (e.pointerType !== 'mouse') { clearTimeout(touchRevealT); touchRevealT = setTimeout(() => reveal(false), 3000); }
    return;
  }
  if (e.target === input) return; // 필기 입력은 input에서 따로 처리
  edgeTap(e);
}, true);

/* ------------------------------------------------------------------ */
/* 팝오버                                                              */
/* ------------------------------------------------------------------ */
function closePops() { [colorPop, emojiPop].forEach(p => p.classList.remove('hz-show')); }
function placePop(pop, anchor) {
  pop.classList.add('hz-show');
  const a = anchor.getBoundingClientRect(), r = pop.getBoundingClientRect();
  let x, y;
  if (anchor.closest('.hz-case') && S.caseVertical) {
    // 세로 필통: 공간이 넓은 쪽 옆에
    x = a.right + 12 + r.width < innerWidth ? a.right + 12 : a.left - r.width - 12;
    y = a.top + a.height / 2 - r.height / 2;
  } else {
    // 위쪽에 자리가 있으면 위, 없으면 아래
    x = a.left + a.width / 2 - r.width / 2;
    y = a.top - r.height - 12 >= 8 ? a.top - r.height - 12 : a.bottom + 12;
  }
  pop.style.left = clamp(x, 8, innerWidth - r.width - 8) + 'px';
  pop.style.top = clamp(y, 8, innerHeight - r.height - 8) + 'px';
}
function renderColorPop() {
  colorPop.innerHTML = '';
  const row1 = h('div', { class: 'hz-row' });
  COLORS.forEach((c, i) => row1.appendChild(h('button', {
    class: 'hz-sw' + (i === S.color ? ' hz-sel' : ''), type: 'button', title: COLOR_NAMES[i], style: `background:${c}`,
    onclick: () => { S.color = i; saveSettings(); if (tool !== 'pen' && tool !== 'hl') setTool('pen'); renderColorPop(); updateChrome(); }
  })));
  const row2 = h('div', { class: 'hz-row' });
  WIDTHS.forEach((w, i) => { const b = h('button', { class: 'hz-wd' + (i === S.width ? ' hz-sel' : ''), type: 'button', title: ['가늘게', '보통', '굵게'][i], onclick: () => { S.width = i; saveSettings(); renderColorPop(); } }); b.appendChild(h('i', { style: `height:${w / 2 + 1}px` })); row2.appendChild(b); });
  const row3 = h('div', { class: 'hz-row' });
  ERASERS.forEach((w, i) => { const b = h('button', { class: 'hz-wd' + (i === S.eraserSize ? ' hz-sel' : ''), type: 'button', title: ['작게', '보통', '크게'][i], onclick: () => { S.eraserSize = i; saveSettings(); renderColorPop(); } }); b.appendChild(h('i', { style: `height:${6 + i * 6}px;width:${6 + i * 6}px;border-radius:50%` })); row3.appendChild(b); });
  const seg = h('div', { class: 'hz-seg' },
    h('button', { type: 'button', class: S.eraserMode !== 'part' ? 'hz-sel' : '', onclick: () => { S.eraserMode = 'stroke'; saveSettings(); renderColorPop(); } }, '획 지우개'),
    h('button', { type: 'button', class: S.eraserMode === 'part' ? 'hz-sel' : '', onclick: () => { S.eraserMode = 'part'; saveSettings(); renderColorPop(); } }, '부분 지우개'));
  colorPop.append(h('h4', {}, '펜 색'), row1, h('h4', {}, '굵기'), row2, h('h4', {}, '지우개 크기'), row3, h('h4', {}, '지우개 방식'), seg);
}

/* ------------------------------------------------------------------ */
/* 모달                                                                */
/* ------------------------------------------------------------------ */
let modalClose = null;
const modalOpen = () => modalWrap.classList.contains('hz-show');
function openModal(title, body, actions, cls = '') {
  closeModal(); closePops();
  const m = h('div', { class: 'hz-modal ' + cls, role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  m.append(h('h2', {}, title), ...[].concat(body));
  if (actions) m.append(h('div', { class: 'hz-modal-actions' }, actions));
  modalWrap.innerHTML = ''; modalWrap.appendChild(m); modalWrap.classList.add('hz-show');
  return new Promise(res => { modalClose = v => { modalWrap.classList.remove('hz-show'); modalWrap.innerHTML = ''; modalClose = null; res(v); }; });
}
function closeModal(v) { if (modalClose) modalClose(v); }
modalWrap.addEventListener('pointerdown', e => { if (e.target === modalWrap) closeModal(false); });
function ask(title, msg, okLabel = '확인', danger = false, cancelLabel = '취소') {
  const p = openModal(title, [h('p', {}, msg)], [
    h('button', { class: 'hz-b', type: 'button', onclick: () => closeModal(false) }, cancelLabel),
    h('button', { class: 'hz-b ' + (danger ? 'hz-danger' : 'hz-primary'), type: 'button', onclick: () => closeModal(true) }, okLabel)]);
  setTimeout(() => { const b = $('.hz-modal .hz-primary, .hz-modal .hz-danger', modalWrap); if (b) b.focus(); }, 30);
  return p;
}
function openToc() {
  const ul = h('ul', { class: 'hz-list' });
  slides.forEach((s, i) => {
    const hid = s.hasAttribute('data-hidden');
    ul.appendChild(h('li', { class: (i === cur ? 'hz-cur ' : '') + (hid ? 'hz-hid' : ''), onclick: () => { closeModal(); go(i, { dir: i >= cur ? 1 : -1 }); } },
      h('span', { class: 'hz-n' }, String(i + 1).padStart(2, '0')), h('span', {}, (s.dataset.title || '(제목 없음)') + (hid ? ' · 숨김' : ''))));
  });
  openModal('목차', [ul]);
  setTimeout(() => { const c = $('.hz-cur', ul); if (c) c.scrollIntoView({ block: 'center' }); }, 20);
}
function openHelp() {
  const rows = (list) => h('table', {}, list.map(([k, v]) => h('tr', {}, h('td', { html: k }), h('td', {}, v))));
  const K = s => s.split(' ').map(x => `<kbd>${x}</kbd>`).join(' ');
  openModal('단축키', [
    h('h3', {}, '화면'),
    rows([['메뉴 버튼 (왼쪽 위)', '모든 기능 · 슬라이드 목록 · 설정'], ['필통 손잡이', '끌어서 옮기기 · 두 번 누르면 가로/세로'], ['필통 끝 버튼', '필통 접기 (동그란 버튼을 누르면 펼침)'], ['화면 양옆 화살표', '이전 / 다음 (마우스를 움직이면 보여요)']]),
    h('h3', {}, '발표'),
    rows([[K('→ Space PageDown'), '다음 (단계 → 슬라이드)'], [K('← PageUp'), '이전'], [K('Home End'), '처음 / 끝'], ['숫자 + ' + K('Enter'), '번호로 이동'],
      [K('O'), '목차'], [K('F'), '전체 화면'], [K('B'), '슬라이드 ↔ 칠판'], [K('T'), '타이머'], [K('R'), '랜덤 뽑기 (Space·Enter: 다시 뽑기)'],
      [K('.') + ' / ' + K(','), '검은 화면 / 흰 화면 (한 번 더: 돌아오기)'], [K('G'), '축하 효과'], [K('A'), '가리개 모두 열기·가리기 (지금 장)'], [K('M'), '효과음 켜기·끄기 (타이머·뽑기에만)'],
      [K('S'), '발표자 창 (새 창에 다음 슬라이드·노트·타이머)'], [K('I'), '그림 넣기 (그림 자리에 사진 넣기)'], [K('?'), '이 도움말']]),
    h('h3', {}, '필기'),
    rows([[K('V') + ' 또는 ' + K('Esc'), '손'], [K('P'), '펜'], [K('H'), '형광펜'], [K('E'), '지우개 (한 번 더: 획 ↔ 부분)'], [K('L'), '레이저'], [K('C'), '펜 색 바꾸기'],
      [K('Ctrl+Z'), '되돌리기'], [K('Ctrl+Shift+Z'), '다시 하기'], [K('X'), '이 장 지우기'], [K('Shift+X'), '전체 지우기']]),
    h('h3', {}, '편집 (Shift+E로 켜고 끄기)'),
    rows([['클릭 / ' + K('Shift') + '+클릭 / 드래그', '선택 / 여러 개 선택'], ['더블클릭 또는 ' + K('Enter'), '글자 고치기'], [K('Ctrl') + '+클릭', '상자 안쪽 요소 선택'],
      [K('← ↑ → ↓'), '1px 이동 (Shift: 10px)'], [K('Tab'), '다음 요소'], [K('Ctrl+C') + ' ' + K('Ctrl+V') + ' ' + K('Ctrl+D'), '복사 / 붙여넣기 / 복제'], [K('Delete'), '삭제'],
      [K('Ctrl+]') + ' ' + K('Ctrl+['), '앞으로 / 뒤로 (Shift: 맨 앞·맨 뒤)'], [K('Alt+↑') + ' ' + K('Alt+↓'), '슬라이드 순서 옮기기'], [K('R'), '이 슬라이드 모션 미리보기'],
      [K('Ctrl+Z') + ' ' + K('Ctrl+Shift+Z'), '편집 되돌리기 / 다시 하기'], [K('Ctrl+S'), '저장'], [K('Esc'), '선택 해제 → 편집 끝']])
  ], [h('button', { class: 'hz-b hz-primary', type: 'button', onclick: () => closeModal() }, '닫기')]);
}
function segRow(label, sub, options, value, onPick) {
  const seg = h('div', { class: 'hz-seg' });
  options.forEach(([v, t]) => seg.appendChild(h('button', { type: 'button', class: v === value ? 'hz-sel' : '', onclick: () => { onPick(v); openSettings(); } }, t)));
  return h('div', { class: 'hz-setting' }, h('div', {}, label, sub ? h('small', {}, sub) : null), seg);
}
function openSettings() {
  const rows = [
    segRow('모션 강도', '화려(기본값): 배경·축하 효과 크게 · 보통: 덜 화려하게 · 차분: 짧은 페이드만 · 끄기: 바로 최종 상태', [['off', '끄기'], ['calm', '차분'], ['default', '보통'], ['rich', '화려']], S.strength,
      v => { S.strength = v; saveSettings(); applyStrength(); go(cur, { force: true, final: true, instant: true }); }),
    segRow('모션 속도', '', [[1.4, '느리게'], [1, '보통'], [0.7, '빠르게']], S.speed, v => { S.speed = v; saveSettings(); }),
    segRow('필통 방향', '손잡이를 두 번 눌러도 바뀌어요', [[false, '가로'], [true, '세로']], !!S.caseVertical, v => { S.caseVertical = v; saveSettings(); applyCase(); }),
    h('div', { class: 'hz-setting' }, h('div', {}, '필통 위치', h('small', {}, '손잡이를 끌어 옮길 수 있어요')),
      h('button', { class: 'hz-b', type: 'button', onclick: () => { S.caseAt = null; S.caseFolded = false; saveSettings(); applyCase(); toast('필통을 처음 위치로 옮겼어요'); } }, '처음 위치로')),
    segRow('넘김 화살표', '마우스를 움직이면 화면 양옆에 나와요', [[true, '보이기'], [false, '숨기기']], S.navArrows !== false, v => { S.navArrows = v; saveSettings(); applyNav(); }),
    segRow('전체 화면 페이지 꼬리표', '', [[true, '보이기'], [false, '숨기기']], S.pageInFull, v => { S.pageInFull = v; saveSettings(); root.classList.toggle('hz-nopage', !v); }),
    segRow('레이저 꼬리', '레이저를 움직일 때 짧게 따라오는 꼬리', [[true, '켜기'], [false, '끄기']], S.laserTrail !== false, v => { S.laserTrail = v; saveSettings(); }),
    segRow('효과음', '타이머가 끝날 때와 랜덤 뽑기에만 소리가 나요 (M)', [[true, '켜기'], [false, '끄기']], S.sound !== false, v => { S.sound = v; saveSettings(); }),
    segRow('카운트다운 기본 시간', '', [[5, '5분'], [10, '10분'], [15, '15분'], [30, '30분'], [50, '50분']], S.timerMin, v => { S.timerMin = v; saveSettings(); renderTimer(); })
  ];
  const secNames = Object.keys(store.get('secrets', {}) || {});
  if (secNames.length) rows.push(h('div', { class: 'hz-setting' }, h('div', {}, '웹 화면에 넣은 값', h('small', {}, secNames.join(', ') + ' · 이 브라우저에만 저장돼 있어요')),
    h('button', { class: 'hz-b', type: 'button', onclick: () => { store.del('secrets'); closeModal(); toast('웹 화면에 넣은 값을 지웠어요'); openEmbeds(slides[cur]); } }, '지우기')));
  if (THEMES.length > 1) rows.splice(1, 0, segRow('테마', '덱 디자인이 제공하는 테마', [[null, '기본']].concat(THEMES.map(t => [t, { dark: '다크', light: '라이트' }[t] || t])), S.theme, v => { S.theme = v; saveSettings(); applyTheme(); }));
  openModal('설정', rows, [
    h('button', { class: 'hz-b', type: 'button', onclick: () => { closeModal(); openHelp(); } }, '단축키 보기'),
    h('span', { style: 'flex:1;align-self:center;color:var(--hz-sub);font-size:12px' }, 'HTMLzip 엔진 v' + VERSION),
    h('button', { class: 'hz-b hz-primary', type: 'button', onclick: () => closeModal() }, '닫기')]);
}
function applyStrength() { ['off', 'calm', 'default', 'rich'].forEach(s => root.classList.toggle('hz-m-' + s, S.strength === s)); }
function applyTheme() { if (S.theme) root.setAttribute('data-theme', S.theme); else if (ORIG_THEME == null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', ORIG_THEME); }
function applyNav() { root.classList.toggle('hz-nonav', S.navArrows === false); }

/* ------------------------------------------------------------------ */
/* 썸네일 패널                                                         */
/* ------------------------------------------------------------------ */
const thumbsList = h('div', { class: 'hz-thumbs-list' });
const thumbsTools = h('div', { class: 'hz-thumbs-tools' });
drSlides.append(thumbsTools, thumbsList);
const thumbsOpen = () => drawerOpen() && drawerTab === 'slides';
// 화면에 붙이지 않은 복사본: 영상·소리 주소를 빼서 파일을 다시 불러오지 않게 한다
function inertClone(el) {
  const t = doc.createElement('template'); t.innerHTML = el.outerHTML;
  const c = t.content.firstElementChild;
  $$('video[src],audio[src],source[src]', c).forEach(v => v.removeAttribute('src'));
  cleanTree(c, true);
  return doc.importNode(c, true);
}
// upto: 몇 단계까지 진행한 모습인지 (생략하면 모든 단계가 끝난 모습)
function miniOf(slide, upto) {
  const mini = h('div', { class: 'hz-mini' });
  const c = inertClone(slide);
  $$('.notes', c).forEach(n => n.remove());
  decorateIn(c);
  if (upto != null) {
    const done = new Set(stepsOf(c).slice(0, upto));
    motionEls(c).forEach(el => {
      const sv = stepVal(el.dataset.step), xv = stepVal(el.dataset.exitStep);
      if (!isNaN(sv) && isEntrance(el) && !done.has(sv)) {
        if (isCard(el)) el.classList.add('hz-locked');
        else if (wOf(el) && keepVisible(el)) wInit(el);
        else el.style.visibility = 'hidden';
      }
      if (!isNaN(xv) && done.has(xv) && el.dataset.exit !== 'strike') { if (el.dataset.exit === 'dim') el.style.opacity = '.3'; else el.style.visibility = 'hidden'; }
      if (el.dataset.roll != null && rollSteps(el).length) el.textContent = rollStops(el)[rollSteps(el).filter(v => done.has(v)).length] || el.textContent;
    });
    sceneEls(c).forEach(el => sceneMount(el, null, sceneSteps(el).filter(n => done.has(n)).length, false));
  }
  mini.appendChild(c);
  return mini;
}
const notesText = s => { const n = s && $(':scope > .notes', s); return n ? n.textContent.split('\n').map(l => l.trim()).join('\n').trim() : ''; };
/* 발표자 노트 (§3.3, v3.7): ▶로 나눈 대본은 '다음' 한 번에 한 토막씩. 지금 말할 토막을 밝히고, 지난 토막은 흐리게.
   **굵게**는 굵은 글씨, (화면을 가리키며) 같은 괄호 지시문은 흐린 글씨로 보여 준다 */
function notesNode(s, k, cls) {
  const box = h('div', { class: cls }), txt = notesText(s);
  if (!txt) { box.textContent = '노트가 없어요.'; return box; }
  const segs = txt.split('▶'), split = segs.length > 1;
  segs.forEach((g, i) => {
    if (i) box.appendChild(h('i', { class: 'hz-n-clk' }, '▶'));
    const sp = h('span', { class: split ? (i < k ? 'hz-n-done' : i === k ? 'hz-n-now' : 'hz-n-todo') : '' });
    g.split(/(\*\*[^*]+\*\*|\([^()]*\))/).forEach(p => {
      if (!p) return;
      if (/^\*\*[^*]+\*\*$/.test(p)) sp.appendChild(h('b', {}, p.slice(2, -2)));
      else if (/^\([^()]*\)$/.test(p)) sp.appendChild(h('em', { class: 'hz-n-cue' }, p));
      else sp.appendChild(doc.createTextNode(p));
    });
    box.appendChild(sp);
  });
  return box;
}
function scrollNow(box) { const n = $('.hz-n-now', box); if (n) requestAnimationFrame(() => n.scrollIntoView({ block: 'center', behavior: 'smooth' })); }
// 다음에 무엇이 보이는지: 남은 단계가 있으면 이 슬라이드의 다음 단계, 없으면 다음 슬라이드
function nextView(i, st, nSteps) {
  if (st < nSteps) return { slide: slides[i], upto: st + 1, label: `다음 클릭 · 단계 ${st + 1} / ${nSteps}` };
  let j = i + 1; while (j < slides.length && slides[j].hasAttribute('data-hidden')) j++;
  if (j < slides.length) return { slide: slides[j], upto: 0, label: `다음 슬라이드 · ${j + 1}. ${slides[j].dataset.title || ''}` };
  return { slide: null, upto: 0, label: '마지막 슬라이드예요' };
}
let dragFrom = -1;
function renderThumbs() {
  if (!thumbsOpen()) return;
  thumbsList.innerHTML = '';
  slides.forEach((s, i) => {
    const t = h('div', { class: 'hz-thumb' + (i === cur ? ' hz-cur' : '') + (s.hasAttribute('data-hidden') ? ' hz-hid' : ''), 'data-i': i, draggable: editing ? 'true' : null });
    t.append(h('div', { class: 'hz-thumb-frame' }, miniOf(s)), h('div', { class: 'hz-thumb-label' }, `${i + 1}. ${s.dataset.title || '(제목 없음)'}`));
    t.addEventListener('click', () => { go(i, { dir: i >= cur ? 1 : -1, instant: editing }); if (!editing) closeDrawer(); });
    if (editing) {
      const grip = h('span', { class: 'hz-thumb-grip', title: '끌어서 순서 바꾸기' }, ...Array.from({ length: 6 }, () => h('i')));
      grip.addEventListener('pointerdown', e => thumbGripDrag(e, i, t, grip));
      grip.addEventListener('click', e => e.stopPropagation());
      t.appendChild(grip);
      t.addEventListener('dragstart', e => { dragFrom = i; t.classList.add('hz-dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(i)); } catch (err) { /* 무시 */ } });
      t.addEventListener('dragend', () => { dragFrom = -1; $$('.hz-thumb', thumbsList).forEach(x => x.classList.remove('hz-dragging', 'hz-drop-before', 'hz-drop-after')); });
      t.addEventListener('dragover', e => {
        if (dragFrom < 0) return;
        e.preventDefault();
        const r = t.getBoundingClientRect(), before = e.clientY < r.top + r.height / 2;
        $$('.hz-thumb', thumbsList).forEach(x => x.classList.remove('hz-drop-before', 'hz-drop-after'));
        t.classList.add(before ? 'hz-drop-before' : 'hz-drop-after');
      });
      t.addEventListener('drop', e => {
        e.preventDefault();
        if (dragFrom < 0) return;
        const r = t.getBoundingClientRect(), before = e.clientY < r.top + r.height / 2;
        moveSlideTo(dragFrom, i, before);
      });
    }
    thumbsList.appendChild(t);
  });
  const c = $('.hz-cur', thumbsList); if (c) c.scrollIntoView({ block: 'nearest' });
}
/* 손잡이로 썸네일 끌기 (터치·펜. 마우스는 썸네일 자체를 끌어도 된다) */
function thumbGripDrag(e, from, t, grip) {
  if (e.pointerType === 'mouse') return;
  e.preventDefault(); e.stopPropagation();
  try { grip.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
  t.classList.add('hz-dragging');
  let target = null, before = true;
  const clear = () => $$('.hz-thumb', thumbsList).forEach(x => x.classList.remove('hz-drop-before', 'hz-drop-after'));
  const mark = y => {
    const ts = $$('.hz-thumb', thumbsList); clear(); target = null;
    for (const x of ts) { const r = x.getBoundingClientRect(); if (y >= r.top - 7 && y <= r.bottom + 7) { target = x; before = y < r.top + r.height / 2; break; } }
    if (!target && ts.length) {
      const f = ts[0].getBoundingClientRect(), l = ts[ts.length - 1].getBoundingClientRect();
      if (y < f.top) { target = ts[0]; before = true; } else if (y > l.bottom) { target = ts[ts.length - 1]; before = false; }
    }
    if (target) target.classList.add(before ? 'hz-drop-before' : 'hz-drop-after');
    const lr = drSlides.getBoundingClientRect();
    if (y < lr.top + 50) drSlides.scrollTop -= 14; else if (y > lr.bottom - 50) drSlides.scrollTop += 14;
  };
  const move = ev => { if (ev.pointerId === e.pointerId) { ev.preventDefault(); mark(ev.clientY); } };
  const end = ev => {
    if (ev.pointerId !== e.pointerId) return;
    grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end);
    t.classList.remove('hz-dragging'); clear();
    if (ev.type === 'pointerup' && target) { const to = +target.dataset.i; if (to !== from) moveSlideTo(from, to, before); }
  };
  grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
}
function syncThumbs() {
  if (!thumbsOpen()) return;
  $$('.hz-thumb', thumbsList).forEach(t => t.classList.toggle('hz-cur', +t.dataset.i === cur));
  const c = $('.hz-cur', thumbsList); if (c) c.scrollIntoView({ block: 'nearest' });
}
const refreshThumbs = debounce(renderThumbs, 350);

/* ------------------------------------------------------------------ */
/* 발표자 보기                                                         */
/* ------------------------------------------------------------------ */
function toggleView() {
  S.view = S.view === 'presenter' ? 'basic' : 'presenter'; saveSettings();
  root.classList.toggle('hz-presenter', S.view === 'presenter');
  layout(); renderPresenter(); updateChrome();
  toast(S.view === 'presenter' ? '발표자 보기: 다음 슬라이드·노트·타이머' : '기본 보기');
}
function renderPresenter() {
  if (S.view !== 'presenter' || IS_PW) return;
  presenterCol.innerHTML = '';
  const nv = editing ? { slide: null, label: '편집 중' } : nextView(cur, stepIdx, steps.length);
  const box = h('div', { class: 'hz-pnext' });
  if (nv.slide) {
    const mini = miniOf(nv.slide, nv.upto);
    box.appendChild(mini);
    requestAnimationFrame(() => { mini.style.transform = `scale(${box.clientWidth / W})`; });
  } else box.appendChild(h('div', { style: 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--hz-sub)' }, nv.label));
  presenterCol.append(
    h('div', { class: 'hz-pcard' }, h('h4', {}, nv.label), box),
    h('div', { class: 'hz-pcard', style: 'flex:1;min-height:120px' }, h('h4', {}, '발표자 노트'), notesNode(slides[cur], stepIdx, 'hz-pnotes')),
    h('div', { class: 'hz-pcard' }, h('h4', {}, '타이머 (T)'), h('div', { class: 'hz-pclock' }, tmText())));
  scrollNow(presenterCol);
}

/* ------------------------------------------------------------------ */
/* 효과음 (타이머 종료·랜덤 뽑기에만, 파일 없이 Web Audio로)           */
/* ------------------------------------------------------------------ */
const Sound = {
  ctx: null,
  prime() {
    if (S.sound === false) return null;
    try {
      if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; this.ctx = new AC(); }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { this.ctx = null; }
    return this.ctx;
  },
  play(name) {
    const a = this.prime(); if (!a) return;
    try {
      const t = a.currentTime;
      const tone = (f, s, d, type, v) => {
        const o = a.createOscillator(), g = a.createGain();
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + s); g.gain.linearRampToValueAtTime(v, t + s + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + s + d);
        o.connect(g); g.connect(a.destination); o.start(t + s); o.stop(t + s + d + 0.05);
      };
      if (name === 'tick') tone(1250, 0, 0.035, 'square', 0.03);
      else if (name === 'win') [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.075, 0.5, 'triangle', 0.12));
      else if (name === 'end') [0, 0.42, 0.84].forEach(s => tone(880, s, 0.3, 'square', 0.08));
    } catch (e) { /* 소리를 낼 수 없는 환경 */ }
  }
};
function toggleSound() { S.sound = S.sound === false; saveSettings(); toast(S.sound ? '효과음 켜짐 · 타이머 종료와 뽑기에만 소리가 나요' : '효과음 꺼짐'); if (S.sound) Sound.prime(); }

/* ------------------------------------------------------------------ */
/* 화면 가리기 (. 검은 화면 · , 흰 화면)                               */
/* ------------------------------------------------------------------ */
let blankMode = null;
function setBlank(m) {
  blankMode = m && blankMode !== m ? m : null;
  blankEl.className = 'hz-blank' + (blankMode ? ' hz-show hz-' + blankMode : '');
  root.classList.toggle('hz-blanked', !!blankMode);
  if (blankMode) closePops();
  updateChrome();
}
blankEl.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); suppressClick = true; setBlank(null); });

/* ------------------------------------------------------------------ */
/* 랜덤 뽑기 (R)                                                       */
/* ------------------------------------------------------------------ */
const PK = { ui: null, spinning: false, hist: (() => { const v = store.get('picks', []); return Array.isArray(v) ? v : []; })() };
const pkLines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
function pickerSets() {
  const out = [];
  $$('script.hz-picker', deck).forEach(sc => {
    try {
      const o = JSON.parse(sc.textContent || '{}');
      for (const k in o) if (Array.isArray(o[k])) out.push([k, o[k].map(v => String(v).trim()).filter(Boolean).join('\n')]);
    } catch (e) { console.warn('[HTMLzip] 뽑기 목록(script.hz-picker)을 읽지 못했어요', e); }
  });
  return out;
}
function openPicker() {
  if (editing) return;
  const sets = pickerSets();
  if (S.pickList == null) { S.pickList = sets.length ? sets[0][1] : '1번\n2번\n3번\n4번\n5번'; S.pickSet = sets.length ? sets[0][0] : null; saveSettings(); }
  const disp = h('div', { class: 'hz-pk-disp', 'aria-live': 'polite' }, PK.last || '?');
  const count = h('small', { class: 'hz-pk-count' });
  const ta = h('textarea', { class: 'hz-pk-ta', spellcheck: 'false', 'aria-label': '뽑을 목록 (한 줄에 하나)' });
  ta.value = S.pickList;
  const setsBox = h('div', { class: 'hz-pk-sets' });
  const histBox = h('div', { class: 'hz-pk-hist' });
  const renderCount = () => { count.textContent = `${pkLines(ta.value).length}개`; };
  const renderSets = () => {
    setsBox.innerHTML = '';
    sets.forEach(([name, list]) => setsBox.appendChild(h('button', {
      type: 'button', class: 'hz-chip' + (S.pickSet === name && ta.value === list ? ' hz-sel' : ''),
      onclick: () => { ta.value = list; S.pickList = list; S.pickSet = name; saveSettings(); renderSets(); renderCount(); }
    }, name)));
  };
  const renderHist = () => {
    histBox.innerHTML = '';
    if (!PK.hist.length) { histBox.appendChild(h('span', { class: 'hz-pk-none' }, '아직 뽑은 기록이 없어요')); return; }
    PK.hist.slice(0, 16).forEach(x => histBox.appendChild(h('span', { class: 'hz-chip hz-chip-s' }, x)));
  };
  ta.addEventListener('input', () => { S.pickList = ta.value; saveSettings(); renderSets(); renderCount(); });
  const rm = h('input', { type: 'checkbox' }); rm.checked = !!S.pickRemove;
  rm.addEventListener('change', () => { S.pickRemove = rm.checked; saveSettings(); });
  const goBtn = h('button', { type: 'button', class: 'hz-b hz-primary hz-pk-go', onclick: () => pkSpin() });
  goBtn.innerHTML = icon('dice') + '<span>뽑기</span>';
  PK.ui = { disp, ta, renderHist, renderCount, goBtn };
  renderSets(); renderHist(); renderCount();
  const body = h('div', { class: 'hz-pk' },
    h('div', { class: 'hz-pk-main' }, disp, goBtn,
      h('div', { class: 'hz-pk-hh' }, h('b', {}, '최근 기록'), h('button', { type: 'button', class: 'hz-mini-btn', onclick: () => { PK.hist = []; store.set('picks', []); renderHist(); } }, '기록 지우기')),
      histBox),
    h('div', { class: 'hz-pk-side' },
      sets.length ? h('div', {}, h('b', {}, '목록 묶음'), setsBox) : null,
      h('div', { class: 'hz-pk-hh' }, h('b', {}, '뽑을 목록 · 한 줄에 하나'), count), ta,
      h('label', { class: 'hz-pk-opt' }, rm, '뽑힌 항목은 목록에서 빼기'),
      h('p', { class: 'hz-pk-tip' }, 'Space나 Enter를 누르면 다시 뽑아요 · 효과음은 M으로 켜고 꺼요')));
  openModal('랜덤 뽑기', [body], [h('button', { class: 'hz-b', type: 'button', onclick: () => closeModal() }, '닫기')], 'hz-wide')
    .then(() => { PK.ui = null; PK.spinning = false; updateChrome(); });
  updateChrome();
}
function pkSpin() {
  const u = PK.ui;
  if (!u || PK.spinning) return;
  const items = pkLines(u.ta.value);
  if (!items.length) { toast('목록이 비어 있어요'); return; }
  const fin = items[(Math.random() * items.length) | 0];
  PK.spinning = true; u.disp.classList.remove('hz-win'); u.goBtn.disabled = true;
  const total = strength() === 'off' ? 0 : 2300, t0 = performance.now();
  let gap = 45, last = '';
  const done = () => {
    PK.spinning = false; u.goBtn.disabled = false;
    if (PK.ui !== u) return;
    u.disp.textContent = fin; u.disp.classList.add('hz-win'); PK.last = fin;
    Sound.play('win');
    if (strength() !== 'off') u.disp.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.06)', offset: .7 }, { transform: 'none' }], { duration: 520, easing: EASE_BACK });
    PK.hist.unshift(fin); PK.hist = PK.hist.slice(0, 30); store.set('picks', PK.hist); u.renderHist();
    if (S.pickRemove) {
      const arr = u.ta.value.split('\n'), k = arr.findIndex(x => x.trim() === fin);
      if (k >= 0) { arr.splice(k, 1); u.ta.value = arr.join('\n'); S.pickList = u.ta.value; saveSettings(); u.renderCount(); }
    }
    pwSendSoon();
  };
  const tick = () => {
    if (PK.ui !== u) { PK.spinning = false; return; }
    if (performance.now() - t0 >= total) { done(); return; }
    let p = items[(Math.random() * items.length) | 0];
    if (items.length > 1) while (p === last) p = items[(Math.random() * items.length) | 0];
    last = p; u.disp.textContent = p; Sound.play('tick');
    gap *= 1.11; setTimeout(tick, gap);
  };
  tick();
}

/* ------------------------------------------------------------------ */
/* 발표자 창 (S): 같은 컴퓨터의 두 창끼리 postMessage로 연결            */
/* ------------------------------------------------------------------ */
const PW = { win: null, raf: 0, full: false, beat: 0 };
const pwOpen = () => !!PW.win && !PW.win.closed;
function openPW() {
  if (IS_PW) return;
  if (pwOpen()) { try { PW.win.focus(); } catch (e) { /* 무시 */ } toast('발표자 창이 이미 열려 있어요'); return; }
  let w = null;
  try {
    const u = new URL(location.href); u.hash = ''; u.search = '?hz-presenter';
    w = window.open(u.href, 'hz-pw-' + DECK_ID.replace(/[^\w-]/g, ''), 'popup,width=1280,height=820');
  } catch (e) { w = null; }
  if (!w) {
    openModal('발표자 창을 열지 못했어요', [h('p', {}, '브라우저가 새 창(팝업)을 막았어요. 이렇게 허용해 주세요.'),
      h('ol', { class: 'hz-steps' }, h('li', {}, '주소창 오른쪽 끝의 팝업 차단 표시를 눌러요.'), h('li', {}, '‘이 사이트의 팝업 항상 허용’을 고르고 완료를 눌러요.'), h('li', {}, '다시 S 키나 메뉴의 ‘발표자 창’을 눌러요.'))],
    [h('button', { class: 'hz-b hz-primary', type: 'button', onclick: () => closeModal() }, '알겠어요')]);
    return;
  }
  PW.win = w; PW.full = true;
  toast('발표자 창을 열었어요 · 두 번째 화면으로 옮겨 쓰세요', 2800);
  updateChrome();
}
function pwState() {
  const s = slides[cur], v = visible();
  return {
    hz: 'state', deckId: DECK_ID, id: s ? s.dataset.id : null, cur, step: stepIdx, steps: steps.length,
    vi: Math.max(0, v.indexOf(s)), total: v.length, board: boardMode, boardIdx, blank: blankMode, editing,
    timer: { text: tmText(), run: TM.run, shown: TM.shown, mode: TM.mode }, pick: PK.last || null
  };
}
function pwSend() {
  if (!pwOpen()) return;
  const m = pwState();
  if (PW.full) { m.deck = cleanDeckHTML(); PW.full = false; }
  try { PW.win.postMessage(m, '*'); } catch (e) { /* 무시 */ }
}
function pwSendSoon(full) {
  if (IS_PW) return;
  if (full) PW.full = true;
  if (!pwOpen() || PW.raf) return;
  PW.raf = requestAnimationFrame(() => { PW.raf = 0; pwSend(); });
}
window.addEventListener('message', e => {
  const d = e.data;
  if (IS_PW || !d || typeof d !== 'object' || typeof d.hz !== 'string') return;
  if (d.hz === 'pw-hello') {
    if (d.deckId !== DECK_ID) return;
    PW.win = e.source; PW.full = true; pwSend(); updateChrome(); return;
  }
  if (!PW.win || e.source !== PW.win) return;
  if (d.hz === 'pw-nav') { if (editing || modalOpen()) return; if (d.dir > 0) next(); else prev(); }
  else if (d.hz === 'pw-timer') { if (d.cmd === 'reset') tmReset(); else if (!TM.shown) toggleTimer(); else tmToggle(); updateChrome(); }
  else if (d.hz === 'pw-blank') setBlank(d.mode || null);
  else if (d.hz === 'pw-bye') { PW.win = null; updateChrome(); }
});
setInterval(() => { if (pwOpen()) pwSend(); else if (PW.win) { PW.win = null; updateChrome(); } }, 2000);

/* 발표자 창 쪽 화면 */
function bootPW() {
  root.classList.add('hz-pw');
  doc.title = '발표자 창 · ' + doc.title;
  let st = null, t0 = Date.now(), lastMsg = 0;
  const opener = window.opener;
  const send = m => { try { if (opener && !opener.closed) opener.postMessage(m, '*'); } catch (e) { /* 무시 */ } };
  const B = (label, ic, fn, cls = '') => { const b = h('button', { type: 'button', class: 'hz-b ' + cls, onclick: fn }); b.innerHTML = (ic ? icon(ic) : '') + `<span>${label}</span>`; return b; };
  const clock = h('b', { class: 'hz-pw-big' }), elapsed = h('b', { class: 'hz-pw-big' }), tmr = h('b', { class: 'hz-pw-big' }), cnt = h('b', { class: 'hz-pw-big' });
  const curBox = h('div', { class: 'hz-pw-frame' }), nextBox = h('div', { class: 'hz-pw-frame' });
  const curLbl = h('div', { class: 'hz-pw-lbl' }), nextLbl = h('div', { class: 'hz-pw-lbl' }), notes = h('div', { class: 'hz-pw-notes' });
  const status = h('div', { class: 'hz-pw-status' });
  const tmBtn = B('시작·멈춤', 'play', () => send({ hz: 'pw-timer', cmd: 'toggle' }));
  const blankBtn = B('가리기', 'blank', () => send({ hz: 'pw-blank', mode: st && st.blank ? null : 'black' }));
  const top = h('div', { class: 'hz-pw-top' },
    h('div', { class: 'hz-pw-cell' }, h('small', {}, '지금 시각'), clock),
    h('div', { class: 'hz-pw-cell' }, h('small', {}, '경과'), elapsed, h('button', { type: 'button', class: 'hz-mini-btn', onclick: () => { t0 = Date.now(); tick(); } }, '0으로')),
    h('div', { class: 'hz-pw-cell' }, h('small', {}, '타이머 (T)'), tmr, tmBtn),
    h('div', { class: 'hz-pw-cell' }, h('small', {}, '슬라이드'), cnt),
    h('span', { class: 'hz-grow' }), blankBtn,
    B('이전', 'prev', () => send({ hz: 'pw-nav', dir: -1 }), 'hz-pw-nav'), B('다음', 'next', () => send({ hz: 'pw-nav', dir: 1 }), 'hz-primary hz-pw-nav'));
  const wrap = h('div', { id: 'hz-pw' }, top, status,
    h('div', { class: 'hz-pw-body' },
      h('div', { class: 'hz-pw-col hz-pw-main' }, curLbl, curBox),
      h('div', { class: 'hz-pw-col' }, nextLbl, nextBox, h('div', { class: 'hz-pw-lbl' }, '발표자 노트'), notes)));
  doc.body.appendChild(wrap);
  const fit = (box, mini) => { mini.style.transform = `scale(${box.clientWidth / W})`; };
  const put = (box, slide, upto, empty) => {
    box.innerHTML = '';
    if (!slide) { box.appendChild(h('div', { class: 'hz-pw-empty' }, empty)); return; }
    const m = miniOf(slide, upto); box.appendChild(m); fit(box, m);
  };
  function tick() {
    const d = new Date();
    clock.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    elapsed.textContent = fmtMs(Date.now() - t0);
    tmr.textContent = st && (st.timer.shown || st.timer.run) ? st.timer.text : '—';
    const lost = !opener || opener.closed || (lastMsg && Date.now() - lastMsg > 6000);
    status.textContent = !opener ? '발표 화면에서 S 키나 메뉴의 ‘발표자 창’으로 열어 주세요.' : lost ? '발표 화면과 연결이 끊겼어요. 발표 화면에서 S를 다시 눌러 주세요.' : '';
    status.classList.toggle('hz-show', !!status.textContent);
  }
  function render() {
    if (!st) return;
    let i = slides.findIndex(s => s.dataset.id === st.id);
    if (i < 0) i = clamp(st.cur, 0, slides.length - 1);
    const s = slides[i];
    curLbl.textContent = st.board ? `칠판 ${st.boardIdx + 1} 보는 중` : (st.editing ? '편집 중' : `지금 화면 · ${i + 1}. ${s ? s.dataset.title || '' : ''}` + (st.steps ? ` · 단계 ${st.step} / ${st.steps}` : ''));
    put(curBox, st.board ? null : s, st.step, '칠판');
    const nv = nextView(i, st.step, st.steps);
    nextLbl.textContent = nv.label;
    put(nextBox, nv.slide, nv.upto, '끝');
    notes.innerHTML = ''; notes.appendChild(notesNode(s, st.step, 'hz-pw-n')); scrollNow(notes);
    cnt.textContent = `${st.vi + 1} / ${st.total}`;
    blankBtn.classList.toggle('hz-primary', !!st.blank);
    $('span', blankBtn).textContent = st.blank ? '가림 풀기' : '가리기';
    tmBtn.innerHTML = icon(st.timer.run ? 'pause' : 'play') + `<span>${st.timer.run ? '멈춤' : '시작'}</span>`;
    tick();
  }
  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || d.deckId !== DECK_ID) return;
    if (d.hz === 'state-bye') { lastMsg = 1; tick(); return; }
    if (d.hz !== 'state') return;
    lastMsg = Date.now();
    if (d.deck != null && d.deck !== PW.lastDeck) { PW.lastDeck = d.deck; deck.innerHTML = d.deck; scan(); }
    st = d; render();
  });
  window.addEventListener('keydown', e => {
    const k = e.key;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(ArrowRight|ArrowDown|PageDown| |Spacebar|Enter)$/.test(k)) { e.preventDefault(); send({ hz: 'pw-nav', dir: 1 }); }
    else if (/^(ArrowLeft|ArrowUp|PageUp)$/.test(k)) { e.preventDefault(); send({ hz: 'pw-nav', dir: -1 }); }
    else if (e.code === 'KeyT') send({ hz: 'pw-timer', cmd: 'toggle' });
    else if (k === '.') send({ hz: 'pw-blank', mode: st && st.blank === 'black' ? null : 'black' });
    else if (k === ',') send({ hz: 'pw-blank', mode: st && st.blank === 'white' ? null : 'white' });
  });
  window.addEventListener('resize', debounce(render, 120));
  window.addEventListener('beforeunload', () => send({ hz: 'pw-bye' }));
  setInterval(tick, 1000);
  // 발표 화면이 새로 고쳐져도 다시 이어지도록, 소식이 없으면 인사를 다시 보낸다
  setInterval(() => { if (!lastMsg || Date.now() - lastMsg > 3000) send({ hz: 'pw-hello', deckId: DECK_ID }); }, 1500);
  send({ hz: 'pw-hello', deckId: DECK_ID });
  tick();
}

/* ------------------------------------------------------------------ */
/* 툴바 상태                                                           */
/* ------------------------------------------------------------------ */
let checkCount = 0;
const TOOL_ICON = { hand: 'hand', pen: 'pen', hl: 'hl', eraser: 'eraser', laser: 'laser' };
function updateChrome() {
  const v = visible(), vi = Math.max(0, v.indexOf(slides[cur]));
  pageTxt.textContent = boardMode ? `칠판 ${boardIdx + 1} / ${boards.length}` : (editing ? `${cur + 1} / ${slides.length}` : `${vi + 1} / ${v.length}`);
  pageLine.style.width = (boardMode ? 100 : v.length > 1 ? ((vi + 1) / v.length) * 100 : 100) + '%';
  const full = root.classList.contains('hz-full');
  $$('[data-cmd]', ui).forEach(b => {
    const c = b.dataset.cmd;
    const on = c === tool || (c === 'board' && boardMode) || (c === 'view' && S.view === 'presenter') ||
      (c === 'timer' && TM.shown) || (c === 'full' && full) || (c === 'edit' && editing) ||
      (c === 'blank' && !!blankMode) || (c === 'pwin' && pwOpen());
    b.classList.toggle('hz-pressed', on);
  });
  $$('[data-cmd="eraser"]', ui).forEach(b => { b.title = '지우개 (E) · ' + (S.eraserMode === 'part' ? '부분 지우개' : '획 지우개') + ' · 한 번 더 누르면 방식 바꾸기'; });
  $$('[data-cmd="full"] .hz-lbl', ui).forEach(l => { l.textContent = full ? '전체 화면 끝' : '전체 화면'; });
  $$('.hz-swatch', ui).forEach(sw => { sw.style.background = COLORS[S.color]; });
  caseMini.innerHTML = icon(TOOL_ICON[tool] || 'pen');
  $$('[data-cmd="check"]', ui).forEach(b => {
    b.classList.toggle('hz-warn', checkCount > 0);
    const l = $('.hz-lbl', b); if (l) l.textContent = checkCount > 0 ? `점검 ${checkCount}` : '점검';
  });
  const phN = phEmptyCount();
  $$('[data-cmd="photos"] .hz-lbl', ui).forEach(l => { l.textContent = phN ? `그림 넣기 ${phN}` : '그림 넣기'; });
  const showIssue = checkCount > 0 && !checkHidden();
  menuBtn.classList.toggle('hz-has-issue', showIssue);
  menuBtn.title = showIssue ? `메뉴 · 점검할 문제 ${checkCount}개` : '메뉴 (도구·슬라이드·설정)';
  pwSendSoon();
}

/* ------------------------------------------------------------------ */
/* 정리·저장 (편집용 표시와 런타임 상태를 빼고 깨끗한 HTML로)          */
/* ------------------------------------------------------------------ */
// keepPh: 그림 자리표시를 그대로 둔다 (썸네일·점검용 복사본). 저장할 때는 원래 그림 주소로 되돌린다.
function cleanTree(r, keepPh = false) {
  $$('[data-hz-runtime]', r).forEach(n => n.remove());
  unwrapIn(r); restoreCounts(r);
  [r, ...$$('*', r)].forEach(el => {
    if (!el.getAttribute) return;
    if (!keepPh && el.hasAttribute('data-hz-src') && isPhSrc(el.getAttribute('src'))) {
      const o = el.getAttribute('data-hz-src');
      if (o) el.setAttribute('src', o); else el.removeAttribute('src');
    }
    if (el.classList && el.classList.length) {
      // 덱이 직접 쓰는 hz- 클래스(레이아웃 template, 뽑기 목록 script)는 남긴다
      [...el.classList].forEach(c => { if (c.startsWith('hz-') && !(el.tagName === 'TEMPLATE' && c === 'hz-layout') && !(el.tagName === 'SCRIPT' && c === 'hz-picker')) el.classList.remove(c); });
      if (!el.classList.length) el.removeAttribute('class');
    } else if (el.getAttribute('class') === '') el.removeAttribute('class');
    if (el.hasAttribute('contenteditable')) el.removeAttribute('contenteditable');
    [...el.attributes].forEach(a => { if (a.name.startsWith('data-hz-')) el.removeAttribute(a.name); });
  });
  return r;
}
// 화면에 붙지 않는 template 안에서 정리한다 (영상·그림 파일을 다시 불러오지 않게)
function cleanHTML(html, pre) {
  const t = doc.createElement('template'); t.innerHTML = html;
  if (pre) pre(t.content);
  cleanTree(t.content);
  return t.innerHTML;
}
function cleanDeckHTML() { return cleanHTML(deck.innerHTML); }
function attrsOf(el, fix) {
  const tmp = doc.createElement('div');
  [...el.attributes].forEach(a => tmp.setAttribute(a.name, a.value));
  if (fix) fix(tmp);
  cleanTree(tmp);
  if (tmp.getAttribute('style') === '') tmp.removeAttribute('style');
  return [...tmp.attributes].map(a => ` ${a.name}="${a.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('');
}
function serialize() {
  const head = cleanHTML(doc.head.innerHTML, f => $$('#hz-runtime-style', f).forEach(n => n.remove()));
  const body = cleanHTML(doc.body.innerHTML, f => $$('#hz-ui', f).forEach(n => n.remove()));
  const ha = attrsOf(root, t => { if (ORIG_THEME == null) t.removeAttribute('data-theme'); else t.setAttribute('data-theme', ORIG_THEME); });
  return `<!DOCTYPE html>\n<html${ha}>\n<head>${head}</head>\n<body${attrsOf(doc.body)}>${body}</body>\n</html>\n`;
}
let fileHandle = null, dirty = false, draftWarned = false;
async function save() {
  if (editingText) stopTextEdit();
  const html = serialize();
  const name = decodeURIComponent(location.pathname.split('/').pop() || '') || 'deck.html';
  if (window.showSaveFilePicker) {
    try {
      if (!fileHandle) fileHandle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'HTML 슬라이드', accept: { 'text/html': ['.html'] } }] });
      const w = await fileHandle.createWritable(); await w.write(html); await w.close();
      savedOk('파일에 저장했어요'); return;
    } catch (e) { if (e && e.name === 'AbortError') return; fileHandle = null; }
  }
  const a = h('a', { href: URL.createObjectURL(new Blob([html], { type: 'text/html' })), download: name });
  doc.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  savedOk(`수정본을 다운로드했어요 (${name})`);
}
function savedOk(msg) { dirty = false; store.del('draft'); toast(msg, 2400); }
const saveDraft = debounce(() => {
  if (!dirty) return;
  if (!store.set('draft', { html: cleanDeckHTML(), at: Date.now() }) && !draftWarned) { draftWarned = true; toast('임시 저장 공간이 부족해요. Ctrl+S로 파일을 저장해 주세요', 3200); }
}, 800);

/* ------------------------------------------------------------------ */
/* 편집: 되돌리기 기반                                                 */
/* ------------------------------------------------------------------ */
let sel = [], innerSel = null, editingText = null, textBefore = null, liveBefore = null;
let clipboard = null, lastClipText = '', pasteHandled = false, previewing = false, previewToken = 0;
const undoStack = [], redoStack = [];
const snap = () => cleanDeckHTML();
function markDirty() { dirty = true; saveDraft(); refreshThumbs(); runCheckSoon(); pwSendSoon(true); }
function changed(before) {
  if (before == null) return false;
  if (snap() === before) return false;
  undoStack.push(before); if (undoStack.length > 80) undoStack.shift(); redoStack.length = 0;
  markDirty(); return true;
}
function commit(fn) { const before = snap(); fn(); if (slides[cur]) decorateIn(slides[cur]); changed(before); renderSelBoxes(); renderProps(); }
function restoreDeck(html) {
  const id = slides[cur] && slides[cur].dataset.id;
  finishAll(); deck.innerHTML = html; scan(); slides.forEach(decorateIn);
  let n = slides.findIndex(s => s.dataset.id === id);
  if (n < 0) n = clamp(cur, 0, slides.length - 1);
  cur = n; steps = slides[cur] ? stepsOf(slides[cur]) : [];
  slides.forEach(s => s.classList.remove('hz-active'));
  if (editing) { if (slides[cur]) slides[cur].classList.add('hz-active'); selectEls([]); renderThumbs(); updateChrome(); renderInk(); }
  else go(cur, { force: true, final: true, instant: true });
  runCheckSoon();
}
function editUndo() { if (editingText) stopTextEdit(); const p = undoStack.pop(); if (p == null) return toast('되돌릴 편집이 없어요'); redoStack.push(snap()); restoreDeck(p); dirty = true; saveDraft(); }
function editRedo() { const p = redoStack.pop(); if (p == null) return toast('다시 할 편집이 없어요'); undoStack.push(snap()); restoreDeck(p); dirty = true; saveDraft(); }

/* ------------------------------------------------------------------ */
/* 편집: 선택                                                          */
/* ------------------------------------------------------------------ */
const isBox = el => !!el && !!el.parentElement && el.parentElement.classList.contains('slide') && el.parentElement.parentElement === deck &&
  !el.classList.contains('notes') && !el.hasAttribute('data-hz-runtime') && !/^(TEMPLATE|SCRIPT|STYLE)$/.test(el.tagName);
function boxOf(t) { let el = t instanceof Element ? t : t && t.parentElement; while (el && el !== deck) { if (isBox(el)) return el; el = el.parentElement; } return null; }
function boxRect(el) { return el instanceof HTMLElement ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : stageRect(el); }
function union(rs) {
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
  return { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y };
}
function selectEls(list, inner = null) { sel = list.filter(Boolean); innerSel = inner; renderSelBoxes(); renderProps(); }
function selBox(r, inner) {
  const b = h('div', { class: 'hz-selbox' + (inner ? ' hz-inner' : '') });
  Object.assign(b.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  selLayer.appendChild(b); return b;
}
const HANDLES = { nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50], se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50] };
function renderSelBoxes() {
  selLayer.innerHTML = '';
  if (!editing || previewing) return;
  if (innerSel && innerSel.isConnected) { selBox(stageRect(innerSel), true); }
  sel.forEach(el => {
    if (!el.isConnected) return;
    const b = selBox(boxRect(el), false);
    if (el.style.rotate) b.style.rotate = el.style.rotate;
    if (sel.length === 1 && !innerSel && !editingText) {
      for (const k in HANDLES) {
        const hd = h('div', { class: 'hz-h', 'data-h': k });
        hd.style.left = HANDLES[k][0] + '%'; hd.style.top = HANDLES[k][1] + '%';
        hd.addEventListener('pointerdown', e => startResize(e, el, k));
        b.appendChild(hd);
      }
      const line = h('div', { class: 'hz-rotline', style: 'top:calc(-30px * var(--hz-inv));height:calc(30px * var(--hz-inv))' });
      const rk = h('div', { class: 'hz-h', 'data-h': 'rot', style: 'left:50%;top:calc(-30px * var(--hz-inv))', title: '회전 (Shift: 15°씩)' });
      rk.addEventListener('pointerdown', e => startRotate(e, el));
      b.append(line, rk);
    }
  });
}
function drawGuides(gx, gy) {
  gx.forEach(x => { const g = h('div', { class: 'hz-guide hz-v' }); g.style.left = x + 'px'; selLayer.appendChild(g); });
  gy.forEach(y => { const g = h('div', { class: 'hz-guide hz-hz' }); g.style.top = y + 'px'; selLayer.appendChild(g); });
}
function snapMove(bb, dx, dy, others) {
  const th = 7 / scale, cx = [0, W / 2, W], cy = [0, H / 2, H];
  others.forEach(o => { cx.push(o.x, o.x + o.w / 2, o.x + o.w); cy.push(o.y, o.y + o.h / 2, o.y + o.h); });
  const best = (edges, cands) => {
    let b = null;
    edges.forEach(e => cands.forEach(c => { const d = c - e; if (Math.abs(d) < th && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, at: c }; }));
    return b;
  };
  const bx = best([bb.x + dx, bb.x + bb.w / 2 + dx, bb.x + bb.w + dx], cx);
  const by = best([bb.y + dy, bb.y + bb.h / 2 + dy, bb.y + bb.h + dy], cy);
  return { dx: dx + (bx ? bx.d : 0), dy: dy + (by ? by.d : 0), gx: bx ? [bx.at] : [], gy: by ? [by.at] : [] };
}
function onDrag(move, up) {
  const mv = e => move(e);
  const u = e => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', u); window.removeEventListener('pointercancel', u); up(e); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', u); window.addEventListener('pointercancel', u);
}
function startDrag(e) {
  const items = sel.filter(isBox).map(el => ({ el, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }));
  if (!items.length) return;
  const start = toStage(e), before = snap(), bb0 = union(items);
  const others = boxesOf(slides[cur]).filter(b => !sel.includes(b)).map(boxRect);
  let moved = false;
  onDrag(ev => {
    const p = toStage(ev); let dx = p.x - start.x, dy = p.y - start.y;
    if (!moved && Math.hypot(dx, dy) * scale < 3) return;
    moved = true;
    const s = ev.altKey ? { dx, dy, gx: [], gy: [] } : snapMove(bb0, dx, dy, others);
    items.forEach(it => { it.el.style.left = Math.round(it.x + s.dx) + 'px'; it.el.style.top = Math.round(it.y + s.dy) + 'px'; });
    renderSelBoxes(); drawGuides(s.gx, s.gy);
  }, () => { renderSelBoxes(); if (moved) { changed(before); renderProps(); } });
}
function startResize(e, el, hd) {
  e.stopPropagation(); e.preventDefault();
  const before = snap(), s0 = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }, start = toStage(e);
  const ratio = s0.w / Math.max(1, s0.h), isImg = el.tagName === 'IMG', hadH = !!el.style.height;
  let moved = false;
  onDrag(ev => {
    const p = toStage(ev), dx = p.x - start.x, dy = p.y - start.y;
    moved = true;
    let { x, y, w, h: hh } = s0;
    if (hd.includes('e')) w = s0.w + dx;
    if (hd.includes('w')) { w = s0.w - dx; x = s0.x + dx; }
    if (hd.includes('s')) hh = s0.h + dy;
    if (hd.includes('n')) { hh = s0.h - dy; y = s0.y + dy; }
    w = Math.max(16, w); hh = Math.max(16, hh);
    if (ev.shiftKey || isImg) {
      if (hd === 'n' || hd === 's') w = hh * ratio; else hh = w / ratio;
      if (hd.includes('w')) x = s0.x + s0.w - w;
      if (hd.includes('n')) y = s0.y + s0.h - hh;
      if (hd === 'n' || hd === 's') x = s0.x + (s0.w - w) / 2;
    }
    el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px'; el.style.width = Math.round(w) + 'px';
    if ((!isImg && (hadH || hd.includes('n') || hd.includes('s') || ev.shiftKey)) || (isImg && hadH)) el.style.height = Math.round(hh) + 'px';
    renderSelBoxes();
  }, () => { if (moved) { changed(before); renderProps(); } });
}
function startRotate(e, el) {
  e.stopPropagation(); e.preventDefault();
  const before = snap(), r = boxRect(el), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  let moved = false;
  onDrag(ev => {
    const p = toStage(ev);
    let deg = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI + 90;
    if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
    deg = ((deg % 360) + 360) % 360; if (deg > 180) deg -= 360;
    if (Math.abs(deg) < 1.5) deg = 0;
    el.style.rotate = deg ? deg.toFixed(1) + 'deg' : '';
    moved = true; renderSelBoxes();
  }, () => { if (moved) { changed(before); renderProps(); } });
}
function startMarquee(e, additive) {
  const start = toStage(e), base = additive ? sel.slice() : [];
  const m = h('div', { class: 'hz-marquee' });
  let R = null;
  onDrag(ev => {
    const p = toStage(ev);
    R = { x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
    if (R.w * scale < 4 && R.h * scale < 4) return;
    if (!m.isConnected) selLayer.appendChild(m);
    Object.assign(m.style, { left: R.x + 'px', top: R.y + 'px', width: R.w + 'px', height: R.h + 'px' });
  }, () => {
    m.remove();
    if (!R || (R.w * scale < 4 && R.h * scale < 4)) { if (!additive) selectEls([]); return; }
    const hits = boxesOf(slides[cur]).filter(b => { const r = boxRect(b); return r.x < R.x + R.w && r.x + r.w > R.x && r.y < R.y + R.h && r.y + r.h > R.y; });
    selectEls([...new Set(base.concat(hits))]);
  });
}
function selectInner(box, t) {
  const el = t instanceof Element ? t : t.parentElement;
  if (!el || el === box) { selectEls([box]); return; }
  let c = el; while (c.parentElement && c.parentElement !== box) c = c.parentElement;
  if (innerSel && innerSel !== el && innerSel.contains(el)) c = el;
  selectEls([box], c);
}
let editTap = null, lastEditTap = null;
function editPointerDown(e) {
  if (e.button !== 0 || previewing) return;
  if (editingText) { if (editingText.contains(e.target)) return; stopTextEdit(); }
  const slide = slides[cur];
  if (!slide || !slide.contains(e.target)) return;
  const box = boxOf(e.target);
  editTap = e.pointerType !== 'mouse' && box ? { box, x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId } : null;
  e.preventDefault();
  if (!box) { startMarquee(e, e.shiftKey); return; }
  if (e.ctrlKey || e.metaKey) { selectInner(box, e.target); return; }
  if (e.shiftKey) { selectEls(sel.includes(box) ? sel.filter(x => x !== box) : sel.concat([box])); return; }
  if (!sel.includes(box) || innerSel) selectEls([box]);
  startDrag(e);
}
function cycleSel(d) {
  const bs = boxesOf(slides[cur]); if (!bs.length) return;
  const i = sel.length ? bs.indexOf(sel[0]) : -1;
  selectEls([bs[(i + d + bs.length) % bs.length]]);
}
let nudgeBefore = null, nudgeT = 0;
function nudge(dx, dy) {
  const els = sel.filter(isBox); if (!els.length) return;
  if (nudgeBefore == null) nudgeBefore = snap();
  els.forEach(el => { el.style.left = (el.offsetLeft + dx) + 'px'; el.style.top = (el.offsetTop + dy) + 'px'; });
  renderSelBoxes();
  clearTimeout(nudgeT);
  nudgeT = setTimeout(() => { changed(nudgeBefore); nudgeBefore = null; renderProps(); }, 600);
}

/* 글자 고치기 */
function startTextEdit(el, e) {
  if (!el || el.matches('img,svg,canvas,video') || (!el.textContent.trim() && el.querySelector('svg,img'))) return;
  if (el.dataset.widget === 'autocomplete') { propsTab = 'motion'; renderProps(); toast('자동완성 문장은 오른쪽 ‘모션’ 탭의 위젯 칸에서 고쳐요', 2400); return; }
  if (el.dataset.widget === 'scene') { propsTab = 'motion'; renderProps(); toast('모션 장면의 자료는 오른쪽 ‘모션’ 탭의 위젯 칸에서 고쳐요', 2400); return; }
  stopTextEdit();
  textBefore = snap(); editingText = el;
  el.setAttribute('contenteditable', 'true');
  el.focus({ preventScroll: true });
  const s = getSelection(); s.removeAllRanges();
  let r = null;
  if (e && doc.caretRangeFromPoint) r = doc.caretRangeFromPoint(e.clientX, e.clientY);
  else if (e && doc.caretPositionFromPoint) { const cp = doc.caretPositionFromPoint(e.clientX, e.clientY); if (cp) { r = doc.createRange(); r.setStart(cp.offsetNode, cp.offset); } }
  if (!r || !el.contains(r.startContainer)) { r = doc.createRange(); r.selectNodeContents(el); if (e) r.collapse(false); }
  s.addRange(r);
  renderSelBoxes(); renderProps();
}
function stopTextEdit() {
  if (!editingText) return;
  const el = editingText; editingText = null;
  el.removeAttribute('contenteditable');
  try { getSelection().removeAllRanges(); } catch (err) { /* 무시 */ }
  changed(textBefore); textBefore = null;
  renderSelBoxes(); renderProps();
}

/* ------------------------------------------------------------------ */
/* 편집: 요소 추가·복사·순서·정렬                                      */
/* ------------------------------------------------------------------ */
const SHAPES = {
  text: '<div style="left:560px;top:480px;width:800px;font-size:48px">텍스트를 입력하세요</div>',
  rect: '<div style="left:810px;top:440px;width:300px;height:200px;background:var(--accent, #f26b3a);border-radius:20px"></div>',
  circle: '<div style="left:840px;top:420px;width:240px;height:240px;background:var(--accent, #f26b3a);border-radius:50%"></div>',
  arrow: '<div style="left:760px;top:500px;width:400px;height:80px;color:var(--accent, #f26b3a)"><svg viewBox="0 0 400 80" preserveAspectRatio="none" style="display:block;width:100%;height:100%;overflow:visible"><path d="M8 40H372" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path d="M334 10L390 40L334 70" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg></div>',
  line: '<div style="left:760px;top:530px;width:400px;height:20px;color:var(--fg, #888)"><svg viewBox="0 0 400 20" preserveAspectRatio="none" style="display:block;width:100%;height:100%;overflow:visible"><path d="M4 10H396" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></div>'
};
function fromHTML(html) { const t = doc.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function insertBox(html, editText) {
  const el = fromHTML(html);
  commit(() => slides[cur].appendChild(el));
  selectEls([el]);
  if (editText) startTextEdit(el);
  return el;
}
const fileInput = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
ui.appendChild(fileInput);
function pickImage(cb) { fileInput.value = ''; fileInput.onchange = () => { const f = fileInput.files && fileInput.files[0]; if (f) cb(f); }; fileInput.click(); }
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function readImage(file) {
  const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
  if (/svg|gif/.test(file.type)) return url;
  const img = await loadImg(url);
  if (img.naturalWidth <= 1920 && file.size < 700 * 1024) return url;
  const k = Math.min(1, 1920 / img.naturalWidth);
  const c = doc.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return file.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86);
}
async function insertImageFile(file, at) {
  try {
    const url = await readImage(file), img = await loadImg(url);
    const w = Math.min(800, img.naturalWidth), hh = w * img.naturalHeight / img.naturalWidth;
    const el = h('img', { src: url, alt: (file.name || '이미지').replace(/\.[^.]+$/, '') });
    el.style.cssText = `left:${Math.round((at ? at.x : W / 2) - w / 2)}px;top:${Math.round((at ? at.y : H / 2) - hh / 2)}px;width:${Math.round(w)}px`;
    commit(() => slides[cur].appendChild(el));
    selectEls([el]); toast('이미지를 넣었어요');
  } catch (e) { toast('이미지를 읽지 못했어요'); }
}
function replaceImage(img) { pickImage(async f => { try { const url = await readImage(f); commit(() => { img.removeAttribute('data-hz-src'); img.src = url; }); } catch (e) { toast('이미지를 읽지 못했어요'); } }); }
/* 그림 넣기 창 (§6.3): 덱의 그림 자리를 한 창에 모아 사진을 넣는다. 편집 모드가 아니어도 된다 */
function phSlots() { return slides.flatMap((s, i) => $$('img[data-placeholder]', s).map(img => ({ img, i, s }))); }
function phEmpty(img) { return !img.getAttribute('src') || isPhSrc(img.getAttribute('src')); }
function phEmptyCount() { return phSlots().filter(x => phEmpty(x.img)).length; }
// 그림 상자 크기의 두 배(긴 변 최대 1920px)로 줄인다. 투명한 부분이 없으면 JPEG로 바꿔 파일을 가볍게 한다
async function readImageFit(file, bw, bh) {
  const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
  if (/svg|gif/.test(file.type)) return url;
  const img = await loadImg(url);
  const nw = img.naturalWidth, nh = img.naturalHeight;
  const tw = Math.max(bw || 960, 160) * 2, th = Math.max(bh || 540, 160) * 2;
  const k = Math.min(1, Math.max(tw / nw, th / nh), 1920 / Math.max(nw, nh));
  if (k >= 1 && file.size < 900 * 1024) return url;
  const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(nw * k)); c.height = Math.max(1, Math.round(nh * k));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  let alpha = false;
  if (file.type === 'image/png') {
    const t = doc.createElement('canvas'); t.width = t.height = 48; const tg = t.getContext('2d'); tg.drawImage(c, 0, 0, 48, 48);
    const d = tg.getImageData(0, 0, 48, 48).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { alpha = true; break; }
  }
  return alpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85);
}
function setPhoto(img, url) {
  const before = snap();
  if (img.__hzOrig == null) img.__hzOrig = img.getAttribute('data-hz-src') || '';
  img.removeAttribute('data-hz-src'); img.setAttribute('src', url);
  changed(before); if (editing) { renderSelBoxes(); renderProps(); }
}
function clearPhoto(img) {
  const before = snap(), orig = img.__hzOrig || '';
  img.setAttribute('data-hz-src', orig); img.setAttribute('src', phSvg(img, orig));
  changed(before); if (editing) { renderSelBoxes(); renderProps(); }
}
function phRow(img, i, s, render) {
  const empty = phEmpty(img);
  const terms = (img.dataset.search || '').split('|').map(t => t.trim()).filter(Boolean);
  const link = (href, t) => h('a', { href, target: '_blank', rel: 'noopener' }, t);
  const links = h('div', { class: 'hz-ph-links' },
    terms.map(t => link('https://commons.wikimedia.org/w/index.php?title=Special:MediaSearch&type=image&search=' + encodeURIComponent(t), '위키미디어 공용 · ' + t)),
    terms.length ? link('https://ko.wikipedia.org/w/index.php?search=' + encodeURIComponent(terms[0]), '위키백과 · ' + terms[0]) : null);
  const drop = h('button', { class: 'hz-ph-drop' + (empty ? '' : ' hz-filled'), type: 'button', title: '사진을 끌어다 놓거나 눌러서 고르기', 'aria-label': `${i + 1}번 슬라이드 그림 넣기` });
  if (empty) drop.innerHTML = icon('image') + '<span>사진을 끌어다 놓거나<br>눌러서 고르기</span>';
  else drop.appendChild(h('img', { src: img.getAttribute('src'), alt: '' }));
  const put = async f => {
    if (!f || !/^image\//.test(f.type)) { toast('사진 파일만 넣을 수 있어요'); return; }
    drop.classList.add('hz-busy');
    try { setPhoto(img, await readImageFit(f, pxOf(img, 'width'), pxOf(img, 'height'))); toast(`${i + 1}번 슬라이드에 사진을 넣었어요`); }
    catch (e) { toast('사진을 읽지 못했어요'); }
    render();
  };
  drop.addEventListener('click', () => pickImage(put));
  drop.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('hz-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('hz-over'));
  drop.addEventListener('drop', e => {
    e.preventDefault(); e.stopPropagation(); drop.classList.remove('hz-over');
    const f = e.dataTransfer && [...e.dataTransfer.files].find(x => /^image\//.test(x.type)); put(f);
  });
  return h('div', { class: 'hz-ph-row' + (empty ? '' : ' hz-done') }, drop,
    h('div', { class: 'hz-ph-info' },
      h('p', { class: 'hz-ph-where' }, `${i + 1}번 · ${s.dataset.title || ''}` + (empty ? '' : ' · 넣음')),
      h('p', { class: 'hz-ph-desc' }, img.dataset.placeholder || img.getAttribute('alt') || '그림'),
      terms.length ? h('p', { class: 'hz-ph-terms' }, '검색어: ' + terms.join(' · ')) : null,
      terms.length ? links : null,
      h('div', { class: 'hz-ph-acts' },
        h('button', { class: 'hz-b', type: 'button', onclick: () => { closeModal(); go(i, { final: true, force: true, instant: true }); } }, '이 장 보기'),
        empty ? null : h('button', { class: 'hz-b', type: 'button', onclick: () => { clearPhoto(img); render(); } }, '빼기'))));
}
function openPhotos() {
  if (IS_PW) return;
  if (editingText) stopTextEdit();
  hidePhBar(); if (!editing) closeDrawer();
  const sum = h('p', { class: 'hz-ph-sum' });
  const list = h('div', { class: 'hz-ph-list' });
  const render = () => {
    const slots = phSlots(), empty = slots.filter(x => phEmpty(x.img)).length;
    sum.textContent = !slots.length ? '이 덱에는 그림 자리가 없어요. 그림은 편집 모드(Shift+E)에서 넣을 수 있어요.'
      : empty ? `그림 자리 ${slots.length}곳 중 ${empty}곳이 비어 있어요. 칸마다 사진을 끌어다 놓거나 눌러서 골라요.`
        : `그림 자리 ${slots.length}곳을 모두 채웠어요. 저장해야 파일에 남아요.`;
    list.textContent = '';
    slots.forEach(({ img, i, s }) => list.appendChild(phRow(img, i, s, render)));
    updateChrome();
  };
  render();
  openModal('그림 넣기', [sum, list,
    h('p', { class: 'hz-ph-note' }, '교과서 사진은 우리 수업 안에서만 써요. 위키미디어 사진은 라이선스(퍼블릭 도메인·CC)를 확인하고 출처를 발표자 노트에 적어요. 사진은 그림 상자에 맞게 줄여 파일 안에 넣어요.')],
  [h('button', { class: 'hz-b', type: 'button', onclick: () => closeModal() }, '닫기'),
    h('button', { class: 'hz-b hz-primary', type: 'button', onclick: () => save() }, '저장 (Ctrl+S)')], 'hz-ph-modal');
}
let phBarT = 0;
function hidePhBar() { clearTimeout(phBarT); phBar.classList.remove('hz-show'); }
function showPhBar() {
  const n = phEmptyCount();
  if (!n || IS_PW || editing) return;
  phBar.textContent = '';
  phBar.append(h('span', {}, `그림 자리 ${n}곳이 비어 있어요`),
    h('button', { class: 'hz-b hz-primary', type: 'button', onclick: () => openPhotos() }, '그림 넣기'),
    h('button', { class: 'hz-x', type: 'button', 'aria-label': '닫기', title: '닫기', html: icon('x'), onclick: hidePhBar }));
  phBar.classList.add('hz-show');
  clearTimeout(phBarT); phBarT = setTimeout(hidePhBar, 9000);
}
const EMOJIS = '✅ ❌ ⭐ 💡 🔥 🎯 📌 📝 📚 🧠 💻 🖥️ 📱 🧪 🔬 🌍 ☀️ 🌧️ ☁️ 💧 🌊 ❄️ 🌱 🚀 🎉 👍 👀 ❓ ❗ 🙌 😀 😮 🤔 😎 🏆 ⏰ 🔑 🧩 📈 💬'.split(' ');
/* 넣을 수 있는 선 아이콘 (24×24, 상자의 글자색을 따름) */
const LINE_ICONS = [
  ['체크', '<path d="M5 12.5l4.5 4.5L19 7.5"/>'],
  ['엑스', '<path d="M6 6l12 12M18 6L6 18"/>'],
  ['별', '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>'],
  ['전구', '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'],
  ['과녁', '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'],
  ['위치', '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'],
  ['책', '<path d="M4 5.5C6.5 4 9.5 4 12 5.5v14c-2.5-1.5-5.5-1.5-8 0zM20 5.5C17.5 4 14.5 4 12 5.5v14c2.5-1.5 5.5-1.5 8 0z"/>'],
  ['연필', '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5zM13.5 7l3 3"/>'],
  ['노트북', '<rect x="4.5" y="5" width="15" height="10" rx="1.5"/><path d="M2.5 19h19"/>'],
  ['휴대폰', '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>'],
  ['코드', '<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15"/>'],
  ['반짝', '<path d="M10 3l1.7 4.8L16.5 9.5l-4.8 1.7L10 16l-1.7-4.8L3.5 9.5l4.8-1.7zM18.5 14l1.1 2.9 2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9-2.9-1.1 2.9-1.1z"/>'],
  ['지구', '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.5 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.5-3.5-8.5s1-5.9 3.5-8.5z"/>'],
  ['해', '<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>'],
  ['구름', '<path d="M7.5 18h9.5a3.75 3.75 0 0 0 .4-7.48A5.5 5.5 0 0 0 6.9 9.2 4.4 4.4 0 0 0 7.5 18z"/>'],
  ['물방울', '<path d="M12 3.5s-6 6.6-6 11a6 6 0 0 0 12 0c0-4.4-6-11-6-11z"/>'],
  ['새싹', '<path d="M12 21v-8M12 13c0-4 3-7 8-7 0 5-3 8-8 7zM12 15c0-3-2.5-5.5-7-5.5 0 4 2.5 6 7 5.5z"/>'],
  ['깃발', '<path d="M5 21V4M5 4.5h11l-2 4 2 4H5"/>'],
  ['물음표', '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 16.8v.2"/>'],
  ['주의', '<path d="M12 4L2.8 19.5h18.4zM12 10v4.5M12 17.2v.2"/>'],
  ['시계', '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'],
  ['열쇠', '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2"/>'],
  ['자물쇠', '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5v-3a3.5 3.5 0 0 1 7 0v3"/>'],
  ['그래프', '<path d="M4 20h16M7 20v-6M12 20V8M17 20v-9"/>'],
  ['말풍선', '<path d="M6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4V16h0A2.5 2.5 0 0 1 4 13.5v-7A2.5 2.5 0 0 1 6.5 4z"/>'],
  ['하트', '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>'],
  ['사람', '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'],
  ['모둠', '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M15.5 14.2a4.8 4.8 0 0 1 5 4.8"/>'],
  ['돋보기', '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>'],
  ['사진', '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>'],
  ['트로피', '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M9.5 17h5v3.5h-5z"/>'],
  ['화살표', '<path d="M4 12h15M13 6l6 6-6 6"/>']
];
const emojiOff = () => deck.dataset.emoji === 'off';
function openEmoji(anchor) {
  emojiPop.innerHTML = '';
  const ig = h('div', { class: 'hz-emoji-grid' });
  LINE_ICONS.forEach(([name, d]) => {
    const b = h('button', { type: 'button', title: name, 'aria-label': name, onclick: () => {
      closePops();
      insertBox(`<div style="left:870px;top:440px;width:180px;height:180px;color:var(--accent, #3b6cf6)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${name}" style="display:block;width:100%;height:100%;overflow:visible">${d}</svg></div>`);
    } });
    b.innerHTML = `<svg class="hz-i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    ig.appendChild(b);
  });
  emojiPop.append(h('h4', {}, '선 아이콘 넣기'), ig);
  if (!emojiOff()) {
    const g = h('div', { class: 'hz-emoji-grid' });
    EMOJIS.forEach(em => g.appendChild(h('button', { type: 'button', onclick: () => { closePops(); insertBox(`<div style="left:880px;top:450px;width:180px;font-size:130px;line-height:1.1;text-align:center">${em}</div>`); } }, em)));
    emojiPop.append(h('h4', {}, '이모지 넣기'), g);
  }
  closePops(); placePop(emojiPop, anchor);
}
function openLayoutMenu(anchor) {
  const tpls = $$(':scope > template.hz-layout', deck);
  if (!tpls.length) { toast('이 덱에 등록된 레이아웃이 없어 빈 슬라이드를 넣어요'); addSlide(); return; }
  emojiPop.innerHTML = '';
  const ul = h('ul', { class: 'hz-list' });
  tpls.forEach(t => ul.appendChild(h('li', { onclick: () => { closePops(); addSlide(t.innerHTML); } }, t.dataset.name || '레이아웃')));
  emojiPop.append(h('h4', {}, '레이아웃으로 추가'), ul);
  closePops(); placePop(emojiPop, anchor);
}
function cloneClean(el) { return cleanTree(el.cloneNode(true)).outerHTML; }
function copySel() {
  const els = sel.filter(isBox); if (!els.length) return false;
  clipboard = els.map(cloneClean);
  lastClipText = els.map(el => el.textContent.trim()).join('\n') || '[HTMLzip 요소]';
  toast(`${els.length}개를 복사했어요`);
  return true;
}
function pasteHtmlList(list, offset = 30) {
  const els = [];
  commit(() => list.forEach(html => {
    const el = fromHTML(html); if (!el) return;
    if (el.style) { el.style.left = (num(el.style.left) + offset) + 'px'; el.style.top = (num(el.style.top) + offset) + 'px'; }
    slides[cur].appendChild(el); els.push(el);
  }));
  selectEls(els);
  return els;
}
function pasteSel() { if (!clipboard) return false; const els = pasteHtmlList(clipboard); clipboard = els.map(cloneClean); return true; }
function duplicateSel() { const els = sel.filter(isBox); if (els.length) pasteHtmlList(els.map(cloneClean)); }
function deleteSel() {
  if (innerSel) { const t = innerSel; commit(() => t.remove()); selectEls([]); return; }
  const els = sel.filter(isBox); if (!els.length) return;
  commit(() => els.forEach(el => el.remove())); selectEls([]);
}
function zorder(kind) {
  const els = sel.filter(isBox); if (!els.length) return;
  const s = slides[cur];
  commit(() => {
    const list = (kind === 'front' || kind === 'fwd') ? els.slice().reverse() : els.slice();
    (kind === 'back' ? list.slice().reverse() : list).forEach(el => {
      const bs = boxesOf(s), i = bs.indexOf(el);
      if (kind === 'front') s.appendChild(el);
      else if (kind === 'back') s.insertBefore(el, bs[0]);
      else if (kind === 'fwd' && bs[i + 1]) bs[i + 1].after(el);
      else if (kind === 'bwd' && bs[i - 1]) bs[i - 1].before(el);
    });
  });
}
function alignSel(kind) {
  const els = sel.filter(isBox); if (!els.length) return;
  const rs = els.map(el => Object.assign({ el }, boxRect(el)));
  const bb = els.length === 1 ? { x: 0, y: 0, w: W, h: H } : union(rs);
  commit(() => {
    if (kind === 'dh' || kind === 'dv') {
      if (rs.length < 3) return;
      const k = kind === 'dh' ? ['x', 'w', 'left'] : ['y', 'h', 'top'];
      rs.sort((a, b) => a[k[0]] - b[k[0]]);
      const total = rs.reduce((s, r) => s + r[k[1]], 0), gap = (bb[k[1]] - total) / (rs.length - 1);
      let pos = bb[k[0]];
      rs.forEach(r => { r.el.style[k[2]] = Math.round(pos) + 'px'; pos += r[k[1]] + gap; });
      return;
    }
    rs.forEach(r => {
      let x = r.x, y = r.y;
      if (kind === 'l') x = bb.x; else if (kind === 'c') x = bb.x + bb.w / 2 - r.w / 2; else if (kind === 'r') x = bb.x + bb.w - r.w;
      else if (kind === 't') y = bb.y; else if (kind === 'm') y = bb.y + bb.h / 2 - r.h / 2; else if (kind === 'b') y = bb.y + bb.h - r.h;
      r.el.style.left = Math.round(x) + 'px'; r.el.style.top = Math.round(y) + 'px';
    });
  });
}

/* 슬라이드 관리 */
function addSlide(html) {
  let el;
  commit(() => {
    el = fromHTML(html || '<section class="slide" data-title="새 슬라이드"><h2 style="left:160px;top:140px;width:1600px">새 슬라이드</h2></section>');
    if (!el.matches('section.slide')) { const s = h('section', { class: 'slide', 'data-title': '새 슬라이드' }); s.appendChild(el); el = s; }
    el.dataset.id = newId();
    const s = slides[cur]; if (s) s.after(el); else deck.appendChild(el);
    scan();
  });
  go(slides.indexOf(el), { instant: true }); renderThumbs();
}
function duplicateSlide() {
  const s = slides[cur]; if (!s) return;
  let c;
  commit(() => { c = cleanTree(s.cloneNode(true)); c.dataset.id = newId(); s.after(c); scan(); });
  go(slides.indexOf(c), { instant: true }); renderThumbs(); toast('슬라이드를 복제했어요');
}
function deleteSlide() {
  if (slides.length <= 1) return toast('마지막 남은 슬라이드는 지울 수 없어요');
  const s = slides[cur];
  commit(() => { s.remove(); scan(); cur = clamp(cur, 0, slides.length - 1); });
  go(cur, { force: true, instant: true }); renderThumbs(); toast('슬라이드를 지웠어요 · Ctrl+Z로 되돌리기');
}
function toggleHide() {
  const s = slides[cur]; if (!s) return;
  commit(() => { if (s.hasAttribute('data-hidden')) s.removeAttribute('data-hidden'); else s.setAttribute('data-hidden', ''); });
  renderThumbs(); updateChrome();
  toast(s.hasAttribute('data-hidden') ? '발표할 때 이 슬라이드를 건너뛰어요' : '숨김을 풀었어요');
}
function moveSlideTo(from, to, before) {
  if (from === to || !slides[from] || !slides[to]) return;
  const a = slides[from], b = slides[to];
  commit(() => { if (before) b.before(a); else b.after(a); scan(); cur = slides.indexOf(a); });
  go(slides.indexOf(a), { force: true, instant: true }); renderThumbs();
}
function moveSlide(d) {
  const j = cur + d; if (j < 0 || j >= slides.length) return;
  moveSlideTo(cur, j, d < 0); toast(`슬라이드를 ${d < 0 ? '앞' : '뒤'}으로 옮겼어요`);
}

/* ------------------------------------------------------------------ */
/* 편집: 미리보기                                                      */
/* ------------------------------------------------------------------ */
async function previewSlide() {
  if (!editing) return;
  stopTextEdit(); stopPreview();
  const s = slides[cur], tk = ++previewToken;
  previewing = true; forceMotion = true; root.classList.add('hz-previewing'); selLayer.innerHTML = '';
  cleanupSlide(s); setInitial(s); armInteractions(s); startAmbient(s);
  let end = playAuto(s);
  for (const v of stepsOf(s)) { await wait(end + 450); if (tk !== previewToken) return; end = doStep(s, v); }
  await wait(end + 1100);
  if (tk === previewToken) stopPreview();
}
function stopPreview() {
  if (!previewing) return;
  previewToken++; previewing = false;
  finishAll(); forceMotion = false;
  cleanupSlide(slides[cur]); fxLayer.innerHTML = ''; clearSpot();
  root.classList.remove('hz-previewing'); renderSelBoxes();
}
function previewEl(el, kind) {
  stopPreview();
  forceMotion = true;
  cleanEl(el);
  let end = 0;
  if (kind === 'anim' && el.dataset.anim) {
    if (el.dataset.anim === 'stagger') [...el.children].forEach(c => c.classList.add('hz-pre')); else el.classList.add('hz-pre');
    end = enter(el);
  } else if (kind === 'emphasis' && el.dataset.emphasis) end = emphasize(el);
  else if (kind === 'exit' && el.dataset.exit) end = exitEl(el);
  forceMotion = false;
  setTimeout(() => { if (!el.isConnected || previewing) return; cleanEl(el); fxLayer.innerHTML = ''; clearSpot(); renderSelBoxes(); }, end + 900);
}

/* ------------------------------------------------------------------ */
/* 편집: 도구 막대·속성 패널                                           */
/* ------------------------------------------------------------------ */
Object.assign(SHORT, { 'e-dup': 'Ctrl+D', 'e-del': 'Delete', 'e-undo': 'Ctrl+Z', 'e-redo': 'Ctrl+Shift+Z', 'e-preview': 'R', 'e-save': 'Ctrl+S', 'e-done': 'Esc', 'e-front': 'Ctrl+Shift+]', 'e-back': 'Ctrl+Shift+[' });
function buildEditBar() {
  editBar.innerHTML = '';
  editBar.append(btn('e-text', '텍스트', 'text'), btn('e-rect', '사각형', 'rect'), btn('e-circle', '원', 'circle'), btn('e-arrow', '화살표', 'arrow'),
    btn('e-line', '선', 'line'), btn('e-image', '이미지', 'image'), btn('e-emoji', emojiOff() ? '아이콘' : '이모지·아이콘', 'smile'), sep(),
    btn('e-dup', '복제', 'copy'), btn('e-del', '삭제', 'trash'), sep(), btn('e-front', '맨 앞으로', 'front'), btn('e-back', '맨 뒤로', 'back'), sep(),
    btn('e-undo', '되돌리기', 'undo'), btn('e-redo', '다시 하기', 'redo'), sep(), btn('e-preview', '미리보기', 'play'),
    h('span', { class: 'hz-grow' }), btn('e-save', '저장', 'save'), btn('e-done', '편집 끝', 'done'));
  thumbsTools.innerHTML = '';
  thumbsTools.append(mbtn('plus', '새 슬라이드', () => addSlide()), mbtn('layout', '레이아웃', e => openLayoutMenu(e.currentTarget)),
    mbtn('copy', '복제', duplicateSlide), mbtn('trash', '삭제', deleteSlide), mbtn('eyeoff', '숨기기', toggleHide));
}
let propsTab = 'style';
const F = (label, ...ctrls) => h('div', { class: 'hz-f' }, h('label', {}, label), ...ctrls);
const hint = t => h('p', { class: 'hz-hintx' }, t);
function numIn(val, step = 1, ph = '') { return h('input', { type: 'number', value: val, step, placeholder: ph }); }
function selectIn(options, val) {
  const s = h('select');
  options.forEach(([v, t]) => { const o = h('option', { value: v }, t); if (String(v) === String(val)) o.selected = true; s.appendChild(o); });
  return s;
}
function toHex(c) {
  const m = String(c || '').match(/rgba?\(([^)]+)\)/);
  if (!m) return /^#[0-9a-f]{6}/i.test(c) ? c.slice(0, 7) : null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (p.length > 3 && p[3] === 0) return null;
  return '#' + p.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}
function liveInput(inp, apply) {
  inp.addEventListener('input', () => { if (liveBefore == null) liveBefore = snap(); apply(inp.value); renderSelBoxes(); });
  inp.addEventListener('change', () => { if (liveBefore == null) { liveBefore = snap(); apply(inp.value); } changed(liveBefore); liveBefore = null; renderSelBoxes(); });
}
function renderProps() {
  if (!editing) return;
  propsPanel.innerHTML = '';
  const ts = (innerSel ? [innerSel] : sel).filter(el => el && el.isConnected);
  const tab = ts.length ? propsTab : 'slide';
  const tabs = h('div', { class: 'hz-tabs' });
  [['style', '스타일'], ['motion', '모션'], ['slide', '슬라이드']].forEach(([k, l]) => tabs.appendChild(h('button', {
    type: 'button', class: k === tab ? 'hz-sel' : '',
    onclick: () => { propsTab = k; if (k !== 'slide' && !ts.length) toast('먼저 요소를 클릭해서 선택하세요'); renderProps(); }
  }, l)));
  const body = h('div', { class: 'hz-props-body' });
  if (tab === 'style') buildStyle(body, ts); else if (tab === 'motion') buildMotion(body, ts); else buildSlide(body);
  propsPanel.append(tabs, body);
}
function buildStyle(body, ts) {
  const el = ts[0], cs = getComputedStyle(el), top = !innerSel && ts.every(isBox);
  const each = fn => ts.forEach(fn);
  const tb = (label, on, fn) => h('button', { class: 'hz-mini-btn' + (on ? ' hz-sel' : ''), type: 'button', onclick: fn }, label);
  body.append(h('h5', {}, ts.length > 1 ? `${ts.length}개 선택됨 · 글자` : (innerSel ? '안쪽 요소 · 글자' : '글자')));
  const fs = numIn(Math.round(num(cs.fontSize)));
  liveInput(fs, v => each(t => { t.style.fontSize = v + 'px'; }));
  const fc = h('input', { type: 'color', value: toHex(cs.color) || '#000000' });
  liveInput(fc, v => each(t => { t.style.color = v; }));
  const bold = num(cs.fontWeight) >= 600, italic = cs.fontStyle === 'italic', ta = cs.textAlign;
  body.append(F('크기(px)', fs), F('글자·선 색', fc),
    F('모양', tb('굵게', bold, () => editingText ? doc.execCommand('bold') : commit(() => each(t => { t.style.fontWeight = bold ? '400' : '700'; }))),
      tb('기울임', italic, () => editingText ? doc.execCommand('italic') : commit(() => each(t => { t.style.fontStyle = italic ? 'normal' : 'italic'; })))),
    F('정렬', ...[['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']].map(([v, l]) => tb(l, ta === v || (v === 'left' && ta === 'start'), () => commit(() => each(t => { t.style.textAlign = v; }))))));
  body.append(h('h5', {}, '상자'));
  const bg = h('input', { type: 'color', value: toHex(cs.backgroundColor) || '#ffffff' });
  liveInput(bg, v => each(t => { t.style.backgroundColor = v; }));
  const bw = numIn(Math.round(num(cs.borderTopWidth))), bc = h('input', { type: 'color', value: toHex(cs.borderTopColor) || '#ffffff' });
  const setB = () => each(t => { const w = num(bw.value); t.style.border = w > 0 ? `${w}px solid ${bc.value}` : 'none'; });
  liveInput(bw, setB); liveInput(bc, setB);
  const br = numIn(Math.round(num(cs.borderTopLeftRadius)));
  liveInput(br, v => each(t => { t.style.borderRadius = v + 'px'; }));
  const op = h('input', { type: 'range', min: 0, max: 100, value: Math.round(num(cs.opacity, 1) * 100) });
  liveInput(op, v => each(t => { t.style.opacity = String(v / 100); }));
  const sh = h('input', { type: 'checkbox' }); sh.checked = !!cs.boxShadow && cs.boxShadow !== 'none';
  sh.addEventListener('change', () => commit(() => each(t => { t.style.boxShadow = sh.checked ? '0 24px 60px rgba(0,0,0,.35)' : 'none'; })));
  body.append(F('배경', bg, tb('없음', !toHex(cs.backgroundColor), () => commit(() => each(t => { t.style.background = 'transparent'; })))),
    F('테두리', bw, bc), F('둥글기(px)', br), F('투명도', op), F('그림자', sh));
  if (el.tagName === 'IMG') {
    const alt = h('input', { type: 'text', value: el.getAttribute('alt') || '' });
    alt.addEventListener('change', () => commit(() => el.setAttribute('alt', alt.value)));
    body.append(h('h5', {}, '이미지'), F('대체 텍스트', alt), F('', tb('이미지 바꾸기', false, () => replaceImage(el))));
  }
  if (top && ts.length === 1) {
    const r = boxRect(el);
    const mk = (lab, val, fn) => { const i = numIn(Math.round(val)); liveInput(i, v => fn(num(v))); return F(lab, i); };
    body.append(h('h5', {}, '위치와 크기 (px)'),
      h('div', { class: 'hz-grid2' }, mk('X', r.x, v => { el.style.left = v + 'px'; }), mk('Y', r.y, v => { el.style.top = v + 'px'; }),
        mk('W', r.w, v => { el.style.width = v + 'px'; }), mk('H', r.h, v => { el.style.height = v + 'px'; })),
      mk('회전(°)', num(el.style.rotate), v => { el.style.rotate = v ? v + 'deg' : ''; }));
  }
  if (top) {
    const ab = (ic, k, t) => mbtn(ic, '', () => alignSel(k), t);
    body.append(h('h5', {}, ts.length > 1 ? '정렬 (선택한 요소끼리)' : '정렬 (슬라이드 기준)'),
      h('div', { class: 'hz-row' }, ab('alL', 'l', '왼쪽 맞춤'), ab('alC', 'c', '가운데 맞춤'), ab('alR', 'r', '오른쪽 맞춤'), ab('alT', 't', '위 맞춤'),
        ab('alM', 'm', '세로 가운데'), ab('alB', 'b', '아래 맞춤'), ts.length > 2 ? ab('disH', 'dh', '가로 간격 같게') : null, ts.length > 2 ? ab('disV', 'dv', '세로 간격 같게') : null),
      h('h5', {}, '순서'),
      h('div', { class: 'hz-row' }, mbtn('front', '맨 앞', () => zorder('front')), mbtn('next', '앞으로', () => zorder('fwd')), mbtn('prev', '뒤로', () => zorder('bwd')), mbtn('back', '맨 뒤', () => zorder('back'))));
  }
  body.append(h('div', { class: 'hz-row', style: 'margin-top:14px' }, top ? mbtn('copy', '복제', duplicateSel) : null, mbtn('trash', '삭제', deleteSel)));
}
function setInteract(el, v) {
  commit(() => {
    if (!v) { delete el.dataset.interact; return; }
    el.dataset.interact = v;
    if (v === 'flip' && !$(':scope > .front', el)) {
      if (!el.style.height) el.style.height = el.offsetHeight + 'px';
      const front = h('div', { class: 'front' });
      while (el.firstChild) front.appendChild(el.firstChild);
      el.append(front, h('div', { class: 'back', style: 'display:flex;align-items:center;justify-content:center;padding:32px;border-radius:inherit;background:var(--accent, #f26b3a);color:#fff;text-align:center' }, '뒷면 내용을 입력하세요'));
    }
    if (v === 'quiz' && !$('[data-option]', el)) {
      const opts = $$('li', el).length ? $$('li', el) : [...el.children];
      opts.forEach((o, i) => { o.setAttribute('data-option', ''); if (i === 0) o.setAttribute('data-correct', ''); });
    }
    if (v === 'hotspot' && !$('[data-spot]', el)) el.appendChild(h('span', { 'data-spot': '', 'data-tip': '설명을 입력하세요', style: 'left:50%;top:50%' }));
  });
}
function buildMotion(body, ts) {
  const el = ts[0];
  const opts = list => [['', '없음']].concat(list.map(n => [n, lbl(n)]));
  const setD = (k, v) => commit(() => ts.forEach(t => { if (v === '' || v == null) delete t.dataset[k]; else t.dataset[k] = v; }));
  const pick = (k, list, kind) => {
    const s = selectIn(opts(list), el.dataset[k] || '');
    s.addEventListener('change', () => { setD(k, s.value); if (s.value && kind) previewEl(el, kind); });
    return s;
  };
  const numD = (k, ph) => {
    const i = h('input', { type: 'number', value: el.dataset[k] == null ? '' : el.dataset[k], placeholder: ph, min: 0, step: (k === 'delay' || k === 'duration') ? 50 : 1 });
    i.addEventListener('change', () => setD(k, i.value));
    return i;
  };
  body.append(h('h5', {}, ts.length > 1 ? `${ts.length}개 선택됨 · 등장` : '등장'),
    F('효과', pick('anim', LIB.anim, 'anim')), F('단계', numD('step', '자동')), F('지연(ms)', numD('delay', '0')), F('시간(ms)', numD('duration', '기본')),
    hint('단계에 번호를 넣으면 "다음"을 누를 때 번호 순서대로 나타나요. 비워 두면 슬라이드에 들어올 때 자동으로 나와요.'),
    h('h5', {}, '강조'), F('효과', pick('emphasis', LIB.emphasis, 'emphasis')), F('단계', numD('emphasisStep', '등장 직후')),
    h('h5', {}, '퇴장'), F('효과', pick('exit', LIB.exit, 'exit')), F('단계', numD('exitStep', '')));
  const it = selectIn(opts(LIB.interact), el.dataset.interact || '');
  it.addEventListener('change', () => setInteract(el, it.value));
  body.append(h('h5', {}, '상호작용'), F('종류', it), F('단계', numD('interactStep', remoteOff() ? '누를 때만' : '자동')),
    hint(remoteOff() ? '단계에 번호를 넣으면 그 번째 "다음"에서 저절로 뒤집히거나 열려요(영상은 재생).'
      : '비워 두면 요소가 나타난 다음 "다음"에서 저절로 열려요(리모컨 기본). 번호를 넣으면 그 번째 "다음"에서 열려요.'));
  const t = el.dataset.interact;
  if (t === 'flip') {
    const on = el.classList.contains('hz-flipped');
    body.append(F('편집 면', h('button', { class: 'hz-mini-btn' + (on ? ' hz-sel' : ''), type: 'button', onclick: () => { el.classList.toggle('hz-flipped'); renderProps(); } }, on ? '뒷면 보는 중' : '앞면 보는 중')),
      hint('뒷면 글자를 고치려면 "뒷면 보는 중"으로 바꾼 뒤 더블클릭하세요.'));
  }
  if (t === 'reveal') {
    const i = h('input', { type: 'text', value: el.dataset.coverText || '', placeholder: '클릭해서 확인' });
    i.addEventListener('change', () => commit(() => { if (i.value.trim()) el.dataset.coverText = i.value.trim(); else delete el.dataset.coverText; }));
    body.append(F('가리개 글자', i));
  }
  if (t === 'quiz') body.append(hint('선택지를 Ctrl(⌘)+클릭으로 고른 뒤 "정답"을 체크하세요.'));
  if (t === 'gallery') {
    const i = h('input', { type: 'text', value: el.dataset.label || '', placeholder: '1차시|가상 실험 리허설' });
    i.addEventListener('change', () => commit(() => { if (i.value.trim()) el.dataset.label = i.value.trim(); else delete el.dataset.label; }));
    body.append(F('꼬리표', i), hint(`상자 안 그림·영상 ${galItems(el).length}개를 크게 한 장씩 넘겨 봐요. 슬라이드에 안 보일 그림은 hidden을 붙여 두세요.`));
  }
  if (t === 'hotspot') body.append(F('', mbtn('plus', '점 추가', () => commit(() => el.appendChild(h('span', { 'data-spot': '', 'data-tip': '설명을 입력하세요', style: `left:${Math.round(rand(30, 70))}%;top:${Math.round(rand(30, 70))}%` }))))),
    hint('점을 Ctrl(⌘)+클릭하면 설명과 위치를 바꿀 수 있어요.'));
  const wg = el.dataset.widget ? el : el.closest('[data-widget]');
  if (wg) {
    const wt = wg.dataset.widget;
    const txt = (k, ph) => {
      const i = h('input', { type: 'text', value: wg.dataset[k] || '', placeholder: ph });
      i.addEventListener('change', () => commit(() => { const v = i.value.trim(); if (v) wg.dataset[k] = v; else delete wg.dataset[k]; }));
      return i;
    };
    body.append(h('h5', {}, '수업 위젯 · ' + ({ chapter: '챕터', chat: '채팅', autocomplete: '자동완성', unlock: '잠금 카드', scene: '모션 장면' }[wt] || wt)));
    if (wt === 'chapter') body.append(F('PART 글자', txt('part', 'PART 1')), F('큰 번호', txt('num', '1')), hint('제목과 부제는 더블클릭해서 고쳐요. 슬라이드에 들어오면 색 띠 → 번호·제목 → 도형·색종이 순서로 움직여요.'));
    if (wt === 'chat') body.append(F('머리 글자', txt('title', 'AI 채팅')), hint('말풍선은 더블클릭해서 고치고, Ctrl(⌘)+클릭으로 골라 단계를 정해요. AI 답(data-from="ai")은 ‘입력 중’ 점이 먼저 보여요.'));
    if (wt === 'autocomplete') body.append(F('문장', txt('words', '띄어쓰기로 단어 구분')), F('다른 추천', txt('pool', '그리고 나는 근데')), hint('가운데 추천 단어가 차례로 눌리며 문장이 만들어져요.'));
    if (wt === 'scene') {
      const sc0 = $(':scope > script[type="application/json"]', wg);
      const ta = h('textarea', { rows: '10', spellcheck: 'false', 'aria-label': '장면 자료(JSON)', style: 'width:100%;font:11px/1.45 ui-monospace,Consolas,monospace;resize:vertical' });
      ta.value = sc0 ? sc0.textContent.trim() : '';
      ta.addEventListener('keydown', e => e.stopPropagation());
      ta.addEventListener('change', () => {
        try { JSON.parse(ta.value); } catch (e) { toast('JSON 형식이 맞지 않아요 · 쉼표와 따옴표를 확인하세요', 2800); return; }
        commit(() => {
          let sc = $(':scope > script[type="application/json"]', wg);
          if (!sc) { sc = h('script', { type: 'application/json' }); wg.insertBefore(sc, wg.firstChild); }
          sc.textContent = '\n' + ta.value.trim() + '\n';
        });
      });
      body.append(F('장면 자료', ta), F('둘째 칸의 단계', txt('sceneStep', '1')),
        hint('자료(JSON)를 고친 뒤 칸 밖을 누르면 반영돼요. steps의 첫 칸은 들어올 때, 다음 칸부터는 ‘다음’을 누를 때마다 나와요. 종류와 자료 틀은 파일 맨 위 안내의 [모션 장면]에 있어요.'));
    }
    if (wt === 'unlock') {
      const card = innerSel && innerSel.closest('[data-card]');
      if (card && wg.contains(card)) {
        const cb = h('input', { type: 'checkbox' }); cb.checked = card.hasAttribute('data-open');
        cb.addEventListener('change', () => commit(() => { if (cb.checked) card.setAttribute('data-open', ''); else card.removeAttribute('data-open'); }));
        body.append(F('처음부터 열림', cb));
      }
      body.append(hint('카드를 Ctrl(⌘)+클릭해서 고른 뒤 단계를 넣으면 그 단계에 카드가 열려요. 단계가 없으면 잠긴 채로 있어요.'));
    }
  }
  if (innerSel && innerSel.hasAttribute('data-option')) {
    const cb = h('input', { type: 'checkbox' }); cb.checked = innerSel.hasAttribute('data-correct');
    const o = innerSel;
    cb.addEventListener('change', () => commit(() => { if (cb.checked) o.setAttribute('data-correct', ''); else o.removeAttribute('data-correct'); }));
    body.append(F('정답', cb));
  }
  if (innerSel && innerSel.hasAttribute('data-spot')) {
    const o = innerSel;
    const tip = h('input', { type: 'text', value: o.dataset.tip || '' });
    tip.addEventListener('change', () => commit(() => { o.dataset.tip = tip.value; }));
    const px = numIn(Math.round(num(o.style.left, 50))), py = numIn(Math.round(num(o.style.top, 50)));
    liveInput(px, v => { o.style.left = v + '%'; }); liveInput(py, v => { o.style.top = v + '%'; });
    body.append(h('h5', {}, '핫스팟 점'), F('설명', tip), F('가로(%)', px), F('세로(%)', py));
  }
  const am = selectIn(opts(['float', 'sparkle']), el.dataset.ambient || '');
  am.addEventListener('change', () => setD('ambient', am.value));
  const mo = h('input', { type: 'text', value: el.dataset.morph || '', placeholder: '예: logo' });
  mo.addEventListener('change', () => setD('morph', mo.value.trim()));
  body.append(h('h5', {}, '기타'), F('배경 움직임', am), F('모프 이름', mo),
    hint('모프: 옆 슬라이드에 같은 이름의 요소가 있으면 위치·크기·색이 이어서 변해요 (슬라이드 전환을 ‘모프’로).'),
    h('div', { class: 'hz-row', style: 'margin-top:10px' },
      mbtn('play', '이 요소', () => previewEl(el, el.dataset.anim ? 'anim' : el.dataset.emphasis ? 'emphasis' : 'exit')),
      mbtn('play', '슬라이드 전체 (R)', previewSlide)));
}
function buildSlide(body) {
  const s = slides[cur]; if (!s) return;
  const setA = (k, v) => commit(() => { if (v === '' || v == null) delete s.dataset[k]; else s.dataset[k] = v; });
  const title = h('input', { type: 'text', value: s.dataset.title || '' });
  title.addEventListener('change', () => { setA('title', title.value.trim()); renderThumbs(); });
  const tr = selectIn([['', '덱 기본값']].concat(LIB.transition.map(n => [n, lbl(n)])), s.dataset.transition || '');
  tr.addEventListener('change', () => setA('transition', tr.value));
  const am = selectIn([['', '없음']].concat(['drift', 'gradient', 'particles'].map(n => [n, lbl(n)])), s.dataset.ambient || '');
  am.addEventListener('change', () => setA('ambient', am.value));
  const ce = selectIn([['', '없음']].concat(LIB.celebrate.map(n => [n, lbl(n)])), s.dataset.celebrate || '');
  ce.addEventListener('change', () => setA('celebrate', ce.value));
  const bg = h('input', { type: 'color', value: toHex(getComputedStyle(s).backgroundColor) || '#ffffff' });
  liveInput(bg, v => { s.style.background = v; });
  const hid = h('input', { type: 'checkbox' }); hid.checked = s.hasAttribute('data-hidden');
  hid.addEventListener('change', () => { commit(() => { if (hid.checked) s.setAttribute('data-hidden', ''); else s.removeAttribute('data-hidden'); }); renderThumbs(); updateChrome(); });
  const n0 = $(':scope > .notes', s);
  const nt = h('textarea', { placeholder: '발표자 노트 (발표 화면에는 보이지 않아요)' }); nt.value = n0 ? n0.textContent.trim() : '';
  nt.addEventListener('change', () => commit(() => {
    let n = $(':scope > .notes', s); const v = nt.value.trim();
    if (!v) { if (n) n.remove(); return; }
    if (!n) { n = h('aside', { class: 'notes' }); s.appendChild(n); }
    n.textContent = v;
  }));
  const dtr = selectIn(LIB.transition.map(n => [n, lbl(n)]), deck.dataset.transition || 'fade');
  dtr.addEventListener('change', () => { deck.dataset.transition = dtr.value; markDirty(); });
  body.append(h('h5', {}, `이 슬라이드 (${cur + 1} / ${slides.length})`), F('제목', title), F('전환', tr), F('배경 움직임', am), F('축하 효과', ce),
    F('배경', bg,
      mbtn('image', '', () => pickImage(async f => { try { const url = await readImage(f); commit(() => { s.style.background = `center / cover no-repeat url("${url}")`; }); } catch (e) { toast('이미지를 읽지 못했어요'); } }), '배경 이미지'),
      mbtn('reset', '', () => commit(() => { s.style.removeProperty('background'); s.style.removeProperty('background-color'); }), '디자인 기본값으로')),
    F('숨기기', hid), h('h5', {}, '발표자 노트'), nt,
    h('h5', {}, '덱 전체'), F('기본 전환', dtr),
    h('h5', {}, '슬라이드 관리'),
    h('div', { class: 'hz-row' }, mbtn('plus', '새 슬라이드', () => addSlide()), mbtn('layout', '레이아웃', e => openLayoutMenu(e.currentTarget)), mbtn('copy', '복제', duplicateSlide), mbtn('trash', '삭제', deleteSlide)),
    hint('요소를 누르면 스타일·모션 탭이 열려요. 왼쪽 썸네일(손잡이)을 끌어서 순서를 바꿀 수 있어요 (Alt+↑/↓).'));
}

/* 편집 모드 켜고 끄기 */
function toggleEdit(on = !editing) {
  if (on === editing) return;
  if (on) {
    finishAll(); clearSpot(); closeZoom(); hideTips(); fxLayer.innerHTML = ''; closePops();
    if (boardMode) setBoard(false);
    if (root.classList.contains('hz-full')) toggleFull(false);
    setTool('hand');
    slides.forEach(cleanupSlide);
    editing = true;
    root.classList.add('hz-editing');
    openDrawer('slides');
    slides.forEach(s => s.classList.remove('hz-active', 'hz-leaving', 'hz-top'));
    if (slides[cur]) slides[cur].classList.add('hz-active');
    buildEditBar(); selectEls([]); renderThumbs(); layout(); renderInk(); updateChrome();
    toast(matchMedia('(hover: none)').matches ? '편집 모드 · 탭: 선택 · 두 번 탭: 글자 고치기 · 끝낼 때는 ‘편집 끝’' : '편집 모드 · 클릭: 선택 · 더블클릭: 글자 고치기 · Esc: 끝내기', 2800);
  } else {
    stopTextEdit(); stopPreview(); selectEls([]);
    editing = false;
    root.classList.remove('hz-editing');
    closeDrawer(true);
    selLayer.innerHTML = ''; propsPanel.innerHTML = '';
    scan(); layout();
    go(cur, { force: true, final: true, instant: true });
    runCheck();
    if (dirty) toast('편집 내용은 브라우저에 임시 저장됐어요 · 파일로 남기려면 Ctrl+S', 3000);
  }
}

/* ------------------------------------------------------------------ */
/* 점검                                                                */
/* ------------------------------------------------------------------ */
let checkIssues = [];
function runCheck() {
  const issues = [], dominant = [];
  // 모션 도중 상태에 흔들리지 않도록, 깨끗한 복제본을 화면 밖에서 잰다
  const meas = h('div', { class: 'hz-mini', style: 'position:fixed;left:-40000px;top:0;visibility:hidden' });
  ui.appendChild(meas);
  slides.forEach((s, i) => {
    meas.innerHTML = '';
    const c = inertClone(s);
    meas.appendChild(c);
    decorateIn(c);
    const boxes = boxesOf(s), cboxes = boxesOf(c);
    if (!s.dataset.title) issues.push({ i, msg: '제목(data-title)이 없어요' });
    if (!boxes.length) issues.push({ i, msg: '빈 슬라이드예요' });
    cboxes.forEach((b, k) => {
      const orig = boxes[k] || null;
      if (b.hasAttribute('data-check-ignore')) return;
      // SVG 상자는 offset 값이 없으니, 화면 밖 복사본 슬라이드를 기준으로 잰다 (복사본은 확대·축소하지 않음)
      let r;
      if (b instanceof HTMLElement) r = boxRect(b);
      else { const a = b.getBoundingClientRect(), o = c.getBoundingClientRect(); r = { x: a.left - o.left, y: a.top - o.top, w: a.width, h: a.height }; }
      if (r.x < -2 || r.y < -2 || r.x + r.w > W + 2 || r.y + r.h > H + 2) issues.push({ i, el: orig, msg: '요소가 무대 밖으로 벗어났어요' });
      // 줄 간격이 좁으면 글자 모양이 줄 상자보다 조금 삐져나온다: 글자 크기의 30%까지는 넘침으로 세지 않는다.
      // 높이를 정하지 않은 상자는 내용에 맞춰 늘어나므로 세로 넘침을 보지 않는다.
      if (b instanceof HTMLElement && !/^(IMG|svg|VIDEO)$/i.test(b.tagName)) {
        const tol = Math.max(3, num(getComputedStyle(b).fontSize, 16) * 0.3);
        const tall = !!(b.style.height || b.style.maxHeight) && b.scrollHeight > b.clientHeight + tol;
        if (tall || b.scrollWidth > b.clientWidth + 3) issues.push({ i, el: orig, msg: '글자가 상자 밖으로 넘쳐요' });
      }
    });
    // 태블릿에서 손가락으로 누르기 어려운 작은 상호작용 요소 (무대 기준 90px)
    $$('[data-option], [data-interact="flip"], [data-interact="reveal"], [data-interact="zoom"]', c).forEach(el => {
      if (el.closest('[data-check-ignore]')) return;
      if (el.offsetHeight < 90 || el.offsetWidth < 90) {
        const path = []; let n = el; while (n && n !== c) { path.unshift([...n.parentElement.children].indexOf(n)); n = n.parentElement; }
        let o = s; path.forEach(k => { o = o && o.children[k]; });
        issues.push({ i, el: o || null, msg: `누르는 요소가 작아요 (${el.offsetWidth}×${el.offsetHeight}px, 태블릿에서는 90px 이상 권장)` });
      }
    });
    $$('img', s).forEach(img => {
      if (!img.hasAttribute('alt')) issues.push({ i, el: img, msg: '이미지에 대체 텍스트(alt)가 없어요' });
      if (isPhSrc(img.getAttribute('src'))) issues.push({ i, el: img, msg: `아직 넣지 않은 그림: ${img.dataset.placeholder || img.getAttribute('data-hz-src') || ''}`, ph: true });
      else if (img.complete && img.naturalWidth === 0) issues.push({ i, el: img, msg: '이미지가 깨졌어요' });
    });
    const bad = (attr, list) => [s, ...$$(`[${attr}]`, s)].forEach(el => {
      const v = el.getAttribute(attr);
      if (v && !list.includes(v)) issues.push({ i, el: el === s ? null : el, msg: `알 수 없는 모션 이름: ${attr}="${v}"` });
    });
    bad('data-anim', LIB.anim); bad('data-emphasis', LIB.emphasis); bad('data-exit', LIB.exit); bad('data-interact', LIB.interact);
    bad('data-celebrate', LIB.celebrate); bad('data-ambient', LIB.ambient); bad('data-transition', LIB.transition); bad('data-widget', LIB.widget);
    const groups = {};
    motionEls(s).forEach(el => {
      if (!isEntrance(el) || staggerChildAuto(el)) return;
      const key = hasStep(el) ? 's' + stepVal(el.dataset.step) : 'auto';
      (groups[key] = groups[key] || []).push(num(el.dataset.delay));
    });
    for (const k in groups) {
      const d = groups[k];
      const maxc = Math.max(...d.map(v => d.filter(w => Math.abs(w - v) < 150).length));
      if (maxc > 2) issues.push({ i, msg: `한 번에 움직이기 시작하는 요소가 ${maxc}개예요 (2개 이하 권장, data-delay로 나누세요)` });
    }
    const cnt = {};
    // 제목(h1, h2)은 덱 전체에서 같은 효과를 이어 써도 되므로 연속 규칙에서 뺀다 (§4.4)
    motionEls(s).forEach(el => { if (el.dataset.anim && !el.closest('h1, h2')) cnt[el.dataset.anim] = (cnt[el.dataset.anim] || 0) + 1; });
    let dom = null, best = 0; for (const k in cnt) if (cnt[k] > best) { best = cnt[k]; dom = k; }
    dominant.push(dom);
  });
  meas.remove();
  let run = 1;
  for (let i = 1; i < dominant.length; i++) {
    if (dominant[i] && dominant[i] === dominant[i - 1]) { run++; if (run === 4) issues.push({ i, msg: `같은 등장 효과(${dominant[i]})가 4장 연속이에요 (제목 제외)` }); }
    else run = 1;
  }
  issues.sort((a, b) => a.i - b.i);
  checkIssues = issues; checkCount = issues.length;
  updateChrome();
  return issues;
}
const runCheckSoon = debounce(runCheck, 700);
function openCheck() {
  runCheck();
  const body = [];
  if (!checkIssues.length) body.push(h('p', {}, '문제가 없어요.'));
  else {
    const ul = h('ul', { class: 'hz-list' });
    checkIssues.forEach(it => ul.appendChild(h('li', {
      onclick: () => {
        closeModal();
        go(it.i, { dir: it.i >= cur ? 1 : -1, final: true, instant: true });
        if (it.el) setTimeout(() => {
          if (editing && isBox(it.el)) selectEls([it.el]);
          it.el.classList.add('hz-flash'); setTimeout(() => it.el.classList.remove('hz-flash'), 1500);
        }, 120);
      }
    }, h('span', { class: 'hz-n' }, String(it.i + 1).padStart(2, '0')), h('span', {}, it.msg))));
    body.push(h('p', {}, `${checkIssues.length}건을 찾았어요. 누르면 해당 슬라이드로 이동해요.`), ul);
  }
  body.push(h('p', { style: 'font-size:12px;color:var(--hz-sub);margin-top:14px' }, '일부러 무대 밖에 둔 장식처럼 의도한 예외는 요소에 data-check-ignore를 붙이면 점검에서 빠져요.'));
  openModal('점검', body, [h('button', { class: 'hz-b hz-primary', type: 'button', onclick: () => closeModal() }, '닫기')]);
}

/* ------------------------------------------------------------------ */
/* 명령·입력                                                           */
/* ------------------------------------------------------------------ */
const CMD = {
  prev, next,
  hand: () => setTool('hand'), pen: () => setTool('pen'), hl: () => setTool('hl'), laser: () => setTool('laser'),
  eraser: () => (tool === 'eraser' ? toggleEraserMode() : setTool('eraser')),
  color: b => { if (colorPop.classList.contains('hz-show')) return closePops(); closePops(); renderColorPop(); placePop(colorPop, b); },
  undo: () => (editing ? editUndo() : inkUndoAct()), redo: () => (editing ? editRedo() : inkRedoAct()),
  clear: clearSurface, clearAll: clearAllInk, board: () => setBoard(!boardMode), view: toggleView, check: openCheck, edit: () => toggleEdit(),
  timer: toggleTimer, celebrate: () => celebrate('confetti', true), covers: toggleCovers, toc: openToc, full: () => toggleFull(), settings: openSettings, help: openHelp,
  pick: openPicker, blank: () => setBlank('black'), pwin: openPW, sound: toggleSound, photos: () => openPhotos(),
  menu: () => (drawerOpen() ? closeDrawer() : openDrawer('menu')), closeMenu: () => closeDrawer(),
  fold: () => setCaseFolded(true), unfold: () => setCaseFolded(false),
  'e-text': () => insertBox(SHAPES.text, true), 'e-rect': () => insertBox(SHAPES.rect), 'e-circle': () => insertBox(SHAPES.circle),
  'e-arrow': () => insertBox(SHAPES.arrow), 'e-line': () => insertBox(SHAPES.line), 'e-image': () => pickImage(f => insertImageFile(f)),
  'e-emoji': b => openEmoji(b), 'e-dup': duplicateSel, 'e-del': deleteSel, 'e-front': () => zorder('front'), 'e-back': () => zorder('back'),
  'e-undo': editUndo, 'e-redo': editRedo, 'e-preview': previewSlide, 'e-save': save, 'e-done': () => toggleEdit(false)
};
function runCmd(b) {
  const f = CMD[b.dataset.cmd];
  if (!f) return false;
  if (b.classList.contains('hz-tile') && !editing) closeDrawer(); // 타일을 고르면 서랍은 닫는다
  f(b);
  return true;
}
ui.addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('[data-cmd]');
  if (!b || !ui.contains(b) || !CMD[b.dataset.cmd]) return;
  e.stopPropagation();
  if (tapDone && tapDone.b === b && Date.now() - tapDone.t < 800) { tapDone = null; return; } // 손을 뗄 때 이미 실행함
  runCmd(b);
});
/* 터치·펜으로 버튼을 누르면 click을 기다리지 않고 손을 떼는 순간 실행한다.
   (손가락으로 민 직후의 탭은 브라우저가 click을 보내지 않는 경우가 있다) */
let tapBtn = null, tapDone = null;
ui.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') { tapBtn = null; return; }
  const b = e.target instanceof Element && e.target.closest('[data-cmd]');
  tapBtn = b && ui.contains(b) && CMD[b.dataset.cmd] ? { b, x: e.clientX, y: e.clientY, id: e.pointerId } : null;
}, true);
ui.addEventListener('pointerup', e => {
  const t = tapBtn; tapBtn = null;
  if (!t || e.pointerId !== t.id || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 14) return;
  const b = e.target instanceof Element && e.target.closest('[data-cmd]');
  if (b !== t.b) return;
  tapDone = { b, t: Date.now() };
  runCmd(b);
}, true);
/* 서랍 밖을 누르면 서랍만 닫고, 슬라이드는 넘기지 않는다 */
window.addEventListener('pointerdown', e => {
  if (!drawerOpen() || editing || !(e.target instanceof Element)) return;
  if (e.target.closest('.hz-drawer,.hz-menu-btn,.hz-modal-wrap,.hz-pop,.hz-case,.hz-case-mini,.hz-timer,.hz-boardbar')) return;
  closeDrawer(); suppressClick = true;
  e.stopPropagation(); e.preventDefault();
}, true);
doc.addEventListener('pointerdown', e => {
  if (!(e.target instanceof Element) || e.target.closest('.hz-pop,[data-cmd="color"],[data-cmd="e-emoji"],.hz-thumbs-tools')) return;
  closePops();
}, true);

/* 발표 중 클릭·스와이프 */
let down = null;
deck.addEventListener('pointerdown', e => {
  if (editing) return editPointerDown(e);
  if (tool !== 'hand' || boardMode) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  down = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId, target: e.target, type: e.pointerType };
});
window.addEventListener('pointerup', e => {
  if (suppressClick) { suppressClick = false; down = null; return; }
  if (!down || e.pointerId !== down.id) return;
  const d = down; down = null;
  if (modalOpen()) return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y;
  if (d.type !== 'mouse' && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.3) { if (dx < 0) next(); else prev(); return; }
  if (Math.hypot(dx, dy) < 10 && Date.now() - d.t < 700) {
    // 화면 왼쪽을 누르면 이전 (§3.1, [선택]): main에 data-tap-prev가 있을 때만
    const back = deck.hasAttribute('data-tap-prev') && deck.dataset.tapPrev !== 'off' && e.clientX < innerWidth * 0.18;
    if (gal) { if (back) prev(); else next(); return; }
    if (handleInteract(d.target)) return;
    if (back) prev(); else next();
  }
});
window.addEventListener('pointerup', e => {
  const t = editTap; editTap = null;
  if (!editing || previewing || !t || e.pointerId !== t.id) return;
  if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 12 || Date.now() - t.t > 450) { lastEditTap = null; return; }
  const l = lastEditTap;
  if (l && l.box === t.box && Date.now() - l.t < 450 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 40) {
    lastEditTap = null;
    if (t.box.tagName === 'IMG') replaceImage(t.box); else startTextEdit(t.box, e);
    return;
  }
  lastEditTap = { box: t.box, x: e.clientX, y: e.clientY, t: Date.now() };
});
deck.addEventListener('dblclick', e => {
  if (!editing || previewing) return;
  const box = boxOf(e.target); if (!box) return;
  e.preventDefault();
  if (editingText === box) return; // 두 번 탭으로 이미 시작함
  if (box.tagName === 'IMG') { replaceImage(box); return; }
  startTextEdit(box, e);
});

/* 붙여넣기·복사·끌어다 놓기 */
doc.addEventListener('copy', e => {
  if (!editing || editingText || isTyping(e.target) || !sel.length) return;
  if (!copySel()) return;
  e.preventDefault();
  try { e.clipboardData.setData('text/plain', lastClipText); e.clipboardData.setData('text/html', `<div data-htmlzip-clip="1">${clipboard.join('')}</div>`); } catch (err) { /* 무시 */ }
});
doc.addEventListener('paste', e => {
  if (!editing) return;
  const cd = e.clipboardData;
  const items = cd ? [...cd.items] : [];
  const img = items.find(it => it.kind === 'file' && it.type.startsWith('image/'));
  if (img) { e.preventDefault(); pasteHandled = true; if (editingText) stopTextEdit(); insertImageFile(img.getAsFile()); return; }
  if (editingText) { e.preventDefault(); doc.execCommand('insertText', false, cd ? cd.getData('text/plain') : ''); return; }
  if (isTyping(e.target)) return;
  e.preventDefault(); pasteHandled = true;
  const html = cd ? cd.getData('text/html') : '';
  if (html && html.includes('data-htmlzip-clip')) {
    const t = doc.createElement('template'); t.innerHTML = html;
    const wrap = t.content.querySelector('[data-htmlzip-clip]');
    if (wrap && wrap.children.length) { pasteHtmlList([...wrap.children].map(c => c.outerHTML)); return; }
  }
  const text = cd ? cd.getData('text/plain') : '';
  if (clipboard && (!text || text === lastClipText)) { pasteSel(); return; }
  if (text && text.trim()) {
    const el = h('div', {}, text.trim());
    el.style.cssText = 'left:460px;top:440px;width:1000px;font-size:40px';
    commit(() => slides[cur].appendChild(el)); selectEls([el]);
  }
});
const hasFiles = e => !!(e.dataTransfer && [...e.dataTransfer.types].includes('Files'));
window.addEventListener('dragover', e => { if (hasFiles(e) && (editing || modalOpen() || phSlots().length)) e.preventDefault(); });
window.addEventListener('drop', e => {
  if (!e.dataTransfer || !e.dataTransfer.files.length) return;
  // 편집이 아닐 때 사진을 화면에 놓으면 그림 넣기 창으로 안내한다 (브라우저가 사진을 열지 않게)
  if (!editing) {
    if (!modalOpen() && !phSlots().length) return;
    e.preventDefault();
    if (!modalOpen()) openPhotos();
    toast('사진을 넣을 칸 위에 놓아 주세요', 2000);
    return;
  }
  e.preventDefault();
  const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
  if (f) insertImageFile(f, toStage(e));
});

/* 키보드 */
let numBuf = '', numT = 0;
const isTyping = t => t instanceof Element && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
function editKey(e) {
  const k = e.key, c = e.code, mod = e.ctrlKey || e.metaKey;
  if (previewing) { stopPreview(); if (k === 'Escape') { e.preventDefault(); return; } }
  if (k === 'Escape') { e.preventDefault(); if (sel.length || innerSel) selectEls([]); else toggleEdit(false); return; }
  if (mod && c === 'KeyZ') { e.preventDefault(); if (e.shiftKey) editRedo(); else editUndo(); return; }
  if (mod && c === 'KeyY') { e.preventDefault(); editRedo(); return; }
  if (mod && c === 'KeyC') { copySel(); return; }
  if (mod && c === 'KeyV') { pasteHandled = false; setTimeout(() => { if (!pasteHandled) pasteSel(); }, 80); return; }
  if (mod && c === 'KeyD') { e.preventDefault(); duplicateSel(); return; }
  if (mod && (c === 'BracketRight' || c === 'BracketLeft')) { e.preventDefault(); zorder(c === 'BracketRight' ? (e.shiftKey ? 'front' : 'fwd') : (e.shiftKey ? 'back' : 'bwd')); return; }
  if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); moveSlide(k === 'ArrowUp' ? -1 : 1); return; }
  if (mod) return;
  if (k === 'Delete' || k === 'Backspace') { if (sel.length || innerSel) { e.preventDefault(); deleteSel(); } return; }
  if (k === 'Tab') { e.preventDefault(); cycleSel(e.shiftKey ? -1 : 1); return; }
  if (k.startsWith('Arrow')) {
    e.preventDefault();
    const st = e.shiftKey ? 10 : 1;
    if (sel.filter(isBox).length) nudge(k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0);
    else if (k === 'ArrowRight' || k === 'ArrowDown') next(); else prev();
    return;
  }
  if (k === 'PageDown') { e.preventDefault(); next(); return; }
  if (k === 'PageUp') { e.preventDefault(); prev(); return; }
  if (k === 'Enter' && sel.length === 1) { e.preventDefault(); startTextEdit(sel[0]); return; }
  if (c === 'KeyR' && !e.shiftKey) { e.preventDefault(); previewSlide(); return; }
  if (c === 'KeyE' && e.shiftKey) { e.preventDefault(); toggleEdit(false); return; }
  if (k === '?') { e.preventDefault(); openHelp(); }
}
window.addEventListener('keydown', e => {
  if (IS_PW) return;
  const k = e.key, c = e.code, mod = e.ctrlKey || e.metaKey;
  if (mod && c === 'KeyS') { e.preventDefault(); save(); return; }
  if (isTyping(e.target)) {
    if (k === 'Escape') { e.preventDefault(); if (editingText) stopTextEdit(); else e.target.blur(); }
    return;
  }
  if (modalOpen()) {
    if (k === 'Escape') { e.preventDefault(); closeModal(false); }
    else if (PK.ui && !mod && (k === ' ' || k === 'Spacebar' || k === 'Enter')) { e.preventDefault(); pkSpin(); }
    return;
  }
  // 영상을 조작하는 동안에는 Space를 영상에 양보한다 (§6.3)
  if ((k === ' ' || k === 'Spacebar') && e.target instanceof HTMLMediaElement) return;
  if (k === 'Escape' && (colorPop.classList.contains('hz-show') || emojiPop.classList.contains('hz-show'))) { closePops(); return; }
  if (k === 'Escape' && drawerOpen() && !editing) { e.preventDefault(); closeDrawer(); return; }
  if (editing) { editKey(e); return; }
  if (e.isComposing) return;
  if (mod && c === 'KeyZ') { e.preventDefault(); if (e.shiftKey) inkRedoAct(); else inkUndoAct(); return; }
  if (mod && c === 'KeyY') { e.preventDefault(); inkRedoAct(); return; }
  if (mod || e.altKey) return;
  if (/^[0-9]$/.test(k)) {
    numBuf += k; toast(`${numBuf}번 슬라이드로 가려면 Enter`, 1800);
    clearTimeout(numT); numT = setTimeout(() => { numBuf = ''; }, 2500);
    return;
  }
  let handled = true;
  switch (k) {
    case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'Spacebar': next(); break;
    case 'ArrowLeft': case 'ArrowUp': case 'PageUp': prev(); break;
    case 'Home': { const v = visible(); if (v.length) go(slides.indexOf(v[0]), { dir: -1 }); break; }
    case 'End': { const v = visible(); if (v.length) go(slides.indexOf(v[v.length - 1]), { dir: 1, final: true }); break; }
    case 'Enter': if (numBuf) { goVisible(parseInt(numBuf, 10)); numBuf = ''; } else next(); break;
    case 'Escape':
      if (blankMode) setBlank(null);
      else if (zoomed) closeZoom();
      else if (gal) galClose();
      else if (root.classList.contains('hz-full') && !realFS) toggleFull(false);
      else setTool('hand');
      break;
    case '?': openHelp(); break;
    case '.': setBlank('black'); break;
    case ',': setBlank('white'); break;
    default: handled = false;
  }
  if (!handled) {
    handled = true;
    switch (c) {
      case 'KeyV': setTool('hand'); break;
      case 'KeyP': setTool('pen'); break;
      case 'KeyH': setTool('hl'); break;
      case 'KeyE': if (e.shiftKey) toggleEdit(true); else CMD.eraser(); break;
      case 'KeyL': setTool('laser'); break;
      case 'KeyC': cycleColor(); break;
      case 'KeyX': if (e.shiftKey) clearAllInk(); else clearSurface(); break;
      case 'KeyB': setBoard(!boardMode); break;
      case 'KeyT': toggleTimer(); break;
      case 'KeyF': toggleFull(); break;
      case 'KeyO': openToc(); break;
      case 'KeyG': celebrate('confetti', true); break;
      case 'KeyA': toggleCovers(); break;
      case 'KeyR': openPicker(); break;
      case 'KeyS': openPW(); break;
      case 'KeyM': toggleSound(); break;
      case 'KeyI': openPhotos(); break;
      case 'Period': if (e.shiftKey) handled = false; else setBlank('black'); break;
      case 'Comma': if (e.shiftKey) handled = false; else setBlank('white'); break;
      case 'Slash': if (e.shiftKey) openHelp(); else handled = false; break;
      default: handled = false;
    }
  }
  if (handled) e.preventDefault();
});

/* ------------------------------------------------------------------ */
/* 시작                                                                */
/* ------------------------------------------------------------------ */
scan();
slides.forEach(decorateIn); // 인쇄·썸네일에도 위젯 겉모양이 보이도록 모든 슬라이드를 미리 꾸민다
if (IS_PW) bootPW();
else {
  applyStrength(); applyTheme(); applyCase(); applyNav();
  root.classList.toggle('hz-presenter', S.view === 'presenter');
  setTool('hand'); renderBoardBar(); buildTimer(); renderColorPop(); buildEditBar();
  layout();
  // 들어올 때 재생하는 영상(autoplay)은 그 슬라이드에서만 돈다
  $$('#deck video').filter(isAutoVideo).forEach(v => { try { v.pause(); } catch (e) { /* 무시 */ } });
  {
    const hh = readHash();
    let first = hh ? clamp(hh.n - 1, 0, slides.length - 1) : 0;
    if (slides[first] && slides[first].hasAttribute('data-hidden')) { const v = visible(); first = v.length ? slides.indexOf(v[0]) : 0; }
    cur = first;
    if (slides.length) { go(first, { force: true, dir: 1, instant: true }); if (hh && hh.n - 1 === first) hashSteps(hh.k); }
  }
  window.addEventListener('resize', layout);
  window.addEventListener('hashchange', () => {
    const hh = readHash(); if (!hh || !slides[hh.n - 1] || editing) return;
    if (hh.n - 1 !== cur) go(hh.n - 1, { instant: true, dir: 1 });
    else if (hh.k == null || (hh.k === 'max' ? steps.length : +hh.k) === stepIdx) return;
    else go(cur, { force: true, instant: true, dir: 1 });
    hashSteps(hh.k);
  });
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', () => { if (pwOpen()) { try { PW.win.postMessage({ hz: 'state-bye', deckId: DECK_ID }, '*'); } catch (e) { /* 무시 */ } } });
  if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(() => { layout(); runCheckSoon(); });
  window.addEventListener('load', runCheckSoon);
  setTimeout(showPhBar, 1200);
  runCheckSoon();
  {
    const draft = store.get('draft', null);
    if (draft && draft.html && draft.html !== cleanDeckHTML()) {
      setTimeout(async () => {
        const when = draft.at ? new Date(draft.at).toLocaleString('ko-KR') : '이전';
        const ok = await ask('저장하지 않은 편집 내용이 있어요', `${when}에 편집하던 내용이 이 브라우저에 남아 있어요. 복구할까요?`, '복구', false, '버리기');
        if (ok) { restoreDeck(draft.html); dirty = true; toast('편집 내용을 복구했어요 · Ctrl+S로 파일에 저장하세요', 2800); }
        else store.del('draft');
      }, 400);
    }
  }
}

/* 확인·테스트용 공개 API */
window.HTMLzip = {
  version: VERSION, go: (n, o) => go(n, o), next, prev, save, serialize, check: runCheck, setTool, toggleEdit, toggleFull, replay,
  picker: openPicker, pick: pkSpin, blank: setBlank, presenterWindow: openPW, sound: toggleSound, presenter: IS_PW, photos: openPhotos,
  state: () => ({ cur, stepIdx, steps: steps.length, slides: slides.length, editing, tool, boardMode, full: root.classList.contains('hz-full'), dirty, scale,
    blank: blankMode, sound: S.sound !== false, picking: !!PK.ui, pwOpen: pwOpen() })
};
})();
