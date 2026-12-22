// Gestionado · Firmas de correo: editor de firmas que corre por completo en el navegador.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* ==========================================================================
   1. UTILIDADES
   ========================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 9);
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const toNum = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const clone = o => JSON.parse(JSON.stringify(o));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const fmtInt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/* --- Escape de HTML: todo texto del usuario pasa por acá antes de llegar al DOM --- */
const ESC_MAP = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC_MAP[c]);
const escBr = s => esc(s).replace(/\r?\n/g, '<br>');
const escSep = s => esc(s).replace(/ {2}/g, ' &nbsp;');

/* --- Creación de nodos --- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;            // solo cadenas internas (iconos)
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (typeof v !== 'string' && k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return put(el, kids);
}

/* Agrega hijos aplanando listas y omitiendo nulos */
function put(el, ...kids) {
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}

/* --- Color --- */
function normHex(c) {
  if (typeof c !== 'string') return '';
  const m = c.trim().toLowerCase().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/.test(m)) return '#' + m[0] + m[0] + m[1] + m[1] + m[2] + m[2];
  if (/^[0-9a-f]{6}$/.test(m)) return '#' + m;
  return '';
}
const hexRgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgbHex = (r, g, b) => '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
function lum(hex) {
  const [r, g, b] = hexRgb(hex).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
  return .2126 * r + .7152 * g + .0722 * b;
}
const contrast = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); };
const readable = bg => lum(bg) > .42 ? '#111111' : '#ffffff';
function rgbHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let hh = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  }
  return [hh, s, l];
}
function hslRgb(hh, s, l) {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(hh + 1 / 3) * 255, f(hh) * 255, f(hh - 1 / 3) * 255];
}

/* --- Enlaces: solo se aceptan http(s), mailto y tel --- */
function safeUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^(mailto:|tel:)/i.test(u)) return u.replace(/[\s<>"'`]/g, '');
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:' && x.protocol !== 'http:') return '';
    if (!x.hostname.includes('.')) return '';
    return x.href;
  } catch (e) { return ''; }
}
const isHttps = u => /^https:\/\//i.test(String(u || '').trim()) && !!safeUrl(u);
const telHref = v => { const d = String(v || '').replace(/[^\d+]/g, ''); return d.replace(/\D/g, '').length >= 6 ? 'tel:' + d : ''; };
const waHref = v => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 8 ? 'https://wa.me/' + d : ''; };
const isEmail = v => /^[^\s@<>"'`]+@[^\s@<>"'`]+\.[^\s@<>"'`]{2,}$/.test(String(v || '').trim());
const mailHref = v => isEmail(v) ? 'mailto:' + String(v).trim() : '';

/* --- Archivos e imágenes --- */
function download(name, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], {type: mime || 'text/plain;charset=utf-8'});
  const a = h('a', {href: URL.createObjectURL(blob), download: name, style: {display: 'none'}});
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const readFile = (file, as = 'DataURL') => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r['readAs' + as](file);
});
const loadImg = (src, cors) => new Promise((res, rej) => {
  const i = new Image(); if (cors) i.crossOrigin = 'anonymous';
  i.onload = () => res(i); i.onerror = () => rej(new Error('No se pudo cargar la imagen')); i.src = src;
});
/* Las direcciones de los alojamientos conocidos se prueban SIN la sesión del navegador: así se ve lo mismo que un destinatario */
const anonHost = u => /^https:\/\/(lh3\.googleusercontent\.com\/d\/|raw\.githubusercontent\.com\/|res\.cloudinary\.com\/)/.test(u);
const loadPublic = u => loadImg(u, anonHost(u));
const dataBytes = d => { const i = d.indexOf(','); return Math.max(0, Math.floor((d.length - i - 1) * 3 / 4)); };
const dataToBlob = d => { const [head, body] = d.split(','), bin = atob(body), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], {type: (head.match(/data:([^;]+)/) || [])[1] || 'image/png'}); };
const fmtBytes = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'firma';

/* ==========================================================================
   2. MODELO DE DATOS
   Una firma = datos (campos, imágenes, redes) + tema + filas > columnas > bloques.
   ========================================================================== */
const TOKENS = ['primary', 'accent', 'text', 'muted', 'line', 'bg'];
const TOKEN_NAMES = {primary: 'Primario', accent: 'Acento', text: 'Texto', muted: 'Tenue', line: 'Líneas', bg: 'Fondo'};
const LINES = ['solid', 'dashed', 'dotted', 'double'];

/* tr: admite traducción en firmas bilingües · kind: tipo de enlace que genera */
const FIELD_TYPES = {
  title:       {n: 'Título profesional', ph: 'Ing., Dra., Prof.', tr: 1},
  name:        {n: 'Nombre y apellido', ph: 'Nombre Apellido'},
  credentials: {n: 'Credenciales profesionales', ph: 'MSc., PhD, PMP', tr: 1},
  pronouns:    {n: 'Pronombres', ph: 'ella, él, elle', tr: 1},
  role:        {n: 'Cargo', ph: 'Cargo o función', tr: 1},
  dept:        {n: 'Departamento o área', ph: 'Departamento, área o equipo', tr: 1},
  company:     {n: 'Institución o empresa', ph: 'Nombre de la institución', tr: 1},
  phone:       {n: 'Teléfono', ph: '+598 2 000 0000', kind: 'tel', short: 'T', pre: 'Tel.', code: 'tel:'},
  whatsapp:    {n: 'WhatsApp', ph: '+598 99 000 000', kind: 'wa', short: 'WA', pre: 'WhatsApp', code: 'wa:'},
  email:       {n: 'Correo electrónico', ph: 'nombre@dominio.com', kind: 'mail', short: 'E', pre: 'Correo', code: 'mail:'},
  web:         {n: 'Sitio web', ph: 'www.dominio.com', kind: 'web', short: 'W', pre: 'Web', code: 'web:'},
  address:     {n: 'Dirección', ph: 'Calle 1234, Ciudad', short: 'D', pre: 'Dir.', code: 'dir:', tr: 1},
  link:        {n: 'Enlace personalizado', ph: 'Texto del enlace', kind: 'link', tr: 1},
  extra:       {n: 'Información adicional', ph: 'Lema, áreas de trabajo, horario de atención', multi: 1, tr: 1},
  legal:       {n: 'Aviso legal', ph: 'Aviso de confidencialidad', multi: 1, tr: 1},
};
const CONTACT_TYPES = ['phone', 'whatsapp', 'email', 'web', 'address', 'link'];

const IMAGE_ROLES = {
  photo:  {n: 'Fotografía personal', max: 480, w: 84},
  logo:   {n: 'Logotipo institucional', max: 640, w: 120},
  plogo:  {n: 'Logotipo personal', max: 400, w: 64},
  sign:   {n: 'Firma manuscrita', max: 640, w: 150},
  cert:   {n: 'Certificación o reconocimiento', max: 320, w: 48},
  banner: {n: 'Banner promocional', max: 1400, w: 480},
  icon:   {n: 'Icono personalizado', max: 128, w: 20},
};

/* m: monograma de texto (se exporta sin imágenes) · c: color habitual de la red */
const SOCIALS = {
  linkedin:     {n: 'LinkedIn', m: 'in', c: '#0a66c2', ph: 'https://www.linkedin.com/in/usuario'},
  github:       {n: 'GitHub', m: 'gh', c: '#181717', ph: 'https://github.com/usuario'},
  instagram:    {n: 'Instagram', m: 'ig', c: '#c13584', ph: 'https://www.instagram.com/usuario'},
  facebook:     {n: 'Facebook', m: 'fb', c: '#1877f2', ph: 'https://www.facebook.com/usuario'},
  youtube:      {n: 'YouTube', m: 'yt', c: '#cc0000', ph: 'https://www.youtube.com/@canal'},
  whatsapp:     {n: 'WhatsApp', m: 'wa', c: '#128c7e', ph: 'https://wa.me/59899000000'},
  x:            {n: 'X', m: 'x', c: '#000000', ph: 'https://x.com/usuario'},
  orcid:        {n: 'ORCID', m: 'iD', c: '#a6ce39', ph: 'https://orcid.org/0000-0000-0000-0000'},
  scholar:      {n: 'Google Scholar', m: 'gs', c: '#4285f4', ph: 'https://scholar.google.com/citations?user='},
  researchgate: {n: 'ResearchGate', m: 'rg', c: '#00ccbb', ph: 'https://www.researchgate.net/profile/Usuario'},
  web:          {n: 'Sitio web personal', m: 'www', c: '#374151', ph: 'https://misitio.com'},
  calendar:     {n: 'Calendario de reservas', m: 'cal', c: '#b45309', ph: 'https://calendario.com/usuario'},
};

/* safe: presente en prácticamente todos los sistemas y clientes de correo */
const FONTS = {
  arial:     {n: 'Arial', s: 'Arial, Helvetica, sans-serif', safe: 1},
  helvetica: {n: 'Helvetica', s: 'Helvetica, Arial, sans-serif', safe: 1},
  verdana:   {n: 'Verdana', s: 'Verdana, Geneva, sans-serif', safe: 1},
  tahoma:    {n: 'Tahoma', s: 'Tahoma, Verdana, sans-serif', safe: 1},
  trebuchet: {n: 'Trebuchet MS', s: "'Trebuchet MS', Tahoma, sans-serif", safe: 1},
  georgia:   {n: 'Georgia', s: "Georgia, 'Times New Roman', serif", safe: 1},
  times:     {n: 'Times New Roman', s: "'Times New Roman', Times, serif", safe: 1},
  palatino:  {n: 'Palatino', s: "'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif", safe: 1},
  courier:   {n: 'Courier New', s: "'Courier New', Courier, monospace", safe: 1},
  lucida:    {n: 'Lucida Sans', s: "'Lucida Sans Unicode', 'Lucida Grande', Verdana, sans-serif", safe: 1},
  calibri:   {n: 'Calibri', s: 'Calibri, Arial, sans-serif', safe: 0},
  segoe:     {n: 'Segoe UI', s: "'Segoe UI', Tahoma, Arial, sans-serif", safe: 0},
  century:   {n: 'Century Gothic', s: "'Century Gothic', 'Trebuchet MS', sans-serif", safe: 0},
  garamond:  {n: 'Garamond', s: 'Garamond, Georgia, serif', safe: 0},
  consolas:  {n: 'Consolas', s: "Consolas, 'Courier New', monospace", safe: 0},
};

const PALETTES = [
  {id: 'p-tinta', name: 'Tinta', colors: {primary: '#1b2a41', accent: '#8a6a2f', text: '#1f2933', muted: '#667085', line: '#d9d4c7', bg: ''}},
  {id: 'p-grafito', name: 'Grafito', colors: {primary: '#111827', accent: '#111827', text: '#111827', muted: '#6b7280', line: '#d1d5db', bg: ''}},
  {id: 'p-oceano', name: 'Océano', colors: {primary: '#0b3c5d', accent: '#1d70a2', text: '#1d2731', muted: '#5c6b73', line: '#d9e2ec', bg: ''}},
  {id: 'p-bosque', name: 'Bosque', colors: {primary: '#1e4d2b', accent: '#8a6d1a', text: '#1f2a24', muted: '#5b665f', line: '#d5ddd7', bg: ''}},
  {id: 'p-laboratorio', name: 'Laboratorio', colors: {primary: '#0f4c5c', accent: '#b4500b', text: '#1b1b1e', muted: '#5f6b6d', line: '#cfd8dc', bg: ''}},
  {id: 'p-borgona', name: 'Borgoña', colors: {primary: '#5b1a1a', accent: '#7a5c14', text: '#222222', muted: '#595959', line: '#c9c2b8', bg: ''}},
  {id: 'p-senal', name: 'Señal', colors: {primary: '#000000', accent: '#d0021b', text: '#000000', muted: '#6b6b6b', line: '#bdbdbd', bg: ''}},
  {id: 'p-pizarra', name: 'Pizarra', colors: {primary: '#2b2d42', accent: '#b5532a', text: '#2b2d42', muted: '#6c757d', line: '#c9cad1', bg: ''}},
  {id: 'p-noche', name: 'Noche', colors: {primary: '#8ab4f8', accent: '#f6c177', text: '#eef1f5', muted: '#a9b1bd', line: '#3a4350', bg: '#161b22'}},
];

const PROFILES = {
  personal:      {n: 'Personal', d: 'Cercana y simple, para el correo propio.', tpl: 'photo'},
  profesional:   {n: 'Profesional', d: 'Contacto completo y presencia sobria.', tpl: 'executive'},
  institucional: {n: 'Institucional', d: 'Identidad de la organización y aviso legal.', tpl: 'institutional'},
  academica:     {n: 'Académica', d: 'Credenciales, afiliación y perfiles de investigación.', tpl: 'academic'},
  compacta:      {n: 'Compacta para respuestas', d: 'Una línea para hilos de respuesta.', tpl: 'compact'},
  bilingue:      {n: 'Bilingüe', d: 'Cargo y datos en dos idiomas.', tpl: 'corporate', bi: 1},
};

/* --- Bloques: n nombre, d propiedades por defecto, s estilo por defecto --- */
const ST0 = {font: '', size: 0, weight: 400, italic: false, upper: false, ls: 0, lh: 0, color: '', align: '', pad: [0, 0, 0, 0], bg: '', bd: null, radius: 0};
const BLOCKS = {
  text:     {n: 'Texto de campos', icon: 'type', typo: 1, d: {bind: ['name'], layout: 'stack', sep: ' · ', prefix: 'none', prefixColor: '@accent', linkColor: '', underline: false, chipColor: '', chipRadius: 0}},
  label:    {n: 'Texto libre', icon: 'text', typo: 1, d: {text: 'Texto', url: ''}},
  image:    {n: 'Imagen', icon: 'image', d: {role: 'photo', pick: 'first', idx: 0, sizeBy: 'w', w: 80, h: 0, lock: true, shape: 'none', radius: 6, bdw: 0, bdc: '@line', gap: 10}},
  social:   {n: 'Redes sociales', icon: 'share', typo: 1, d: {style: 'solid-circle', size: 24, gap: 6, colorMode: 'uniform', color: '@primary', fg: '', sep: ' · ', dir: 'h'}},
  divider:  {n: 'Separador horizontal', icon: 'minus', d: {thick: 1, color: '@line', line: 'solid', w: 0}},
  spacer:   {n: 'Espaciador', icon: 'spacer', d: {h: 10}},
  monogram: {n: 'Monograma', icon: 'mono', typo: 1, s: {weight: 700}, d: {letters: '', size: 56, shape: 'square', radius: 8, bg: '@primary', fg: ''}},
  button:   {n: 'Botón', icon: 'button', typo: 1, s: {weight: 700, size: 12}, d: {text: 'Agendar una reunión', from: 'calendar', url: '', bg: '@primary', fg: '', radius: 4, px: 14, py: 7, bdw: 0, bdc: '@primary'}},
  shapes:   {n: 'Formas', icon: 'shapes', d: {items: [{w: 24, h: 24, color: '@primary', r: 0}], gap: 6}},
  qr:       {n: 'Código QR', icon: 'qr', d: {from: 'web', text: '', size: 72, fg: '#000000', bg: '#ffffff', margin: 2, url: '', alt: 'Código QR'}},
};

const mkField = (type, value = '', x = {}) => Object.assign({id: uid('f'), type, value, alt: '', url: '', label: ''}, x);
const mkImage = (role, x = {}) => Object.assign({id: uid('i'), role, url: '', local: '', alt: '', link: '', w: 0, h: 0, bytes: 0, name: ''}, x);
const mkSocial = (net, url = '', x = {}) => Object.assign({id: uid('n'), net, url, icon: ''}, x);
function mkBlock(type, props = {}) {
  const def = BLOCKS[type], p = Object.assign({}, props), st = p.st || {};
  delete p.st;
  return Object.assign({id: uid('b'), type, hidden: false}, clone(def.d), p, {st: Object.assign({}, ST0, {pad: [0, 0, 0, 0]}, def.s, st)});
}
const mkCol = (blocks = [], x = {}) => Object.assign({id: uid('c'), kind: 'col', w: 0, align: '', valign: '', pad: [0, 0, 0, 0], bg: '', bd: null, radius: 0, blocks}, x);
const mkSep = (x = {}) => Object.assign({id: uid('c'), kind: 'vsep', color: '@line', thick: 1, pad: 14, blocks: []}, x);
const mkRow = (cols = [], x = {}) => Object.assign({id: uid('r'), cols, pad: [0, 0, 0, 0], bg: '', bd: null, radius: 0, valign: 'top', full: true, align: ''}, x);
const defaultTheme = () => ({colors: clone(PALETTES[0].colors), font: 'arial', size: 13, lh: 1.45, width: 480, pad: [0, 0, 0, 0], bd: null, radius: 0});
const defaultBilingual = () => ({on: false, mode: 'inline', sep: ' / ', italic: true, color: '@muted'});

/* --- Normalización: todo proyecto cargado o importado se reconstruye campo por campo,
       con tipos, rangos y listas cerradas. Nada externo llega sin validar al render. --- */
const S_ = (v, max = 2000) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const N_ = (v, d, a, b) => clamp(toNum(v, d), a, b);
const E_ = (v, list, d) => list.includes(v) ? v : d;
const COL_ = v => { v = S_(v, 20); return v[0] === '@' ? (TOKENS.includes(v.slice(1)) ? v : '') : normHex(v); };
const PAD_ = v => [0, 1, 2, 3].map(i => N_(Array.isArray(v) ? v[i] : 0, 0, 0, 200));
const BD_ = v => v && typeof v === 'object' && (v.t || v.r || v.b || v.l)
  ? {t: N_(v.t, 0, 0, 20), r: N_(v.r, 0, 0, 20), b: N_(v.b, 0, 0, 20), l: N_(v.l, 0, 0, 20), color: COL_(v.color) || '@line', line: E_(v.line, LINES, 'solid')} : null;
const LOCAL_ = v => typeof v === 'string' && v.length < 4e6 && /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '';
const ARR_ = (v, max) => (Array.isArray(v) ? v : []).slice(0, max);

function normBlock(b, ID) {
  if (!b || !BLOCKS[b.type]) return null;
  const def = BLOCKS[b.type], d = def.d, st = b.st || {}, s0 = Object.assign({}, ST0, def.s);
  const o = {id: ID(b.id, 'b'), type: b.type, hidden: !!b.hidden};
  const g = (k, fn) => { o[k] = fn(b[k] === undefined ? d[k] : b[k]); };
  const num = (a, z) => v => N_(v, 0, a, z);
  switch (b.type) {
    case 'text':
      g('bind', v => ARR_(v, 20).filter((t, i, a) => FIELD_TYPES[t] && a.indexOf(t) === i));
      g('layout', v => E_(v, ['stack', 'inline', 'chips'], 'stack')); g('sep', v => S_(v, 12));
      g('prefix', v => E_(v, ['none', 'short', 'label', 'code'], 'none')); g('prefixColor', COL_); g('linkColor', COL_);
      g('underline', Boolean); g('chipColor', COL_); g('chipRadius', num(0, 30)); break;
    case 'label': g('text', v => S_(v, 600)); g('url', v => S_(v, 500)); break;
    case 'image':
      g('role', v => E_(v, Object.keys(IMAGE_ROLES), 'photo')); g('pick', v => E_(v, ['first', 'all'], 'first')); g('idx', num(0, 20));
      g('sizeBy', v => E_(v, ['w', 'h'], 'w')); g('w', num(0, 900)); g('h', num(0, 600)); g('lock', v => v !== false);
      g('shape', v => E_(v, ['none', 'rounded', 'circle'], 'none')); g('radius', num(0, 80)); g('bdw', num(0, 12)); g('bdc', COL_); g('gap', num(0, 80)); break;
    case 'social':
      g('style', v => E_(v, ['logo', 'solid-circle', 'solid-rounded', 'solid-square', 'outline-circle', 'outline-square', 'mono', 'names'], 'solid-circle'));
      g('size', v => N_(v, 24, 14, 64)); g('gap', num(0, 40)); g('colorMode', v => E_(v, ['uniform', 'brand'], 'uniform'));
      g('color', COL_); g('fg', COL_); g('sep', v => S_(v, 12)); g('dir', v => E_(v, ['h', 'v'], 'h')); break;
    case 'divider': g('thick', v => N_(v, 1, 1, 12)); g('color', COL_); g('line', v => E_(v, LINES, 'solid')); g('w', num(0, 900)); break;
    case 'spacer': g('h', v => N_(v, 10, 1, 120)); break;
    case 'monogram':
      g('letters', v => S_(v, 3)); g('size', v => N_(v, 56, 20, 160)); g('shape', v => E_(v, ['square', 'rounded', 'circle'], 'square'));
      g('radius', num(0, 80)); g('bg', COL_); g('fg', COL_); break;
    case 'button':
      g('text', v => S_(v, 80)); g('from', v => E_(v, ['custom', 'calendar', 'web', 'email', 'whatsapp', 'link'], 'custom')); g('url', v => S_(v, 500));
      g('bg', COL_); g('fg', COL_); g('radius', num(0, 40)); g('px', num(0, 60)); g('py', num(0, 40)); g('bdw', num(0, 8)); g('bdc', COL_); break;
    case 'shapes':
      g('items', v => ARR_(v, 12).map(s => ({w: N_(s && s.w, 20, 1, 900), h: N_(s && s.h, 20, 1, 300), color: COL_(s && s.color) || '@primary', r: N_(s && s.r, 0, 0, 150)})));
      g('gap', num(0, 60)); break;
    case 'qr':
      g('from', v => E_(v, ['web', 'email', 'whatsapp', 'vcard', 'custom'], 'web')); g('text', v => S_(v, 600)); g('size', v => N_(v, 72, 40, 240));
      g('fg', v => normHex(S_(v, 9)) || '#000000'); g('bg', v => normHex(S_(v, 9)) || '#ffffff'); g('margin', num(0, 8)); g('url', v => S_(v, 800)); g('alt', v => S_(v, 120)); break;
  }
  o.st = {
    font: FONTS[st.font] ? st.font : '', size: N_(st.size, s0.size, 0, 72), weight: E_(+st.weight, [400, 600, 700], s0.weight),
    italic: !!st.italic, upper: !!st.upper, ls: N_(st.ls, 0, -3, 12), lh: N_(st.lh, 0, 0, 3), color: COL_(st.color),
    align: E_(st.align, ['', 'left', 'center', 'right'], ''), pad: PAD_(st.pad), bg: COL_(st.bg), bd: BD_(st.bd), radius: N_(st.radius, 0, 0, 80),
  };
  return o;
}
function normCol(c, ID) {
  c = c || {};
  if (c.kind === 'vsep') return {id: ID(c.id, 'c'), kind: 'vsep', color: COL_(c.color) || '@line', thick: N_(c.thick, 1, 1, 12), pad: N_(c.pad, 14, 0, 60), blocks: []};
  return {id: ID(c.id, 'c'), kind: 'col', w: N_(c.w, 0, 0, 900), align: E_(c.align, ['', 'left', 'center', 'right'], ''), valign: E_(c.valign, ['', 'top', 'middle', 'bottom'], ''),
    pad: PAD_(c.pad), bg: COL_(c.bg), bd: BD_(c.bd), radius: N_(c.radius, 0, 0, 80), blocks: ARR_(c.blocks, 40).map(b => normBlock(b, ID)).filter(Boolean)};
}
function normRow(r, ID) {
  r = r || {};
  const cols = ARR_(r.cols, 12).map(c => normCol(c, ID));
  return {id: ID(r.id, 'r'), cols: cols.length ? cols : [mkCol([])], pad: PAD_(r.pad), bg: COL_(r.bg), bd: BD_(r.bd), radius: N_(r.radius, 0, 0, 80),
    valign: E_(r.valign, ['top', 'middle', 'bottom'], 'top'), full: r.full !== false, align: E_(r.align, ['', 'left', 'center', 'right'], '')};
}
function normSig(raw) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const th = raw.theme || {}, col = th.colors || {}, d = defaultTheme(), bi = raw.bilingual || {}, seen = new Set();
  const ID = (v, p) => { let id = typeof v === 'string' && /^[\w-]{1,24}$/.test(v) ? v : uid(p); while (seen.has(id)) id = uid(p); seen.add(id); return id; };
  const hex = (k, allowEmpty) => normHex(S_(col[k], 9)) || (allowEmpty ? '' : d.colors[k]);
  const s = {
    id: ID(raw.id, 's'), name: S_(raw.name, 80).trim() || 'Firma sin título', profile: E_(raw.profile, Object.keys(PROFILES), 'profesional'),
    templateId: S_(raw.templateId, 30), updated: toNum(raw.updated, Date.now()),
    fields: ARR_(raw.fields, 80).filter(f => f && FIELD_TYPES[f.type]).map(f => ({id: ID(f.id, 'f'), type: f.type, value: S_(f.value, 1500), alt: S_(f.alt, 1500), url: S_(f.url, 500), label: S_(f.label, 30)})),
    images: ARR_(raw.images, 40).filter(i => i && IMAGE_ROLES[i.role]).map(i => ({id: ID(i.id, 'i'), role: i.role, url: S_(i.url, 800).trim(), local: LOCAL_(i.local), alt: S_(i.alt, 200), link: S_(i.link, 800), w: N_(i.w, 0, 0, 20000), h: N_(i.h, 0, 0, 20000), bytes: N_(i.bytes, 0, 0, 1e9), name: S_(i.name, 120)})),
    socials: ARR_(raw.socials, 30).filter(x => x && SOCIALS[x.net]).map(x => ({id: ID(x.id, 'n'), net: x.net, url: S_(x.url, 500), icon: S_(x.icon, 800)})),
    theme: {
      colors: {primary: hex('primary'), accent: hex('accent'), text: hex('text'), muted: hex('muted'), line: hex('line'), bg: hex('bg', true)},
      font: E_(th.font, Object.keys(FONTS), 'arial'), size: N_(th.size, 13, 9, 24), lh: N_(th.lh, 1.45, 1, 2.4), width: N_(th.width, 480, 160, 900),
      pad: PAD_(th.pad), bd: BD_(th.bd), radius: N_(th.radius, 0, 0, 60),
    },
    bilingual: {on: !!bi.on, mode: E_(bi.mode, ['inline', 'stack'], 'inline'), sep: S_(bi.sep === undefined ? ' / ' : bi.sep, 8), italic: bi.italic !== false, color: bi.color === '' ? '' : (COL_(bi.color) || '@muted')},
    rows: ARR_(raw.rows, 30).map(r => normRow(r, ID)),
  };
  if (!s.rows.length) s.rows = [mkRow([mkCol([])])];
  return s;
}
function normPalette(p) {
  if (!p || typeof p !== 'object' || !p.colors) return null;
  const c = {};
  for (const t of TOKENS) { c[t] = normHex(S_(p.colors[t], 9)); if (!c[t] && t !== 'bg') return null; }
  return {id: typeof p.id === 'string' && /^[\w-]{1,24}$/.test(p.id) ? p.id : uid('p'), name: S_(p.name, 40).trim() || 'Paleta', colors: c, custom: true};
}

/* --- Recorridos y búsquedas dentro de una firma --- */
function eachBlock(s, fn) { for (const r of s.rows) for (const c of r.cols) for (const b of c.blocks) fn(b, c, r); }
function findBlockIn(s, id) {
  for (let ri = 0; ri < s.rows.length; ri++) { const row = s.rows[ri];
    for (let ci = 0; ci < row.cols.length; ci++) { const col = row.cols[ci], bi = col.blocks.findIndex(b => b.id === id);
      if (bi >= 0) return {row, col, block: col.blocks[bi], ri, ci, bi}; } }
  return null;
}
function findColIn(s, id) {
  for (let ri = 0; ri < s.rows.length; ri++) { const row = s.rows[ri], ci = row.cols.findIndex(c => c.id === id); if (ci >= 0) return {row, col: row.cols[ci], ri, ci}; }
  return null;
}
function findRowIn(s, id) { const ri = s.rows.findIndex(r => r.id === id); return ri >= 0 ? {row: s.rows[ri], ri} : null; }
function reId(node) {            // copia profunda con identificadores nuevos (para duplicar)
  const c = clone(node);
  (function walk(n) { if (n && typeof n === 'object') { if (typeof n.id === 'string') n.id = uid(n.id[0]); (n.cols || []).forEach(walk); (n.blocks || []).forEach(walk); } })(c);
  return c;
}

/* ==========================================================================
   3. CÓDIGOS QR
   Codificador propio (modo byte, ISO/IEC 18004, versiones 1 a 40). Sin servicios externos.
   ========================================================================== */
const QR = (() => {
  // Palabras de corrección por bloque y cantidad de bloques, por nivel y versión (índice = versión)
  const ECC = {
    L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    Q: [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    H: [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  };
  const NBLK = {
    L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    Q: [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    H: [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  };
  const FMT = {L: 1, M: 0, Q: 3, H: 2};
  const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0,
  ];

  const rawModules = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
  const dataCodewords = (v, ec) => Math.floor(rawModules(v) / 8) - ECC[ec][v] * NBLK[ec][v];
  const alignPos = v => {
    if (v === 1) return [];
    const n = Math.floor(v / 7) + 2, size = v * 4 + 17, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, res = [6];
    for (let p = size - 7; res.length < n; p -= step) res.splice(1, 0, p);
    return res;
  };

  // Aritmética de Reed-Solomon sobre GF(2^8), polinomio 0x11D
  const gfMul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; };
  function rsDivisor(deg) {
    const res = new Array(deg).fill(0); res[deg - 1] = 1;
    let root = 1;
    for (let i = 0; i < deg; i++) {
      for (let j = 0; j < deg; j++) { res[j] = gfMul(res[j], root); if (j + 1 < deg) res[j] ^= res[j + 1]; }
      root = gfMul(root, 2);
    }
    return res;
  }
  function rsRemainder(data, div) {
    const res = div.map(() => 0);
    for (const b of data) { const f = b ^ res.shift(); res.push(0); div.forEach((c, i) => { res[i] ^= gfMul(c, f); }); }
    return res;
  }

  function penalty(M, n) {
    let p = 0, dark = 0;
    const line = get => {
      let run = 0, prev = -1, s = '';
      for (let i = 0; i < n; i++) { const c = get(i); s += c; if (c === prev) run++; else { if (run >= 5) p += run - 2; run = 1; prev = c; } }
      if (run >= 5) p += run - 2;
      for (let i = 0; i + 11 <= n; i++) { const w = s.substr(i, 11); if (w === '10111010000' || w === '00001011101') p += 40; }
    };
    for (let a = 0; a < n; a++) { line(i => M[a][i]); line(i => M[i][a]); }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (M[y][x]) dark++;
      if (x + 1 < n && y + 1 < n && M[y][x] === M[y][x + 1] && M[y][x] === M[y + 1][x] && M[y][x] === M[y + 1][x + 1]) p += 3;
    }
    const total = n * n;
    return p + (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  }

  function encode(text, ec = 'M') {
    const bytes = Array.from(new TextEncoder().encode(String(text)));
    let v = 1;
    for (; ; v++) {
      if (v > 40) throw new Error('El contenido es demasiado largo para un código QR');
      if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= dataCodewords(v, ec) * 8) break;
    }
    // Flujo de bits: modo byte, longitud, datos, terminador y relleno
    const cap = dataCodewords(v, ec) * 8, bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
    put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
    for (let pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }

    // Bloques con corrección de errores, intercalados
    const nb = NBLK[ec][v], ecl = ECC[ec][v], raw = Math.floor(rawModules(v) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb);
    const div = rsDivisor(ecl), blocks = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const dat = data.slice(k, k + shortLen - ecl + (i < nShort ? 0 : 1)); k += dat.length;
      const ecc = rsRemainder(dat, div);
      if (i < nShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const all = [];
    for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ecl || j >= nShort) all.push(b[i]); });

    // Matriz y patrones de función
    const n = v * 4 + 17, M = Array.from({length: n}, () => new Uint8Array(n)), F = Array.from({length: n}, () => new Uint8Array(n));
    const set = (x, y, d) => { M[y][x] = d ? 1 : 0; F[y][x] = 1; };
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
    const ap = alignPos(v), last = ap.length - 1;
    for (let i = 0; i <= last; i++) for (let j = 0; j <= last; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    const drawFormat = mask => {
      const d = FMT[ec] << 3 | mask; let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = (d << 10 | rem) ^ 0x5412, bit = i => (b >>> i) & 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
      set(8, n - 8, 1);
    };
    drawFormat(0);
    if (v >= 7) {
      let rem = v;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      const b = v << 12 | rem;
      for (let i = 0; i < 18; i++) { const bt = (b >>> i) & 1, a = n - 11 + i % 3, c = Math.floor(i / 3); set(a, c, bt); set(c, a, bt); }
    }

    // Datos en zigzag
    let k = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert;
        if (!F[y][x] && k < all.length * 8) { M[y][x] = (all[k >>> 3] >>> (7 - (k & 7))) & 1; k++; }
      }
    }

    // Máscara con menor penalización
    const applyMask = m => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!F[y][x] && MASKS[m](x, y)) M[y][x] ^= 1; };
    let best = 0, bestP = Infinity;
    for (let m = 0; m < 8; m++) { applyMask(m); drawFormat(m); const p = penalty(M, n); if (p < bestP) { bestP = p; best = m; } applyMask(m); }
    applyMask(best); drawFormat(best);
    return {size: n, version: v, mask: best, rows: M};
  }

  function toDataURL(text, {px = 360, fg = '#000000', bg = '#ffffff', margin = 2, ec = 'M'} = {}) {
    const q = encode(text, ec), cells = q.size + margin * 2, s = Math.max(2, Math.round(px / cells));
    const c = document.createElement('canvas'); c.width = c.height = cells * s;
    const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.fillStyle = fg;
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.rows[y][x]) g.fillRect((x + margin) * s, (y + margin) * s, s, s);
    return c.toDataURL('image/png');
  }
  return {encode, toDataURL};
})();

/* ==========================================================================
   4. MOTOR DE RENDER PARA CORREO
   Convierte el modelo en HTML de tablas con estilos inline: sin flexbox, grid,
   scripts, hojas de estilo ni SVG. La vista previa usa este mismo HTML.
   ========================================================================== */
const TBL = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

const fieldVal = (s, type) => { const f = s.fields.find(x => x.type === type && String(x.value).trim()); return f ? f.value.trim() : ''; };
function initials(s) {
  const w = fieldVal(s, 'name').split(/\s+/).filter(Boolean);
  return w.length ? (w[0][0] + (w[1] ? w[1][0] : '')).toUpperCase() : '';
}
function qrText(s, b) {
  const v = t => fieldVal(s, t), vc = x => x.replace(/([;,\\])/g, '\\$1');
  switch (b.from) {
    case 'web': return safeUrl(v('web'));
    case 'email': return mailHref(v('email'));
    case 'whatsapp': return waHref(v('whatsapp'));
    case 'vcard': {
      const name = v('name'); if (!name) return '';
      const p = name.split(/\s+/), L = ['BEGIN:VCARD', 'VERSION:3.0', `N:${vc(p.slice(1).join(' '))};${vc(p[0])};;;`, 'FN:' + vc(name)];
      if (v('company')) L.push('ORG:' + vc(v('company')));
      if (v('role')) L.push('TITLE:' + vc(v('role')));
      if (telHref(v('phone'))) L.push('TEL;TYPE=WORK:' + v('phone').replace(/[^\d+]/g, ''));
      if (isEmail(v('email'))) L.push('EMAIL:' + v('email'));
      if (safeUrl(v('web'))) L.push('URL:' + safeUrl(v('web')));
      return L.concat('END:VCARD').join('\n');
    }
    default: return String(b.text || '').trim();
  }
}
const _qrCache = new Map();
function qrImage(text, b) {
  const key = [text, b.fg, b.bg, b.margin].join('|');
  if (!_qrCache.has(key)) {
    let d = '';
    try { d = QR.toDataURL(text, {px: 360, fg: normHex(b.fg) || '#000000', bg: normHex(b.bg) || '#ffffff', margin: clamp(b.margin, 0, 8)}); } catch (e) { d = ''; }
    if (_qrCache.size > 40) _qrCache.delete(_qrCache.keys().next().value);
    _qrCache.set(key, d);
  }
  return _qrCache.get(key);
}
function buttonHref(s, b) {
  switch (b.from) {
    case 'calendar': return safeUrl((s.socials.find(x => x.net === 'calendar') || {}).url);
    case 'web': return safeUrl(fieldVal(s, 'web'));
    case 'email': return mailHref(fieldVal(s, 'email'));
    case 'whatsapp': return waHref(fieldVal(s, 'whatsapp'));
    case 'link': return safeUrl((s.fields.find(x => x.type === 'link' && safeUrl(x.url)) || {}).url);
    default: return safeUrl(b.url);
  }
}
/* Logotipos de redes: imágenes PNG servidas por el CDN público de Icons8 (no se incrustan ni se dibujan acá).
   Si un icono no carga, esa red vuelve al monograma de texto. */
const ICON_NAMES = {linkedin: 'linkedin', github: 'github', instagram: 'instagram-new', facebook: 'facebook-new', youtube: 'youtube-play', whatsapp: 'whatsapp',
  x: 'twitterx--v1', orcid: 'orcid', scholar: 'google-scholar', researchgate: 'researchgate', web: 'domain', calendar: 'calendar'};
const ICON_OK = new Map();
function logoUrl(net, size, brand, hex) {
  const px = clamp(size * 2, 32, 192);
  return `https://img.icons8.com/${brand ? 'color' : 'ios-filled'}/${px}/${brand ? '' : hex.replace('#', '') + '/'}${ICON_NAMES[net]}.png`;
}
function probeLogo(url) {
  if (ICON_OK.has(url) || typeof Image === 'undefined') return;
  ICON_OK.set(url, null);
  const redraw = () => { if (typeof App !== 'undefined' && App.state && App.state.ui.leftTab === 'soc') softRenderLeft(); };
  loadImg(url).then(() => { ICON_OK.set(url, true); redraw(); }).catch(() => { ICON_OK.set(url, false); setTimeout(redraw, 0); if (typeof App !== 'undefined' && App.state) { changed({}); if (!App.logoWarned) { App.logoWarned = true; UI.toast('Algún logotipo no se pudo cargar desde el CDN: esa red se muestra con su monograma.', 'warn', 5000); } } });
}

/* Aproximación de la inversión automática que aplican algunos clientes en modo oscuro */
function darkShift(hex, kind) {
  let [hh, s, l] = rgbHsl(...hexRgb(hex));
  if (kind === 'bg') { if (l > .5) { l = clamp(1 - l, .08, .4) + .06; s *= .5; } }
  else if (l < .55) { l = clamp(1 - l * .8, .62, .94); s *= .8; }
  return rgbHex(...hslRgb(hh, s, l));
}

/* o.edit: agrega data-* para el editor · o.png: usa imágenes locales · o.embed: Base64
   o.dark: simula inversión de colores · o.noRadius: simula motores sin border-radius */
function renderSig(sig, o = {}) {
  const th = sig.theme, edit = !!o.edit, bi = sig.bilingual || {};
  const out = {html: '', omitted: [], feats: {}, used: []};
  let colAlign = '';

  const C = (v, kind = 'fg') => { let c = String(v || ''); if (c[0] === '@') c = th.colors[c.slice(1)] || ''; c = normHex(c); return c && o.dark ? darkShift(c, kind) : c; };
  const F = id => (FONTS[id] || FONTS[th.font] || FONTS.arial).s;
  const J = a => a.filter(Boolean).join(';');
  const sty = a => { const s = J(a); return s ? ` style="${s}"` : ''; };
  const R = px => { if (!px) return ''; out.feats.radius = 1; return o.noRadius ? '' : `border-radius:${px}px`; };
  const D = (k, id) => edit ? ` data-${k}="${id}"` : '';
  const pad = p => {
    if (!p) return ''; const [t, r, b, l] = p;
    if (!(t || r || b || l)) return '';
    return 'padding:' + (t === b && r === l ? (t === r ? `${t}px` : `${t}px ${r}px`) : `${t}px ${r}px ${b}px ${l}px`);
  };
  const bd = d => {
    if (!d) return [];
    const c = C(d.color || '@line', 'line') || '#cccccc';
    return ['top', 'right', 'bottom', 'left'].map((side, i) => { const w = d['trbl'[i]]; return w ? `border-${side}:${w}px ${d.line || 'solid'} ${c}` : ''; });
  };
  const A = (href, inner, style, title) => href
    ? `<a href="${esc(href)}"${/^http/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''}${title ? ` title="${esc(title)}"` : ''} style="${style}">${inner}</a>` : inner;
  const typo = st => {
    const size = st.size || th.size, lh = st.lh || th.lh;
    return ['font-family:' + F(st.font), `font-size:${size}px`, `line-height:${Math.round(size * lh)}px`, 'color:' + (C(st.color || '@text') || '#000000'),
      st.weight >= 600 ? 'font-weight:' + (st.weight >= 700 ? 'bold' : '600') : '', st.italic ? 'font-style:italic' : '',
      st.upper ? 'text-transform:uppercase' : '', st.ls ? `letter-spacing:${st.ls}px` : '', 'mso-line-height-rule:exactly'];
  };
  const al = b => b.st.align || colAlign;
  const tAlign = b => { const a = al(b); return a && a !== 'left' ? ` align="${a}"` : ''; };
  const gapTd = (w, attr = '') => `<td${attr} width="${w}" style="width:${w}px;font-size:0;line-height:0">&nbsp;</td>`;
  /* Cada bloque es una fila <tr><td> dentro de la tabla de su columna */
  const cell = (b, inner, styles = [], attrs = '') => {
    const st = b.st, bg = C(st.bg, 'bg'), a = al(b);
    return `<tr><td${D('b', b.id)}${edit ? ' draggable="true"' : ''}${a ? ` align="${a}"` : ''}${bg ? ` bgcolor="${bg}"` : ''}${attrs}`
      + sty([...styles, pad(st.pad), bg && 'background-color:' + bg, ...bd(st.bd), R(st.radius), a && 'text-align:' + a]) + `>${inner}</td></tr>`;
  };
  const inTable = (b, tds) => `<table ${TBL}${tAlign(b)}><tr>${tds}</tr></table>`;

  /* ---------- Texto de campos ---------- */
  function fieldHtml(f, b, linkColor) {
    const def = FIELD_TYPES[f.type];
    let txt = escBr(String(f.value).trim()), href = '';
    if (def.kind === 'tel') href = telHref(f.value);
    else if (def.kind === 'wa') href = waHref(f.value);
    else if (def.kind === 'mail') href = mailHref(f.value);
    else if (def.kind === 'web') href = safeUrl(f.value);
    else if (def.kind === 'link') href = safeUrl(f.url);
    if (f.type === 'pronouns' && b.layout === 'inline') txt = '(' + txt + ')';
    if (href) txt = A(href, txt, `color:${linkColor};text-decoration:${b.underline ? 'underline' : 'none'}`);
    if (bi.on && def.tr && String(f.alt || '').trim()) {
      const s = J([bi.italic && 'font-style:italic', bi.color && C(bi.color) && 'color:' + C(bi.color)]);
      txt += (bi.mode === 'stack' ? '<br>' : escSep(bi.sep || ' / ')) + `<span${s ? ` style="${s}"` : ''}>${escBr(f.alt.trim())}</span>`;
    }
    if (b.prefix && b.prefix !== 'none') {
      const p = f.label || (b.prefix === 'short' ? def.short : b.prefix === 'code' ? def.code : def.pre);
      if (p) txt = `<span style="color:${C(b.prefixColor || '@accent') || linkColor};font-weight:bold">${esc(p)}</span>&nbsp;` + txt;
    }
    return txt;
  }
  function rText(b) {
    const fs = sig.fields.filter(f => b.bind.includes(f.type) && String(f.value || '').trim());
    if (!fs.length) return '';
    const st = b.st, linkColor = C(b.linkColor) || C(st.color || '@text') || '#000000';
    if (b.layout === 'chips') {
      const items = [];
      fs.forEach(f => String(f.value).split(/\s*[·|;•]\s*|\n+/).forEach(v => { if (v.trim()) items.push(esc(v.trim())); }));
      const cs = J([...typo(st), 'padding:2px 8px', `border:1px solid ${C(b.chipColor || st.color || '@line', 'line') || '#cccccc'}`, R(b.chipRadius), 'white-space:nowrap']);
      return cell(b, inTable(b, items.map(v => `<td style="${cs}">${v}</td>`).join(gapTd(6))));
    }
    let inner = '';
    fs.forEach((f, i) => {
      if (i) inner += b.layout !== 'inline' ? '<br>' : fs[i - 1].type === 'title' || f.type === 'pronouns' ? ' ' : f.type === 'credentials' ? ', ' : escSep(b.sep);
      inner += fieldHtml(f, b, linkColor);
    });
    return cell(b, inner, typo(st));
  }
  function rLabel(b) {
    const t = String(b.text || '').trim();
    if (!t) return '';
    return cell(b, A(safeUrl(b.url), escBr(t), `color:${C(b.st.color || '@text') || '#000000'};text-decoration:underline`), typo(b.st));
  }

  /* ---------- Imágenes ---------- */
  function imgSrc(im) {
    const url = isHttps(im.url) ? safeUrl(im.url) : '';
    if (edit || o.png) return im.local || url;
    if (url) return url;
    if (im.local && o.embed) { out.feats.base64 = 1; return im.local; }
    return '';
  }
  function imgDims(im, b) {
    const ratio = im.w && im.h ? im.w / im.h : 0;
    let w, hh;
    if (b.shape === 'circle') w = hh = b.sizeBy === 'h' ? (b.h || 48) : (b.w || 64);
    else if (b.sizeBy === 'h') { hh = b.h || 40; w = b.lock && ratio ? Math.round(hh * ratio) : (b.w || hh); }
    else { w = b.w || Math.min(im.w || 80, th.width); hh = b.lock ? (ratio ? Math.round(w / ratio) : 0) : (b.h || 0); }
    const forced = !!(ratio && hh && Math.abs(w / hh - ratio) / ratio > .03);
    return {w, h: hh, forced};
  }
  function imgTag(im, b, src, d) {
    if (d.forced) out.feats.objectFit = 1;
    const rad = b.shape === 'circle' ? R(Math.ceil(Math.max(d.w, d.h) / 2)) : b.shape === 'rounded' ? R(b.radius || 6) : '';
    const tag = `<img src="${esc(src)}" alt="${esc(im.alt || '')}" width="${d.w}"${d.h ? ` height="${d.h}"` : ''} border="0"`
      + sty(['display:block', b.bdw ? `border:${b.bdw}px solid ${C(b.bdc || '@line', 'line') || '#cccccc'}` : 'border:0', 'outline:none', `width:${d.w}px`,
        d.h ? `height:${d.h}px` : 'height:auto', d.forced && 'object-fit:cover', rad]) + '>';
    return A(safeUrl(im.link), tag, 'text-decoration:none');
  }
  function rImage(b) {
    let list = sig.images.filter(im => im.role === b.role);
    if (b.pick !== 'all') list = list.slice(b.idx || 0, (b.idx || 0) + 1);
    const tags = [];
    for (const im of list) {
      const d = imgDims(im, b), src = imgSrc(im);
      out.used.push({im, b, w: d.w, h: d.h, forced: d.forced});
      if (!src) { if (im.local || im.url) out.omitted.push({id: im.id, name: IMAGE_ROLES[im.role].n}); continue; }
      tags.push(imgTag(im, b, src, d));
    }
    if (!tags.length) return '';
    const a = al(b);
    if (tags.length === 1 && (!a || a === 'left')) return cell(b, tags[0]);
    return cell(b, inTable(b, tags.map(t => `<td valign="middle">${t}</td>`).join(b.gap ? gapTd(b.gap) : '')));
  }
  function rQr(b) {
    const text = qrText(sig, b), url = isHttps(b.url) ? safeUrl(b.url) : '';
    let src = '';
    if (edit || o.png) src = (text && qrImage(text, b)) || url;
    else if (url) src = url;
    else if (o.embed && text) { src = qrImage(text, b); if (src) out.feats.base64 = 1; }
    out.used.push({qr: b, text, url});
    if (!src) { if (text) out.omitted.push({id: b.id, name: 'Código QR'}); return ''; }
    const s = b.size, tag = `<img src="${esc(src)}" alt="${esc(b.alt || 'Código QR')}" width="${s}" height="${s}" border="0" style="display:block;border:0;outline:none;width:${s}px;height:${s}px">`;
    const a = al(b);
    return cell(b, !a || a === 'left' ? tag : inTable(b, `<td>${tag}</td>`));
  }

  /* ---------- Redes sociales (monogramas de texto o iconos propios por URL) ---------- */
  function rSocial(b) {
    const list = sig.socials.filter(s => safeUrl(s.url));
    if (!list.length) return '';
    const st = b.st, size = b.size;
    if (b.style === 'names') {
      const lc = C(b.color) || C(st.color || '@text') || '#000000';
      return cell(b, list.map(s => A(safeUrl(s.url), esc(SOCIALS[s.net].n), `color:${lc};text-decoration:none`)).join(b.dir === 'v' ? '<br>' : escSep(b.sep || ' · ')), typo(st));
    }
    const tds = list.map(s => {
      const def = SOCIALS[s.net], href = safeUrl(s.url);
      if (isHttps(s.icon)) {
        out.used.push({icon: s});
        return `<td>${A(href, `<img src="${esc(safeUrl(s.icon))}" alt="${esc(def.n)}" width="${size}" height="${size}" border="0" style="display:block;border:0;outline:none;width:${size}px;height:${size}px">`, 'text-decoration:none', def.n)}</td>`;
      }
      const base = b.colorMode === 'brand' ? def.c : (C(b.color || '@primary') || '#333333');
      if (b.style === 'logo') {
        const u = logoUrl(s.net, size, b.colorMode === 'brand', base); probeLogo(u);
        if (ICON_OK.get(u) !== false) { out.feats.cdn = 1; return `<td>${A(href, `<img src="${u}" alt="${esc(def.n)}" width="${size}" height="${size}" border="0" style="display:block;border:0;outline:none;width:${size}px;height:${size}px">`, 'text-decoration:none', def.n)}</td>`; }
      }
      const stl = b.style === 'logo' ? 'solid-rounded' : b.style;
      const outline = stl.startsWith('outline'), plain = stl === 'mono', solid = !outline && !plain;
      const fg = solid ? (C(b.fg) || readable(base)) : base;
      const shape = stl.endsWith('circle') ? R(Math.ceil(size / 2)) : stl.endsWith('rounded') ? R(Math.round(size * .22)) : '';
      const inner = size - (outline ? 2 : 0), fs = Math.max(8, Math.round(size * (def.m.length > 2 ? .34 : .42)));
      return `<td width="${inner}" height="${inner}" align="center" valign="middle"${solid ? ` bgcolor="${base}"` : ''}`
        + sty([`width:${inner}px`, `height:${inner}px`, solid && 'background-color:' + base, outline && `border:1px solid ${base}`, shape,
          'font-family:Arial,Helvetica,sans-serif', `font-size:${fs}px`, `line-height:${inner}px`, 'font-weight:bold', 'text-align:center'])
        + `>${A(href, esc(def.m), `color:${fg};text-decoration:none;display:block`, def.n)}</td>`;
    });
    if (b.dir === 'v') return cell(b, inTable(b, tds.join('</tr><tr>' + (b.gap ? `<td height="${b.gap}" style="height:${b.gap}px;font-size:0;line-height:0">&nbsp;</td></tr><tr>` : ''))));
    return cell(b, inTable(b, tds.join(b.gap ? gapTd(b.gap) : '')));
  }

  /* ---------- Piezas gráficas ---------- */
  function rDivider(b) {
    const c = C(b.color || '@line', 'line') || '#cccccc';
    return cell(b, `<table ${TBL} width="${b.w || '100%'}"${tAlign(b)} style="width:${b.w ? b.w + 'px' : '100%'}"><tr><td style="border-top:${b.thick}px ${b.line} ${c};font-size:0;line-height:0">&nbsp;</td></tr></table>`, ['font-size:0', 'line-height:0']);
  }
  const rSpacer = b => cell(b, '&nbsp;', ['font-size:0', 'line-height:0', `height:${b.h}px`], ` height="${b.h}"`);
  function rMono(b) {
    const t = (String(b.letters || '').trim() || initials(sig)).slice(0, 3);
    if (!t) return '';
    const st = b.st, s = b.size, bg = C(b.bg || '@primary', 'bg') || '#333333', fg = C(b.fg) || readable(bg);
    const rad = b.shape === 'circle' ? R(Math.ceil(s / 2)) : b.shape === 'rounded' ? R(b.radius || 8) : '';
    return cell(b, inTable(b, `<td width="${s}" height="${s}" align="center" valign="middle" bgcolor="${bg}"`
      + sty([`width:${s}px`, `height:${s}px`, 'background-color:' + bg, rad, 'font-family:' + F(st.font), `font-size:${st.size || Math.round(s * (t.length > 2 ? .34 : .42))}px`,
        `line-height:${s}px`, st.weight >= 600 && 'font-weight:bold', st.italic && 'font-style:italic', st.ls && `letter-spacing:${st.ls}px`, 'color:' + fg, 'text-align:center'])
      + `>${esc(t)}</td>`));
  }
  function rButton(b) {
    const href = buttonHref(sig, b), t = String(b.text || '').trim();
    if (!t || (!href && !edit)) return '';
    const st = b.st, size = st.size || th.size, bg = C(b.bg, 'bg'), fg = C(b.fg) || (bg ? readable(bg) : C('@text') || '#000000');
    return cell(b, inTable(b, `<td align="center"${bg ? ` bgcolor="${bg}"` : ''}`
      + sty([bg && 'background-color:' + bg, R(b.radius), `padding:${b.py}px ${b.px}px`, b.bdw && `border:${b.bdw}px solid ${C(b.bdc || '@primary', 'line') || '#333333'}`])
      + `>${A(href || '#', esc(t), J(['font-family:' + F(st.font), `font-size:${size}px`, `line-height:${Math.round(size * 1.3)}px`, st.weight >= 600 && 'font-weight:bold',
        st.italic && 'font-style:italic', st.upper && 'text-transform:uppercase', st.ls && `letter-spacing:${st.ls}px`, 'color:' + fg, 'text-decoration:none', 'display:inline-block']))}</td>`));
  }
  function rShapes(b) {
    const items = (b.items || []).filter(s => s.w > 0 && s.h > 0);
    if (!items.length) return '';
    const same = items.every(s => s.h === items[0].h);
    const one = s => { const c = C(s.color || '@primary', 'bg') || '#333333'; return `<td width="${s.w}" height="${s.h}" bgcolor="${c}"` + sty([`width:${s.w}px`, `height:${s.h}px`, 'background-color:' + c, R(s.r), 'font-size:0', 'line-height:0']) + '>&nbsp;</td>'; };
    const tds = items.map(s => same ? one(s) : `<td valign="bottom"><table ${TBL}><tr>${one(s)}</tr></table></td>`);
    return cell(b, inTable(b, tds.join(b.gap ? gapTd(b.gap) : '')), ['font-size:0', 'line-height:0']);
  }
  const RB = {text: rText, label: rLabel, image: rImage, social: rSocial, divider: rDivider, spacer: rSpacer, monogram: rMono, button: rButton, shapes: rShapes, qr: rQr};
  const rBlock = b => b.hidden || !RB[b.type] ? '' : RB[b.type](b);

  /* ---------- Filas y columnas ---------- */
  function rRow(r) {
    let cols = r.cols.map(c => {
      if (c.kind === 'vsep') return {c, sep: true};
      colAlign = c.align || '';
      const html = c.blocks.map(rBlock).join('');
      colAlign = '';
      return {c, html};
    });
    if (!edit) {            // sin contenido exportable: se descartan columnas vacías y separadores huérfanos
      cols = cols.filter(x => x.sep || x.html);
      cols = cols.filter((x, i, a) => !x.sep || (i > 0 && i < a.length - 1 && !a[i - 1].sep));
    }
    if (!cols.some(x => !x.sep)) return '';
    if (!edit && !cols.some(x => x.html)) return '';
    const bg = C(r.bg, 'bg'), open = `<tr><td${D('r', r.id)}${bg ? ` bgcolor="${bg}"` : ''}` + sty([pad(r.pad), bg && 'background-color:' + bg, ...bd(r.bd), R(r.radius)]) + '>';
    const only = cols.length === 1 ? cols[0].c : null;
    if (only && r.full !== false && !only.w && !only.bd && !only.radius && !C(only.bg) && !pad(only.pad))
      return open + `<table ${TBL} width="100%"${D('c', only.id)}${edit && !cols[0].html ? ' data-empty="1"' : ''}>${cols[0].html}</table></td></tr>`;
    const tds = cols.map(({c, sep, html}) => {
      if (sep) {
        const col = C(c.color || '@line', 'line') || '#cccccc', d = D('c', c.id);
        return (c.pad ? gapTd(c.pad, d) : '') + `<td${d} width="${c.thick}" bgcolor="${col}" style="width:${c.thick}px;background-color:${col};font-size:0;line-height:0">&nbsp;</td>` + (c.pad ? gapTd(c.pad, d) : '');
      }
      const bg = C(c.bg, 'bg'), va = c.valign || r.valign || 'top';
      return `<td${D('c', c.id)}${edit && !html ? ' data-empty="1"' : ''}${c.w ? ` width="${c.w}"` : ''} valign="${va}"${c.align ? ` align="${c.align}"` : ''}${bg ? ` bgcolor="${bg}"` : ''}`
        + sty([c.w && `width:${c.w}px`, 'vertical-align:' + va, pad(c.pad), bg && 'background-color:' + bg, ...bd(c.bd), R(c.radius)])
        + `><table ${TBL} width="100%">${html}</table></td>`;
    }).join('');
    return open + `<table ${TBL}${r.full !== false ? ' width="100%"' : ''}${r.full === false && r.align && r.align !== 'left' ? ` align="${r.align}"` : ''}><tr>${tds}</tr></table></td></tr>`;
  }

  const rows = sig.rows.map(rRow).join('');
  if (!rows) return out;
  const W = th.width, bg = C(th.colors.bg, 'bg'), wrap = J([pad(th.pad), bg && 'background-color:' + bg, ...bd(th.bd), R(th.radius)]);
  out.html = `<table ${TBL} width="${W}" style="width:${W}px;max-width:100%">`
    + (wrap ? `<tr><td${bg ? ` bgcolor="${bg}"` : ''} style="${wrap}"><table ${TBL} width="100%">${rows}</table></td></tr>` : rows) + '</table>';
  return out;
}

/* ---------- Versión de texto plano ---------- */
function renderText(sig) {
  const bi = sig.bilingual || {}, lines = [];
  const one = (f, b) => {
    const def = FIELD_TYPES[f.type];
    let t = String(f.value).trim().replace(/\s*\n\s*/g, ' ');
    if (def.kind === 'link' && safeUrl(f.url)) t += ': ' + safeUrl(f.url);
    if (bi.on && def.tr && String(f.alt || '').trim()) t += (bi.sep || ' / ') + f.alt.trim().replace(/\s*\n\s*/g, ' ');
    if (b.prefix && b.prefix !== 'none') { const p = f.label || def.pre; if (p) t = p + ' ' + t; }
    return t;
  };
  for (const r of sig.rows) {
    for (const c of r.cols) for (const b of c.blocks) {
      if (b.hidden) continue;
      if (b.type === 'text') {
        const fs = sig.fields.filter(f => b.bind.includes(f.type) && String(f.value || '').trim());
        if (!fs.length) continue;
        if (b.layout === 'inline' && !fs.some(f => CONTACT_TYPES.includes(f.type))) {
          let s = '';
          fs.forEach((f, i) => { if (i) s += fs[i - 1].type === 'title' || f.type === 'pronouns' ? ' ' : f.type === 'credentials' ? ', ' : (b.sep.trim() ? ' ' + b.sep.trim() + ' ' : ' '); s += f.type === 'pronouns' ? '(' + one(f, b) + ')' : one(f, b); });
          lines.push(s);
        } else fs.forEach(f => lines.push(one(f, b)));
      } else if (b.type === 'label' && b.text.trim()) lines.push(b.text.trim() + (safeUrl(b.url) ? ': ' + safeUrl(b.url) : ''));
      else if (b.type === 'social') sig.socials.filter(s => safeUrl(s.url)).forEach(s => lines.push(SOCIALS[s.net].n + ': ' + safeUrl(s.url)));
      else if (b.type === 'button' && b.text.trim() && buttonHref(sig, b)) lines.push(b.text.trim() + ': ' + buttonHref(sig, b));
      else if (b.type === 'image') sig.images.filter(im => im.role === b.role && safeUrl(im.link) && im.alt.trim()).slice(0, b.pick === 'all' ? 9 : 1).forEach(im => lines.push(im.alt.trim() + ': ' + safeUrl(im.link)));
    }
    lines.push('');
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ==========================================================================
   5. PLANTILLAS Y DATOS DE EJEMPLO
   Cada plantilla define un tema y una función que construye sus filas. Son puntos
   de partida: una vez aplicadas, todo se edita como cualquier otro diseño.
   ========================================================================== */
const tx = (bind, st, x) => mkBlock('text', Object.assign({bind: [].concat(bind), st: st || {}}, x));
const lb = (text, st, x) => mkBlock('label', Object.assign({text, st: st || {}}, x));
const im = (role, x, st) => mkBlock('image', Object.assign({role, st: st || {}}, x));
const so = (x, st) => mkBlock('social', Object.assign({st: st || {}}, x));
const dv = (x, st) => mkBlock('divider', Object.assign({st: st || {}}, x));
const sp = hh => mkBlock('spacer', {h: hh});
const mo = (x, st) => mkBlock('monogram', Object.assign({st: st || {}}, x));
const bt = (x, st) => mkBlock('button', Object.assign({st: st || {}}, x));
const sh = (items, x, st) => mkBlock('shapes', Object.assign({items, st: st || {}}, x));
const qrb = (x, st) => mkBlock('qr', Object.assign({st: st || {}}, x));
const col = mkCol, vs = mkSep, row = mkRow;
const B = (t, r, b, l, color, line) => ({t, r, b, l, color: color || '@line', line: line || 'solid'});
const P = (primary, accent, text, muted, line, bg) => ({primary, accent, text, muted, line, bg: bg || ''});

const TEMPLATE_GROUPS = [['all', 'Todas'], ['plain', 'Sin imágenes'], ['photo', 'Con fotografía'], ['logo', 'Con logotipo'], ['formal', 'Académicas e institucionales'], ['bold', 'Expresivas'], ['small', 'Compactas']];

const TEMPLATES = [
  {id: 'classic', name: 'Clásica con insignias', tags: ['photo', 'formal'], desc: 'Foto circular, datos apilados, filete vertical con redes en columna y fila de insignias al pie.',
    theme: {colors: P('#111827', '#0f6b78', '#111827', '#374151', '#0f6b78'), font: 'arial', size: 13, width: 520},
    rows: () => [
      row([
        col([im('photo', {w: 92, shape: 'circle'})], {w: 92}),
        col([
          tx('name', {size: 17, weight: 700, pad: [0, 0, 2, 0]}),
          tx(['role', 'company'], {size: 13}, {layout: 'inline', sep: ' - '}),
          tx(['email', 'address', 'web'], {size: 13}),
        ], {pad: [0, 0, 0, 14]}),
        vs({color: '@accent', thick: 2, pad: 12}),
        col([so({style: 'logo', colorMode: 'brand', size: 22, gap: 4, dir: 'v'})], {w: 20}),
      ], {full: false, valign: 'middle'}),
      row([col([im('cert', {pick: 'all', sizeBy: 'h', h: 56, gap: 10})])], {pad: [12, 0, 0, 0]}),
    ]},
  {id: 'minimal', name: 'Minimalista', tags: ['plain', 'small'], desc: 'Jerarquía mínima, una regla corta y contacto en una línea.',
    theme: {colors: P('#111827', '#111827', '#111827', '#6b7280', '#d1d5db'), font: 'arial', size: 13, width: 440},
    rows: () => [row([col([
      tx('name', {size: 15, weight: 700, pad: [0, 0, 2, 0]}),
      tx(['role', 'company'], {color: '@muted'}, {layout: 'inline', sep: ' · '}),
      dv({w: 28, color: '@text'}, {pad: [10, 0, 10, 0]}),
      tx(['phone', 'email'], {size: 12, color: '@muted'}, {layout: 'inline', sep: '   ·   '}),
    ])])]},

  {id: 'executive', name: 'Ejecutivo', tags: ['photo'], desc: 'Retrato, filete vertical dorado y nombre en serif.',
    theme: {colors: P('#1b2a41', '#8a6a2f', '#1f2933', '#667085', '#d9d4c7'), font: 'arial', size: 13, width: 540},
    rows: () => [row([
      col([im('photo', {w: 88, shape: 'rounded', radius: 4})], {w: 88}),
      vs({color: '@accent', thick: 2, pad: 16}),
      col([
        tx(['title', 'name', 'credentials'], {font: 'georgia', size: 19, color: '@primary', pad: [0, 0, 3, 0]}, {layout: 'inline'}),
        tx('role', {size: 11, upper: true, ls: 1.1, color: '@muted', pad: [0, 0, 8, 0]}),
        tx(['company', 'dept'], {size: 12, weight: 700, color: '@primary', pad: [0, 0, 5, 0]}, {layout: 'inline', sep: ' · '}),
        tx(['phone', 'email', 'web'], {size: 12}, {prefix: 'short', layout: 'inline', sep: '    '}),
        so({style: 'outline-square', size: 22, gap: 6, color: '@primary'}, {pad: [10, 0, 0, 0]}),
      ]),
    ], {valign: 'middle'})]},

  {id: 'corporate', name: 'Corporativo', tags: ['logo', 'formal'], desc: 'Logotipo, barra de marca con redes y aviso legal.',
    theme: {colors: P('#0b3c5d', '#1d70a2', '#1d2731', '#5c6b73', '#d9e2ec'), font: 'arial', size: 13, width: 540},
    rows: () => [
      row([col([im('logo', {w: 116})], {w: 116, valign: 'middle'}), vs({color: '@primary', thick: 3, pad: 14}), col([
        tx(['title', 'name', 'credentials'], {size: 16, weight: 700, color: '@primary'}, {layout: 'inline'}),
        tx('role', {size: 12, color: '@muted'}),
        tx('dept', {size: 12, color: '@muted', pad: [0, 0, 8, 0]}),
        tx(['phone', 'email', 'address'], {size: 12}, {prefix: 'label', prefixColor: '@primary'}),
      ])], {pad: [0, 0, 12, 0]}),
      row([col([tx('web', {size: 12, weight: 700, color: '#ffffff'})], {valign: 'middle'}),
        col([so({style: 'mono', color: '#ffffff', size: 20, gap: 4}, {align: 'right'})], {align: 'right', valign: 'middle'})], {bg: '@primary', pad: [5, 12, 5, 12]}),
      row([col([tx('legal', {size: 10, color: '@muted', lh: 1.35})])], {pad: [8, 0, 0, 0]}),
    ]},

  {id: 'academic', name: 'Académico', tags: ['logo', 'formal'], desc: 'Serif, filete doble, afiliación y perfiles de investigación.',
    theme: {colors: P('#5b1a1a', '#7a5c14', '#222222', '#595959', '#c9c2b8'), font: 'georgia', size: 13, width: 500},
    rows: () => [
      row([col([
        tx(['title', 'name', 'credentials'], {size: 18, color: '@primary', pad: [0, 0, 2, 0]}, {layout: 'inline'}),
        tx('role', {italic: true, size: 13, pad: [0, 0, 6, 0]}),
        tx(['dept', 'company'], {size: 13}),
      ]), col([im('logo', {w: 88}, {align: 'right'})], {w: 100, align: 'right'})], {bd: B(3, 0, 0, 0, '@primary', 'double'), pad: [10, 0, 10, 0]}),
      row([col([
        tx(['email', 'web', 'phone'], {size: 12}, {prefix: 'label', prefixColor: '@primary'}),
        so({style: 'names', color: '@primary', sep: '  ·  '}, {size: 12, italic: true, pad: [6, 0, 0, 0]}),
      ])], {bd: B(1, 0, 0, 0), pad: [8, 0, 0, 0]}),
    ]},

  {id: 'tech', name: 'Tecnológico', tags: ['plain', 'bold'], desc: 'Monoespaciada, cabecera oscura tipo terminal y pares clave: valor.',
    theme: {colors: P('#0d1117', '#1a7f37', '#24292f', '#57606a', '#d0d7de'), font: 'courier', size: 12, width: 480},
    rows: () => [
      row([col([
        lb('$ whoami', {size: 11, color: '#7ee787'}),
        tx('name', {size: 16, weight: 700, color: '#ffffff'}),
        tx('role', {size: 12, color: '#b1bac4'}),
      ])], {bg: '@primary', pad: [10, 14, 10, 14]}),
      row([col([
        tx(['email', 'web', 'phone', 'whatsapp'], {size: 12, lh: 1.6}, {prefix: 'code'}),
        so({style: 'outline-square', size: 22, gap: 6, color: '@text'}, {pad: [8, 0, 0, 0]}),
      ])], {pad: [10, 14, 12, 14], bd: B(0, 1, 1, 1)}),
    ]},

  {id: 'stem', name: 'STEM', tags: ['plain', 'formal'], desc: 'Monograma, código QR, áreas como etiquetas y datos en retícula.',
    theme: {colors: P('#0f4c5c', '#b4500b', '#1b1b1e', '#5f6b6d', '#cfd8dc'), font: 'verdana', size: 12, width: 540},
    rows: () => [
      row([col([mo({size: 56, bg: '@primary'})], {w: 56}), col([
        tx(['title', 'name', 'credentials'], {size: 16, weight: 700, color: '@primary'}, {layout: 'inline'}),
        tx('role', {size: 12, color: '@muted', pad: [2, 0, 0, 0]}),
      ], {pad: [0, 12, 0, 12]}), col([qrb({size: 60, from: 'web'}, {align: 'right'})], {w: 60, align: 'right'})], {valign: 'middle'}),
      row([col([tx('extra', {size: 10, upper: true, ls: .5, color: '@primary'}, {layout: 'chips', chipColor: '@primary'})])], {pad: [10, 0, 10, 0]}),
      row([
        col([lb('Contacto', {size: 10, weight: 700, color: '@accent', pad: [0, 0, 2, 0]}), tx(['email', 'phone'], {size: 12})], {pad: [8, 12, 0, 0], w: 250}),
        col([lb('Institución', {size: 10, weight: 700, color: '@accent', pad: [0, 0, 2, 0]}), tx(['company', 'dept'], {size: 12})], {pad: [8, 0, 0, 12], bd: B(0, 0, 0, 1)}),
      ], {bd: B(2, 0, 0, 0, '@accent')}),
    ]},

  {id: 'editorial', name: 'Editorial', tags: ['plain', 'bold'], desc: 'Nombre grande en serif entre filetes y datos en tres columnas.',
    theme: {colors: P('#111111', '#b5121b', '#111111', '#666666', '#111111'), font: 'georgia', size: 13, width: 540},
    rows: () => {
      const cap = t => lb(t, {font: 'arial', size: 10, weight: 700, color: '@accent', pad: [0, 0, 3, 0]});
      return [
        row([col([tx('name', {size: 28, lh: 1.1, pad: [0, 0, 4, 0]}), tx('role', {italic: true, size: 14, color: '@muted'})])], {bd: B(1, 0, 1, 0), pad: [14, 0, 14, 0]}),
        row([
          col([cap('Contacto'), tx(['phone', 'email'], {size: 12})], {w: 196, pad: [10, 14, 0, 0]}),
          col([cap('Institución'), tx(['company', 'dept'], {size: 12})], {pad: [10, 14, 0, 0]}),
          col([cap('En línea'), tx(['web', 'link'], {size: 12})], {w: 164, pad: [10, 0, 0, 0]}),
        ]),
      ];
    }},

  {id: 'swiss', name: 'Suizo', tags: ['plain', 'formal'], desc: 'Retícula estricta: rótulos a la izquierda, datos a la derecha y un acento rojo.',
    theme: {colors: P('#000000', '#d0021b', '#000000', '#6b6b6b', '#bdbdbd'), font: 'helvetica', size: 12, width: 480},
    rows: () => {
      const spec = (t, block) => row([col([lb(t, {size: 11, color: '@muted'})], {w: 96}), col([block])], {bd: B(1, 0, 0, 0), pad: [6, 0, 6, 0]});
      return [
        row([col([tx('name', {size: 22, weight: 700, lh: 1.1, ls: -.4}), tx('role', {size: 13, pad: [4, 0, 0, 0]})]),
          col([sh([{w: 14, h: 14, color: '@accent', r: 0}], {}, {align: 'right'})], {w: 14, align: 'right'})], {bd: B(4, 0, 0, 0, '@primary'), pad: [10, 0, 14, 0]}),
        spec('Institución', tx(['company', 'dept'], {size: 12})),
        spec('Contacto', tx(['phone', 'email', 'web'], {size: 12})),
        spec('Redes', so({style: 'names', sep: '   '}, {size: 12})),
      ];
    }},

  {id: 'bauhaus', name: 'Bauhaus', tags: ['plain', 'bold'], desc: 'Círculo, cuadrado y barra en colores primarios; nombre en mayúsculas.',
    theme: {colors: P('#1d4e89', '#d62828', '#111111', '#555555', '#111111'), font: 'trebuchet', size: 12, width: 540},
    rows: () => [
      row([col([sh([{w: 28, h: 28, color: '@accent', r: 14}, {w: 28, h: 28, color: '#f4b400', r: 0}, {w: 72, h: 28, color: '@primary', r: 0}], {gap: 6})])], {pad: [0, 0, 12, 0]}),
      row([col([tx('name', {size: 20, weight: 700, upper: true, ls: 1.5, lh: 1.15}), tx('role', {size: 11, upper: true, ls: 1, color: '@muted', pad: [4, 0, 0, 0]})])], {pad: [0, 0, 12, 0]}),
      row([col([tx(['email', 'phone', 'web'], {size: 11, color: '#ffffff'}, {layout: 'inline', sep: '   /   '})])], {bg: '#111111', pad: [8, 12, 8, 12]}),
    ]},

  {id: 'geometric', name: 'Geométrico', tags: ['plain', 'bold'], desc: 'Bloque de color con monograma circular y franja segmentada al pie.',
    theme: {colors: P('#2b2d42', '#b5532a', '#2b2d42', '#6c757d', '#c9cad1'), font: 'tahoma', size: 12, width: 520},
    rows: () => [
      row([
        col([mo({size: 60, shape: 'circle', bg: '@accent'}, {align: 'center'}), sp(10),
          sh([{w: 14, h: 4, color: '#ffffff', r: 0}, {w: 14, h: 4, color: '@accent', r: 0}, {w: 14, h: 4, color: '#ffffff', r: 0}], {gap: 4}, {align: 'center'})],
        {w: 92, bg: '@primary', pad: [16, 14, 16, 14], align: 'center', valign: 'middle'}),
        col([
          tx(['title', 'name'], {size: 17, weight: 700, color: '@primary'}, {layout: 'inline'}),
          tx('role', {size: 12, color: '@muted', pad: [2, 0, 0, 0]}),
          dv({w: 40, thick: 3, color: '@accent'}, {pad: [8, 0, 8, 0]}),
          tx(['phone', 'email', 'web'], {size: 12}),
        ], {pad: [10, 0, 10, 16], valign: 'middle'}),
      ]),
      row([col([sh([{w: 260, h: 6, color: '@primary', r: 0}, {w: 130, h: 6, color: '@accent', r: 0}, {w: 130, h: 6, color: '@line', r: 0}], {gap: 0})])]),
    ]},

  {id: 'mono', name: 'Monocromático', tags: ['plain', 'small'], desc: 'Solo negro y grises: nombre en negativo y bandas tonales.',
    theme: {colors: P('#111111', '#111111', '#333333', '#555555', '#cfcfcf'), font: 'arial', size: 12, width: 500},
    rows: () => [
      row([col([tx('name', {size: 14, weight: 700, upper: true, ls: 1.6, color: '#ffffff'})])], {bg: '#111111', pad: [8, 12, 8, 12]}),
      row([col([tx(['role', 'company'], {size: 12, color: '#333333'}, {layout: 'inline', sep: ' — '})])], {bg: '#eeeeee', pad: [8, 12, 8, 12]}),
      row([col([tx(['phone', 'email', 'web'], {size: 11, color: '#555555'}, {layout: 'inline', sep: '  |  '})])], {pad: [8, 12, 0, 12]}),
    ]},

  {id: 'creative', name: 'Creativo', tags: ['photo', 'bold'], desc: 'Fondo de color pleno, retrato circular y botón para agendar.',
    theme: {colors: P('#b83a1b', '#ffd166', '#ffffff', '#ffede6', '#e58a70', '#b83a1b'), font: 'trebuchet', size: 13, width: 480, pad: [18, 20, 18, 20], radius: 10},
    rows: () => [
      row([col([
        tx('name', {size: 22, weight: 700, lh: 1.15}),
        tx('role', {size: 13, color: '@muted', pad: [3, 0, 12, 0]}),
        bt({text: 'Agendar una reunión', from: 'calendar', bg: '#ffffff', fg: '@primary', radius: 16}),
      ], {valign: 'middle'}), col([im('photo', {w: 84, shape: 'circle', bdw: 3, bdc: '#ffffff'}, {align: 'right'})], {w: 96, align: 'right', valign: 'middle'})]),
      row([col([so({style: 'outline-circle', color: '#ffffff', size: 26, gap: 6})], {valign: 'middle'}),
        col([tx('email', {size: 12, align: 'right'})], {align: 'right', valign: 'middle'})], {pad: [14, 0, 0, 0]}),
    ]},

  {id: 'institutional', name: 'Institucional', tags: ['logo', 'formal'], desc: 'Encabezado con logotipo, cuerpo a dos columnas y pie con aviso legal.',
    theme: {colors: P('#1e4d2b', '#8a6d1a', '#1f2a24', '#5b665f', '#d5ddd7'), font: 'tahoma', size: 12, width: 560, bd: B(1, 1, 1, 1)},
    rows: () => [
      row([col([im('logo', {sizeBy: 'h', h: 36})], {valign: 'middle'}), col([
        tx('company', {size: 11, weight: 700, upper: true, ls: 1.2, color: '@primary', align: 'right'}),
        tx('dept', {size: 11, color: '@muted', align: 'right'}),
      ], {align: 'right', valign: 'middle'})], {bg: '#f3f6f4', pad: [10, 14, 10, 14], bd: B(0, 0, 3, 0, '@primary')}),
      row([col([
        tx(['title', 'name', 'credentials'], {size: 16, weight: 700, color: '@primary'}, {layout: 'inline'}),
        tx('role', {size: 12, color: '@muted', pad: [2, 0, 0, 0]}),
      ]), col([tx(['phone', 'email', 'web'], {size: 12, align: 'right'})], {align: 'right', w: 210})], {pad: [12, 14, 12, 14]}),
      row([col([tx('address', {size: 11, color: '@muted'}), tx('legal', {size: 10, color: '@muted', lh: 1.35, pad: [4, 0, 0, 0]})])], {bg: '#f3f6f4', pad: [8, 14, 8, 14]}),
    ]},

  {id: 'elegant', name: 'Elegante', tags: ['bold'], desc: 'Centrada, con firma manuscrita, filetes cortos y versalitas espaciadas.',
    theme: {colors: P('#2c2a29', '#8a6f47', '#2c2a29', '#6f6963', '#d8cfc4'), font: 'palatino', size: 13, width: 440},
    rows: () => [row([col([
      im('sign', {w: 150}, {align: 'center', pad: [0, 0, 6, 0]}),
      dv({w: 56, color: '@accent'}, {align: 'center', pad: [0, 0, 12, 0]}),
      tx('name', {size: 15, upper: true, ls: 3.5, color: '@primary', align: 'center'}),
      tx('role', {italic: true, size: 13, color: '@muted', align: 'center', pad: [4, 0, 12, 0]}),
      dv({w: 56, color: '@accent'}, {align: 'center', pad: [0, 0, 10, 0]}),
      tx(['phone', 'email'], {size: 11, ls: .4, align: 'center'}, {layout: 'inline', sep: '   ·   '}),
      tx('web', {size: 10, ls: 1.5, upper: true, color: '@accent', align: 'center', pad: [4, 0, 0, 0]}),
    ], {align: 'center'})])]},

  {id: 'typographic', name: 'Tipográfico', tags: ['plain', 'bold'], desc: 'El nombre como protagonista, a gran tamaño y sin adornos.',
    theme: {colors: P('#0a0a0a', '#c2410c', '#0a0a0a', '#5f5f5f', '#d4d4d4'), font: 'helvetica', size: 12, width: 520},
    rows: () => [row([col([
      tx('name', {size: 34, weight: 700, lh: 1.04, ls: -1}),
      tx('role', {size: 14, weight: 700, color: '@accent', pad: [8, 0, 10, 0]}),
      tx(['email', 'phone', 'web'], {size: 12, color: '@muted'}, {layout: 'inline', sep: '     '}),
    ])])]},

  {id: 'horizontal', name: 'Horizontal', tags: ['logo', 'small'], desc: 'Una sola franja: logotipo, nombre y contacto separados por filetes.',
    theme: {colors: P('#1f2937', '#1d4ed8', '#1f2937', '#6b7280', '#d1d5db'), font: 'arial', size: 12, width: 600},
    rows: () => [row([
      col([im('logo', {w: 76})], {w: 76}), vs({pad: 12}),
      col([tx('name', {size: 14, weight: 700, color: '@primary'}), tx('role', {size: 11, color: '@muted'})]), vs({pad: 12}),
      col([tx(['phone', 'whatsapp'], {size: 11}, {prefix: 'short'})], {w: 112}), vs({pad: 12}),
      col([tx(['email', 'web'], {size: 11}, {prefix: 'short'})], {w: 168}),
    ], {valign: 'middle', bd: B(1, 0, 1, 0), pad: [10, 0, 10, 0]})]},

  {id: 'vertical', name: 'Vertical', tags: ['photo'], desc: 'Columna angosta y centrada, pensada para pantallas de teléfono.',
    theme: {colors: P('#3d405b', '#a34a2e', '#3d405b', '#6b6d85', '#dcdce4'), font: 'verdana', size: 11, width: 240},
    rows: () => [row([col([
      im('photo', {w: 88, shape: 'circle'}, {align: 'center', pad: [0, 0, 10, 0]}),
      tx('name', {size: 14, weight: 700, color: '@primary', align: 'center'}),
      tx('pronouns', {size: 10, color: '@muted', align: 'center'}),
      tx('role', {size: 11, color: '@muted', align: 'center', pad: [4, 0, 0, 0]}),
      dv({w: 32, thick: 2, color: '@accent'}, {align: 'center', pad: [10, 0, 10, 0]}),
      tx(['phone', 'email', 'web'], {size: 11, lh: 1.6, align: 'center'}),
      so({style: 'solid-circle', size: 24, gap: 6, color: '@primary'}, {align: 'center', pad: [10, 0, 0, 0]}),
    ], {align: 'center'})])]},

  {id: 'photo', name: 'Con fotografía', tags: ['photo'], desc: 'Retrato circular grande con aro de color y saludo en cursiva.',
    theme: {colors: P('#264653', '#1f7a70', '#22313a', '#5d6b73', '#d7dee2'), font: 'trebuchet', size: 13, width: 520},
    rows: () => [row([
      col([im('photo', {w: 104, shape: 'circle', bdw: 3, bdc: '@accent'})], {w: 110}),
      col([
        lb('Saludos cordiales,', {italic: true, size: 12, color: '@muted', pad: [0, 0, 4, 0]}),
        tx('name', {size: 19, weight: 700, color: '@primary', lh: 1.2}),
        tx(['role', 'company'], {size: 12, color: '@muted'}, {layout: 'inline', sep: ' · '}),
        dv({thick: 2, color: '@accent'}, {pad: [8, 0, 8, 0]}),
        tx(['phone', 'email'], {size: 12}, {layout: 'inline', sep: '    ', prefix: 'short'}),
        tx('web', {size: 12, weight: 700, color: '@accent', pad: [2, 0, 0, 0]}),
      ], {pad: [0, 0, 0, 18], valign: 'middle'}),
    ], {valign: 'middle'})]},

  {id: 'logo', name: 'Con logotipo', tags: ['logo'], desc: 'Texto a la izquierda, logotipo a la derecha y subrayado grueso.',
    theme: {colors: P('#0b3c5d', '#1d70a2', '#1d2731', '#5c6b73', '#d9e2ec'), font: 'arial', size: 13, width: 520},
    rows: () => [
      row([col([
        tx(['name', 'credentials'], {size: 16, weight: 700, color: '@primary'}, {layout: 'inline'}),
        tx('role', {size: 12, color: '@muted', pad: [2, 0, 8, 0]}),
        tx(['phone', 'email', 'web'], {size: 12}, {prefix: 'label', prefixColor: '@primary'}),
      ]), col([im('logo', {w: 128}, {align: 'right'})], {w: 140, align: 'right', valign: 'bottom'})], {pad: [0, 0, 10, 0], bd: B(0, 0, 3, 0, '@accent')}),
      row([col([tx('address', {size: 11, color: '@muted'})], {valign: 'middle'}),
        col([so({style: 'solid-rounded', size: 20, gap: 4, color: '@primary'}, {align: 'right'})], {w: 130, align: 'right', valign: 'middle'})], {pad: [8, 0, 0, 0]}),
    ]},

  {id: 'multi', name: 'Con múltiples instituciones', tags: ['logo', 'formal'], desc: 'Una franja con los logotipos de todas las instituciones cargadas.',
    theme: {colors: P('#1b2a41', '#33658a', '#1f2933', '#5f6b7a', '#d5dbe3'), font: 'arial', size: 13, width: 560},
    rows: () => [
      row([col([
        tx(['title', 'name', 'credentials'], {size: 16, weight: 700, color: '@primary'}, {layout: 'inline'}),
        tx('role', {size: 12, pad: [2, 0, 0, 0]}),
        tx(['company', 'dept'], {size: 12, color: '@muted'}, {layout: 'inline', sep: ' · '}),
      ])], {pad: [0, 0, 10, 0]}),
      row([col([lb('Integrante de', {size: 10, color: '@muted'})], {w: 86, valign: 'middle'}),
        col([im('logo', {pick: 'all', sizeBy: 'h', h: 34, gap: 22})], {valign: 'middle'})], {bd: B(1, 0, 1, 0), pad: [10, 0, 10, 0]}),
      row([col([tx(['phone', 'email', 'web'], {size: 12}, {layout: 'inline', sep: '   ·   '})])], {pad: [10, 0, 0, 0]}),
    ]},

  {id: 'certs', name: 'Con certificaciones', tags: ['formal'], desc: 'Columna lateral con las insignias de certificaciones y reconocimientos.',
    theme: {colors: P('#14342b', '#8a6a2f', '#1c2b26', '#5a6964', '#d4dcd8'), font: 'georgia', size: 13, width: 540},
    rows: () => [row([
      col([
        tx(['name', 'credentials'], {size: 17, color: '@primary'}, {layout: 'inline'}),
        tx('role', {font: 'arial', size: 12, color: '@muted', pad: [2, 0, 8, 0]}),
        tx(['phone', 'email', 'web'], {font: 'arial', size: 12}, {prefix: 'short'}),
      ]),
      vs({pad: 16}),
      col([lb('Certificaciones', {font: 'arial', size: 10, color: '@muted', pad: [0, 0, 6, 0]}), im('cert', {pick: 'all', sizeBy: 'h', h: 46, gap: 8})], {w: 162}),
    ])]},

  {id: 'banner', name: 'Con banner inferior', tags: ['photo', 'bold'], desc: 'Datos compactos y un banner promocional enlazado a todo el ancho.',
    theme: {colors: P('#1b2a41', '#b4500b', '#1f2933', '#5f6b7a', '#d5dbe3'), font: 'arial', size: 13, width: 520},
    rows: () => [
      row([col([im('photo', {w: 56, shape: 'rounded', radius: 6})], {w: 56}), col([
        tx('name', {size: 15, weight: 700, color: '@primary'}),
        tx(['role', 'company'], {size: 12, color: '@muted'}, {layout: 'inline', sep: ' · '}),
        tx(['phone', 'email'], {size: 12, pad: [4, 0, 0, 0]}, {layout: 'inline', sep: '   ·   ', linkColor: '@primary'}),
      ], {pad: [0, 0, 0, 12]})], {valign: 'middle'}),
      row([col([im('banner', {w: 520})])], {pad: [12, 0, 0, 0]}),
    ]},

  {id: 'compact', name: 'Ultracompacto', tags: ['plain', 'small'], desc: 'Una sola línea para respuestas y reenvíos.',
    theme: {colors: P('#111827', '#1d4ed8', '#111827', '#5b6472', '#c5cad3'), font: 'arial', size: 12, width: 500},
    rows: () => [row([
      col([tx('name', {size: 12, weight: 700})]), vs({pad: 8}),
      col([tx(['phone', 'email'], {size: 12, color: '@muted'}, {layout: 'inline', sep: ' · '})]),
    ], {full: false, valign: 'middle', bd: B(0, 0, 0, 2, '@accent'), pad: [1, 0, 1, 8]})]},

  {id: 'brand', name: 'Marca personal', tags: ['logo', 'bold'], desc: 'Logotipo propio, lema destacado, botón de reserva y redes.',
    theme: {colors: P('#0b525b', '#9a3412', '#16282b', '#566669', '#d3dcdd'), font: 'trebuchet', size: 13, width: 500},
    rows: () => [
      row([col([im('plogo', {w: 64})], {w: 64}), col([
        tx('name', {size: 20, weight: 700, color: '@primary', lh: 1.15}),
        tx('extra', {size: 12, weight: 700, color: '@accent', pad: [3, 0, 0, 0]}),
      ], {pad: [0, 0, 0, 14]})], {valign: 'middle'}),
      row([col([tx('role', {size: 13}), tx(['web', 'email'], {size: 12, color: '@muted', pad: [2, 0, 0, 0]}, {layout: 'inline', sep: '   ·   '})])], {pad: [12, 0, 12, 0]}),
      row([col([bt({text: 'Agendar una reunión', from: 'calendar', bg: '@primary', radius: 4})], {valign: 'middle'}),
        col([so({style: 'solid-rounded', size: 26, gap: 6, color: '@primary'}, {align: 'right'})], {align: 'right', valign: 'middle'})]),
    ]},
];

/* ---------- Datos ficticios de ejemplo ---------- */
function sampleData() {
  return {
    fields: [
      mkField('title', 'Ing.'), mkField('name', 'Valentina Sosa Brandt'), mkField('credentials', 'MSc.'), mkField('pronouns', 'ella', {alt: 'she/her'}),
      mkField('role', 'Docente e investigadora en robótica educativa', {alt: 'Lecturer and researcher in educational robotics'}),
      mkField('dept', 'Departamento de Ciencia y Tecnología', {alt: 'Department of Science and Technology'}),
      mkField('company', 'Instituto Nova'),
      mkField('phone', '+598 2 555 0142'), mkField('whatsapp', '+598 99 555 014'),
      mkField('email', 'vsosa@institutonova.example'), mkField('web', 'www.institutonova.example'),
      mkField('address', 'Av. de las Ciencias 1234, Montevideo, Uruguay'),
      mkField('link', 'Portafolio de proyectos', {url: 'https://proyectos.institutonova.example', alt: 'Project portfolio'}),
      mkField('extra', 'Ingeniería · Educación STEM · Divulgación científica', {alt: 'Engineering · STEM education · Science outreach'}),
      mkField('legal', 'Este mensaje y sus adjuntos pueden contener información confidencial. Si lo recibió por error, avise al remitente y elimínelo.',
        {alt: 'This message and its attachments may contain confidential information. If you received it by mistake, please notify the sender and delete it.'}),
    ],
    socials: [
      mkSocial('linkedin', 'https://www.linkedin.com/in/valentina-sosa-demo'), mkSocial('github', 'https://github.com/vsosa-demo'),
      mkSocial('orcid', 'https://orcid.org/0000-0002-1825-0097'), mkSocial('scholar', 'https://scholar.google.com/citations?user=demo'),
      mkSocial('calendar', 'https://agenda.institutonova.example/valentina'),
    ],
  };
}

/* ---------- Imágenes de demostración, dibujadas en el navegador ---------- */
let _demoCache = null;
function demoImages() {
  if (!_demoCache) {
    const navy = '#1b2a41', teal = '#1f7a70', gold = '#c8963e';
    const spaced = (g, t, x, y, gap) => { for (const ch of t) { g.fillText(ch, x, y); x += g.measureText(ch).width + gap; } };
    const mk = (role, w, hh, alt, draw, x) => {
      const c = document.createElement('canvas'); c.width = w; c.height = hh;
      const g = c.getContext('2d'); g.textBaseline = 'middle'; draw(g, w, hh);
      const d = c.toDataURL('image/png');
      return mkImage(role, Object.assign({local: d, w, h: hh, bytes: dataBytes(d), alt, name: 'demo-' + role + '.png'}, x));
    };
    const badge = (bg, ring, big, small, shape) => (g, w) => {
      const c = w / 2;
      g.fillStyle = bg; g.beginPath();
      if (shape === 'hex') for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2; g[i ? 'lineTo' : 'moveTo'](c + 66 * Math.cos(a), c + 66 * Math.sin(a)); }
      else if (shape === 'shield') { g.moveTo(14, 10); g.lineTo(126, 10); g.lineTo(126, 78); g.quadraticCurveTo(126, 118, 70, 134); g.quadraticCurveTo(14, 118, 14, 78); }
      else g.arc(c, c, 66, 0, 7);
      g.closePath(); g.fill();
      g.strokeStyle = ring; g.lineWidth = 4; g.beginPath(); g.arc(c, c - (shape === 'shield' ? 6 : 0), 48, 0, 7); g.stroke();
      g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.font = 'bold 30px Arial'; g.fillText(big, c, c - 8 - (shape === 'shield' ? 6 : 0));
      g.font = '13px Arial'; g.fillText(small, c, c + 16 - (shape === 'shield' ? 6 : 0));
    };
    _demoCache = [
      mk('photo', 240, 240, 'Retrato de Valentina Sosa Brandt', (g, w, hh) => {
        g.fillStyle = '#d9e4ec'; g.fillRect(0, 0, w, hh);
        g.fillStyle = '#bccddb'; g.beginPath(); g.arc(194, 50, 36, 0, 7); g.fill();
        g.fillStyle = navy; g.beginPath(); g.arc(120, 98, 46, 0, 7); g.fill();
        g.beginPath(); g.ellipse(120, 252, 94, 88, 0, 0, 7); g.fill();
        g.fillStyle = gold; g.fillRect(96, 170, 48, 6);
      }),
      mk('logo', 360, 120, 'Instituto Nova', g => {
        g.fillStyle = navy; g.fillRect(8, 24, 72, 72);
        g.fillStyle = teal; g.beginPath(); g.moveTo(8, 96); g.arc(8, 96, 72, -Math.PI / 2, 0); g.closePath(); g.fill();
        g.fillStyle = gold; g.beginPath(); g.arc(62, 42, 9, 0, 7); g.fill();
        g.fillStyle = navy; g.font = 'bold 16px Arial'; spaced(g, 'INSTITUTO', 98, 42, 3.5);
        g.font = 'bold 46px Arial'; g.fillText('NOVA', 95, 78);
      }),
      mk('logo', 330, 120, 'Red STEM Sur', g => {
        g.globalAlpha = .88;
        [[34, 70, teal], [62, 70, gold], [48, 44, navy]].forEach(([x, y, c]) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, 24, 0, 7); g.fill(); });
        g.globalAlpha = 1; g.fillStyle = navy; g.font = 'bold 32px Arial'; g.fillText('Red STEM Sur', 102, 50);
        g.font = '15px Arial'; g.fillStyle = '#4a5a6a'; g.fillText('Educación en red', 103, 82);
      }),
      mk('plogo', 160, 160, 'Logotipo de Valentina Sosa', (g, w) => {
        g.fillStyle = navy; g.beginPath(); g.arc(80, 80, 78, 0, 7); g.fill();
        g.strokeStyle = gold; g.lineWidth = 5; g.beginPath(); g.arc(80, 80, 64, -2.2, 1.2); g.stroke();
        g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.font = 'bold 58px Georgia'; g.fillText('VS', w / 2, 84);
      }),
      mk('sign', 360, 120, 'Firma manuscrita', g => {
        g.strokeStyle = navy; g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
        g.moveTo(18, 78); g.bezierCurveTo(40, 6, 64, 10, 54, 70); g.bezierCurveTo(50, 104, 84, 30, 98, 56);
        g.bezierCurveTo(108, 76, 96, 92, 118, 64); g.bezierCurveTo(130, 48, 136, 84, 150, 66); g.bezierCurveTo(166, 44, 170, 90, 190, 62);
        g.bezierCurveTo(206, 40, 216, 14, 208, 60); g.bezierCurveTo(204, 92, 236, 50, 252, 64); g.bezierCurveTo(274, 82, 300, 40, 342, 46); g.stroke();
        g.lineWidth = 1.8; g.beginPath(); g.moveTo(44, 102); g.bezierCurveTo(120, 90, 220, 94, 318, 86); g.stroke();
      }),
      mk('cert', 140, 140, 'Certificación: docente STEM', badge(teal, '#bfe3dc', 'STEM', 'docente')),
      mk('cert', 140, 140, 'Certificación: fabricación digital', badge(navy, gold, 'FAB', 'digital', 'hex')),
      mk('cert', 140, 140, 'Reconocimiento: gestión de proyectos', badge('#8a5a14', '#f1d9a7', 'GP', 'proyectos', 'shield')),
      mk('banner', 1040, 240, 'Jornadas de Robótica Educativa 2027: inscripciones abiertas', (g, w, hh) => {
        g.fillStyle = navy; g.fillRect(0, 0, w, hh);
        g.fillStyle = teal; g.beginPath(); g.arc(990, 250, 150, 0, 7); g.fill();
        g.fillStyle = gold; g.fillRect(926, 34, 54, 54);
        g.fillStyle = '#ffffff'; g.font = 'bold 42px Arial'; g.fillText('Jornadas de Robótica Educativa 2027', 48, 96);
        g.fillStyle = '#cfe0ea'; g.font = '26px Arial'; g.fillText('Inscripciones abiertas hasta el 30 de abril', 48, 156);
      }, {link: 'https://jornadas.institutonova.example'}),
    ];
  }
  return _demoCache.map(i => Object.assign({}, i, {id: uid('i')}));
}

/* ---------- Construcción y cambio de plantilla ---------- */
const tplById = id => TEMPLATES.find(t => t.id === id) || TEMPLATES[0];
function buildSig({name, profile = 'profesional', tpl, data = 'sample', from} = {}) {
  const prof = PROFILES[profile] || PROFILES.profesional, t = tplById(tpl || prof.tpl);
  let fields, images, socials;
  if (data === 'copy' && from) { fields = from.fields.map(reId); images = from.images.map(reId); socials = from.socials.map(reId); }
  else if (data === 'empty') { fields = ['name', 'role', 'company', 'phone', 'email', 'web'].map(k => mkField(k)); images = []; socials = []; }
  else { const d = sampleData(); fields = d.fields; socials = d.socials; images = demoImages(); }
  return normSig({
    id: uid('s'), name: name || 'Firma ' + prof.n.toLowerCase(), profile, templateId: t.id, updated: Date.now(), fields, images, socials,
    theme: Object.assign(defaultTheme(), clone(t.theme)), bilingual: Object.assign(defaultBilingual(), {on: !!prof.bi}), rows: t.rows(),
  });
}
function applyTemplate(s, id, keepColors) {
  const t = tplById(id), colors = s.theme.colors;
  s.theme = Object.assign(defaultTheme(), clone(t.theme));
  if (keepColors) s.theme.colors = colors;
  s.rows = t.rows(); s.templateId = t.id;
}

/* ==========================================================================
   6. ESTADO, GUARDADO AUTOMÁTICO E HISTORIAL
   ========================================================================== */
const STORE_KEY = 'gst-firmas';
const App = {state: null, sel: null, hist: new Map(), diag: null, saveErr: false, sigSize: {w: 0, h: 0}};

const sig = () => App.state.sigs.find(s => s.id === App.state.activeId) || App.state.sigs[0];
const findBlock = id => findBlockIn(sig(), id);
const findCol = id => findColIn(sig(), id);
const findRow = id => findRowIn(sig(), id);

function normUi(u) {
  u = u && typeof u === 'object' ? u : {};
  const dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches, open = {};
  if (u.open && typeof u.open === 'object') for (const k in u.open) if (/^[\w-]{1,30}$/.test(k)) open[k] = !!u.open[k];
  return {
    theme: E_(u.theme, ['light', 'dark'], dark ? 'dark' : 'light'), leftTab: E_(u.leftTab, ['data', 'img', 'soc', 'add'], 'data'),
    rightTab: E_(u.rightTab, ['design', 'el', 'layers', 'diag'], 'design'), client: E_(u.client, ['gmail', 'outlook', 'apple'], 'gmail'),
    device: E_(u.device, ['desktop', 'mobile'], 'desktop'), mailTheme: E_(u.mailTheme, ['light', 'dark'], 'light'), context: E_(u.context, ['new', 'reply'], 'new'),
    pvWidth: N_(u.pvWidth, 680, 280, 900), zoom: E_(+u.zoom, [.75, 1, 1.25, 1.5, 2], 1), embed: !!u.embed, keepColors: !!u.keepColors, open,
  };
}
function loadState() {
  try {
    // Las primeras imágenes publicadas usaban la miniatura de Drive, que no carga dentro de un correo: se pasan a la dirección directa
    const raw = JSON.parse((localStorage.getItem(STORE_KEY) || 'null').replace(/https:\/\/drive\.google\.com\/thumbnail\?id=([\w-]{10,})&sz=w1600/g, 'https://lh3.googleusercontent.com/d/$1'));
    if (raw && Array.isArray(raw.sigs) && raw.sigs.length) {
      const st = {v: 1, ui: normUi(raw.ui), sigs: raw.sigs.map(normSig), palettes: ARR_(raw.palettes, 40).map(normPalette).filter(Boolean), activeId: raw.activeId};
      if (!st.sigs.some(s => s.id === st.activeId)) st.activeId = st.sigs[0].id;
      return st;
    }
  } catch (e) { console.warn('No se pudo leer el guardado local:', e); }
  return null;
}
function saveNow() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(App.state)); App.saveErr = false; }
  catch (e) {
    if (!App.saveErr) UI.toast('No se pudo guardar en este navegador (sin espacio o almacenamiento bloqueado). Exportá el proyecto como JSON para conservar los cambios.', 'err', 8000);
    App.saveErr = true;
  }
  renderSaveState();
}
const save = debounce(saveNow, 350);

/* --- Historial por firma: instantáneas JSON; los cambios seguidos de un mismo control se agrupan --- */
function hist() { const id = sig().id; if (!App.hist.has(id)) App.hist.set(id, {u: [], r: [], k: '', t: 0}); return App.hist.get(id); }
function touch(key) {
  const hi = hist(), now = Date.now();
  if (key && key === hi.k && now - hi.t < 1200) { hi.t = now; return; }
  hi.u.push(JSON.stringify(sig())); if (hi.u.length > 80) hi.u.shift();
  hi.r.length = 0; hi.k = key || ''; hi.t = now;
}
function changed(o = {}) {
  sig().updated = Date.now();
  if (App.sel && !selExists()) App.sel = null;
  renderPreview();
  if (o.left) renderLeft();
  if (o.right) renderRight();
  renderTopState(); save(); queueValidate();
}
/* Punto único de modificación: registra historial, aplica el cambio y refresca */
function act(key, fn, o) { touch(key); fn(sig()); changed(o); }
function stepHistory(from, to) {
  const hi = hist();
  if (!hi[from].length) return;
  hi[to].push(JSON.stringify(sig()));
  const s = JSON.parse(hi[from].pop()), i = App.state.sigs.findIndex(x => x.id === s.id);
  App.state.sigs[i] = s; hi.k = '';
  changed({left: 1, right: 1});
}
const undo = () => stepHistory('u', 'r');
const redo = () => stepHistory('r', 'u');

/* --- Selección --- */
function selExists() { const s = App.sel; return !s || !!(s.kind === 'block' ? findBlock(s.id) : s.kind === 'col' ? findCol(s.id) : findRow(s.id)); }
function select(kind, id, o = {}) {
  App.sel = kind ? {kind, id} : null;
  if (kind && o.reveal !== false && App.state.ui.rightTab !== 'layers') App.state.ui.rightTab = 'el';
  markSel(); renderRight();
}

/* --- Operaciones sobre la estructura --- */
const Ops = {
  mainCol(s) {
    const cols = []; s.rows.forEach(r => r.cols.forEach(c => { if (c.kind !== 'vsep') cols.push(c); }));
    return cols.find(c => c.blocks.some(b => b.type === 'text' && b.bind.includes('name'))) || cols.find(c => c.blocks.some(b => b.type === 'text')) || cols[cols.length - 1]
      || (s.rows.push(mkRow([mkCol([])])), s.rows[s.rows.length - 1].cols[0]);
  },
  boundTypes(s) { const set = new Set(); eachBlock(s, b => { if (b.type === 'text' && !b.hidden) b.bind.forEach(t => set.add(t)); }); return set; },
  usedRoles(s) { const set = new Set(); eachBlock(s, b => { if (b.type === 'image' && !b.hidden) set.add(b.role); }); return set; },
  hasBlock(s, type) { let n = false; eachBlock(s, b => { if (b.type === type && !b.hidden) n = true; }); return n; },
  /* Garantizan que un dato recién agregado tenga dónde mostrarse */
  ensureField(s, type) {
    if (Ops.boundTypes(s).has(type)) return false;
    if (CONTACT_TYPES.includes(type)) {
      let tgt = null; eachBlock(s, b => { if (!tgt && b.type === 'text' && b.layout !== 'chips' && b.bind.some(t => CONTACT_TYPES.includes(t))) tgt = b; });
      if (tgt) { tgt.bind.push(type); return true; }
    }
    if (type === 'legal') { s.rows.push(mkRow([mkCol([tx('legal', {size: 10, color: '@muted', lh: 1.35})])], {pad: [10, 0, 0, 0]})); return true; }
    const st = type === 'name' ? {size: 16, weight: 700} : ['extra', 'pronouns', 'address', 'dept'].includes(type) ? {size: 12, color: '@muted'} : {};
    Ops.mainCol(s).blocks.push(tx(type, st));
    return true;
  },
  ensureImage(s, role) {
    if (Ops.usedRoles(s).has(role)) return false;
    const w = Math.min(IMAGE_ROLES[role].w, s.theme.width);
    if (role === 'banner') s.rows.push(mkRow([mkCol([im('banner', {w: s.theme.width})])], {pad: [12, 0, 0, 0]}));
    else if (role === 'cert') s.rows.push(mkRow([mkCol([im('cert', {pick: 'all', sizeBy: 'h', h: 44, gap: 8})])], {pad: [10, 0, 0, 0]}));
    else if (role === 'photo' || role === 'logo' || role === 'plogo') s.rows[0].cols.unshift(mkCol([im(role, {w})], {w, pad: [0, 14, 0, 0]}));
    else Ops.mainCol(s).blocks.push(im(role, {w}, {pad: [6, 0, 0, 0]}));
    return true;
  },
  ensureSocial(s) { if (Ops.hasBlock(s, 'social')) return false; Ops.mainCol(s).blocks.push(so({size: 22}, {pad: [8, 0, 0, 0]})); return true; },
  /* Dónde cae un bloque nuevo: junto a la selección o en la columna principal */
  target(s) {
    const sel = App.sel;
    if (sel && sel.kind === 'block') { const hit = findBlockIn(s, sel.id); if (hit) return {col: hit.col, index: hit.bi + 1}; }
    if (sel && sel.kind === 'col') { const hit = findColIn(s, sel.id); if (hit && hit.col.kind !== 'vsep') return {col: hit.col, index: hit.col.blocks.length}; }
    if (sel && sel.kind === 'row') { const hit = findRowIn(s, sel.id), c = hit && hit.row.cols.find(x => x.kind !== 'vsep'); if (c) return {col: c, index: c.blocks.length}; }
    const c = Ops.mainCol(s); return {col: c, index: c.blocks.length};
  },
  addBlock(s, block) { const t = Ops.target(s); t.col.blocks.splice(t.index, 0, block); return block; },
  moveBlock(s, id, colId, index) {
    const src = findBlockIn(s, id), dst = findColIn(s, colId);
    if (!src || !dst || dst.col.kind === 'vsep') return;
    if (src.col === dst.col && index > src.bi) index--;
    src.col.blocks.splice(src.bi, 1);
    dst.col.blocks.splice(clamp(index, 0, dst.col.blocks.length), 0, src.block);
  },
  nudge(arr, i, dir) { const j = i + dir; if (j < 0 || j >= arr.length) return false; [arr[i], arr[j]] = [arr[j], arr[i]]; return true; },
  dupBlock(s, id) { const hit = findBlockIn(s, id); if (!hit) return null; const c = reId(hit.block); hit.col.blocks.splice(hit.bi + 1, 0, c); return c; },
  delBlock(s, id) { const hit = findBlockIn(s, id); if (hit) hit.col.blocks.splice(hit.bi, 1); },
  addRow(s, at) { const r = mkRow([mkCol([])], {pad: [8, 0, 0, 0]}); s.rows.splice(at == null ? s.rows.length : at, 0, r); return r; },
  dupRow(s, id) { const hit = findRowIn(s, id); if (!hit) return null; const c = reId(hit.row); s.rows.splice(hit.ri + 1, 0, c); return c; },
  delRow(s, id) { const hit = findRowIn(s, id); if (hit && s.rows.length > 1) s.rows.splice(hit.ri, 1); },
  addCol(s, rowId, at, sep) { const hit = findRowIn(s, rowId) || {row: s.rows[s.rows.length - 1]}; const c = sep ? mkSep() : mkCol([]); hit.row.cols.splice(at == null ? hit.row.cols.length : at, 0, c); return c; },
  dupCol(s, id) { const hit = findColIn(s, id); if (!hit) return null; const c = reId(hit.col); hit.row.cols.splice(hit.ci + 1, 0, c); return c; },
  delCol(s, id) { const hit = findColIn(s, id); if (!hit) return; if (hit.row.cols.filter(c => c.kind !== 'vsep').length <= 1 && hit.col.kind !== 'vsep') { Ops.delRow(s, hit.row.id); return; } hit.row.cols.splice(hit.ci, 1); },
};

/* --- Gestión de firmas --- */
function switchSig(id) { if (!App.state.sigs.some(s => s.id === id)) return; App.state.activeId = id; App.sel = null; App.diag = null; refreshAll(); save(); }
function addSig(s, activate = true) { App.state.sigs.push(s); if (activate) switchSig(s.id); else save(); return s; }
function duplicateSig(id) {
  const src = App.state.sigs.find(s => s.id === id); if (!src) return;
  const c = normSig(Object.assign(clone(src), {id: uid('s'), name: src.name + ' (copia)', updated: Date.now()}));
  addSig(c); UI.toast('Firma duplicada');
}
function deleteSig(id) {
  if (App.state.sigs.length <= 1) return;
  App.state.sigs = App.state.sigs.filter(s => s.id !== id); App.hist.delete(id);
  if (App.state.activeId === id) switchSig(App.state.sigs[0].id); else { renderTopState(); save(); }
}

/* ==========================================================================
   7. CONTROLES DE INTERFAZ
   ========================================================================== */
const ICONS = {
  plus: '<path d="M8 3v10M3 8h10"/>', x: '<path d="M4 4l8 8M12 4l-8 8"/>', check: '<path d="M3 8.5l3.2 3.2L13 4.8"/>',
  trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M10.5 5.5V3.2a.7.7 0 0 0-.7-.7H3.2a.7.7 0 0 0-.7.7v6.6c0 .4.3.7.7.7h2.3"/>',
  undo: '<path d="M5.5 3.5l-3 3 3 3"/><path d="M2.5 6.5h7a3.5 3.5 0 0 1 0 7H7"/>', redo: '<path d="M10.5 3.5l3 3-3 3"/><path d="M13.5 6.5h-7a3.5 3.5 0 0 0 0 7H9"/>',
  up: '<path d="M8 13V3M4 7l4-4 4 4"/>', down: '<path d="M8 3v10M4 9l4 4 4-4"/>', left: '<path d="M13 8H3M7 4L3 8l4 4"/>', right: '<path d="M3 8h10M9 4l4 4-4 4"/>',
  chev: '<path d="M4 6l4 4 4-4"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="6" cy="4" r="1"/><circle cx="10" cy="4" r="1"/><circle cx="6" cy="8" r="1"/><circle cx="10" cy="8" r="1"/><circle cx="6" cy="12" r="1"/><circle cx="10" cy="12" r="1"/></g>',
  sun: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/>',
  moon: '<path d="M13 9.5A5.5 5.5 0 0 1 6.5 3 5.5 5.5 0 1 0 13 9.5z"/>',
  download: '<path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13.5h10"/>', upload: '<path d="M8 11V3M4.5 6L8 2.5 11.5 6M3 13.5h10"/>',
  image: '<rect x="2.5" y="3" width="11" height="10" rx="1.2"/><circle cx="6" cy="6.5" r="1.1"/><path d="M2.8 11.5l3.2-3 2.4 2.2 1.8-1.6 3 2.6"/>',
  type: '<path d="M3.5 4.5V3.5h9v1M8 3.5v9M6.3 12.5h3.4"/>', text: '<path d="M3 4.5h10M3 8h10M3 11.5h6"/>',
  share: '<circle cx="4" cy="8" r="1.6"/><circle cx="11.5" cy="4" r="1.6"/><circle cx="11.5" cy="12" r="1.6"/><path d="M5.4 7.2l4.7-2.5M5.4 8.8l4.7 2.5"/>',
  minus: '<path d="M3 8h10"/>', spacer: '<path d="M3 3h10M3 13h10M8 5.5v5M6.5 7L8 5.5 9.5 7M6.5 9L8 10.5 9.5 9"/>',
  mono: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5.5 10.5v-5l2.5 3 2.5-3v5"/>',
  button: '<rect x="2" y="5" width="12" height="6" rx="3"/><path d="M5.5 8h5"/>', shapes: '<rect x="2.5" y="7.5" width="6" height="6"/><circle cx="10.5" cy="5.5" r="3"/>',
  qr: '<rect x="2.5" y="2.5" width="4" height="4"/><rect x="9.5" y="2.5" width="4" height="4"/><rect x="2.5" y="9.5" width="4" height="4"/><path d="M9.5 9.5h1.5v1.5M13.5 9.5v4h-2M9.5 13.5v-1"/>',
  rows: '<rect x="2.5" y="3" width="11" height="4"/><rect x="2.5" y="9" width="11" height="4"/>', cols: '<rect x="3" y="2.5" width="4" height="11"/><rect x="9" y="2.5" width="4" height="11"/>',
  vsep: '<path d="M8 2.5v11M3.5 5v6M12.5 5v6"/>',
  monitor: '<rect x="2" y="3" width="12" height="8" rx="1"/><path d="M6 13.5h4M8 11v2.5"/>', phone: '<rect x="4.5" y="2" width="7" height="12" rx="1.3"/><path d="M7.3 12h1.4"/>',
  warn: '<path d="M8 2.5l6 10.5H2L8 2.5z"/><path d="M8 6.5v3.2M8 11.3v.2"/>', info: '<circle cx="8" cy="8" r="5.8"/><path d="M8 7.2v3.8M8 5v.2"/>',
  err: '<circle cx="8" cy="8" r="5.8"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/>',
  crop: '<path d="M4.5 1.5v10h10M1.5 4.5h10v10"/>',
  grid: '<rect x="2.5" y="2.5" width="4.5" height="4.5"/><rect x="9" y="2.5" width="4.5" height="4.5"/><rect x="2.5" y="9" width="4.5" height="4.5"/><rect x="9" y="9" width="4.5" height="4.5"/>',
  eyeoff: '<path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z"/><path d="M3 13L13 3"/>', eye: '<path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z"/><circle cx="8" cy="8" r="1.8"/>',
  file: '<path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3"/>', code: '<path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5"/>',
  link: '<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.8.8"/><path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.8-.8"/>',
  layers: '<path d="M8 2.5l6 3-6 3-6-3 6-3z"/><path d="M2 8.5l6 3 6-3M2 11.2l6 3 6-3"/>',
  reset: '<path d="M3 8a5 5 0 1 0 1.6-3.7"/><path d="M3 2.8v2.7h2.7"/>',
  user: '<circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5c.6-2.6 2.6-4 5-4s4.4 1.4 5 4"/>',
  clip: '<rect x="3.5" y="3.5" width="9" height="10" rx="1"/><path d="M6 3.5V2.5h4v1"/>',
  al: '<path d="M3 4h10M3 8h6M3 12h8"/>', ac: '<path d="M3 4h10M5 8h6M4 12h8"/>', ar: '<path d="M3 4h10M7 8h6M5 12h8"/>',
  sliders: '<path d="M3 5h4M10 5h3M3 11h2M8 11h5"/><circle cx="8.5" cy="5" r="1.5"/><circle cx="6.5" cy="11" r="1.5"/>',
  cloud: '<path d="M4.7 12.5a2.9 2.9 0 0 1-.5-5.75 4 4 0 0 1 7.7.9 2.45 2.45 0 0 1-.4 4.85z"/><path d="M8 10.6V7.4M6.6 8.7L8 7.3l1.4 1.4"/>',
  mail: '<rect x="2" y="3.5" width="12" height="9" rx="1"/><path d="M2.3 4.2L8 8.6l5.7-4.4"/>',
};

const UI = {
  icon: (name, size = 16) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`,
  ibtn: (icon, title, onclick, cls = '') => h('button', {class: 'ib ' + cls, type: 'button', title, 'aria-label': title, html: UI.icon(icon), onclick}),
  btn: (label, onclick, o = {}) => h('button', {class: 'btn ' + (o.cls || ''), type: 'button', title: o.title, disabled: !!o.disabled, html: o.icon ? UI.icon(o.icon) : '', onclick}, h('span', null, label)),

  field(label, ctl, hint) {
    const row = h('div', {class: 'f'}, h('span', {class: 'fl'}, label), h('div', {class: 'fc'}, ctl));
    const inp = row.querySelector('input,select,textarea');
    if (inp && !inp.getAttribute('aria-label')) inp.setAttribute('aria-label', label);
    if (hint) row.append(h('p', {class: 'fh'}, hint));
    return row;
  },
  /* auto: el valor 0 se muestra vacío y significa «automático» o «heredado» */
  num({get, set, min = 0, max = 999, step = 1, unit = '', auto = false, ph = 'auto'}) {
    const v = get(), i = h('input', {class: 'in num', type: 'number', min, max, step, inputmode: 'decimal'});
    i.value = auto && !v ? '' : v; if (auto) i.placeholder = ph;
    i.addEventListener('input', () => { if (i.value === '') { if (auto) set(0); return; } set(clamp(toNum(i.value, min), min, max)); });
    i.addEventListener('blur', () => { const c = get(); i.value = auto && !c ? '' : c; });
    return unit ? h('span', {class: 'unit'}, i, h('i', null, unit)) : i;
  },
  text({get, set, ph = '', multi = false, rows = 3, type = 'text', cls = '', label = ''}) {
    const i = multi ? h('textarea', {class: 'in ' + cls, rows, placeholder: ph}) : h('input', {class: 'in ' + cls, type, placeholder: ph, spellcheck: 'false', autocomplete: 'off'});
    i.value = get() || ''; if (label) i.setAttribute('aria-label', label);
    i.addEventListener('input', () => set(i.value));
    return i;
  },
  sel({get, set, opts}) {
    const s = h('select', {class: 'in sel'}, opts.map(o => Array.isArray(o) ? h('option', {value: o[0]}, o[1]) : h('optgroup', {label: o.group}, o.opts.map(x => h('option', {value: x[0]}, x[1])))));
    s.value = get(); s.addEventListener('change', () => set(s.value));
    return s;
  },
  seg({get, set, opts, label}) {
    const w = h('div', {class: 'seg', role: 'group', 'aria-label': label});
    const upd = () => $$('button', w).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(get()))));
    opts.forEach(([v, l, title]) => { const isIcon = l[0] === '<'; w.append(h('button', {type: 'button', data: {v}, title: title || (isIcon ? '' : undefined), 'aria-label': title, html: isIcon ? l : '', onclick: () => { set(v); upd(); }}, isIcon ? null : l)); });
    upd(); return w;
  },
  tog({get, set, label}) {
    const i = h('input', {type: 'checkbox', class: 'tg', role: 'switch'}); i.checked = !!get();
    i.addEventListener('change', () => set(i.checked));
    return h('label', {class: 'tgw'}, i, h('span', {class: 'tgs'}), label ? h('span', {class: 'tgl'}, label) : null);
  },
  /* Selector visual + código HEX + vínculo opcional a un color de la paleta */
  color({get, set, none = false, tokens = true, noneLabel = 'Ninguno'}) {
    const resolve = v => { v = v || ''; return v[0] === '@' ? normHex(sig().theme.colors[v.slice(1)]) : normHex(v); };
    const sw = h('input', {type: 'color', 'aria-label': 'Selector de color'}), hex = h('input', {class: 'in hex', maxlength: 7, spellcheck: 'false', placeholder: none ? noneLabel.toLowerCase() : '#000000', 'aria-label': 'Código HEX'});
    const tk = tokens || none ? h('select', {class: 'in sel tk', title: 'Vincular a la paleta', 'aria-label': 'Vincular a la paleta'}) : null;
    const box = h('span', {class: 'sw'}, sw), wrap = h('div', {class: 'colr'}, box, hex, tk);
    if (tk) { tk.append(h('option', {value: '#'}, 'HEX')); if (tokens) TOKENS.forEach(t => tk.append(h('option', {value: '@' + t}, TOKEN_NAMES[t]))); if (none) tk.append(h('option', {value: ''}, noneLabel)); }
    const sync = () => {
      const v = get() || '', r = resolve(v);
      if (r) sw.value = r; box.style.background = r || 'transparent'; box.classList.toggle('none', !r);
      hex.value = r ? r.toUpperCase() : '';
      if (tk) tk.value = v[0] === '@' ? v : v ? '#' : none ? '' : '#';
    };
    sw.addEventListener('input', () => { set(sw.value); sync(); });
    hex.addEventListener('input', () => { const n = normHex(hex.value); if (n && hex.value.replace('#', '').length === 6) { set(n); sw.value = n; box.style.background = n; box.classList.remove('none'); if (tk) tk.value = '#'; } });
    hex.addEventListener('change', () => { const n = normHex(hex.value); if (n) set(n); else if (!hex.value.trim() && none) set(''); sync(); });
    if (tk) tk.addEventListener('change', () => { set(tk.value === '#' ? (resolve(get()) || '#000000') : tk.value); sync(); });
    sync(); return wrap;
  },
  /* Cuatro lados (arriba, derecha, abajo, izquierda) con opción de vincularlos */
  sides({get, set, max = 120}) {
    let link = (v => v.every(x => x === v[0]))(get());
    const wrap = h('div', {class: 'sides'}), ins = [];
    ['Arriba', 'Derecha', 'Abajo', 'Izquierda'].forEach((n, i) => {
      const inp = h('input', {class: 'in num', type: 'number', min: 0, max, title: n, 'aria-label': n}); inp.value = get()[i];
      inp.addEventListener('input', () => { const v = get().slice(), x = clamp(toNum(inp.value, 0), 0, max); if (link) { v.fill(x); ins.forEach(o => { if (o !== inp) o.value = x; }); } else v[i] = x; set(v); });
      ins.push(inp); wrap.append(inp);
    });
    const lk = h('button', {class: 'ib sm', type: 'button', title: 'Vincular los cuatro lados', 'aria-label': 'Vincular los cuatro lados', html: UI.icon('link', 14), onclick: () => { link = !link; lk.setAttribute('aria-pressed', String(link)); }});
    lk.setAttribute('aria-pressed', String(link)); wrap.append(lk);
    return wrap;
  },
  border({get, set}) {
    const cur = () => get() || {t: 0, r: 0, b: 0, l: 0, color: '@line', line: 'solid'};
    const put = (k, v) => { const d = Object.assign({}, cur()); d[k] = v; set(d.t || d.r || d.b || d.l ? d : (k === 'color' || k === 'line' ? d : null)); };
    return h('div', {class: 'bdc'},
      UI.sides({get: () => { const d = cur(); return [d.t, d.r, d.b, d.l]; }, set: v => { const d = Object.assign({}, cur(), {t: v[0], r: v[1], b: v[2], l: v[3]}); set(d.t || d.r || d.b || d.l ? d : null); }, max: 20}),
      h('div', {class: 'bdr'}, UI.color({get: () => cur().color, set: v => put('color', v)}),
        UI.sel({get: () => cur().line, set: v => put('line', v), opts: [['solid', 'Continuo'], ['dashed', 'Guiones'], ['dotted', 'Puntos'], ['double', 'Doble']]})));
  },
  fontSel({get, set, inherit = false}) {
    const safe = [], sys = [];
    for (const k in FONTS) (FONTS[k].safe ? safe : sys).push([k, FONTS[k].n]);
    return UI.sel({get, set, opts: [...(inherit ? [['', 'Heredar del diseño']] : []), {group: 'Seguras para correo', opts: safe}, {group: 'Dependen del sistema', opts: sys}]});
  },
  section(title, kids, key, open = true) {
    const st = App.state.ui.open, d = h('details', {class: 'sec'}, h('summary', null, h('span', null, title), h('i', {html: UI.icon('chev', 12)})), h('div', {class: 'sb'}, kids));
    d.open = key in st ? st[key] : open;
    d.addEventListener('toggle', () => { st[key] = d.open; save(); });
    return d;
  },

  /* --- Capas flotantes --- */
  menu(anchor, items, align = 'left') {
    UI.closeMenu();
    const m = h('div', {class: 'menu', role: 'menu'});
    items.forEach(it => {
      if (!it) return;
      if (it.sep) return m.append(h('div', {class: 'msep'}));
      if (it.head) return m.append(h('div', {class: 'mhead'}, it.head));
      m.append(h('button', {class: 'mi' + (it.danger ? ' danger' : ''), type: 'button', role: 'menuitem', disabled: !!it.disabled, 'aria-current': it.on ? 'true' : undefined, html: UI.icon(it.icon || (it.on ? 'check' : '')), onclick: () => { UI.closeMenu(); it.act(); }}, h('span', null, it.label), it.hint ? h('small', null, it.hint) : null));
    });
    document.body.append(m);
    const r = anchor.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
    let y = r.bottom + 4; if (y + mh > innerHeight - 6) y = Math.max(6, r.top - mh - 4);
    m.style.left = clamp(align === 'right' ? r.right - mw : r.left, 6, Math.max(6, innerWidth - mw - 6)) + 'px'; m.style.top = y + 'px';
    UI._menu = m; UI._anchor = anchor;
    UI._mclose = e => { if (!m.contains(e.target)) UI.closeMenu(); };
    setTimeout(() => document.addEventListener('mousedown', UI._mclose), 0);
    m.addEventListener('keydown', e => {
      const bs = $$('button:not([disabled])', m), i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
      else if (e.key === 'Escape') { e.stopPropagation(); UI.closeMenu(); anchor.focus(); }
    });
    const first = m.querySelector('button:not([disabled])'); if (first) first.focus();
  },
  closeMenu() { if (UI._menu) { UI._menu.remove(); UI._menu = null; document.removeEventListener('mousedown', UI._mclose); } },
  modal({title, body, foot, cls = '', onclose}) {
    const prev = document.activeElement, ov = h('div', {class: 'ov'});
    const box = h('div', {class: 'modal ' + cls, role: 'dialog', 'aria-modal': 'true', 'aria-label': title},
      h('div', {class: 'mh'}, h('h2', null, title), UI.ibtn('x', 'Cerrar', () => close())), h('div', {class: 'mb'}, body), foot ? h('div', {class: 'mf'}, foot) : null);
    const key = e => {
      if (UI._menu) return;
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if (e.key === 'Tab') {
        const f = $$('button,input,select,textarea,a[href],[tabindex="0"]', box).filter(x => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    function close() { ov.remove(); document.removeEventListener('keydown', key, true); if (onclose) onclose(); if (prev && prev.focus && document.contains(prev)) prev.focus(); }
    ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
    document.addEventListener('keydown', key, true);
    ov.append(box); document.body.append(ov);
    const f = box.querySelector('[data-focus]') || box.querySelector('.mb button, .mb input, .mb select, .mb textarea') || box.querySelector('button'); if (f) f.focus();
    return {el: box, close};
  },
  confirm(title, msg, okLabel = 'Aceptar', danger = false) {
    return new Promise(res => {
      let done = false;
      const m = UI.modal({title, cls: 'small', body: h('p', {class: 'lead'}, msg), onclose: () => { if (!done) res(false); },
        foot: [UI.btn('Cancelar', () => m.close()), UI.btn(okLabel, () => { done = true; m.close(); res(true); }, {cls: danger ? 'danger' : 'pri'})]});
    });
  },
  prompt(title, label, value = '') {
    return new Promise(res => {
      let done = false;
      const inp = h('input', {class: 'in', type: 'text', value, 'data-focus': '1', 'aria-label': label, maxlength: 80});
      const ok = () => { done = true; m.close(); res(inp.value.trim()); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
      const m = UI.modal({title, cls: 'small', body: [h('p', {class: 'lead'}, label), inp], onclose: () => { if (!done) res(null); }, foot: [UI.btn('Cancelar', () => m.close()), UI.btn('Guardar', ok, {cls: 'pri'})]});
      inp.select();
    });
  },
  toast(msg, kind = 'ok', ms = 3200) {
    const t = h('div', {class: 'toast ' + kind, role: kind === 'err' ? 'alert' : 'status', html: UI.icon(kind === 'err' ? 'err' : kind === 'warn' ? 'warn' : 'check')}, h('span', null, msg));
    $('#toasts').append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 220); }, ms);
  },
  /* Reordenar una lista vertical arrastrando desde el asa */
  sortable(list, sel, onMove) {
    let from = -1;
    const clear = () => $$(sel, list).forEach(x => x.classList.remove('da', 'db', 'dragging'));
    list.addEventListener('pointerdown', e => { const it = e.target.closest(sel); if (it) it.draggable = !!e.target.closest('.grip'); });
    list.addEventListener('dragstart', e => { const it = e.target.closest(sel); if (!it || !it.draggable) return; from = +it.dataset.idx; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'x'); setTimeout(() => it.classList.add('dragging')); });
    const where = e => { const it = e.target.closest(sel); if (!it || it.parentNode !== list) return null; const r = it.getBoundingClientRect(); return {it, after: e.clientY > r.top + r.height / 2}; };
    list.addEventListener('dragover', e => { if (from < 0) return; const w = where(e); if (!w) return; e.preventDefault(); clear(); w.it.classList.add(w.after ? 'da' : 'db'); });
    list.addEventListener('drop', e => { if (from < 0) return; e.preventDefault(); const w = where(e), f = from; from = -1; clear(); if (!w) return; let to = +w.it.dataset.idx + (w.after ? 1 : 0); if (to > f) to--; if (to !== f) onMove(f, to); });
    list.addEventListener('dragend', () => { from = -1; clear(); $$(sel, list).forEach(x => { x.draggable = false; }); });
  },
  tabs(host, tabs, get, set) {
    host.textContent = '';
    tabs.forEach(([v, l, badge]) => host.append(h('button', {type: 'button', role: 'tab', 'aria-selected': String(get() === v), data: {v}, onclick: () => set(v)}, l, badge ? h('b', {class: 'badge ' + badge.cls}, badge.n) : null)));
  },
};

/* ==========================================================================
   8. PANEL IZQUIERDO: datos, imágenes, redes y componentes
   ========================================================================== */
const LEFT_TABS = [['data', 'Datos'], ['img', 'Imágenes'], ['soc', 'Redes'], ['add', 'Componentes']];
let _leftTab = '';
const _labelOpen = new Set();
function renderLeft() {
  const ui = App.state.ui, body = $('#left-body'), sc = body.scrollTop;
  UI.tabs($('#left-tabs'), LEFT_TABS, () => ui.leftTab, v => { ui.leftTab = v; renderLeft(); save(); });
  body.textContent = '';
  ({data: leftData, img: leftImages, soc: leftSocial, add: leftComponents})[ui.leftTab](body);
  body.scrollTop = _leftTab === ui.leftTab ? sc : 0; _leftTab = ui.leftTab;
}
/* No interrumpe la escritura: si hay un campo activo, espera a que pierda el foco */
function softRenderLeft() {
  const b = $('#left-body'), a = document.activeElement;
  if (b.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) b.addEventListener('focusout', () => setTimeout(softRenderLeft, 0), {once: true});
  else renderLeft();
}
const gripEl = () => h('span', {class: 'grip', title: 'Arrastrar para reordenar', html: UI.icon('grip', 14)});
const moveBtns = (arrName, i) => [
  UI.ibtn('up', 'Subir', () => act('', s => Ops.nudge(s[arrName], i, -1), {left: 1}), 'sm'),
  UI.ibtn('down', 'Bajar', () => act('', s => Ops.nudge(s[arrName], i, 1), {left: 1}), 'sm'),
];
const showTag = fn => h('button', {class: 'tag hint', type: 'button', title: 'No aparece en el diseño actual. Clic para agregarlo.', onclick: () => { act('', fn, {left: 1, right: 1}); UI.toast('Agregado al diseño'); }}, 'Mostrar en el diseño');
const sortList = (list, arrName) => UI.sortable(list, '.item', (a, b) => act('', s => { const [m] = s[arrName].splice(a, 1); s[arrName].splice(b, 0, m); }, {left: 1}));

/* ---------- Datos ---------- */
function leftData(root) {
  const s = sig(), bi = s.bilingual, bound = Ops.boundTypes(s), list = h('div', {class: 'list'});
  let usesPrefix = false; eachBlock(s, b => { if (b.type === 'text' && b.prefix !== 'none') usesPrefix = true; });
  s.fields.forEach((f, i) => {
    const def = FIELD_TYPES[f.type];
    list.append(h('div', {class: 'item', data: {idx: i, fid: f.id}},
      h('div', {class: 'ih'}, gripEl(), h('span', {class: 'it'}, def.n),
        !bound.has(f.type) && f.value.trim() ? showTag(x => Ops.ensureField(x, f.type)) : null,
        h('span', {class: 'ia'}, usesPrefix && def.pre ? UI.ibtn('type', 'Cambiar la etiqueta del prefijo', () => { if (_labelOpen.has(f.id)) _labelOpen.delete(f.id); else _labelOpen.add(f.id); renderLeft(); }, 'sm') : null,
          moveBtns('fields', i), UI.ibtn('trash', 'Eliminar campo', () => act('', x => { x.fields.splice(i, 1); }, {left: 1, right: 1}), 'sm'))),
      UI.text({get: () => f.value, set: v => act('fv' + f.id, () => { f.value = v; }), ph: def.ph, multi: !!def.multi, label: def.n}),
      def.kind === 'link' ? UI.text({get: () => f.url, set: v => act('fu' + f.id, () => { f.url = v; }), ph: 'https://…', type: 'url', label: 'URL del enlace'}) : null,
      bi.on && def.tr ? UI.text({get: () => f.alt, set: v => act('fa' + f.id, () => { f.alt = v; }), ph: 'Traducción', multi: !!def.multi, rows: 2, cls: 'alt', label: 'Traducción de ' + def.n}) : null,
      usesPrefix && def.pre && (f.label || _labelOpen.has(f.id)) ? UI.text({get: () => f.label, set: v => act('fl' + f.id, () => { f.label = v; }), ph: `Etiqueta propia (por defecto «${def.pre}»)`, cls: 'alt', label: 'Etiqueta'}) : null));
  });
  sortList(list, 'fields');
  if (!s.fields.length) list.append(h('p', {class: 'empty'}, 'No hay campos. Agregá el nombre, el cargo o un dato de contacto.'));
  put(root, list,
    UI.btn('Agregar campo', e => UI.menu(e.currentTarget, Object.keys(FIELD_TYPES).map(k => ({label: FIELD_TYPES[k].n, act: () => addField(k)}))), {icon: 'plus', cls: 'wide'}),
    UI.section('Firma bilingüe', [
      UI.field('Segundo idioma', UI.tog({get: () => bi.on, set: v => act('', () => { bi.on = v; }, {left: 1})})),
      bi.on ? [
        UI.field('Disposición', UI.seg({get: () => bi.mode, set: v => act('', () => { bi.mode = v; }, {left: 1}), opts: [['inline', 'En línea'], ['stack', 'Debajo']]})),
        bi.mode === 'inline' ? UI.field('Separador', UI.text({get: () => bi.sep, set: v => act('bisep', () => { bi.sep = v; })})) : null,
        UI.field('Cursiva', UI.tog({get: () => bi.italic, set: v => act('', () => { bi.italic = v; })})),
        UI.field('Color', UI.color({get: () => bi.color, set: v => act('bicol', () => { bi.color = v; }), none: true, noneLabel: 'Heredado'})),
      ] : h('p', {class: 'note'}, 'Al activarlo, cada campo de texto admite una traducción que se muestra junto al original.'),
    ], 'l-bi', bi.on));
}
function addField(type) {
  let nf;
  act('', s => {
    nf = mkField(type);
    let at = -1; s.fields.forEach((f, i) => { if (f.type === type) at = i; });
    s.fields.splice(at < 0 ? s.fields.length : at + 1, 0, nf);
    Ops.ensureField(s, type);
  }, {left: 1, right: 1});
  const el = $(`[data-fid="${nf.id}"] .in`);
  if (el) { el.focus(); el.scrollIntoView({block: 'nearest'}); }
}
function focusField(type) {
  const f = sig().fields.find(x => x.type === type); if (!f) return;
  if (App.state.ui.leftTab !== 'data') { App.state.ui.leftTab = 'data'; renderLeft(); }
  const el = $(`[data-fid="${f.id}"] .in`);
  if (el) { el.focus(); el.select(); el.scrollIntoView({block: 'center'}); }
}

/* ---------- Imágenes ---------- */
function imageState(img) {
  if (HOST.busy.has(img.id)) return ['hint', 'Publicando en ' + HOST.place() + '…'];
  if (img.url && img.err) return ['err', anonHost(img.url) ? 'No es pública: los destinatarios no la ven' : 'No se pudo cargar la URL'];
  if (isHttps(img.url) && img.local) return ['hint', 'Comprobando la dirección pública…'];
  if (isHttps(img.url)) return ['ok', 'URL pública'];
  if (img.url.trim()) return ['err', 'La URL debe empezar con https://'];
  if (img.local) return ['warn', 'Archivo local: no se exporta'];
  return ['err', 'Sin imagen'];
}
const _imgTags = new Map();
function refreshImageTag(img) { const el = _imgTags.get(img.id); if (el && el.isConnected) { const st = imageState(img); el.className = 'tag ' + st[0]; el.textContent = st[1]; } }
function leftImages(root) {
  const s = sig(), used = Ops.usedRoles(s), list = h('div', {class: 'list'});
  put(root, h('p', {class: 'note'}, 'Los destinatarios solo ven imágenes publicadas en una URL HTTPS. Cargá un archivo y publicalo en ' + HOST.place() + ' desde acá, o pegá una URL propia.'), hostingStrip());
  _imgTags.clear();
  s.images.forEach((img, i) => {
    const st = imageState(img), src = img.local || (isHttps(img.url) ? img.url : ''), tag = h('span', {class: 'tag ' + st[0]}, st[1]);
    _imgTags.set(img.id, tag);
    const file = h('input', {type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true, tabindex: '-1', onchange: e => { const f = e.target.files[0]; if (f) setLocalImage(img, f); e.target.value = ''; }});
    list.append(h('div', {class: 'item', data: {idx: i}},
      h('div', {class: 'ih'}, gripEl(),
        UI.sel({get: () => img.role, set: v => act('', x => { img.role = v; Ops.ensureImage(x, v); }, {left: 1, right: 1}), opts: Object.keys(IMAGE_ROLES).map(k => [k, IMAGE_ROLES[k].n])}),
        h('span', {class: 'ia'}, moveBtns('images', i), UI.ibtn('trash', 'Eliminar imagen', () => act('', x => { x.images.splice(i, 1); }, {left: 1, right: 1}), 'sm'))),
      h('div', {class: 'imrow'},
        h('button', {class: 'imth', type: 'button', title: 'Cargar un archivo', 'aria-label': 'Cargar un archivo', onclick: () => file.click()}, src ? h('img', {src, alt: ''}) : h('span', {html: UI.icon('upload', 18)})),
        h('div', {class: 'imf'},
          UI.text({get: () => img.url, set: v => { act('iu' + img.id, () => { img.url = v.trim(); img.err = false; }); refreshImageTag(img); probeImage(img); }, ph: 'https://… URL pública', type: 'url', label: 'URL pública de la imagen'}),
          UI.text({get: () => img.alt, set: v => act('ia' + img.id, () => { img.alt = v; }), ph: 'Texto alternativo', label: 'Texto alternativo'}),
          UI.text({get: () => img.link, set: v => act('il' + img.id, () => { img.link = v; }), ph: 'Enlace al hacer clic (opcional)', type: 'url', label: 'Enlace de la imagen'}))),
      h('div', {class: 'imact'}, file, tag,
        h('span', {class: 'meta'}, img.w ? `${img.w} × ${img.h} px` : '', img.bytes ? ', ' + fmtBytes(img.bytes) : ''),
        h('span', {class: 'sp'}),
        !used.has(img.role) && src ? showTag(x => Ops.ensureImage(x, img.role)) : null,
        src ? UI.btn('Filtros y fondo', () => openCrop(img), {icon: 'sliders', cls: 'sm', title: 'Filtros, quitar el fondo, recorte y máscara'}) : null,
        img.local && !isHttps(img.url) ? UI.btn('Publicar', () => publishImage(img.id), {icon: 'cloud', cls: 'sm pri', title: 'Subir esta imagen a ' + HOST.place() + ' y usar su URL pública'}) : null,
        img.local ? UI.ibtn('download', 'Descargar el archivo', () => download(slug(IMAGE_ROLES[img.role].n) + (img.local.startsWith('data:image/jpeg') ? '.jpg' : '.png'), dataToBlob(img.local)), 'sm') : null)));
  });
  sortList(list, 'images');
  if (!s.images.length) list.append(h('p', {class: 'empty'}, 'Todavía no hay imágenes. Agregá una fotografía, un logotipo o un banner.'));
  put(root, list, UI.btn('Agregar insignia o badge', () => { act('', x => { x.images.push(mkImage('cert')); Ops.ensureImage(x, 'cert'); }, {left: 1, right: 1}); const b = $('#left-body'); b.scrollTop = b.scrollHeight; UI.toast('Insignia agregada: cargá tu archivo o pegá su URL. Se muestra en la fila de insignias.'); }, {icon: 'plus', cls: 'wide'}), UI.btn('Agregar imagen', e => UI.menu(e.currentTarget, Object.keys(IMAGE_ROLES).map(k => ({label: IMAGE_ROLES[k].n, act: () => act('', x => { x.images.push(mkImage(k)); Ops.ensureImage(x, k); }, {left: 1, right: 1})}))), {icon: 'plus', cls: 'wide'}));
}
async function setLocalImage(img, file) {
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) return UI.toast('Formato no admitido. Usá PNG, JPG, GIF o WebP.', 'err');
  try {
    let data = await readFile(file);
    const el = await loadImg(data), max = IMAGE_ROLES[img.role].max;
    let w = el.naturalWidth, hh = el.naturalHeight;
    if (file.type !== 'image/gif' && (Math.max(w, hh) > max || file.size > 400000)) {       // se reduce para no pesar de más
      const k = Math.min(1, max / Math.max(w, hh)), c = h('canvas', {width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(hh * k))}), g = c.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.drawImage(el, 0, 0, c.width, c.height);
      data = c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', .88); w = c.width; hh = c.height;
    }
    if (!LOCAL_(data)) return UI.toast('La imagen es demasiado grande para guardarla en el navegador.', 'err');
    act('', () => Object.assign(img, {local: data, url: '', w, h: hh, bytes: dataBytes(data), name: file.name.slice(0, 120), err: false}), {left: 1, right: 1});
    afterLocalImage(img, 'Imagen cargada');
  } catch (e) { UI.toast('No se pudo leer la imagen.', 'err'); }
}
/* Comprueba una URL: toma dimensiones reales y, si el servidor lo permite, el peso */
const _probes = {};
function probeImage(img) {
  clearTimeout(_probes[img.id]);
  _probes[img.id] = setTimeout(async () => {
    const url = img.url;
    if (isHttps(url)) {
      try {
        const el = await loadPublic(url); if (img.url !== url) return;
        Object.assign(img, {w: el.naturalWidth, h: el.naturalHeight, local: '', bytes: 0, err: false});
        try { const r = await fetch(url, {mode: 'cors'}); if (r.ok) img.bytes = (await r.blob()).size; } catch (e) { /* sin CORS no se puede conocer el peso */ }
      } catch (e) { if (img.url !== url) return; img.err = true; }
    }
    changed({right: 1}); refreshImageTag(img); if (App.state.ui.leftTab === 'img') softRenderLeft();
  }, 700);
}

/* ---------- Redes ---------- */
function socialControls(blocks, U) {
  const b0 = blocks[0], names = b0.style === 'names', both = {left: 1, right: 1};
  const setAll = (k, v, re) => act(U + k, () => blocks.forEach(b => { b[k] = v; }), re);
  return [
    UI.field('Estilo', UI.sel({get: () => b0.style, set: v => setAll('style', v, both), opts: [['logo', 'Logotipos (imagen)'], ['solid-circle', 'Círculo relleno'], ['solid-rounded', 'Cuadrado redondeado'], ['solid-square', 'Cuadrado relleno'],
      ['outline-circle', 'Círculo de contorno'], ['outline-square', 'Cuadrado de contorno'], ['mono', 'Solo letras'], ['names', 'Nombres con enlace']]})),
    UI.field('Dirección', UI.seg({get: () => b0.dir, set: v => setAll('dir', v), opts: [['h', 'Horizontal'], ['v', 'Vertical']]})),
    names ? UI.field('Separador', UI.text({get: () => b0.sep, set: v => setAll('sep', v)})) : [
      UI.field('Tamaño', UI.num({get: () => b0.size, set: v => setAll('size', v), min: 14, max: 64, unit: 'px'})),
      UI.field('Separación', UI.num({get: () => b0.gap, set: v => setAll('gap', v), min: 0, max: 40, unit: 'px'})),
      UI.field('Color', UI.seg({get: () => b0.colorMode, set: v => setAll('colorMode', v, both), opts: [['uniform', 'Uniforme'], ['brand', 'De cada red']]})),
    ],
    names || b0.colorMode === 'uniform' ? UI.field(names ? 'Color' : 'Color base', UI.color({get: () => b0.color, set: v => setAll('color', v), none: names, noneLabel: 'Heredado'})) : null,
    b0.style.startsWith('solid') ? UI.field('Color de letra', UI.color({get: () => b0.fg, set: v => setAll('fg', v), none: true, noneLabel: 'Automático'})) : null,
  ];
}
function leftSocial(root) {
  const s = sig(), list = h('div', {class: 'list'}), blocks = [];
  eachBlock(s, b => { if (b.type === 'social') blocks.push(b); });
  const lb0 = blocks.find(b => b.style === 'logo');
  /* Estado real de cada logotipo: cargado, fallido (con enlace para abrirlo) o comprobando */
  const logoTag = n => {
    if (!lb0 || isHttps(n.icon)) return null;
    const brand = lb0.colorMode === 'brand', u = logoUrl(n.net, lb0.size, brand, normHex(lb0.color[0] === '@' ? s.theme.colors[lb0.color.slice(1)] : lb0.color) || '#333333'), st = ICON_OK.get(u);
    if (st === true) return h('span', {class: 'tag ok'}, 'Logotipo cargado');
    if (st === false) return h('a', {class: 'tag err', href: u, target: '_blank', rel: 'noopener noreferrer', title: 'Abrir la dirección del icono para comprobarla'}, 'Logotipo no cargó: abrir');
    return h('span', {class: 'tag hint'}, safeUrl(n.url) ? 'Comprobando logotipo' : 'Falta la URL del perfil');
  };
  s.socials.forEach((n, i) => {
    const def = SOCIALS[n.net];
    list.append(h('div', {class: 'item', data: {idx: i}},
      h('div', {class: 'ih'}, gripEl(), h('span', {class: 'mono-chip'}, def.m), h('span', {class: 'it'}, def.n), logoTag(n),
        h('span', {class: 'ia'}, moveBtns('socials', i), UI.ibtn('trash', 'Quitar red', () => act('', x => { x.socials.splice(i, 1); }, {left: 1}), 'sm'))),
      UI.text({get: () => n.url, set: v => act('nu' + n.id, () => { n.url = v; }), ph: def.ph, type: 'url', label: 'URL de ' + def.n}),
      UI.text({get: () => n.icon, set: v => act('ni' + n.id, () => { n.icon = v.trim(); }), ph: 'Icono propio: URL HTTPS de un PNG (opcional)', type: 'url', cls: 'alt', label: 'Icono propio de ' + def.n})));
  });
  sortList(list, 'socials');
  if (!s.socials.length) list.append(h('p', {class: 'empty'}, 'Agregá perfiles profesionales, académicos o un calendario de reservas.'));
  put(root, list,
    UI.btn('Agregar red o enlace', e => UI.menu(e.currentTarget, Object.keys(SOCIALS).map(k => ({label: SOCIALS[k].n, act: () => {
      let n; act('', x => { n = mkSocial(k); x.socials.push(n); Ops.ensureSocial(x); }, {left: 1, right: 1});
      const els = $$('#left-body .item'); const el = els[els.length - 1] && els[els.length - 1].querySelector('.in'); if (el) el.focus();
    }}))), {icon: 'plus', cls: 'wide'}),
    s.socials.length && !blocks.length ? h('p', {class: 'note'}, 'Las redes no aparecen en el diseño actual. ', showTag(x => Ops.ensureSocial(x))) : null,
    blocks.length && !lb0 ? h('div', {class: 'btnrow'}, UI.btn('Usar logotipos reales', () => act('', () => blocks.forEach(b => { b.style = 'logo'; b.colorMode = 'brand'; }), {left: 1, right: 1}), {icon: 'image', cls: 'pri'})) : null,
    blocks.length ? UI.section('Estilo de los iconos', socialControls(blocks, 'soc'), 'l-socst') : null,
    h('p', {class: 'note'}, 'Con el estilo «Logotipos (imagen)» cada red usa su logotipo, servido por el CDN público de Icons8, y sigue el tamaño y el color elegidos. Requiere conexión y que el destinatario permita imágenes; el uso gratuito de Icons8 pide un enlace de atribución a icons8.com. Los demás estilos son monogramas de texto que se ven siempre. «Icono propio» tiene prioridad sobre ambos.'));
}

/* ---------- Componentes ---------- */
const COMPONENTS = [
  ['Texto de campos', 'type', s => { const bound = Ops.boundTypes(s), f = s.fields.find(x => x.value.trim() && !bound.has(x.type)); return tx(f ? f.type : 'name'); }],
  ['Texto libre', 'text', () => lb('Texto libre')],
  ['Imagen', 'image', s => { const used = Ops.usedRoles(s), i = s.images.find(x => !used.has(x.role)) || s.images[0]; const role = i ? i.role : 'photo'; return im(role, {w: Math.min(IMAGE_ROLES[role].w, s.theme.width)}); }],
  ['Redes sociales', 'share', () => so({size: 22})],
  ['Botón', 'button', () => bt({})],
  ['Código QR', 'qr', () => qrb({})],
  ['Monograma', 'mono', () => mo({size: 48})],
  ['Formas', 'shapes', () => sh([{w: 24, h: 24, color: '@primary', r: 0}, {w: 24, h: 24, color: '@accent', r: 12}])],
  ['Separador horizontal', 'minus', () => dv({}, {pad: [8, 0, 8, 0]})],
  ['Espaciador', 'spacer', () => sp(10)],
];
function selContext(s) {
  const sel = App.sel; if (!sel) return {};
  return (sel.kind === 'row' ? findRowIn(s, sel.id) : sel.kind === 'col' ? findColIn(s, sel.id) : findBlockIn(s, sel.id)) || {};
}
function addStructure(kind) {
  let made;
  act('', s => {
    const c = selContext(s);
    if (kind === 'row') made = ['row', Ops.addRow(s, c.ri == null ? null : c.ri + 1).id];
    else { const r = c.row || s.rows[s.rows.length - 1]; made = ['col', Ops.addCol(s, r.id, c.ci == null ? null : c.ci + 1, kind === 'vsep').id]; }
  }, {right: 1});
  select(made[0], made[1]);
}
function leftComponents(root) {
  const cbtn = (label, icon, fn) => h('button', {class: 'cbtn', type: 'button', html: UI.icon(icon, 18), onclick: fn}, h('span', null, label));
  put(root, 
    h('p', {class: 'note'}, 'El componente se inserta debajo del elemento seleccionado, o al final de la columna principal si no hay selección.'),
    h('div', {class: 'cgrid'}, COMPONENTS.map(([label, icon, make]) => cbtn(label, icon, () => { let b; act('', s => { b = Ops.addBlock(s, make(s)); }, {right: 1}); select('block', b.id); }))),
    h('h3', {class: 'sub'}, 'Estructura'),
    h('div', {class: 'cgrid'}, cbtn('Fila', 'rows', () => addStructure('row')), cbtn('Columna', 'cols', () => addStructure('col')), cbtn('Separador vertical', 'vsep', () => addStructure('vsep'))));
}

/* ==========================================================================
   9. VISTA PREVIA
   La firma se dibuja dentro de un Shadow DOM con el mismo HTML de tablas que se
   exporta, de modo que los estilos de la aplicación no la alteran.
   ========================================================================== */
const PV_CSS = `
:host{all:initial;display:block}
.zoomer{margin:0 auto}
.win{position:relative;box-sizing:border-box;background:#fff;color:#202124;border:1px solid #cfd3da;border-radius:8px;overflow:hidden;font:13px/1.5 Arial,Helvetica,sans-serif;box-shadow:0 12px 32px -12px rgba(20,24,32,.28);transform-origin:0 0}
.win.dark{background:#1f1f1f;color:#e3e3e3;border-color:#3b3f46}
.bar{position:relative;display:flex;align-items:center;height:34px;padding:0 12px;font:600 12px Arial,Helvetica,sans-serif}
.gmail .bar{background:#f2f6fc;color:#1f1f1f}.gmail.dark .bar{background:#2b2d31;color:#e3e3e3}
.outlook .bar{background:#f5f5f5;color:#242424;border-bottom:1px solid #e0e0e0}.outlook.dark .bar{background:#292929;color:#e0e0e0;border-color:#3d3d3d}
.apple .bar{background:#ececec;color:#3c3c3c;border-bottom:1px solid #d5d5d5;justify-content:center}.apple.dark .bar{background:#323232;color:#ddd;border-color:#454545}
.dots{position:absolute;left:12px;display:flex;gap:6px}.dots i{width:10px;height:10px;border-radius:50%;background:#c4c4c4}.dark .dots i{background:#5a5a5a}
.hd{padding:0 14px;font-size:12px}
.hd div{display:flex;gap:8px;padding:7px 0;border-bottom:1px solid rgba(128,128,128,.22);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hd span{opacity:.6;min-width:44px}
.body{position:relative;padding:14px;overflow-x:auto}
.outlook .body{font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:14.5px}
.apple .body{font-family:'Helvetica Neue',Helvetica,Arial,sans-serif}
.msg p{margin:0 0 10px}
.dash{opacity:.55;margin:10px 0 4px}.gap{height:10px}
.sig{position:relative;display:block;min-height:8px}
.emptysig{padding:18px;border:1px dashed #b7bcc5;border-radius:6px;color:#6b7280;font:12px Arial,sans-serif;max-width:340px}
.quote{margin-top:18px;font-size:12px;opacity:.78}
.quote blockquote{margin:6px 0 0;padding-left:10px;border-left:2px solid rgba(128,128,128,.5)}
.quote p{margin:0 0 8px}
.foot{display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid rgba(128,128,128,.2)}
.send{font:600 12px Arial,sans-serif;padding:7px 18px;color:#fff;background:#0b57d0;border-radius:16px}
.outlook .send{border-radius:4px;background:#0f6cbd}.apple .send{border-radius:6px;background:#3478f6}
.mobile .hd div:first-child span{min-width:34px}
.sig [data-b]{cursor:pointer}
.sig [data-b]:hover{outline:1px dashed #1746c9;outline-offset:1px}
.dark .sig [data-b]:hover{outline-color:#8fb0ff}
.sig [data-sel]{outline:2px solid #1746c9 !important;outline-offset:1px}
.dark .sig [data-sel]{outline-color:#8fb0ff !important}
.sig [data-empty]{outline:1px dashed #9aa3b2;outline-offset:-1px;min-width:30px;height:26px}
.sig table[data-empty]{display:block}
.sig a{cursor:pointer}
.drop{position:absolute;height:3px;margin-top:-1px;background:#1746c9;border-radius:2px;pointer-events:none;z-index:5}
.tools{position:absolute;z-index:6;display:flex;gap:1px;padding:2px;background:#171a1f;border-radius:5px;box-shadow:0 4px 12px rgba(0,0,0,.25)}
.tools[hidden],.drop[hidden]{display:none}
.tools{flex-wrap:wrap;align-items:center;font:500 11.5px/1 Arial,Helvetica,sans-serif;color:#e8ebf0}
.tools button{all:unset;display:grid;place-items:center;min-width:24px;height:24px;border-radius:4px;color:#e8ebf0;cursor:pointer;font:500 11.5px/1 Arial,Helvetica,sans-serif}
.tools button.tx{padding:0 7px}
.tools button b,.tools button i{font:700 13px Georgia,serif}.tools button i{font-style:italic;font-weight:400}
.tools button:hover{background:#2f3540}.tools button:focus-visible{outline:2px solid #8fb0ff}
.tools button[aria-pressed=true]{background:#e8ebf0;color:#171a1f}
.tools button.add{background:#1746c9}
.tools .lbl{display:flex;align-items:center;gap:5px;padding:0 6px 0 4px;white-space:nowrap;color:#aeb6c4}
.tools i.sp{width:1px;height:16px;margin:0 3px;background:#3a4150}
.tools .cw{position:relative;width:18px;height:18px;margin:0 3px;border-radius:50%;border:2px solid #e8ebf0;overflow:hidden;cursor:pointer}
.tools .cw input{position:absolute;inset:-8px;width:40px;height:40px;opacity:0;cursor:pointer}
.addel{all:unset;display:inline-flex;align-items:center;gap:6px;margin-top:12px;padding:5px 10px;border:1px dashed #9aa3b2;border-radius:5px;color:#5b6472;font:500 12px Arial,Helvetica,sans-serif;cursor:pointer}
.addel:hover{border-color:#1746c9;color:#1746c9}.addel:focus-visible{outline:2px solid #1746c9}
.dark .addel{color:#b6bdc9;border-color:#5a6270}
@media (prefers-reduced-motion:no-preference){.win{transition:width .18s ease}}
`;
let pvRoot = null, pvDrag = null;

function initPreview() {
  pvRoot = $('#pvhost').attachShadow({mode: 'open'});
  pvRoot.innerHTML = `<style>${PV_CSS}</style><div class="zoomer"><div class="win"></div></div>`;
  pvRoot.addEventListener('click', e => {
    if (e.target.closest('a')) e.preventDefault();
    if (e.target.closest('.tools')) return;
    const ad = e.target.closest('.addel');
    if (ad) { addMenu(ad); return; }
    if (!e.target.closest('.sig')) { if (e.target.closest('.body')) select(null); return; }
    const b = e.target.closest('[data-b]'), c = e.target.closest('[data-c]'), r = e.target.closest('[data-r]');
    if (b) select('block', b.dataset.b); else if (c) select('col', c.dataset.c); else if (r) select('row', r.dataset.r); else select(null);
  });
  pvRoot.addEventListener('dblclick', e => {
    const el = e.target.closest('[data-b]'), hit = el && findBlock(el.dataset.b);
    if (hit && hit.block.type === 'image') { const im0 = blockImage(hit.block); if (im0) openCrop(im0); return; }
    if (hit && hit.block.type === 'text' && hit.block.bind.length) focusField((sig().fields.find(f => hit.block.bind.includes(f.type) && f.value.trim()) || {type: hit.block.bind[0]}).type);
  });
  /* Arrastrar bloques dentro de la vista previa */
  pvRoot.addEventListener('dragstart', e => {
    const el = e.target.closest && e.target.closest('.sig [data-b]');
    if (!el) { e.preventDefault(); return; }
    pvDrag = el.dataset.b; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', pvDrag);
  });
  const target = e => {
    const bEl = e.target.closest('.sig [data-b]');
    if (bEl) { const hit = findBlock(bEl.dataset.b); if (!hit) return null; const r = bEl.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2; return {col: hit.col.id, index: hit.bi + (after ? 1 : 0), rect: r, after}; }
    const cEl = e.target.closest('.sig [data-c]'), hit = cEl && findCol(cEl.dataset.c);
    if (hit && hit.col.kind !== 'vsep') return {col: hit.col.id, index: hit.col.blocks.length, rect: cEl.getBoundingClientRect(), after: true};
    return null;
  };
  pvRoot.addEventListener('dragover', e => {
    if (!pvDrag) return;
    const t = target(e), drop = $('.drop', pvRoot), body = $('.body', pvRoot);
    if (!t) { drop.hidden = true; return; }
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const z = App.state.ui.zoom, br = body.getBoundingClientRect();
    drop.hidden = false;
    drop.style.left = (t.rect.left - br.left) / z + body.scrollLeft + 'px'; drop.style.width = t.rect.width / z + 'px';
    drop.style.top = ((t.after ? t.rect.bottom : t.rect.top) - br.top) / z + 'px';
  });
  pvRoot.addEventListener('drop', e => {
    if (!pvDrag) return;
    const t = target(e), id = pvDrag; pvDrag = null; e.preventDefault();
    if (t) { act('', s => Ops.moveBlock(s, id, t.col, t.index), {right: 1}); select('block', id, {reveal: false}); }
  });
  pvRoot.addEventListener('dragend', () => { pvDrag = null; const d = $('.drop', pvRoot); if (d) d.hidden = true; });
  buildPvBar();
}

function blockAction(a, id) {
  if (a === 'del') act('', s => Ops.delBlock(s, id), {left: 1, right: 1});
  else if (a === 'dup') { let c; act('', s => { c = Ops.dupBlock(s, id); }, {right: 1}); if (c) select('block', c.id, {reveal: false}); }
  else act('', s => { const hit = findBlockIn(s, id); if (hit) Ops.nudge(hit.col.blocks, hit.bi, a === 'up' ? -1 : 1); }, {right: 1});
}

function buildPvBar() {
  const ui = App.state.ui, bar = $('#pvbar');
  const set = (k, v) => { ui[k] = v; if (k === 'device') { ui.pvWidth = v === 'mobile' ? 375 : 680; buildPvBar(); } renderPreview(); save(); };
  const range = h('input', {type: 'range', min: 280, max: 900, step: 5, 'aria-label': 'Ancho de la ventana de correo'}), out = h('output', null, ui.pvWidth + ' px');
  range.value = ui.pvWidth;
  range.addEventListener('input', () => { ui.pvWidth = +range.value; out.textContent = ui.pvWidth + ' px'; renderPreview(); save(); });
  bar.replaceChildren(
    UI.seg({label: 'Cliente de correo', get: () => ui.client, set: v => set('client', v), opts: [['gmail', 'Gmail'], ['outlook', 'Outlook'], ['apple', 'Apple Mail']]}),
    UI.seg({label: 'Dispositivo', get: () => ui.device, set: v => set('device', v), opts: [['desktop', UI.icon('monitor'), 'Escritorio'], ['mobile', UI.icon('phone'), 'Dispositivo móvil']]}),
    UI.seg({label: 'Modo del correo', get: () => ui.mailTheme, set: v => set('mailTheme', v), opts: [['light', UI.icon('sun'), 'Correo en modo claro'], ['dark', UI.icon('moon'), 'Correo en modo oscuro']]}),
    UI.seg({label: 'Contexto', get: () => ui.context, set: v => set('context', v), opts: [['new', 'Nuevo', 'Mensaje nuevo'], ['reply', 'Respuesta', 'Respuesta a un correo']]}),
    h('span', {class: 'sp'}),
    h('label', {class: 'rng'}, h('span', null, 'Ancho'), range, out),
    UI.sel({get: () => String(ui.zoom), set: v => set('zoom', +v), opts: [['0.75', '75 %'], ['1', '100 %'], ['1.25', '125 %'], ['1.5', '150 %'], ['2', '200 %']]}));
  bar.lastChild.setAttribute('aria-label', 'Zoom');
}

function mockHtml(ui) {
  const reply = ui.context === 'reply', subj = (reply ? 'Re: ' : '') + 'Coordinación del taller de robótica';
  const msg = reply ? '<p>Hola, Tomás:</p><p>Confirmado, nos vemos el jueves a las 10:00.</p><p>Saludos,</p>'
    : '<p>Hola, Tomás:</p><p>Te comparto la propuesta para el taller de robótica del mes próximo. Quedo atenta a tus comentarios.</p><p>Saludos,</p>';
  return `<div class="bar">${ui.client === 'apple' ? '<span class="dots"><i></i><i></i><i></i></span>' : ''}<span>${reply ? 'Responder' : 'Mensaje nuevo'}</span></div>
<div class="hd"><div><span>Para</span>Tomás Aguirre &lt;t.aguirre@correo.example&gt;</div><div><span>Asunto</span>${subj}</div></div>
<div class="body"><div class="msg">${msg}</div>${ui.client === 'gmail' ? '<div class="dash">--</div>' : '<div class="gap"></div>'}<div class="sig"></div><button class="addel" type="button">${UI.icon('plus', 14)}<span>Agregar elemento</span></button>
${reply ? '<div class="quote">El lun, 7 dic 2026 a las 16:42, Tomás Aguirre &lt;t.aguirre@correo.example&gt; escribió:<blockquote><p>Hola:</p><p>¿Podemos coordinar el taller para el jueves por la mañana?</p><p>Gracias,<br>Tomás</p></blockquote></div>' : ''}
<div class="tools" hidden></div>
<div class="drop" hidden></div></div>
<div class="foot"><span class="send">Enviar</span></div>`;
}

function renderPreview() {
  if (!pvRoot) return;
  const ui = App.state.ui, win = $('.win', pvRoot), key = [ui.client, ui.device, ui.context].join();
  /* Outlook clásico de Windows no dibuja esquinas redondeadas: la simulación lo refleja */
  const r = renderSig(sig(), {edit: true, dark: ui.mailTheme === 'dark', noRadius: ui.client === 'outlook'});
  win.className = `win ${ui.client} ${ui.mailTheme} ${ui.device}`;
  win.style.width = ui.pvWidth + 'px';
  if (win.dataset.k !== key) { win.dataset.k = key; win.innerHTML = mockHtml(ui); }
  const host = $('.sig', win);
  host.innerHTML = r.html || '<div class="emptysig">La firma está vacía. Agregá campos en Datos o piezas en Componentes.</div>';
  const z = ui.zoom, zm = $('.zoomer', pvRoot);
  win.style.transform = z === 1 ? '' : `scale(${z})`;
  zm.style.width = ui.pvWidth * z + 'px'; zm.style.height = win.offsetHeight * z + 'px';
  const tbl = host.querySelector('table');
  App.sigSize = tbl ? {w: tbl.offsetWidth, h: tbl.offsetHeight} : {w: 0, h: 0};
  markSel(); renderFoot();
}

/* Menú gráfico para insertar un componente junto a la selección */
function addMenu(anchor) {
  UI.menu(anchor, COMPONENTS.map(([label, icon, make]) => ({label, icon, act: () => { let b; act('', x => { b = Ops.addBlock(x, make(x)); }, {right: 1}); select('block', b.id, {reveal: false}); }})));
}
const blockImage = b => sig().images.filter(i => i.role === b.role)[b.pick === 'all' ? 0 : (b.idx || 0)] || null;

/* Barra contextual: las opciones más usadas de cada tipo de elemento, sobre el propio elemento */
function buildTools(tools, hit) {
  const b = hit.block, st = b.st, U = 'tb' + b.id, th = sig().theme, def = BLOCKS[b.type];
  const btn = (icon, title, fn, on) => { const x = h('button', {type: 'button', title, 'aria-label': title, html: icon[0] === '<' ? icon : UI.icon(icon, 14), onclick: fn}); if (on != null) x.setAttribute('aria-pressed', String(!!on)); return x; };
  const txt = (label, title, fn, on) => { const x = h('button', {type: 'button', class: 'tx', title, onclick: fn}, label); if (on != null) x.setAttribute('aria-pressed', String(!!on)); return x; };
  const sep = () => h('i', {class: 'sp'});
  const step = (get, set, d, min, max, what) => [btn('minus', 'Reducir ' + what, () => act(U + 'sz', () => set(clamp(get() - d, min, max)))), btn('plus', 'Agrandar ' + what, () => act(U + 'sz', () => set(clamp(get() + d, min, max))))];
  const out = [h('span', {class: 'lbl', html: UI.icon(def.icon, 14)}, h('span', null, def.n)), sep()];
  if (b.type === 'text' || b.type === 'label' || b.type === 'button') {
    const col = h('input', {type: 'color', title: 'Color del texto', 'aria-label': 'Color del texto'});
    const cur = b.type === 'button' ? b.fg : st.color, res = normHex(cur && cur[0] === '@' ? th.colors[cur.slice(1)] : cur) || normHex(th.colors.text);
    col.value = res; col.addEventListener('input', () => act(U + 'col', () => { if (b.type === 'button') b.fg = col.value; else st.color = col.value; }));
    out.push(...step(() => st.size || th.size, v => { st.size = v; }, 1, 8, 72, 'el texto'),
      btn('<b>N</b>', 'Negrita', () => act('', () => { st.weight = st.weight >= 600 ? 400 : 700; }), st.weight >= 600),
      btn('<i>K</i>', 'Cursiva', () => act('', () => { st.italic = !st.italic; }), st.italic),
      h('label', {class: 'cw', style: {background: res}}, col), sep());
  }
  if (b.type === 'image') {
    const k = b.shape === 'circle' ? (b.sizeBy === 'h' ? 'h' : 'w') : b.sizeBy, img = blockImage(b);
    const file = h('input', {type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true, onchange: e => { const f = e.target.files[0]; if (f && img) setLocalImage(img, f); }});
    out.push(...step(() => b[k] || 64, v => { b[k] = v; }, 8, 16, 900, 'la imagen'),
      txt('Original', 'Sin recorte de forma', () => act('', () => { b.shape = 'none'; }, {right: 1}), b.shape === 'none'),
      txt('Redonda', 'Esquinas redondeadas', () => act('', () => { b.shape = 'rounded'; }, {right: 1}), b.shape === 'rounded'),
      txt('Círculo', 'Recorte circular', () => act('', () => { b.shape = 'circle'; }, {right: 1}), b.shape === 'circle'), sep());
    if (img) out.push(file, txt('Filtros y fondo', 'Editar la imagen: filtros, quitar el fondo, recorte y máscara', () => openCrop(img)), txt('Cambiar', 'Cargar otro archivo', () => file.click()), sep());
  }
  if (b.type === 'social') out.push(...step(() => b.size, v => { b.size = v; }, 2, 14, 64, 'los iconos'),
    txt('Logotipos', 'Usar los logotipos de cada red', () => act('', () => { if (b.style === 'logo') b.style = 'solid-rounded'; else { b.style = 'logo'; b.colorMode = 'brand'; } }, {left: 1, right: 1}), b.style === 'logo'),
    txt(b.dir === 'v' ? 'En columna' : 'En fila', 'Cambiar entre fila y columna', () => act('', () => { b.dir = b.dir === 'v' ? 'h' : 'v'; }, {right: 1})), sep());
  if (b.type === 'monogram') out.push(...step(() => b.size, v => { b.size = v; }, 4, 20, 160, 'el monograma'), sep());
  if (b.type === 'qr') out.push(...step(() => b.size, v => { b.size = v; }, 8, 40, 240, 'el código'), sep());
  if (b.type === 'spacer') out.push(...step(() => b.h, v => { b.h = v; }, 2, 1, 120, 'el espacio'), sep());
  if (b.type === 'divider') out.push(...step(() => b.thick, v => { b.thick = v; }, 1, 1, 12, 'el grosor'), sep());
  if (b.type !== 'spacer') out.push(
    btn('al', 'Alinear a la izquierda', () => act('', () => { st.align = st.align === 'left' ? '' : 'left'; }, {right: 1}), st.align === 'left'),
    btn('ac', 'Centrar', () => act('', () => { st.align = st.align === 'center' ? '' : 'center'; }, {right: 1}), st.align === 'center'),
    btn('ar', 'Alinear a la derecha', () => act('', () => { st.align = st.align === 'right' ? '' : 'right'; }, {right: 1}), st.align === 'right'), sep());
  const add = btn('plus', 'Agregar un elemento debajo', () => addMenu(add)); add.classList.add('add');
  out.push(btn('up', 'Subir', () => blockAction('up', b.id)), btn('down', 'Bajar', () => blockAction('down', b.id)), btn('copy', 'Duplicar', () => blockAction('dup', b.id)), btn('trash', 'Eliminar', () => blockAction('del', b.id)), sep(), add,
    btn('sliders', 'Todas las opciones de este elemento', () => { App.state.ui.rightTab = 'el'; renderRight(); save(); }));
  tools.replaceChildren(...out);
}

function markSel() {
  if (!pvRoot) return;
  $$('[data-sel]', pvRoot).forEach(e => e.removeAttribute('data-sel'));
  const tools = $('.tools', pvRoot), sel = App.sel;
  if (!sel) { if (tools) { tools.hidden = true; tools.dataset.id = ''; } return; }
  const els = $$(`.sig [data-${sel.kind === 'block' ? 'b' : sel.kind === 'col' ? 'c' : 'r'}="${sel.id}"]`, pvRoot);
  els.forEach(e => e.setAttribute('data-sel', '1'));
  const hit = sel.kind === 'block' && findBlock(sel.id);
  if (!hit || !els[0] || !tools) { if (tools) tools.hidden = true; return; }
  const picking = pvRoot.activeElement && pvRoot.activeElement.type === 'color' && tools.dataset.id === sel.id;   // no redibujar con el selector de color abierto
  if (!picking) { buildTools(tools, hit); tools.dataset.id = sel.id; }
  const body = $('.body', pvRoot), z = App.state.ui.zoom, tr = els[0].getBoundingClientRect(), br = body.getBoundingClientRect();
  tools.hidden = false; tools.style.maxWidth = Math.max(160, body.clientWidth - 8) + 'px';
  const x = clamp((tr.left - br.left) / z + body.scrollLeft, 0, Math.max(0, body.clientWidth - tools.offsetWidth - 4));
  let y = (tr.top - br.top) / z - tools.offsetHeight - 6; if (y < 0) y = (tr.bottom - br.top) / z + 6;
  tools.style.left = x + 'px'; tools.style.top = y + 'px';
}

function renderFoot() {
  const n = renderSig(sig(), {embed: App.state.ui.embed}).html.length, sz = App.sigSize;
  $('#pvfoot').replaceChildren(
    h('span', {class: 'pvnote'}, 'Simulación orientativa: no sustituye una prueba real en cada cliente de correo.'),
    h('span', {class: 'sp'}),
    h('span', {class: 'metric', title: 'Tamaño de la firma'}, `${sz.w} × ${sz.h} px`),
    h('span', {class: 'metric' + (n > 10000 ? ' bad' : n > 8000 ? ' mid' : ''), title: 'Gmail admite firmas de hasta 10.000 caracteres'}, `${fmtInt(n)} de 10.000 caracteres`));
}

/* ==========================================================================
   10. PANEL DERECHO: diseño global, elemento seleccionado y capas
   ========================================================================== */
let _rightTab = '';
const RE = {right: 1}, BOTH = {left: 1, right: 1};
const bindProp = (o, k, U, re) => ({get: () => o[k], set: v => act(U + k, () => { o[k] = v; }, re)});
const WITH = (a, b) => Object.assign(a, b);

let _badge = '';
function renderRightTabs(onlyIfChanged) {
  const ui = App.state.ui, d = App.diag, n = d ? d.items.filter(i => i.sev !== 'info').length : 0, bad = d && d.items.some(i => i.sev === 'error'), key = ui.rightTab + n + bad;
  if (onlyIfChanged && key === _badge) return;
  _badge = key;
  UI.tabs($('#right-tabs'), [['design', 'Diseño'], ['el', 'Elemento'], ['layers', 'Capas'], ['diag', 'Diagnóstico', n ? {n, cls: bad ? 'err' : 'warn'} : null]],
    () => ui.rightTab, v => { ui.rightTab = v; renderRight(); save(); });
}
function renderRight() {
  const ui = App.state.ui, body = $('#right-body'), sc = body.scrollTop;
  renderRightTabs();
  body.textContent = '';
  ({design: rightDesign, el: rightElement, layers: rightLayers, diag: rightDiag})[ui.rightTab](body);
  body.scrollTop = _rightTab === ui.rightTab ? sc : 0; _rightTab = ui.rightTab;
}

/* ---------- Diseño global ---------- */
function rightDesign(root) {
  const s = sig(), th = s.theme, t = tplById(s.templateId), p = (k, re) => bindProp(th, k, 'th', re);
  const palBtn = pal => h('div', {class: 'pal'},
    h('button', {type: 'button', title: 'Aplicar la paleta ' + pal.name, onclick: () => act('', () => { th.colors = clone(pal.colors); }, RE)},
      h('span', {class: 'strip'}, ['primary', 'accent', 'text', 'muted', 'line'].map(k => h('i', {style: {background: pal.colors[k]}}))), h('span', null, pal.name)),
    pal.custom ? UI.ibtn('x', 'Eliminar la paleta ' + pal.name, () => { App.state.palettes = App.state.palettes.filter(x => x.id !== pal.id); renderRight(); save(); }, 'sm') : null);
  put(root, 
    UI.section('Paleta', [
      TOKENS.map(k => UI.field(TOKEN_NAMES[k], UI.color({get: () => th.colors[k], set: v => act('thc' + k, () => { th.colors[k] = v; }), tokens: false, none: k === 'bg', noneLabel: 'Sin fondo'}))),
      h('h3', {class: 'sub'}, 'Paletas'),
      h('div', {class: 'pals'}, PALETTES.concat(App.state.palettes).map(palBtn)),
      UI.btn('Guardar la paleta actual', async () => {
        const name = await UI.prompt('Guardar paleta', 'Nombre de la paleta', 'Mi paleta'); if (!name) return;
        App.state.palettes.push({id: uid('p'), name, colors: clone(th.colors), custom: true}); renderRight(); save(); UI.toast('Paleta guardada');
      }, {icon: 'plus', cls: 'wide'}),
    ], 'd-pal'),
    UI.section('Tipografía', [
      UI.field('Familia', UI.fontSel(p('font'))),
      UI.field('Tamaño base', UI.num(WITH(p('size'), {min: 9, max: 24, unit: 'px'}))),
      UI.field('Interlineado', UI.num(WITH(p('lh'), {min: 1, max: 2.4, step: .05}))),
      h('p', {class: 'note'}, 'Cada elemento hereda estos valores salvo que defina los propios en la pestaña Elemento.'),
    ], 'd-type'),
    UI.section('Lienzo', [
      UI.field('Ancho', UI.num(WITH(p('width'), {min: 160, max: 900, step: 10, unit: 'px'}))),
      UI.field('Relleno', UI.sides(p('pad'))),
      UI.field('Bordes', UI.border(p('bd'))),
      UI.field('Radio', UI.num(WITH(p('radius'), {max: 60, unit: 'px'}))),
    ], 'd-canvas'),
    UI.section('Plantilla', [
      h('p', {class: 'note'}, h('b', null, t.name), '. ', t.desc),
      h('div', {class: 'btnrow'}, UI.btn('Cambiar plantilla', openGallery, {icon: 'grid'}), UI.btn('Restablecer diseño', resetDesign, {icon: 'reset'})),
    ], 'd-tpl'));
}
async function resetDesign() {
  const s = sig(), t = tplById(s.templateId);
  if (!await UI.confirm('Restablecer diseño', `Se restauran la estructura, los colores y la tipografía de la plantilla «${t.name}». Tus datos, imágenes y redes se conservan.`, 'Restablecer')) return;
  act('', x => applyTemplate(x, t.id, false), BOTH); UI.toast('Diseño restablecido');
}

/* ---------- Elemento seleccionado ---------- */
function rightElement(root) {
  const sel = App.sel;
  if (!sel) {
    put(root, h('div', {class: 'empty'}, h('p', null, 'Seleccioná un elemento en la vista previa o en Capas para editarlo.'),
      h('p', null, 'Al seleccionar un elemento aparece sobre él una barra con sus opciones más usadas. Arrastrá un bloque para moverlo; con doble clic se edita su texto o su imagen.')));
    return;
  }
  if (sel.kind === 'block') elBlock(root, findBlock(sel.id));
  else if (sel.kind === 'col') elCol(root, findCol(sel.id));
  else elRow(root, findRow(sel.id));
}
function crumbs(hit) {
  const parts = [hit.col ? h('button', {type: 'button', onclick: () => select('row', hit.row.id)}, 'Fila ' + (hit.ri + 1)) : h('span', null, 'Fila ' + (hit.ri + 1))];
  if (hit.col) {
    const n = hit.col.kind === 'vsep' ? 'Separador' : 'Columna ' + (hit.row.cols.filter(c => c.kind !== 'vsep').indexOf(hit.col) + 1);
    parts.push('›', hit.block ? h('button', {type: 'button', onclick: () => select('col', hit.col.id)}, n) : h('span', null, n));
  }
  if (hit.block) parts.push('›', h('span', null, BLOCKS[hit.block.type].n));
  return h('nav', {class: 'crumbs', 'aria-label': 'Ubicación'}, parts);
}
const elHead = (title, icon, actions) => h('div', {class: 'elh'}, h('span', {html: UI.icon(icon)}), h('h2', null, title), h('div', {class: 'grp'}, actions));
const alignSeg = (o, U, re) => UI.seg({label: 'Alineación', get: () => o.align || '', set: v => act(U + 'al', () => { o.align = o.align === v ? '' : v; }, re),
  opts: [['left', UI.icon('al'), 'Izquierda'], ['center', UI.icon('ac'), 'Centro'], ['right', UI.icon('ar'), 'Derecha']]});

function typoSection(st, U, noColor) {
  const p = k => bindProp(st, k, U + 's');
  return UI.section('Tipografía', [
    UI.field('Familia', UI.fontSel(WITH(p('font'), {inherit: true}))),
    UI.field('Tamaño', UI.num({get: () => st.size, set: v => act(U + 'ssize', () => { st.size = v ? Math.max(8, v) : 0; }), max: 72, unit: 'px', auto: true})),
    UI.field('Interlineado', UI.num({get: () => st.lh, set: v => act(U + 'slh', () => { st.lh = v ? clamp(v, 1, 3) : 0; }), max: 3, step: .05, auto: true})),
    UI.field('Peso', UI.seg({get: () => String(st.weight), set: v => act(U + 'sw', () => { st.weight = +v; }), opts: [['400', 'Normal'], ['600', 'Semi'], ['700', 'Negrita']]})),
    UI.field('Estilo', h('div', {class: 'row'}, UI.tog(WITH(p('italic'), {label: 'Cursiva'})), UI.tog(WITH(p('upper'), {label: 'Mayúsculas'})))),
    UI.field('Espaciado', UI.num(WITH(p('ls'), {min: -3, max: 12, step: .1, unit: 'px'}))),
    noColor ? null : UI.field('Color', UI.color(WITH(p('color'), {none: true, noneLabel: 'Heredado'}))),
  ], 'e-typo');
}
function boxSection(st, U) {
  const p = k => bindProp(st, k, U + 's');
  return UI.section('Caja', [
    UI.field('Alineación', alignSeg(st, U + 's')),
    UI.field('Relleno', UI.sides(p('pad'))),
    UI.field('Fondo', UI.color(WITH(p('bg'), {none: true}))),
    UI.field('Bordes', UI.border(p('bd'))),
    UI.field('Radio', UI.num(WITH(p('radius'), {max: 80, unit: 'px'}))),
  ], 'e-box');
}

function elBlock(root, hit) {
  const b = hit.block, st = b.st, U = b.id, def = BLOCKS[b.type], s = sig(), ui = App.state.ui, c = [];
  const p = (k, re) => bindProp(b, k, U, re), px = (k, max, o) => UI.num(WITH(p(k), WITH({max, unit: 'px'}, o)));
  put(root, crumbs(hit), elHead(def.n, def.icon, [
    UI.ibtn('up', 'Subir', () => blockAction('up', b.id)), UI.ibtn('down', 'Bajar', () => blockAction('down', b.id)),
    UI.ibtn('copy', 'Duplicar (Ctrl+D)', () => blockAction('dup', b.id)),
    UI.ibtn(b.hidden ? 'eyeoff' : 'eye', b.hidden ? 'Mostrar' : 'Ocultar', () => act('', () => { b.hidden = !b.hidden; }, BOTH)),
    UI.ibtn('trash', 'Eliminar (Supr)', () => blockAction('del', b.id))]));
  switch (b.type) {
    case 'text':
      c.push(h('h3', {class: 'sub'}, 'Campos que muestra'),
        h('div', {class: 'chips'}, Object.keys(FIELD_TYPES).map(t => h('button', {type: 'button', class: 'chip', 'aria-pressed': String(b.bind.includes(t)),
          onclick: () => act('', () => { const i = b.bind.indexOf(t); if (i >= 0) b.bind.splice(i, 1); else b.bind.push(t); }, BOTH)}, FIELD_TYPES[t].n))),
        UI.field('Disposición', UI.seg(WITH(p('layout', RE), {opts: [['stack', 'Apilado'], ['inline', 'En línea'], ['chips', 'Etiquetas']]}))),
        b.layout === 'inline' ? UI.field('Separador', UI.text(p('sep'))) : null,
        b.layout === 'chips' ? [UI.field('Borde', UI.color(WITH(p('chipColor'), {none: true, noneLabel: 'Heredado'}))), UI.field('Radio', px('chipRadius', 30))] : [
          UI.field('Prefijo', UI.sel(WITH(p('prefix', BOTH), {opts: [['none', 'Sin prefijo'], ['short', 'Inicial: T, E, W'], ['label', 'Etiqueta: Tel., Correo'], ['code', 'Clave: tel:, mail:']]}))),
          b.prefix !== 'none' ? UI.field('Color del prefijo', UI.color(p('prefixColor'))) : null,
          UI.field('Color de enlaces', UI.color(WITH(p('linkColor'), {none: true, noneLabel: 'Heredado'}))),
          UI.field('Subrayar enlaces', UI.tog(p('underline'))),
        ],
        h('p', {class: 'note'}, 'El orden de los campos es el de la pestaña Datos.'));
      break;
    case 'label':
      c.push(UI.field('Texto', UI.text(WITH(p('text'), {multi: true, rows: 2}))), UI.field('Enlace', UI.text(WITH(p('url'), {ph: 'https://… (opcional)', type: 'url'}))));
      break;
    case 'image': {
      const imgs = s.images.filter(i => i.role === b.role), main = b.sizeBy === 'h' ? 'h' : 'w', other = main === 'w' ? 'h' : 'w';
      const dim = k => UI.field(k === 'w' ? 'Ancho' : 'Alto', px(k, k === 'w' ? 900 : 600, {auto: k !== main}));
      c.push(UI.field('Imagen', UI.sel(WITH(p('role', BOTH), {opts: Object.keys(IMAGE_ROLES).map(k => [k, IMAGE_ROLES[k].n])}))),
        UI.field('Mostrar', UI.seg(WITH(p('pick', RE), {opts: [['first', 'Una'], ['all', 'Todas las de este tipo']]}))),
        b.pick === 'first' && imgs.length > 1 ? UI.field('Cuál', UI.sel({get: () => String(b.idx), set: v => act(U + 'idx', () => { b.idx = +v; }), opts: imgs.map((x, i) => [String(i), `${i + 1}. ${x.alt || x.name || 'Imagen'}`])})) : null,
        UI.field('Forma', UI.seg(WITH(p('shape', RE), {opts: [['none', 'Original'], ['rounded', 'Redondeada'], ['circle', 'Círculo']]}))),
        b.shape === 'rounded' ? UI.field('Radio', px('radius', 80)) : null,
        b.shape === 'circle' ? UI.field('Diámetro', px(main, 600)) : [
          UI.field('Medir por', UI.seg(WITH(p('sizeBy', RE), {opts: [['w', 'Ancho'], ['h', 'Alto']]}))), dim(main),
          UI.field('Mantener proporción', UI.tog(p('lock', RE))), b.lock ? null : dim(other)],
        UI.field('Borde', px('bdw', 12)), UI.field('Color del borde', UI.color(p('bdc'))),
        b.pick === 'all' ? UI.field('Separación', px('gap', 80)) : null,
        !imgs.length ? h('p', {class: 'note'}, 'No hay imágenes de este tipo. Agregá una en la pestaña Imágenes.') : null,
        UI.btn('Editar archivo, URL y texto alternativo', () => { ui.leftTab = 'img'; renderLeft(); save(); }, {icon: 'image', cls: 'wide'}));
      break;
    }
    case 'social':
      c.push(socialControls([b], U), UI.btn('Editar redes y enlaces', () => { ui.leftTab = 'soc'; renderLeft(); save(); }, {icon: 'share', cls: 'wide'}));
      break;
    case 'divider':
      c.push(UI.field('Grosor', UI.num(WITH(p('thick'), {min: 1, max: 12, unit: 'px'}))), UI.field('Color', UI.color(p('color'))),
        UI.field('Trazo', UI.sel(WITH(p('line'), {opts: [['solid', 'Continuo'], ['dashed', 'Guiones'], ['dotted', 'Puntos'], ['double', 'Doble']]}))),
        UI.field('Largo', px('w', 900, {auto: true, ph: '100 %'})));
      break;
    case 'spacer': c.push(UI.field('Alto', UI.num(WITH(p('h'), {min: 1, max: 120, unit: 'px'})))); break;
    case 'monogram':
      c.push(UI.field('Letras', UI.text(WITH(p('letters'), {ph: initials(s) || 'AB'})), 'Vacío: usa las iniciales del nombre.'),
        UI.field('Tamaño', UI.num(WITH(p('size'), {min: 20, max: 160, unit: 'px'}))),
        UI.field('Forma', UI.seg(WITH(p('shape', RE), {opts: [['square', 'Cuadrado'], ['rounded', 'Redondeado'], ['circle', 'Círculo']]}))),
        b.shape === 'rounded' ? UI.field('Radio', px('radius', 80)) : null,
        UI.field('Fondo', UI.color(p('bg'))), UI.field('Color de letra', UI.color(WITH(p('fg'), {none: true, noneLabel: 'Automático'}))));
      break;
    case 'button':
      c.push(UI.field('Texto', UI.text(p('text'))),
        UI.field('Destino', UI.sel(WITH(p('from', RE), {opts: [['calendar', 'Calendario de reservas'], ['web', 'Sitio web'], ['email', 'Correo electrónico'], ['whatsapp', 'WhatsApp'], ['link', 'Primer enlace personalizado'], ['custom', 'Otra URL']]}))),
        b.from === 'custom' ? UI.field('URL', UI.text(WITH(p('url'), {ph: 'https://…', type: 'url'}))) : null,
        !buttonHref(s, b) ? h('p', {class: 'note warn'}, 'El destino elegido está vacío: el botón no se exportará hasta completarlo.') : null,
        UI.field('Fondo', UI.color(WITH(p('bg'), {none: true, noneLabel: 'Sin fondo'}))), UI.field('Color de letra', UI.color(WITH(p('fg'), {none: true, noneLabel: 'Automático'}))),
        UI.field('Radio', px('radius', 40)), UI.field('Relleno horizontal', px('px', 60)), UI.field('Relleno vertical', px('py', 40)),
        UI.field('Borde', px('bdw', 8)), UI.field('Color del borde', UI.color(p('bdc'))));
      break;
    case 'shapes':
      b.items.forEach((it, i) => {
        const q = (k, max, title) => { const n = UI.num({get: () => it[k], set: v => act(U + 'it' + i + k, () => { it[k] = v; }), min: k === 'r' ? 0 : 1, max}); n.title = title; n.setAttribute('aria-label', title); return n; };
        c.push(h('div', {class: 'shrow'}, q('w', 900, 'Ancho'), q('h', 300, 'Alto'), q('r', 150, 'Radio'),
          UI.ibtn('trash', 'Quitar forma', () => act('', () => { b.items.splice(i, 1); }, RE), 'sm'),
          UI.color({get: () => it.color, set: v => act(U + 'it' + i + 'c', () => { it.color = v; })})));
      });
      c.push(h('p', {class: 'note'}, 'Cada forma: ancho, alto y radio en píxeles.'),
        UI.btn('Agregar forma', () => act('', () => { b.items.push({w: 24, h: 24, color: '@accent', r: 0}); }, RE), {icon: 'plus', cls: 'wide', disabled: b.items.length >= 12}),
        UI.field('Separación', px('gap', 60)));
      break;
    case 'qr': {
      const text = qrText(s, b);
      c.push(UI.field('Contenido', UI.sel(WITH(p('from', RE), {opts: [['web', 'Sitio web'], ['email', 'Correo electrónico'], ['whatsapp', 'WhatsApp'], ['vcard', 'Tarjeta de contacto (vCard)'], ['custom', 'Texto o URL propios']]}))),
        b.from === 'custom' ? UI.field('Texto', UI.text(WITH(p('text'), {multi: true, rows: 2, ph: 'https://…'}))) : null,
        UI.field('Tamaño', UI.num(WITH(p('size'), {min: 40, max: 240, unit: 'px'}))),
        UI.field('Color', UI.color(WITH(p('fg'), {tokens: false}))), UI.field('Fondo', UI.color(WITH(p('bg'), {tokens: false}))),
        UI.field('Margen', UI.num(WITH(p('margin'), {max: 8}))), UI.field('Texto alternativo', UI.text(p('alt'))),
        UI.field('URL pública', UI.text(WITH(p('url'), {ph: 'https://… del PNG publicado', type: 'url'}))),
        h('p', {class: 'note'}, text ? 'El código se genera en este navegador. Para que viaje con la firma, publicalo en ' + HOST.place() + '; si después cambiás su contenido o sus colores, volvé a publicarlo.' : 'El origen elegido está vacío: completá el dato para generar el código.'),
        UI.btn('Publicar el código en ' + HOST.place(), () => publishQr(b.id), {icon: 'cloud', cls: 'wide', disabled: !text}),
        UI.btn('Descargar el código como PNG', () => { const d = text && qrImage(text, b); if (d) download('codigo-qr.png', dataToBlob(d)); else UI.toast('No hay contenido para generar el código.', 'err'); }, {icon: 'download', cls: 'wide'}));
      break;
    }
  }
  if (c.length) put(root, UI.section('Contenido', c, 'e-content'));
  if (def.typo && (b.type !== 'social' || b.style === 'names')) put(root, typoSection(st, U, b.type === 'monogram' || b.type === 'button' || b.type === 'social'));
  put(root, boxSection(st, U), h('div', {class: 'btnrow'}, UI.btn('Restablecer estilo', () => act('', () => { b.st = Object.assign({}, ST0, {pad: [0, 0, 0, 0]}, def.s); }, RE), {icon: 'reset'})));
}

function elCol(root, hit) {
  const c = hit.col, U = c.id, p = (k, re) => bindProp(c, k, U, re), sep = c.kind === 'vsep', cols = hit.row.cols;
  const add = isSep => { let n; act('', s => { n = Ops.addCol(s, hit.row.id, cols.indexOf(c) + 1, isSep); }, RE); select('col', n.id); };
  put(root, crumbs(hit), elHead(sep ? 'Separador vertical' : 'Columna', sep ? 'vsep' : 'cols', [
    UI.ibtn('left', 'Mover a la izquierda', () => act('', () => Ops.nudge(cols, cols.indexOf(c), -1), RE)),
    UI.ibtn('right', 'Mover a la derecha', () => act('', () => Ops.nudge(cols, cols.indexOf(c), 1), RE)),
    UI.ibtn('copy', 'Duplicar', () => { let n; act('', s => { n = Ops.dupCol(s, c.id); }, RE); if (n) select('col', n.id); }),
    UI.ibtn('trash', 'Eliminar', () => act('', s => Ops.delCol(s, c.id), BOTH))]));
  if (sep) put(root, UI.section('Separador', [
    UI.field('Grosor', UI.num(WITH(p('thick'), {min: 1, max: 12, unit: 'px'}))), UI.field('Color', UI.color(p('color'))),
    UI.field('Espacio lateral', UI.num(WITH(p('pad'), {max: 60, unit: 'px'})))], 'e-vsep'));
  else put(root, UI.section('Columna', [
    UI.field('Ancho', UI.num(WITH(p('w'), {max: 900, unit: 'px', auto: true})), 'Vacío: ocupa el espacio disponible.'),
    UI.field('Alineación', alignSeg(c, U)),
    UI.field('Alineación vertical', UI.sel(WITH(p('valign'), {opts: [['', 'Según la fila'], ['top', 'Arriba'], ['middle', 'Centro'], ['bottom', 'Abajo']]}))),
    UI.field('Relleno', UI.sides(p('pad'))), UI.field('Fondo', UI.color(WITH(p('bg'), {none: true}))),
    UI.field('Bordes', UI.border(p('bd'))), UI.field('Radio', UI.num(WITH(p('radius'), {max: 80, unit: 'px'})))], 'e-col'));
  put(root, h('div', {class: 'btnrow'}, UI.btn('Columna a la derecha', () => add(false), {icon: 'cols'}), UI.btn('Separador a la derecha', () => add(true), {icon: 'vsep'})));
}

function elRow(root, hit) {
  const r = hit.row, U = r.id, p = (k, re) => bindProp(r, k, U, re);
  const idx = () => sig().rows.indexOf(r);
  put(root, crumbs(hit), elHead('Fila ' + (hit.ri + 1), 'rows', [
    UI.ibtn('up', 'Subir', () => act('', s => Ops.nudge(s.rows, idx(), -1), RE)), UI.ibtn('down', 'Bajar', () => act('', s => Ops.nudge(s.rows, idx(), 1), RE)),
    UI.ibtn('copy', 'Duplicar', () => { let n; act('', s => { n = Ops.dupRow(s, r.id); }, RE); if (n) select('row', n.id); }),
    UI.ibtn('trash', 'Eliminar', () => act('', s => Ops.delRow(s, r.id), BOTH))]),
    UI.section('Fila', [
      UI.field('Alineación vertical', UI.seg(WITH(p('valign'), {opts: [['top', 'Arriba'], ['middle', 'Centro'], ['bottom', 'Abajo']]}))),
      UI.field('Ancho completo', UI.tog(p('full', RE)), 'Desactivado: las columnas se ajustan a su contenido.'),
      r.full ? null : UI.field('Alineación', alignSeg(r, U)),
      UI.field('Relleno', UI.sides(p('pad'))), UI.field('Fondo', UI.color(WITH(p('bg'), {none: true}))),
      UI.field('Bordes', UI.border(p('bd'))), UI.field('Radio', UI.num(WITH(p('radius'), {max: 80, unit: 'px'})))], 'e-row'),
    h('div', {class: 'btnrow'},
      UI.btn('Fila debajo', () => { let n; act('', s => { n = Ops.addRow(s, idx() + 1); }, RE); select('row', n.id); }, {icon: 'rows'}),
      UI.btn('Columna', () => { let n; act('', s => { n = Ops.addCol(s, r.id); }, RE); select('col', n.id); }, {icon: 'cols'}),
      UI.btn('Separador vertical', () => { let n; act('', s => { n = Ops.addCol(s, r.id, null, true); }, RE); select('col', n.id); }, {icon: 'vsep'})));
}

/* ---------- Capas: árbol de filas, columnas y bloques ---------- */
function blockLabel(b) {
  if (b.type === 'text') return b.bind.length ? b.bind.map(t => FIELD_TYPES[t].n).join(', ') : 'Texto sin campos';
  if (b.type === 'label') return '«' + (b.text.trim().slice(0, 30) || 'vacío') + '»';
  if (b.type === 'image') return IMAGE_ROLES[b.role].n + (b.pick === 'all' ? ' (todas)' : '');
  return BLOCKS[b.type].n;
}
function rightLayers(root) {
  const s = sig(), sel = App.sel || {}, on = (k, id) => sel.kind === k && sel.id === id ? ' on' : '', tree = h('div', {class: 'tree'});
  const node = (icon, label, fn) => h('button', {type: 'button', class: 'lyn', html: UI.icon(icon, 14), onclick: fn}, h('span', null, label));
  s.rows.forEach((r, ri) => {
    tree.append(h('div', {class: 'ly ly-r' + on('row', r.id)}, node('rows', 'Fila ' + (ri + 1), () => select('row', r.id, {reveal: false})), h('span', {class: 'ia'},
      UI.ibtn('up', 'Subir fila', () => act('', x => Ops.nudge(x.rows, ri, -1), RE), 'sm'), UI.ibtn('down', 'Bajar fila', () => act('', x => Ops.nudge(x.rows, ri, 1), RE), 'sm'),
      UI.ibtn('copy', 'Duplicar fila', () => act('', x => Ops.dupRow(x, r.id), RE), 'sm'), UI.ibtn('trash', 'Eliminar fila', () => act('', x => Ops.delRow(x, r.id), BOTH), 'sm'))));
    let n = 0;
    r.cols.forEach((c, ci) => {
      const sep = c.kind === 'vsep'; if (!sep) n++;
      tree.append(h('div', {class: 'ly ly-c' + on('col', c.id), data: sep ? {} : {col: c.id, top: '1'}},
        node(sep ? 'vsep' : 'cols', sep ? 'Separador vertical' : `Columna ${n}${c.w ? ` (${c.w} px)` : ''}`, () => select('col', c.id, {reveal: false})), h('span', {class: 'ia'},
          UI.ibtn('left', 'Mover a la izquierda', () => act('', () => Ops.nudge(r.cols, ci, -1), RE), 'sm'), UI.ibtn('right', 'Mover a la derecha', () => act('', () => Ops.nudge(r.cols, ci, 1), RE), 'sm'),
          UI.ibtn('copy', 'Duplicar columna', () => act('', x => Ops.dupCol(x, c.id), RE), 'sm'), UI.ibtn('trash', 'Eliminar columna', () => act('', x => Ops.delCol(x, c.id), BOTH), 'sm'))));
      if (sep) return;
      c.blocks.forEach((b, bi) => tree.append(h('div', {class: 'ly ly-b' + on('block', b.id) + (b.hidden ? ' off' : ''), draggable: true, data: {b: b.id, col: c.id, bi}},
        gripEl(), node(BLOCKS[b.type].icon, blockLabel(b), () => select('block', b.id, {reveal: false})), h('span', {class: 'ia'},
          UI.ibtn('copy', 'Duplicar', () => act('', x => Ops.dupBlock(x, b.id), RE), 'sm'), UI.ibtn('trash', 'Eliminar', () => act('', x => Ops.delBlock(x, b.id), BOTH), 'sm')))));
      if (!c.blocks.length) tree.append(h('div', {class: 'ly ly-e', data: {col: c.id, top: '1'}}, 'Columna vacía: suelte acá un bloque'));
    });
  });
  /* Arrastrar bloques entre columnas */
  let drag = null;
  const clear = () => $$('.da,.db', tree).forEach(x => x.classList.remove('da', 'db'));
  const tgt = e => {
    const it = e.target.closest('.ly-b');
    if (it) { const r = it.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2; return {el: it, col: it.dataset.col, index: +it.dataset.bi + (after ? 1 : 0), after}; }
    const c = e.target.closest('[data-top]'); return c ? {el: c, col: c.dataset.col, index: 0, after: true} : null;
  };
  tree.addEventListener('dragstart', e => { const it = e.target.closest('.ly-b'); if (!it) return; drag = it.dataset.b; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', drag); });
  tree.addEventListener('dragover', e => { if (!drag) return; const t = tgt(e); clear(); if (!t) return; e.preventDefault(); t.el.classList.add(t.after ? 'da' : 'db'); });
  tree.addEventListener('drop', e => { if (!drag) return; e.preventDefault(); const t = tgt(e), id = drag; drag = null; clear(); if (t) act('', x => Ops.moveBlock(x, id, t.col, t.index), RE); });
  tree.addEventListener('dragend', () => { drag = null; clear(); });
  put(root, h('div', {class: 'btnrow line'}, UI.btn('Fila', () => addStructure('row'), {icon: 'plus', cls: 'sm'}), UI.btn('Columna', () => addStructure('col'), {icon: 'plus', cls: 'sm'}), UI.btn('Separador vertical', () => addStructure('vsep'), {icon: 'plus', cls: 'sm'})),
    tree, h('p', {class: 'note'}, 'Arrastrá los bloques por el asa para cambiarlos de lugar o de columna.'));
}

/* ==========================================================================
   11. VALIDADOR
   Reglas heurísticas sobre el modelo y el HTML exportado. Los indicadores son
   estimaciones orientativas: no provienen de pruebas en clientes reales.
   ========================================================================== */
function validate(s) {
  const items = [], sc = {compat: 100, access: 100, legib: 100, size: 100}, th = s.theme, ui = App.state.ui;
  const add = (sev, cat, msg, o = {}) => { items.push({sev, cat, msg, sel: o.sel, tab: o.tab}); for (const k in sc) if (o[k]) sc[k] -= o[k]; };
  const std = renderSig(s, {embed: ui.embed}), all = renderSig(s, {png: true}), chars = std.html.length;
  const C = v => { let c = String(v || ''); if (c[0] === '@') c = th.colors[c.slice(1)] || ''; return normHex(c); };
  const q = t => '«' + t + '»', ratio = n => n.toFixed(1).replace('.', ',') + ':1';

  /* --- Tamaño --- */
  if (chars > 10000) add('error', 'Tamaño', `El HTML mide ${fmtInt(chars)} caracteres y supera los 10.000 que admite Gmail en una firma.`, {size: 45, compat: 15});
  else if (chars > 8000) add('warn', 'Tamaño', `El HTML mide ${fmtInt(chars)} caracteres: queda poco margen hasta los 10.000 que admite Gmail.`, {size: 15});
  if (th.width > 650) add('error', 'Tamaño', `La firma mide ${th.width} px de ancho. Por encima de 600 a 650 px suele recortarse o reducirse.`, {size: 25, compat: 10});
  else if (th.width > 600) add('warn', 'Tamaño', `La firma mide ${th.width} px de ancho: conviene no pasar de 600 px.`, {size: 10});
  else if (th.width > 480) add('info', 'Tamaño', `En un teléfono (unos 360 px) una firma de ${th.width} px se reduce o requiere desplazamiento horizontal.`, {size: 3});
  const hgt = App.sigSize.h;
  if (hgt > 320) add('warn', 'Tamaño', `La firma mide unos ${hgt} px de alto: ocupa más que la mayoría de los mensajes breves.`, {size: 10});

  /* --- Imágenes y recursos --- */
  let nImg = 0, nLocal = 0;
  for (const u of all.used) {
    if (u.im) {
      const im = u.im, name = q(im.alt.trim() || IMAGE_ROLES[im.role].n), sel = {kind: 'block', id: u.b.id}; nImg++;
      if (!im.local && !im.url.trim()) { add('info', 'Imágenes', `${q(IMAGE_ROLES[im.role].n)} todavía no tiene archivo ni URL.`, {tab: 'img'}); continue; }
      if (im.url.trim() && !isHttps(im.url)) add('error', 'Imágenes', `La URL de ${name} no es válida: debe empezar con https://.`, {tab: 'img', compat: 12});
      else if (im.err) add('error', 'Imágenes', `No se pudo cargar la URL de ${name}. Verificá que sea pública.`, {tab: 'img', compat: 12});
      else if (!isHttps(im.url)) add('error', 'Recursos locales', `${name} es un archivo local: los destinatarios no la verán. Publicala en ${HOST.place()} desde la pestaña Imágenes o pegá su URL HTTPS.`, {tab: 'img', compat: nLocal++ ? 7 : 18});
      if (!im.alt.trim()) add('warn', 'Accesibilidad', `${q(IMAGE_ROLES[im.role].n)} no tiene texto alternativo.`, {tab: 'img', access: 12});
      if (im.bytes > 300000) add('error', 'Peso', `${name} pesa ${fmtBytes(im.bytes)}. Reducila por debajo de 100 KB.`, {tab: 'img', size: 20});
      else if (im.bytes > 120000) add('warn', 'Peso', `${name} pesa ${fmtBytes(im.bytes)}: conviene bajar de 100 KB.`, {tab: 'img', size: 8});
      if (im.w && u.w && im.w > u.w * 3.2 && (!im.bytes || im.bytes > 60000)) add('warn', 'Peso', `${name} mide ${im.w} px de ancho para mostrarse a ${u.w} px. Con el doble (${u.w * 2} px) alcanza.`, {tab: 'img', size: 5});
      else if (im.w && u.w && im.w < u.w * .98) add('info', 'Imágenes', `${name} se muestra más grande que su tamaño real (${im.w} px) y puede verse pixelada.`, {sel});
      if (u.forced) add('warn', 'Compatibilidad', `${name} se muestra con una proporción distinta a la original; algunos clientes la deformarán. Recortala desde Imágenes.`, {sel, compat: 5});
      if (!im.w) add('info', 'Imágenes', `No se conocen las dimensiones de ${name}; la altura no quedará declarada en el HTML.`, {tab: 'img', compat: 2});
      if (im.link.trim() && !safeUrl(im.link)) add('error', 'Enlaces', `El enlace de ${name} no es una URL válida.`, {tab: 'img', compat: 6});
    } else if (u.qr) {
      const sel = {kind: 'block', id: u.qr.id}; nImg++;
      if (!u.text) add('warn', 'Imágenes', 'El código QR no tiene contenido y no se mostrará.', {sel});
      else if (!u.url) add('error', 'Recursos locales', 'El código QR se genera en este navegador. Descargalo, publicalo y pegá su URL HTTPS para que viaje con la firma.', {sel, compat: nLocal++ ? 7 : 18});
      if (u.qr.size < 60) add('warn', 'Legibilidad', `Un código QR de ${u.qr.size} px puede ser difícil de escanear. Usá 60 px o más.`, {sel, legib: 5});
      if (contrast(u.qr.fg, u.qr.bg) < 3) add('warn', 'Accesibilidad', 'El código QR tiene poco contraste entre módulos y fondo: puede no leerse.', {sel, access: 8});
    }
  }
  s.socials.forEach(n => { if (n.icon.trim() && !isHttps(n.icon)) add('error', 'Imágenes', `El icono propio de ${SOCIALS[n.net].n} debe ser una URL https://.`, {tab: 'soc', compat: 6}); });
  if (nImg) add('info', 'Compatibilidad', 'Muchos clientes bloquean las imágenes externas hasta que el destinatario las habilita. Los datos esenciales deben estar en texto.');
  if (nImg > 4) add('warn', 'Contenido', `La firma muestra ${nImg} imágenes. Más de tres o cuatro recargan el mensaje.`, {legib: 6, size: 6});
  if (ui.embed && std.feats.base64) add('error', 'Compatibilidad', 'La exportación incrusta imágenes en Base64. Gmail y Outlook suelen descartarlas: úsela solo para pruebas.', {compat: 30, size: 10});

  /* --- Enlaces --- */
  const bound = Ops.boundTypes(s);
  s.fields.forEach(f => {
    const v = f.value.trim(), def = FIELD_TYPES[f.type]; if (!v || !bound.has(f.type)) return;
    const bad = msg => add('error', 'Enlaces', msg, {tab: 'data', compat: 6});
    if (def.kind === 'mail' && !isEmail(v)) bad(`El correo ${q(v)} no tiene un formato válido.`);
    else if (def.kind === 'web' && !safeUrl(v)) bad(`El sitio web ${q(v)} no es una dirección válida.`);
    else if (def.kind === 'tel' && !telHref(v)) add('warn', 'Enlaces', `El teléfono ${q(v)} no parece completo: no se generará el enlace para llamar.`, {tab: 'data', compat: 3});
    else if (def.kind === 'wa' && !waHref(v)) add('warn', 'Enlaces', `El WhatsApp ${q(v)} necesita el número completo con código de país.`, {tab: 'data', compat: 3});
    else if (def.kind === 'link' && !f.url.trim()) add('warn', 'Enlaces', `El enlace ${q(v)} no tiene URL: se mostrará como texto.`, {tab: 'data', compat: 3});
    else if (def.kind === 'link' && !safeUrl(f.url)) bad(`La URL del enlace ${q(v)} no es válida.`);
    else if ((def.kind === 'web' && /^http:/i.test(v)) || (def.kind === 'link' && /^http:/i.test(f.url.trim()))) add('info', 'Enlaces', `${q(v)} usa http:// sin cifrado. Preferí https://.`, {tab: 'data'});
  });
  if (Ops.hasBlock(s, 'social')) s.socials.forEach(n => {
    if (!n.url.trim()) add('warn', 'Enlaces', `${SOCIALS[n.net].n} no tiene URL y no se mostrará.`, {tab: 'soc', compat: 2});
    else if (!safeUrl(n.url)) add('error', 'Enlaces', `La URL de ${SOCIALS[n.net].n} no es válida.`, {tab: 'soc', compat: 6});
  });

  /* --- Contraste, tipografía y densidad --- */
  const fonts = new Set(), colors = new Set(), seen = new Set(); let lines = 0;
  const check = (fg, bg, size, bold, what, sel) => {
    if (!fg || !bg) return; const r = contrast(fg, bg), need = size >= 24 || (size >= 18.5 && bold) ? 3 : 4.5, key = what + fg + bg;
    if (r >= need || seen.has(key)) return; seen.add(key);
    add(r < 3 ? 'error' : 'warn', 'Contraste', `Contraste bajo en ${what}: ${ratio(r)} (se recomienda ${need === 3 ? '3:1' : '4,5:1'}).`, {sel, access: r < 3 ? 14 : 8, legib: 5});
  };
  eachBlock(s, (b, c, r) => {
    if (b.hidden) return;
    const st = b.st, bg = C(st.bg) || C(c.bg) || C(r.bg) || C(th.colors.bg) || '#ffffff', size = st.size || th.size, sel = {kind: 'block', id: b.id}, fg = C(st.color || '@text');
    if (b.type === 'text' || b.type === 'label') {
      const fs = b.type === 'text' ? s.fields.filter(f => b.bind.includes(f.type) && f.value.trim()) : [];
      if (b.type === 'text' && !fs.length) return;
      if (b.type === 'label' && !b.text.trim()) return;
      const what = q(blockLabel(b)), len = b.type === 'text' ? fs.reduce((a, f) => a + f.value.length, 0) : b.text.length;
      lines += b.type === 'text' ? (b.layout === 'stack' ? fs.length : 1) : (len > 24 ? 1 : 0);       // los rótulos breves no cuentan como línea
      fonts.add(st.font || th.font); colors.add(fg);
      check(fg, bg, size, st.weight >= 700, what, sel);
      if (b.type === 'text') {
        if (b.linkColor && fs.some(f => FIELD_TYPES[f.type].kind)) check(C(b.linkColor), bg, size, st.weight >= 700, 'los enlaces de ' + what, sel);
        if (b.prefix !== 'none' && b.layout !== 'chips') check(C(b.prefixColor || '@accent'), bg, size, true, 'el prefijo de ' + what, sel);
        if (fs.some(f => f.type === 'legal') && len > 420) add('warn', 'Contenido', `El aviso legal tiene ${len} caracteres. Un texto más breve, o un enlace a la política completa, se lee mejor.`, {tab: 'data', legib: 6, size: 5});
      }
      if (size < 10) add('warn', 'Legibilidad', `${what} usa texto de ${size} px. Por debajo de 10 px cuesta leerlo, sobre todo en teléfonos.`, {sel, legib: 9, access: 6});
      if ((st.lh || th.lh) < 1.15 && len > 60) add('warn', 'Legibilidad', `${what} tiene un interlineado muy ajustado para un texto de varias líneas.`, {sel, legib: 5});
      if (st.upper && len > 60) add('info', 'Legibilidad', `${what} está en mayúsculas y supera los 60 caracteres: se lee con más esfuerzo.`, {sel, legib: 3});
    } else if (b.type === 'social') {
      const list = s.socials.filter(n => safeUrl(n.url) && !isHttps(n.icon)); if (!list.length) return;
      if (b.style === 'names') { fonts.add(st.font || th.font); lines++; check(C(b.color) || fg, bg, size, false, 'los nombres de redes', sel); return; }
      if (b.style === 'logo') { add('info', 'Compatibilidad', 'Los logotipos de redes se cargan desde img.icons8.com: dependen de ese servicio y su licencia gratuita pide atribución. Si no cargan, el destinatario verá el nombre de la red.', {sel, compat: 3}); return; }
      const solid = b.style.startsWith('solid');
      (b.colorMode === 'brand' ? list.map(n => [SOCIALS[n.net].c, SOCIALS[n.net].n]) : [[C(b.color || '@primary'), 'los iconos de redes']]).forEach(([base, what]) => {
        if (solid) check(C(b.fg) || readable(base), base, 24, true, b.colorMode === 'brand' ? 'el icono de ' + what : what, sel);
        else check(base, bg, 24, true, b.colorMode === 'brand' ? 'el icono de ' + what : what, sel);
      });
      if (b.size < 20) add('info', 'Accesibilidad', `Iconos de ${b.size} px: en pantallas táctiles conviene un área de al menos 24 px.`, {sel, access: 3});
    } else if (b.type === 'monogram') { const mbg = C(b.bg || '@primary') || '#333333'; check(C(b.fg) || readable(mbg), mbg, 24, true, 'el monograma', sel); }
    else if (b.type === 'button') {
      if (!b.text.trim()) return;
      const bb = C(b.bg), bfg = C(b.fg) || (bb ? readable(bb) : C('@text'));
      check(bfg, bb || bg, size, st.weight >= 700, 'el botón ' + q(b.text.trim()), sel); fonts.add(st.font || th.font);
      if (!buttonHref(s, b)) add('error', 'Enlaces', `El botón ${q(b.text.trim())} no tiene destino: no se exportará.`, {sel, compat: 6});
    }
  });
  if (!C(th.colors.bg)) add('info', 'Compatibilidad', 'La firma no define un fondo propio: en modo oscuro cada cliente decide cómo invertir los colores. Revisá la simulación de correo oscuro.');
  [...fonts].filter(f => FONTS[f] && !FONTS[f].safe).forEach(f => add('warn', 'Tipografías', `${q(FONTS[f].n)} no está instalada en todos los sistemas: quien no la tenga verá ${q(FONTS[f].s.split(',')[1].trim().replace(/'/g, ''))}.`, {compat: 8}));
  if (fonts.size > 2) add('warn', 'Tipografías', `Se usan ${fonts.size} familias tipográficas. Con una o dos la firma se ve más ordenada.`, {legib: 6});
  if (colors.size > 5) add('info', 'Contenido', `Hay ${colors.size} colores de texto distintos. Una paleta más corta da más coherencia.`, {legib: 3});
  if (lines > 12) add('error', 'Contenido', `La firma tiene ${lines} líneas de texto: es demasiada información para un pie de mensaje.`, {legib: 18, size: 8});
  else if (lines > 9) add('warn', 'Contenido', `La firma tiene ${lines} líneas de texto. Entre 4 y 7 suele ser suficiente.`, {legib: 9, size: 4});
  const nSoc = Ops.hasBlock(s, 'social') ? s.socials.filter(n => safeUrl(n.url)).length : 0;
  if (nSoc > 6) add('warn', 'Contenido', `Se muestran ${nSoc} redes. Priorizá las tres a cinco más relevantes.`, {legib: 5});

  /* --- Recursos de compatibilidad limitada --- */
  if (std.feats.radius || all.feats.radius) add('info', 'Compatibilidad', 'Hay esquinas redondeadas o círculos: Outlook clásico para Windows los muestra rectos. El resto del diseño no cambia.', {compat: 4});
  let dbl = false; const chk = d => { if (d && d.line === 'double' && Math.max(d.t, d.r, d.b, d.l) < 3) dbl = true; };
  s.rows.forEach(r => { chk(r.bd); r.cols.forEach(c => { chk(c.bd); c.blocks.forEach(b => chk(b.st.bd)); }); });
  if (dbl) add('info', 'Compatibilidad', 'Un borde doble necesita al menos 3 px de grosor para verse como dos líneas.');
  if (std.omitted.length && !ui.embed) add('info', 'Recursos locales', `La exportación estándar omite ${std.omitted.length === 1 ? 'una imagen local' : std.omitted.length + ' imágenes locales'}; las columnas que queden vacías se retiran.`);

  for (const k in sc) sc[k] = clamp(Math.round(sc[k]), 0, 100);
  const order = {error: 0, warn: 1, info: 2}; items.sort((a, b) => order[a.sev] - order[b.sev]);
  return {items, scores: sc, facts: {chars, width: th.width, height: hgt, lines, images: nImg, links: (std.html.match(/<a /g) || []).length}};
}
const queueValidate = debounce(() => { App.diag = validate(sig()); if (App.state.ui.rightTab === 'diag') renderRight(); else renderRightTabs(true); }, 320);

function rightDiag(root) {
  const d = App.diag || (App.diag = validate(sig())), names = {compat: 'Compatibilidad', access: 'Accesibilidad', legib: 'Legibilidad', size: 'Tamaño'};
  const groups = [['error', 'Para corregir'], ['warn', 'Para revisar'], ['info', 'Para tener en cuenta']], icon = {error: 'err', warn: 'warn', info: 'info'};
  const go = it => { if (it.sel) select(it.sel.kind, it.sel.id); else if (it.tab) { App.state.ui.leftTab = it.tab; renderLeft(); save(); } };
  put(root, 
    h('div', {class: 'scores'}, Object.keys(names).map(k => { const v = d.scores[k]; return h('div', {class: 'score ' + (v >= 85 ? 'ok' : v >= 60 ? 'mid' : 'bad')}, h('span', null, names[k]), h('b', null, v), h('i', null, h('u', {style: {width: v + '%'}}))); })),
    h('p', {class: 'note'}, 'Indicadores estimados con reglas conocidas de los clientes de correo. No son resultados de pruebas reales: antes de usar la firma, envíese un mensaje y revísela en cada cliente.'),
    groups.map(([sev, title]) => { const list = d.items.filter(i => i.sev === sev); return list.length ? [h('h3', {class: 'sub'}, `${title} (${list.length})`),
      list.map(it => h('div', {class: 'dg ' + sev}, h('span', {html: UI.icon(icon[sev])}), h('div', null, h('b', null, it.cat + '. '), it.msg), it.sel || it.tab ? h('button', {type: 'button', onclick: () => go(it)}, 'Ver') : null))] : null; }),
    !d.items.length ? h('p', {class: 'empty'}, 'No se detectaron problemas.') : null,
    h('h3', {class: 'sub'}, 'Medidas'),
    h('dl', {class: 'facts'}, [['HTML exportado', fmtInt(d.facts.chars) + ' caracteres'], ['Ancho', d.facts.width + ' px'], ['Alto aproximado', d.facts.height + ' px'], ['Líneas de texto', d.facts.lines], ['Imágenes', d.facts.images], ['Enlaces', d.facts.links]]
      .map(([k, v]) => [h('dt', null, k), h('dd', null, v)])));
}

/* ==========================================================================
   12. EXPORTACIÓN E IMPORTACIÓN
   ========================================================================== */
const exportResult = () => renderSig(sig(), {embed: App.state.ui.embed});
const fileBase = () => slug(sig().name);

/* Copia al portapapeles con formato (text/html) y con texto plano de respaldo */
function clipboardWrite(html, text) {
  let ok = false;
  const on = e => { if (html) e.clipboardData.setData('text/html', html); e.clipboardData.setData('text/plain', text); e.preventDefault(); ok = true; };
  document.addEventListener('copy', on, true);
  try { document.execCommand('copy'); } catch (e) { ok = false; }
  document.removeEventListener('copy', on, true);
  return ok;
}
async function copySignature() {
  const r = exportResult(), text = renderText(sig());
  if (!r.html) return UI.toast('La firma está vacía: no hay nada que copiar.', 'err');
  // Una imagen sin publicar no viaja con la firma: antes de copiar se ofrece publicarla
  const pend = pendingImages(sig()).filter(i => r.omitted.some(o => o.id === i.id)), rota = r.used.filter(u => u.im.err && isHttps(u.im.url)).length;
  if (pend.length && !App.state.ui.embed) {
    if (await UI.confirm(pend.length === 1 ? 'Hay una imagen sin publicar' : `Hay ${pend.length} imágenes sin publicar`,
      'Así la firma se copia sin ' + (pend.length === 1 ? 'esa imagen' : 'esas imágenes') + ': quien reciba el correo solo vería el texto. ¿Las publicamos en ' + HOST.place() + ' ahora?', 'Publicar')) {
      if (!HOST.ready() && !HOST.hub() && !HOST.nube()) await HOST.connect();
      if (!HOST.ready()) return void openHosting('cfg');
      await publishAll();
      return UI.toast(pendingImages(sig()).length ? 'No se pudieron publicar todas las imágenes. Revisá la pestaña Imágenes.' : 'Imágenes publicadas. Tocá «Copiar firma» otra vez.', pendingImages(sig()).length ? 'err' : 'ok', 6000);
    }
  }
  if (rota) UI.toast(rota === 1 ? 'Ojo: una imagen de la firma no es pública y no se va a ver en el correo. Revisá la pestaña Imágenes.' : `Ojo: ${rota} imágenes de la firma no son públicas y no se van a ver en el correo. Revisá la pestaña Imágenes.`, 'err', 9000);
  let ok = clipboardWrite(r.html, text);
  if (!ok && navigator.clipboard && window.ClipboardItem) {
    try { await navigator.clipboard.write([new ClipboardItem({'text/html': new Blob([r.html], {type: 'text/html'}), 'text/plain': new Blob([text], {type: 'text/plain'})})]); ok = true; } catch (e) { ok = false; }
  }
  if (!ok) return UI.toast('El navegador bloqueó el portapapeles. Usá «Descargar HTML» y copiá la firma desde ese archivo.', 'err', 6000);
  const n = r.omitted.length;
  UI.toast('Firma copiada. Pegala en el cuadro de firma de tu correo.' + (n ? ` Se ${n === 1 ? 'omitió una imagen local' : 'omitieron ' + n + ' imágenes locales'}.` : ''), n ? 'warn' : 'ok', n ? 5600 : 3200);
}
async function copyCode() {
  const html = exportResult().html;
  if (!html) return UI.toast('La firma está vacía: no hay nada que copiar.', 'err');
  let ok = clipboardWrite('', html);
  if (!ok && navigator.clipboard) { try { await navigator.clipboard.writeText(html); ok = true; } catch (e) { ok = false; } }
  UI.toast(ok ? 'Código HTML copiado' : 'El navegador bloqueó el portapapeles.', ok ? 'ok' : 'err');
}
function downloadHtml() {
  const r = exportResult();
  if (!r.html) return UI.toast('La firma está vacía.', 'err');
  download(fileBase() + '.html', `<!DOCTYPE html>\n<html lang="es">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(sig().name)}</title>\n</head>\n<body style="margin:16px;background:#ffffff">\n${r.html}\n</body>\n</html>\n`, 'text/html;charset=utf-8');
  UI.toast('HTML descargado');
}
function downloadTxt() { download(fileBase() + '.txt', renderText(sig()) + '\n'); UI.toast('Texto plano descargado'); }

/* PNG: el HTML de la firma se dibuja dentro de un SVG (foreignObject) y de ahí a un lienzo */
async function renderPng(scale = 2, bg = '') {
  const r = renderSig(sig(), {png: true});
  if (!r.html) throw new Error('La firma está vacía.');
  const host = h('div', {style: {position: 'fixed', left: '-10000px', top: '0'}}), sh = host.attachShadow({mode: 'open'});
  sh.innerHTML = `<div xmlns="http://www.w3.org/1999/xhtml" style="display:inline-block;margin:0;${bg ? 'background:' + bg : ''}">${r.html}</div>`;
  document.body.append(host);
  try {
    const box = sh.firstElementChild; let failed = 0;
    await Promise.all($$('img', box).map(async img => {
      const src = img.getAttribute('src') || '';
      if (!src.startsWith('data:')) {           // las imágenes remotas solo pueden incrustarse si su servidor lo permite (CORS)
        try { const resp = await fetch(src, {mode: 'cors'}); if (!resp.ok) throw new Error('http'); img.src = await readFile(await resp.blob()); }
        catch (e) { failed++; img.removeAttribute('src'); img.style.background = '#e5e7eb'; return; }
      }
      try { await img.decode(); } catch (e) { /* se dibuja lo que haya */ }
    }));
    const w = Math.ceil(box.offsetWidth), hh = Math.ceil(box.offsetHeight);
    if (!w || !hh) throw new Error('No se pudo medir la firma.');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${hh * scale}" viewBox="0 0 ${w} ${hh}"><foreignObject x="0" y="0" width="${w}" height="${hh}">${new XMLSerializer().serializeToString(box)}</foreignObject></svg>`;
    const pic = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    const c = h('canvas', {width: w * scale, height: hh * scale}), g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(pic, 0, 0, c.width, c.height);
    const blob = await new Promise((res, rej) => { try { c.toBlob(b => b ? res(b) : rej(new Error('lienzo vacío')), 'image/png'); } catch (e) { rej(e); } });
    return {blob, failed, w: w * scale, h: hh * scale};
  } finally { host.remove(); }
}
async function downloadPng(scale, bg) {
  try {
    const r = await renderPng(scale, bg);
    download(fileBase() + '.png', r.blob);
    UI.toast(`PNG descargado (${r.w} × ${r.h} px).` + (r.failed ? ` ${r.failed === 1 ? 'Una imagen remota no pudo incluirse' : r.failed + ' imágenes remotas no pudieron incluirse'}: su servidor no lo permite.` : ''), r.failed ? 'warn' : 'ok', r.failed ? 6000 : 3200);
  } catch (e) { UI.toast('Este navegador no pudo generar el PNG. ' + (e && e.message ? e.message : ''), 'err', 6000); }
}

/* Proyecto: todas las firmas y paletas en un JSON */
function exportProject(only) {
  const st = App.state, data = {app: 'gestionado-firmas', version: 1, exported: new Date().toISOString(), signatures: only ? [only] : st.sigs, palettes: only ? [] : st.palettes};
  download((only ? slug(only.name) : 'firmas-gestionado') + '.json', JSON.stringify(data, null, 2), 'application/json');
  UI.toast(only ? 'Firma exportada' : 'Proyecto exportado');
}
function importProject() {
  const inp = h('input', {type: 'file', accept: '.json,application/json', style: {display: 'none'}});
  inp.addEventListener('change', async () => {
    const f = inp.files[0]; inp.remove(); if (!f) return;
    try {
      if (f.size > 30e6) throw new Error('grande');
      const raw = JSON.parse(await readFile(f, 'Text'));
      const list = Array.isArray(raw) ? raw : Array.isArray(raw.signatures) ? raw.signatures : Array.isArray(raw.sigs) ? raw.sigs : raw.signature ? [raw.signature] : raw.rows && raw.fields ? [raw] : null;
      if (!list || !list.length) throw new Error('formato');
      const names = new Set(App.state.sigs.map(s => s.name)), added = [];
      list.slice(0, 60).forEach(x => {            // cada firma se reconstruye y valida; los identificadores se regeneran
        const s = normSig(Object.assign({}, x, {id: uid('s')}));
        if (names.has(s.name)) s.name += ' (importada)'; names.add(s.name);
        App.state.sigs.push(s); added.push(s);
      });
      ARR_(raw.palettes, 40).map(normPalette).filter(Boolean).forEach(p => { if (!App.state.palettes.some(x => x.name === p.name)) App.state.palettes.push(Object.assign(p, {id: uid('p')})); });
      switchSig(added[0].id);
      UI.toast(added.length === 1 ? `Se importó la firma «${added[0].name}».` : `Se importaron ${added.length} firmas.`);
    } catch (e) { UI.toast('Ese archivo no es un proyecto de firmas.', 'err', 5000); }
  });
  document.body.append(inp); inp.click();
}

/* ---------- Diálogo de exportación ---------- */
const INSTALL = [
  ['Gmail', [
    ['Gmail en la web', ['Tocá «Copiar firma» en este diálogo.', 'En Gmail, abrí Configuración (el engranaje) y elegí «Ver toda la configuración».', 'En la pestaña General, bajá hasta «Firma», tocá «Crear nueva» y ponele un nombre.', 'Hacé clic dentro del cuadro de la firma y pegá (Ctrl+V o ⌘V).', 'En los valores predeterminados, elegí la firma para mensajes nuevos y para respuestas.', 'Tocá «Guardar cambios» al final de la página.']],
  ], 'Gmail admite hasta 10.000 caracteres por firma y el contador de la vista previa lo controla. Las apps móviles de Gmail solo aceptan firmas de texto: usá ahí la versión de texto plano.'],
  ['Outlook', [
    ['Nuevo Outlook para Windows y Outlook en la web', ['Tocá «Copiar firma» en este diálogo.', 'Abrí Configuración (el engranaje) y vaya a Cuentas, luego a Firmas.', 'Creá una firma nueva, ponele un nombre y pegá en el cuadro de edición.', 'Elegí la firma predeterminada para mensajes nuevos y para respuestas, y guardá.']],
    ['Outlook clásico para Windows', ['Tocá «Copiar firma» en este diálogo.', 'Andá a Archivo, Opciones, Correo y tocá «Firmas».', 'Tocá «Nueva», escribí un nombre y pegá en el cuadro de edición.', 'Asigná la firma a mensajes nuevos y a respuestas, y acepte.']],
  ], 'Outlook clásico dibuja el correo con el motor de Word: muestra rectas las esquinas redondeadas y puede variar levemente los interlineados. La simulación «Outlook» de la vista previa lo refleja.'],
  ['Apple Mail', [
    ['Mail en el Mac', ['Tocá «Copiar firma» en este diálogo.', 'En Mail, abrí el menú Mail, elegí Ajustes (o Configuración) y entrá en Firmas.', 'Seleccioná la cuenta, tocá el botón + y ponele un nombre a la firma.', 'Desmarcá «Usar siempre mi tipo de letra predefinido» para conservar la tipografía.', 'Hacé clic en el panel de la derecha, borrá el texto de ejemplo y pegá (⌘V).', 'Cerrá la ventana; elegí la firma al redactar o dejala como predeterminada de la cuenta.']],
  ], 'Si creó la firma en «Todas las firmas», arrastrala hasta la cuenta donde quieras usarla.'],
];
function openExport() {
  const ui = App.state.ui, body = h('div', {class: 'ex'});
  let tab = 'install', scale = 2, bg = '';
  const exRow = (icon, title, desc, fn) => h('button', {class: 'exrow', type: 'button', onclick: fn, html: UI.icon(icon)}, h('b', null, title), h('small', null, desc));
  const draw = () => {
    const r = exportResult(), text = renderText(sig()), n = r.html.length, side = h('div', {class: 'exside'}), tabs = h('div', {class: 'tabs', role: 'tablist'});
    UI.tabs(tabs, [['install', 'Instalación'], ['code', 'Código HTML'], ['text', 'Texto plano']], () => tab, v => { tab = v; draw(); });
    if (tab === 'install') put(side, INSTALL.map(([name, parts, note], i) => { const d = h('details', {class: 'inst'}, h('summary', null, h('span', null, name), h('i', {html: UI.icon('chev', 12)})),
      parts.map(([t, steps]) => [parts.length > 1 ? h('h3', {class: 'sub'}, t) : null, h('ol', {class: 'steps'}, steps.map(x => h('li', null, x)))]), h('p', {class: 'note'}, note)); d.open = i === 0; return d; }));
    else put(side, Object.assign(h('textarea', {class: 'in code', readOnly: true, spellcheck: 'false', 'aria-label': tab === 'code' ? 'Código HTML de la firma' : 'Firma en texto plano'}), {value: tab === 'code' ? r.html : text}),
      h('p', {class: 'note'}, tab === 'code' ? `${fmtInt(n)} caracteres. Estructura de tablas con estilos inline, sin scripts, hojas de estilo ni SVG.` : 'Para clientes y apps que solo admiten texto.'));
    body.replaceChildren(
      h('div', {class: 'exmain'},
        UI.btn('Copiar firma', copySignature, {icon: 'clip', cls: 'pri big'}),
        h('p', {class: 'note'}, 'Copia la firma con formato, lista para pegar en el cuadro de firma de Gmail, Outlook o Apple Mail.'),
        r.omitted.length ? h('div', {class: 'callout'}, h('span', {html: UI.icon('warn')}), h('div', null, h('b', null, r.omitted.length === 1 ? 'Se omite una imagen local. ' : `Se omiten ${r.omitted.length} imágenes locales. `),
          'Los destinatarios no pueden ver archivos de este equipo: ' + [...new Set(r.omitted.map(o => o.name))].join(', ') + '. Publicalas en ' + HOST.place() + ' desde la pestaña Imágenes o pegá la URL HTTPS de cada una.')) : null,
        h('div', {class: 'exlist'},
          exRow('code', 'Copiar código HTML', 'Para plataformas que piden el código fuente de la firma.', copyCode),
          exRow('file', 'Descargar HTML', 'Archivo .html con la firma, para abrir o importar.', downloadHtml),
          h('div', {class: 'exrow split'}, h('span', {html: UI.icon('image')}), h('b', null, 'Descargar PNG'), h('small', null, 'Imagen de la firma. No conserva enlaces ni texto seleccionable.'),
            h('div', {class: 'exopts'},
              UI.seg({label: 'Resolución', get: () => String(scale), set: v => { scale = +v; }, opts: [['1', '1×'], ['2', '2×'], ['3', '3×']]}),
              UI.seg({label: 'Fondo', get: () => bg, set: v => { bg = v; }, opts: [['', 'Transparente'], ['#ffffff', 'Blanco']]}),
              UI.btn('Descargar', () => downloadPng(scale, bg), {icon: 'download', cls: 'sm'}))),
          exRow('text', 'Descargar texto plano', 'Versión .txt para clientes sin formato.', downloadTxt),
          exRow('download', 'Exportar proyecto JSON', 'Todas las firmas y paletas, para respaldo o traslado a otro equipo.', () => exportProject()),
          exRow('upload', 'Importar proyecto JSON', 'Agrega las firmas de un archivo exportado, sin reemplazar las actuales.', importProject)),
        UI.tog({get: () => ui.embed, set: v => { ui.embed = v; save(); renderFoot(); queueValidate(); draw(); }, label: 'Incrustar imágenes locales en Base64'}),
        h('p', {class: 'note'}, 'Fuera del estándar: Gmail y Outlook suelen descartar las imágenes incrustadas y cuentan para el límite de caracteres. Usalo solo para pruebas.')),
      h('div', null, tabs, side));
  };
  draw();
  UI.modal({title: 'Exportar «' + sig().name + '»', cls: 'wide', body});
}

/* ==========================================================================
   13. GALERÍA DE PLANTILLAS, GESTIÓN DE FIRMAS Y RECORTE DE IMÁGENES
   ========================================================================== */

/* Miniatura real: la plantilla se dibuja con los datos de la firma activa y se escala */
function tplThumb(t) {
  const base = sig(), tmp = Object.assign({}, base, {theme: Object.assign(defaultTheme(), clone(t.theme)), rows: t.rows()});
  if (App.state.ui.keepColors) tmp.theme.colors = base.theme.colors;
  const W = tmp.theme.width, box = h('div', {class: 'gth'}), sh = box.attachShadow({mode: 'open'});
  sh.innerHTML = `<div style="all:initial;display:block;position:absolute;left:0;top:0;width:${W}px;transform-origin:0 0;visibility:hidden">${renderSig(tmp, {png: true}).html}</div>`;
  requestAnimationFrame(() => {
    const el = sh.firstElementChild, bw = box.clientWidth - 28, bh = box.clientHeight - 28, hh = el.offsetHeight || 1, k = Math.min(1, bw / W, bh / hh);
    el.style.transform = `translate(${14 + (bw - W * k) / 2}px,${14 + (bh - hh * k) / 2}px) scale(${k})`; el.style.visibility = 'visible';
  });
  return box;
}
function openGallery() {
  const ui = App.state.ui, grid = h('div', {class: 'gal'});
  let group = 'all', m = null;
  const use = t => { act('', s => applyTemplate(s, t.id, ui.keepColors), {left: 1, right: 1}); m.close(); UI.toast(`Plantilla «${t.name}» aplicada. Podés deshacer el cambio.`); };
  const draw = () => grid.replaceChildren(...TEMPLATES.filter(t => group === 'all' || t.tags.includes(group)).map(t =>
    h('div', {class: 'gcard' + (sig().templateId === t.id ? ' on' : ''), role: 'button', tabindex: '0', 'aria-label': 'Usar la plantilla ' + t.name,
      onclick: () => use(t), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); use(t); } }},
    tplThumb(t), h('span', {class: 'gname'}, t.name), h('span', {class: 'gdesc'}, t.desc))));
  draw();
  m = UI.modal({title: 'Plantillas', cls: 'xl', body: [
    h('div', {class: 'galbar'}, UI.seg({label: 'Filtrar plantillas', get: () => group, set: v => { group = v; draw(); }, opts: TEMPLATE_GROUPS}), h('span', {class: 'sp'}),
      UI.tog({get: () => ui.keepColors, set: v => { ui.keepColors = v; save(); draw(); }, label: 'Conservar mi paleta'})),
    grid,
    h('p', {class: 'note'}, 'Cada miniatura es el diseño real de la plantilla con tus datos. Al aplicar una se conservan campos, imágenes y redes, y todo queda editable.')]});
}

/* ---------- Firmas guardadas ---------- */
function openSigMenu(anchor) {
  const st = App.state;
  UI.menu(anchor, [
    {head: 'Firmas guardadas'},
    ...st.sigs.map(s => ({label: s.name, hint: PROFILES[s.profile].n, on: s.id === st.activeId, act: () => switchSig(s.id)})),
    {sep: 1},
    {label: 'Nueva firma', icon: 'plus', act: openNewSig},
    {label: 'Duplicar esta firma', icon: 'copy', act: () => duplicateSig(st.activeId)},
    {label: 'Administrar firmas', icon: 'sliders', act: openManager},
  ]);
}
function openNewSig() {
  const st = App.state;
  let profile = 'profesional', data = 'copy:' + st.activeId, design = 'profile', m = null;
  const name = h('input', {class: 'in', type: 'text', placeholder: 'Por ejemplo: Firma académica', maxlength: 80, 'data-focus': '1', 'aria-label': 'Nombre de la firma'});
  const profs = h('div', {class: 'profs', role: 'radiogroup', 'aria-label': 'Tipo de perfil'});
  const drawP = () => profs.replaceChildren(...Object.keys(PROFILES).map(k => h('button', {type: 'button', role: 'radio', 'aria-checked': String(profile === k), class: 'prof', onclick: () => { profile = k; drawP(); }},
    h('b', null, PROFILES[k].n), h('span', null, PROFILES[k].d), h('small', null, 'Plantilla sugerida: ' + tplById(PROFILES[k].tpl).name))));
  drawP();
  const create = () => {
    const from = data.startsWith('copy:') ? st.sigs.find(s => s.id === data.slice(5)) : null;
    const s = buildSig({name: name.value.trim(), profile, data: from ? 'copy' : data, from});
    if (design === 'same') { const cur = sig(); s.theme = clone(cur.theme); s.rows = cur.rows.map(reId); s.templateId = cur.templateId; }
    m.close(); addSig(s); UI.toast(`Firma «${s.name}» creada`);
  };
  name.addEventListener('keydown', e => { if (e.key === 'Enter') create(); });
  m = UI.modal({title: 'Nueva firma', body: [
    UI.field('Nombre', name),
    h('h3', {class: 'sub flat'}, 'Tipo de perfil'), profs,
    UI.field('Datos', UI.sel({get: () => data, set: v => { data = v; }, opts: [...st.sigs.map(s => ['copy:' + s.id, 'Reutilizar los de «' + s.name + '»']), ['sample', 'Datos de ejemplo'], ['empty', 'Campos vacíos']]})),
    UI.field('Diseño', UI.sel({get: () => design, set: v => { design = v; }, opts: [['profile', 'Plantilla sugerida para el perfil'], ['same', 'El mismo de la firma actual']]})),
  ], foot: [UI.btn('Cancelar', () => m.close()), UI.btn('Crear firma', create, {cls: 'pri'})]});
}
function openManager() {
  const st = App.state, list = h('div', {class: 'mlist'});
  const draw = () => list.replaceChildren(...st.sigs.map(s => h('div', {class: 'mrow' + (s.id === st.activeId ? ' on' : '')},
    UI.text({get: () => s.name, set: v => { s.name = v.slice(0, 80) || 'Firma sin título'; renderTopState(); save(); }, label: 'Nombre de la firma'}),
    UI.sel({get: () => s.profile, set: v => { s.profile = v; renderTopState(); save(); }, opts: Object.keys(PROFILES).map(k => [k, PROFILES[k].n])}),
    h('span', {class: 'meta'}, new Date(s.updated).toLocaleDateString('es', {day: 'numeric', month: 'short', year: 'numeric'})),
    h('div', {class: 'grp'},
      UI.ibtn('check', s.id === st.activeId ? 'Firma abierta' : 'Abrir esta firma', () => { switchSig(s.id); draw(); }, s.id === st.activeId ? 'cur' : ''),
      UI.ibtn('copy', 'Duplicar', () => { duplicateSig(s.id); draw(); }),
      UI.ibtn('download', 'Exportar solo esta firma como JSON', () => exportProject(s)),
      Object.assign(UI.ibtn('trash', 'Eliminar', async () => { if (await UI.confirm('Eliminar firma', `Se eliminará «${s.name}» de este navegador. Esta acción no se puede deshacer.`, 'Eliminar', true)) { deleteSig(s.id); draw(); } }), {disabled: st.sigs.length <= 1})))));
  draw();
  const m = UI.modal({title: 'Firmas guardadas', cls: 'wide', body: [list, h('p', {class: 'note'}, 'Las firmas se guardan solo en este navegador. Para llevarlas a otro equipo o tener un respaldo, exporte el proyecto como JSON.')],
    foot: [UI.btn('Importar JSON', importProject, {icon: 'upload'}), UI.btn('Exportar todo', () => exportProject(), {icon: 'download'}), UI.btn('Nueva firma', () => { m.close(); openNewSig(); }, {icon: 'plus', cls: 'pri'})]});
}

/* ---------- Edición de imágenes: filtros, recorte y máscara ----------
   Los filtros se aplican píxel a píxel y quedan grabados en la imagen: el correo no admite filtros CSS. */
const PHOTO_FILTERS = [
  ['Original', {b: 0, c: 0, s: 0, tint: ''}], ['Blanco y negro', {b: 0, c: 10, s: -100, tint: ''}], ['Sepia', {b: 4, c: 0, s: -100, tint: 'sepia'}],
  ['Cálido', {b: 3, c: 4, s: 8, tint: 'warm'}], ['Frío', {b: 0, c: 4, s: -8, tint: 'cool'}], ['Vívido', {b: 2, c: 14, s: 30, tint: ''}],
  ['Suave', {b: 8, c: -14, s: -12, tint: ''}], ['Dramático', {b: -4, c: 30, s: -35, tint: ''}],
];
/* Quita el fondo sin servicios externos: toma el color de los bordes y borra, desde los bordes hacia adentro,
   todo lo que se le parezca. Funciona con fondos lisos o casi lisos; no reconoce personas ni objetos. */
function removeBackground(g, W, H, tol) {
  const d = g.getImageData(0, 0, W, H), p = d.data, N = W * H, mark = new Uint8Array(N), stack = new Int32Array(N);
  let r0 = 0, g0 = 0, b0 = 0, n = 0, top = 0;
  const border = [];
  for (let x = 0; x < W; x++) border.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) border.push(y * W, y * W + W - 1);
  /* Color de fondo = el tono dominante del borde (no el promedio, que se contamina si el sujeto toca un borde) */
  const buckets = new Map();
  for (const i of border) if (p[i * 4 + 3] > 8) { const k = (p[i * 4] >> 4) << 8 | (p[i * 4 + 1] >> 4) << 4 | p[i * 4 + 2] >> 4, v = buckets.get(k) || [0, 0, 0, 0]; v[0] += p[i * 4]; v[1] += p[i * 4 + 1]; v[2] += p[i * 4 + 2]; v[3]++; buckets.set(k, v); }
  let best = null; buckets.forEach(v => { if (!best || v[3] > best[3]) best = v; });
  if (!best) return 0;
  n = best[3]; r0 = best[0] / n; g0 = best[1] / n; b0 = best[2] / n;
  const dist = i => { const a = p[i * 4] - r0, b = p[i * 4 + 1] - g0, c = p[i * 4 + 2] - b0; return Math.sqrt(a * a + b * b + c * c); };
  const push = i => { if (!mark[i] && (p[i * 4 + 3] <= 8 || dist(i) < tol)) { mark[i] = 1; stack[top++] = i; } };
  border.forEach(push);
  let removed = 0;
  while (top) {
    const i = stack[--top], x = i % W; removed++;
    if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (i >= W) push(i - W); if (i < N - W) push(i + W);
  }
  for (let i = 0; i < N; i++) {
    if (mark[i]) { p[i * 4 + 3] = 0; continue; }
    const x = i % W;            // borde suavizado: los píxeles vecinos al fondo se vuelven parcialmente transparentes
    if ((x > 0 && mark[i - 1]) || (x < W - 1 && mark[i + 1]) || (i >= W && mark[i - W]) || (i < N - W && mark[i + W]))
      p[i * 4 + 3] = Math.min(p[i * 4 + 3], clamp(Math.round((dist(i) - tol * .6) / (tol * .9) * 255), 70, 255));
  }
  g.putImageData(d, 0, 0);
  return removed / N;
}
function applyPhotoFilter(g, W, H, f) {
  if (!f.b && !f.c && !f.s && !f.tint) return;
  const d = g.getImageData(0, 0, W, H), p = d.data, bf = f.b * 2.55, cf = (100 + f.c) / 100, sf = (100 + f.s) / 100;
  for (let i = 0; i < p.length; i += 4) {
    let r = (p[i] - 128) * cf + 128 + bf, gg = (p[i + 1] - 128) * cf + 128 + bf, b = (p[i + 2] - 128) * cf + 128 + bf;
    const l = .299 * r + .587 * gg + .114 * b;
    r = l + (r - l) * sf; gg = l + (gg - l) * sf; b = l + (b - l) * sf;
    if (f.tint === 'sepia') { r = l * 1.02 + 8; gg = l * .95 + 2; b = l * .84 - 4; }
    else if (f.tint === 'warm') { r += 12; gg += 3; b -= 12; }
    else if (f.tint === 'cool') { r -= 10; b += 14; }
    p[i] = r; p[i + 1] = gg; p[i + 2] = b;          // Uint8ClampedArray recorta a 0..255
  }
  g.putImageData(d, 0, 0);
}

async function openCrop(img) {
  let el;
  try { el = await loadImg(img.local || img.url, !img.local); }
  catch (e) { return UI.toast('El servidor de esta imagen no permite editarla desde el navegador. Descargala y cárguela como archivo.', 'err', 6000); }
  const iw = el.naturalWidth, ih = el.naturalHeight, RATIOS = {orig: iw / ih, '1:1': 1, '4:5': .8, '3:4': .75, '4:3': 4 / 3, '3:2': 1.5, '16:9': 16 / 9, '3:1': 3, '4:1': 4};
  const st = {bgoff: false, tol: 42, b: 0, c: 0, s: 0, tint: '', ratio: 'orig', zoom: 1, x: .5, y: .5, mask: 'rect', out: Math.min(iw, IMAGE_ROLES[img.role].max), fmt: (img.local || '').startsWith('data:image/jpeg') ? 'jpg' : 'png'};
  const cv = h('canvas', {class: 'cropcv', width: 320, height: 320, 'aria-label': 'Vista previa del recorte. Arrastrá para encuadrar.'}), info = h('p', {class: 'note'});
  const geom = () => { const ar = RATIOS[st.ratio]; let cw = iw, ch = iw / ar; if (ch > ih) { ch = ih; cw = ih * ar; } cw /= st.zoom; ch /= st.zoom; return {ar, cw, ch, sx: (iw - cw) * st.x, sy: (ih - ch) * st.y}; };
  const paint = (c, W) => {
    const g0 = geom(), H = Math.max(1, Math.round(W / g0.ar)); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.clearRect(0, 0, W, H);
    if (st.mask !== 'rect') {
      g.save(); g.beginPath();
      if (st.mask === 'circle') g.ellipse(W / 2, H / 2, W / 2, H / 2, 0, 0, Math.PI * 2);
      else { const r = Math.min(W, H) * .14; g.moveTo(r, 0); g.arcTo(W, 0, W, H, r); g.arcTo(W, H, 0, H, r); g.arcTo(0, H, 0, 0, r); g.arcTo(0, 0, W, 0, r); }
      g.closePath(); g.clip();
    }
    g.drawImage(el, g0.sx, g0.sy, g0.cw, g0.ch, 0, 0, W, H);
    if (st.mask !== 'rect') g.restore();
    c._removed = st.bgoff ? removeBackground(g, W, H, st.tol) : 0;
    applyPhotoFilter(g, W, H, st);
  };
  const draw = () => { const g0 = geom(), W = g0.ar >= 1 ? 320 : Math.max(40, Math.round(320 * g0.ar)); paint(cv, W); info.textContent = `Resultado: ${st.out} × ${Math.max(1, Math.round(st.out / g0.ar))} px, a partir de un original de ${iw} × ${ih} px.` + (st.bgoff ? ` Fondo quitado: ${Math.round(cv._removed * 100)} % de la imagen.` : ''); };
  let drag = null;
  cv.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY}; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const g0 = geom(), k = g0.cw / cv.getBoundingClientRect().width, sx = iw - g0.cw, sy = ih - g0.ch;
    if (sx > 0) st.x = clamp(st.x - (e.clientX - drag.x) * k / sx, 0, 1);
    if (sy > 0) st.y = clamp(st.y - (e.clientY - drag.y) * k / sy, 0, 1);
    drag = {x: e.clientX, y: e.clientY}; draw();
  });
  cv.addEventListener('pointerup', () => { drag = null; });
  const sliders = {};
  const rng = (label, k, min, max, step) => { const i = h('input', {type: 'range', min, max, step, 'aria-label': label}); i.value = st[k]; sliders[k] = i; i.addEventListener('input', () => { st[k] = +i.value; if ('bcs'.includes(k)) markPreset(); draw(); }); return UI.field(label, i); };
  /* Filtros como miniaturas de la propia imagen */
  const presets = h('div', {class: 'fgrid', role: 'group', 'aria-label': 'Filtros'});
  const markPreset = () => $$('button', presets).forEach((x, i) => { const f = PHOTO_FILTERS[i][1]; x.setAttribute('aria-pressed', String(f.b === st.b && f.c === st.c && f.s === st.s && f.tint === st.tint)); });
  PHOTO_FILTERS.forEach(([name, f]) => {
    const c = h('canvas', {width: 64, height: 64}), g = c.getContext('2d'), m = Math.min(iw, ih);
    g.drawImage(el, (iw - m) / 2, (ih - m) / 2, m, m, 0, 0, 64, 64); applyPhotoFilter(g, 64, 64, f);
    presets.append(h('button', {type: 'button', class: 'fbtn', onclick: () => { Object.assign(st, f); ['b', 'c', 's'].forEach(k => { sliders[k].value = st[k]; }); markPreset(); draw(); }}, c, h('span', null, name)));
  });
  const apply = () => {
    const c = document.createElement('canvas'); paint(c, clamp(Math.round(st.out), 16, 2000));
    let data;
    try { data = c.toDataURL(st.mask !== 'rect' || st.bgoff || st.fmt === 'png' ? 'image/png' : 'image/jpeg', .9); }
    catch (e) { return UI.toast('El servidor de esta imagen no permite editarla desde el navegador.', 'err', 6000); }
    if (!LOCAL_(data)) return UI.toast('El resultado es demasiado grande. Reducí el ancho de salida.', 'err');
    act('', () => Object.assign(img, {local: data, url: '', w: c.width, h: c.height, bytes: dataBytes(data), err: false}), {left: 1, right: 1});
    m.close(); afterLocalImage(img, 'Imagen editada');
  };
  draw(); markPreset();
  const m = UI.modal({title: 'Editar imagen: ' + IMAGE_ROLES[img.role].n, cls: 'wide', body: h('div', {class: 'crop'},
    h('div', null, h('div', {class: 'cropbox'}, cv), info),
    h('div', {class: 'cropctl'},
      h('h3', {class: 'sub flat'}, 'Filtros'), presets,
      rng('Brillo', 'b', -50, 50, 1), rng('Contraste', 'c', -50, 50, 1), rng('Saturación', 's', -100, 100, 1),
      h('h3', {class: 'sub flat'}, 'Fondo'),
      UI.field('Quitar el fondo', UI.tog({get: () => st.bgoff, set: v => { st.bgoff = v; draw(); }}), 'Automático para fondos lisos o casi lisos (pared, estudio, logotipos, insignias). Se guarda en PNG transparente.'),
      rng('Tolerancia', 'tol', 8, 140, 1),
      h('h3', {class: 'sub flat'}, 'Recorte'),
      UI.field('Proporción', UI.sel({get: () => st.ratio, set: v => { st.ratio = v; draw(); }, opts: [['orig', 'Original'], ['1:1', 'Cuadrada 1:1'], ['4:5', 'Retrato 4:5'], ['3:4', 'Retrato 3:4'], ['4:3', 'Apaisada 4:3'], ['3:2', 'Apaisada 3:2'], ['16:9', 'Panorámica 16:9'], ['3:1', 'Banner 3:1'], ['4:1', 'Banner 4:1']]})),
      rng('Acercar', 'zoom', 1, 4, .05), rng('Encuadre horizontal', 'x', 0, 1, .01), rng('Encuadre vertical', 'y', 0, 1, .01),
      UI.field('Máscara', UI.seg({get: () => st.mask, set: v => { st.mask = v; draw(); }, opts: [['rect', 'Ninguna'], ['round', 'Redondeada'], ['circle', 'Círculo']]}), 'La máscara queda grabada en la imagen: así se ve igual en Outlook clásico.'),
      UI.field('Ancho de salida', UI.num({get: () => st.out, set: v => { st.out = v; draw(); }, min: 16, max: 2000, unit: 'px'}), 'El doble del tamaño al que se mostrará alcanza para pantallas de alta densidad.'),
      UI.field('Formato', UI.seg({get: () => st.fmt, set: v => { st.fmt = v; }, opts: [['png', 'PNG'], ['jpg', 'JPG']]}), 'Con máscara siempre se guarda en PNG para conservar la transparencia.'))),
    foot: [UI.btn('Cancelar', () => m.close()), UI.btn('Aplicar cambios', apply, {cls: 'pri'})]});
}

/* ---------- Ayuda ---------- */
function openHelp() {
  const keys = [['Ctrl + Z', 'Deshacer'], ['Ctrl + Mayús + Z', 'Rehacer (también Ctrl + Y)'], ['Ctrl + D', 'Duplicar el elemento seleccionado'], ['Supr', 'Eliminar el elemento seleccionado'], ['Esc', 'Quitar la selección'], ['Doble clic', 'Sobre un texto de la firma: abre su campo en Datos']];
  UI.modal({title: 'Ayuda y atajos', body: [
    h('h3', {class: 'sub flat'}, 'De la plantilla a la bandeja de salida'),
    h('ol', {class: 'steps'}, ['Elegí una plantilla y completá tus datos en el panel izquierdo.', 'Ajustá colores, tipografía y estructura en el panel derecho; cada elemento se edita al seleccionarlo.',
      'Cargá tus imágenes en Imágenes: con ' + HOST.place() + ' conectado se publican solas y quedan con su URL HTTPS.', 'Revisá el Diagnóstico y las simulaciones de Gmail, Outlook y Apple Mail.', 'Abrí Exportar, copiá la firma y pegala en la configuración de tu correo.'].map(t => h('li', null, t))),
    h('h3', {class: 'sub flat'}, 'Atajos'),
    h('dl', {class: 'facts keys'}, keys.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
    h('h3', {class: 'sub flat'}, 'Privacidad'),
    h('p', {class: 'note'}, 'La aplicación funciona por completo en este navegador. Las firmas se guardan en el almacenamiento local de este navegador y no se envían a ningún servidor. Solo si conectás un alojamiento, las imágenes que publiques se suben a tu Google Drive o a tu repositorio de GitHub y quedan públicas; el token de GitHub queda en este navegador y no se incluye en los proyectos exportados. Los logotipos de redes se cargan desde el servicio público de Icons8.'),
  ]});
}

/* ==========================================================================
   14. BARRA SUPERIOR, ATAJOS E INICIO
   ========================================================================== */
function renderTop() {
  $('#top').replaceChildren(
    h('div', {class: 'brand'}, h('a', {class: 'wm', href: '../../', title: 'Volver a Gestionado'}, 'gestionado'), h('span', {class: 'ws'}, 'Secretaría · Firmas de correo')),
    h('button', {class: 'sigsel', type: 'button', title: 'Cambiar de firma, crear o administrar', 'aria-haspopup': 'menu', onclick: e => openSigMenu(e.currentTarget)},
      h('span', {id: 'signame'}), h('small', {id: 'sigprof'}), h('i', {html: UI.icon('chev', 12)})),
    h('div', {class: 'grp'}, WITH(UI.ibtn('undo', 'Deshacer (Ctrl+Z)', undo), {id: 'btn-undo'}), WITH(UI.ibtn('redo', 'Rehacer (Ctrl+Mayús+Z)', redo), {id: 'btn-redo'})),
    h('span', {class: 'saved', id: 'saved', role: 'status'}),
    h('span', {class: 'sp'}),
    UI.btn('Alojar imágenes', () => openHosting(), {icon: 'cloud', title: 'Alojamiento de imágenes: biblioteca y conexión con Google Drive o GitHub'}),
    UI.btn('Plantillas', openGallery, {icon: 'grid'}),
    UI.btn('Proyecto', e => UI.menu(e.currentTarget, [
      {label: 'Exportar proyecto JSON', icon: 'download', act: () => exportProject()},
      {label: 'Importar proyecto JSON', icon: 'upload', act: importProject},
      {label: 'Administrar firmas', icon: 'sliders', act: openManager},
      {sep: 1},
      {label: 'Restablecer diseño de la plantilla', icon: 'reset', act: resetDesign},
      {label: 'Borrar todo y volver al ejemplo', icon: 'trash', danger: true, act: resetAll},
      {sep: 1},
      {label: 'Ayuda y atajos', icon: 'info', act: openHelp},
    ], 'right'), {icon: 'file'}),
    WITH(UI.ibtn('moon', 'Cambiar a modo oscuro', toggleTheme), {id: 'btn-theme'}),
    UI.btn('Exportar', openExport, {icon: 'download', cls: 'pri'}));
}
function renderTopState() {
  const s = sig(), hi = hist(), dark = App.state.ui.theme === 'dark', tb = $('#btn-theme');
  $('#signame').textContent = s.name; $('#sigprof').textContent = PROFILES[s.profile].n;
  $('#btn-undo').disabled = !hi.u.length; $('#btn-redo').disabled = !hi.r.length;
  tb.innerHTML = UI.icon(dark ? 'sun' : 'moon'); tb.title = dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'; tb.setAttribute('aria-label', tb.title);
}
function renderSaveState() {
  const el = $('#saved'); if (!el) return;
  el.textContent = App.noStore ? 'Esta vista no guarda cambios' : App.saveErr ? 'Sin guardar' : 'Guardado en este navegador';
  el.title = App.noStore ? 'El navegador bloquea el almacenamiento local en esta vista. Descargá el archivo y abrilo directamente para conservar tu trabajo.' : '';
  el.classList.toggle('bad', App.saveErr);
}
function storageWorks() { try { localStorage.setItem(STORE_KEY + '.t', '1'); localStorage.removeItem(STORE_KEY + '.t'); return true; } catch (e) { return false; } }
function toggleTheme() { const ui = App.state.ui; ui.theme = ui.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = ui.theme; renderTopState(); save(); }
function refreshAll() { renderTopState(); renderLeft(); renderRight(); buildPvBar(); renderPreview(); queueValidate(); }

function firstRunState() {
  const a = buildSig({name: 'Firma profesional', profile: 'profesional'}), b = buildSig({name: 'Respuesta compacta', profile: 'compacta'});
  return {v: 1, ui: normUi({}), sigs: [a, b], palettes: [], activeId: a.id};
}
async function resetAll() {
  if (!await UI.confirm('Borrar todo', 'Se eliminan todas las firmas, imágenes y paletas guardadas en este navegador y se vuelve a la firma de ejemplo. Esta acción no se puede deshacer.', 'Borrar todo', true)) return;
  const theme = App.state.ui.theme;
  App.state = firstRunState(); App.state.ui.theme = theme; App.sel = null; App.diag = null; App.hist.clear();
  refreshAll(); saveNow(); UI.toast('Se restableció el ejemplo inicial');
}

function onKey(e) {
  if ($('.ov') || UI._menu) return;
  const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), sel = App.sel;
  if (typing) return;          // en los campos de texto rigen los atajos nativos
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if (mod && k === 'y') { e.preventDefault(); redo(); }
  else if (mod && k === 'd' && sel) {
    e.preventDefault();
    if (sel.kind === 'block') blockAction('dup', sel.id);
    else { let n; act('', s => { n = sel.kind === 'col' ? Ops.dupCol(s, sel.id) : Ops.dupRow(s, sel.id); }, {right: 1}); if (n) select(sel.kind, n.id); }
  }
  else if ((k === 'delete' || k === 'backspace') && sel) { e.preventDefault(); act('', s => (sel.kind === 'block' ? Ops.delBlock : sel.kind === 'col' ? Ops.delCol : Ops.delRow)(s, sel.id), {left: 1, right: 1}); }
  else if (k === 'escape' && sel) select(null);
}

/* ==========================================================================
   15. ALOJAMIENTO DE IMÁGENES EN GOOGLE DRIVE
   Las imágenes se suben al Drive de quien edita (carpeta «Imágenes de firmas»,
   dentro de la carpeta de Gestionado), se comparten para que cualquiera con el
   enlace las vea y la firma usa esa dirección. Se entra con Google, como en el
   resto de Gestionado: acá no se guarda ninguna clave.
   ========================================================================== */
const HOST_KEY = 'gst-firmas.drive';
const sleep = ms => new Promise(r => setTimeout(r, ms));
function hashStr(s) {            // cyrb53: nombre estable por contenido, para no subir dos veces lo mismo
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
class GhError extends Error { constructor(status, msg) { super(msg || 'Error de GitHub'); this.status = status; } }
const encPath = p => String(p).split('/').filter(Boolean).map(encodeURIComponent).join('/');
/* Alojamiento alternativo: un repositorio público de GitHub. El token queda solo en este navegador y se envía únicamente a api.github.com */
const GH = {
  cfg: null, busy: new Set(), _def: {}, _q: Promise.resolve(),
  load() {
    let c = null, t = '';
    try { c = JSON.parse(localStorage.getItem('gst-firmas.github') || 'null'); t = sessionStorage.getItem('gst-firmas.github' + '.t') || ''; } catch (e) { /* almacenamiento bloqueado */ }
    c = c && typeof c === 'object' ? c : {};
    const name = (v, dflt) => S_(v, 100).trim().replace(/[^\w.-]/g, '') || dflt;
    this.cfg = {
      owner: name(c.owner, ''), repo: name(c.repo, ''), branch: S_(c.branch, 120).trim(),
      dir: encPathless(c.dir == null ? 'imagenes' : c.dir), token: S_(c.token || t, 300).trim(),
      base: E_(c.base, ['raw', 'pages'], 'raw'), site: S_(c.site, 200).trim(), auto: c.auto !== false, remember: c.remember !== false,
    };
  },
  store() {
    const c = this.cfg;
    try {
      localStorage.setItem('gst-firmas.github', JSON.stringify(Object.assign({}, c, {token: c.remember ? c.token : ''})));
      if (c.remember || !c.token) sessionStorage.removeItem('gst-firmas.github' + '.t'); else sessionStorage.setItem('gst-firmas.github' + '.t', c.token);
    } catch (e) { /* sin almacenamiento: la conexión dura lo que dure la pestaña */ }
  },
  ready() { const c = this.cfg; return !!(c.owner && c.repo && c.token); },
  async api(path, o = {}) {
    const c = this.cfg; let r;
    try {
      r = await fetch(`https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}${path}`, {
        method: o.method || 'GET', cache: 'no-store',
        headers: Object.assign({Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'}, c.token ? {Authorization: 'Bearer ' + c.token} : {}, o.body ? {'Content-Type': 'application/json'} : {}),
        body: o.body ? JSON.stringify(o.body) : undefined});
    } catch (e) { throw new GhError(0, 'network'); }
    if (r.ok) return r.status === 204 ? null : r.json();
    if (o.soft && r.status === 404) return null;
    let msg = ''; try { msg = (await r.json()).message || ''; } catch (e) { /* sin cuerpo */ }
    throw new GhError(r.status, msg);
  },
  explain(e) {
    const c = this.cfg, s = e && e.status;
    if (s === 0) return 'No se pudo conectar con GitHub. Revisá tu conexión a internet.';
    if (s === 401) return 'GitHub rechazó el token: está mal copiado, venció o fue revocado.';
    if (s === 403) return /rate limit/i.test(e.message) ? 'GitHub pide esperar unos minutos antes de seguir (límite de solicitudes).' : 'El token no tiene permiso de escritura. Necesita «Contents: Read and write» sobre el repositorio.';
    if (s === 404) return `GitHub no encuentra ${c.owner}/${c.repo}${c.branch ? ' (rama ' + c.branch + ')' : ''}, o el token no tiene acceso a ese repositorio.`;
    if (s === 409 || s === 422) return 'GitHub no aceptó el cambio (' + (e.message || 'conflicto') + '). Probá de nuevo.';
    return (e && e.message) || 'Error inesperado al hablar con GitHub.';
  },
  async info() { return this.api(''); },
  async branch() {
    const c = this.cfg, k = c.owner + '/' + c.repo;
    if (c.branch) return c.branch;
    if (!this._def[k]) this._def[k] = (await this.info()).default_branch || 'main';
    return this._def[k];
  },
  publicUrl(path, branch) {
    const c = this.cfg, p = encPath(path);
    if (c.base === 'pages') {
      const site = isHttps(c.site) ? c.site.replace(/\/+$/, '') + '/' : `https://${c.owner.toLowerCase()}.github.io/${c.repo.toLowerCase() === c.owner.toLowerCase() + '.github.io' ? '' : encodeURIComponent(c.repo) + '/'}`;
      return site + p;
    }
    return `https://raw.githubusercontent.com/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}/${encPath(branch)}/${p}`;
  },
  /* Las escrituras van en fila: dos commits simultáneos sobre la misma rama chocan */
  queue(fn) { const p = this._q.then(fn, fn); this._q = p.catch(() => {}); return p; },
  upload(data, name) {
    return this.queue(async () => {
      const m = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(data);
      if (!m) throw new GhError(-1, 'Formato de imagen no admitido. Usá PNG, JPG, GIF o WebP.');
      const c = this.cfg, file = `${slug(name).slice(0, 40)}-${hashStr(m[2])}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`, path = (c.dir ? c.dir + '/' : '') + file;
      const br = await this.branch(), q = '/contents/' + encPath(path);
      let had = null;
      try { had = await this.api(q + '?ref=' + encodeURIComponent(br), {soft: true}); } catch (e) { if (e.status !== 409) throw e; }   // 409: repositorio vacío
      if (!had) {
        const body = {message: 'Agrega imagen de firma: ' + file, content: m[2], branch: br};
        try { await this.api(q, {method: 'PUT', body}); }
        catch (e) { if (c.branch || (e.status !== 404 && e.status !== 409)) throw e; delete body.branch; await this.api(q, {method: 'PUT', body}); }   // primer commit de un repositorio vacío
      }
      return {url: this.publicUrl(path, br), path, name: file, existed: !!had};
    });
  },
  async list() {
    const c = this.cfg, br = await this.branch();
    let r = null;
    try { r = await this.api('/contents' + (c.dir ? '/' + encPath(c.dir) : '') + '?ref=' + encodeURIComponent(br), {soft: true}); } catch (e) { if (e.status !== 409) throw e; }
    return (Array.isArray(r) ? r : []).filter(f => f.type === 'file' && /\.(png|jpe?g|gif|webp)$/i.test(f.name))
      .map(f => ({name: f.name, path: f.path, sha: f.sha, size: f.size, url: this.publicUrl(f.path, br)}));
  },
  remove(item) {
    return this.queue(async () => this.api('/contents/' + encPath(item.path), {method: 'DELETE', body: {message: 'Quita imagen de firma: ' + item.name, sha: item.sha, branch: await this.branch()}}));
  },
};
function encPathless(v) { return S_(v, 120).split('/').map(x => x.trim().replace(/[^\w.-]/g, '-')).filter(x => x && !/^\.+$/.test(x)).join('/'); }

/* Alojamiento de Gestionado: un servicio de imágenes (Cloudinary) con «subida sin firma». El nombre de la nube y el del
   preajuste son públicos por diseño (no hay clave); quien edita no tiene que conectar ni configurar nada. */
const NUBE_KEY = 'gst-firmas.nube';
const NUBE = {
  cfg() { const c = (window.G && window.G.cfg) || {}; return {cloud: String(c.IMG_CLOUD || '').trim(), preset: String(c.IMG_PRESET || '').trim()}; },
  on() { const c = this.cfg(); return /^[\w-]{2,60}$/.test(c.cloud) && /^[\w-]{2,80}$/.test(c.preset); },
  mine() { try { const l = JSON.parse(localStorage.getItem(NUBE_KEY) || '[]'); return Array.isArray(l) ? l.filter(x => x && isHttps(x.url)) : []; } catch (e) { return []; } },
  keep(list) { try { localStorage.setItem(NUBE_KEY, JSON.stringify(list.slice(0, 200))); } catch (e) { /* sin almacenamiento */ } },
  async upload(data, name) {
    if (!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) throw new Error('Formato de imagen no admitido. Usá PNG, JPG, GIF o WebP.');
    const c = this.cfg(), id = slug(name).slice(0, 40) + '-' + hashStr(data), had = this.mine().find(x => x.id === id);
    if (had) return {url: had.url, name: had.name, existed: true};
    const body = new FormData(); body.append('file', data); body.append('upload_preset', c.preset);
    let r, j = {};
    try { r = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/image/upload`, {method: 'POST', body}); j = await r.json(); } catch (e) { throw new TypeError('red'); }
    if (!r.ok || !isHttps(j.secure_url)) throw new Error('El servicio de imágenes no aceptó el archivo' + (j.error && j.error.message ? ' (' + j.error.message + ')' : '') + '.');
    const item = {id, name: id + '.' + (j.format || 'png'), url: j.secure_url, size: j.bytes || 0};
    this.keep([item, ...this.mine()]);
    return {url: item.url, name: item.name, existed: false};
  },
};
const GST = window.G;            // sesión de Google y Drive compartidos con el resto de Gestionado
const HOST = {
  cfg: {auto: true, via: 'drive'}, busy: new Set(),
  hub() { return this.cfg.via === 'github'; },
  nube() { return this.cfg.via === 'nube' && NUBE.on(); },
  place() { return this.nube() ? 'Gestionado' : this.hub() ? 'GitHub' : 'tu Drive'; },
  load() {
    try { const c = JSON.parse(localStorage.getItem(HOST_KEY) || 'null'); this.cfg = {auto: !c || c.auto !== false, via: c && ['github', 'drive', 'nube'].includes(c.via) ? c.via : ''}; } catch (e) { this.cfg = {auto: true, via: ''}; }
    if (!this.cfg.via || (this.cfg.via === 'nube' && !NUBE.on())) this.cfg.via = NUBE.on() ? 'nube' : 'drive';   // si Gestionado tiene alojamiento propio, es lo que se usa sin configurar nada
    GH.load(); GH.cfg.auto = this.cfg.auto;
    // Si ya había entrado antes, se retoma la sesión sin abrir ninguna ventana
    if (this.cfg.via === 'drive' && this.available() && GST.auth.remembered()) GST.auth.connect(false).then(ok => { if (ok) refreshImagesTab(); }, () => {});
  },
  store() { try { localStorage.setItem(HOST_KEY, JSON.stringify(this.cfg)); } catch (e) { /* sin almacenamiento */ } },
  available() { return !!(GST && GST.auth && GST.drive && GST.auth.configured()); },
  ready() { return this.nube() ? true : this.hub() ? GH.ready() : this.available() && GST.auth.connected(); },
  who() { const u = GST.auth.user; return (u && (u.emailAddress || u.displayName)) || 'tu cuenta de Google'; },
  async connect() { const ok = this.available() && await GST.auth.connect(true); refreshImagesTab(); return !!ok; },
  disconnect() { GST.auth.signOut(); refreshImagesTab(); },
  explain(e) {
    if (e instanceof GhError) return GH.explain(e);
    if (e && e.auth) return 'La sesión de Google venció. Volvé a conectar desde la pestaña Imágenes.';
    if (e && e.share) return 'Tu cuenta no deja compartir archivos con «cualquiera que tenga el enlace» (lo decide quien administra el dominio). Sin eso, los destinatarios no pueden ver la imagen.';
    if (e instanceof TypeError) return 'No se pudo conectar con Google. Revisá tu conexión a internet.';
    return (e && e.message) || 'Error inesperado al hablar con Google Drive.';
  },
  upload(data, name) {
    if (this.nube()) return NUBE.upload(data, name);
    if (this.hub()) return GH.upload(data, name);
    const m = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!m) return Promise.reject(new Error('Formato de imagen no admitido. Usá PNG, JPG, GIF o WebP.'));
    return GST.drive.uploadImage(data, `${slug(name).slice(0, 40)}-${hashStr(m[2])}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`);
  },
  list() { return this.nube() ? Promise.resolve(NUBE.mine()) : this.hub() ? GH.list() : GST.drive.listImages(); },
  remove(item) { return this.nube() ? Promise.resolve(NUBE.keep(NUBE.mine().filter(x => x.url !== item.url))) : this.hub() ? GH.remove(item) : GST.drive.trash(item.id); },
};

function findImageAny(id) {
  for (const s of App.state.sigs) { const img = s.images.find(i => i.id === id); if (img) return {img, s}; }
  return null;
}
const pendingImages = s => s.images.filter(i => i.local && !isHttps(i.url));
const refreshImagesTab = () => { if (App.state && App.state.ui.leftTab === 'img') softRenderLeft(); };

/* Publica el archivo local de una imagen y deja su URL pública en la firma */
async function publishImage(id, o = {}) {
  let hit = findImageAny(id);
  if (!hit || !hit.img.local || HOST.busy.has(id)) return false;
  if (!HOST.ready()) { openHosting('cfg'); UI.toast('Primero conectá ' + HOST.place() + '.', 'warn', 4200); return false; }
  const src = hit.img.local, base = (hit.img.name || '').replace(/\.[a-z0-9]+$/i, '') || IMAGE_ROLES[hit.img.role].n;
  HOST.busy.add(id); refreshImageTag(hit.img);
  let r = null, fail = null;
  try { r = await HOST.upload(src, base); } catch (e) { fail = e; }
  HOST.busy.delete(id);
  hit = findImageAny(id);
  if (fail) { if (hit) refreshImageTag(hit.img); UI.toast('No se publicó la imagen. ' + HOST.explain(fail), 'err', 8000); return false; }
  if (!hit || hit.img.local !== src) { refreshImagesTab(); return false; }      // la imagen cambió mientras se subía
  const set = () => Object.assign(hit.img, {url: r.url, err: false});
  if (hit.s === sig()) act('', set, {left: 1, right: 1}); else { set(); save(); }
  if (!o.quiet) UI.toast(r.existed ? 'La imagen ya estaba en ' + HOST.place() + ': se usa su URL pública.' : 'Imagen publicada en ' + HOST.place() + '. Ya viaja con la firma.', 'ok', 4200);
  settleHosted(id, r.url);
  return true;
}
/* Espera a que la URL responda y recién entonces suelta la copia local */
async function settleHosted(id, url) {
  const hub = HOST.hub(), tries = hub && GH.cfg.base === 'pages' ? 16 : 6;
  for (let i = 0; i < tries; i++) {
    let ok = true;
    try { await loadPublic(url + (i ? '?v=' + i : '')); } catch (e) { ok = false; }
    const hit = findImageAny(id);
    if (!hit || hit.img.url !== url) return;
    if (ok) {
      hit.img.local = ''; hit.img.err = false; save();
      if (hit.s === sig()) { renderPreview(); queueValidate(); refreshImagesTab(); }
      return;
    }
    await sleep(i < 2 ? 2000 : 8000);
  }
  const bad = findImageAny(id); if (bad && bad.img.url === url) { bad.img.err = true; save(); refreshImageTag(bad.img); queueValidate(); }
  UI.toast(hub ? 'La imagen se subió a GitHub, pero su dirección todavía no responde. Si el repositorio es privado, las imágenes no son públicas; con GitHub Pages puede tardar uno o dos minutos.' : 'La imagen se subió a tu Drive, pero su dirección pública todavía no responde. Probá de nuevo en un minuto; si sigue igual, revisá en Drive que el archivo esté compartido con «cualquiera que tenga el enlace».', 'warn', 10000);
}
async function publishAll() {
  const ids = pendingImages(sig()).map(i => i.id);
  if (!ids.length) return;
  if (!HOST.ready()) return void openHosting('cfg');
  let n = 0;
  for (const id of ids) { if (await publishImage(id, {quiet: true})) n++; else if (!HOST.ready()) break; }
  if (n) UI.toast(n === 1 ? 'Una imagen publicada en ' + HOST.place() + '.' : n + ' imágenes publicadas en ' + HOST.place() + '.');
}
/* Tras cargar o editar un archivo: publica sola si la conexión está lista */
function afterLocalImage(img, what) {
  if (HOST.ready() && HOST.cfg.auto) return void publishImage(img.id);
  UI.toast(HOST.ready() ? what + '. Usá «Publicar» para alojarla en ' + HOST.place() + '.' : what + ' para previsualizar. Conectá ' + HOST.place() + ' en la pestaña Imágenes para publicarla, o pegá su URL HTTPS.', 'warn', 5600);
}
async function publishQr(id) {
  const hit = findBlock(id), b = hit && hit.block;
  if (!b) return;
  if (!HOST.ready()) return void openHosting('cfg');
  const text = qrText(sig(), b), d = text && qrImage(text, b);
  if (!d) return UI.toast('No hay contenido para generar el código.', 'err');
  try {
    const r = await HOST.upload(d, 'codigo-qr');
    const now = findBlock(id);
    if (now) act('', () => { now.block.url = r.url; }, {right: 1});
    UI.toast('Código QR publicado en ' + HOST.place() + '.');
  } catch (e) { UI.toast('No se publicó el código. ' + HOST.explain(e), 'err', 8000); }
}

/* Franja de estado en la pestaña Imágenes */
function hostingStrip() {
  const c = HOST.cfg, n = pendingImages(sig()).length;
  if (!HOST.ready()) return h('div', {class: 'ghbar'}, h('span', {class: 'ghi', html: UI.icon('cloud')}),
    h('div', {class: 'ght'}, h('b', null, HOST.hub() ? 'Alojá tus imágenes en GitHub' : 'Alojá tus imágenes en tu Google Drive'), h('small', null, 'Conectá una vez: cada imagen que cargues se publica sola y queda con su URL HTTPS.')),
    h('div', {class: 'gha'}, HOST.hub() ? UI.btn('Conectar GitHub', () => openHosting('cfg'), {cls: 'sm pri'}) : UI.btn('Conectar con Google', async () => { if (!await HOST.connect()) openHosting('cfg'); }, {cls: 'sm pri'})));
  return h('div', {class: 'ghbar'}, h('span', {class: 'ghi on', html: UI.icon('cloud')}),
    h('div', {class: 'ght'}, HOST.nube() ? h('b', null, 'Alojamiento de Gestionado') : HOST.hub() ? h('b', {title: GH.cfg.owner + '/' + GH.cfg.repo}, 'GitHub: ' + GH.cfg.owner + '/' + GH.cfg.repo) : h('b', {title: HOST.who()}, 'Google Drive conectado'), h('small', null, n ? (n === 1 ? 'Una imagen sin publicar.' : n + ' imágenes sin publicar.') : c.auto ? 'Las imágenes se publican al cargarlas.' : 'Publicación manual, imagen por imagen.')),
    h('div', {class: 'gha'}, n ? UI.btn(n === 1 ? 'Publicar' : 'Publicar ' + n, publishAll, {icon: 'cloud', cls: 'sm pri'}) : null,
      UI.btn('Biblioteca', () => openHosting('lib'), {icon: 'image', cls: 'sm'}), UI.ibtn('sliders', 'Configurar el alojamiento', () => openHosting('cfg'), 'sm')));
}

/* Diálogo: conexión y biblioteca de imágenes alojadas */
function openHosting(start) {
  const c = HOST.cfg, body = h('div', {class: 'gh'}), tabs = h('div', {class: 'tabs', role: 'tablist'}), pane = h('div', {class: 'ghpane'});
  let tab = start || (HOST.ready() ? 'lib' : 'cfg'), alive = true, seq = 0;
  const upd = fn => v => { fn(v); HOST.store(); };

  function drawCfg() {
    const status = h('p', {class: 'ghst', role: 'status'});
    const say = (kind, msg) => { status.className = 'ghst ' + kind; status.textContent = msg; };
    put(pane, h('p', {class: 'lead'}, 'Las imágenes de una firma tienen que estar publicadas en internet. El editor las sube por vos y pone su dirección pública en la firma.'),
      UI.field('Dónde', UI.seg({label: 'Dónde alojar las imágenes', get: () => c.via, set: v => { c.via = v; HOST.store(); refreshImagesTab(); draw(); }, opts: [...(NUBE.on() ? [['nube', 'Gestionado']] : []), ['drive', 'Google Drive'], ['github', 'GitHub']]}),
        'Gmail a veces no muestra las imágenes alojadas en Drive. Si te pasa, usá GitHub: sus direcciones cargan en cualquier correo.'));
    if (HOST.nube()) return void put(pane,
      h('p', {class: 'ghst ok'}, 'Listo: no hay nada que conectar. Cada imagen que cargues se publica sola y queda con una dirección que se ve en cualquier correo.'),
      h('ol', {class: 'steps'},
        h('li', null, 'Las imágenes quedan públicas para cualquiera que tenga su dirección: subí solo logos y fotos que vayan a ir en una firma.'),
        h('li', null, 'Se guardan en el servicio de imágenes de Gestionado (Cloudinary), no en tu Drive.'),
        h('li', null, 'La biblioteca muestra lo que subiste desde este navegador.')),
      h('h3', {class: 'sub flat'}, 'Opciones'),
      UI.field('Publicar sola', UI.tog({get: () => c.auto, set: upd(v => { c.auto = v; }), label: 'Subir cada imagen al cargarla o editarla'})));
    if (HOST.hub()) return void drawHub(status, say);
    if (!HOST.available()) return void put(pane, h('p', {class: 'ghst err'}, 'Esta copia de Gestionado no tiene configurado el acceso con Google. Mientras tanto podés pegar la URL HTTPS de cada imagen.'));
    if (HOST.ready()) {
      say('ok', `Conectado como ${HOST.who()}. Las imágenes se guardan en tu Drive, en la carpeta «Imágenes de firmas».`);
      put(pane, status, h('div', {class: 'ghrow'}, UI.btn('Ver la biblioteca', () => { tab = 'lib'; draw(); }, {icon: 'image', cls: 'pri'}), UI.btn('Desconectar', () => { HOST.disconnect(); draw(); }, {icon: 'x'})));
    } else {
      put(pane, h('div', {class: 'ghrow'}, UI.btn('Conectar con Google', async () => {
        say('', 'Esperando a Google…');
        const ok = await HOST.connect(); if (!alive) return;
        if (ok) draw(); else say('err', 'No se pudo conectar. Si se abrió una ventana de Google, elegí tu cuenta y aceptá el permiso; si no se abrió, revisá que el navegador no bloquee las ventanas emergentes.');
      }, {icon: 'cloud', cls: 'pri'})), status);
    }
    put(pane,
      h('ol', {class: 'steps'},
        h('li', null, 'Gestionado solo puede ver los archivos que él mismo crea en tu Drive: no lee tus otros documentos.'),
        h('li', null, 'Cada imagen queda visible para cualquiera que tenga su enlace: no subas nada que no quieras hacer público.'),
        h('li', null, 'Si borrás una imagen de Drive, las firmas que la usan dejan de mostrarla.')),
      h('h3', {class: 'sub flat'}, 'Opciones'),
      UI.field('Publicar sola', UI.tog({get: () => c.auto, set: upd(v => { c.auto = v; }), label: 'Subir cada imagen al cargarla o editarla'})));
  }

  function drawHub(status, say) {
    const g = GH.cfg, updg = fn => v => { fn(v); GH.store(); };
    const link = (href, text) => h('a', {href, target: '_blank', rel: 'noopener noreferrer'}, text);
    const test = async () => {
      if (!g.owner || !g.repo) return say('err', 'Completá primero el usuario y el repositorio.');
      if (!g.token) return say('err', 'Pegá primero el token de acceso.');
      say('', 'Comprobando…');
      try {
        const r = await GH.info(); if (!alive) return;
        if (!(r.permissions && r.permissions.push)) say('err', `El token puede leer ${r.full_name}, pero no escribir. Dale el permiso «Contents: Read and write».`);
        else if (r.private) say('warn', `Conectado a ${r.full_name}, pero el repositorio es privado: los destinatarios no van a poder ver las imágenes. Hacelo público o usá otro repositorio.`);
        else say('ok', `Conectado a ${r.full_name}. Las imágenes se guardan en la rama ${g.branch || r.default_branch}${g.dir ? ', carpeta ' + g.dir : ''}.`);
      } catch (e) { if (alive) say('err', GH.explain(e)); }
      refreshImagesTab();
    };
    put(pane,
      UI.field('Usuario', UI.text({get: () => g.owner, set: updg(v => { g.owner = v.trim().replace(/[^\w.-]/g, ''); }), ph: 'usuario u organización de GitHub'})),
      UI.field('Repositorio', UI.text({get: () => g.repo, set: updg(v => { g.repo = v.trim().replace(/[^\w.-]/g, ''); }), ph: 'nombre del repositorio'}), 'Tiene que ser público para que los destinatarios vean las imágenes. Conviene uno solo para esto.'),
      UI.field('Token', UI.text({get: () => g.token, set: updg(v => { g.token = v.trim(); }), ph: 'github_pat_…', type: 'password'}), 'Se guarda solo en este navegador y se envía únicamente a api.github.com. No va en los proyectos exportados ni en Drive.'),
      h('details', {class: 'inst'}, h('summary', null, h('span', null, 'Cómo crear el token (dos minutos)'), h('i', {html: UI.icon('chev', 12)})),
        h('ol', {class: 'steps'},
          h('li', null, 'Abrí ', link('https://github.com/settings/personal-access-tokens/new', 'github.com → Settings → Fine-grained tokens → Generate new token'), '.'),
          h('li', null, 'En Repository access marcá «Only select repositories» y elegí ', h('b', null, g.repo || 'el repositorio'), '.'),
          h('li', null, 'En Permissions → Repository permissions, poné Contents en «Read and write».'),
          h('li', null, 'Generá el token, copialo y pegalo arriba. Después tocá «Probar conexión».')),
        h('p', {class: 'note'}, 'Ese token solo sirve para ese repositorio. Podés revocarlo cuando quieras desde la misma página de GitHub.')),
      h('div', {class: 'ghrow'}, UI.btn('Probar conexión', test, {icon: 'check', cls: 'pri'}),
        g.token ? UI.btn('Desconectar', () => { g.token = ''; GH.store(); refreshImagesTab(); draw(); }, {icon: 'x'}) : null), status,
      h('h3', {class: 'sub flat'}, 'Opciones'),
      UI.field('Publicar sola', UI.tog({get: () => c.auto, set: upd(v => { c.auto = v; g.auto = v; }), label: 'Subir cada imagen al cargarla o editarla'})),
      UI.field('Recordar', UI.tog({get: () => g.remember, set: updg(v => { g.remember = v; }), label: 'Guardar el token en este navegador'}), 'Desactivalo en una computadora compartida: el token se olvida al cerrar la pestaña.'),
      UI.field('Carpeta', UI.text({get: () => g.dir, set: updg(v => { g.dir = encPathless(v); }), ph: 'imagenes'}), 'Carpeta del repositorio donde se guardan las imágenes.'));
  }

  async function drawLib() {
    if (!HOST.ready()) return void put(pane, h('p', {class: 'empty'}, 'Conectá el alojamiento en la pestaña Conexión para ver y subir imágenes.'));
    const my = ++seq, grid = h('div', {class: 'ghgrid'}), info = h('span', {class: 'meta'}, 'Cargando…');
    const pick = h('input', {type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', multiple: true, hidden: true, tabindex: '-1', onchange: async e => {
      const files = Array.from(e.target.files); e.target.value = ''; let n = 0;
      for (const f of files) {
        if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type) || f.size > 2800000) { UI.toast(`${f.name}: usá PNG, JPG, GIF o WebP de menos de 2,8 MB.`, 'err', 5000); continue; }
        info.textContent = 'Subiendo ' + f.name + '…';
        try { await HOST.upload(await readFile(f), f.name.replace(/\.[a-z0-9]+$/i, '')); n++; } catch (x) { UI.toast(`${f.name}: ${HOST.explain(x)}`, 'err', 8000); }
      }
      if (n) UI.toast(n === 1 ? 'Archivo subido a ' + HOST.place() + '.' : n + ' archivos subidos a ' + HOST.place() + '.');
      if (alive && tab === 'lib') draw();
    }});
    put(pane, h('div', {class: 'ghrow'}, UI.btn('Subir archivos', () => pick.click(), {icon: 'upload', cls: 'pri'}), UI.btn('Actualizar', draw, {icon: 'reset'}), pick, h('span', {class: 'sp'}), info), grid);
    let items;
    try { items = await HOST.list(); } catch (e) { if (alive && my === seq) { info.textContent = ''; put(grid, h('p', {class: 'empty'}, HOST.explain(e))); } return; }
    if (!alive || my !== seq) return;
    info.textContent = items.length ? `${items.length} ${items.length === 1 ? 'imagen' : 'imágenes'}, ${fmtBytes(items.reduce((a, f) => a + f.size, 0))} en ${HOST.place()}` : '';
    if (!items.length) return void put(grid, h('p', {class: 'empty'}, 'Todavía no hay imágenes alojadas. Subí archivos acá o cargalos desde la pestaña Imágenes.'));
    const inUse = new Set(); App.state.sigs.forEach(s => s.images.forEach(i => inUse.add(i.url)));
    const useIn = (item, img) => { act('', () => Object.assign(img, {url: item.url, local: '', err: false, bytes: item.size}), {left: 1, right: 1}); probeImage(img); UI.toast('Imagen aplicada a ' + IMAGE_ROLES[img.role].n + '.'); };
    items.forEach(item => grid.append(h('div', {class: 'ghcard'},
      h('a', {class: 'th', href: item.url, target: '_blank', rel: 'noopener noreferrer', title: 'Abrir la imagen publicada'}, h('img', {src: item.url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer'})),
      h('div', {class: 'nm', title: item.name}, item.name),
      h('div', {class: 'ac'}, h('span', {class: 'meta'}, fmtBytes(item.size)), inUse.has(item.url) ? h('span', {class: 'tag ok'}, 'En uso') : null, h('span', {class: 'sp'}),
        UI.ibtn('plus', 'Usar en la firma', e => UI.menu(e.currentTarget, [
          ...sig().images.map(img => ({label: 'Reemplazar: ' + (img.alt.trim().slice(0, 34) || IMAGE_ROLES[img.role].n), icon: 'image', act: () => useIn(item, img)})),
          sig().images.length ? {sep: 1} : null,
          ...Object.keys(IMAGE_ROLES).map(k => ({label: 'Nueva: ' + IMAGE_ROLES[k].n, icon: 'plus', act: () => { let img; act('', x => { img = mkImage(k); x.images.push(img); Ops.ensureImage(x, k); }); useIn(item, img); }})),
        ].filter(Boolean), 'right'), 'sm'),
        UI.ibtn('copy', 'Copiar la URL pública', async () => { try { await navigator.clipboard.writeText(item.url); UI.toast('URL copiada'); } catch (e) { UI.prompt('URL pública', 'Copiá la dirección:', item.url); } }, 'sm'),
        UI.ibtn('trash', HOST.nube() ? 'Quitar de la biblioteca' : HOST.hub() ? 'Eliminar de GitHub' : 'Enviar a la papelera de Drive', async () => {
          if (!await UI.confirm('Eliminar imagen', `${item.name} ${HOST.nube() ? 'se quita de tu biblioteca (la dirección pública sigue existiendo)' : HOST.hub() ? 'se borra del repositorio' : 'va a la papelera de tu Drive'}.${inUse.has(item.url) ? ' Una de tus firmas la está usando y dejará de mostrarla.' : ''} Las firmas ya instaladas que la usen quedarán sin esa imagen.`, 'Eliminar', true)) return;
          try { await HOST.remove(item); UI.toast(HOST.nube() ? 'Imagen quitada de la biblioteca' : HOST.hub() ? 'Imagen eliminada de GitHub' : 'Imagen enviada a la papelera de Drive'); } catch (e) { UI.toast(HOST.explain(e), 'err', 8000); }
          if (alive && tab === 'lib') draw();
        }, 'sm')))));
  }
  function draw() {
    UI.tabs(tabs, [['lib', 'Biblioteca'], ['cfg', 'Conexión']], () => tab, v => { tab = v; draw(); });
    pane.textContent = ''; seq++;
    (tab === 'cfg' ? drawCfg : drawLib)();
  }
  put(body, tabs, pane); draw();
  UI.modal({title: 'Alojamiento de imágenes', cls: 'wide', body, onclose: () => { alive = false; refreshImagesTab(); }});
}

function init() {
  if (!storageWorks()) App.noStore = App.saveErr = true;
  const stored = loadState();
  HOST.load();
  App.state = stored || firstRunState();
  document.documentElement.dataset.theme = App.state.ui.theme;
  renderTop(); initPreview(); refreshAll();
  if (!stored) saveNow(); else renderSaveState();
  document.addEventListener('keydown', onKey);
  addEventListener('resize', debounce(markSel, 120));
  addEventListener('pagehide', saveNow);
}
init();
