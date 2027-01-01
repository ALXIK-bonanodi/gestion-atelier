/* ==========================================================================
   bead-core.js — Bona Nodi · moteur 3D de perles (rocailles & co)
   Module ES partagé par l'éditeur d'atelier et le visualiseur boutique.
   Unités : millimètres. Axe du trou d'une perle = axe X local.
   Dépend de three.js via une importmap :
     "three": "https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js",
     "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/"
   ========================================================================== */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const DEG = Math.PI / 180;
/* Vue « de face » : les breloques pendent selon Y et s'étalent dans le plan YZ (éventail),
   leur face peinte / leur profil regarde +X. Légèrement au-dessus pour donner du relief. */
const DIR_FACE = new THREE.Vector3(1, 0.12, 0).normalize();
const AXE_X = new THREE.Vector3(1, 0, 0);

/* --------------------------------------------------------------------------
   1. TYPES DE PERLES
   D = diamètre extérieur, H = hauteur (longueur le long du trou),
   trou = diamètre du trou, n = « carré » du profil (2 = tore rond,
   7 = cylindre type Delica). Ajoute tes propres types avec ajouterTypePerle().
   -------------------------------------------------------------------------- */
export const TYPES_PERLES = {
  'rocaille-15': { nom: 'Rocaille 15/0', forme: 'rocaille', D: 1.5, H: 1.0, trou: 0.6, n: 2.4 },
  'rocaille-11': { nom: 'Rocaille 11/0', forme: 'rocaille', D: 2.1, H: 1.4, trou: 0.8, n: 2.4 },
  'rocaille-8':  { nom: 'Rocaille 8/0',  forme: 'rocaille', D: 3.0, H: 2.1, trou: 1.1, n: 2.4 },
  'rocaille-6':  { nom: 'Rocaille 6/0',  forme: 'rocaille', D: 4.0, H: 2.8, trou: 1.5, n: 2.4 },
  'delica-11':   { nom: 'Delica 11/0',   forme: 'rocaille', D: 1.6, H: 1.3, trou: 0.8, n: 7 },
  'ronde-3':     { nom: 'Ronde 3 mm',    forme: 'ronde',    D: 3.0, H: 2.7, trou: 0.8 },
  'ronde-4':     { nom: 'Ronde 4 mm',    forme: 'ronde',    D: 4.0, H: 3.7, trou: 1.0 },
  'plate-4':     { nom: 'Perle plate 4 mm', forme: 'rocaille', D: 4.0, H: 1.3, trou: 0.9, n: 5 },
  'plate-6':     { nom: 'Perle plate 6 mm', forme: 'rocaille', D: 6.0, H: 1.6, trou: 1.0, n: 5 },
  'plate-8':     { nom: 'Perle plate 8 mm', forme: 'rocaille', D: 8.0, H: 1.9, trou: 1.2, n: 5 },
  // étoiles hématite : plates, pointes vives ; étoile nacre : plus petite, bombée, pointes rondes
  'etoile-8':       { nom: 'Étoile hématite 7,5 mm', forme: 'etoile', D: 7.5, H: 2.4, trou: 1.0, interieur: 0.45, bombe: 0.16 },
  'etoile-6':       { nom: 'Étoile hématite 6 mm', forme: 'etoile', D: 6.0, H: 2.2, trou: 0.9, interieur: 0.45, bombe: 0.16 },
  'etoile-nacre-6': { nom: 'Étoile nacre 6 mm', forme: 'etoile', D: 6.0, H: 2.6, trou: 0.9, interieur: 0.62, bombe: 0.36 },
  'oeil-6':      { nom: 'Perle œil 6 mm', forme: 'disque',  D: 6.0, H: 2.2, trou: 0.9 },
  // perle lettre ronde et plate (photo du sac) : trou dans la tranche, lettre sur une face
  'lettre-7':    { nom: 'Perle lettre 7 mm', forme: 'lettre', D: 7.0, H: 3.8, trou: 1.2 },
  'oeil-4':      { nom: 'Perle œil 4 mm', forme: 'disque',  D: 4.0, H: 1.8, trou: 0.8 },
  // perle de culture d'eau douce, forme tonneau un peu irrégulière (photo : ≈ 7 × 9 mm)
  'culture-8':   { nom: 'Perle de culture 7 × 9 mm', forme: 'perle', D: 7.0, H: 9.0, trou: 0.6 },
  // breloque en argile ronde et plate, bords arrondis, piton à œil en haut (≈ 30 mm : citron ≈ 0,6 × poisson de 5 cm fermoir compris)
  'argile-30':   { nom: 'Breloque argile ronde 30 mm', forme: 'argile', D: 30, H: 5, trou: 0, arrondi: 1.5 },
};

const cacheGeo = new Map();

export function ajouterTypePerle(id, def) {
  TYPES_PERLES[id] = def;
  const g = cacheGeo.get(id);
  if (g) { g.dispose(); cacheGeo.delete(id); }
}

export function typePerle(id) {
  return TYPES_PERLES[id] || TYPES_PERLES['rocaille-11'];
}

/* Puissance signée pour les superellipses */
const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

/* Profil (rayon, hauteur) parcouru dans le sens anti-horaire,
   pour que les normales de LatheGeometry pointent vers l'extérieur. */
function profilRocaille(T, seg) {
  const ri = T.trou / 2, ro = T.D / 2;
  const rm = (ri + ro) / 2, a = (ro - ri) / 2, b = T.H / 2;
  const n = T.n || 2.4;
  const pts = [];
  for (let k = 0; k <= seg; k++) {
    const t = (k % seg) / seg * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    // côté trou plus droit que le bombé extérieur, comme une vraie rocaille
    const eX = c >= 0 ? 2 / n : 2 / (n * 2.5);
    const eY = c >= 0 ? 2 / n : 2 / (n * 2.5);
    pts.push(new THREE.Vector2(rm + a * spow(c, eX), b * spow(s, eY)));
  }
  return pts;
}

function profilPerle(T, seg) {                      // ovale allongé dans l'axe du trou, deux légers bourrelets
  const R = T.D / 2, h = T.H / 2, ri = T.trou / 2, n = Math.round(seg * 1.4), pts = [];
  for (let k = 0; k <= n; k++) {
    const t = -Math.PI / 2 + Math.PI * k / n, y = h * Math.sin(t);
    const r = Math.max(ri + 0.05, R * Math.pow(Math.cos(t), 0.8) * (1 + 0.035 * Math.cos(3 * t + 0.6)));
    pts.push(new THREE.Vector2(r, y));
  }
  pts.push(new THREE.Vector2(ri, h * 0.98), new THREE.Vector2(ri, -h * 0.98), pts[0].clone());
  return pts.reverse();
}
function profilRonde(T, seg) {
  const R = T.D / 2, ri = T.trou / 2, h = Math.min(T.H / 2, R * 0.98);
  const p0 = Math.asin(h / R);
  const pts = [];
  const nArc = Math.round(seg * 0.6);
  for (let k = 0; k <= nArc; k++) {
    const p = -p0 + (2 * p0) * k / nArc;
    pts.push(new THREE.Vector2(R * Math.cos(p), R * Math.sin(p)));
  }
  // chanfrein du trou en haut, paroi du trou, chanfrein en bas
  const ch = Math.min(0.15, (R * Math.cos(p0) - ri) * 0.4);
  pts.push(new THREE.Vector2(ri + ch, h));
  pts.push(new THREE.Vector2(ri, h - ch));
  pts.push(new THREE.Vector2(ri, -h + ch));
  pts.push(new THREE.Vector2(ri + ch, -h));
  pts.push(pts[0].clone());
  return pts;
}

/* Géométrie d'une perle, mise en cache par type. Trou orienté selon X. */
export function geometriePerle(id, detail = 1) {
  const cle = id + '@' + detail;
  if (cacheGeo.has(cle)) return cacheGeo.get(cle);
  const T = typePerle(id);
  if (T.forme === 'lettre') {
    // disque aux bords arrondis, faces dans le plan XY (trou selon X, dans la tranche)
    const b = 0.7, c = new THREE.Shape(); c.absarc(0, 0, T.D / 2 - b, 0, Math.PI * 2, false);
    const g = new THREE.ExtrudeGeometry(c, { depth: T.H - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.9, bevelSegments: 5, curveSegments: 40 });
    g.translate(0, 0, -(T.H - 2 * b) / 2);
    g.computeVertexNormals(); g.computeBoundingSphere();
    cacheGeo.set(cle, g);
    return g;
  }
  if (T.forme === 'argile') {
    // galet plat aux bords arrondis, faces dans le plan XY ; UV à plat : le bord prend la couleur de l'écorce
    const b = T.arrondi ?? 1.5, R = T.D / 2, c = new THREE.Shape(); c.absarc(0, 0, R - b, 0, Math.PI * 2, false);
    const g = new THREE.ExtrudeGeometry(c, { depth: T.H - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 6, curveSegments: 72 });
    g.translate(0, 0, -(T.H - 2 * b) / 2);
    // Seule la face avant (z < 0, celle que voit la caméra) est peinte ; le verso est de la
    // couleur de la tranche (le contour du motif), comme sur tes breloques.
    const pos = g.attributes.position, uv = g.attributes.uv;
    let zMax = -Infinity; for (let i = 0; i < pos.count; i++) zMax = Math.max(zMax, pos.getZ(i));
    const rTranche = 0.485;                                   // rayon (en UV) où le dessin a la couleur du contour
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = Math.hypot(x, y), k = r > R * 0.985 ? 0.985 * R / r : 1;
      if (z >= zMax - 1e-4) uv.setXY(i, 0.5 + rTranche, 0.5);                       // verso : uni, couleur du contour
      else if (z > 1e-4) { const a = Math.atan2(y, x); uv.setXY(i, 0.5 + rTranche * Math.cos(a), 0.5 + rTranche * Math.sin(a)); }
      else uv.setXY(i, 0.5 + x * k / T.D, 0.5 + y * k / T.D);
    }
    g.computeVertexNormals(); g.computeBoundingSphere();
    cacheGeo.set(cle, g);
    return g;
  }
  if (T.forme === 'etoile') {
    // étoile bombée à 5 branches, une pointe dans l'axe du trou (X)
    const R = T.D / 2, r = R * (T.interieur ?? 0.48), b = T.H * (T.bombe ?? 0.36);
    const forme = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5, rr = (i % 2 ? r : R) - b * 0.55;
      i ? forme.lineTo(rr * Math.cos(a), rr * Math.sin(a)) : forme.moveTo(rr, 0);
    }
    forme.closePath();
    const g = new THREE.ExtrudeGeometry(forme, { depth: Math.max(0.05, T.H - 2 * b), bevelEnabled: true,
      bevelThickness: b, bevelSize: b * (T.bombe > 0.3 ? 0.8 : 0.45), bevelSegments: 5, curveSegments: 4 });
    g.translate(0, 0, -(T.H - 2 * b) / 2);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    cacheGeo.set(cle, g);
    return g;
  }
  if (T.forme === 'disque') {
    // pastille plate (perle œil) : faces planes au bon UV pour le motif, tranche unie
    const g = new THREE.CylinderGeometry(T.D / 2, T.D / 2, T.H, Math.round(40 * detail), 1);
    const nTranche = (Math.round(40 * detail) + 1) * 2;
    const uv = g.attributes.uv;
    for (let i = 0; i < nTranche; i++) uv.setXY(i, 0.5, 0.012);
    g.rotateZ(-Math.PI / 2);
    g.computeBoundingSphere();
    cacheGeo.set(cle, g);
    return g;
  }
  const seg = Math.round(28 * detail), tours = Math.round(32 * detail);
  const profil = T.forme === 'ronde' ? profilRonde(T, seg) : T.forme === 'perle' ? profilPerle(T, seg) : profilRocaille(T, seg);
  const g = new THREE.LatheGeometry(profil, tours);
  g.rotateZ(-Math.PI / 2);          // axe du tour (Y) -> X
  g.computeBoundingSphere();
  cacheGeo.set(cle, g);
  return g;
}

/* Lettre imprimée sur la face d'une perle lettre (décalque) : lisible le long du fil */
const cacheDecal = new Map(), cacheMatLettre = new Map();
function geoDecalLettre(type) {
  if (cacheDecal.has(type)) return cacheDecal.get(type);
  const T = typePerle(type);
  const g = new THREE.CircleGeometry(T.D * 0.4, 40);
  g.rotateY(Math.PI); g.rotateZ(Math.PI);           // face côté -Z local (+X monde), lettre couchée le long du fil
  g.translate(0, 0, -(T.H / 2 + 0.04));
  // la même lettre au dos, retournée autour du fil : elle se lit dans le même sens des deux côtés
  const d = g.clone().rotateX(Math.PI), n = g.attributes.position.count, deux = new THREE.BufferGeometry();
  for (const [k, t] of [['position', 3], ['normal', 3], ['uv', 2]]) deux.setAttribute(k, new THREE.BufferAttribute(new Float32Array([...g.attributes[k].array, ...d.attributes[k].array]), t));
  deux.setIndex([...g.index.array, ...Array.from(d.index.array, i => i + n)]);
  cacheDecal.set(type, deux); return deux;
  return g;
}
const estBlanchatre = hex => { const n = parseInt(String(hex).replace('#', ''), 16); if (isNaN(n)) return false; const r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255; return Math.min(r, g, b) > 225; };
function matLettre(ch, couleur = '#c9ccd2') {
  const cle = ch + couleur;
  if (cacheMatLettre.has(cle)) return cacheMatLettre.get(cle);
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const x = cv.getContext('2d');
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '600 168px "Arial Rounded MT Bold", Arial, Helvetica, sans-serif';
  const gr = x.createLinearGradient(0, 40, 0, 216); gr.addColorStop(0, '#f4f5f7'); gr.addColorStop(0.5, couleur); gr.addColorStop(1, '#8d9096');
  x.lineWidth = 10; x.strokeStyle = '#5c5f66'; x.strokeText(ch, 128, 138);
  x.fillStyle = gr; x.fillText(ch, 128, 138);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshPhysicalMaterial({ map: t, transparent: true, alphaTest: 0.3, metalness: 0.75, roughness: 0.25, clearcoat: 0.6 });
  cacheMatLettre.set(cle, m);
  return m;
}

/* --------------------------------------------------------------------------
   2. CATALOGUE DE COULEURS & MATÉRIAUX
   Une couleur catalogue : { ref, nom, hex, finition, texture? }
   finition : opaque | transparent | mat | metallique | irise | argente | nacre
   texture  : URL d'image (photo de ta perle) — optionnelle, teintée en blanc.
   -------------------------------------------------------------------------- */
export const FINITIONS = {
  opaque: 'Opaque', transparent: 'Transparent', mat: 'Mat',
  metallique: 'Métallique / galvanisé', irise: 'Irisé (AB)', 'irise-metal': 'Hématite irisée', hematite: 'Hématite', petrole: 'Métal pétrole',
  argente: 'Intérieur argenté', nacre: 'Nacré / ceylan',
  'transparent-metal': 'Transparent, reflet métal à l\'intérieur', 'transparent-metal-fort': 'Transparent métallisé (terne)',
  translucide: 'Translucide (moins transparent)', 'transparent-irise': 'Transparent irisé (reflets)',
  'transparent-lustre': 'Transparent, léger reflet métal', 'transparent-net': 'Transparent net (sans métal)', 'opaque-irise': 'Opaque légèrement irisé',
  metallise: 'Métallisé doux', 'metallise-fort': 'Métallisé', 'opaque-vif': 'Opaque lumineux', 'opaque-fluo': 'Opaque presque fluo', 'opaque-pep': 'Opaque très vif', 'lustre-metal': 'Lustré métallisé', 'brun-reflet': 'Brun à reflets clairs',
  'translucide-metal': 'Translucide métallisé', 'transparent-irise-violet': 'Transparent, reflets métal violets', oeil: 'Perle œil (motif)', argile: 'Argile peinte (motif)',
};

/* --------------------------------------------------------------------------
   Motifs peints des breloques argile (tranche de fruit vue de face).
   Dessinés dans un canvas : servent de texture 3D et de pastille de choix.
   Motif inconnu = disque uni de la couleur hex (pour tes futures couleurs unies).
   -------------------------------------------------------------------------- */
export const MOTIFS_ARGILE = {
  citron: { nom: 'citron', hex: '#e8c11c' },
  tomate: { nom: 'tomate', hex: '#c42318' },
  myrtille: { nom: 'myrtille', hex: '#3a62a0' },
};
export function motifArgile(texte) {
  const t = norm(texte);
  return Object.keys(MOTIFS_ARGILE).find(k => t.includes(k)) || null;
}
function hasard(graine) {                                   // pseudo-aléatoire répétable (même rendu à chaque fois)
  let a = graine >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function dessinerArgile(x, motif, hex = '#d9c9b0', S = 512) {
  const C = S / 2, rnd = hasard(motif === 'tomate' ? 7 : motif === 'citron' ? 3 : motif === 'myrtille' ? 5 : 11);
  const rond = (r, col, cx = C, cy = C) => { x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); };
  const coups = (n, r0, r1, cols, l = 0.05, w = 0.012, alpha = 0.22) => {   // coups de pinceau : peinture à la main
    x.save(); x.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = (r0 + (r1 - r0) * Math.sqrt(rnd())) * C, d = rnd() * Math.PI * 2;
      const px = C + r * Math.cos(a), py = C + r * Math.sin(a), L = (0.4 + rnd()) * l * S;
      x.globalAlpha = alpha * (0.4 + rnd() * 0.6); x.strokeStyle = cols[i % cols.length]; x.lineWidth = (0.5 + rnd()) * w * S;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + L * Math.cos(d), py + L * Math.sin(d)); x.stroke();
    }
    x.restore();
  };
  x.clearRect(0, 0, S, S);
  x.save(); x.beginPath(); x.arc(C, C, C, 0, Math.PI * 2); x.clip();
  if (motif === 'citron') {
    rond(C, '#e8c11c');                                     // écorce (et tranche du galet)
    coups(140, 0.9, 1, ['#f2d544', '#c99a10']);
    rond(C * 0.88, '#f7f1d2');                              // peau blanche
    rond(C * 0.83, '#f3dc4e');                              // pulpe
    const n = 10;
    x.save(); x.strokeStyle = '#f7f1d2'; x.lineCap = 'round';
    for (let i = 0; i < n; i++) {                           // membranes entre les quartiers
      const a = (i + rnd() * 0.15) / n * Math.PI * 2;
      x.lineWidth = S * (0.011 + rnd() * 0.005);
      x.beginPath(); x.moveTo(C + C * 0.1 * Math.cos(a), C + C * 0.1 * Math.sin(a)); x.lineTo(C + C * 0.82 * Math.cos(a), C + C * 0.82 * Math.sin(a)); x.stroke();
    }
    x.restore();
    for (let i = 0; i < n; i++) {                           // jus : petites vésicules plus claires dans chaque quartier
      const a0 = (i + 0.5) / n * Math.PI * 2;
      for (let k = 0; k < 14; k++) {
        const a = a0 + (rnd() - 0.5) * 0.4, r = C * (0.2 + rnd() * 0.58);
        x.save(); x.globalAlpha = 0.35; x.strokeStyle = rnd() < 0.5 ? '#faf0a0' : '#e2c22a'; x.lineWidth = S * 0.008; x.lineCap = 'round';
        x.beginPath(); x.moveTo(C + r * Math.cos(a), C + r * Math.sin(a)); x.lineTo(C + (r + C * 0.07) * Math.cos(a), C + (r + C * 0.07) * Math.sin(a)); x.stroke(); x.restore();
      }
    }
    rond(C * 0.1, '#f7f1d2');                               // cœur
    for (let i = 0; i < 4; i++) {                           // quelques pépins
      const a = (i * 2.6 + 0.7) / 10 * Math.PI * 2, r = C * 0.3;
      x.save(); x.translate(C + r * Math.cos(a), C + r * Math.sin(a)); x.rotate(a); x.fillStyle = '#efe4b8';
      x.beginPath(); x.ellipse(0, 0, S * 0.022, S * 0.011, 0, 0, Math.PI * 2); x.fill(); x.restore();
    }
  } else if (motif === 'tomate') {
    rond(C, '#c42318');                                     // peau (et tranche du galet)
    coups(140, 0.92, 1, ['#a51a12', '#d8392a']);
    rond(C * 0.93, '#d8382a');                              // chair
    coups(200, 0, 0.93, ['#e2503c', '#c22a1c', '#e8604a'], 0.04, 0.01, 0.16);
    const n = 4;
    for (let i = 0; i < n; i++) {                           // loges en quartiers arrondis : gelée et graines
      const a = (i + 0.06 * (rnd() - 0.5)) / n * Math.PI * 2 + 0.4, da = Math.PI / n - 0.27, r0 = C * 0.27, r1 = C * 0.76;
      const loge = (k, col) => {
        x.fillStyle = col; x.beginPath();
        x.arc(C, C, r1 - k * C * 0.05, a - da + k * 0.05, a + da - k * 0.05);
        x.arc(C, C, r0 + k * C * 0.05, a + da - k * 0.05, a - da + k * 0.05, true);
        x.closePath(); x.lineJoin = 'round'; x.lineWidth = C * 0.08; x.strokeStyle = col; x.stroke(); x.fill();
      };
      loge(0, '#e45a44'); loge(1.2, '#ec7a5e'); loge(2.4, '#f29575');
      for (let k = 0; k < 11; k++) {                        // graines dispersées dans la gelée
        const t = a + (rnd() - 0.5) * da * 1.5, r = C * (0.34 + rnd() * 0.32);
        const gx = C + r * Math.cos(t), gy = C + r * Math.sin(t);
        x.save(); x.translate(gx, gy); x.rotate(t + (rnd() - 0.5));
        x.fillStyle = 'rgba(250,215,170,.55)'; x.beginPath(); x.ellipse(0, 0, S * 0.02, S * 0.013, 0, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#f5df9c'; x.beginPath(); x.ellipse(0, 0, S * 0.013, S * 0.0075, 0, 0, Math.PI * 2); x.fill();
        x.restore();
      }
    }
    rond(C * 0.2, '#e4614c');                               // cœur clair
    coups(30, 0, 0.2, ['#f08a72', '#d84a3a'], 0.03, 0.01, 0.3);
  } else if (motif === 'myrtille') {
    // myrtille vue de dessus : bleu marbré, pruine blanchâtre au pinceau sec, couronne à 6 pétales bleu nuit
    rond(C, '#335d9c');
    coups(260, 0, 1, ['#4b7bbb', '#2b4d86', '#6190cb'], 0.06, 0.02, 0.35);
    for (let i = 0; i < 14; i++) {                          // taches de pruine claire
      const a = rnd() * Math.PI * 2, r = C * (0.3 + rnd() * 0.6);
      x.save(); x.globalAlpha = 0.18 + rnd() * 0.12; x.fillStyle = '#c4d6ec';
      x.beginPath(); x.ellipse(C + r * Math.cos(a), C + r * Math.sin(a), C * (0.08 + rnd() * 0.12), C * (0.05 + rnd() * 0.06), rnd() * 3, 0, Math.PI * 2); x.fill(); x.restore();
    }
    coups(220, 0, 1, ['#c9daee', '#e0eaf5', '#a6bfe0'], 0.07, 0.006, 0.35);     // traits secs clairs
    coups(70, 0.86, 1, ['#1f3a6c', '#26467e'], 0.05, 0.02, 0.45);                 // bord plus sombre
    const couronne = (k, col) => {                          // étoile à 6 branches, pointes arrondies
      x.fillStyle = x.strokeStyle = col; x.lineJoin = 'round'; x.lineWidth = C * 0.11 * k; x.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 6, r = C * k * (i % 2 ? 0.3 : 0.46) * (0.97 + rnd() * 0.06);
        i ? x.lineTo(C + r * Math.cos(a), C + r * Math.sin(a)) : x.moveTo(C + r * Math.cos(a), C + r * Math.sin(a));
      }
      x.closePath(); x.stroke(); x.fill();
    };
    couronne(1.12, '#a9c3e4');                              // rebord clair (relief modelé)
    couronne(1, '#162a58');                                 // couronne bleu nuit
    rond(C * 0.27, '#3a67aa');                              // creux central
    coups(50, 0, 0.27, ['#5f8dca', '#2c5292', '#a9c3e4'], 0.03, 0.008, 0.35);
    rond(C * 0.05, '#0f1b3a');                              // point au centre
  } else {
    rond(C, hex);
    const c = new THREE.Color(hex);
    coups(320, 0, 1, ['#' + c.clone().offsetHSL(0, 0, 0.06).getHexString(), '#' + c.clone().offsetHSL(0, 0, -0.06).getHexString()]);
  }
  x.restore();
}
const cacheApercuArgile = new Map();
/* Pastille du choix client (image) */
export function apercuArgile(motif, hex) {
  const cle = motif + '|' + hex;
  if (cacheApercuArgile.has(cle)) return cacheApercuArgile.get(cle);
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d');
  dessinerArgile(x, motif, hex, 128);
  // relief du galet comme en 3D : reflet en haut à gauche, ombre du bord arrondi
  const r = x.createRadialGradient(44, 40, 4, 64, 64, 66);
  r.addColorStop(0, 'rgba(255,255,255,.45)'); r.addColorStop(0.35, 'rgba(255,255,255,.08)');
  r.addColorStop(0.8, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,.28)');
  x.fillStyle = r; x.beginPath(); x.arc(64, 64, 64, 0, Math.PI * 2); x.fill();
  const url = cv.toDataURL('image/png');
  cacheApercuArgile.set(cle, url);
  return url;
}

/* Ta planche de rocailles, dans l'ordre (ligne par ligne). Teinte et finition relevées
   sur ta photo des pastilles : servent tant que meta.hex / meta.finition ne sont pas
   renseignés dans materiaux. Le nom doit correspondre à la colonne variante. */
export const PLANCHE_ROCAILLES = [
  // Teintes et finitions d'après ta description de chaque rocaille (prioritaires sur les photos)
  // d'après tes photos des bocaux : rouge 2 framboise métallisé, rouge 3 doublé argent vif, rouge 4 irisé à reflets violets ;
  // orange 2 = orange clair lustré, orange 3 = orange-rouge doublé argent (références inversées)
  ['rouge 1', '#c8101a', 'opaque'],              ['rouge 2', '#a3122e', 'transparent-metal'],   ['rouge 3', '#cc1420', 'transparent-metal'],  ['rouge 4', '#c8182c', 'transparent-irise-violet'],
  ['orange 1', '#d24800', 'opaque-pep'],             ['orange 2', '#c8780c', 'transparent-lustre'],       ['orange 3', '#d8480c', 'transparent-metal'],  ['marron', '#3a1f0c', 'brun-reflet'],
  ['jaune 1', '#ffb300', 'opaque-pep'],              ['jaune 2', '#ffb400', 'transparent-net'],  ['pêche 1', '#c87858', 'transparent-lustre'],        ['pêche 2', '#f0704a', 'opaque-irise'],
  ['bleu 1', '#0aa39c', 'opaque'],               ['bleu 2', '#2fa6cc', 'transparent-metal'],    ['bleu 3', '#1426a0', 'opaque'],              ['bleu 4', '#15246e', 'opaque'],
  ['rose 1', '#f0288f', 'opaque'],               ['rose 2', '#d62fae', 'transparent-metal'],          ['vert 1', '#93b02a', 'transparent-metal'],   ['vert 2', '#2f7f3a', 'transparent'],
  ['violet 1', '#8a6c86', 'transparent-metal'],  ['violet 2', '#7c55bd', 'metallise'],          ['violet 3', '#b07892', 'transparent-metal-fort'], ['violet 4', '#722a66', 'opaque'],
  ['blanc', '#eef2ec', 'opaque'],                ['noir', '#0a0c10', 'opaque'],
  ['argent 1', '#cfd0ca', 'metallique'],         ['argent 2', '#8c8d8a', 'metallique'],         ['doré', '#d9ad48', 'metallique'],
  // ajoutées à la fin : les références d'exemple #PR-ex01… suivent l'ordre de cette liste, il ne doit pas bouger
  ['vert 3', '#a8c62a', 'opaque'],               ['bleu 5', '#6b9196', 'metallique'],
];
/* Noms montrés à la cliente quand la fiche matériau porte encore l'ancien nom */
const NOMS_CLIENT = { 'vert anis opaque': 'Vert 3', 'vert anis': 'Vert 3', 'bleu canard metallise': 'Bleu 5', 'bleu metallise': 'Bleu 5', 'peche 1': 'Pêche 1', 'peche 2': 'Pêche 2', 'dore': 'Doré' };
export const nomClientPerle = n => NOMS_CLIENT[norm(n)] || n;
/* Photo où seule une partie est utilisable (écriture du paquet) : cadrage de la pastille, sans toucher à la photo */
export const CADRAGE_PASTILLE = { 'bleu 5': '50% 26% / 300%' };
export const cadragePastille = c => CADRAGE_PASTILLE[norm(c?.nom)] || null;
/* Perles heishi des yeux : pâte mate ; teintes relevées sur la perle elle-même (la photo montre surtout la table en bois) */
function perleOeil(c) {
  const n = norm(c.nom), base = { ...c, swatch: null, hex: c.hex || c.hexNom || couleurParNom(c.nom), hexManuel: true, teinteFixe: true };
  if (!c.double) return base;
  return { ...base, hex: TEINTES_HEISHI.find(([re]) => re.test(n))?.[1] || base.hex, finition: 'mat', ...(/blanc/.test(n) ? { miniBlanche: true } : {}) };
}
/* Perle de culture d'eau douce : rose nacré par défaut (relevé sur la perle), autre teinte seulement si son nom le dit */
function perleCulture(c) {
  const hex = '#d9b0a6';                                   // la perle de culture de l'atelier est toujours rose
  return { ...c, hex, finition: 'nacre', swatch: null, texture: null, hexManuel: true, teinteFixe: true };
}
const TEINTES_HEISHI = [[/marron|brun/, '#74505a'], [/bleu|turquoise/, '#55c4ea'], [/vert|olive/, '#8fbb55'], [/blanc/, '#f4f2ec']];
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const PLANCHE = new Map(PLANCHE_ROCAILLES.map(([n, hex, finition], i) => [norm(n), { hex, finition, ordre: i }]));
/* Ordre des pastilles : chaque famille de couleur dans l'ordre de ta planche, numéros croissants (un « vert 3 » ajouté
   se range après le vert 2 et avant le violet 1) ; puis les familles inconnues ; puis les métaux (argent, doré, bronze…) ;
   et à la toute fin le blanc et le noir, ensemble. */
const FAMILLES_COULEUR = [...new Set(PLANCHE_ROCAILLES.map(([n]) => norm(n).replace(/\s*\d+$/, '')))]
  .filter(f => !/^(argent|dore|or|bronze|cuivre|blanc|noir)$/.test(f));
const FAMILLES_METAL = ['argent', 'dore', 'bronze', 'cuivre', 'hematite', 'gris metal'];
export function ordreCouleur(nom) {
  const k = norm(nom), fam = k.replace(/\s*\d+$/, ''), num = +(k.match(/(\d+)$/)?.[1] || 0);
  let rang = FAMILLES_COULEUR.indexOf(fam);
  if (rang < 0) rang = FAMILLES_COULEUR.findIndex(f => fam.startsWith(f + ' ') || fam === f);
  if (rang < 0) rang = FAMILLES_METAL.some(m => fam.startsWith(m)) ? 80 + FAMILLES_METAL.findIndex(m => fam.startsWith(m))
    : fam.startsWith('blanc') ? 95 : fam.startsWith('noir') ? 96 : 60;
  return rang * 1000 + num;
}
// « marron 1 » = « marron », « argent » = « argent 1 »… : un numéro en trop ou en moins ne fait plus perdre la teinte de la planche
export function plancheDe(nom, rocaille = true) {
  const k = norm(nom);
  if (!rocaille) return PLANCHE.get(k) || null;            // autres perles (heishi…) : seulement le nom exact
  return PLANCHE.get(k) || PLANCHE.get(k.replace(/\s*0?1$/, '')) || PLANCHE.get(k + ' 1') || PLANCHE.get(k.replace(/^brun\b/, 'marron')) || null;
}
export const COULEURS_PAR_NOM = {
  ...Object.fromEntries(PLANCHE_ROCAILLES.map(([n, hex]) => [norm(n), hex])),
  'rouge': '#c0392b', 'orange': '#e2470e', 'jaune': '#f1c40f', 'peche': '#ff9a7a', 'bleu': '#1f86a8', 'rose': '#e91e8c',
  'vert': '#27ae60', 'violet': '#8e44ad', 'argent': '#cfd0cc', 'dore': '#c9973a', 'or': '#c9973a', 'gris': '#808080',
  'olive': '#7d8232', 'vert olive': '#7d8232', 'turquoise': '#16a6a0', 'beige': '#e8d5b7', 'bronze': '#8a6a3a',
};
export function couleurParNom(nom) {
  const l = norm(nom);
  if (COULEURS_PAR_NOM[l]) return COULEURS_PAR_NOM[l];
  const cles = Object.keys(COULEURS_PAR_NOM).sort((a, b) => b.length - a.length);
  for (const k of cles) if (l.includes(k)) return COULEURS_PAR_NOM[k];
  let h = 0; for (let i = 0; i < l.length; i++) h = l.charCodeAt(i) + ((h << 5) - h);
  return '#' + new THREE.Color().setHSL((Math.abs(h) % 360) / 360, 0.55, 0.55).getHexString();
}
export function devinerFinition(texte) {
  const t = String(texte || '').toLowerCase();
  if (/intérieur argent|silver.?lined/.test(t)) return 'argente';
  if (/argent|silver|galva|métal|metal|chrom|doré|\bor\b|bronze|cuivr/.test(t)) return 'metallique';
  if (/iris|\bab\b|aurore/.test(t)) return 'irise';
  if (/transp|cristal|crystal/.test(t)) return 'transparent';
  if (/\bmat\b|matte|givr/.test(t)) return 'mat';
  if (/nacr|ceylan/.test(t)) return 'nacre';
  return 'opaque';
}

/* Catalogue d'exemple au format de ta base (refs #PR… provisoires).
   Sur le site, il est remplacé par la table materiaux ; les zones retrouvent
   leur couleur par le nom de variante (bleu 2, bleu 3, argent 1…). */
export const CATALOGUE_DEMO = [
  ...PLANCHE_ROCAILLES.map(([nom, hex, finition], i) => ({ ref: '#PR-ex' + String(i + 1).padStart(2, '0'), nom, hex, finition })),
  { ref: '#PV-ex01', nom: 'plate noir',   hex: '#0d0e10', finition: 'opaque', categorie: 'Perles verre' },
  { ref: '#PV-ex03', nom: 'plate blanche', hex: '#f4f2ec', finition: 'opaque', categorie: 'Perles verre' },
  // petite perle plate blanche posée entre une perle heishi et la rocaille (œil « double perle plate »)
  { ref: '#PV-ex04', nom: 'plate blanche 4 mm', hex: '#f4f2ec', finition: 'opaque', categorie: 'Perles verre', perle: 'plate-4' },
  // perles heishi (plates colorées) : refs à créer ; double = la petite blanche s'ajoute automatiquement
  { ref: '#PH-ex01', nom: 'heishi marron', hex: '#74505a', finition: 'mat', categorie: 'Perles heishi', perle: 'plate-6', double: true },
  { ref: '#PH-ex02', nom: 'heishi bleu',   hex: '#55c4ea', finition: 'mat', categorie: 'Perles heishi', perle: 'plate-6', double: true },
  { ref: '#PH-ex03', nom: 'heishi vert',   hex: '#8fbb55', finition: 'mat', categorie: 'Perles heishi', perle: 'plate-6', double: true },
  // perles étoile relevées sur tes photos (refs #PE à confirmer)
  // les 3 perles étoile du listing ; la métal pétrole a des reflets rose doré qui changent selon l'angle
  { ref: '#PE-ex01', nom: 'étoile nacre',        hex: '#ece7da', finition: 'nacre',    categorie: 'Perles étoile', perle: 'etoile-nacre-6' },
  { ref: '#PE-ex02', nom: 'étoile métal argent', hex: '#6e6c6e', finition: 'hematite', categorie: 'Perles étoile', perle: 'etoile-8' },
  { ref: '#PE-ex03', nom: 'étoile métal pétrole', hex: '#d9a088', finition: 'petrole', categorie: 'Perles étoile', perle: 'etoile-8' },
  { ref: '#PL-ex01', nom: 'lettres blanches', hex: '#f6f4ee', finition: 'opaque', categorie: 'Perles lettre', perle: 'lettre-7' },
  { ref: '#PM-ex01', nom: 'ronde argentée 4 mm', hex: '#d6d8dd', finition: 'metallique', categorie: 'Perles métal', perle: 'ronde-4' },
  { ref: '#PM-ex02', nom: 'ronde argentée 3 mm', hex: '#d6d8dd', finition: 'metallique', categorie: 'Perles métal', perle: 'ronde-3' },
].map(c => ({ categorie: 'Perles de rocailles', ...c }));

/* Perles de culture d'exemple (refs #PC à créer, sous-catégorie « Perles de culture ») */
export const CULTURE_DEMO = [
  { ref: '#PC-ex01', nom: 'perle de culture rose', hex: '#d9b0a6', finition: 'nacre', categorie: 'Perles de culture', perle: 'culture-8' },
];
CATALOGUE_DEMO.push(...CULTURE_DEMO);

/* Motifs argile d'exemple (refs #AG provisoires, à créer dans materiaux avec sc « Argile ») */
export const ARGILE_DEMO = [
  { ref: '#AG-ex01', nom: 'citron', hex: MOTIFS_ARGILE.citron.hex, finition: 'argile', motif: 'citron', categorie: 'Breloques argile', perle: 'argile-30' },
  { ref: '#AG-ex02', nom: 'tomate', hex: MOTIFS_ARGILE.tomate.hex, finition: 'argile', motif: 'tomate', categorie: 'Breloques argile', perle: 'argile-30' },
  { ref: '#AG-ex03', nom: 'myrtille', hex: MOTIFS_ARGILE.myrtille.hex, finition: 'argile', motif: 'myrtille', categorie: 'Breloques argile', perle: 'argile-30' },
];
CATALOGUE_DEMO.push(...ARGILE_DEMO);
/* Motifs argile : tes fiches bijoux « argile citron », « argile tomate »… deviennent les choix du client
   (ref = ref du bijou, donc la note atelier et la production pointent sur la bonne fiche).
   Sans fiche argile dans la base : motifs d'exemple. */
/* perles réellement enfilées, comptées à la main par Alexie : le dessin 3D peut en montrer moins (départ de la queue, bouts des arêtes…).
   C'est ce compte qui sort du stock. perso : comptes corrigés dans l'app { <modèle>: { <zone>: nombre } } */
const COMPTES_ATELIER = {
  poisson: { bouche: 2, dos: 50, queue: 33, ventre: 50, pupille: 2 }, arete: { bouche: 2, dos: 24, queue: 2, ventre: 18, arete: 43, pupille: 2 },
  'grand-poisson': { bouche: 2, tete: 52, dos: 62, ventre: 100, queue: 77, pupille: 2 }, 'grand-arete': { bouche: 2, tete: 52, dos: 30, ventre: 54, queue: 24, arete: 45, pupille: 2 } };
export function comptesPerles(m, perso = null) {
  const g = (m?.groupes || []).filter(x => x.technique === 'poisson' || x.technique === 'arete'); if (!g.length) return null;
  const nb = {}; for (const x of m.groupes) for (const p of x.perles || []) if (p.z && !p.k) nb[p.z] = (nb[p.z] || 0) + 1;
  const n = norm([m.nom, m.slug].join(' ')), sorte = g.some(x => x.technique === 'arete') ? 'arete' : 'poisson', C = /nouveau/.test(n) ? null : /grand/.test(n) ? COMPTES_ATELIER['grand-' + sorte] : ['poisson-sardine', 'arete'].includes(m.slug) ? COMPTES_ATELIER[sorte] : null;
  const out = {}; for (const z of m.zones || []) if (nb[z.id]) { const k = C && (C[norm(z.id)] ?? C[norm(z.nom)]), q0 = perso?.[m.slug]?.[z.id], q = sorte === 'poisson' && z.id === 'queue' && +q0 <= 2 ? null : q0; out[z.id] = { n: q != null && +q >= 0 ? +q : k ?? nb[z.id], trois: nb[z.id], main: q != null || k != null }; }
  return out;
}
export function catalogueArgileDepuisBijoux(bijoux = []) {
  const vus = new Set();                                   // une seule entrée par motif
  // une fiche vendue peut aussi servir de pièce dans un bundle (marquée « composition ») : son prix la distingue
  const vendue = b => !b.is_mat || +b.pv > 0 || +bijoux.find(x => x.id === b.parent_id)?.pv > 0;
  const famille = b => !motifArgile([b.nom, b.variante].join(' ')) && bijoux.some(x => x.parent_id === b.id);      // fiche « catégorie » : ce sont ses variantes qui sont des motifs
  return bijoux.filter(b => /argile/i.test([b.nom, b.variante].join(' ')) && vendue(b) && !famille(b)).sort((a, b) => a.is_mat - b.is_mat)
    .filter(b => { const k = motifArgile([b.nom, b.variante].join(' ')) || norm(b.variante || b.nom); return !vus.has(k) && vus.add(k); })
    .map(b => {
    const texte = [b.nom, b.variante].filter(Boolean).join(' '), motif = motifArgile(texte);
    const nom = motif || String(b.variante || b.nom).replace(/breloque|argile/gi, '').trim() || texte;
    return { ref: b.ref, bij_id: b.id, nom, hex: (motif && MOTIFS_ARGILE[motif].hex) || couleurParNom(nom), finition: 'argile', motif,
      perle: 'argile-30', categorie: 'Breloques argile', bijou: true, pv: b.pv, enStock: true, ordre: 1e6 };
  });
}
/* Formes chainmail : la fiche bijou (composition) dont le nom contient la forme (« croix »…)
   devient un choix ; chaque forme a son générateur d'anneaux. Ajoute ici les prochaines formes. */
// gen() : la chaîne entière (NB_MOTIFS) ; gen('detail') : le motif de la vue détail ; gen(nombre en mm) : longueur
const motifsOuLongueur = (f, L) => L == null ? { nombre: NB_MOTIFS[f] } : L === 'detail' ? { nombre: MOTIF_DETAIL[f] } : { longueur: L };
export const FORMES_CHAINMAIL = {
  croix: { nom: 'Croix', gen: () => CROIX_DEGAGEE || genCroixByzantine() },
  // chaînes de sac (motif d'anneaux sur ~20 cm à l'écran ; la longueur réelle est celle de ta fiche)
  'chaine-intercalaire': { nom: 'double byzantine intercalaire', chaine: true, gen: L => genChaineByzantine({ motif: 'intercalaire', ...motifsOuLongueur('chaine-intercalaire', L) }) },
  'chaine-fleur': { nom: 'double byzantine fleur', chaine: true, gen: L => genChaineByzantine({ motif: 'fleur', ...motifsOuLongueur('chaine-fleur', L) }) },
  'chaine-8': { nom: 'double byzantine 8 mm', chaine: true, gen: L => genChaineByzantine({ motif: 'continu', ...motifsOuLongueur('chaine-8', L) }) },
  'chaine-10': { nom: 'double byzantine 10 mm', chaine: true, gen: L => genChaineByzantine({ motif: 'continu', anneau: ANNEAU_10, connecteur: 2, ...motifsOuLongueur('chaine-10', L) }) },
  // mini chaînes (breloque chainmail) : 3 ou 4 nœuds 4×4, pendues à un fermoir, pampille 4 mm en bas
  'mini-fleur-4': { nom: 'Byzantine fleur', mini: true, pampille: 'ronde-4', pampilleK: ['#PM-ex01', 'ronde argentée 4 mm'], gen: () => genMiniChaine('fleur', 4) },
  'mini-intercalaire-4': { nom: 'Byzantine alternative', mini: true, pampille: 'ronde-4', pampilleK: ['#PM-ex01', 'ronde argentée 4 mm'], gen: () => genMiniChaine('intercalaire', 4) },
};
/* produits qui contiennent une forme sans être cette forme (boucles d'oreilles, sac, bracelet…) : jamais reliés à un visuel d'après leur nom */
export const autreProduit = texte => /boucles?\b|oreille|\bbo\b|\bsacs?\b(?! ?a ?main)|bracelet|bague|porte.?cl|pendentif|broche/.test(norm(texte)) && !/chaine de sac|chaine pour sac|chaine sac/.test(norm(texte));
/* fiche bijou « chaîne … byzantine … » → son motif */
export function formeChaine(texte) {
  const t = norm(texte); if (/croix/.test(t) || /\bmini/.test(t) || !(/chaine/.test(t) || /byzantin/.test(t)) || (autreProduit(t) && !/\bsacs?\b/.test(t))) return null;   // « … sac » reste une chaîne de sac   // « chaîne … » ou « … byzantine … » (catégorie chainmail)
  if (/fleur/.test(t)) return 'chaine-fleur';
  if (/intercal|altern/.test(t)) return 'chaine-intercalaire';
  if (/\b10\s*mm|\b10\b|chunky/.test(t)) return 'chaine-10';
  if (/byzant/.test(t)) return 'chaine-8';
  return null;
}
/* Noms montrés au client (collection « Double byzantine ») ; ce qui est entre parenthèses dans tes appellations reste chez toi */
export const NOMS_CHAINE = { 'chaine-8': 'Double byzantine', 'chaine-10': 'Chunky byzantine', 'chaine-fleur': 'Byzantine fleur', 'chaine-intercalaire': 'Byzantine alternative' };
export const COLLECTION_CHAINE = 'Double byzantine';
export const nomSansParentheses = t => String(t || '').replace(/\s*\([^)]*\)/g, '').replace(/\s{2,}/g, ' ').trim();
export const CHAINE_DEMO = [
  { ref: '#CH-ex01', nom: 'double byzantine intercalaire', forme: 'chaine-intercalaire' },
  { ref: '#CH-ex02', nom: 'double byzantine fleur', forme: 'chaine-fleur' },
  { ref: '#CH-ex03', nom: 'double byzantine 8 mm', forme: 'chaine-8' },
  { ref: '#CH-ex04', nom: 'double byzantine 10 mm', forme: 'chaine-10' },
].map(c => ({ ...c, nom: NOMS_CHAINE[c.forme] || c.nom, hex: '#b4b6ba', finition: 'chainmail', categorie: 'Chaînes de sac' }));
export function catalogueChaineDepuisBijoux(bijoux = []) {
  // chaque fiche (et chaque variante) = un choix de chaîne ; le motif 3D vient de son nom (le parent complète la variante)
  const parId = new Map(bijoux.map(b => [b.id, b]));
  // une fiche reliée à une chaîne d'origine (chaine-8, -10, fleur, intercalaire) ou à une composition ; le visuel d'origine d'une chaîne reconnue par son nom passe avant une composition
  const lie = Object.fromEntries(Object.keys(FORMES_CHAINMAIL).filter(f => FORMES_CHAINMAIL[f].chaine && lienForme(f)).sort((a, b) => (FORMES_CHAINMAIL[a].compo ? 0 : 1) - (FORMES_CHAINMAIL[b].compo ? 0 : 1)).map(f => [lienForme(f), f]));
  // seulement tes fiches chaîne de sac (les mêmes que l'app : Conception 3D › ⛓ Chaînes de sac) : produits, nom « chaîne / byzantine », sans mini ni croix,
  // pas les variantes collier / choker ; une composition reliée change seulement le visuel, elle n'ajoute pas de chaîne
  const estCh = x => { const t = norm([x?.nom, x?.variante, x?.collection].join(' ')); return !!x && !/croix/.test(t) && !/\bmini/.test(t) && (/chaine/.test(t) || /byzantin/.test(t)); };
  return bijoux.filter(b => !b.is_mat && (estCh(b) || estCh(parId.get(b.parent_id))) && !/collier|choker|chocker|ras du cou/.test(norm([b.nom, b.variante, b.collection].join(' '))))
    .map(b => { const par = b.parent_id && parId.get(b.parent_id);
      const nomF = formeChaine([b.nom, b.variante].join(' ')) || (par && formeChaine([par.nom, par.variante, b.variante].join(' ')));
      const f = (lie[b.ref] && !(FORMES_CHAINMAIL[lie[b.ref]]?.compo && nomF) ? lie[b.ref] : null) || nomF || lie[b.ref];
      return f ? { b, f, pv: b.pv ?? par?.pv } : null; }).filter(Boolean)
    .map(({ b, f, pv }) => ({ ref: b.ref, bij_id: b.id, nom: NOMS_CHAINE[f] || nomSansParentheses([b.nom, b.variante].filter(Boolean).join(' · ')) || FORMES_CHAINMAIL[f].nom,
      nomFiche: [b.nom, b.variante].filter(Boolean).join(' · '),
      hex: '#b4b6ba', finition: 'chainmail', forme: f, categorie: 'Chaînes de sac', bijou: true, pv, enStock: true, ordre: 1e6 + 2 }));
}
export const formeMini = texte => { const t = norm(texte); if (!/\bmini/.test(t) || /\b3\b|\btrois|croix/.test(t) || autreProduit(t)) return null;   // mini chaîne : 4 nœuds (les fiches « 3 nœuds » sont ignorées)
  const m = /fleur/.test(t) ? 'fleur' : /intercal|altern/.test(t) ? 'intercalaire' : null; return m ? 'mini-' + m + '-4' : null; };
export const formeChainmail = texte => autreProduit(texte) ? null : formeMini(texte) || (t => Object.keys(FORMES_CHAINMAIL).filter(k => !FORMES_CHAINMAIL[k].mini && !FORMES_CHAINMAIL[k].chaine).find(k => t.includes(k)) || null)(norm(texte));
export const MINI_DEMO = [
  { ref: '#MC-ex02', forme: 'mini-fleur-4' }, { ref: '#MC-ex04', forme: 'mini-intercalaire-4' },
].map(c => ({ ...c, nom: FORMES_CHAINMAIL[c.forme].nom, hex: '#b4b6ba', finition: 'chainmail', categorie: 'Breloques chainmail', famille: 'Mini chain' }));
export const CHAINMAIL_DEMO = [
  { ref: '#CM-ex01', nom: 'Croix', hex: '#b4b6ba', finition: 'chainmail', forme: 'croix', categorie: 'Breloques chainmail', famille: 'Formes' },
];
/* Liens explicites produit ↔ forme 3D (🔗 Références › Produits) : « forme:croix » → ref de la fiche bijou */
let LIENS_FORMES = {};
export function definirLiensFormes(liens = {}) { LIENS_FORMES = Object.fromEntries(Object.entries(liens || {}).filter(([k]) => /^(forme|modele):/.test(k))); }
export const lienForme = f => LIENS_FORMES['forme:' + f] || null;
export const lienModele = slug => LIENS_FORMES['modele:' + slug] || null;
/* forme 3D reliée à une fiche dans 🔗 Références (ou par 💾 dans Composer) */
export const formeLiee = ref => { if (!ref) return null; const k = Object.keys(LIENS_FORMES).find(k => k.startsWith('forme:') && LIENS_FORMES[k] === ref); return k ? k.slice(6) : null; };
/* breloque lettre : une fiche par nombre de mots (« modele:<slug>:1 », « modele:<slug>:2 » dans 🔗 Références) */
export const lienModeleMode = (slug, mode) => LIENS_FORMES['modele:' + slug + ':' + mode] || null;
/* fiche(s) reliée(s) dans 🔗 Références : elles passent avant la recherche par nom */
export function appliquerLienModele(m) {
  const l = lienModele(m.slug), l1 = lienModeleMode(m.slug, 1), l2 = lienModeleMode(m.slug, 2);
  if (!l && !l1 && !l2) return m;
  return { ...m, ...(l ? { bij_ref: l, bijLie: l } : {}), ...(l1 || l2 ? { bijRefParMode: { 1: l1 || l || null, 2: l2 || l || null } } : {}) };
}
export function catalogueChainmailDepuisBijoux(bijoux = []) {
  // une seule entrée par forme : la fiche reliée dans 🔗 Références, sinon la fiche produit « breloque … » plutôt qu'une
  // composition utilisée comme pièce (« croix pampille ») — la composition reste reconnue dans les lots
  const parForme = new Map();
  const parId = new Map(bijoux.map(b => [b.id, b]));
  const score = b => { const t = norm([b.nom, b.variante].join(' ')); return (/breloque/.test(t) ? 4 : 0) + (/pampille/.test(t) ? -3 : 0) + (b.parent_id ? -1 : 0) + (b.is_mat ? 0 : 1); };
  for (const b of bijoux) {
    const par = b.parent_id && parId.get(b.parent_id);
    const forme = formeChainmail([b.nom, b.variante].join(' ')) || (par && formeMini([par.nom, par.variante, b.variante].join(' ')));
    if (!forme) continue;
    const deja = parForme.get(forme);
    if (!deja || score(b) > score(deja.b)) parForme.set(forme, { b, forme });
  }
  // formes proposées pour la breloque chainmail : la croix, les mini chains, et tes compositions « breloque » (motifs chainmail pampille) ;
  // jamais les chaînes de sac ni les boucles d'oreilles
  const proposable = f => { const F = FORMES_CHAINMAIL[f]; return !!F && !F.chaine && (F.compo ? F.usage === 'breloque' : true); };
  for (const f of [...parForme.keys()]) if (!proposable(f)) parForme.delete(f);
  for (const f of Object.keys(FORMES_CHAINMAIL)) { const r = lienForme(f), b = r && bijoux.find(x => x.ref === r); if (b && proposable(f)) parForme.set(f, { b, forme: f }); }
  // une fiche = une seule forme (ta composition passe avant la forme d'origine), et pas deux fois le même nom
  const vus = new Map();
  for (const [f, x] of [...parForme].sort((a, b) => (FORMES_CHAINMAIL[b[0]].compo ? 1 : 0) - (FORMES_CHAINMAIL[a[0]].compo ? 1 : 0))) {
    const k = x.b.id, n = norm(FORMES_CHAINMAIL[f].nom); if (vus.has(k) || vus.has('n:' + n)) { parForme.delete(f); continue; } vus.set(k, 1); vus.set('n:' + n, 1); }
  // « Mini chain » : les mini chaînes (intercalaire, fleur, mini fleur…) ; « Formes » : croix pampille, pampille mini fleur… (une « pampille mini fleur » n'est pas une mini chain)
  const famille = f => { const F = FORMES_CHAINMAIL[f]; return (F.compo ? /mini ?cha/.test(norm(F.nom)) : F.mini) ? 'Mini chain' : 'Formes'; };
  // tes compositions remplacent les formes d'origine : une composition avec une croix → plus de « Croix » seule ; une mini chain fleur / intercalaire → plus celle d'origine
  const cps = [...parForme.keys()].filter(f => FORMES_CHAINMAIL[f].compo).map(f => ({ f, n: norm(FORMES_CHAINMAIL[f].nom), c: COMPOS[f.slice(6)] }));
  if (cps.some(x => /croix/.test(x.n) || (x.c?.motif || []).some(e => e?.f === 'croix'))) parForme.delete('croix');
  if (cps.some(x => /mini ?cha/.test(x.n) && /fleur/.test(x.n) && !/mini fleur/.test(x.n.replace(/mini ?cha\w*/, '')))) parForme.delete('mini-fleur-4');
  if (cps.some(x => /mini ?cha/.test(x.n) && /intercal|altern/.test(x.n))) parForme.delete('mini-intercalaire-4');
  return [...parForme.values()].map(({ b, forme }) => ({
    ref: b.ref, bij_id: b.id, nom: FORMES_CHAINMAIL[forme].nom, hex: '#b4b6ba', finition: 'chainmail', forme,
    categorie: 'Breloques chainmail', famille: famille(forme), bijou: true, pv: b.pv ?? (b.parent_id && parId.get(b.parent_id)?.pv), enStock: true, ordre: 1e6 + 1 }));
}
export function completerCatalogue(catalogue, bijoux = []) {
  let base = catalogue.filter(c => !['argile', 'chainmail'].includes(c.finition) || !/-ex\d/.test(c.ref));
  const argile = catalogueArgileDepuisBijoux(bijoux), maille = catalogueChainmailDepuisBijoux(bijoux);
  // motifs de tes fiches bijoux argile, + les motifs d'exemple qui n'ont pas encore de fiche (ex. myrtille)
  if (argile.length) base = [...base.filter(c => c.finition !== 'argile'), ...argile,
    ...ARGILE_DEMO.filter(d => !argile.some(a => a.motif === d.motif) && !base.some(c => c.finition === 'argile' && c.motif === d.motif && !/-ex\d/.test(c.ref)))];
  else if (!base.some(c => c.finition === 'argile')) base = [...base, ...ARGILE_DEMO];
  if (maille.length) base = [...base.filter(c => c.finition !== 'chainmail'), ...maille.filter(c => !FORMES_CHAINMAIL[c.forme]?.mini).length ? [] : CHAINMAIL_DEMO, ...maille];
  else if (!base.some(c => c.finition === 'chainmail')) base = [...base, ...CHAINMAIL_DEMO];
  if (!base.some(c => FORMES_CHAINMAIL[c.forme]?.mini)) base = [...base, ...MINI_DEMO];            // mini chaînes d'exemple tant que tu n'as pas de fiche « mini chaîne … »
  // chaînes de sac : tes fiches « chaîne … byzantine … », sinon les motifs d'exemple
  { const ch = catalogueChaineDepuisBijoux(bijoux); base = [...base.filter(c => c.categorie !== 'Chaînes de sac'), ...(ch.length ? ch : CHAINE_DEMO)]; }
  if (!base.some(c => /culture/i.test(c.categorie || ''))) base = [...base, ...CULTURE_DEMO];
  if (!base.some(c => c.double && !c.miniBlanche)) base = [...base, ...CATALOGUE_DEMO.filter(c => c.double)];             // heishi d'exemple
  // perles plates noire et blanche des yeux : toujours proposées (exemples tant que ta base n'en a pas sous un nom « plat… noir/blanc »)
  const plate = (c, coul) => /\bplat/.test(texteCatalogue(c)) && new RegExp(coul).test(norm(c.nom)) && c.perle !== 'plate-4' && !c.double;
  if (!base.some(c => plate(c, 'noir'))) base = [...base, ...CATALOGUE_DEMO.filter(c => c.ref === '#PV-ex01')];
  if (!base.some(c => plate(c, 'blanc'))) base = [...base, ...CATALOGUE_DEMO.filter(c => c.ref === '#PV-ex03')];
  if (!base.some(c => /plate/.test(norm(c.nom)) && /blanc/.test(norm(c.nom)) && c.perle === 'plate-4'))
    base = [...base, ...CATALOGUE_DEMO.filter(c => c.ref === '#PV-ex04')];                             // petite blanche de l'œil double
  return base;
}

/* Pastille d'une forme chainmail : les anneaux vus de face, en acier */
const cacheApercuMaille = new Map();
export function apercuChainmail(forme) {
  if (cacheApercuMaille.has(forme)) return cacheApercuMaille.get(forme);
  if (typeof document === 'undefined') return null;
  const F = FORMES_CHAINMAIL[forme] || FORMES_CHAINMAIL.croix;
  const url = dessinerMaille(F.chaine ? F.gen(45) : F.gen());   // chaîne : un tronçon du motif
  cacheApercuMaille.set(forme, url);
  return url;
}
export function dessinerMaille(A) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(54, 50, 6, 64, 64, 70); g.addColorStop(0, '#fbf6ee'); g.addColorStop(1, '#e8dccb');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  let y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const a of A) { y0 = Math.min(y0, a.p[1] - a.R - a.e); y1 = Math.max(y1, a.p[1] + a.R + a.e); z0 = Math.min(z0, a.p[2] - a.R - a.e); z1 = Math.max(z1, a.p[2] + a.R + a.e); }
  const k = 112 / Math.max(y1 - y0, z1 - z0), cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  const traits = [];
  for (const a of A) {                                   // contour de chaque anneau projeté (vue de face, axe X vers soi)
    if (a.perle) { traits.push({ d: 2 * a.p[0], perle: a }); continue; }
    const n = new THREE.Vector3().fromArray(a.n).normalize();
    const u = new THREE.Vector3().crossVectors(n, Math.abs(n.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).normalize();
    const v = new THREE.Vector3().crossVectors(n, u);
    for (let i = 0; i < 48; i++) {
      const t0 = i / 48 * Math.PI * 2, t1 = (i + 1) / 48 * Math.PI * 2;
      const P = t => new THREE.Vector3().fromArray(a.p).addScaledVector(u, a.R * Math.cos(t)).addScaledVector(v, a.R * Math.sin(t));
      const p0 = P(t0), p1 = P(t1);
      traits.push({ d: p0.x + p1.x, p0, p1, e: a.e });
    }
  }
  traits.sort((a, b) => a.d - b.d);
  x.lineCap = 'round';
  for (const t of traits) {
    if (t.perle) { const p = t.perle, X = 64 + (p.p[1] - cy) * k, Y = 64 + (p.p[2] - cz) * k, rx = (p.perle === 'culture-8' ? 3.5 : p.R) * k, g2 = x.createRadialGradient(X - rx * .3, Y - rx * .4, 1, X, Y, p.R * k); const c = p.perle === 'culture-8' ? ['#fbeee8', '#cfa398'] : ['#f4f4f6', '#9a9ca2']; g2.addColorStop(0, c[0]); g2.addColorStop(1, c[1]); x.fillStyle = g2; x.beginPath(); x.ellipse(X, Y, rx, p.R * k, 0, 0, 7); x.fill(); continue; }
    const l = Math.max(0, Math.min(1, 0.5 + t.d / 8));
    x.strokeStyle = `rgb(${Math.round(95 + 120 * l)},${Math.round(98 + 120 * l)},${Math.round(104 + 120 * l)})`;
    x.lineWidth = t.e * 2 * k;
    x.beginPath();
    x.moveTo(64 + (t.p0.y - cy) * k, 64 + (t.p0.z - cz) * k); x.lineTo(64 + (t.p1.y - cy) * k, 64 + (t.p1.z - cz) * k); x.stroke();
  }
  return cv.toDataURL('image/png');
}

/* --------------------------------------------------------------------------
   Fiche bijou d'une breloque (prix + ref pour la note atelier et la production)
   modele.bijZone   : la zone dont le choix EST la fiche bijou (argile : citron, tomate)
   modele.bijParMode: lettres { 1: 'texte cherché', 2: '…' } (fiches « 1 mot » / « 2 mots »)
   modele.bij_ref   : ref exacte (#BIJ-001), sinon modele.bijNom : texte cherché (« croix »)
   Le prix vient du pv de la fiche ; sans pv, du prix du modèle.
   -------------------------------------------------------------------------- */
/* --------------------------------------------------------------------------
   LECTURE PUBLIQUE PAR LE CATALOGUE
   Les tables ne sont plus lisibles avec la clé publique. Le configurateur reçoit d'un coup, de la fonction
   Supabase (action « catalogue »), seulement ce qu'il affiche ; ce client répond à ses lectures habituelles
   (from().select().eq().in().or().order().maybeSingle()) à partir de ce catalogue.
   Le reste (rpc, enregistrements, tables absentes du catalogue) passe au vrai client.
   Si la fonction ne répond pas (pas encore redéployée), les lectures vont directement aux tables comme avant.
   -------------------------------------------------------------------------- */
export function clientCatalogue(sbVrai, urlFonction, cle) {
  let promesse = null;
  const charger = () => promesse || (promesse = fetch(urlFonction, { method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cle, Authorization: 'Bearer ' + cle }, body: JSON.stringify({ action: 'catalogue' }) })
    .then(r => r.ok ? r.json() : null).then(d => d?.tables || null).catch(() => null));
  const motif = v => new RegExp('^' + String(v).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i');
  const testeur = (col, op, val) => {
    if (op === 'ilike' || op === 'like') { const re = motif(val); return r => re.test(String(r[col] ?? '')); }
    if (op === 'eq') return r => String(r[col]) === String(val);
    if (op === 'in') { const l = String(val).replace(/^\(|\)$/g, '').split(','); return r => l.includes(String(r[col])); }
    return () => true;
  };
  function requete(table) {
    const ops = [];
    const q = {};
    for (const m of ['select', 'eq', 'in', 'or', 'order', 'limit', 'maybeSingle', 'single', 'ilike', 'neq'])
      q[m] = (...a) => { ops.push([m, a]); return q; };
    for (const m of ['insert', 'update', 'upsert', 'delete']) q[m] = (...a) => sbVrai.from(table)[m](...a);   // écriture : vrai client
    const rejouer = () => ops.reduce((x, [m, a]) => x[m](...a), sbVrai.from(table));
    q.then = (ok, non) => charger().then(tables => {
      if (!tables || !Array.isArray(tables[table])) return rejouer();
      let rows = tables[table].slice(), un = null, cols = null;
      for (const [m, a] of ops) {
        if (m === 'select') cols = String(a[0] || '*').trim();
        else if (m === 'eq') rows = rows.filter(testeur(a[0], 'eq', a[1]));
        else if (m === 'neq') rows = rows.filter(r => String(r[a[0]]) !== String(a[1]));
        else if (m === 'ilike') rows = rows.filter(testeur(a[0], 'ilike', a[1]));
        else if (m === 'in') { const l = (a[1] || []).map(String); rows = rows.filter(r => l.includes(String(r[a[0]]))); }
        else if (m === 'or') { const ts = String(a[0]).split(',').map(x => { const [c, o, ...v] = x.split('.'); return testeur(c, o, v.join('.')); }); rows = rows.filter(r => ts.some(t => t(r))); }
        else if (m === 'order') { const k = a[0], asc = a[1]?.ascending !== false; rows.sort((u, v) => (u[k] > v[k] ? 1 : u[k] < v[k] ? -1 : 0) * (asc ? 1 : -1)); }
        else if (m === 'limit') rows = rows.slice(0, a[0]);
        else if (m === 'maybeSingle' || m === 'single') un = m;
      }
      if (cols && cols !== '*') { const ks = cols.split(',').map(x => x.trim()).filter(Boolean); rows = rows.map(r => Object.fromEntries(ks.filter(k => k in r).map(k => [k, r[k]]))); }
      if (un) return { data: rows[0] ?? null, error: un === 'single' && !rows.length ? { message: 'aucune ligne' } : null };
      return { data: rows, error: null };
    }).then(ok, non);
    return q;
  }
  return { from: requete, rpc: (...a) => sbVrai.rpc(...a), auth: sbVrai.auth, storage: sbVrai.storage, functions: sbVrai.functions, catalogue: charger };
}

export async function chargerBijouxBoutique(sb) {
  // colonnes autorisées à la clé publique ; parent_id + variante_overrides (sql-variantes-configurateur.sql) pour trouver la bonne couleur
  let { data, error } = await sb.from('bijoux').select('id,ref,nom,variante,pv,is_mat,parent_id,variante_overrides');
  if (error) ({ data, error } = await sb.from('bijoux').select('id,ref,nom,variante,pv,is_mat'));
  if (error) throw error;
  return (data || []).map(b => ({ id: b.id, ref: b.ref, nom: b.nom || '', variante: b.variante || '', pv: b.pv, is_mat: !!b.is_mat,
    parent_id: b.parent_id || null, variante_overrides: lireOverrides(b.variante_overrides) }));
}
const lireOverrides = v => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = []; } } return Array.isArray(v) ? v : []; };
/* Variante de couleur d'une fiche modèle qui correspond aux couleurs choisies :
   une variante convient si chaque référence qu'elle remplace est parmi les couleurs choisies (la plus précise gagne). */
/* Compositions des fiches bijoux publiées par l'app (config « configurateur_fiches ») :
   { <id fiche>: { refs: [refs des matériaux], pieces: [{ bij_id, qty }] } } — sert à reconnaître la fiche qui correspond
   aux couleurs choisies (ex. arête tout argent = fiche « Arête » ; poisson aux couleurs sardine = « Petit poisson · Sardine »). */
export const CLE_FICHES = 'configurateur_fiches';
let FICHES_CFG = {}, REFS_COULEUR = null;
/* Offres du configurateur (app › Conception 3D › 🎁 Offres) : { rond: {active, libelle, min, prixMin, remise}, mousqueton: {active, libelle, minBundles, remise} } */
export const CLE_OFFRES = 'configurateur_offres';
export async function chargerOffres(sb) {
  const { data, error } = await sb.from('config').select('value').eq('key', CLE_OFFRES).maybeSingle();
  if (error) throw error;
  let v = data?.value; if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  return v && typeof v === 'object' ? v : null;
}
export async function chargerFichesConfig(sb) {
  const { data, error } = await sb.from('config').select('value').eq('key', CLE_FICHES).maybeSingle();
  if (error) throw error;
  let v = data?.value; if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = {}; } }
  ALTERNATIVES_CFG = Array.isArray(v?.alternatives) ? v.alternatives : [];
  return v?.fiches || {};
}
/* Alternatives : modèles d'idées créés dans le configurateur (couleurs + finitions), sans fiche bijou à part */
let ALTERNATIVES_CFG = [];
export const alternativesConfig = () => ALTERNATIVES_CFG;
// catalogue : [{ ref, categorie }] des pastilles du configurateur (la catégorie sert à ne comparer que des perles avec des perles)
export function definirFichesConfig(fiches, catalogue) { FICHES_CFG = fiches || {}; REFS_COULEUR = catalogue ? new Map(catalogue.map(c => [c.ref, c.categorie || ''])) : null; }
export const ficheCfg = id => FICHES_CFG[id] || null;
export const categorieRef = r => REFS_COULEUR?.get(r) ?? null;
// refs de couleur d'une fiche (pastilles du configurateur), éventuellement limitées à certaines catégories (celles des zones du modèle)
export const refsCouleurFiche = (id, cats = null) => (FICHES_CFG[id]?.refs || []).filter(r => (!REFS_COULEUR || REFS_COULEUR.has(r)) && (!cats || cats.has(categorieRef(r))));
// fiches de la même famille que la fiche modèle : ses variantes et les fiches du même nom (« Petit poisson sardine »)
export function famillesFiche(row, bijoux) {
  if (!row) return [];
  const k = norm(row.nom);
  return bijoux.filter(b => !(FICHES_CFG[b.id]?.pieces?.length) && (b.id === row.id || (b.parent_id && b.parent_id === row.id) || norm(b.nom) === k || norm(b.nom).startsWith(k + ' ')));
}
function ficheSelonCouleurs(row, bijoux, couleurs) {
  const choisis = new Set(Object.values(couleurs || {}).filter(Boolean));
  if (!row || !choisis.size || !Object.keys(FICHES_CFG).length) return null;
  const cats = new Set([...choisis].map(categorieRef));               // on ne compare que les catégories choisies (perles…), pas les anneaux
  let meilleur = null, score = -1;
  for (const b of famillesFiche(row, bijoux)) {
    const R = refsCouleurFiche(b.id, cats); if (!R.length) continue;
    if (!R.every(r => choisis.has(r))) continue;                      // toutes ses couleurs doivent être choisies
    const sc = R.length * 10 + (b.id === row.id ? 1 : 0);             // la plus précise ; à égalité, la fiche modèle
    if (sc > score) { meilleur = b; score = sc; }
  }
  return meilleur;
}
export function varianteSelonCouleurs(row, bijoux, couleurs = {}) {
  if (!row) return row;
  const choisis = new Set(Object.values(couleurs || {}).filter(Boolean));
  if (!choisis.size) return row;
  let meilleur = null, score = 0;
  for (const v of bijoux.filter(b => b.parent_id && b.parent_id === row.id)) {
    const ov = (v.variante_overrides || []).filter(o => o && o.ref_parent && o.ref_variante);
    if (ov.length > score && ov.every(o => choisis.has(o.ref_variante))) { meilleur = v; score = ov.length; }
  }
  return meilleur || row;
}
export function trouverBijou(bijoux, motif) {
  if (!motif) return null;
  const re = new RegExp(norm(motif));
  const ok = bijoux.filter(b => re.test(norm([b.nom, b.variante].join(' '))) && !(FICHES_CFG[b.id]?.pieces?.length));   // pas les lots / porte-clés
  // le mieux nommé d'abord : nom qui commence par le motif, puis le plus court ; une fiche modèle avant ses variantes
  const rang = b => { const x = norm(b.nom), i = x.search(re); return (b.is_mat ? 1000 : 0) + (b.parent_id ? 100 : 0) + (i === 0 ? 0 : i < 0 ? 50 : 20) + x.length / 100; };
  return ok.sort((a, b) => rang(a) - rang(b))[0] || null;
}
// « #BIJ-001 » et « BIJ-001 » : la même fiche
export const cleRefBijou = r => String(r || '').replace(/^#/, '').replace(/\s+/g, '').toUpperCase();
export function bijouBreloque(modele, { couleurs = {}, texte = null, bijoux = [] } = {}) {
  const parRef = new Map(bijoux.map(b => [b.ref, b]));
  const refSouple = r => { if (!r) return null; if (parRef.has(r)) return parRef.get(r); const n = cleRefBijou(r); return bijoux.find(b => cleRefBijou(b.ref) === n) || null; };
  const mode = texte?.mode === 2 ? 2 : 1;
  let row = null, ref = '';
  if (modele.bijZone) {
    ref = couleurs[modele.bijZone] || (modele.zones || []).find(z => z.id === modele.bijZone)?.defaut || '';
    row = parRef.get(ref) || null;
    if (!row) ref = '';                                       // motif d'exemple : pas encore de fiche
  }
  if (!row && modele.bijRefParMode?.[mode]) row = refSouple(modele.bijRefParMode[mode]);   // relié dans 🔗 Références (1 mot / 2 mots)
  if (!row && modele.bijLie) row = refSouple(modele.bijLie);
  if (!row && modele.bijParMode) row = trouverBijou(bijoux, modele.bijParMode[mode]);
  if (!row && modele.bij_ref) row = refSouple(modele.bij_ref);
  if (!row && modele.bijNom) row = trouverBijou(bijoux, modele.bijNom);
  if (!row && !modele.bijZone && !modele.bijParMode && modele.nom) row = trouverBijou(bijoux, '^' + norm(modele.nom).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));   // à défaut : la fiche du même nom
  // la fiche trouvée est un modèle : on prend sa variante de couleur qui correspond aux couleurs choisies (ex. Sardine)
  const base = row; row = ficheSelonCouleurs(row, bijoux, couleurs) || varianteSelonCouleurs(row, bijoux, couleurs);
  if (row && row !== base && (row.pv == null || row.pv === '')) row = { ...row, pv: base.pv };
  const pv = row?.pv != null && row.pv !== '' ? parseFloat(row.pv) : NaN;
  const prix = pv > 0 ? pv : (modele.prixParMode?.[mode] ?? modele.prix ?? 0);
  return { ref: row?.ref || ref || modele.bij_ref || '', id: row?.id || null, nom: row ? [row.nom, row.variante].filter(Boolean).join(' · ') : '', prix };
}

/* Fermoirs d'exemple (refs #FM provisoires) : remplacés par ceux de ta base */
export const FERMOIRS_DEMO = [
  { ref: '#FB001', nom: 'Fermoir breloque petit', type: 'mousqueton', taille: 12, metal: 'argent' },
  { ref: '#FB002', nom: 'Fermoir breloque grand', type: 'mousqueton', taille: 18, metal: 'argent' },
  // accroches de bundle (refs provisoires, tailles estimées sur ta photo)
  { ref: '#FR-ex01', nom: 'Fermoir rond grand', type: 'anneau-ressort', taille: 15, metal: 'argent' },
  { ref: '#FR-ex02', nom: 'Fermoir mini rond', type: 'anneau-ressort', taille: 11, metal: 'argent' },
  { ref: '#MP-ex01', nom: 'Mousqueton porte-clés', type: 'mousqueton-pivot', taille: 34, metal: 'argent' },
];
/* Rôle d'un fermoir : breloque (s'accroche au bijou) ou accroche de bundle (porte les breloques) */
export const estAccroche = f => f && (f.type === 'anneau-ressort' || f.type === 'mousqueton-pivot' || f.type === 'anneau' || f.type === 'manille');
/* Tailles mesurées sur tes photos quand le libellé ne donne pas les mm */
const TAILLES_CONNUES = { '#FB001': 12, '#FB002': 18 };

const tailleDefaut = (type, t) => type === 'fermoir-s' ? 14 : type === 'manille' ? 24 : type === 'creole' ? 25 : type === 'creole-charniere' ? 12 : type === 'anneau-ressort' ? (/petit|mini/.test(t) ? 11 : 15)
  : type === 'mousqueton-pivot' ? 34 : type === 'anneau' ? 25 : (/grand/.test(t) ? 18 : 12);
/* Une ligne `materiaux` de fermoir -> { ref, nom, type, taille (mm), metal } (lu dans le libellé) */
export function fermoirDepuisMateriau(l) {
  const t = [l.designation, l.variante, l.sc].filter(Boolean).join(' ').toLowerCase();
  const mm = t.match(/(\d+(?:[.,]\d+)?)\s*mm/);
  const metal = /dor|\bor\b|gold/.test(t) ? 'or' : /bronze/.test(t) ? 'bronze' : /cuivr/.test(t) ? 'cuivre' : /noir/.test(t) ? 'noir' : 'argent';
  const tn = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), td = [l.designation, l.variante].filter(Boolean).join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const bo = /creole|huggie|charniere|oreille/.test(td) && !/crochet|clou|puce|dormeuse/.test(td);   // d'après la désignation seulement : une sous-catégorie « … boucles d'oreilles » ne doit pas changer tes fermoirs de breloque
  // « boucle d'oreille créole 25 mm » = créole à tige et boule ; « boucle d'oreille 12 mm » = anneau fermé (la sous-catégorie « Tiges & Boucles » ne compte pas)
  const type = bo ? (/creole|boule/.test(td) && !/charni|huggie|clic/.test(td) ? 'creole' : 'creole-charniere')
    : /manille/.test(tn) ? 'manille'
    : /fermoir (en )?s\b|\bcrochet s\b|\bs hook\b/.test(tn) ? 'fermoir-s'
    : /breloque/.test(t) ? 'mousqueton'
    : /rond|ressort|marin|spring/.test(t) ? 'anneau-ressort'
    : /pivot|porte.?cl|snap/.test(t) && /mousq/.test(t) ? 'mousqueton-pivot'
    : /anneau|porte.?cl/.test(t) && !/mousq/.test(t) ? 'anneau' : 'mousqueton';
  return {
    ref: l.ref || String(l.id), mat_id: l.id,
    nom: [l.designation, l.variante].filter(Boolean).join(' – ') || l.ref,
    // nom montré au client : la désignation seule (la variante, ex. « moyen a », sert à ta gestion)
    nomClient: String(l.designation || l.variante || l.ref).replace(/\s*\d+([.,]\d+)?\s*mm\b/i, '').trim(),
    type,
    taille: mm ? parseFloat(mm[1].replace(',', '.')) : TAILLES_CONNUES[l.ref] ?? tailleDefaut(type, t), tailleLue: !!mm, metal,
    // type vraiment reconnu d'après le nom (un « fermoir S », « fermoir magnétique »… n'a pas encore de modèle 3D : il tombe sinon sur « mousqueton »)
    typeReconnu: bo || /breloque|mousqueton|rond|ressort|marin|spring|pivot|porte.?cl|anneau|manille/.test(t) || /fermoir (en )?s\b/.test(tn),
    prix: l.prix != null ? parseFloat(l.prix) : null, stock: l.qty ?? null,
    enStock: l.qty == null ? true : l.qty > 0,
  };
}

/* Variantes d'une même référence (#AI001, #AI001b…) : même stock, seuls la quantité
   achetée, le prix ou le fournisseur changent (comme dans ton listing matériaux).
   Le configurateur n'en garde qu'une, stock additionné ; les autres refs y renvoient. */
export const baseRef = ref => String(ref || '').replace(/[a-z]+$/i, '');
export const ALIAS_VARIANTES = new Map();               // ref variante -> ref gardée
export function regrouperVariantes(liste) {
  const groupes = new Map();
  for (const x of liste || []) {
    // fermoirs : deux variantes de taille ou de type différents (ex. petit #FM003 et grand #FM003b) restent deux choix
    const mm = (/(\d+(?:[.,]\d+)?)\s*mm/i.exec([x.nom, x.designation].filter(Boolean).join(' ')) || [])[1] || '';
    // même stock = même réf. de base ET même désignation (seuls « moyen A / B », le fournisseur ou le prix changent) : petit / grand restent deux choix
    const sansFourn = norm([x.designation, x.nom, x.nomClient, x.variante].filter(Boolean).join(' ')).replace(/\bmoyen\s+[a-z]\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const b = (/-ex\d/.test(x.ref) ? x.ref : baseRef(x.ref)) + '|' + (x.type || '') + '|' + (x.taille || mm) + '|' + sansFourn;
    if (!groupes.has(b)) groupes.set(b, []);
    groupes.get(b).push(x);
  }
  const out = [];
  for (const [b, xs] of groupes) {
    if (xs.length === 1) { out.push(xs[0]); continue; }
    const garde = xs.find(x => x.ref === b.split('|')[0]) || [...xs].sort((u, v) => String(u.ref).localeCompare(String(v.ref)))[0];
    const stocks = xs.map(x => x.stock);
    const stock = stocks.some(v => v == null) ? null : stocks.reduce((t, v) => t + (+v || 0), 0);
    const nomClient = garde.nomClient && String(garde.nomClient).replace(/\s*[–-]?\s*moyen\s+[a-z]\b/i, '').trim();
    out.push({ ...garde, ...(nomClient ? { nomClient } : {}), stock, enStock: stock == null ? true : stock > 0, variantes: xs.map(x => x.ref) });
    xs.forEach(x => x.ref !== garde.ref && ALIAS_VARIANTES.set(x.ref, garde.ref));
  }
  return out;
}
const refGardee = r => ALIAS_VARIANTES.get(r) || r;

/* Adaptateur pour ta table `materiaux` (+ réglage boutique `perles_images`).
   ref = #PR001…, nom = variante. Couleur : meta.hex si renseigné, sinon la
   photo de la bibliothèque perles (moyenne calculée au chargement), sinon le nom. */
export function catalogueDepuisMateriaux(lignes, perlesImages = {}) {
  return (lignes || []).map(l => {
    let meta = l.meta;
    if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { meta = null; } }
    meta = meta || {};
    const img = perlesImages?.[l.id] || {};
    const nom = nomClientPerle(l.variante || l.designation || l.sc || l.ref);
    const roc = /rocaille/i.test([l.mc, l.sc, l.designation].join(' ')), pl = plancheDe(nom, roc);
    const argile = /argile/i.test([l.mc, l.sc, l.designation].join(' ')) || meta.finition === 'argile';
    const motif = argile ? (meta.motif || motifArgile(nom) || null) : null;
    if (argile) return {
      ref: l.ref || String(l.id), mat_id: l.id, nom, hex: meta.hex || (motif && MOTIFS_ARGILE[motif].hex) || couleurParNom(nom),
      finition: 'argile', motif, perle: meta.perle || 'argile-30', ordre: 1e6, visible: img.visible !== false,
      categorie: l.sc || 'Breloques argile', stock: l.qty ?? null, enStock: l.qty == null ? true : l.qty > 0, teinteFixe: true,
    };
    return {
      ref: l.ref || String(l.id), mat_id: l.id, nom, designation: l.designation || '',
      // ta planche passe avant une couleur saisie à la main ou relevée sur une photo : c'est elle qu'on règle ensemble
      hex: pl?.hex || meta.hex || meta.couleur || null,
      hexNom: couleurParNom(nom),
      finition: pl?.finition || meta.finition || (/[ée]toile/i.test([l.sc, l.designation].join(' ')) ? (/p[ée]trole|iris/i.test(nom) ? 'petrole' : /nacr/i.test(nom) ? 'nacre' : /m[ée]tal|argent|h[ée]matite/i.test(nom) ? 'hematite' : null) : null)
        || devinerFinition([l.designation, l.variante].join(' ')),
      ordre: ordreCouleur(nom), planche: !!pl,
      texture: meta.texture || null,
      swatch: img.swatch || meta.image || l.image_url || null,      // photo de la référence (fiche matériau de l'app)
      perle: meta.perle || (/[ée]toile/i.test([l.sc, l.designation, l.variante].join(' ')) ? (/nacr/i.test(nom + ' ' + (l.designation || '')) ? 'etoile-nacre-6' : 'etoile-8') : undefined),
      double: meta.double ?? /heishi/i.test([l.sc, l.designation, l.variante].join(' ')),
      visible: img.visible !== false,
      categorie: l.sc || l.mc || null,
      stock: l.qty ?? null,
      enStock: l.qty == null ? true : l.qty > 0,
    };
  }).filter(c => c.visible).map(c => {
    if (c.finition === 'argile') return c;
    // perles des yeux : une couleur, jamais la photo du paquet ou du fil ; la mini heishi blanche est la petite perle posée d'office sur les heishi
    if (c.double || /\bplat/.test(texteCatalogue(c))) return perleOeil(c);
    // perle de culture : sa couleur nacrée, jamais la photo du fil
    if (/culture/.test(texteCatalogue(c)) && !/etoile/.test(c.perle || '')) return perleCulture(c);
    // perles étoile métal / nacre / pétrole : la teinte et le reflet viennent de la finition (pastille chromée), jamais d'une photo
    if (/etoile/.test(c.perle || '') && ['hematite', 'nacre', 'petrole'].includes(c.finition)) {
      // teintes relevées sur les photos : métal argent foncé (fiche Supplément personnalisation), pétrole arc-en-ciel, nacre crème
      const hex = { hematite: '#8a888b', nacre: '#ece7da', petrole: '#a98fb0' }[c.finition];
      return { ...c, hex, hexManuel: true, teinteFixe: true, swatch: null };
    }
    return { ...c, hexManuel: !!c.hex, hex: c.hex || c.hexNom, teinteFixe: !!c.hex || c.planche };
  })
    .sort((a, b) => a.ordre - b.ordre || String(a.nom).localeCompare(String(b.nom), 'fr'));
}

/* Remplace la couleur « par nom » par la couleur médiane de la photo de la perle
   (seulement pour les refs sans meta.hex). À appeler une fois, en tâche de fond. */
/* Couleur 3D d'après la PHOTO de la perle (pastille du configurateur), pour que la 3D ressemble
   à ce que voit la cliente. Prioritaire sur la planche de couleurs ; seule une couleur saisie à la
   main (meta.hex) reste prioritaire. Échantillonnage robuste : on ignore le trou (pixels très
   sombres), les reflets et le fond clair, puis on prend la médiane des pixels restants. */
export async function affinerCouleursDepuisPhotos(catalogue) {
  if (typeof document === 'undefined') return catalogue;
  const lire = url => new Promise(ok => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => {
      try {
        const N = 48, cv = document.createElement('canvas'); cv.width = cv.height = N;
        const x = cv.getContext('2d', { willReadFrequently: true });
        const c = Math.min(im.width, im.height) * 0.7;      // 70 % central de la photo
        x.drawImage(im, (im.width - c) / 2, (im.height - c) / 2, c, c, 0, 0, N, N);
        const d = x.getImageData(0, 0, N, N).data, px = [];
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2], l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
          px.push({ r, g, b, l, sat });
        }
        px.sort((a, b) => a.l - b.l);
        // on retire 12 % les plus sombres (trou, ombres) et 18 % les plus clairs (reflets, fond)
        let garde = px.slice(Math.floor(px.length * 0.12), Math.ceil(px.length * 0.82));
        // fond clair et peu coloré (papier, table) : écarté si la perle elle-même est colorée
        const colores = garde.filter(p => !(p.l > 200 && p.sat < 0.12));
        if (colores.length > garde.length * 0.3) garde = colores;
        const med = k => garde.map(p => p[k]).sort((a, b) => a - b)[garde.length >> 1];
        ok('#' + [med('r'), med('g'), med('b')].map(v => v.toString(16).padStart(2, '0')).join(''));
      } catch { ok(null); }
    };
    im.onerror = () => ok(null);
    im.src = url;
  });
  // la planche (rouge 1…, argent, doré) garde ses teintes réglées à la main : la photo ne sert qu'aux autres couleurs
  await Promise.all(catalogue.filter(c => c.swatch && !c.teinteFixe && !c.hexManuel && c.finition !== 'argile' && c.finition !== 'chainmail').map(async c => {
    const h = await lire(c.swatch); if (h) { c.hex = h; c.hexPhoto = true; }
  }));
  return catalogue;
}

/* Retrouve la couleur par défaut d'une zone dans le vrai catalogue
   (par ref, sinon par nom de variante : « bleu 2 » → #PR0xx). */
/* Couleur d'après son nom, avec tolérance : « argent 1 » trouve « Argent 1 », « argenté 1 »,
   « rocaille argent 1 »… (chaque mot cherché doit commencer un mot du nom). */
export function refParNom(nom, liste) {
  if (!nom) return null;
  const n = norm(nom), mots = n.split(/[^a-z0-9]+/).filter(Boolean);
  const exact = liste.find(c => norm(c.nom) === n);
  if (exact) return exact.ref;
  const motsDe = c => norm([c.nom, c.designation].filter(Boolean).join(' ')).split(/[^a-z0-9]+/).filter(Boolean);
  const proche = liste.filter(c => { const m = motsDe(c); return mots.every(w => m.some(x => /^\d+$/.test(w) ? x === w : x.startsWith(w))); });
  // le plus proche d'abord : nom qui commence par le nom cherché (« argent » → « argent 1 »), puis le moins de mots en plus
  // (sinon une perle « rose doublé argent » rangée avant passait devant et les petites perles argent devenaient roses)
  const dansNom = c => { const m = norm(c.nom).split(/[^a-z0-9]+/).filter(Boolean); return mots.every(w => m.some(x => /^\d+$/.test(w) ? x === w : x.startsWith(w))); };
  const rang = c => { const x = norm(c.nom); return (dansNom(c) ? 0 : 1) * 100000 + (x.startsWith(n) ? 0 : 1) * 10000 + (+(x.match(/(\d+)$/)?.[1] || 0)) * 100 + motsDe(c).length; };   // puis « argent 1 » avant « argent 2 »
  proche.sort((a, b) => rang(a) - rang(b));
  return (proche.find(c => c.enStock !== false) || proche[0])?.ref || null;
}
/* Perle fixe d'un modèle (« ronde argentée 3 mm », « argent 1 »…) : si la ref enregistrée pointe
   vers une perle d'une autre couleur (ancienne résolution « rose doublé argent »), on la refait par le nom. */
const MOTS_TEINTE = ['argent', 'dore', 'bronze', 'noir', 'blanc', 'rose', 'bleu', 'rouge', 'vert', 'jaune', 'violet', 'orange', 'marron', 'gris', 'peche', 'cuivre'];
let LIENS_FIXES = {};
/* liens « fixe:<nom de la perle> » → vraie référence, choisis dans l'onglet 🔗 Références (Matériaux utilisés) */
export const fixeIncluse = nom => !!nom && LIENS_FIXES[norm(nom)] === 'inclus';     // déjà comptée dans une composition (ex. pampille de la croix)
export function definirLiensFixes(liens = {}) { LIENS_FIXES = Object.fromEntries(Object.entries(liens || {}).filter(([k, v]) => k.startsWith('fixe:') && v).map(([k, v]) => [k.slice(5), v])); }
export const cleFixe = nom => 'fixe:' + norm(nom);
export function refFixe(ref, nom, catalogue) {
  const lie = nom && LIENS_FIXES[norm(nom)];
  if (lie && lie !== 'inclus' && (!catalogue?.length || catalogue.some(x => x.ref === lie))) return lie;
  if (!nom || !catalogue?.length) return ref;
  const c = catalogue.find(x => x.ref === ref);
  const teintes = norm(nom).split(/[^a-z0-9]+/).map(w => MOTS_TEINTE.find(t => w.startsWith(t))).filter(Boolean);
  const bonneTeinte = x => {
    const motsC = norm(x.nom).split(/[^a-z0-9]+/);
    const autres = motsC.map(w => MOTS_TEINTE.find(t => w.startsWith(t))).filter(t => t && !teintes.includes(t));
    return teintes.every(t => motsC.some(w => w.startsWith(t))) && !autres.length;
  };
  if (c) return ref;                                   // ta vraie référence (ex. pampilles acier inoxydable) : gardée ; son rendu 3D suit le modèle (apparenceFixes)
  const r = refParNom(nom, catalogue), cr = r && catalogue.find(x => x.ref === r);
  if (cr && (!teintes.length || bonneTeinte(cr))) return r;
  // rien de la bonne teinte sous ce nom : la perle de la même teinte (« argent 1 »), sinon la ref d'origine (gris neutre)
  const t = teintes[0] && refParNom(teintes[0], catalogue), ct = t && catalogue.find(x => x.ref === t);
  return ct && bonneTeinte(ct) ? t : (c && !teintes.length ? ref : (cr && !teintes.length ? r : (c ? (bonneTeinte(c) ? ref : '#gris-neutre') : ref)));
}
/* Rendu 3D d'une perle fixe : celui du modèle (« ronde argentée 3 mm » = argent métal), quelle que soit la référence reliée */
const ALLURE_TEINTE = { argent: { hex: '#d6d8dd', finition: 'metallique' }, dore: { hex: '#d4af37', finition: 'metallique' }, bronze: { hex: '#9c6b3c', finition: 'metallique' },
  blanc: { hex: '#f4f2ec', finition: 'opaque' }, noir: { hex: '#1b1b1d', finition: 'opaque' } };
export function allureFixe(nom) {
  const d = CATALOGUE_DEMO.find(c => norm(c.nom) === norm(nom)); if (d) return { hex: d.hex, finition: d.finition };
  const t = norm(nom).split(/[^a-z0-9]+/).map(w => MOTS_TEINTE.find(x => w.startsWith(x))).filter(Boolean)[0];
  return ALLURE_TEINTE[t] || null;
}
export function perlesFixesDe(m, catalogue = []) {
  const L = [], aj = (k, kNom, role) => { if (k && kNom) L.push({ ref: catalogue.length ? refFixe(k, kNom, catalogue) : k, kNom, role }); };
  for (const z of m.zones || []) if (z.double) aj(z.double.k, z.double.kNom, 'Perle fixe · ' + (z.nom || z.id) + ' (petite plate)');
  for (const g of m.groupes || []) { for (const b of g.perles || []) aj(b.k, b.kNom, 'Perle fixe · ' + (b.partie || g.nom || 'perle')); if (g.pampille) aj(g.pampille.k, g.pampille.kNom, 'Perle fixe · pampille'); }
  for (const h of [...(m.lettres?.haut || []), ...(m.lettres?.bas || [])]) aj(h.k, h.kNom, 'Perle fixe · intercalaire');
  const vus = new Set(); return L.filter(x => !vus.has(x.kNom + '|' + x.ref) && vus.add(x.kNom + '|' + x.ref));
}
export function apparenceFixes(modeles, catalogue) {
  const choix = new Set();                                  // une ref aussi proposée comme couleur garde sa propre teinte
  for (const m of modeles) for (const z of m.zones || []) { if (z.defaut) choix.add(z.defaut); couleursProposees(z, catalogue).forEach(c => choix.add(c.ref)); }
  const fixes = new Map();
  for (const m of modeles) for (const f of perlesFixesDe(m, catalogue)) if (!fixes.has(f.ref)) fixes.set(f.ref, f.kNom);
  return catalogue.map(c => { const kNom = fixes.get(c.ref); if (!kNom || choix.has(c.ref)) return c;
    const a = allureFixe(kNom); return a ? { ...c, hex: a.hex, finition: a.finition, teinteFixe: true, allureFixe: kNom } : c; });
}
export function resoudreDefauts(modele, catalogue, fermoirs = null) {
  const parRef = new Set(catalogue.map(c => c.ref));
  const fix = (ref, nom) => parRef.has(ref) ? ref : refParNom(nom, catalogue) || ref;
  const fixe = (ref, nom) => nom ? refFixe(ref, nom, catalogue) : fix(ref, nom);
  const m = JSON.parse(JSON.stringify(modele));
  for (const z of m.zones || []) {
    z.defaut = fix(z.defaut, z.defautNom);
    if (!parRef.has(z.defaut) && /chainmail|chaine/.test(norm(z.categorie || ''))) {     // forme de départ : la croix (ou la 1re chaîne), pas une mini chaîne
      const f = z.defautForme || (/chainmail/.test(norm(z.categorie || '')) ? 'croix' : null), l = couleursProposees(z, catalogue);
      z.defaut = (f && l.find(c => c.forme === f) || l[0])?.ref || z.defaut;
    }
    if (z.double) z.double.k = fixe(z.double.k, z.double.kNom);
    if (!parRef.has(z.defaut) && z.choixNoms?.length) {                // yeux : la perle plate noire par défaut
      const l = couleursProposees(z, catalogue);
      z.defaut = (l.find(c => /noir/.test(norm(c.nom))) || l.find(c => /noir/.test(texteCatalogue(c))) || l[0])?.ref || z.defaut;
    }
  }
  for (const g of m.groupes || []) {
    for (const b of g.perles || []) if (b.k && b.kNom) b.k = fixe(b.k, b.kNom);
    if (g.pampille?.kNom) g.pampille.k = fixe(g.pampille.k, g.pampille.kNom);
  }
  if (m.lettres) for (const h of [...(m.lettres.haut || []), ...(m.lettres.bas || [])]) if (h.kNom) h.k = fixe(h.k, h.kNom);
  if (fermoirs?.length) {
    // fermoir d'exemple -> fermoir réel de même type et de taille la plus proche
    const proche = a => fermoirs.filter(f => f.type === (a.type || 'mousqueton'))
      .sort((x, y) => Math.abs(x.taille - (a.taille || 12)) - Math.abs(y.taille - (a.taille || 12)))[0];
    const refsF = new Set(fermoirs.map(f => f.ref));
    for (const g of m.groupes || []) for (const a of g.accessoires || []) {
      if (a.ref && refsF.has(a.ref)) continue;
      const f = proche(a); if (f) Object.assign(a, { ref: f.ref, taille: f.taille, metal: f.metal });
    }
    for (const o of m.options || []) if (o.type === 'fermoir') {
      // chaque choix d'exemple -> le fermoir réel de taille la plus proche (libellé et supplément gardés)
      // deux choix d'exemple (petit / grand) ne doivent pas tomber sur le même fermoir : chacun prend le plus proche encore libre
      const vus = new Set((o.choix || []).filter(c => refsF.has(c.ref)).map(c => c.ref)), pris = new Set();
      o.choix = (o.choix || []).map(c => {
        if (refsF.has(c.ref)) return pris.has(c.ref) ? null : (pris.add(c.ref), c);
        const ex = FERMOIRS_DEMO.find(f => f.ref === c.ref); if (!ex) return null;
        const cands = fermoirs.filter(f => f.type === (ex.type || 'mousqueton')).sort((x, y) => Math.abs(x.taille - (ex.taille || 12)) - Math.abs(y.taille - (ex.taille || 12)));
        const f = cands.find(x => !pris.has(x.ref) && !vus.has(x.ref)) || cands[0];
        if (!f || pris.has(f.ref)) return null; pris.add(f.ref); return { ...c, ref: f.ref };
      }).filter(Boolean);
      if (!o.choix.length) o.choix = fermoirs.filter(f => f.type === 'mousqueton').map(f => ({ ref: f.ref, supplement: 0 }));
      if (!refsF.has(o.defaut)) o.defaut = (proche({ taille: 12 }) || fermoirs[0]).ref;
    }
  }
  for (const o of m.options || []) if (o.type === 'perle' && o.choix?.length) {
    o.choix = o.choix.filter(c => parRef.has(c.ref));
    if (!o.choix.length) delete o.choix;
  }
  return m;
}

/* Couleurs proposées pour une zone : celles choisies dans l'éditeur (zone.choix),
   sinon tout le catalogue. Les perles œil ne sont proposées que pour les zones d'yeux. */
/* Texte d'une entrée du catalogue, sans accents ni majuscules : sous-catégorie, désignation, nom */
export const texteCatalogue = c => norm([c.categorie, c.designation, c.nom].filter(Boolean).join(' '));
/* « étoile », « verre|heishi »… trouvé dans la sous-catégorie, la désignation ou le nom (accents ignorés) */
export const correspondCategorie = (c, cats) => norm(cats).split('|').some(k => texteCatalogue(c).includes(k));

/* Les perles proposées sont les mêmes pour TOUTES les parties : une nouvelle référence apparaît partout, d'office.
   On ajuste ensuite partie par partie dans l'app (Conception 3D › 🎨 Couleurs) :
   zone.retires = refs retirées de cette partie, zone.ajouts = refs ajoutées (voir appliquerCouleursParPartie).
   `parties` (liste figée de l'ancien configurateur boutique : dos, ventre, queue seulement) n'est plus prise en compte :
   c'est elle qui empêchait les nouvelles perles d'arriver ailleurs que sur la bouche. */
export function couleursProposees(zone, catalogue, parties = null) {
  catalogue = catalogue.filter(c => !c.masquee);
  const base = couleursDeBase(zone, catalogue);
  if (!zone.retires?.length && !zone.ajouts?.length) return base;
  const non = new Set(zone.retires || []), plus = new Set(zone.ajouts || []), vus = new Set(base.map(c => c.ref));
  const enPlus = catalogue.filter(c => plus.has(c.ref) && !vus.has(c.ref));
  const liste = enPlus.length ? catalogue.filter(c => vus.has(c.ref) || plus.has(c.ref)) : base;   // rangées dans l'ordre des couleurs
  return liste.filter(c => !non.has(c.ref));
}
/* Perles gardées dans les matériaux mais pas proposées à la vente pour le moment.
   Pour en remettre une : app › Conception 3D › 🎨 Couleurs par partie › « Ajouter une perle » (rien à changer ici). */
export const PERLES_MASQUEES = ['#PR030'];                  // Vert olive opaque
/* couleurs d'une partie avant les réglages de l'app */
export function couleursDeBase(zone, catalogue) {
  let dispo = catalogue.filter(c => !PERLES_MASQUEES.includes(c.ref)).filter(c => (c.finition === 'oeil') === !!zone.oeil)
    .filter(c => (c.finition === 'argile') === /argile/i.test(zone.categorie || ''))
    .filter(c => (c.finition === 'chainmail') === /chainmail|chaine/i.test(norm(zone.categorie || '')));
  if (zone.choixNoms?.length) {
    // yeux : toutes les perles plates (nom, désignation ou sous-catégorie contenant « plat ») et toutes les heishi,
    // quelle que soit leur sous-catégorie ; la petite blanche de l'œil double n'est pas proposée seule
    const noms = new Set(zone.choixNoms.map(norm)), petite = norm(zone.double?.kNom || '');
    const roleYeux = c => { const d = c.lienDe && exemplesParRef().get(c.lienDe); return !!d && (d.double || /\bplat/.test(texteCatalogue(d))); };
    dispo = dispo.filter(c => (noms.has(norm(c.nom)) || c.double || /\bplat/.test(texteCatalogue(c)) || roleYeux(c))
      && c.perle !== 'plate-4' && !c.miniBlanche && (!petite || norm(c.nom) !== petite));
    const rang = c => c.double ? 3 : c.lienDe === '#PV-ex01' || /noir/.test(norm(c.nom)) ? 0 : c.lienDe === '#PV-ex03' || /blanc/.test(norm(c.nom)) ? 1 : 2;   // noire, blanche, autres plates, heishi
    dispo = [...dispo].sort((a, b) => rang(a) - rang(b));
    if (zone.choix?.length) { const set = new Set(zone.choix); return dispo.filter(c => set.has(c.ref)); }
    return dispo;                                                       // pas de restriction de l'ancien configurateur
  }
  if (zone.categorie) dispo = dispo.filter(c => !c.categorie || correspondCategorie(c, zone.categorie));
  if (zone.choix?.length) { const set = new Set(zone.choix); return dispo.filter(c => set.has(c.ref)); }
  return dispo;
}
/* --------------------------------------------------------------------------
   COULEURS PAR PARTIE (app › Conception 3D › 🎨 Couleurs)
   Rangées avec les autres réglages, dans config « configurateur_ruptures » (déjà lue par le configurateur) :
     couleur-:<modèle>:<partie>:<ref> = retirée de cette partie
     couleur+:<modèle>:<partie>:<ref> = ajoutée à cette partie
   -------------------------------------------------------------------------- */
export const cleCouleur = (signe, slug, zone, ref) => `couleur${signe}:${slug}:${zone}:${ref}`;
export const estReglageCouleur = k => /^couleur[+-]:/.test(k);
export function appliquerCouleursParPartie(modele, reglages = []) {
  const zones = {};
  for (const k of reglages) {
    const t = /^couleur([+-]):([^:]+):([^:]+):(.+)$/.exec(k); if (!t || t[2] !== modele.slug) continue;
    const z = zones[t[3]] ||= { retires: [], ajouts: [] }; (t[1] === '-' ? z.retires : z.ajouts).push(t[4]);
  }
  if (!Object.keys(zones).length) return modele;
  return { ...modele, zones: (modele.zones || []).map(z => zones[z.id] ? { ...z, ...zones[z.id] } : z) };
}
/* Famille d'une couleur, pour ranger les pastilles : d'après son nom, sinon d'après sa teinte */
export const FAMILLES_PASTILLES = ['Rouges', 'Roses', 'Orangés', 'Pêches', 'Jaunes', 'Verts', 'Bleus', 'Violets', 'Bruns', 'Métallisées', 'Noir et blanc'];
export function familleCouleur(c) {
  const n = norm(c.nom);
  for (const [f, re] of [['Métallisées', /^(argent|dore|or\b|bronze|cuivre|hematite|metal|bleu 5\b)|metallis/], ['Rouges', /rouge|bordeaux|grenat/], ['Roses', /rose|fuchsia|magenta/],
    ['Orangés', /orange/], ['Pêches', /peche|corail|saumon|abricot/], ['Jaunes', /jaune|moutarde|citron/], ['Verts', /vert|olive|menthe|kaki/], ['Bleus', /bleu|turquoise|cyan|marine/],
    ['Violets', /violet|mauve|lilas|prune|lavande/], ['Bruns', /marron|brun|beige|chocolat|caramel|terre/], ['Noir et blanc', /noir|blanc|gris|ivoire|creme|transparent|cristal/]]) if (re.test(n)) return f;
  const h = {}; new THREE.Color(c.hex || '#999999').getHSL(h, THREE.SRGBColorSpace);
  if (h.s < 0.14 || h.l > 0.93 || h.l < 0.08) return 'Noir et blanc';
  const d = h.h * 360;
  if (d >= 10 && d < 45 && h.l < 0.4) return 'Bruns';
  return d < 12 || d >= 345 ? 'Rouges' : d < 42 ? 'Orangés' : d < 68 ? 'Jaunes' : d < 165 ? 'Verts' : d < 255 ? 'Bleus' : d < 300 ? 'Violets' : 'Roses';
}

const chargeurTex = new THREE.TextureLoader();

export function creerMateriau(couleur) {
  const c = new THREE.Color(couleur.hex || '#999999');
  const p = {
    color: c, roughness: 0.22, metalness: 0,
    clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 1,
  };
  switch (couleur.finition) {
    case 'transparent':
      Object.assign(p, { transmission: 0.92, thickness: 1.2, ior: 1.52, roughness: 0.04,
        attenuationColor: c, attenuationDistance: 1.6, clearcoat: 1 });
      break;
    case 'translucide':            // verre teinté moins transparent (orange 3, jaune 2, pêche 1, rose 2)
      Object.assign(p, { transmission: 0.55, thickness: 1.2, ior: 1.52, roughness: 0.1,
        attenuationColor: c, attenuationDistance: 1.2, clearcoat: 1 });
      break;
    case 'transparent-metal-fort': // transparent plus métallisé et plus terne (violet 3)
      Object.assign(p, { transmission: 0.45, thickness: 1.2, ior: 1.55, roughness: 0.16, metalness: 0.42,
        attenuationColor: c, attenuationDistance: 1.1, clearcoat: 0.8, clearcoatRoughness: 0.12,
        emissive: c.clone().multiplyScalar(0.16), envMapIntensity: 1.2 });
      break;
    case 'opaque-vif':             // opaque très lumineux (jaune 1 citron, bleu 1 turquoise) : le rendu ne le ternit pas
      Object.assign(p, { roughness: 0.18, clearcoat: 0.9, emissive: c.clone().multiplyScalar(0.2), envMapIntensity: 0.85 });
      break;
    case 'opaque-fluo':            // presque fluo (orange 1, jaune 1) : couleur éclatante, non ternie par le rendu
      Object.assign(p, { roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.08, emissive: c.clone().multiplyScalar(0.38),
        envMapIntensity: 0.7, toneMapped: false });
      break;
    case 'transparent-lustre':     // verre teinté transparent, pas tout à fait, avec un léger reflet métal (orange 2, pêche 1, jaune 2)
      Object.assign(p, { transmission: 0.68, thickness: 1.2, ior: 1.54, roughness: 0.07, metalness: 0.16,
        attenuationColor: c, attenuationDistance: 1.3, clearcoat: 1, clearcoatRoughness: 0.05,
        emissive: c.clone().multiplyScalar(0.2), envMapIntensity: 1.2 });
      break;
    case 'transparent-net':        // vrai verre teinté, sans reflet métal : on devine le fil et les perles derrière (jaune 2)
      Object.assign(p, { transparent: true, opacity: 0.78, emissive: c.clone().multiplyScalar(0.2) });
      break;
    case 'opaque-irise':           // opaque avec un voile irisé (pêche 2)
      Object.assign(p, { roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.08, iridescence: 0.55, iridescenceIOR: 1.5,
        iridescenceThicknessRange: [220, 460], sheen: 0.3, sheenRoughness: 0.4, sheenColor: new THREE.Color('#ffd9f0') });
      break;
    case 'lustre-metal':           // verre teinté lustré, plus métallisé que transparent (orange 2)
      Object.assign(p, { transmission: 0.28, thickness: 1.2, ior: 1.55, roughness: 0.08, metalness: 0.55,
        attenuationColor: c, attenuationDistance: 1, clearcoat: 1, clearcoatRoughness: 0.04,
        emissive: c.clone().multiplyScalar(0.28), iridescence: 0.15, iridescenceIOR: 1.4, envMapIntensity: 1.6 });
      break;
    case 'opaque-pep':             // très vif mais moins fluo (jaune 1 tirant sur l'orangé)
      Object.assign(p, { roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.08, emissive: c.clone().multiplyScalar(0.24),
        envMapIntensity: 0.8, toneMapped: false });
      break;
    case 'brun-reflet':            // marron transparent avec reflets caramel clairs (on lit bien le brun)
      // sans transparence (elle assombrissait la perle jusqu'au noir) : brun lumineux + reflets caramel clairs bien visibles
      // base marron foncé, reflets métalliques caramel clair
      // base marron foncé, reflet métallique caramel clair bien contrasté : métal caramel (les zones sans reflet restent sombres) + vernis
      Object.assign(p, { color: new THREE.Color('#7a4419'), roughness: 0.16, metalness: 1, clearcoat: 0.7, clearcoatRoughness: 0.06,
        emissive: c.clone().multiplyScalar(0.05), envMapIntensity: 1.6, sheen: 1, sheenRoughness: 0.25, sheenColor: new THREE.Color('#ffcf8c') });
      break;
    case 'translucide-metal':      // verre teinté peu transparent avec reflet métal (pêche 1, marron) : la teinte reste lisible
      Object.assign(p, { transmission: 0.2, thickness: 1.2, ior: 1.55, roughness: 0.05, metalness: 0.74,
        attenuationColor: c, attenuationDistance: 0.9, clearcoat: 1, clearcoatRoughness: 0.03,
        emissive: c.clone().multiplyScalar(0.22), iridescence: 0.2, iridescenceIOR: 1.4, envMapIntensity: 1.9 });
      break;
    case 'transparent-irise-violet': // verre transparent à reflets métallisés violets (rouge 3)
      Object.assign(p, { transmission: 0.72, thickness: 1.2, ior: 1.55, roughness: 0.06, metalness: 0.3,
        attenuationColor: c, attenuationDistance: 1.3, clearcoat: 1, clearcoatRoughness: 0.05,
        iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [400, 560],
        sheen: 0.9, sheenRoughness: 0.35, sheenColor: new THREE.Color('#8a3cff'), envMapIntensity: 1.3 });
      break;
    case 'transparent-irise':      // verre transparent avec reflets bleus/violets (finition AB)
      Object.assign(p, { transmission: 0.88, thickness: 1.2, ior: 1.52, roughness: 0.05,
        attenuationColor: c, attenuationDistance: 1.4, clearcoat: 1,
        iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [280, 420] });
      break;
    case 'transparent-metal':      // verre teinté transparent avec doublure métal : brille de l'intérieur
      Object.assign(p, { transmission: 0.62, thickness: 1.2, ior: 1.55, roughness: 0.06, metalness: 0.28,
        attenuationColor: c, attenuationDistance: 1.1, clearcoat: 1, clearcoatRoughness: 0.05,
        emissive: c.clone().multiplyScalar(0.22), envMapIntensity: 1.35 });
      break;
    case 'metallise':              // métallisé doux (violet 2) : couleur gardée, reflet métal
      Object.assign(p, { metalness: 0.55, roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.08,
        iridescence: 0.25, iridescenceIOR: 1.4, envMapIntensity: 1.2 });
      break;
    case 'metallise-fort':         // plus métal (violet 4, lilas)
      Object.assign(p, { metalness: 0.75, roughness: 0.26, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 1.15 });
      break;
    case 'mat':
      Object.assign(p, { roughness: 0.78, clearcoat: 0, envMapIntensity: 0.6 });
      break;
    case 'metallique':
      Object.assign(p, { metalness: 1, roughness: 0.28, clearcoat: 0.3 });
      break;
    case 'irise':
      Object.assign(p, { roughness: 0.18, metalness: 0.25, iridescence: 1,
        iridescenceIOR: 1.7, iridescenceThicknessRange: [180, 820] });
      break;
    case 'argente':
      // verre teinté avec doublure miroir : couleur saturée + reflet métallique interne
      Object.assign(p, { metalness: 0.55, roughness: 0.12, clearcoat: 1,
        emissive: c.clone().multiplyScalar(0.18) });
      break;
    case 'nacre':
      Object.assign(p, { roughness: 0.35, sheen: 1, sheenRoughness: 0.3,
        sheenColor: new THREE.Color('#ffffff'), iridescence: 0.35, iridescenceIOR: 1.4 });
      break;
    case 'petrole':         // métal pétrole : miroir aux reflets rose, jaune, bleu qui changent selon l'angle (voir refletsArcEnCiel)
      Object.assign(p, { color: new THREE.Color('#ffffff'), metalness: 0.9, roughness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.06, envMapIntensity: 1.25 });
      break;
    case 'irise-metal':     // hématite traitée : reflet métal + arc-en-ciel sur les arêtes
      Object.assign(p, { metalness: 0.9, roughness: 0.16, clearcoat: 0.6, iridescence: 1,
        iridescenceIOR: 1.9, iridescenceThicknessRange: [260, 900] });
      break;
    case 'hematite':
      Object.assign(p, { metalness: 0.85, roughness: 0.14, clearcoat: 0.8, clearcoatRoughness: 0.05 });
      break;
  }
  if (couleur.finition === 'oeil' && typeof document !== 'undefined') {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const x = cv.getContext('2d'), rond = (r, col) => { x.fillStyle = col; x.beginPath(); x.arc(128, 128, r, 0, 7); x.fill(); };
    rond(128, couleur.hex);
    rond(70, couleur.anneau || '#f4f4f0');
    rond(52, couleur.pupille || '#0b0b0b');
    rond(16, '#c9ccd2');                                // fil qui traverse le trou
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  }
  if (couleur.finition === 'argile' && typeof document !== 'undefined') {
    // argile peinte à l'acrylique puis vernie : satiné, léger relief de pinceau
    const cv = document.createElement('canvas'); cv.width = cv.height = 512;
    dessinerArgile(cv.getContext('2d'), couleur.motif, couleur.hex);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const bv = document.createElement('canvas'); bv.width = bv.height = 256;
    const bx = bv.getContext('2d'), rnd = hasard(5);
    bx.fillStyle = '#808080'; bx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      bx.globalAlpha = 0.08 + rnd() * 0.1; bx.fillStyle = rnd() < 0.5 ? '#fff' : '#000';
      bx.beginPath(); bx.ellipse(rnd() * 256, rnd() * 256, 2 + rnd() * 9, 1 + rnd() * 3, rnd() * 3.2, 0, Math.PI * 2); bx.fill();
    }
    const bump = new THREE.CanvasTexture(bv);
    return new THREE.MeshPhysicalMaterial({ map: t, bumpMap: bump, bumpScale: 0.6, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  }
  if (couleur.texture) {
    const t = chargeurTex.load(couleur.texture);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    p.map = t;
    p.color = new THREE.Color('#ffffff');
  }
  const mat = new THREE.MeshPhysicalMaterial(p);
  if (couleur.finition === 'petrole') return refletsArcEnCiel(mat, ['#f0c04c', '#ea6fb4', '#a565dc', '#4b82ea', '#4cc4c0'], 1);
  if (couleur.finition === 'nacre' && /etoile/.test(couleur.perle || '')) return refletsArcEnCiel(mat, ['#fff0ae', '#ffaed8', '#dcb4ff', '#a9c6ff', '#a6efd6'], 0.6);
  return mat;
}
/* couche irisée des étoiles : la teinte glisse d'une couleur à l'autre selon l'endroit de la perle et l'angle de vue ; la forme ne change pas */
function refletsArcEnCiel(mat, teintes, force) {
  const u = teintes.map(t => new THREE.Color(t));
  mat.onBeforeCompile = sh => {
    sh.uniforms.arcT = { value: u }; sh.uniforms.arcF = { value: force };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vArc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvArc = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vArc; uniform vec3 arcT[5]; uniform float arcF;
vec3 arcTeinte(float t) { t = fract(t) * 5.0; float f = smoothstep(0.0, 1.0, fract(t)); int i = int(floor(t));
  return i == 0 ? mix(arcT[0], arcT[1], f) : i == 1 ? mix(arcT[1], arcT[2], f) : i == 2 ? mix(arcT[2], arcT[3], f) : i == 3 ? mix(arcT[3], arcT[4], f) : mix(arcT[4], arcT[0], f); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float inc = dot(normalize(vViewPosition), normal); float t = 0.09 * (vArc.x + vArc.y * 0.8 + vArc.z * 0.6) + 0.55 * inc + 0.12 * normal.x + 0.1 * normal.y;
  diffuseColor.rgb = mix(diffuseColor.rgb, arcTeinte(t), arcF); }`);
  };
  mat.customProgramCacheKey = () => 'arc5';
  return mat;
}

/* --------------------------------------------------------------------------
   3. GÉNÉRATEURS DE GROUPES (par rangées)
   Chaque perle locale : { t:type, p:[x,y,z], q:[x,y,z,w], z:zone|null,
                           r:rangée, c:colonne, a:angle° (tubes), k:ref fixe? }
   -------------------------------------------------------------------------- */
function quatDe(vers) {
  return new THREE.Quaternion().setFromUnitVectors(AXE_X, vers.clone().normalize()).toArray();
}
const arr = v => [ +v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4) ];

/* Tube par rangées circulaires (corps d'animal, tubulaire peyote/brick).
   rangs : nombre de perles par rangée, ex. [4,6,8,10,10,8,6]
   trou  : 'tangent' (trou suit la rangée, peyote) | 'axe' (trou parallèle au tube, brick/ladder)
   Angle 0° = dessus (+Y), ±180° = dessous. Le tube avance selon +Z. */
export function genTube({ type = 'rocaille-11', rangs = [6, 8, 8, 6], trou = 'tangent',
                          decalage = true, serrage = 1 } = {}) {
  const T = typePerle(type);
  const largeur = (trou === 'tangent' ? T.H * 1.04 : T.D * 0.98) * serrage;
  const pas = (trou === 'tangent' ? T.D * 0.86 : T.H * 1.04) * serrage;
  const out = [];
  let z = 0;
  rangs.forEach((n, r) => {
    n = Math.max(1, Math.round(n));
    const R = n === 1 ? 0 : largeur / (2 * Math.sin(Math.PI / n));
    for (let c = 0; c < n; c++) {
      const a = 2 * Math.PI * (c + (decalage && r % 2 ? 0.5 : 0)) / n;
      const pos = new THREE.Vector3(R * Math.sin(a), R * Math.cos(a), z);
      const dir = trou === 'tangent'
        ? new THREE.Vector3(Math.cos(a), -Math.sin(a), 0)
        : new THREE.Vector3(0, 0, 1);
      let deg = (a / DEG) % 360; if (deg > 180) deg -= 360;
      out.push({ t: type, p: arr(pos), q: quatDe(dir), z: null, r, c, a: +deg.toFixed(1) });
    }
    z += pas;
  });
  return out;
}

/* Nappe plate par rangées centrées (nageoire, queue, plaque brick/peyote plat).
   Rangées le long de X, empilées le long de +Y.
   trou : 'long' (trou le long de la rangée) | 'travers' (trou perpendiculaire) */
export function genNappe({ type = 'rocaille-11', rangs = [3, 4, 5], trou = 'long', serrage = 1 } = {}) {
  const T = typePerle(type);
  const largeur = (trou === 'long' ? T.H * 1.04 : T.D * 0.98) * serrage;
  const pas = (trou === 'long' ? T.D * 0.86 : T.H * 1.04) * serrage;
  const dir = trou === 'long' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const q = quatDe(dir);
  const out = [];
  rangs.forEach((n, r) => {
    n = Math.max(1, Math.round(n));
    for (let c = 0; c < n; c++) {
      out.push({ t: type, p: [ +((c - (n - 1) / 2) * largeur).toFixed(4), +(r * pas).toFixed(4), 0 ],
                 q, z: null, r, c, a: null });
    }
  });
  return out;
}

/* Arc de corde `corde` et de longueur `L` : renvoie la demi-ouverture θ (0 = plat) */
function ouverture(L, corde) {
  if (L <= corde * 1.001 || corde <= 0) return 0;
  const cible = L / corde;                     // θ / sin θ = L / corde
  let lo = 1e-4, hi = Math.PI * 0.92;
  if (hi / Math.sin(hi) < cible) return hi;
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2;
    (m / Math.sin(m) < cible) ? (lo = m) : (hi = m);
  }
  return (lo + hi) / 2;
}

/* Dessus-dessous (3D double épaisseur, fils croisés).
   Chaque rang = une couche du dessus + une couche du dessous, côte à côte,
   trous le long du rang (axe X). Les rangs s'enchaînent selon +Z.
   rangs : [{ d: perles dessus, s: perles dessous, b: perles de bord par côté (option) }]
   La couche la plus courte reste à plat ; la plus longue se bombe en arc,
   ce qui donne le volume (dos rebondi, ventre plus plat…).
   Chaque perle porte l:'dessus'|'dessous'|'bord', c = position depuis la gauche, n = nb dans sa couche. */
export function genDessusDessous({ type = 'rocaille-11', rangs = [{ d: 3, s: 3 }], serrage = 1, ecart = 1 } = {}) {
  const T = typePerle(type);
  const pasPerle = T.H * 1.04 * serrage;       // largeur d'une perle le long du rang
  const pasRang = T.D * 0.92 * serrage;        // distance entre deux rangs
  const sep = T.D * 0.95 * ecart;              // distance entre couche dessus et dessous
  const out = [];

  const couche = (n, corde, signe, z, r, l) => {
    if (n <= 0) return;
    const L = n * pasPerle;
    const th = ouverture(L, corde);
    for (let c = 0; c < n; c++) {
      let x, y, dir;
      if (th === 0) {
        x = (c - (n - 1) / 2) * pasPerle; y = 0; dir = new THREE.Vector3(1, 0, 0);
      } else {
        const R = corde / (2 * Math.sin(th));
        const phi = -th + (c + 0.5) * (2 * th / n);
        x = R * Math.sin(phi); y = R * Math.cos(phi) - R * Math.cos(th);
        dir = new THREE.Vector3(Math.cos(phi), -Math.sin(phi) * signe, 0);
      }
      const pos = new THREE.Vector3(x, signe * (sep / 2 + y), z);
      out.push({ t: type, p: arr(pos), q: quatDe(dir), z: null, r, c, n, l, a: null });
    }
  };

  rangs.forEach((rg, r) => {
    const d = Math.max(0, Math.round(rg.d ?? 0)), s = Math.max(0, Math.round(rg.s ?? 0));
    const z = r * pasRang;
    const mini = d && s ? Math.min(d, s) : Math.max(d, s);
    const corde = mini * pasPerle;
    couche(d, corde, +1, z, r, 'dessus');
    couche(s, corde, -1, z, r, 'dessous');
    const b = Math.max(0, Math.round(rg.b ?? 0));
    for (let k = 0; k < b; k++) for (const cote of [-1, 1]) {
      // perles de bord : entre les deux couches, trou vertical
      const y = b === 1 ? 0 : (k / (b - 1) - 0.5) * sep;
      out.push({ t: type, p: arr(new THREE.Vector3(cote * (corde / 2 + pasPerle * 0.55), y, z)),
                 q: quatDe(new THREE.Vector3(0, 1, 0)), z: null, r, c: cote < 0 ? k : b + k, n: 2 * b, l: 'bord', a: null });
    }
  });
  return out;
}

/* Notation dessus-dessous : "1/1, 2/2, 4/3x3, 5/4/1"
   d/s = perles dessus / dessous ; /b = perles de bord par côté ; xN = répéter N rangs.
   Un nombre seul "3" = 3 dessus / 3 dessous. Les préfixes "R5:" sont ignorés. */
export function lireRangsDD(txt) {
  const out = [];
  String(txt).replace(/R\s*\d+\s*:/gi, ' ').split(/[,;\n]+|\s{2,}/).map(t => t.trim()).filter(Boolean).forEach(tok => {
    const m = tok.replace(/\s+/g, '').match(/^(\d+)(?:\/(\d+))?(?:\/(\d+))?(?:x(\d+))?$/i);
    if (!m) return;
    const d = +m[1], s = m[2] != null ? +m[2] : d, b = m[3] != null ? +m[3] : 0;
    for (let i = 0; i < (+m[4] || 1); i++) out.push({ d, s, b });
  });
  return out;
}

export const ecrireRangsDD = rangs =>
  rangs.map(r => `${r.d}/${r.s}${r.b ? '/' + r.b : ''}`).join(', ');

/* Poisson en double épaisseur : les deux couches sont les FLANCS gauche et droit.
   - rang 1 (non doublé) : la bouche, `bouche` perles empilées au centre (le fermoir s'y accroche)
   - rangs suivants, doublés : chaque flanc est une colonne lue de haut en bas
     dos / ligne / ventre ; la ligne (ou l'œil) sépare le dos du ventre et reste
     alignée d'un rang à l'autre, ce qui dessine la silhouette depuis le patron
   - queue : `tiges` tiges de `perlesTige` perles en éventail
   Chaque perle porte l (gauche|droite|bouche|tige1…), s (dos|ligne|ventre|oeil),
   r = rang (1 = bouche), c = position depuis le haut (ou le long de la tige), n. */
export function genPoisson({ type = 'rocaille-11', rangs = [], bouche = 2, tiges = 2, perlesTige = 5,
                             angleTige = 30, galbe = 0.07, serrage = 1, ecart = 0.62,
                             typeOeil = 'plate-6', typePupille = 'rocaille-11', ecartBouche = 0.9 } = {}) {
  const T = typePerle(type);
  if (typeOeil && /^oeil-/.test(typeOeil)) typeOeil = 'plate-6';   // anciens modèles
  const TO = typeOeil ? typePerle(typeOeil) : null;
  const TP = typePupille ? typePerle(typePupille) : null;
  const pas = T.H * 1.04 * serrage;            // une perle le long de la colonne
  const pasRang = T.D * 0.92 * serrage;        // d'un rang au suivant (axe +Z, vers la queue)
  const sep = T.D * ecart;                     // écart entre flancs au dos et au ventre
  const Y = new THREE.Vector3(0, 1, 0);
  const out = [];

  // Rang 1 : bouche
  for (let c = 0; c < bouche; c++) {
    // les perles de bouche s'écartent pour laisser passer l'œillet du fermoir, enfilé sur le fil entre elles
    const y = ((bouche - 1) / 2 - c) * pas + (bouche > 1 ? (c < bouche / 2 ? 1 : -1) * ecartBouche / 2 : 0);
    out.push({ t: type, p: [0, +y.toFixed(4), 0], q: quatDe(Y), z: null, r: 1, c, n: bouche,
               l: 'bouche', s: c < bouche / 2 ? 'dos' : 'ventre', a: null });
  }

  // Rangs doublés
  let zFin = 0;
  // rg.b : la face droite quand elle est différente de la gauche (plus courte, plus longue, sans œil…)
  rangs.forEach((rang, i) => { const r = i + 2, z = (i + 1) * pasRang; zFin = z;
   for (const [rg, cotes] of rang.b ? [[rang, [-1]], [rang.b, [1]]] : [[rang, [-1, 1]]]) {
    const m = rg.oeil ? Math.max(1, rg.m || 1) : (rg.m || 0);
    const sections = [
      ...Array(rg.d || 0).fill('dos'),
      ...Array(m).fill(rg.oeil ? 'oeil' : 'ligne'),
      ...Array(rg.v || 0).fill('ventre'),
    ];
    const n = sections.length;
    if (!n) continue;
    const L = n * pas, corde = L * (1 - galbe);
    const th = ouverture(L, corde);
    const R = th ? corde / (2 * Math.sin(th)) : 0;
    // position le long de la colonne (s = longueur d'arc depuis le haut)
    const point = sa => {
      if (!th) return { bombe: 0, y: L / 2 - sa, tx: 0, ty: -1 };
      const phi = th - sa / R;
      return { bombe: R * Math.cos(phi) - R * Math.cos(th), y: R * Math.sin(phi), tx: Math.sin(phi), ty: -Math.cos(phi) };
    };
    const decalY = 0;                                         // colonne centrée sur l'axe du poisson
    for (const cote of cotes) {
      sections.forEach((sec, c) => {
        const k = point((c + 0.5) * pas);
        if (sec === 'oeil' && TO) {
          // perle plate posée à plat sur le flanc (trou vers l'extérieur),
          // fermée par une rocaille par-dessus
          const l = cote < 0 ? 'gauche' : 'droite';
          const xPlate = sep / 2 + k.bombe + T.D * 0.32 + TO.H * 0.5;
          out.push({ t: typeOeil, p: arr(new THREE.Vector3(cote * xPlate, k.y + decalY, z)), q: [0, 0, 0, 1],
                     z: null, r, c, n, l, s: 'oeil', a: null });
          if (TP) out.push({ t: typePupille, p: arr(new THREE.Vector3(cote * (xPlate + TO.H * 0.5 + TP.H * 0.45), k.y + decalY, z)),
                     q: [0, 0, 0, 1], z: null, r, c, n, l, s: 'pupille', a: null });
          return;
        }
        const pos = new THREE.Vector3(cote * (sep / 2 + k.bombe), k.y + decalY, z);
        const dir = new THREE.Vector3(cote * k.tx, k.ty, 0);
        out.push({ t: type, p: arr(pos), q: quatDe(dir), z: null, r, c, n,
                   l: cote < 0 ? 'gauche' : 'droite', s: sec, a: null });
      });
    }
   }
  });

  // Queue : tiges en éventail dans le plan du poisson
  const rQueue = rangs.length + 2;
  const z0 = zFin + pasRang * 0.55;
  for (let k = 0; k < tiges; k++) {
    const ang = (tiges === 1 ? 0 : angleTige * (1 - 2 * k / (tiges - 1))) * DEG;
    const dir = new THREE.Vector3(0, Math.sin(ang), Math.cos(ang));
    for (let j = 0; j < perlesTige; j++) {
      const d = (j + 0.5) * pas;
      out.push({ t: type, p: arr(new THREE.Vector3(0, dir.y * d, z0 + dir.z * d)), q: quatDe(dir),
                 z: null, r: rQueue, c: j, n: perlesTige, l: 'tige' + (k + 1), s: 'ligne', a: null });
    }
  }
  return out;
}

/* Notation poisson : "3/0/1, 2/0/2, 2/(yeux)/2, 2/1/3x2"
   dos / ligne / ventre par flanc ; "(yeux)", "y" ou "o" au milieu = une perle d'œil.
   « 2/1/3|1/1/1 » : face gauche | face droite, quand elles sont différentes.
   Virgules, points, points-virgules ou retours à la ligne séparent les rangs. */
export function lireRangsPoisson(txt) {
  const out = [];
  String(txt).replace(/R\s*\d+\s*:/gi, ' ').split(/[,;.\n]+/).map(t => t.replace(/\s+/g, '')).filter(Boolean).forEach(tok => {
    const fois = tok.match(/x(\d+)$/i), faces = tok.replace(/x\d+$/i, '').split('|').map(t => {
      const m = t.match(/^(\d+)\/(\d+|\(?(?:yeux|oeil|œil|y|o)\)?)\/(\d+)$/i); if (!m) return null;
      const oeil = !/^\d+$/.test(m[2]); return { d: +m[1], m: oeil ? 1 : +m[2], v: +m[3], oeil }; });
    if (faces.length > 2 || faces.some(f => !f)) return;
    for (let i = 0; i < (fois ? +fois[1] || 1 : 1); i++) out.push({ ...faces[0], ...(faces[1] ? { b: { ...faces[1] } } : {}) });
  });
  return out;
}

const ecrireFace = r => `${r.d}/${r.oeil ? '(yeux)' : r.m}/${r.v}`;
export const ecrireRangsPoisson = rangs => rangs.map(r => ecrireFace(r) + (r.b ? '|' + ecrireFace(r.b) : '')).join(', ');

/* --------------------------------------------------------------------------
   ACCESSOIRES MÉTAL (fermoir de porte-clef…)
   Rangés dans le groupe : g.accessoires = [{ type, metal, pos, rot }]
   Point d'accroche à l'origine, l'accessoire part vers -Z (devant la bouche).
   -------------------------------------------------------------------------- */
export const METAUX = { acier: '#b4b6ba', argent: '#d6d8dd', or: '#d8ad4f', bronze: '#a8713d', cuivre: '#c47a4f', noir: '#3a3a3e' };
export const TYPES_ACCESSOIRES = { mousqueton: 'Mousqueton', anneau: 'Anneau porte-clef' };
/* Longueurs usuelles de mousquetons (mm, anneau d'accroche compris) */
export const TAILLES_MOUSQUETON = [10, 12, 14, 18, 22];

class Helice extends THREE.Curve {
  constructor(R, cz, tours = 2) { super(); this.R = R; this.cz = cz; this.tours = tours; }
  getPoint(t, o = new THREE.Vector3()) {
    const a = t * Math.PI * 2 * this.tours;
    return o.set((t - 0.5) * 0.9, this.R * Math.sin(a), this.cz + this.R * Math.cos(a));
  }
}

/* Tube à rayon variable le long d'une courbe plane (plan YZ), section elliptique
   (épaisseur selon X = rayon × aplat). Bouts fermés. */
function tubeVariable(points, rayon, { aplat = 0.8, seg = 64, cotes = 14 } = {}) {
  const courbe = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const X = new THREE.Vector3(1, 0, 0);
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, P = courbe.getPointAt(t), T = courbe.getTangentAt(t);
    const N = new THREE.Vector3().crossVectors(X, T).normalize();
    const r = rayon(t);
    for (let j = 0; j < cotes; j++) {
      const a = j / cotes * Math.PI * 2, cx = r * aplat * Math.sin(a), cn = r * Math.cos(a);
      pos.push(P.x + cx + N.x * cn, P.y + N.y * cn, P.z + N.z * cn);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < cotes; j++) {
    const a = i * cotes + j, b = i * cotes + (j + 1) % cotes, c = a + cotes, d = b + cotes;
    idx.push(a, c, b, b, c, d);
  }
  for (const [i, sens] of [[0, -1], [seg, 1]]) {           // bouchons
    const P = courbe.getPointAt(i / seg), centre = pos.length / 3;
    pos.push(P.x, P.y, P.z);
    for (let j = 0; j < cotes; j++) {
      const a = i * cotes + j, b = i * cotes + (j + 1) % cotes;
      sens < 0 ? idx.push(centre, b, a) : idx.push(centre, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const cacheAcc = new Map(), cacheMetal = new Map();

/* Pièce de métal estampée : contour plan (x, y) extrudé avec arêtes arrondies,
   centrée en épaisseur. epais = épaisseur totale, arrondi = rayon des arêtes. */
function pieceMetal(forme, epais, arrondi) {
  const b = Math.min(arrondi, epais * 0.48);
  const g = new THREE.ExtrudeGeometry(forme, { depth: Math.max(0.01, epais - 2 * b), bevelEnabled: true,
    bevelThickness: b, bevelSize: b * 0.9, bevelSegments: 4, curveSegments: 28 });
  g.translate(0, 0, -(epais - 2 * b) / 2);
  return g;
}
/* Contour d'un ruban de largeur variable autour d'une ligne médiane (bouts arrondis) */
function ruban(points, largeur, n = 90) {
  const c = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  const g = [], d = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, P = c.getPointAt(t), T = c.getTangentAt(t), w = largeur(t) / 2;
    g.push(new THREE.Vector2(P.x - T.y * w, P.y + T.x * w));
    d.push(new THREE.Vector2(P.x + T.y * w, P.y - T.x * w));
  }
  const bout = (P, T, w, sens) => {                    // demi-cercle au bout
    const pts = [];
    for (let k = 1; k < 8; k++) {
      const a = sens * k / 8 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      pts.push(new THREE.Vector2(P.x + (-T.y * ca + T.x * sa) * w, P.y + (T.x * ca + T.y * sa) * w));
    }
    return pts;
  };
  const Pf = c.getPointAt(1), Tf = c.getTangentAt(1), P0 = c.getPointAt(0), T0 = c.getTangentAt(0);
  const pts = [...g, ...bout(Pf, Tf, largeur(1) / 2, 1), ...d.reverse(), ...bout(P0, T0.clone().negate(), largeur(0) / 2, 1)];
  return new THREE.Shape(pts);
}

/* Mousqueton (pince de homard) relevé point par point sur ta photo.
   Unités : longueur du fermoir ≈ 1.1 (anneau compris), puis mis à l'échelle (taille en mm).
   Repère photo : u vers la boucle, v vers le haut, origine = centre de l'anneau d'accroche. */
const MOUSQ = (() => {
  const c = [0.654, 0.373], Ro = 0.25, Ri = 0.19;
  const arc = (r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => {
    const a = (a0 + (a1 - a0) * i / n) * DEG; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  });
  return {
    // boucle + corps en une pièce (contour fermé ; l'ouverture est fermée par le doigt)
    corps: [...arc(Ro, 133, -95, 26),
      [0.56, 0.095], [0.46, 0.06], [0.35, 0.025], [0.22, -0.015], [0.1, -0.05], [0.03, -0.062], [0, 0], [0.02, 0.06],
      [0.07, 0.11], [0.14, 0.2], [0.2, 0.275], [0.235, 0.318], [0.27, 0.31], [0.35, 0.272], [0.44, 0.238], [0.53, 0.212],
      ...arc(Ri, -112, 133, 26)],
    doigt: [[0.462, 0.556], [0.345, 0.462], [0.262, 0.348]],         // gâchette
    nuque: [[0.05, 0.0], [0.2, 0.09], [0.4, 0.125]],                  // renflement torsadé près de l'anneau
    ergot: [[0.40, 0.025], [0.47, -0.055], [0.54, -0.105]],             // appui du pouce
    // œillet (rayons ext / int avant arrondi) : relevé sur le petit (12 mm) et le grand (≈ 18 mm)
    oeillet: taille => { const t = Math.min(1, Math.max(0, (taille - 12) / 6)); return [0.095 - 0.014 * t, 0.07 - 0.016 * t]; },
    angle: Math.atan2(c[1], c[0]),                                    // inclinaison anneau -> boucle
    long: 1.107,
  };
})();

function geosMousqueton(taille) {
  const k = taille / MOUSQ.long, ca = Math.cos(-MOUSQ.angle), sa = Math.sin(-MOUSQ.angle);
  // redresse le fermoir : l'axe anneau -> centre de boucle devient l'axe x
  const P = ([u, v]) => new THREE.Vector2((u * ca - v * sa) * k, (u * sa + v * ca) * k);
  const b = 0.017 * k;                                   // arrondi des arêtes
  const geos = [];
  const corps = new THREE.Shape(MOUSQ.corps.map(P));
  geos.push(pieceMetal(corps, 0.085 * k, b));
  const rub = (pts, l0, l1, ep) => {
    const pp = pts.map(P);
    return pieceMetal(ruban(pp.map(v => [v.x, v.y]), t => (l0 + (l1 - l0) * t) * k), ep * k, Math.min(b, ep * k * 0.45));
  };
  geos.push(rub(MOUSQ.nuque, 0.1, 0.045, 0.13));         // plus épais que le corps : donne le volume
  geos.push(rub(MOUSQ.doigt, 0.035, 0.035, 0.05));
  geos.push(rub(MOUSQ.ergot, 0.045, 0.03, 0.055));
  const [rOe, rIn] = MOUSQ.oeillet(taille);
  const an = new THREE.Shape(); an.absarc(0, 0, rOe * k, 0, Math.PI * 2, false);
  const tr = new THREE.Path(); tr.absarc(0, 0, rIn * k, 0, Math.PI * 2, true); an.holes.push(tr);
  geos.trouOeillet = rIn * k - b * 0.9;                 // rayon utile du trou
  geos.push(pieceMetal(an, 0.075 * k, b));
  return geos;
}

const RAYON_FIL = 0.16;
/* Créoles de boucles d'oreilles (d'après ta photo, à l'échelle des anneaux de 10 mm) :
   - « creole » : créole ouverte Ø ≈ 40 mm, fil 0,8 mm, boule de 3 mm d'un côté, tige de 10 mm et poussoir de l'autre ;
   - « creole-charniere » : petite créole à charnière Ø ≈ 20 mm, tube de 2 mm, charnière en haut.
   Dans le plan YZ, centre en z = -R : le bas de l'anneau en z = 0, là où pend la breloque. */
function geosCreole(type, D) {
  const geos = [], charniere = type === 'creole-charniere';
  D = D || (charniere ? 12 : 25);
  const r = charniere ? 0.75 : 0.35, R = D / 2 - r;
  const pt = phi => new THREE.Vector3(0, R * Math.sin(phi), -R + R * Math.cos(phi));     // phi = 0 en bas
  if (charniere) {
    // anneau fermé à charnière (tes réf.) : le bas, visible, est épais ; la partie qui passe dans l'oreille (en haut) est un fil fin
    const arc = (p0, p1, rr, n = 64) => { const c = new THREE.Curve(); c.getPoint = u => pt(p0 + (p1 - p0) * u); return new THREE.TubeGeometry(c, n, rr, 16, false); };
    const fin = Math.max(0.28, r * 0.4), aA = Math.PI * 0.72, aB = Math.PI * 1.28;          // fil fin sur ≈ 100° en haut
    geos.push(arc(aB - Math.PI * 2, aA, r, 96));                                              // corps épais
    geos.push(arc(aA, aB, fin, 32));                                                          // fil d'oreille
    for (const [a, k] of [[aA, 1.12], [aB, 1.0]]) { const e = new THREE.SphereGeometry(r * k, 18, 14); e.translate(...pt(a).toArray()); geos.push(e); }   // bouts arrondis : charnière d'un côté, clic de l'autre
    const ax = new THREE.CylinderGeometry(fin * 0.9, fin * 0.9, r * 2.6, 12); ax.rotateZ(Math.PI / 2); ax.translate(...pt(aA).toArray()); geos.push(ax);  // axe de la charnière
    return geos;
  }
  // comme ta photo : cercle presque complet (≈ 300°), la tige part en haut, tout droit dans le prolongement de l'arc,
  // la boule ferme l'autre bout ≈ 60° plus loin ; la breloque pend en bas (z = 0) ; papillon tout près de l'anneau
  const a0 = Math.PI, a1 = -Math.PI * 2 / 3;
  const courbe = new THREE.Curve(); courbe.getPoint = u => pt(a0 + (a1 - a0) * u);
  geos.push(new THREE.TubeGeometry(courbe, 120, r, 12, false));
  const boule = new THREE.SphereGeometry(Math.max(1.0, r * 2.6), 20, 16); boule.translate(...pt(a1).toArray()); geos.push(boule);
  const pT = pt(a0), dir = new THREE.Vector3(0, -1, 0), L = Math.max(8, D * 0.45);          // tangente en haut : horizontale
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const rt = r * 0.7;                                       // la partie droite (dans l'oreille) est plus fine que l'arc
  const tige = new THREE.CylinderGeometry(rt, r, L, 12); tige.applyQuaternion(q); tige.translate(...pT.clone().add(dir.clone().multiplyScalar(L / 2)).toArray()); geos.push(tige);
  const bout = new THREE.SphereGeometry(rt, 10, 8); bout.translate(...pT.clone().add(dir.clone().multiplyScalar(L)).toArray()); geos.push(bout);
  // poussoir papillon : plaquette et deux boucles roulées vers l'anneau, à ≈ 1/3 de la tige
  const pP = pT.clone().add(dir.clone().multiplyScalar(L * 0.32));
  const disque = new THREE.CylinderGeometry(1.5, 1.5, 0.45, 22); disque.applyQuaternion(q); disque.translate(...pP.toArray()); geos.push(disque);
  for (const s of [-1, 1]) {
    const g = new THREE.TorusGeometry(0.85, 0.32, 10, 24, Math.PI * 1.6); g.rotateZ(Math.PI * 0.7); g.rotateY(Math.PI / 2);
    g.translate(...pP.clone().add(dir.clone().multiplyScalar(-0.75)).add(new THREE.Vector3(0, 0, s * 0.85)).toArray()); geos.push(g); }
  return geos;
}
function geosAccessoire(type, taille = 12) {
  const cle = type + '@' + taille;
  if (cacheAcc.has(cle)) return cacheAcc.get(cle);
  const geos = [];
  if (type === 'mousqueton') {
    // Comme sur ta photo : l'œillet est enfilé sur le fil entre les 2 perles de bouche (fil selon Y).
    // Le fermoir est donc dans le plan XZ : vu par la tranche quand le poisson montre son flanc.
    const pieces = geosMousqueton(taille);
    const zE = -(pieces.trouOeillet - RAYON_FIL);       // le fil repose en haut du trou
    const versPoisson = new THREE.Matrix4().set(0, -1, 0, 0,  0, 0, 1, 0,  -1, 0, 0, 0,  0, 0, 0, 1);
    for (const g of pieces) {
      g.applyMatrix4(versPoisson);                      // long du fermoir -> -Z, travers -> X, épaisseur -> Y
      g.translate(0, 0, zE);
      g.computeVertexNormals();
      geos.push(g);
    }
  } else if (type === 'creole' || type === 'creole-charniere') {   // boucles d'oreilles : la breloque pend au bas de la créole (z = 0)
    geos.push(...geosCreole(type, taille));
  } else if (type === 'mousqueton-pivot') {                // chaîne de sac : mousqueton porte-clés à chaque bout
    const r = geosMousquetonPivot(taille || 34); geos.push(...(r.geos || r));
  } else if (type === 'anneau-ressort') {                 // fermoir rond (comme pour le bundle) : la breloque pend à son œillet du bas
    const r = geosAnneauRessort(taille || 15), dz = -0.2 - r.attache.centre;
    for (const g of r.geos) { const c = g.clone(); c.translate(0, 0, dz); geos.push(c); }
  } else if (type === 'fermoir-s') {                     // fermoir S (fil plié), la pièce pend à la boucle du bas
    geos.push(...geosFermoirS(taille || 14));
  } else if (type === 'manille') {                       // manille (porte-clés) : la breloque pend au bas de l'arceau
    geos.push(...geosManille(taille || 24));
  } else if (type === 'anneau') {
    const R = Math.max(7.5, taille / 2);
    geos.push(new THREE.TubeGeometry(new Helice(R, -R + 0.2), 160, 0.45, 8, false));
  }
  cacheAcc.set(cle, geos);
  return geos;
}
/* Fermoir S, hauteur H (≈ 14 mm sur ta photo, comme le petit fermoir breloque) : fil ≈ 0,09 H, deux boucles en goutte,
   largeur ≈ 0,6 H. Plan YZ, bas de la boucle du bas à l'origine, le S monte vers -Z. */
function geosFermoirS(H) {
  // relevé sur ta photo : la boucle du bas (arrondie, sa jambe remonte droit jusqu'au bout ouvert) ; la boucle du haut a la même forme,
  // tournée d'un demi-tour, sa jambe descend droit… puis revient contre la diagonale : elle est fermée
  const W = 0.6 * H, r = Math.max(0.28, 0.034 * H);
  const B = [[-0.23, 0.33], [-0.31, 0.21], [-0.31, 0.11], [-0.24, 0.035], [-0.04, 0.005], [0.18, 0.015], [0.33, 0.06], [0.40, 0.16], [0.38, 0.33], [0.36, 0.52], [0.43, 0.63]];
  const sym = ([y, h]) => [-y, 1 - h];
  // boucle du haut : même forme, tournée, plus serrée (largeur × 0,62) : sa jambe passe contre la diagonale (fermée) et son bout s'écarte vers l'extérieur comme celui du bas
  // boucle du haut : exactement la boucle du bas tournée d'un demi-tour (même taille, symétrique) ; seule sa jambe revient
  // contre la diagonale pour fermer, et son petit bout ressort vers l'extérieur
  const haut = B.map(sym).reverse();                                     // [bout, jambe…, haut de la boucle…, départ de la diagonale]
  const P = [[-0.31, 0.37], [-0.21, 0.44], [-0.31, 0.53], ...haut.slice(2), [0.04, 0.51], ...B];
  const c = new THREE.CatmullRomCurve3(P.map(([y, h]) => new THREE.Vector3(0, -y * W, -h * H)), false, 'centripetal');   // -y : vu comme sur la photo
  const g = [new THREE.TubeGeometry(c, 260, r, 10, false)];
  for (const [y, h] of [P[0], P[P.length - 1]]) { const e = new THREE.SphereGeometry(r, 10, 8); e.scale(1, 1, 0.6); e.translate(0, -y * W, -h * H); g.push(e); }
  return g;
}
/* Manille, hauteur H (≈ 24 mm sur ta photo à côté du mousqueton porte-clés de 34 mm) : arceau en U (fil ≈ 0,16 H, ouverture ≈ 0,54 H),
   deux oreilles en haut, axe vissé avec sa patte percée d'un côté. Plan YZ, bas de l'arceau à l'origine, vers -Z. */
function geosManille(H) {
  const r = 0.085 * H, g = [];
  // arceau en oméga (comme ta photo) : rond et plus large que l'écart des oreilles, avec un col sous chaque oreille
  const Rb = 0.42, ye = 0.25, zc = 0.42, zN = zc + Math.sqrt(Rb * Rb - ye * ye);   // haut du cercle rejoint aux oreilles
  const P = [[-ye, 0.86], [-ye * 0.98, 0.80]];
  const t0 = Math.atan2(ye, zN - zc), tl = 2 * Math.PI - 2 * t0;            // angle compté depuis le haut du cercle, on fait le tour par le bas
  for (let k = 1; k < 32; k++) { const t = Math.abs(t0) + tl * k / 32; P.push([-Rb * Math.sin(t), zc + Rb * Math.cos(t)]); }
  P.push([ye * 0.98, 0.80], [ye, 0.86]);
  const pts = P.map(([y, h]) => new THREE.Vector3(0, y * H, -h * H));
  // le bas du cercle touche z = -r : on décale tout
  const zMin = Math.min(...pts.map(p => -p.z)); pts.forEach(p => { p.z = p.z + zMin - r; });
  g.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, r, 14, false));
  const yE = 0.25 * H, zP = pts[0].z;
  for (const s of [-1, 1]) { const o = new THREE.TorusGeometry(r * 1.05, r * 0.85, 12, 24); o.rotateX(Math.PI / 2); o.translate(0, s * yE, zP); g.push(o); }   // oreilles (axe selon Y)
  const ax = new THREE.CylinderGeometry(0.06 * H, 0.06 * H, 2 * yE + 0.12 * H, 16); ax.translate(0, 0.03 * H, zP); g.push(ax);                       // axe (selon Y)
  const tete = new THREE.SphereGeometry(0.075 * H, 14, 10); tete.scale(0.6, 1, 1); tete.translate(0, -yE - 0.04 * H, zP); g.push(tete);
  const bague = new THREE.TorusGeometry(0.075 * H, 0.025 * H, 8, 20); bague.rotateX(Math.PI / 2); bague.translate(0, yE + 0.09 * H, zP); g.push(bague);
  const patte = new THREE.BoxGeometry(0.05 * H, 0.16 * H, 0.17 * H); patte.translate(0, yE + 0.2 * H, zP); g.push(patte);                          // patte percée
  const trou = new THREE.TorusGeometry(0.035 * H, 0.012 * H, 6, 16); trou.rotateY(Math.PI / 2); trou.translate(0.026 * H, yE + 0.21 * H, zP); g.push(trou);
  return g;
}
/* Fermoir rond à ressort (anneau marin), diamètre extérieur D (mm), proportions relevées sur ta photo :
   tube ≈ 0,1 D, trou ≈ 0,58 D, petits œillets ≈ 3 mm. Plan YZ, bas de l'anneau à l'origine.
   Les breloques pendent à l'œillet du bas (comme sur la photo du sac) ; l'œillet du haut prend la pièce suivante. */
function geosAnneauRessort(D) {
  const R = 0.4 * D, r = 0.1 * D, geos = [];
  const tore = new THREE.TorusGeometry(R, r, 18, 56); tore.rotateY(Math.PI / 2); tore.translate(0, 0, -R); geos.push(tore);
  const pt = phi => new THREE.Vector3(0, R * Math.sin(phi), -R + R * Math.cos(phi));
  const rad = phi => new THREE.Vector3(0, Math.sin(phi), Math.cos(phi));
  const tan = phi => new THREE.Vector3(0, Math.cos(phi), -Math.sin(phi));
  const Re = Math.max(1.0, 0.085 * D), re = Math.max(0.28, 0.03 * D);   // œillets ≈ 3 mm
  const bague = phi => {                                   // double collerette autour de l'anneau
    for (const d of [-0.42, 0.42]) {
      const g = new THREE.TorusGeometry(r * 1.12, r * 0.32, 10, 24);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan(phi)));
      g.translate(...pt(phi).add(tan(phi).multiplyScalar(d * r)).toArray()); geos.push(g);
    }
  };
  const oeillet = (phi, axe = null) => {                   // petit anneau soudé, axe = normale de son plan
    bague(phi);
    const g = new THREE.TorusGeometry(Re, re, 10, 28);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axe || tan(phi)));
    const c = pt(phi).add(rad(phi).multiplyScalar(r * 1.25 + Re * 0.8));
    g.translate(...c.toArray()); geos.push(g);
    return c;
  };
  const haut = oeillet(Math.PI);                           // reçoit le mousqueton
  oeillet(Math.PI * 0.55);
  const bas = oeillet(0, new THREE.Vector3(1, 0, 0));      // porte les breloques (plan YZ)
  // tirette à bille
  const phiT = Math.PI * 1.38; bague(phiT);
  const tige = new THREE.CylinderGeometry(0.03 * D, 0.03 * D, 0.22 * D, 10);
  tige.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), rad(phiT)));
  tige.translate(...pt(phiT).add(rad(phiT).multiplyScalar(r + 0.11 * D)).toArray()); geos.push(tige);
  const bille = new THREE.SphereGeometry(0.055 * D, 14, 10);
  bille.translate(...pt(phiT).add(rad(phiT).multiplyScalar(r + 0.23 * D)).toArray()); geos.push(bille);
  return { geos, haut: haut.z, attache: { centre: bas.z, rayon: Re } };
}

/* Mousqueton porte-clés pivotant, longueur L (≈ 34 mm sur tes photos) :
   anneau tournant Ø ≈ 0,38 L, émerillon, boîtier riveté ≈ 0,31 L de large, boucle à doigt ≈ 0,32 L de large.
   Plan YZ, bas de l'anneau à l'origine ; les breloques pendent à l'anneau. */
function geosMousquetonPivot(L) {
  const geos = [];
  const R1 = 0.167 * L, r1 = 0.021 * L;
  const anneau = new THREE.TorusGeometry(R1, r1, 14, 48); anneau.rotateY(Math.PI / 2); anneau.translate(0, 0, -R1); geos.push(anneau);
  let z = -2 * R1 + r1 * 0.5;
  const axe = new THREE.CylinderGeometry(0.035 * L, 0.04 * L, 0.06 * L, 16); axe.rotateX(Math.PI / 2); axe.translate(0, 0, z - 0.03 * L); geos.push(axe);
  z -= 0.06 * L;
  const disque = new THREE.CylinderGeometry(0.07 * L, 0.07 * L, 0.025 * L, 22); disque.rotateX(Math.PI / 2); disque.translate(0, 0, z - 0.0125 * L); geos.push(disque);
  z -= 0.025 * L;
  const hB = 0.19 * L, lB = 0.31 * L;
  const boitier = new RoundedBoxGeometry(0.13 * L, lB, hB, 3, 0.02 * L); boitier.translate(0, 0, z - hB / 2); geos.push(boitier);
  const rivet = new THREE.CylinderGeometry(0.03 * L, 0.03 * L, 0.14 * L, 14); rivet.rotateZ(Math.PI / 2); rivet.translate(0, lB * 0.28, z - hB * 0.5); geos.push(rivet);
  z -= hB;
  // boucle allongée (stade) : côté gauche fixe + arrondi, côté droit = doigt mobile
  const rr = 0.028 * L, w = 0.16 * L - rr, lg = 0.19 * L, pts = [];
  pts.push(new THREE.Vector3(0, -w, z + 0.02 * L));
  for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector3(0, -w, z - lg * i / 6));
  for (let i = 1; i < 12; i++) { const a = Math.PI * i / 12; pts.push(new THREE.Vector3(0, -w * Math.cos(a), z - lg - w * Math.sin(a))); }
  pts.push(new THREE.Vector3(0, w, z - lg)); pts.push(new THREE.Vector3(0, w, z - lg + 0.04 * L));
  geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 90, rr, 12, false));
  const doigt = new THREE.CylinderGeometry(rr * 0.85, rr * 0.85, lg - 0.06 * L, 10); doigt.rotateX(Math.PI / 2);
  doigt.translate(0, w, z - lg / 2 + 0.005 * L); geos.push(doigt);
  return { geos, haut: z - lg - w, attache: { centre: -R1, rayon: R1 } };
}
const cacheAccroche = new Map();
function geosPiece(pc) {                                   // géométries réutilisées (pas recréées à chaque rendu)
  const cle = pc.type + '@' + (pc.taille || 0);
  if (!cacheAccroche.has(cle)) cacheAccroche.set(cle,
    pc.type === 'anneau-ressort' ? geosAnneauRessort(pc.taille || 15)
    : pc.type === 'mousqueton-pivot' ? geosMousquetonPivot(pc.taille || 33) : null);
  return cacheAccroche.get(cle);
}
export function piecesAccroche(pieces) {                   // empile les pièces de bas en haut
  let z = 0; const out = [];
  pieces.forEach((pc, i) => {
    const g = geosPiece(pc);
    if (!g) return;
    out.push({ ...pc, z, geos: g.geos, attache: g.attache, haut: g.haut });
    z += g.haut;
  });
  return out;
}

function matMetal(metal) {
  const hex = METAUX[metal] || metal || METAUX.argent;
  if (!cacheMetal.has(hex)) cacheMetal.set(hex, new THREE.MeshPhysicalMaterial({
    color: hex, metalness: 1, roughness: 0.18, clearcoat: 0.4, clearcoatRoughness: 0.1 }));
  return cacheMetal.get(hex);
}

/* Fil métallique de la queue : depuis le dernier rang de chaque flanc, les fils
   se rejoignent en V au départ des tiges puis traversent chaque tige jusqu'à la pointe. */
export function cheminsFil(g) {
  const P = b => new THREE.Vector3().fromArray(b.p);
  if (g.technique === 'lettres' || g.technique === 'pampille' || g.technique === 'chaine') return [[new THREE.Vector3(0, 0, 0.3), new THREE.Vector3(0, 0, g.finFil || 0)]];
  const flancs = g.perles.filter(b => b.l === 'gauche' || b.l === 'droite');
  if (!flancs.length) return [];
  const rMax = Math.max(...flancs.map(b => b.r));
  const bout = cote => {
    const rang = flancs.filter(b => b.r === rMax && b.l === cote);
    return rang.find(b => b.s === 'ligne') || rang[Math.floor(rang.length / 2)];
  };
  const colonne = g.perles.filter(b => b.l === 'colonne').sort((a, b) => a.p[2] - b.p[2]);
  const ends = colonne.length ? [P(colonne[colonne.length - 1])] : [bout('gauche'), bout('droite')].filter(Boolean).map(P);
  const tiges = [...new Set(g.perles.filter(b => /^tige/.test(b.l || '')).map(b => b.l))].sort();
  const chemins = [];
  const bouche = g.perles.filter(b => b.l === 'bouche').map(P).sort((a, b) => a.y - b.y);
  if (bouche.length > 1) chemins.push([bouche[0], bouche[bouche.length - 1]]);
  tiges.forEach((nom, k) => {
    const perles = g.perles.filter(b => b.l === nom).sort((a, b) => a.c - b.c).map(P);
    if (!perles.length) return;
    const dir = perles.length > 1 ? perles[1].clone().sub(perles[0]) : new THREE.Vector3(0, 0, 1.4);
    const depart = perles[0].clone().addScaledVector(dir, -0.5);
    const pointe = perles[perles.length - 1].clone().addScaledVector(dir, 0.75);
    const origine = ends[k % ends.length];
    chemins.push([origine, depart, ...perles, pointe].filter(Boolean));
  });
  if (!tiges.length && ends.length === 2) {
    const milieu = ends[0].clone().add(ends[1]).multiplyScalar(0.5); milieu.z += 1.2;
    chemins.push([ends[0], milieu, ends[1]]);
  }
  return chemins;
}
/* Petites boucles du fil au bout de chaque arête (comme sur ta photo) */
export function bouclesArete(g) {
  const bouts = new Map();
  for (const b of g.perles) if (b.l === 'arete-g' || b.l === 'arete-d') {
    const cle = b.l + b.r, cur = bouts.get(cle);
    if (!cur || Math.abs(b.p[1]) > Math.abs(cur.p[1])) bouts.set(cle, b);
  }
  return [...bouts.values()].map(b => {
    const s = Math.sign(b.p[1]), T = typePerle(b.t);
    return new THREE.Vector3(b.p[0], b.p[1] + s * (T.H * 0.5 + 0.38), b.p[2]);
  });
}
function geoFil(points, rayon = RAYON_FIL) {
  const chemin = new THREE.CurvePath();
  for (let i = 0; i < points.length - 1; i++) chemin.add(new THREE.LineCurve3(points[i], points[i + 1]));
  return new THREE.TubeGeometry(chemin, points.length * 12, rayon, 6, false);
}

export function construireAccessoire(acc) {
  const o = new THREE.Group();
  const mat = matMetal(acc.metal);
  for (const g of geosAccessoire(acc.type, acc.taille || 12)) o.add(new THREE.Mesh(g, mat));
  return o;
}

/* Une simple rangée droite (= nappe d'une seule rangée) */
export const genRangee = ({ type, n = 8, trou = 'long', serrage } = {}) =>
  genNappe({ type, rangs: [n], trou, serrage });

/* Analyse "4,6,8x3,10" -> [4,6,8,8,8,10] */
export function lireRangs(txt) {
  const out = [];
  String(txt).split(/[,;\s]+/).filter(Boolean).forEach(tok => {
    const m = tok.match(/^(\d+)(?:x(\d+))?$/i);
    if (m) for (let i = 0; i < (+m[2] || 1); i++) out.push(+m[1]);
  });
  return out;
}

/* --------------------------------------------------------------------------
   4. MODÈLE
   { version, nom, zones:[{id,nom,defaut:ref,repere:'#hex'}],
     groupes:[{id,nom,pos:[x,y,z],rot:[°x,°y,°z],cache?,perles:[…]}] }
   Configuration client : { dos:'REF', ventre:'REF', … }
   -------------------------------------------------------------------------- */
export function nouvelId(prefixe = 'g') {
  return prefixe + '-' + Math.random().toString(36).slice(2, 8);
}

/* Modèle d'exemple : le poisson Bona Nodi (flancs doublés, ligne de queue, 2 tiges, mousqueton). */
export const PATRON_DEMO = '3/0/1, 2/0/2, 2/(yeux)/2, 3/0/2, 2/1/2, 2/1/3, 2/1/3, 2/1/2, 2/1/2, 1/1/2, 1/1/2, 1/1/1, 1/1/1, 1/1/0';
export const OPTIONS_POISSON_DEMO = { bouche: 2, tiges: 2, perlesTige: 5, angleTige: 30, galbe: 0.07, ecart: 0.62,
  typeOeil: 'plate-6', typePupille: 'rocaille-11' };

/* Zones par partie : { dos, ligne, ventre } -> id de zone ; oeil = ref de couleur fixe */
export function zonerPoisson(perles, { dos = 'dos', ligne = 'queue', ventre = 'ventre', oeil = null, bouche = undefined, yeux = null, pupille = undefined, arete = undefined } = {}) {
  perles.forEach(b => {
    if (b.l === 'bouche' && bouche !== undefined) { b.z = bouche; return; }
    if (b.s === 'pupille') { b.z = pupille !== undefined ? pupille : (yeux || ligne); return; }
    if (b.s === 'oeil' && yeux) { b.z = yeux; return; }
    if (b.s === 'oeil') {
      if (oeil) { b.z = null; b.k = oeil; } else b.z = ligne ?? null;   // sans couleur d'œil : suit la ligne
      return;
    }
    b.z = ({ dos, ligne, ventre, arete: arete !== undefined ? arete : ligne })[b.s] ?? null;
  });
  return perles;
}

/* Arête de poisson : même tête que le poisson (rangs de tête), puis une colonne d'une perle
   avec des arêtes de part et d'autre, et la queue en tiges.
   aretes : perles par côté pour chaque arête, ex. [2, 2, 2]
   colonne : perles de colonne { avant, entre, apres } */
export const PATRON_TETE_ARETE = '3/0/1, 2/0/2, 2/(yeux)/2, 3/0/2, 2/1/2';
export function genArete({ type = 'rocaille-11', rangs = lireRangsPoisson(PATRON_TETE_ARETE), aretes = [2, 2, 2],
                           colonne = { avant: 1, entre: 1, apres: 2 }, tiges = 2, perlesTige = 5, angleTige = 30, ...tete } = {}) {
  const T = typePerle(type);
  const out = genPoisson({ type, rangs, tiges: 0, ...tete });
  const pasRang = T.D * 0.92 * (tete.serrage || 1);
  const pasCol = T.H * 1.04, pasArete = T.H * 1.04;
  const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);
  let z = rangs.length * pasRang + pasRang * 0.5 + pasCol * 0.5;
  let r = rangs.length + 2, n = 0;
  const vertebre = () => {
    out.push({ t: type, p: [0, 0, +z.toFixed(4)], q: quatDe(Z), z: null, r, c: n++, n: 0, l: 'colonne', s: 'arete', a: null });
    const zz = z; z += pasCol; return zz;
  };
  for (let i = 0; i < (colonne.avant ?? 1); i++) vertebre();
  aretes.forEach((nb, k) => {
    const za = vertebre();
    for (const cote of [-1, 1]) for (let j = 0; j < nb; j++) {
      const y = cote * (T.D * 0.46 + (j + 0.5) * pasArete);
      out.push({ t: type, p: [0, +y.toFixed(4), +za.toFixed(4)], q: quatDe(Y), z: null, r: r + k, c: j, n: nb,
                 l: cote < 0 ? 'arete-d' : 'arete-g', s: 'arete', a: null });
    }
    if (k < aretes.length - 1) for (let i = 0; i < (colonne.entre ?? 1); i++) vertebre();
  });
  for (let i = 0; i < (colonne.apres ?? 2); i++) vertebre();
  const rQueue = r + aretes.length;
  const z0 = z - pasCol * 0.5 + 0.2;
  for (let k = 0; k < tiges; k++) {
    const ang = (tiges === 1 ? 0 : angleTige * (1 - 2 * k / (tiges - 1))) * DEG;
    const dir = new THREE.Vector3(0, Math.sin(ang), Math.cos(ang));
    for (let j = 0; j < perlesTige; j++) {
      const d = (j + 0.5) * T.H * 1.04;
      out.push({ t: type, p: arr(new THREE.Vector3(0, dir.y * d, z0 + dir.z * d)), q: quatDe(dir),
                 z: null, r: rQueue, c: j, n: perlesTige, l: 'tige' + (k + 1), s: 'arete', a: null });
    }
  }
  return out;
}

export function modeleDemo() {
  const rangs = lireRangsPoisson(PATRON_DEMO);
  const perles = zonerPoisson(genPoisson({ type: 'rocaille-11', rangs, ...OPTIONS_POISSON_DEMO }),
    { bouche: 'bouche', yeux: 'yeux', pupille: 'pupille' });
  return {
    version: 11, nom: 'Petit poisson', slug: 'poisson-sardine', unite: 'mm',
    zones: [
      { id: 'dos',     nom: 'Dos',     defaut: '#PR-ex27', defautNom: 'argent 1', repere: '#3b82c4', categorie: 'rocaille' },
      { id: 'ventre',  nom: 'Ventre',  defaut: '#PR-ex14', defautNom: 'bleu 2',   repere: '#e0a43a', categorie: 'rocaille' },
      { id: 'queue',   nom: 'Queue',   defaut: '#PR-ex15', defautNom: 'bleu 3',   repere: '#c4467a', categorie: 'rocaille' },
      { id: 'yeux',    nom: 'Yeux (perle plate)', defaut: '#PV-ex01', defautNom: 'plate noir', repere: '#8a5cd1',
        groupe: 'Yeux', libelle: 'Perle plate', categorie: 'verre|heishi', choixNoms: ['plate noir', 'plate noire', 'plate blanche', 'plate blanc'],
        double: { t: 'plate-4', k: '#PV-ex04', kNom: 'plate blanche 4 mm' } },
      { id: 'pupille', nom: 'Yeux (rocaille)',    defaut: '#PR-ex27', defautNom: 'argent 1',   repere: '#2fa3b5',
        groupe: 'Yeux', libelle: 'Centre', categorie: 'rocaille' },
      { id: 'bouche',  nom: 'Bouche',  defaut: '#PR-ex05', defautNom: 'orange 1', repere: '#3aa776', categorie: 'rocaille' },
    ],
    prix: 15, bij_ref: '#BIJ-001',          // prix de base = pv du bijou #BIJ-001 (15 € par défaut si non lu)
    options: [
      { id: 'fermoir', type: 'fermoir', nom: 'Fermoir', defaut: '#FB001',
        choix: [{ ref: '#FB001', libelle: 'Petit', supplement: 0 }, { ref: '#FB002', libelle: 'Grand', supplement: 0 }] },
      { id: 'etoile', type: 'perle', nom: 'Perle étoile', perle: 'etoile-8', categorie: 'étoile', supplement: 0.5 },
      { id: 'accroche', type: 'accroche', nom: 'Porte-clés & bundle',
        choix: [
          { id: 'pivot', libelle: 'Mousqueton', pieces: ['#MP-ex01'], supplement: 2 },
          { id: 'rond', libelle: 'Rond', pieces: ['#FR-ex01'], supplement: 1.5 },
          { id: 'mini-rond', libelle: 'Mini rond', pieces: ['#FR-ex02'], supplement: 1 },
          { id: 'rond-pivot', libelle: 'Mousqueton + rond', pieces: ['#FR-ex01', '#MP-ex01'], supplement: 3.5 },
        ],
        // offre : le fermoir rond est offert dès 2 breloques à 15 € (le client reste libre de prendre un autre porte-clés)
        offre: { active: true, libelle: 'Fermoir rond offert', min: 2, prixMin: 15, piece: '#FR-ex01', remise: 1.5 } },
    ],
    groupes: [
      { id: 'g-poisson', nom: 'Poisson', technique: 'poisson', patron: PATRON_DEMO, type: 'rocaille-11',
        options: { ...OPTIONS_POISSON_DEMO }, pos: [0, 0, 0], rot: [0, 0, 0],
        accessoires: [{ ref: '#FB001', type: 'mousqueton', metal: 'argent', taille: 12, pos: [0, 0, 0], rot: [0, 0, 0] }],
        fil: { actif: true, metal: 'argent' },
        perles },
    ],
  };
}

export const OPTIONS_ARETE_DEMO = { bouche: 2, tiges: 2, perlesTige: 5, angleTige: 30, galbe: 0.07, ecart: 0.62,
  typeOeil: 'plate-6', typePupille: 'rocaille-11', aretes: [2, 2, 2], colonne: { avant: 1, entre: 1, apres: 2 } };
export function modeleAreteDemo() {
  const perles = zonerPoisson(genArete({ type: 'rocaille-11', rangs: lireRangsPoisson(PATRON_TETE_ARETE), ...OPTIONS_ARETE_DEMO }),
    { bouche: 'bouche', yeux: 'yeux', pupille: 'pupille', ligne: 'queue', arete: 'arete' });
  return {
    version: 11, nom: 'Arête', unite: 'mm', slug: 'arete',
    zones: [
      { id: 'dos',     nom: 'Tête (dos)',    defaut: '#PR-ex27', defautNom: 'argent 1', repere: '#3b82c4', categorie: 'rocaille' },   // comme le petit poisson
      { id: 'ventre',  nom: 'Tête (ventre)', defaut: '#PR-ex14', defautNom: 'bleu 2',   repere: '#e0a43a', categorie: 'rocaille' },
      { id: 'queue',   nom: 'Queue',         defaut: '#PR-ex15', defautNom: 'bleu 3',   repere: '#d4572e', categorie: 'rocaille' },
      { id: 'arete',   nom: 'Arête',         defaut: '#PR-ex27', defautNom: 'argent 1', repere: '#c4467a', categorie: 'rocaille' },
      { id: 'yeux',    nom: 'Yeux (perle plate)', defaut: '#PV-ex01', defautNom: 'plate noir', repere: '#8a5cd1',
        groupe: 'Yeux', libelle: 'Perle plate', categorie: 'verre|heishi', choixNoms: ['plate noir', 'plate noire', 'plate blanche', 'plate blanc'],
        double: { t: 'plate-4', k: '#PV-ex04', kNom: 'plate blanche 4 mm' } },
      { id: 'pupille', nom: 'Yeux (rocaille)', defaut: '#PR-ex27', defautNom: 'argent 1', repere: '#2fa3b5',
        groupe: 'Yeux', libelle: 'Centre', categorie: 'rocaille' },
      { id: 'bouche',  nom: 'Bouche',  defaut: '#PR-ex05', defautNom: 'orange 1', repere: '#3aa776', categorie: 'rocaille' },
    ],
    prix: 15, bij_ref: '', bijNom: 'arete',    // fiche bijou trouvée par son nom (« arête »), sinon 15 €
    options: [
      { id: 'fermoir', type: 'fermoir', nom: 'Fermoir', defaut: '#FB001',
        choix: [{ ref: '#FB001', libelle: 'Petit', supplement: 0 }, { ref: '#FB002', libelle: 'Grand', supplement: 0 }] },
      { id: 'etoile', type: 'perle', nom: 'Perle étoile', perle: 'etoile-8', categorie: 'étoile', supplement: 0.5 },
      { id: 'accroche', type: 'accroche', nom: 'Porte-clés & bundle',
        choix: [
          { id: 'pivot', libelle: 'Mousqueton', pieces: ['#MP-ex01'], supplement: 2 },
          { id: 'rond', libelle: 'Rond', pieces: ['#FR-ex01'], supplement: 1.5 },
          { id: 'mini-rond', libelle: 'Mini rond', pieces: ['#FR-ex02'], supplement: 1 },
          { id: 'rond-pivot', libelle: 'Mousqueton + rond', pieces: ['#FR-ex01', '#MP-ex01'], supplement: 3.5 },
        ],
        // offre : le fermoir rond est offert dès 2 breloques à 15 € (le client reste libre de prendre un autre porte-clés)
        offre: { active: true, libelle: 'Fermoir rond offert', min: 2, prixMin: 15, piece: '#FR-ex01', remise: 1.5 } },
    ],
    groupes: [
      { id: 'g-arete', nom: 'Arête', technique: 'arete', patron: PATRON_TETE_ARETE, type: 'rocaille-11',
        options: { ...OPTIONS_ARETE_DEMO }, pos: [0, 0, 0], rot: [0, 0, 0],
        accessoires: [{ ref: '#FB001', type: 'mousqueton', metal: 'argent', taille: 12, pos: [0, 0, 0], rot: [0, 0, 0] }],
        fil: { actif: true, metal: 'argent' }, perles },
    ],
  };
}

/* Breloque argile ronde et plate : un galet peint (motif au choix), piton à œil, fermoir breloque */
export function modeleArgileDemo() {
  const T = typePerle('argile-30');
  return {
    version: 10, nom: 'Breloque argile', slug: 'argile', unite: 'mm',
    zones: [
      { id: 'motif', nom: 'Motif', defaut: '#AG-ex01', defautNom: 'citron', repere: '#e8c11c', categorie: 'argile' },
    ],
    prix: 20, bij_ref: '', bijZone: 'motif',   // le motif choisi = la fiche bijou (argile citron, argile tomate…) ; 20 € si pv vide
    options: [
      { id: 'fermoir', type: 'fermoir', nom: 'Fermoir', defaut: '#FB001',
        choix: [{ ref: '#FB001', libelle: 'Petit', supplement: 0 }, { ref: '#FB002', libelle: 'Grand', supplement: 0 }] },
      { id: 'accroche', type: 'accroche', nom: 'Porte-clés & bundle',
        choix: [
          { id: 'pivot', libelle: 'Mousqueton', pieces: ['#MP-ex01'], supplement: 2 },
          { id: 'rond', libelle: 'Rond', pieces: ['#FR-ex01'], supplement: 1.5 },
          { id: 'mini-rond', libelle: 'Mini rond', pieces: ['#FR-ex02'], supplement: 1 },
          { id: 'rond-pivot', libelle: 'Mousqueton + rond', pieces: ['#FR-ex01', '#MP-ex01'], supplement: 3.5 },
        ],
        offre: { active: true, libelle: 'Fermoir rond offert', min: 2, prixMin: 15, piece: '#FR-ex01', remise: 1.5 } },
    ],
    groupes: [
      { id: 'g-argile', nom: 'Argile', technique: 'argile', type: 'argile-30', pos: [0, 0, 0], rot: [0, 0, 0],
        accessoires: [{ ref: '#FB001', type: 'mousqueton', metal: 'argent', taille: 12, pos: [0, 0, 0], rot: [0, 0, 0] }],
        fil: { actif: false }, oeillets: [[0, 0, 1.2]], comblement: false,
        perles: [{ t: 'argile-30', p: [0, 0, +(2.6 + T.D / 2).toFixed(3)], q: quatDe(new THREE.Vector3(0, 0, 1)),
                   z: 'motif', r: 0, c: 0, n: 0, l: 'argile', s: null, a: null }] },
    ],
  };
}
export const estArgile = m => !!m?.groupes?.some(g => g.technique === 'argile');

/* --------------------------------------------------------------------------
   CHAINMAIL : anneaux { p:[x,y,z] centre, n:[x,y,z] normale du plan, R rayon moyen, e rayon du fil }
   Croix : maille byzantine verticale, deux grands anneaux en bras, un anneau en haut
   (pris par le fermoir breloque) et un en bas. Fermoir en z = 0, la breloque pend vers +z.
   -------------------------------------------------------------------------- */
export const VERROU_Y = 3.0;
export function genCroixByzantine({ anneau = ANNEAU_8, solo = ANNEAU_10, bas = { R: 2.5, e: 0.5 } } = {}) {
  // d'après tes photos et ta description : 3 nœuds 4×4 reliés par des connecteurs (2) de 8 mm ; anneaux solo de 10 mm :
  // celui du haut (pris par le fermoir), les deux bras (accrochés au V des anneaux de chant, comme les pétales de la
  // fleur) et deux anneaux verticaux qui verrouillent la longueur des deux derniers nœuds ; petit anneau + boule en bas.
  const A = [], { R, e } = anneau, d = e * 2.05, H = DEMI_DOUBLE * R;
  const an = (p, n, r = R, ee = e) => A.push({ p: p.map(v => +v.toFixed(3)), n: n.map(v => +v.toFixed(4)), R: +r.toFixed(3), e: ee });
  const zHaut = solo.R - solo.e * 0.4;
  an([0, 0, zHaut], [1, 0, 0], solo.R, solo.e);                           // anneau solo du haut
  const z1 = zHaut + R * (NOEUD.D + 1 - NOEUD.o) + solo.R * 0.63;         // centre du 1er double (nœuds 1 et 2)
  noeudByzantin(an, z1, { R, e });                                        // nœud 1 + connecteur (2) + nœud 2
  for (const c of [-1, 1]) an([0, c * (R * NOEUD.h + solo.R * 0.92), z1], [1, 0, 0], solo.R, solo.e);   // les bras
  for (let i = 0; i < 2; i++) an([(i - 0.5) * d, 0, z1 + H], [1, 0, 0]);  // connecteur (2) entre les nœuds 2 et 3
  for (const c of [-1, 1]) an([0, c * VERROU_Y, z1 + H], [0, 1, 0], solo.R, solo.e);   // les 2 anneaux solo de 10 mm de chaque côté du V, perpendiculaires au connecteur (2) : ils verrouillent nœuds 2 et 3
  const z2 = z1 + 2 * H;
  noeudByzantin(an, z2, { R, e, cotes: [-1] });                           // nœud 3 + connecteur (2)
  an([0, 0, z2 + R * 0.95 + bas.R * 0.55], [1, 0, 0], bas.R, bas.e);      // petit anneau du bas (porte la pampille de 3 mm)
  return A;
}
/* --------------------------------------------------------------------------
   CHAÎNES DE SAC en double byzantine (mêmes anneaux que la croix : R 3,6 mm, fil 0,5 mm ≈ anneaux 8 mm)
   motif : 'continu' (double byzantine, nœuds reliés par des paires doublées),
           'intercalaire' (2 nœuds, puis un anneau seul, puis 2 nœuds…),
           'fleur' (comme intercalaire + un grand anneau en haut et en bas au milieu de chaque motif).
   La chaîne est générée le long de l'axe Z (horizontale à l'écran, comme les breloques), face vers X.
   -------------------------------------------------------------------------- */
/* Les anneaux passent les uns dans les autres sans se traverser : on écarte (petits déplacements, quelques
   dizaines de passes) chaque paire d'anneaux dont les fils s'interpénètrent. Les maillons restent enfilés. */
export function degager(A, { passes = 200, pts = 24, jeu = 0.05, rappel = 0.01, tourne = 0.3, rappelAxe = 0.04 } = {}) {
  const N = A.length; if (!N) return A;
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nz = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const C = A.map(a => [...a.p]), O = A.map(a => [...a.p]), O2 = A.map(a => nz(a.n));
  const B = A.map(a => { const n = nz(a.n), t = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; const u = nz(cr(n, t)); return { n, u, v: cr(n, u) }; });
  const rot = (x, k, ang) => {                                // Rodrigues : x tourné de ang autour de k (unitaire)
    const c = Math.cos(ang), s = Math.sin(ang), kx = cr(k, x), d = k[0] * x[0] + k[1] * x[1] + k[2] * x[2];
    return [0, 1, 2].map(i => x[i] * c + kx[i] * s + k[i] * d * (1 - c)); };
  const cs = Array.from({ length: pts }, (_, k) => [Math.cos(2 * Math.PI * k / pts), Math.sin(2 * Math.PI * k / pts)]);
  const voisins = [];
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    const d = Math.hypot(C[i][0] - C[j][0], C[i][1] - C[j][1], C[i][2] - C[j][2]);
    if (d < A[i].R + A[j].R + A[i].e + A[j].e + 0.5) voisins.push([i, j]);
  }
  const P = new Array(N);
  for (let it = 0; it < passes; it++) {
    for (let i = 0; i < N; i++) { const { u, v } = B[i], r = A[i].R;
      P[i] = cs.map(([c, s]) => [C[i][0] + r * (c * u[0] + s * v[0]), C[i][1] + r * (c * u[1] + s * v[1]), C[i][2] + r * (c * u[2] + s * v[2])]); }
    const D = A.map(() => [0, 0, 0]), T = A.map(() => [0, 0, 0]); let pire = 0;
    for (const [i, j] of voisins) {
      const lim = A[i].e + A[j].e + jeu;
      let m = Infinity, a = null, b = null;
      for (const p of P[i]) for (const q of P[j]) { const dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (dd < m) { m = dd; a = p; b = q; } }
      m = Math.sqrt(m); if (m >= lim) continue;
      pire = Math.max(pire, lim - m);
      let w = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], l = Math.hypot(...w);
      if (l < 1e-6) { w = [C[i][0] - C[j][0] + 1e-3, C[i][1] - C[j][1], C[i][2] - C[j][2]]; l = Math.hypot(...w); }
      const f = w.map(x => x * (lim - m) / 2 / l);
      for (let x = 0; x < 3; x++) { D[i][x] += f[x]; D[j][x] -= f[x]; }
      // le contact fait aussi pivoter un peu chaque anneau (il s'incline pour laisser passer le fil voisin)
      const ti = cr([a[0] - C[i][0], a[1] - C[i][1], a[2] - C[i][2]], f), tj = cr([b[0] - C[j][0], b[1] - C[j][1], b[2] - C[j][2]], f.map(x => -x));
      for (let x = 0; x < 3; x++) { T[i][x] += ti[x] / (A[i].R ** 2); T[j][x] += tj[x] / (A[j].R ** 2); }
    }
    for (let i = 0; i < N; i++) {
      for (let x = 0; x < 3; x++) C[i][x] += D[i][x] * 0.7 + (O[i][x] - C[i][x]) * rappel;
      const ang = Math.hypot(...T[i]) * tourne;
      if (ang > 1e-5) { const k = nz(T[i]), a = Math.min(ang, 0.03); B[i] = { n: rot(B[i].n, k, a), u: rot(B[i].u, k, a), v: rot(B[i].v, k, a) }; }
      // l'anneau garde son orientation d'origine autant que possible (la maille reste ordonnée)
      const n0 = O2[i], c = cr(B[i].n, n0), sc = Math.hypot(...c);
      if (sc > 1e-5) { const k = c.map(v => v / sc), a = Math.asin(Math.min(1, sc)) * rappelAxe; B[i] = { n: rot(B[i].n, k, a), u: rot(B[i].u, k, a), v: rot(B[i].v, k, a) }; }
    }
    if (pire < 0.01) break;
  }
  return A.map((a, i) => ({ ...a, p: C[i].map(v => +v.toFixed(3)), n: B[i].n.map(v => +v.toFixed(4)) }));
}
// Anneaux acier inoxydable : 8 mm × 1 mm d'épaisseur, 10 mm × 1,2 mm → rayon moyen R et demi-épaisseur e
export const ANNEAU_8 = { R: 3.5, e: 0.5 }, ANNEAU_10 = { R: 4.4, e: 0.6 };
/* « Double 4×4 + connecteur » (ta décomposition, d'après le tutoriel) :
   un nœud 4×4 = 8 anneaux = l'étape 2 (paire « de chant ») et l'étape 3 (paire rabattue de chaque côté), chacune DOUBLÉE :
   4 anneaux de chant + 4 anneaux rabattus (2 de chaque côté). Deux nœuds 4×4 face à face, reliés au milieu par
   un connecteur (2) ; les connecteurs des bouts (2 ou 3) relient au double suivant. zc = centre du double. */
// Géométrie du double 4×4 + connecteur (2), d'après ton croquis (en rayons d'anneau R) :
export const NOEUD = { D: 1.55, p: 0.35, h: 0.62, o: 0.3, gamma: 14 };
export function noeudByzantin(an, zc, { R, e, connMilieu = 2, D = NOEUD.D, p = NOEUD.p, h = NOEUD.h + 0.08 * (connMilieu - 2), o = NOEUD.o, gamma = NOEUD.gamma, cotes = [-1, 1], milieu = true } = {}) {
  //  · rabattus (2 paires par nœud) : vus de face = un rond à chaque bout du double ; vus de dessus = un V « > < »
  //    (les deux paires, devant / derrière, se rejoignent côté milieu) ;
  //  · chant (2 paires par nœud, en haut / en bas) : à plat, passés dans les rabattus côté milieu ; vus de face ils
  //    forment le V « < > », vus de dessus un rond ;
  //  · connecteur (2) du milieu : à plat (sur la tranche de face, rond de dessus), passé dans les rabattus des 2 nœuds.
  const d = e * 2.05, g = gamma * DEG;
  const rang = (c, n, nb) => { const l = Math.hypot(...n); n = n.map(q => q / l);
    for (let i = 0; i < nb; i++) { const k = (i - (nb - 1) / 2) * d; an([c[0] + n[0] * k, c[1] + n[1] * k, c[2] + n[2] * k], n, R, e); } };
  for (const w of cotes) {                                                                           // cotes : [-1] = un seul nœud 4×4
    const zk = zc + w * D * R;
    for (const c of [-1, 1]) rang([c * p * R, 0, zk], [1, 0, -c * w * p], 2);                          // rabattus devant / derrière
    for (const c of [-1, 1]) rang([0, c * h * R, zk - w * o * R], [0, Math.cos(g), c * w * Math.sin(g)], 2);   // chant haut / bas
  }
  if (milieu) rang([0, 0, zc], [0, 1, 0], connMilieu);                                               // connecteur (2) du milieu
}
export const DEMI_DOUBLE = 2.95;                     // du centre d'un double 4×4 à son connecteur de bout, en rayons d'anneau
/* GABARITS (anneaux dégagés, calculés une fois par degager() ; voir outils/gabarits) */
let GABARITS_CHAINE = {}, CROIX_DEGAGEE = null;
export function definirGabarits(g = {}, croix = null) { GABARITS_CHAINE = g || {}; CROIX_DEGAGEE = croix; }
/* Gabarit d'une période de chaîne (dégagé si disponible) : { anneaux, T, fin } — base des éléments du compositeur de chaînes */
export function gabaritChaine(motif = 'continu', dix = false) {
  const cle = motif + (dix ? '-10' : ''), opts = dix ? { anneau: ANNEAU_10, connecteur: 2 } : motif === 'continu' ? {} : {};
  const per = periodeChaine(motif, opts);
  const g = GABARITS_CHAINE[cle] || { anneaux: per.anneaux, T: per.T, fin: per.fin };
  return { anneaux: g.anneaux.map(a => ({ ...a, p: [...a.p], n: [...a.n] })), T: g.T, fin: (g.fin || per.fin).map(a => ({ ...a, p: [...a.p], n: [...a.n] })) };
}
export const PAS_BYZANTIN = 2 * DEMI_DOUBLE;
/* Chaînes de sac (axe Z, face vers X) :
   'continu'      double 4×4 + connecteur, reliés par des connecteurs (3 en 8 mm, 2 en 10 mm) ; tous les anneaux identiques
   'intercalaire' chaîne 8 mm : 2 doubles 4×4 reliés par un connecteur (3), puis un anneau intercalaire de 10 mm…
   'fleur'        au centre 1 double 4×4 + connecteur (2) en 8 mm et 2 anneaux de 10 mm (un en haut, un en bas),
                  relié de chaque côté par un connecteur (2) de 10 mm… */
/* Une période de chaîne, à partir de z = 0 : l'anneau (ou le connecteur) de tête, puis le motif ; T = longueur de la période.
   fin = l'anneau / le connecteur qui ferme la chaîne (placé en z = T de la dernière période). */
export function periodeChaine(motif, { anneau = ANNEAU_8, grand = ANNEAU_10, connecteur = 3 } = {}) {
  const A = [], { R, e } = anneau, d = e * 2.05, H = DEMI_DOUBLE * R, G = grand;
  const an = (p, n, r = R, ee = e) => A.push({ p: p.map(v => +v.toFixed(3)), n: n.map(v => +v.toFixed(4)), R: +r.toFixed(3), e: ee });
  const face = (z, nb = connecteur, out = an) => { for (let i = 0; i < nb; i++) out([(i - (nb - 1) / 2) * d, 0, z], [1, 0, 0]); };
  if (motif === 'continu') {
    face(0); noeudByzantin(an, H, { R, e, connMilieu: connecteur });              // 8 mm : connecteurs (3) partout, 10 mm : (2)
    const fin = []; face(0, connecteur, (p, n) => fin.push({ p, n, R, e }));
    return { anneaux: A, T: 2 * H, fin };
  }
  // du centre du double au connecteur de 10 mm : moitié du motif central (≈ 10 mm en 8 mm) − 3 mm mangés + rayon extérieur du 10 mm
  // du centre du double à l'anneau / au connecteur de 10 mm, passé dans le bout des anneaux de chant (le motif y « mange » ≈ 3 mm)
  const n = 1, bout = R * (NOEUD.D + 1 - NOEUD.o) + G.R * 0.63;
  // tête : intercalaire = 1 anneau de 10 mm ; fleur = connecteur (2) de 10 mm
  const tete = (out) => { const nb = motif === 'fleur' ? 2 : 1, dd = G.e * 2.05; for (let i = 0; i < nb; i++) out([(i - (nb - 1) / 2) * dd, 0, 0], [1, 0, 0], G.R, G.e); };
  tete(an);
  let zc = bout;
  for (let k = 0; k < n; k++) {
    noeudByzantin(an, zc, { R, e });
    if (motif === 'fleur') for (const c of [-1, 1]) an([0, c * (R * NOEUD.h + G.R * 0.92), zc], [1, 0, 0], G.R, G.e);   // pétales de 10 mm, passés dans les 4 anneaux de chant du haut (ou du bas) qui forment le V
    if (k < n - 1) { face(zc + H); zc += 2 * H; }                                // connecteur (3) entre les 2 doubles de l'intercalaire
  }
  const fin = []; tete((p, nn, r, ee) => fin.push({ p, n: nn, R: r, e: ee }));
  return { anneaux: A, T: zc + bout, fin };
}
/* Chaînes de sac (axe Z, face vers X) :
   'continu'      double 4×4 + connecteur, reliés par des connecteurs (3 en 8 mm, 2 en 10 mm) ; tous les anneaux identiques
   'intercalaire' chaîne 8 mm : 2 doubles 4×4 reliés par un connecteur (3), puis un anneau intercalaire de 10 mm…
   'fleur'        au centre 1 double 4×4 + connecteur (2) en 8 mm et 2 anneaux de 10 mm (haut / bas), relié de chaque côté
                  par un connecteur (2) de 10 mm…
   Les périodes sont posées à partir d'un gabarit déjà « dégagé » (anneaux enfilés sans se traverser, calculé une fois). */
export function genChaineByzantine({ motif = 'continu', anneau = ANNEAU_8, grand = ANNEAU_10, longueur = 200, nombre = null, connecteur = 3, brut = false } = {}) {
  const cle = motif + (anneau === ANNEAU_10 ? '-10' : '');
  const per = periodeChaine(motif, { anneau, grand, connecteur });
  const gab = !brut && GABARITS_CHAINE[cle] ? GABARITS_CHAINE[cle] : { anneaux: per.anneaux, T: per.T, fin: per.fin };
  // nombre : motifs (doubles 4×4) dans la chaîne, « ,5 » = la chaîne finit sur un seul nœud 4×4 et son connecteur du milieu
  const nb = nombre != null ? Math.max(1, Math.floor(nombre + 1e-6)) : Math.max(1, Math.floor((longueur + 1) / gab.T));
  const demi = nombre != null && nombre - nb >= 0.5 - 1e-6;
  const A = [], dec = (r, dz) => ({ ...r, p: [r.p[0], r.p[1], +(r.p[2] + dz).toFixed(3)] });
  for (let k = 0; k < nb; k++) for (const r of gab.anneaux) A.push(dec(r, k * gab.T));
  if (demi) { for (const r of gab.anneaux) if (r.p[2] <= gab.T / 2 + 0.6 && Math.abs(r.p[1]) < 4.2) A.push(dec(r, nb * gab.T)); }   // un seul nœud 4×4 + son connecteur (sans pétales)
  else for (const r of gab.fin) A.push(dec(r, nb * gab.T));
  return A;
}
/* Ta chaîne d'environ 30 cm : nombre de motifs (doubles 4×4) par chaîne, et motifs montrés dans la vue « détail » */
/* Mini chaîne (breloque) : n nœuds 4×4 (3 ou 4) de la chaîne fleur / intercalaire, verticale (+z), le 1er anneau de 10 mm pris par le fermoir en z = 0 */
export const PETIT_ANNEAU = { R: 2.5, e: 0.5 };            // petit anneau de 5 mm : le même que celui qui porte la pampille de la croix
const PETIT_MINI = { R: 2.0, e: 0.25 };                     // celui des mini chains d'origine (3D validées)
/* --------------------------------------------------------------------------
   COMPOSITIONS CHAINMAIL (⛓ compositeur) : une chaîne ou une breloque décrite élément par élément
   { id, nom, usage: 'chaine'|'breloque', debut, motif: [élément…], nb, demi, fin: 'motif'|'aucune'|élément,
     pampille, bouts: 'mousquetons'|'fermoir-10'|'aucun', fiche: réf. de la fiche produit }
   élément = { k: 'double', taille: 8|10, conn: 2|3 } · { k: 'fleur', petales: 2|'haut'|'bas'|0 } · { k: 'noeud', taille }
             · { k: 'conn', nb: 1|2|3, taille: 8|10 } — les corps prennent leur longueur, les connecteurs se posent entre
   -------------------------------------------------------------------------- */
const ANCIENS_ELEMENTS = { 'double-8-3': { k: 'double', taille: 8, conn: 3 }, 'double-8-2': { k: 'double', taille: 8, conn: 2 }, 'double-10-2': { k: 'double', taille: 10, conn: 2 },
  'fleur': { k: 'fleur', petales: 2 }, 'noeud-8': { k: 'noeud', taille: 8 }, 'noeud-10': { k: 'noeud', taille: 10 },
  'conn-8-3': { k: 'conn', nb: 3, taille: 8 }, 'conn-8-2': { k: 'conn', nb: 2, taille: 8 }, 'conn-10-2': { k: 'conn', nb: 2, taille: 10 }, 'solo-10': { k: 'conn', nb: 1, taille: 10 } };
export const elementChainmail = x => typeof x === 'string' ? { ...(ANCIENS_ELEMENTS[x] || { k: x }) } : { ...(x || {}) };
export const estCorpsChainmail = x => ['double', 'fleur', 'noeud', 'forme', 'compo'].includes(elementChainmail(x).k);
// petits anneaux 0,5 mm (solo ou double) posés comme un connecteur : perpendiculaires à l'anneau qui les précède
const estAnneau05 = e => e.k === 'anneau05';
// compositions enregistrées (validées ou brouillons) : servent d'éléments dans d'autres compositions
export const COMPOS = {};
export function nomElementChainmail(x) {
  const e = elementChainmail(x), t = (e.taille || 8) + ' mm';
  if (e.k === 'double') return ((e.n || 1) > 1 ? `${e.n * 2} nœuds · ` : '') + `Double 4×4 + connecteur (${e.conn || 3}) · ${t}`;
  if (e.k === 'fleur') return ((e.coeur || 8) === 10 && e.petale === '8x2' ? 'Mini fleur' : 'Fleur') + ' · cœur ' + (e.coeur || 8) + ' mm + '
    + (e.petales === 0 ? 'sans pétale' : (e.petales === 'haut' || e.petales === 'bas' ? '1 pétale (' + e.petales + ')' : '2 pétales') + (e.petale === '8x2' ? ' en connecteur (2) 8 mm' : ' 10 mm'));
  if (e.k === 'noeud') return 'Nœud 4×4 + connecteur du milieu · ' + t;
  if (e.k === 'conn') return (e.nb === 1 ? 'Anneau solo' : `Connecteur (${e.nb || 2})`) + ' · ' + ((e.taille || 8) === 10 ? '10 mm' : '8 mm');
  if (e.k === 'pampille') return 'Pampille ' + (e.taille || 4) + ' mm';
  if (e.k === 'petit') return 'Petit anneau 0,5 mm';
  if (e.k === 'anneau05') return (e.nb === 2 ? 'Double petit anneau' : 'Petit anneau') + ' 5 mm';
  if (e.k === 'compo') return 'Élément · ' + (COMPOS[e.id]?.nom || 'composition');
  if (e.k === 'fermoir-10') return 'Fermoir 10 mm';
  if (e.k === 'perle') return 'Perle de culture' + (e.boule ? ' + petite boule' : '');
  if (e.k === 'forme') return 'Forme · ' + (FORMES_CHAINMAIL[e.f]?.nom || e.f);
  return e.k || '?';
}
let _gabEl = null;
function gabaritsElements() {
  if (_gabEl) return _gabEl;
  const G = { c8: gabaritChaine('continu'), i8: gabaritChaine('intercalaire'), fl: gabaritChaine('fleur'), c10: gabaritChaine('continu', true) };
  const joint = a => Math.abs(a.p[2]) < 1.5 && Math.abs(a.n[0]) > 0.9 && Math.abs(a.p[1]) < 2.5;
  _gabEl = { G, joint, corps: g => g.anneaux.filter(a => !joint(a)), jointDe: g => g.anneaux.filter(joint),
    demi: g => g.anneaux.filter(a => !joint(a) && a.p[2] <= g.T / 2 + 0.6 && Math.abs(a.p[1]) < 4.2) };
  return _gabEl;
}
export function definirGabaritsElementsAJour() { _gabEl = null; }
// anneaux et longueur d'un élément : { anneaux, T } (T = 0 pour un connecteur)
export function anneauxElement(x) {
  const e = elementChainmail(x), { G, corps, jointDe, demi } = gabaritsElements(), dix = (e.taille || 8) === 10;
  if (e.k === 'double' && (e.n || 1) > 1) {             // tronçon de n doubles (ex. « 4 nœuds » = 2 doubles) avec leurs connecteurs
    const base = { ...e, n: 1, fiche: null, suspendu: false }, A = assemblerComposition({ usage: 'chaine', motif: [base, connecteurEntre(base, base)], nb: e.n, fin: 'aucune' });
    return { anneaux: A, T: e.n * anneauxElement(base).T };
  }
  if (e.k === 'double') { const g = dix ? G.c10 : (e.conn || 3) === 2 ? G.i8 : G.c8; return { anneaux: corps(g), T: g.T }; }
  if (e.k === 'fleur') {
    // fleur = cœur (double 4×4 + connecteur (2) du milieu, en 8 ou 10 mm) + pétales de chaque côté (1 anneau 10 mm, ou connecteur (2) 8 mm)
    const estPetale = a => a.R > 4 && Math.abs(a.p[1]) > 4, garde = a => !(e.petales === 0 || (e.petales === 'haut' && a.p[1] < 0) || (e.petales === 'bas' && a.p[1] > 0));
    const c10 = (e.coeur || 8) === 10, T = c10 ? G.c10.T : G.fl.T, dz = (T - G.fl.T) / 2;
    const coeur = c10 ? corps(G.c10) : corps(G.fl).filter(a => !estPetale(a));
    let P = corps(G.fl).filter(a => estPetale(a) && garde(a)).map(a => ({ ...a, p: [a.p[0], a.p[1], +(a.p[2] + dz).toFixed(3)] }));
    if (e.petale === '8x2') { const H = ANNEAU_8, d = H.e * 1.05;
      P = P.flatMap(a => { const sy = Math.sign(a.p[1]), n = a.n, l = Math.hypot(...n) || 1, y = a.p[1] - sy * (ANNEAU_10.R - H.R);
        return [-1, 1].map(k => ({ ...a, R: H.R, e: H.e, p: [+(a.p[0] + k * d * n[0] / l).toFixed(3), +(y + k * d * n[1] / l).toFixed(3), +(a.p[2] + k * d * n[2] / l).toFixed(3)] })); }); }
    return { anneaux: [...coeur, ...P], T };
  }
  // nœud 4×4 seul : la moitié d'un double, accrochée au connecteur d'avant (z = 0) ; le connecteur d'après vient du motif (pas de vide entre les deux)
  if (e.k === 'noeud') { const g = dix ? G.c10 : G.c8, T = g.T / 2; return { anneaux: demi(g).filter(a => !(Math.abs(a.p[2] - T) < 1.6 && Math.abs(a.n[0]) > 0.9)), T }; }
  if (e.k === 'compo') {                                   // une de tes compositions (cochée « élément ») posée comme un élément
    const c = COMPOS[e.id]; if (!c || (anneauxElement.prof || 0) > 4) return { anneaux: [], T: 0 };
    anneauxElement.prof = (anneauxElement.prof || 0) + 1;
    try { const A = assemblerComposition({ ...c, usage: 'chaine', bouts: 'aucun', pampille: false, _rogne: e.rogne || null });
      if (!A.length) return { anneaux: [], T: 0 };
      const z0 = Math.min(...A.map(a => a.p[2] - a.R)), z1 = Math.max(...A.map(a => a.p[2] + a.R));
      return { anneaux: A.map(a => ({ ...a, p: [a.p[0], a.p[1], +(a.p[2] - z0).toFixed(3)] })), T: z1 - z0 };
    } finally { anneauxElement.prof--; }
  }
  if (e.k === 'anneau05') {
    const { R, e: ep } = PETIT_ANNEAU, nb = e.nb === 2 ? 2 : 1, d = ep * 2.3;
    return { anneaux: Array.from({ length: nb }, (_, i) => ({ p: [(i - (nb - 1) / 2) * d, 0, 0], n: [1, 0, 0], R, e: ep })), T: 0 };
  }
  if (e.k === 'forme') {                                   // une forme déjà modélisée (croix, mini chain…) posée comme un élément
    const F = FORMES_CHAINMAIL[e.f]; if (!F?.gen) return { anneaux: [], T: 0 };
    const A = F.gen(), z0 = Math.min(...A.map(a => a.p[2] - a.R)), z1 = Math.max(...A.map(a => a.p[2] + a.R));
    return { anneaux: A.map(a => ({ ...a, p: [a.p[0], a.p[1], +(a.p[2] - z0).toFixed(3)] })), T: z1 - z0 };
  }
  if (e.k === 'perle') {                                   // clou à boucle, perle, petite boule dessous au choix, boucle du bas si la pièce continue
    const T = typePerle('culture-8'), B = typePerle('ronde-3'), L = !e.boule ? { R: 1.3, e: 0.25 } : e.pend ? { R: 0.8, e: 0.2 } : { R: 0.34, e: 0.13 }, boucle = z => ({ p: [0, 0, z], n: [1, 0, 0], ...L, clou: true });
    const A = [boucle(0)], perle = (t, X, z0) => A.push({ p: [0, 0, +(z0 + X.H / 2).toFixed(3)], n: [0, 0, 1], R: X.H / 2, e: 0, perle: t }); let z = e.boule ? L.R + 0.8 : L.R + 0.3;
    perle('culture-8', T, z); if (e.boule) A[1].haut = z - L.R; z += T.H; if (e.boule) { perle('ronde-3', B, z + 0.1); z += 0.1 + B.H; if (!e.boucle) A[2].arret = true; } if (e.boucle) A.push(boucle(z + L.R + 0.3));
    return { anneaux: A, T: 0 };
  }
  if (e.k === 'conn') {
    const nb = e.nb || 2, base = dix ? (nb === 2 ? jointDe(G.c10) : nb === 1 ? jointDe(G.i8) : null) : (nb === 3 ? jointDe(G.c8) : null);
    const cotes = e.verrou ? [-1, 1].map(c => ({ p: [0, c * VERROU_Y, 0], n: [0, 1, 0], R: ANNEAU_10.R, e: ANNEAU_10.e })) : [];      // comme sur la croix : deux anneaux de 10 mm de chaque côté
    if (base) return { anneaux: [...base, ...cotes], T: 0 };
    const { R, e: ep } = dix ? ANNEAU_10 : ANNEAU_8, d = ep * 2.05;
    return { anneaux: [...Array.from({ length: nb }, (_, i) => ({ p: [(i - (nb - 1) / 2) * d, 0, 0], n: [1, 0, 0], R, e: ep })), ...cotes], T: 0 };
  }
  return { anneaux: [], T: 0 };
}
// une fiche bijou (composition ou produit) → l'élément 3D qu'elle représente, d'après son nom (ex. « Nœud 4x4 10mm », « Double 4x4 + connecteur (2) 8 mm »)
const PERLE_CULTURE = /culture|eau douce/;
export function elementDepuisNom(texte, ...r) { return PERLE_CULTURE.test(norm(texte)) ? null : elementNomme(texte, ...r); }
function elementNomme(texte) {
  const t = norm(texte), dix = /\b10 ?mm\b/.test(t), nbP = (/\((\d)\)/.exec(t) || /connecteur ?(\d)\b/.exec(t) || [])[1];
  // tronçon « 2 nœuds », « 4 nœuds » (1 double = 2 nœuds 4×4) : un élément à part entière
  const nbN = +((/(\d+)\s*n(?:oe|œ)uds?\b/.exec(t) || [])[1] || 0);
  if (nbN >= 2 && !/collier|choker|chocker|breloque|bracelet|porte|\bsacs?\b|mini|boucle|\bbo\b|croix|fleur/.test(t))
    return { k: 'double', taille: dix ? 10 : 8, conn: dix ? 2 : (/altern|intercal/.test(t) || nbP === '2') ? 2 : 3, n: Math.max(1, Math.round(nbN / 2)) };
  if (/mini[ -]?cha|croix|chaine|chaîne|collier|choker|chocker|breloque|bracelet|porte|boucle|\bbo\b|sac/.test(t)) return null;          // un produit, pas un élément
  if (/pampille/.test(t) && !/fleur|petale|noeud|double|4 ?x ?4|connecteur/.test(t)) return { k: 'pampille', taille: /\b3 ?mm\b/.test(t) ? 3 : 4 };
  if (/petit anneau|0[,.]5 ?mm|anneau\s*(de\s*)?5\s*mm|\b5\s*mm\b.*anneau/.test(t)) return { k: 'anneau05', nb: /double|\b2 anneaux/.test(t) ? 2 : 1 };   // petit anneau de 5 mm (fil 0,5) : celui de la pampille
  if (/fermoir/.test(t) && dix) return { k: 'fermoir-10' };
  if (/fleur|petale/.test(t)) return { k: 'fleur', petales: /sans petale/.test(t) ? 0 : /1 petale|un petale/.test(t) ? 'haut' : 2, ...(/mini/.test(t) ? { coeur: 10, petale: '8x2' } : {}) };
  if (/byzant/.test(t) && !/4 ?x ?4|noeud/.test(t)) return null;                                     // « double byzantine … » = une chaîne, pas un élément
  if (/double/.test(t) && /4 ?x ?4|noeud/.test(t)) return { k: 'double', taille: dix ? 10 : 8, conn: dix ? 2 : (nbP === '3' ? 3 : nbP === '2' ? 2 : 3) };
  if (/n(oe|œ)ud/.test(t) || /\b4 ?x ?4\b/.test(t)) return { k: 'noeud', taille: dix ? 10 : 8 };
  if (/solo/.test(t)) return { k: 'conn', nb: 1, taille: /\b8 ?mm\b/.test(t) ? 8 : 10 };
  if (/connecteur/.test(t)) return { k: 'conn', nb: nbP ? +nbP : 2, taille: dix ? 10 : 8 };
  return null;
}
// connecteur qu'on met entre deux corps posés l'un après l'autre, d'après tes chaînes : fleur et 10 mm → (2) 10 mm,
// double (2) 8 mm → anneau solo 10 mm (alternative), double (3) 8 mm → connecteur (3) 8 mm
// le corps qui se trouve au bout d'un élément composition (le premier, ou le dernier si fin) : c'est lui qui touche le voisin
function corpsDuBout(e, fin = false, prof = 0) {
  const x = elementChainmail(e); if (x.k !== 'compo' || prof > 4) return x;
  const c = COMPOS[x.id]; if (!c) return x;
  const s = sequenceComposition({ ...c, usage: 'chaine' }).filter(estCorpsChainmail), y = fin ? s[s.length - 1] : s[0];
  return y ? corpsDuBout(y, fin, prof + 1) : x;
}
export function connecteurEntre(a, b) {
  const x = corpsDuBout(a, true), y = corpsDuBout(b, false);
  if (y.k === 'forme' && x.k !== 'forme') return { k: 'conn', nb: 1, taille: 10 };
  if ([x, y].some(e => e.k === 'fleur') || [x, y].every(e => (e.taille || 8) === 10)) return { k: 'conn', nb: 2, taille: 10 };
  if ([x, y].some(e => e.k === 'double' && (e.conn || 3) === 2 && (e.taille || 8) === 8)) return { k: 'conn', nb: 1, taille: 10 };
  return { k: 'conn', nb: 3, taille: 8 };
}
// suite réelle des éléments (début, répétitions du motif, demi-motif, fin) ; auto = connecteur ajouté entre deux corps
export function sequenceComposition(c, { detail = false } = {}) {
  const ok = e => e.k && !['pampille', 'petit', 'fermoir-10'].includes(e.k);
  const motif = (c.motif || []).map(elementChainmail).filter(ok);
  const nb = detail ? Math.min(Math.max(1, c.nb | 0), motif.length > 2 ? 1 : 2) : Math.max(1, c.nb | 0);
  // milieu : jusqu'à 3 motifs différents, chacun répété (motif 1 = motif / nb ; motifs 2 et 3 = parties)
  const parts = [{ m: motif, n: nb }, ...(detail ? [] : (c.parties || []).map(x => ({ m: (x.motif || []).map(elementChainmail).filter(ok), n: Math.max(1, x.nb | 0) })))].filter(x => x.m.length);
  // début et fin : une liste d'éléments (le motif central ne se répète pas forcément jusqu'au bout) ; ancienne forme : un seul élément
  const liste = x => (Array.isArray(x) ? x : x && typeof x === 'object' ? [x] : []).map(elementChainmail).filter(ok);
  const debutL = liste(c.debut), finL = detail ? [] : [...liste(c.fin), ...liste(c.finEl)];
  const demi = !detail && !!c.demi, fin = detail ? 'motif' : typeof c.fin === 'string' ? c.fin : (c.fin && typeof c.fin === 'object') ? 'element' : 'motif';
  const brut = [...debutL.map(e => ({ ...e }))];
  parts.forEach((P, pi) => { for (let r = 0; r < P.n; r++) P.m.forEach((e, i) => { const dernier = pi === parts.length - 1 && r === P.n - 1 && i === P.m.length - 1;
    if (!estCorpsChainmail(e) && dernier && (fin !== 'motif' || finL[0]?.k === 'conn') && !demi) return; brut.push({ ...e }); }); });
  if (demi) { const e1 = motif.find(e => e.k === 'double' || e.k === 'fleur'); if (e1) brut.push({ k: 'noeud', taille: e1.k === 'fleur' ? 8 : e1.taille || 8, demi: true, fiche: null }); }
  brut.push(...finL.map(e => ({ ...e })));
  // une de tes compositions posée comme élément garde ses propres anneaux du bout : s'il y en a un (connecteur, anneau 5 mm…),
  // c'est lui qui relie l'élément à son voisin (pas de connecteur ajouté en plus, pas d'anneau compté deux fois)
  const brut2 = [];
  for (const e of brut) {
    const c2 = e.k === 'compo' && !e.suspendu && !e.rogne && (sequenceComposition.prof || 0) < 4 ? COMPOS[e.id] : null;
    if (c2) {
      sequenceComposition.prof = (sequenceComposition.prof || 0) + 1;
      let s2; try { s2 = sequenceComposition({ ...c2, usage: 'chaine' }); } finally { sequenceComposition.prof--; }
      const d0 = s2.length > 1 && !estCorpsChainmail(s2[0]) ? s2[0] : null, d1 = s2.length > 1 && !estCorpsChainmail(s2[s2.length - 1]) ? s2[s2.length - 1] : null;
      if ((d0 || d1) && s2.some(estCorpsChainmail)) {
        const av = brut2[brut2.length - 1], solo10 = x => x && x.k === 'conn' && x.nb === 1 && (x.taille || 8) === 10 && !x.profil;
        if (d0 && !(av?.deCompo && solo10(av) && solo10(d0))) brut2.push({ ...d0, auto: false, deCompo: true });      // deux pièces qui finissent chacune par un anneau de 10 mm : le même anneau les relie
        brut2.push({ ...e, rogne: [!!d0, !!d1] });
        if (d1) brut2.push({ ...d1, auto: false, deCompo: true });
        continue;
      }
    }
    brut2.push(e);
  }
  const seq = [];
  for (const e of brut2) { const prec = seq[seq.length - 1];
    if (prec && estCorpsChainmail(prec) && estCorpsChainmail(e) && !e.demi) seq.push({ ...connecteurEntre(prec, e), auto: true });
    seq.push(e); }
  return seq;
}
// distance du centre d'un corps au connecteur voisin, prise sur tes gabarits (8 mm ↔ 8 mm, 8 mm ↔ 10 mm, 10 mm ↔ 10 mm)
function demiPas(corps, joint, fin = false) {
  const { G } = gabaritsElements(), jj = elementChainmail(joint || {}), e = elementChainmail(corps);
  if (jj.k === 'perle') return Math.max(PETIT_ANNEAU.R, demiPas(corps, { k: 'conn', nb: 3, taille: 8 }, fin) - (ANNEAU_8.R - 1.3));
  if (estAnneau05(jj)) return Math.max(PETIT_ANNEAU.R, demiPas(corps, { k: 'conn', nb: 3, taille: 8 }, fin) - (ANNEAU_8.R - PETIT_ANNEAU.R));   // anneau 0,5 mm : le corps se rapproche
  const j10 = (jj.taille || 8) === 10;
  if (e.k === 'forme') return anneauxElement(e).T / 2;
  if (e.k === 'compo') {
    // le connecteur se place comme pour le corps du bout de la composition (même écart que dans tes chaînes)
    const b = corpsDuBout(e, fin), n = anneauxElement(e);
    if (b.k !== 'compo' && estCorpsChainmail(b) && n.anneaux.length) {
      const nb = anneauxElement(b); if (nb.anneaux.length) {
        const bord = fin ? Math.max(...nb.anneaux.map(a => a.p[2] + a.R)) - nb.T / 2 : nb.T / 2 - Math.min(...nb.anneaux.map(a => a.p[2] - a.R));
        return n.T / 2 - bord + demiPas(b, joint, fin); } }
    return n.T / 2 - (j10 ? ANNEAU_10.R : ANNEAU_8.R) * 0.55;   // l'anneau du bout passe dans le connecteur
  }
  if (e.k === 'noeud') { const dix = (e.taille || 8) === 10; return anneauxElement(e).T / 2 + (!dix && j10 ? (G.i8.T - G.c8.T) / 4 : 0); }
  if ((e.n || 1) > 1) { const s1 = { ...e, n: 1 }; return demiPas(s1, joint) - anneauxElement(s1).T / 2 + anneauxElement(e).T / 2; }
  if (((e.taille || 8) === 10 && e.k !== 'fleur') || (e.k === 'fleur' && (e.coeur || 8) === 10)) return j10 ? G.c10.T / 2 : G.c10.T / 2 - (ANNEAU_10.R - ANNEAU_8.R);
  return e.k === 'fleur' ? (j10 ? G.fl.T / 2 : G.fl.T / 2 - (ANNEAU_10.R - ANNEAU_8.R) * MINI_RECUL) : (j10 ? G.i8.T / 2 : G.c8.T / 2);
}
export function assemblerComposition(c, { detail = false } = {}) {
  const out = [], pose = (liste, dz) => liste.forEach(a => out.push({ ...a, p: [a.p[0], a.p[1], +(a.p[2] + dz).toFixed(3)], n: [...a.n] }));
  const seq = sequenceComposition(c, { detail });
  if (c._rogne) {                       // élément composition dont les anneaux du bout sont déjà posés à côté de lui
    if (c._rogne[0] && seq.length && !estCorpsChainmail(seq[0])) seq.shift();
    if (c._rogne[1] && seq.length && !estCorpsChainmail(seq[seq.length - 1])) seq.pop();
  }
  let z = 0, dernierJ = null, dernierR = 0, premier = true, zJ = null, ang = 0, prevNonCorps = false;
  // de profil : l'élément tourne d'un quart de tour autour de la chaîne, par rapport à l'élément d'avant
  const tourne = (liste, a) => (a % 180) ? liste.map(x => ({ ...x, p: [-x.p[1], x.p[0], x.p[2]], n: [-x.n[1], x.n[0], x.n[2]] })) : liste;
  seq.forEach((e, i) => {
    if (!estCorpsChainmail(e)) {
      let { anneaux } = anneauxElement(e.k === 'perle' ? { ...e, pend: prevNonCorps, boucle: i < seq.length - 1 || !!c.pampille } : e); const R1 = anneaux[0]?.R || 0;
      if (prevNonCorps && dernierR) z += dernierR + R1 - 2.4 * (anneaux[0]?.e || 0.5);                 // deux anneaux qui se suivent : maillés l'un dans l'autre
      if (estAnneau05(e) || e.k === 'perle') {          // perpendiculaire à l'anneau qui le précède (le dernier posé, le plus bas)
        const prec = out.length ? out.reduce((m, a) => (a.p[2] + a.R > m.p[2] + m.R ? a : m)) : null, nx = prec ? Math.abs(prec.n[0]) > 0.7 : false;
        const tourner = e.profil ? !nx : nx;                                   // « de profil » : un quart de tour de plus
        anneaux = anneaux.map(a => tourner && !a.perle ? { ...a, p: [0, a.p[0], a.p[2]], n: [0, 1, 0] } : a);
        pose(anneaux, z); if (e.k === 'perle') z += anneaux[anneaux.length - 1].p[2];
      } else pose(tourne(anneaux, e.profil ? ang + 90 : ang), z);          // connecteur « de profil » : un quart de tour de plus
      dernierJ = e; dernierR = R1; premier = false; zJ = z; prevNonCorps = true; return; }
    prevNonCorps = false;
    if (e.profil) ang = (ang + 90) % 180; else ang = 0;
    // une croix ou une mini chain commence par son propre anneau de 10 mm : il remplace l'anneau du bout de la pièce d'avant
    if (e.k === 'forme' && dernierJ?.k === 'conn' && dernierJ.nb === 1 && dernierJ.taille === 10 && (dernierJ.auto || dernierJ.deCompo) && zJ != null) { const n = anneauxElement(e), h = n.anneaux.reduce((m, a) => a.p[2] < m.p[2] ? a : m);
      if (h.R > 4) { out.pop(); const dz = zJ - h.p[2]; pose(tourne(n.anneaux, ang), dz); const sv = seq[i + 1]; z = dz + n.T / 2 + demiPas(e, sv && !estCorpsChainmail(sv) ? sv : dernierJ, true); premier = false; dernierR = 0; return; } }
    // élément « en suspension » : il pend sous le connecteur juste au-dessus (sans allonger la chaîne)
    if (e.suspendu && zJ != null) { const { anneaux } = anneauxElement({ ...e, suspendu: false }), zTop = Math.min(...anneaux.map(a => a.p[2] - a.R)), h = Math.max(0.5, dernierR * 0.85);
      if (c.usage === 'breloque' || c.usage === 'bo') {    // breloque (verticale) : il pend librement dans le connecteur, tourné d'un quart de tour, et la suite repart sous lui
        const zB = Math.max(...anneaux.map(a => a.p[2] + a.R)), z0 = zJ + dernierR * 0.35 - zTop;
        anneaux.forEach(a => out.push({ ...a, p: [+(-a.p[1]).toFixed(3), +a.p[0].toFixed(3), +(a.p[2] + z0).toFixed(3)], n: [-a.n[1], a.n[0], a.n[2]] }));
        z = Math.max(z, zB + z0); dernierJ = null; dernierR = 0; return; }
      anneaux.forEach(a => out.push({ ...a, p: [a.p[0], +(-(a.p[2] - zTop) - h).toFixed(3), +(zJ + a.p[1]).toFixed(3)], n: [a.n[0], -a.n[2], a.n[1]] })); return; }
    if (e.demi) { const n = anneauxElement(e); pose(tourne(n.anneaux, ang), z); z += n.T; dernierR = 0; return; }
    const suivant = seq.slice(i + 1).find(x => !estCorpsChainmail(x)) || null;
    const { anneaux, T } = anneauxElement(e), dA = premier && !dernierJ ? T / 2 : demiPas(e, dernierJ || suivant), dB = demiPas(e, (seq[i + 1] && !estCorpsChainmail(seq[i + 1])) ? seq[i + 1] : dernierJ, true);
    pose(tourne(anneaux, ang), z + dA - T / 2); z += dA + dB; premier = false; dernierR = 0;
  });
  if (c.pampille && out.length) {        // petit anneau de la pampille : passé dans le dernier anneau (le plus bas, sur l'axe), perpendiculaire à lui
    const gros0 = out.filter(a => a.R > 2.5 && !a.perle), bout = out[out.length - 1], gros = bout.clou ? [bout] : gros0, zMax = Math.max(...gros.map(a => a.p[2] + a.R)), basL = gros.filter(a => a.p[2] + a.R > zMax - 0.6), bas = basL[0] || out[out.length - 1];
    const cx = basL.reduce((t, a) => t + a.p[0], 0) / (basL.length || 1), cy = basL.reduce((t, a) => t + a.p[1], 0) / (basL.length || 1);   // au milieu des anneaux du bas (une paire passe dedans)
    out.push({ p: [+cx.toFixed(3), +cy.toFixed(3), +(zMax - bas.e + PETIT_ANNEAU.R - PETIT_ANNEAU.e).toFixed(3)], n: Math.abs(bas.n[0]) > 0.7 ? [0, 1, 0] : [1, 0, 0], R: PETIT_ANNEAU.R, e: PETIT_ANNEAU.e });
  }
  // bouts d'une chaîne en collier / choker : fermoir 10 mm (1 – 2 – 2 anneaux) d'un côté, rallonge de 6 anneaux de 10 mm de l'autre
  if (!detail && c.usage !== 'breloque' && c.usage !== 'bo' && c.bouts === 'fermoir-10' && out.length) {
    const { R, e } = ANNEAU_10, pas = 2 * R - 2.6 * e, z0 = Math.min(...out.map(a => a.p[2])), z1 = Math.max(...out.map(a => a.p[2]));
    const file = (groupes, zDep, sens) => groupes.forEach((nbA, i) => { const n = i % 2 ? [1, 0, 0] : [0, 1, 0];
      for (let k = 0; k < nbA; k++) { const o = (k - (nbA - 1) / 2) * e * 2.15; out.push({ p: [n[0] * o, n[1] * o, +(zDep + sens * (i + 1) * pas).toFixed(3)], n, R, e }); } });
    const debut = []; const nOut = out.length; file([2, 2, 1], z0 - pas * 0.15, -1); debut.push(...out.splice(nOut));
    out.unshift(...debut.reverse()); file([1, 1, 1, 1, 1, 1], z1 + pas * 0.15, 1);
  }
  // breloque : le haut du premier anneau en z ≈ 0 (pris par le fermoir), comme les mini chains
  if ((c.usage === 'breloque' || c.usage === 'bo') && out.length) { const zMin = Math.min(...out.map(a => a.p[2] - a.R)); out.forEach(a => { a.p[2] = +(a.p[2] - zMin - 0.3).toFixed(3); }); }
  return out;
}
// ce qu'il faut pour fabriquer la composition : chaque élément (avec sa fiche si tu l'as reliée) et combien de fois
export function piecesComposition(c) {
  const seq = sequenceComposition(c), m = new Map();
  for (const e of seq) { if (e.deCompo) continue;         // anneau du bout d'un élément composition : déjà compté dans sa fiche
    const k = JSON.stringify([e.k, e.taille || 8, e.conn || 0, e.nb || 0, e.petales ?? '', !!e.demi, e.fiche || '', e.n || 1, e.coeur || 8, e.petale || '', e.f || '', e.id || '', e.boule ? 1 : 0, e.verrou ? 1 : 0]);
    const x = m.get(k) || { element: { ...e, auto: undefined }, nb: 0, auto: 0 }; x.nb++; if (e.auto) x.auto++; m.set(k, x); }
  return [...m.values()];
}
export function decompteComposition(A) {
  const t = { '10 mm': 0, '8 mm': 0, '5 mm (petit)': 0 };
  for (const a of A) if (!a.perle && !a.clou) t[a.R > 4 ? '10 mm' : a.R > 3 ? '8 mm' : '5 mm (petit)']++;
  if (!A.length) return { t, total: 0, L: 0 };
  const zs = A.map(a => a.p[2] - a.R - a.e), ze = A.map(a => a.p[2] + a.R + a.e);
  return { t, total: A.filter(a => !a.perle && !a.clou).length, L: Math.max(...ze) - Math.min(...zs) };
}
// les compositions enregistrées deviennent des formes du configurateur : « compo-<id> » (fiche reliée dans 🔗 Références ou par le compositeur)
// statut : « brouillon » = pas encore dans le configurateur (sauf { brouillons: true } : compositeur, références) ; sans statut = validée
export const estBrouillon = c => c?.statut === 'brouillon';
// la boule de la pampille fait partie du modèle pré-composé quand la composition finit sur une croix ou une mini chain
export const pampilleIntegree = c => { const s = sequenceComposition(c || {}), d = s[s.length - 1]; return !!d && d.k === 'forme' && (d.f === 'croix' || !!FORMES_CHAINMAIL[d.f]?.pampille); };
// la breloque mini chain « mini fleur » finit par une petite boule de 3 mm (pampilleT : 3 ou 4 mm, 0 = pas de boule, choisi dans le compositeur)
// taille : pampille lue dans les matériaux de la fiche (3 ou 4 mm) ; un élément « pampille » posé en dernier apporte aussi la sienne
export const completerPampille = (c, nom = '', taille = 0) => { if (!c || (c.usage !== 'breloque' && c.usage !== 'bo') || c.pampilleT != null || [...(c.motif || []), ...(Array.isArray(c.finEl) ? c.finEl : [])].some(e => e?.k === 'perle')) return c;      // une perle de culture a déjà sa boule
  const t = norm([c.nom, nom].join(' ')); if (/sans pampille/.test(t)) return c;
  if (c.pampille) return taille === 3 ? { ...c, pampilleT: 3 } : c;
  const mini = /mini ?fleur/.test(t.replace(/mini ?cha\w*/g, ' '));
  const p = taille || (c.usage === 'breloque' && mini && /mini ?cha|breloque/.test(t) ? 3 : /pampille/.test(t) ? (mini || /\b3 ?mm/.test(t) ? 3 : 4) : 0);
  return p && !pampilleIntegree(c) ? { ...c, pampille: true, pampilleT: p } : c; };
export const pampilleDuBout = (c, trouver) => { const l = [...(c?.motif || []), ...(Array.isArray(c?.finEl) ? c.finEl : [])], d = l[l.length - 1], x = d?.k === 'compo' && trouver(d.id); return x && x.pampille ? (+x.pampilleT === 3 ? 3 : 4) : 0; };
const boulePampille = c => +c.pampilleT === 3 ? { pampille: 'ronde-3', pampilleK: ['#PM-ex02', 'ronde argentée 3 mm'] } : { pampille: 'ronde-4', pampilleK: ['#PM-ex01', 'ronde argentée 4 mm'] };
export function definirCompositions(liste = [], { brouillons = false, pampilles = {} } = {}) {
  liste = (liste || []).map(c => completerPampille(c, '', pampilles[c?.fiche] || 0));
  liste = liste.map(c => completerPampille(c, '', pampilleDuBout(c, id => liste.find(x => x?.id === id))));
  for (const k of Object.keys(FORMES_CHAINMAIL)) if (FORMES_CHAINMAIL[k].compo) delete FORMES_CHAINMAIL[k];
  for (const k of Object.keys(COMPOS)) delete COMPOS[k];
  for (const c of liste || []) if (c?.id) COMPOS[c.id] = c;
  for (const c of liste || []) { if (!c?.id || !(c.motif || []).length || (!brouillons && estBrouillon(c))) continue;
    const breloque = c.usage === 'breloque' || c.usage === 'bo';
    FORMES_CHAINMAIL['compo-' + c.id] = { nom: c.nom || 'Composition', compo: true, usage: c.usage || 'chaine', chaine: !breloque, mini: breloque, bouts: c.bouts || 'mousquetons', boutsF: c.boutsF || null,
      ...(breloque && (c.pampille || pampilleIntegree(c)) ? boulePampille(c) : {}),
      gen: L => assemblerComposition(c, { detail: L === 'detail' || typeof L === 'number' }) };   // un nombre = un tronçon (vignette)
  }
}
export let MINI_RECUL = 1;
export const reglerMiniRecul = v => { MINI_RECUL = v; };
export function genMiniChaine(motif, noeuds = 4) {
  // d'après tes fiches : 2 doubles 4×4 + connecteur (2) en 8 mm ;
  //  fleur       : 1 anneau 10 mm en haut, connecteur (2) 10 mm au milieu, 2 pétales par fleur (7 × 10 mm), connecteur (2) 8 mm au bout, puis le petit anneau
  //  alternative : 1 anneau 10 mm en haut, connecteurs (2) 10 mm au milieu et en bas (5 × 10 mm), puis le petit anneau
  const A = genChaineByzantine({ motif: 'fleur', nombre: 2 }), G = ANNEAU_10;
  const z0 = Math.min(...A.map(a => a.p[2])), tete = A.filter(a => a.R > 4 && Math.abs(a.p[1]) < 2 && a.p[2] < z0 + 1);
  const zFin = Math.max(...A.filter(a => a.R > 4 && Math.abs(a.p[1]) < 2).map(a => a.p[2]));
  let B = A.filter(a => !tete.includes(a));
  B.unshift({ ...tete[0], p: [0, 0, tete[0].p[2]] });                                       // un seul anneau en haut
  if (motif !== 'fleur') B = B.filter(a => !(a.R > 4 && Math.abs(a.p[1]) > 4));                        // alternative : sans pétales
  const dz = G.R - G.e * 0.4 - B[0].p[2];
  B = B.map(a => ({ ...a, p: [a.p[0], a.p[1], +(a.p[2] + dz).toFixed(3)] }));
  // connecteur (2) au bout, puis le petit anneau de la pampille 4 mm.
  // fleur : ce connecteur est en 8 mm (ta fiche : 7 anneaux de 10 mm = 1 en haut + connecteur du milieu + 4 pétales)
  let zf = zFin + dz, Rb = G.R;
  if (motif === 'fleur') { const H = ANNEAU_8, recul = (G.R - H.R) * MINI_RECUL; Rb = H.R;
    B = B.map(a => a.R > 4 && Math.abs(a.p[1]) < 2 && a.p[2] > zf - 1 ? { ...a, R: H.R, e: H.e, p: [a.p[0], a.p[1], +(a.p[2] - recul).toFixed(3)] } : a); zf -= recul; }
  B.push({ p: [0, 0, +(zf + Rb + PETIT_MINI.R * 0.45).toFixed(3)], n: [0, 1, 0], R: PETIT_MINI.R, e: PETIT_MINI.e });
  return B;
}
export const NB_MOTIFS = { 'chaine-8': 14, 'chaine-10': 11.5, 'chaine-intercalaire': 13, 'chaine-fleur': 13 };
export const MOTIF_DETAIL = { 'chaine-8': 2, 'chaine-10': 1, 'chaine-intercalaire': 2, 'chaine-fleur': 1 };
/* Longueur d'un motif (pour les vignettes « Choisis ta chaîne ») : intercalaire ≈ 5,5 cm, fleur ≈ 3,3 cm, 8 mm ≈ 4,8 cm, 10 mm ≈ 4 cm */
export const LONGUEUR_MOTIF = { 'chaine-intercalaire': 55, 'chaine-fleur': 33, 'chaine-8': 48, 'chaine-10': 40 };   // tes mesures
/* La chaîne pend entre ses deux mousquetons (chaînette) : anneaux générés le long de z (0 → L), posés sur la courbe.
   Les deux bouts restent à la même hauteur (y = 0), écartés de « portee » × longueur ; le creux descend vers -y. */
export function pendreChaine(A, { portee = 0.72 } = {}) {
  if (!A.length) return A;
  const L = Math.max(...A.map(a => a.p[2])) - Math.min(...A.map(a => a.p[2])), z0 = Math.min(...A.map(a => a.p[2]));
  const S = portee * L;
  let a = L / 2;                                         // paramètre de la chaînette : 2a·sinh(S/2a) = L
  { let lo = S / 60, hi = 50 * L;                     // dichotomie : la longueur décroît quand a grandit
    for (let i = 0; i < 80; i++) { a = (lo + hi) / 2; (2 * a * Math.sinh(S / (2 * a)) > L) ? (lo = a) : (hi = a); } }
  const ch = a * Math.cosh(S / (2 * a));
  return A.map(r => {
    const sc = (r.p[2] - z0) - L / 2, h = Math.hypot(a, sc);
    const Z = S / 2 + a * Math.asinh(sc / a), Y = h - ch;
    const tz = a / h, ty = sc / h, nz = -ty, ny = tz;                // tangente et normale dans le plan (z, y)
    const [x, y] = r.p, [nx, nY, nZ] = r.n;
    return { ...r, p: [x, +(Y + y * ny).toFixed(3), +(Z + y * nz).toFixed(3)].map((v, i) => i === 0 ? v : v),
      n: [nx, +(nY * ny + nZ * ty).toFixed(4), +(nY * nz + nZ * tz).toFixed(4)] };
  });
}
/* Finitions communes des breloques chainmail (croix, mini chaîne) */
export function optionsChainmail() {
  return [
    { id: 'fermoir', type: 'fermoir', nom: 'Fermoir', defaut: '#FB001',
      choix: [{ ref: '#FB001', libelle: 'Petit', supplement: 0 }, { ref: '#FB002', libelle: 'Grand', supplement: 0 }, { ref: '#MP-ex01', libelle: 'Mousqueton', supplement: 1.5 },
        { ref: '#FR-ex01', libelle: 'Rond', supplement: 1.5 }, { ref: '#FR-ex02', libelle: 'Mini rond', supplement: 1 }] },
    // la pampille du bas (petite boule argentée) peut être remplacée par une perle de culture
    { id: 'pampille', type: 'perle', place: 'pampille', nom: 'Perle de culture en pampille', perle: 'culture-8', categorie: 'culture', supplement: 3 },
    // ou une perle de culture accrochée en haut : à l'anneau de 10 mm du haut (fermoir petit / grand) ou à l'anneau pivotant du mousqueton
    { id: 'pampille-haut', type: 'perle', place: 'pampille-haut', nom: 'Perle de culture accrochée en haut', perle: 'culture-8', categorie: 'culture', supplement: 3 },
    { id: 'accroche', type: 'accroche', nom: 'Porte-clés & bundle',
      choix: [
        { id: 'pivot', libelle: 'Mousqueton', pieces: ['#MP-ex01'], supplement: 2 },
        { id: 'rond', libelle: 'Rond', pieces: ['#FR-ex01'], supplement: 1.5 },
        { id: 'mini-rond', libelle: 'Mini rond', pieces: ['#FR-ex02'], supplement: 1 },
        { id: 'rond-pivot', libelle: 'Mousqueton + rond', pieces: ['#FR-ex01', '#MP-ex01'], supplement: 3.5 },
      ],
      offre: { active: true, libelle: 'Fermoir rond offert', min: 2, prixMin: 15, piece: '#FR-ex01', remise: 1.5 } },
  ];
}
/* Modèles chainmail déjà publiés (éditeur) : on leur ajoute les nouvelles finitions sans que tu aies à les republier */
export function completerModeleChainmail(m0) {
  if (!m0 || !estChainmail(m0) || m0.type === 'chaine') return m0;
  const m = JSON.parse(JSON.stringify(m0)), ref = optionsChainmail();
  m.options ||= [];
  const optF = m.options.find(o => o.type === 'fermoir');
  if (optF && optF.choix) for (const c of ref.find(x => x.type === 'fermoir').choix.slice(2))      // mousqueton, rond, mini rond (mêmes suppléments que pour le bundle)
    if (!optF.choix.some(x => x.libelle === c.libelle || x.ref === c.ref)) optF.choix.push({ ...c });
  if (!m.options.some(o => o.place === 'pampille-haut')) {
    const o = ref.find(x => x.id === 'pampille-haut'), bas = m.options.find(x => x.place === 'pampille');
    const k = m.options.indexOf(bas); m.options.splice(k >= 0 ? k + 1 : m.options.length, 0, { ...o, supplement: bas?.supplement ?? o.supplement, categorie: bas?.categorie || o.categorie });
  }
  return m;
}
/* Breloque chainmail : la forme (croix…) se choisit comme une couleur ; chaque forme = une fiche bijou composition */
export function modeleChainmailDemo() {
  return {
    version: 12, nom: 'Breloque chainmail', slug: 'chainmail', unite: 'mm',
    zones: [
      { id: 'forme', nom: 'Forme', defaut: '#CM-ex01', defautNom: 'croix', repere: '#b4b6ba', categorie: 'chainmail' },
    ],
    prix: 15, bij_ref: '', bijZone: 'forme',   // la forme choisie = la fiche composition (« croix ») ; 15 € si pv vide
    options: optionsChainmail(),
    groupes: [
      { id: 'g-chainmail', nom: 'Chainmail', technique: 'chainmail', metal: 'acier', zoneForme: 'forme', pos: [0, 0, 0], rot: [0, 0, 0],
        accessoires: [{ ref: '#FB001', type: 'mousqueton', metal: 'argent', taille: 12, pos: [0, 0, 0], rot: [0, 0, 0] }],
        fil: { actif: false }, comblement: false, perles: [], anneaux: genCroixByzantine(),
        pampille: { t: 'ronde-3', k: '#PM-ex02', kNom: 'ronde argentée 3 mm' } },
    ],
  };
}
/* Mini chaîne : byzantine fleur ou alternative, 3 ou 4 nœuds (chaque combinaison = une fiche « mini chaîne … »),
   pampille 4 mm en bas, mêmes finitions que la croix ; d'autres breloques peuvent s'accrocher à ses anneaux de 10 mm */
export function modeleMiniChaineDemo() {
  return {
    version: 1, nom: 'Mini chaîne', slug: 'mini-chaine', unite: 'mm',
    zones: [{ id: 'forme', nom: 'Motif et longueur', defaut: '#MC-ex02', defautNom: 'byzantine fleur · 4 nœuds', repere: '#b4b6ba', categorie: 'mini chaine' }],
    prix: 18, bij_ref: '', bijZone: 'forme',
    options: optionsChainmail(),
    groupes: [
      { id: 'g-mini', nom: 'Mini chaîne', technique: 'chainmail', metal: 'acier', zoneForme: 'forme', pos: [0, 0, 0], rot: [0, 0, 0],
        accessoires: [{ ref: '#FB001', type: 'mousqueton', metal: 'argent', taille: 12, pos: [0, 0, 0], rot: [0, 0, 0] }],
        fil: { actif: false }, comblement: false, perles: [], anneaux: genMiniChaine('fleur', 4),
        pampille: { t: 'ronde-4', k: '#PM-ex03', kNom: 'ronde argentée 4 mm' } },
    ],
  };
}
export const estMiniChaine = m => !!m?.groupes?.some(g => g.technique === 'chainmail' && /mini/.test(g.id || '')) || /^mini-chaine/.test(m?.slug || '');
/* forme chainmail choisie d'une pièce ({ modele, couleurs }) : 'croix', 'mini-fleur-4'… */
export function formeDe(br, parRef) {
  const g = (br?.modele?.groupes || []).find(x => x.technique === 'chainmail'); if (!g?.zoneForme) return null;
  const z = (br.modele.zones || []).find(x => x.id === g.zoneForme);
  return parRef[br.couleurs?.[g.zoneForme] || z?.defaut]?.forme || null;
}
export const estMiniForme = (br, parRef) => !!FORMES_CHAINMAIL[formeDe(br, parRef)]?.mini;
export const modeleCroixDemo = modeleChainmailDemo;     // ancien nom
export const estChainmail = m => !!m?.groupes?.some(g => g.technique === 'chainmail');

/* Breloque perle de culture : la perle sur clou à boucle, petite boule argentée dessous, fermoir breloque */
export function modelePerleCultureDemo() {
  const T = typePerle('culture-8'), B = typePerle('ronde-3'), q = quatDe(new THREE.Vector3(0, 0, 1));
  const zP = 1.2 + T.H / 2, zB = 1.2 + T.H + 0.1 + B.H / 2;
  return {
    version: 12, nom: 'Breloque perle de culture', slug: 'perle-culture', unite: 'mm',
    zones: [
      { id: 'perle', nom: 'Perle de culture', defaut: '#PC-ex01', defautNom: 'perle de culture rose', repere: '#d9b0a6', categorie: 'culture' },
    ],
    prix: 5, bij_ref: '', bijNom: 'perle.*culture',  // fiche composition « perles de culture » ; 5 € si pv vide
    options: [
      { id: 'fermoir', type: 'fermoir', nom: 'Fermoir', defaut: '#FB001',
        choix: [{ ref: '#FB001', libelle: 'Petit', supplement: 0 }, { ref: '#FB002', libelle: 'Grand', supplement: 0 }] },
      { id: 'accroche', type: 'accroche', nom: 'Porte-clés & bundle',
        choix: [
          { id: 'pivot', libelle: 'Mousqueton', pieces: ['#MP-ex01'], supplement: 2 },
          { id: 'rond', libelle: 'Rond', pieces: ['#FR-ex01'], supplement: 1.5 },
          { id: 'mini-rond', libelle: 'Mini rond', pieces: ['#FR-ex02'], supplement: 1 },
          { id: 'rond-pivot', libelle: 'Mousqueton + rond', pieces: ['#FR-ex01', '#MP-ex01'], supplement: 3.5 },
        ],
        offre: { active: true, libelle: 'Fermoir rond offert', min: 2, prixMin: 15, piece: '#FR-ex01', remise: 1.5 } },
    ],
    groupes: [
      { id: 'g-perle', nom: 'Perle de culture', technique: 'pampille', pos: [0, 0, 0], rot: [0, 0, 0],
        accessoires: [{ ref: '#FB001', type: 'mousqueton', metal: 'argent', taille: 12, pos: [0, 0, 0], rot: [0, 0, 0] }],
        fil: { actif: true, metal: 'argent' }, comblement: false, boucles: [[0, 0, 0.05]], finFil: +(zB + B.H / 2).toFixed(3),
        perles: [
          { t: 'culture-8', p: [0, 0, +zP.toFixed(3)], q, z: 'perle', r: 0, c: 0, n: 0, l: 'pampille', s: null, a: null },
          { t: 'ronde-3', p: [0, 0, +zB.toFixed(3)], q, z: null, k: '#PM-ex02', kNom: 'ronde argentée 3 mm', partie: 'Arrêt', r: 0, c: 1, n: 0, l: 'pampille', s: null, a: null },
        ] },
    ],
  };
}
/* Chaîne de sac : le motif d'anneaux (double byzantine intercalaire, fleur, 8 mm, 10 mm) se choisit comme la forme
   de la breloque chainmail ; chaque motif = une fiche bijou (prix, production, stock). Mousqueton à chaque bout ;
   les breloques / le bundle s'accrochent près du premier mousqueton. type: 'chaine' = 3e parcours. */
export function modeleChaineSacDemo() {
  return {
    version: 2, nom: 'Chaîne de sac', slug: 'chaine-sac', type: 'chaine', unite: 'mm', prix: 25, bij_ref: '', bijZone: 'motif',
    zones: [{ id: 'motif', nom: 'Motif de la chaîne', defaut: '#CH-ex01', defautNom: 'double byzantine intercalaire', repere: '#b4b6ba', categorie: 'chaines de sac' }],
    options: [],
    groupes: [{ id: 'g-chaine', nom: 'Chaîne', technique: 'chainmail', metal: 'acier', zoneForme: 'motif', pendre: true, pos: [0, 0, 0], rot: [0, 0, 0],
      accessoires: [
        { ref: '#MP-ex01', type: 'mousqueton-pivot', metal: 'argent', taille: 34, bout: 'debut', pos: [0, 0, 0], rot: [90, 0, 0] },
        { ref: '#MP-ex01', type: 'mousqueton-pivot', metal: 'argent', taille: 34, bout: 'fin', pos: [0, 0, 0], rot: [90, 0, 0] },
      ],
      fil: { actif: false }, comblement: false, perles: [], anneaux: genChaineByzantine({ motif: 'intercalaire', longueur: 200 }) }],
  };
}
/* Chaîne + breloques (ou bundle) accrochées près du premier mousqueton, pendantes sous la chaîne */
export function composerChaine({ chaine, breloques = [], pieces = [], compos = null, mousqueton = null, fermoirs = [], catalogue = [] }) {
  const fermParRef = Object.fromEntries(fermoirs.map(f => [f.ref, f]));
  const parRef = Object.fromEntries(catalogue.map(c => [c.ref, c]));
  const out = { version: 8, nom: 'Chaîne de sac', zones: [], groupes: [], options: [] };
  const couleurs = {}, options = {};
  const e = new THREE.Euler(), q = new THREE.Quaternion(), un = new THREE.Vector3(1, 1, 1);
  const ajouter = (br, i, M) => {
    const pre = 'b' + i + ':', m = br.modele, gi0 = out.groupes.length;
    for (const g of m.groupes || []) {
      const rot = g.rot || [0, 0, 0];
      const Mg = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(g.pos || [0, 0, 0]), q.setFromEuler(e.set(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG)), un);
      const W = M.clone().multiply(Mg), p = new THREE.Vector3(), qq = new THREE.Quaternion(), sc = new THREE.Vector3();
      W.decompose(p, qq, sc); const ee = new THREE.Euler().setFromQuaternion(qq);
      out.groupes.push({ ...g, id: pre + g.id, ...(g.zoneForme ? { zoneForme: pre + g.zoneForme } : {}), pos: p.toArray(), rot: [ee.x / DEG, ee.y / DEG, ee.z / DEG],
        perles: (g.perles || []).map(b => ({ ...b, z: b.z ? pre + b.z : b.z })) });
    }
    for (const z of m.zones || []) out.zones.push({ ...z, id: pre + z.id, breloque: i });
    for (const o of m.options || []) if (o.type !== 'accroche') out.options.push({ ...o, id: pre + o.id, gi: gi0 });
    for (const [k, v] of Object.entries(br.couleurs || {})) couleurs[pre + k] = v;
    for (const [k, v] of Object.entries(br.options || {})) options[pre + k] = v;
  };
  ajouter(chaine, 0, new THREE.Matrix4());
  if (!breloques.length) return { modele: out, couleurs, options };
  // breloques cochées « sur la chaîne » : réparties sur les anneaux de 10 mm de la chaîne (qui pend) ; les autres forment le bundle du mousqueton
  const Abrut = anneauxDeForme(chaine, parRef), idx = pointsSurChaine(Abrut, { indices: true }), H = pendreChaine(Abrut);
  const rx = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  const zAcc = i => pointAccrocheBreloque(breloques[i].modele, breloques[i].options || {}, fermParRef, parRef);
  // mini chaîne : elle pend droite (sur un anneau de la chaîne ou au mousqueton) et porte les breloques cochées « sur la mini chaîne »
  const iMini = breloques.findIndex(br => (estMiniChaine(br.modele) || estMiniForme(br, parRef)) && br.surChaine !== 'mini');
  const ptsMini = iMini >= 0 ? pointsSurChaine(anneauxDeForme(breloques[iMini], parRef), { vertical: true }) : [];
  const surMiniI = breloques.map((br, i) => i).filter(i => breloques[i].surChaine === 'mini' && ptsMini.length && i !== iMini);
  const surI = breloques.map((br, i) => i).filter(i => breloques[i].surChaine === true && idx.length);
  const bundleI = breloques.map((br, i) => i).filter(i => !surI.includes(i) && !surMiniI.includes(i));
  const Ms = {};
  if (surI.length) {
    const places = repartir(surI.length, idx.length);
    surI.forEach((i, k) => {
      const r = H[idx[places[k]]], c = places.filter(x => x === places[k]).length, rr = places.slice(0, k).filter(x => x === places[k]).length;
      const th = c > 1 ? (rr - (c - 1) / 2) * 0.45 : 0;               // plusieurs au même anneau : en éventail
      const P = new THREE.Vector3(r.p[0], r.p[1] - r.R, r.p[2]);
      Ms[i] = new THREE.Matrix4().makeTranslation(P.x, P.y, P.z).multiply(rx).multiply(new THREE.Matrix4().makeRotationX(th)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -zAcc(i)));
    });
  }
  if (iMini >= 0 && Ms[iMini] && surMiniI.length) surMini(surMiniI, ptsMini, breloques.map((_, i) => zAcc(i))).forEach((M, k) => { Ms[surMiniI[k]] = Ms[iMini].clone().multiply(M); });
  for (const i of Object.keys(Ms).map(Number).sort((a, b) => a - b)) ajouter(breloques[i], i + 1, Ms[i]);
  if (!bundleI.length) return { modele: out, couleurs, options };
  // porte-clés (compositions bundle) : chacun accroché au mousqueton de la chaîne (ou à un mousqueton en supplément qui porte les ronds),
  // ou à un anneau de 10 mm de la chaîne (« sur la chaîne »)
  const miniAuBundle = iMini >= 0 && bundleI.includes(iMini) && surMiniI.length;   // mini chaîne au mousqueton : ses breloques restent dessus
  const groupes = (compos || [{ indices: bundleI, pieces, surChaine: false }]).map(c => {
    const ind = c.indices.filter(i => bundleI.includes(i));
    if (miniAuBundle && ind.includes(iMini)) ind.push(...surMiniI);
    return { ...c, indices: ind.sort((a, b) => a - b), pieces: c.pieces || [] };
  }).filter(c => c.indices.length);
  const hautDe = pcs => { const P = piecesAccroche(pcs); return P.length ? P[P.length - 1].z + (P[P.length - 1].haut || 0) : 0; };
  const r0 = H[0], yM = r0.p[1] + r0.R - 0.5;
  // accroché dans l'anneau pivotant du mousqueton de la chaîne, en bas côté extérieur : il pend à côté de la chaîne, sans la chevaucher
  const tM = (chaine.modele.groupes || []).flatMap(g => g.accessoires || []).find(x => x.bout === "debut")?.taille || 34, R1 = 0.167 * tM, phi = 62 * DEG;
  const A = new THREE.Vector3(1.6, yM + R1 * (1 - Math.cos(phi)) + 0.4, r0.p[2] - R1 * Math.sin(phi));
  let Mpiv = null, attP = null;
  if (mousqueton) { Mpiv = new THREE.Matrix4().makeTranslation(A.x, A.y, A.z).multiply(rx).multiply(new THREE.Matrix4().makeTranslation(0, 0, -hautDe([mousqueton])));
    attP = piecesAccroche([mousqueton])[0].attache; fusionnerSupport(out, [mousqueton], Mpiv); }
  const surC = groupes.filter(c => c.surChaine && idx.length), auM = groupes.filter(c => !surC.includes(c));
  const placesC = repartir(surC.length, idx.length).map(x => idx.length - 1 - x);
  const subs = new Map(groupes.map(c => { const sub = composerBundle({ breloques: c.indices.map(i => ({ ...breloques[i], surChaine: surMiniI.includes(i) })), pieces: c.pieces, fermoirs, catalogue });
    const h = hautDe(c.pieces); return [c, { sub, h, ...etendueCompo(sub.modele, h) }]; }));
  // plusieurs porte-clés au mousqueton : éventail calculé sur leur vraie largeur (lisibles, sans se chevaucher), ouvert vers l'extérieur
  const K = auM.length, angM = [0];
  if (K > 1) { const L = auM.map(c => subs.get(c)), Lm = Math.max(20, L.reduce((t, x) => t + x.long, 0) / K * 0.8);
    for (let k = 1; k < K; k++) angM.push(angM[k - 1] + Math.min(1.0, ((L[k - 1].y1 - L[k - 1].yc) + (L[k].yc - L[k].y0) + 12) / Lm)); }
  const milM = (angM[0] + angM[K - 1]) / 2;
  groupes.forEach(c => {
    const { sub, h, yc } = subs.get(c); let M;
    if (surC.includes(c)) { const r = H[idx[placesC[surC.indexOf(c)]]];
      M = new THREE.Matrix4().makeTranslation(r.p[0], r.p[1] - r.R, r.p[2]).multiply(rx).multiply(new THREE.Matrix4().makeTranslation(0, 0, -h)); }
    else { const k = auM.indexOf(c), th = K > 1 ? -(angM[k] - milM) + 0.35 : 0.32, dy = K > 1 ? -yc : 0;
      if (Mpiv) { const a = K > 1 ? (angM[k] - milM) * 0.6 : 0, P = new THREE.Vector3(0, attP.rayon * Math.sin(a), attP.centre + attP.rayon * Math.cos(a));
        M = Mpiv.clone().multiply(new THREE.Matrix4().makeTranslation(P.x, P.y, P.z)).multiply(new THREE.Matrix4().makeRotationX(th)).multiply(new THREE.Matrix4().makeTranslation(0, dy, -h)); }
      else M = new THREE.Matrix4().makeTranslation(A.x, A.y, A.z).multiply(rx).multiply(new THREE.Matrix4().makeRotationX(th)).multiply(new THREE.Matrix4().makeTranslation(0, dy, -h)); }
    fusionner({ modele: out, couleurs, options }, sub, M, j => c.indices[j] + 1);
  });
  return { modele: out, couleurs, options };
}
/* Porte-clés d'un modèle composé, posé avec la matrice M (scène : modele.supports) */
function fusionnerSupport(out, pieces, M) {
  const p = new THREE.Vector3(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(); M.decompose(p, qq, sc); const ee = new THREE.Euler().setFromQuaternion(qq);
  (out.supports ||= []).push({ pieces, pos: p.toArray(), rot: [ee.x / DEG, ee.y / DEG, ee.z / DEG] });
}
/* Ajoute un modèle composé (bundle…) dans un autre, posé avec la matrice M ; renum : numéro de breloque d'origine → numéro final */
export function fusionner(cible, sub, M, renum = j => j) {
  const { modele: out, couleurs, options } = cible, e = new THREE.Euler(), q = new THREE.Quaternion(), un = new THREE.Vector3(1, 1, 1);
  const pre = id => id.replace(/^b(\d+):/, (m, n) => 'b' + renum(+n) + ':');
  const gi0 = out.groupes.length;
  for (const g of sub.modele.groupes) {
    const rot = g.rot || [0, 0, 0];
    const W = M.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3().fromArray(g.pos || [0, 0, 0]), q.setFromEuler(e.set(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG)), un));
    const pp = new THREE.Vector3(), q2 = new THREE.Quaternion(), s2 = new THREE.Vector3(); W.decompose(pp, q2, s2); const e2 = new THREE.Euler().setFromQuaternion(q2);
    out.groupes.push({ ...g, id: pre(g.id), ...(g.zoneForme ? { zoneForme: pre(g.zoneForme) } : {}), pos: pp.toArray(), rot: [e2.x / DEG, e2.y / DEG, e2.z / DEG],
      perles: (g.perles || []).map(x => ({ ...x, z: x.z ? pre(x.z) : x.z })) });
  }
  for (const z of sub.modele.zones || []) out.zones.push({ ...z, id: pre(z.id), breloque: renum(z.breloque) });
  for (const o of sub.modele.options || []) out.options.push({ ...o, id: pre(o.id), gi: (o.gi ?? 0) + gi0 });
  for (const [k, v] of Object.entries(sub.couleurs || {})) couleurs[pre(k)] = v;
  for (const [k, v] of Object.entries(sub.options || {})) options[pre(k)] = v;
  for (const sp of [sub.modele.support, ...(sub.modele.supports || [])].filter(x => x?.pieces?.length)) {
    const r = sp.rot || [0, 0, 0];
    fusionnerSupport(out, sp.pieces, M.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3().fromArray(sp.pos || [0, 0, 0]), q.setFromEuler(e.set(r[0] * DEG, r[1] * DEG, r[2] * DEG)), un)));
  }
}
/* Points (repère du modèle) des groupes choisis : perles, anneaux, accessoires, avec une marge autour de chaque groupe */
export function pointsModele(modele, garder = () => true, marge = 4) {
  const out = [], e = new THREE.Euler(), q = new THREE.Quaternion(), un = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  for (const g of modele.groupes || []) { if (!garder(g)) continue;
    const r = g.rot || [0, 0, 0], W = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(g.pos || [0, 0, 0]), q.setFromEuler(e.set(r[0] * DEG, r[1] * DEG, r[2] * DEG)), un);
    const pts = [...(g.perles || []), ...(g.anneaux || [])].map(b => b.p).filter(Boolean), m = g.technique === 'argile' || pts.length < 3 ? 15 : marge;
    for (const p of pts.length ? pts : [[0, 0, 0]]) { v.fromArray(p).applyMatrix4(W); for (const d of [[m, 0, 0], [-m, 0, 0], [0, m, 0], [0, -m, 0], [0, 0, m], [0, 0, -m]]) out.push([v.x + d[0], v.y + d[1], v.z + d[2]]); }
  }
  for (const sp of modele.supports || []) if (garder({ id: 'support' })) out.push(sp.pos);
  return out;
}
/* Encombrement d'un porte-clés composé, dans son repère : y (largeur), et longueur de pendaison sous l'accroche (h) */
function etendueCompo(modele, h = 0) {
  let y0 = Infinity, y1 = -Infinity, zMin = Infinity, zMax = -Infinity; const e = new THREE.Euler(), q = new THREE.Quaternion(), un = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  for (const g of modele.groupes || []) {
    const r = g.rot || [0, 0, 0], W = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(g.pos || [0, 0, 0]), q.setFromEuler(e.set(r[0] * DEG, r[1] * DEG, r[2] * DEG)), un);
    const pts = [...(g.perles || []), ...(g.anneaux || [])].map(b => b.p).filter(Boolean);
    const marge = g.technique === 'argile' || pts.length < 3 ? 15 : 2.5;   // argile (un seul disque d'environ 30 mm) : sa vraie taille
    for (const p of pts.length ? pts : [[0, 0, 0]]) { v.fromArray(p).applyMatrix4(W);
      y0 = Math.min(y0, v.y - marge); y1 = Math.max(y1, v.y + marge); zMin = Math.min(zMin, v.z - marge); zMax = Math.max(zMax, v.z + marge); }
  }
  if (!isFinite(y0)) return { y0: -10, y1: 10, yc: 0, long: 30 };
  return { y0, y1, yc: (y0 + y1) / 2, long: Math.max(Math.abs(h - zMin), Math.abs(zMax - h)) };
}
/* Plusieurs porte-clés (compositions bundle : un rond, un mini rond…), éventuellement montés ensemble sur un mousqueton.
   compos : [{ breloques, indices (numéros des breloques), pieces }] ; mousqueton : la pièce mousqueton (ou null) */
export function composerCompos({ compos, mousqueton = null, fermoirs = [], catalogue = [] }) {
  const ok = compos.filter(c => c.breloques.length);
  if (ok.length === 1 && !mousqueton && ok[0].indices.every((v, j) => v === j)) return composerBundle({ breloques: ok[0].breloques, pieces: ok[0].pieces, fermoirs, catalogue });
  const cible = { modele: { version: 8, nom: 'Bundle', zones: [], groupes: [], options: [], supports: [] }, couleurs: {}, options: {} };
  const hautDe = pcs => { const P = piecesAccroche(pcs); return P.length ? P[P.length - 1].z + (P[P.length - 1].haut || 0) : 0; };
  const K = ok.length, att = mousqueton ? piecesAccroche([mousqueton])[0].attache : null;
  if (mousqueton) fusionnerSupport(cible.modele, [mousqueton], new THREE.Matrix4());
  // chaque porte-clés prend la place qu'il occupe vraiment (largeur mesurée) : ils ne se chevauchent plus
  const subs = ok.map(c => { const sub = composerBundle({ breloques: c.breloques, pieces: c.pieces, fermoirs, catalogue }), h = hautDe(c.pieces);
    return { c, sub, h, ...etendueCompo(sub.modele, h) }; });
  const GAP = 6;
  if (att) {
    // éventail autour du mousqueton : écart angulaire = (demi-largeurs + marge) / longueur de pendaison
    // chaque porte-clés pend dans l'axe du rayon, sur tout le bas de l'anneau du mousqueton ; l'écart tient compte de la largeur de chaque
    // porte-clés garni (breloques comprises) mesurée à mi-hauteur : ils ne se chevauchent pas, ni entre eux ni avec leurs breloques
    const dist = x => att.rayon + Math.max(8, x.long * 0.45);
    const ang = [0]; for (let k = 1; k < K; k++) ang.push(ang[k - 1] + ((subs[k - 1].y1 - subs[k - 1].yc) + (subs[k].yc - subs[k].y0) + GAP * 1.5) / ((dist(subs[k - 1]) + dist(subs[k])) / 2));
    const mil = (ang[0] + ang[K - 1]) / 2, ouv = (ang[K - 1] - ang[0]) / 2, serre = ouv > 1.4 ? 1.4 / ouv : 1;
    subs.forEach((x, k) => { const th = -(ang[k] - mil) * serre;
      const M = new THREE.Matrix4().makeTranslation(0, 0, att.centre).multiply(new THREE.Matrix4().makeRotationX(th)).multiply(new THREE.Matrix4().makeTranslation(0, -x.yc, att.rayon - x.h));
      fusionner(cible, x.sub, M, j => x.c.indices[j]); });
  } else {                                                                  // porte-clés séparés : côte à côte
    const larg = subs.map(x => x.y1 - x.y0), tot = larg.reduce((t, w) => t + w, 0) + GAP * (K - 1);
    let y = -tot / 2;
    subs.forEach((x, k) => { const M = new THREE.Matrix4().makeTranslation(0, y - x.y0, 0); y += larg[k] + GAP; fusionner(cible, x.sub, M, j => x.c.indices[j]); });
  }
  return cible;
}
export const estChaineSac = m => m?.type === 'chaine' || !!m?.groupes?.some(g => g.technique === 'chaine');
export const estPerleCulture = m => !!m?.groupes?.some(g => g.technique === 'pampille');

/* Anciens exemples encore enregistrés dans le navigateur ? */
export const estAncienneDemo = m => !!m && (['Poisson (exemple)', 'Poisson dessus-dessous (exemple)'].includes(m.nom)
  || (/Bona Nodi \(exemple\)$/.test(m.nom || '') && (m.version || 0) < 10));

/* Statistiques : nombre de perles par type et par couleur (utile pour le stock) */
export function compterPerles(modele, couleurs = {}) {
  const zones = Object.fromEntries((modele.zones || []).map(z => [z.id, z]));
  const parRef = {};
  for (const g of modele.groupes || []) for (const b of g.perles) {
    const ref = b.k || couleurs[b.z] || zones[b.z]?.defaut || '—';
    const cle = ref + '|' + b.t;
    parRef[cle] = (parRef[cle] || 0) + 1;
  }
  return Object.entries(parRef).map(([k, n]) => {
    const [ref, type] = k.split('|');
    return { ref, type, n };
  });
}

/* --------------------------------------------------------------------------
   5. SCÈNE 3D
   -------------------------------------------------------------------------- */
export class ScenePerles {
  constructor(conteneur, { catalogue = CATALOGUE_DEMO, detail = 1, autoRotation = false } = {}) {
    this.conteneur = conteneur;
    this.detail = detail;
    this.couleurs = {};
    this.vueZones = false;
    this.plates = [];
    this.maillages = [];
    this.cacheMat = new Map();
    this.definirCatalogue(catalogue);

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.domElement.style.display = 'block';
    r.domElement.style.width = '100%';
    r.domElement.style.height = '100%';
    conteneur.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const sol = new THREE.DirectionalLight(0xffffff, 1.4);
    sol.position.set(20, 40, 30);
    this.scene.add(sol, new THREE.AmbientLight(0xffffff, 0.25));

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 2000);
    this.camera.position.copy(DIR_FACE).multiplyScalar(60);     // de face : le motif se voit dès le départ
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.autoRotate = autoRotation;
    this.controls.autoRotateSpeed = 1.2;

    this.racine = new THREE.Group();
    this.scene.add(this.racine);

    // halo de surbrillance (perles survolées / sélectionnées)
    this.geoHalo = new THREE.SphereGeometry(1, 16, 12);
    this.matHalo = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
    this.halo = null;

    this.raycaster = new THREE.Raycaster();
    this._ro = new ResizeObserver(() => this.redimensionner());
    this._ro.observe(conteneur);
    this.redimensionner();

    const boucle = () => {
      this._raf = requestAnimationFrame(boucle);
      if (this.enPause) return;                            // studio réseaux : il pilote lui-même le rendu
      this.controls.update();
      r.render(this.scene, this.camera);
    };
    boucle();
  }

  /* Fermoirs de ta base : l'accessoire d'un groupe prend taille / métal / forme de sa ref */
  definirFermoirs(fermoirs) {
    this.fermoirs = fermoirs || [];
    this.fermoirsParRef = Object.fromEntries(this.fermoirs.map(f => [f.ref, f]));
    if (this.modele) this.reconstruire();
  }
  /* Choix du client pour les options du modèle : { fermoir: '#FM…', etoile: '#PE…' | null } */
  definirOptions(choix) {
    this.choixOptions = { ...(choix || {}) };
    if (this.modele) this.rafraichir();
  }

  definirCatalogue(catalogue) {
    this.catalogue = catalogue || [];
    this.parRef = Object.fromEntries(this.catalogue.map(c => [c.ref, c]));
    for (const m of this.cacheMat.values()) m.dispose();
    this.cacheMat.clear();
    if (this.modele) this.reconstruire();
  }

  definirModele(modele, { cadrer = false } = {}) {
    this.modele = modele;
    this.zonesParId = Object.fromEntries((modele.zones || []).map(z => [z.id, z]));
    this._aplatir();
    this._extrasOptions();
    this.reconstruire();
    if (cadrer) this.cadrer();
  }

  /* couleurs : { idZone: ref } — ne touche pas au placement des perles */
  definirCouleurs(couleurs) {
    this.couleurs = { ...couleurs };
    this._extrasSelonForme();
    this.reconstruire();
  }

  definirCouleurZone(zone, ref) {
    this.couleurs[zone] = ref;
    this._extrasSelonForme();
    this.reconstruire();
  }
  // la forme chainmail (croix, mini chaîne…) choisie change la pampille et la perle accrochée en haut : on les replace
  _extrasSelonForme() { if (this.modele?.groupes?.some(g => g.zoneForme)) { this._aplatir(); this._extrasOptions(); } }

  refPour(b) {
    if (b.k) return b.k;
    if (b.z && this.couleurs[b.z]) return this.couleurs[b.z];
    const z = this.zonesParId?.[b.z];
    return z?.defaut || null;
  }

  _aplatir() {
    this.plates = [];
    this.ponts = [];
    this.matGroupes = [];
    const mg = new THREE.Matrix4(), m = new THREE.Matrix4();
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    const e = new THREE.Euler(), qg = new THREE.Quaternion();
    (this.modele.groupes || []).forEach((g, gi) => {
      if (g.cache) return;
      const rot = g.rot || [0, 0, 0];
      e.set(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG);
      mg.compose(new THREE.Vector3().fromArray(g.pos || [0, 0, 0]), qg.setFromEuler(e), s);
      this.matGroupes[gi] = mg.clone();
      if (gi === 0) this.matPremier = mg.clone();
      g.perles.forEach((b, bi) => {
        p.fromArray(b.p);
        q.fromArray(b.q || [0, 0, 0, 1]);
        m.compose(p, q, s).premultiply(mg);
        this.plates.push({ gi, bi, b, m: m.clone() });
      });
      // comblement : un « pont » entre chaque perle du flanc gauche et sa jumelle à droite
      if (g.comblement === false) return;
      const horsPont = b => b.s === 'oeil' || b.s === 'pupille';
      const droite = new Map();
      g.perles.forEach(b => { if (b.l === 'droite' && !horsPont(b)) droite.set(b.r + '|' + b.c, b); });
      g.perles.forEach(b => {
        if (b.l !== 'gauche' || horsPont(b)) return;
        const d = droite.get(b.r + '|' + b.c); if (!d) return;
        const len = d.p[0] - b.p[0]; if (len < 0.15) return;
        const mid = new THREE.Vector3((b.p[0] + d.p[0]) / 2, (b.p[1] + d.p[1]) / 2, (b.p[2] + d.p[2]) / 2);
        const T = typePerle(b.t);
        m.compose(mid, new THREE.Quaternion(), new THREE.Vector3(len, T.D * 0.4, T.D * 0.4)).premultiply(mg);
        this.ponts.push({ b, m: m.clone() });
      });
    });
  }

  /* Perles ajoutées par les options client (ex. perle étoile enfilée avant le fermoir) */
  _extrasOptions() {
    this.decalFermoir = {};                           // par groupe : place prise par les perles en option
    this.filsPampille = [];
    // perles de culture posées dans une composition chainmail, sur leur clou
    (this.modele?.groupes || []).forEach((g, gi) => { const mg = this.matGroupes?.[gi], A = mg && !g.cache && g.technique === 'chainmail' ? this._anneaux(g) || [] : [];
      A.forEach((a, i) => { if (!a.perle) return; const n = new THREE.Vector3().fromArray(a.n).normalize(), c = new THREE.Vector3().fromArray(a.p);
        this.plates.push({ gi: -1, bi: -1, b: { t: a.perle, k: a.perle === 'culture-8' ? refFixe('#PC-ex01', 'perle de culture rose', this.catalogue) : refFixe('#PM-ex02', 'ronde argentée 3 mm', this.catalogue), z: null, s: 'option', l: 'option' }, m: new THREE.Matrix4().compose(c, new THREE.Quaternion().fromArray(quatDe(n)), new THREE.Vector3(1, 1, 1)).premultiply(mg) });
        const l = a.R + 0.45; this.filsPampille.push({ gi, pts: [c.clone().addScaledVector(n, -(a.R + (a.haut || 0.45))).toArray(), c.clone().addScaledVector(n, a.arret ? a.R - 0.1 : l).toArray()] }); }); });
    // pampille sous une breloque chainmail : petite boule argentée, ou la perle choisie en option
    (this.modele?.groupes || []).forEach((g, gi) => {
      const mg = this.matGroupes?.[gi];
      if (!g.pampille || !mg || g.cache) return;
      const o = (this.modele.options || []).find(x => x.type === 'perle' && x.place === 'pampille' && (x.gi ?? 0) === gi);
      const ref = o && this.choixOptions?.[o.id];
      const FP = g.zoneForme && FORMES_CHAINMAIL[this.parRef[this.couleurs?.[g.zoneForme] || this.zonesParId?.[g.zoneForme]?.defaut]?.forme];
      const t = ref ? (this.parRef[ref]?.perle || o.perle || 'culture-8') : (FP?.pampille || g.pampille.t);
      const k = ref || (FP?.pampilleK ? refFixe(FP.pampilleK[0], FP.pampilleK[1], this.catalogue) : refFixe(g.pampille.k, g.pampille.kNom, this.catalogue));
      const T = typePerle(t), A = this._anneaux(g) || [];
      const zBas = A.length ? Math.max(...A.map(a => a.p[2] + a.R)) - 0.3 : 0;
      const z = zBas + 1.6 + T.H / 2;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(0, 0, z), new THREE.Quaternion().fromArray(quatDe(new THREE.Vector3(0, 0, 1))), new THREE.Vector3(1, 1, 1)).premultiply(mg);
      this.plates.push({ gi: -1, bi: -1, b: { t, k, z: null, s: 'option', l: 'option' }, m });
      let fin = z + T.H / 2 + 0.3;
      if (ref) {                                     // perle de culture choisie : la boule argentée (tige boule) en dessous, comme sur la breloque perle de culture
        const tb = g.pampille.t || 'ronde-3', TB = typePerle(tb), zb = z + T.H / 2 + 0.15 + TB.H / 2;
        const kb = refFixe(g.pampille.k, g.pampille.kNom, this.catalogue);
        const mb = new THREE.Matrix4().compose(new THREE.Vector3(0, 0, zb), new THREE.Quaternion().fromArray(quatDe(new THREE.Vector3(0, 0, 1))), new THREE.Vector3(1, 1, 1)).premultiply(mg);
        this.plates.push({ gi: -1, bi: -1, b: { t: tb, k: kb, kNom: g.pampille.kNom, z: null, s: 'option', l: 'option' }, m: mb });
        fin = zb + TB.H / 2 + 0.2;
      }
      this.filsPampille.push({ gi, de: zBas - 0.4, a: fin });
    });
    // perle de culture accrochée en haut (chainmail) : à l'anneau pivotant du mousqueton, sinon à l'anneau de 10 mm du haut
    (this.modele?.groupes || []).forEach((g, gi) => {
      const mg = this.matGroupes?.[gi];
      const o = (this.modele?.options || []).find(x => x.type === 'perle' && x.place === 'pampille-haut' && (x.gi ?? 0) === gi);
      const ref = o && this.choixOptions?.[o.id];
      if (!ref || !mg || g.cache) return;
      const optF = (this.modele.options || []).find(x => x.type === 'fermoir' && (x.gi ?? 0) === gi);
      const acc = g.accessoires?.[0], f = this.fermoirsParRef?.[(optF && this.choixOptions?.[optF.id]) || acc?.ref];
      const type = f?.type || acc?.type, phi = 55 * DEG;
      let hy, hz;
      if (type === 'mousqueton-pivot') { const R1 = 0.167 * (f?.taille || acc?.taille || 34); hy = R1 * Math.sin(phi); hz = -R1 + R1 * Math.cos(phi); }
      else { const A = this._anneaux(g) || [], a = A[0]; if (!a) return; hy = a.p[1] + a.R * Math.sin(phi); hz = a.p[2] + a.R * Math.cos(phi); }
      // anneau 0,5 mm passé dans l'anneau du haut, puis la perle sur son clou, en éventail vers l'extérieur (sans traverser la pièce)
      const T = typePerle(this.parRef[ref]?.perle || o.perle || 'culture-8'), TB = typePerle('ronde-3'), tP = this.parRef[ref]?.perle || o.perle || 'culture-8';
      const A = this._anneaux(g) || [], sgn = hy >= 0 ? 1 : -1, J = new THREE.Vector3(0, hy, hz + 1.1), rJ = 1.4;
      const distFil = (P, a) => { const n = new THREE.Vector3().fromArray(a.n).normalize(), v = P.clone().sub(new THREE.Vector3().fromArray(a.p)), h = v.dot(n), rho = v.addScaledVector(n, -h).length(); return Math.hypot(rho - a.R, h) - a.e; };
      let pose = null;
      for (let k = 0; k < 40 && !pose; k++) {
        const th = (28 + 4 * (k % 10)) * DEG, xo = Math.floor(k / 10) * 1.5;
        const d = new THREE.Vector3(0, sgn * Math.sin(th), Math.cos(th)).normalize();
        const L = J.clone().add(new THREE.Vector3(xo, 0, rJ)).addScaledVector(d, 0.9), P = L.clone().addScaledVector(d, 1.0 + T.H / 2), B = P.clone().addScaledVector(d, T.H / 2 + 0.15 + TB.H / 2);
        const libre = A.every(a => distFil(P, a) > T.D / 2 + 0.15 && distFil(B, a) > TB.D / 2 + 0.1);
        if (libre || k === 39) pose = { d, L, P, B, xo };
      }
      const { d, L, P, B, xo } = pose, q = new THREE.Quaternion().fromArray(quatDe(d));
      const place = v => new THREE.Matrix4().compose(v, q, new THREE.Vector3(1, 1, 1)).premultiply(mg);
      this.plates.push({ gi: -1, bi: -1, b: { t: tP, k: ref, z: null, s: 'option', l: 'option' }, m: place(P) });
      this.plates.push({ gi: -1, bi: -1, b: { t: 'ronde-3', k: refFixe('#PM-ex02', 'ronde argentée 3 mm', this.catalogue), z: null, s: 'option', l: 'option' }, m: place(B) });
      const fin = B.clone().addScaledVector(d, TB.H / 2 + 0.2), deb = L.clone().addScaledVector(d, 0.9);
      this.filsPampille.push({ gi, pts: [deb.toArray(), fin.toArray()],
        tores: [{ c: J.toArray(), n: [0, 1, 0], R: rJ, e: 0.25 }, { c: L.toArray(), n: [1, 0, 0], R: 0.9, e: 0.2 }],
        ...(xo ? { pont: [J.clone().add(new THREE.Vector3(0, 0, rJ)).toArray(), L.clone().addScaledVector(d, -0.9).toArray()] } : {}) });
    });
    for (const o of this.modele?.options || []) {
      if (o.type !== 'perle' || o.place === 'texte' || o.place === 'pampille' || o.place === 'pampille-haut') continue;
      const ref = this.choixOptions?.[o.id];
      const gi = o.gi ?? 0, mg = this.matGroupes?.[gi];
      if (!ref || !mg) continue;
      const type = this.parRef[ref]?.perle || o.perle || 'etoile-8';
      const T = typePerle(type);
      const d = this.decalFermoir[gi] || 0;
      const z = -0.35 - d - T.H / 2;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(0, 0, z),
        new THREE.Quaternion().fromArray(quatDe(new THREE.Vector3(0, 0, 1))), new THREE.Vector3(1, 1, 1)).premultiply(mg);
      this.plates.push({ gi: -1, bi: -1, b: { t: type, k: ref, z: null, s: 'option', l: 'option' }, m });
      this.decalFermoir[gi] = d + T.H + 0.15;
    }
  }

  /* À appeler après avoir déplacé/ajouté/supprimé des perles ou des groupes */
  rafraichir() {
    this._aplatir();
    this._extrasOptions();
    this.reconstruire();
  }

  _materiau(cle) {
    if (this.cacheMat.has(cle)) return this.cacheMat.get(cle);
    let mat;
    if (cle.startsWith('zone:')) {
      const z = this.zonesParId?.[cle.slice(5)];
      mat = new THREE.MeshStandardMaterial({ color: z?.repere || '#9a9a9a', roughness: 0.55 });
    } else if (cle === 'corps-lettre') {
      mat = new THREE.MeshPhysicalMaterial({ color: '#f6f4ee', roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.2 });
    } else if (cle === 'culture-rose') {
      mat = creerMateriau({ ...CATALOGUE_DEMO.find(c => c.ref === '#PC-ex01') });
    } else if (cle === 'aucune' || !this.parRef[cle]) {
      mat = new THREE.MeshStandardMaterial({ color: '#b9b6b0', roughness: 0.6 });
    } else {
      mat = creerMateriau(this.parRef[cle]);
    }
    this.cacheMat.set(cle, mat);
    return mat;
  }

  /* Bouts d'une chaîne composée (compositeur) : mousquetons du modèle, fermoir 10 mm (collier, choker) ou rien */
  _accessoiresSelonForme(g) {
    const acc = g.accessoires || [];
    if (!g.zoneForme) return acc;
    const f = FORMES_CHAINMAIL[this.parRef?.[this.couleurs?.[g.zoneForme] || this.zonesParId?.[g.zoneForme]?.defaut]?.forme];
    if (!f?.bouts || f.bouts === 'mousquetons') return acc;
    const autres = acc.filter(a => !a.bout);
    if (f.bouts === 'fermoir-10') return [...autres, { ref: null, type: 'mousqueton', metal: 'argent', taille: 16, bout: 'debut', pos: [0, 0, 0], rot: [90, 0, 0] }];
    if (f.bouts === 'autre' && f.boutsF?.type) { const F = f.boutsF, a = { ref: F.ref || null, type: F.type, metal: F.metal || 'argent', taille: F.taille || 16, pos: [0, 0, 0], rot: [90, 0, 0] };
      return [...autres, { ...a, bout: 'debut' }, ...(F.deux ? [{ ...a, bout: 'fin' }] : [])]; }
    return autres;
  }
  /* Anneaux d'un groupe chainmail : ceux de la forme choisie par le client (croix…) */
  _anneaux(g) {
    if (!g.zoneForme) return g.pendre && g.anneaux ? pendreChaine(g.anneaux) : g.anneaux;
    const ref = this.couleurs?.[g.zoneForme] || this.zonesParId?.[g.zoneForme]?.defaut;
    const f = this.parRef[ref]?.forme;
    if (!f || !FORMES_CHAINMAIL[f]) return g.pendre ? ((this._cachePend ||= new WeakMap()).get(g.anneaux) || (this._cachePend.set(g.anneaux, pendreChaine(g.anneaux || [])), this._cachePend.get(g.anneaux))) : g.anneaux;
    const cle = f + (g.pendre ? ':pend' : '');
    (this._cacheFormes ||= {})[cle] ||= g.pendre ? pendreChaine(FORMES_CHAINMAIL[f].gen()) : FORMES_CHAINMAIL[f].gen();
    return this._cacheFormes[cle];
  }

  /* Œil « double perle plate » : une perle heishi (colorée) reçoit une petite perle plate blanche
     entre elle et la rocaille ; la rocaille recule d'autant. Refait à chaque changement de couleur. */
  _yeuxDoubles() {
    this.plates = this.plates.filter(e => !e.ajout);
    for (const e of this.plates) if (e.m0) { e.m.copy(e.m0); delete e.m0; }
    if (this.vueZones) return;
    const po = new THREE.Vector3(), pp = new THREE.Vector3();
    for (const e of [...this.plates]) {
      if (e.b.s !== 'oeil' || !this.parRef[this.refPour(e.b)]?.double) continue;
      const d = this.zonesParId?.[e.b.z]?.double || { t: 'plate-4' };
      const k = refFixe(d.k, d.kNom || 'plate blanche 4 mm', this.catalogue);
      const pup = this.plates.find(p => p.gi === e.gi && p.b.s === 'pupille' && p.b.r === e.b.r && p.b.c === e.b.c && p.b.l === e.b.l);
      const T = typePerle(e.b.t), T2 = typePerle(d.t);
      po.setFromMatrixPosition(e.m);
      const dir = pup ? pp.setFromMatrixPosition(pup.m).clone().sub(po).normalize()
        : new THREE.Vector3().setFromMatrixColumn(e.m, 0).multiplyScalar(e.b.l === 'gauche' ? -1 : 1).normalize();
      const m = e.m.clone().setPosition(po.clone().addScaledVector(dir, (T.H + T2.H) / 2));
      this.plates.push({ gi: e.gi, bi: -1, b: { t: d.t, k, z: null, s: 'oeil2', l: e.b.l }, m, ajout: true });
      if (pup) { pup.m0 = pup.m.clone(); pup.m.setPosition(pp.addScaledVector(dir, T2.H * 0.9)); }
    }
  }

  reconstruire() {
    this._yeuxDoubles();
    for (const m of this.maillages) { this.racine.remove(m); m.dispose(); }
    this.maillages = [];
    for (const m of this.maillagesPonts || []) { this.racine.remove(m); m.dispose(); }
    this.maillagesPonts = [];
    if (!this.geoPont) { this.geoPont = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true); this.geoPont.rotateZ(Math.PI / 2); }
    const paquetsPonts = new Map();
    for (const p of this.ponts || []) {
      const ref = this.vueZones ? (p.b.k ? p.b.k : 'zone:' + (p.b.z || '')) : (this.refPour(p.b) || 'aucune');
      if (!paquetsPonts.has(ref)) paquetsPonts.set(ref, []);
      paquetsPonts.get(ref).push(p.m);
    }
    for (const [ref, ms] of paquetsPonts) {
      const mesh = new THREE.InstancedMesh(this.geoPont, this._materiau(ref), ms.length);
      ms.forEach((mm, i) => mesh.setMatrixAt(i, mm));
      mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
      this.racine.add(mesh); this.maillagesPonts.push(mesh);
    }
    for (const o of this.objAccessoires || []) this.racine.remove(o);
    this.objAccessoires = [];
    for (const g of this.geoFils || []) g.dispose();
    this.geoFils = [];
    const ml = new THREE.Matrix4(), el = new THREE.Euler(), un = new THREE.Vector3(1, 1, 1);
    (this.modele?.groupes || []).forEach((g, gi) => {
      if (g.cache || !this.matGroupes?.[gi]) return;
      if (g.fil && g.fil.actif !== false) {
        if (!this.geoBoucle) { this.geoBoucle = new THREE.TorusGeometry(0.34, RAYON_FIL * 0.8, 8, 20); this.geoBoucle.rotateY(Math.PI / 2); }
        for (const pt of [...bouclesArete(g), ...(g.boucles || []).map(a => new THREE.Vector3().fromArray(a))]) {
          const m = new THREE.Mesh(this.geoBoucle, matMetal(g.fil.metal || 'argent'));
          m.matrixAutoUpdate = false; m.matrix.copy(this.matGroupes[gi]).multiply(new THREE.Matrix4().makeTranslation(pt.x, pt.y, pt.z));
          this.racine.add(m); this.objAccessoires.push(m);
        }
        for (const pts of cheminsFil(g)) {
          const geo = geoFil(pts); this.geoFils.push(geo);
          const m = new THREE.Mesh(geo, matMetal(g.fil.metal || 'argent'));
          m.matrixAutoUpdate = false; m.matrix.copy(this.matGroupes[gi]);
          this.racine.add(m); this.objAccessoires.push(m);
        }
      }
      // chainmail : un maillage instancié par taille d'anneau
      const anneaux = this._anneaux(g);
      if (anneaux?.length) {
        const parTaille = new Map();
        for (const a of anneaux) { if (a.perle) continue; const k = a.R + '|' + a.e; if (!parTaille.has(k)) parTaille.set(k, []); parTaille.get(k).push(a); }
        const Zv = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion(), mm = new THREE.Matrix4();
        for (const [k, liste] of parTaille) {
          const [R, e] = k.split('|').map(Number);
          const ck = 'anneau|' + k;
          if (!cacheGeo.has(ck)) cacheGeo.set(ck, new THREE.TorusGeometry(R, e, 14, 48));
          const mesh = new THREE.InstancedMesh(cacheGeo.get(ck), matMetal(g.metal || 'acier'), liste.length);
          liste.forEach((a, i) => {
            q.setFromUnitVectors(Zv, new THREE.Vector3().fromArray(a.n).normalize());
            mm.compose(new THREE.Vector3().fromArray(a.p), q, new THREE.Vector3(1, 1, 1)).premultiply(this.matGroupes[gi]);
            mesh.setMatrixAt(i, mm);
          });
          mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
          this.racine.add(mesh); this.objAccessoires.push(mesh);
        }
      }
      for (const fp of (this.filsPampille || []).filter(f => f.gi === gi)) {   // clou de la pampille, boucle dans l'anneau du bas
        const geo = geoFil(fp.pts ? fp.pts.map(q => new THREE.Vector3(...q)) : [new THREE.Vector3(0, 0, fp.de), new THREE.Vector3(0, 0, fp.a)]); this.geoFils.push(geo);
        const m = new THREE.Mesh(geo, matMetal('argent'));
        m.matrixAutoUpdate = false; m.matrix.copy(this.matGroupes[gi]);
        this.racine.add(m); this.objAccessoires.push(m);
        for (const tr of fp.tores || []) {             // anneau 0,5 mm et boucle du clou (perle accrochée en haut)
          const t = new THREE.TorusGeometry(tr.R, tr.e, 10, 32);
          t.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3().fromArray(tr.n).normalize()));
          t.translate(...tr.c); this.geoFils.push(t);
          const mb = new THREE.Mesh(t, matMetal('argent')); mb.matrixAutoUpdate = false; mb.matrix.copy(this.matGroupes[gi]);
          this.racine.add(mb); this.objAccessoires.push(mb);
        }
        if (fp.pont) { const gp = geoFil(fp.pont.map(q => new THREE.Vector3(...q))); this.geoFils.push(gp); const mp = new THREE.Mesh(gp, matMetal('argent')); mp.matrixAutoUpdate = false; mp.matrix.copy(this.matGroupes[gi]); this.racine.add(mp); this.objAccessoires.push(mp); }
      }
      // piton à œil planté dans le haut d'une breloque argile : l'anneau reçoit le fermoir breloque
      for (const pt of g.oeillets || []) {
        if (!this.geoPiton) {
          const anneau = new THREE.TorusGeometry(1.15, 0.3, 10, 28); anneau.rotateY(Math.PI / 2);
          const tige = new THREE.CylinderGeometry(0.32, 0.26, 3.2, 12); tige.rotateX(Math.PI / 2); tige.translate(0, 0, 2.6);
          this.geoPiton = [anneau, tige];
        }
        for (const geo of this.geoPiton) {
          const m = new THREE.Mesh(geo, matMetal(g.oeilletMetal || 'argent'));
          m.matrixAutoUpdate = false; m.matrix.copy(this.matGroupes[gi]).multiply(new THREE.Matrix4().makeTranslation(pt[0], pt[1], pt[2]));
          this.racine.add(m); this.objAccessoires.push(m);
        }
      }
      for (const acc0 of this._accessoiresSelonForme(g)) {
        let acc = acc0;
        const optF = (this.modele.options || []).find(o => o.type === 'fermoir' && (o.gi ?? 0) === gi);
        const refF = (optF && this.choixOptions?.[optF.id]) || acc.ref;
        const f = refF && this.fermoirsParRef?.[refF];
        if (f) acc = { ...acc, ref: f.ref, type: f.type, taille: f.taille, metal: f.metal };
        if (!acc.type || acc.type === 'aucun') continue;
        const o = construireAccessoire(acc);
        const rot = acc.rot || [0, 0, 0];
        el.set(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG);
        const pos = new THREE.Vector3().fromArray(acc.pos || [0, 0, 0]);
        if (acc.bout) {                                   // chaîne : mousqueton accroché à l'anneau du bout
          const A = this._anneaux(g) || [];
          if (A.length && g.pendre) {                     // chaîne qui pend : mousquetons debout au-dessus des anneaux des bouts
            // l'anneau du bout = le premier / le dernier généré (pas le plus à gauche / à droite : quand la chaîne pend,
            // un pétale de la fleur peut dépasser le bout et attirait le mousqueton)
            const b = acc.bout === 'fin' ? A[A.length - 1] : A[0];
            pos.set(0, b.p[1] + b.R - 0.5, b.p[2]);
          } else if (A.length) pos.z = acc.bout === 'fin' ? Math.max(...A.map(a => a.p[2] + a.R)) - 0.4 : Math.min(...A.map(a => a.p[2] - a.R)) + 0.4;
        }
        const decal = this.decalFermoir?.[gi] || 0;
        if (decal) {
          // perle(s) en option : le fil sort de la bouche, traverse la perle et porte l'œillet du fermoir
          pos.z -= decal;
          const geo = geoFil([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -decal)]); this.geoFils.push(geo);
          const fil = new THREE.Mesh(geo, matMetal(g.fil?.metal || 'argent'));
          fil.matrixAutoUpdate = false; fil.matrix.copy(this.matGroupes[gi]);
          this.racine.add(fil); this.objAccessoires.push(fil);
        }
        ml.compose(pos, new THREE.Quaternion().setFromEuler(el), un);
        o.matrixAutoUpdate = false;
        o.matrix.copy(this.matGroupes[gi]).multiply(ml);
        this.racine.add(o);
        this.objAccessoires.push(o);
      }
    });
    // accroche de bundle (anneau rond, mousqueton porte-clés) : repère du modèle, sans groupe
    for (const sp of [this.modele?.support, ...(this.modele?.supports || [])].filter(x => x?.pieces?.length)) {
      for (const pc of piecesAccroche(sp.pieces)) {
        const o = new THREE.Group();
        for (const g of pc.geos) o.add(new THREE.Mesh(g, matMetal(pc.metal || 'argent')));
        o.position.set(0, 0, pc.z);
        if (sp.pos || sp.rot) {                              // porte-clés accroché ailleurs (ex. sur une chaîne de sac)
          const r = sp.rot || [0, 0, 0];
          const M = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(sp.pos || [0, 0, 0]), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG)), new THREE.Vector3(1, 1, 1));
          o.updateMatrix(); o.matrixAutoUpdate = false; o.matrix.premultiply(M);
        }
        this.racine.add(o); this.objAccessoires.push(o);
      }
    }
    const paquets = new Map();
    this.plates.forEach((e, i) => {
      const ref = this.vueZones
        ? (e.b.k ? e.b.k : 'zone:' + (e.b.z || ''))
        : e.b.t === 'culture-8' ? 'culture-rose' : (this.refPour(e.b) || 'aucune');
      const cle = e.b.t + '|' + (e.b.lettre && !this.vueZones ? 'corps-lettre' : ref);
      if (!paquets.has(cle)) paquets.set(cle, []);
      paquets.get(cle).push(i);
    });
    // lettres imprimées sur les perles lettre
    const parLettre = new Map();
    // la lettre prend la couleur de la référence (argent, or…) ; la perle elle-même reste blanche
    this.plates.forEach(e => { if (e.b.lettre) { const k = e.b.t + '|' + e.b.lettre + '|' + (this.refPour(e.b) || '') + '|' + (e.b.rl || 0); if (!parLettre.has(k)) parLettre.set(k, []); parLettre.get(k).push(e.m); } });
    for (const [k, ms] of parLettre) {
      const [type, ch, refL, rl] = k.split('|');
      const c = this.parRef[refL], hex = c?.hex && !estBlanchatre(c.hex) ? c.hex : '#c9ccd2';
      const rot = +rl ? new THREE.Matrix4().makeRotationZ(+rl) : null;
      const mesh = new THREE.InstancedMesh(geoDecalLettre(type), matLettre(ch, hex), ms.length);
      ms.forEach((mm, i) => mesh.setMatrixAt(i, rot ? mm.clone().multiply(rot) : mm));
      mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
      this.racine.add(mesh); this.maillagesPonts.push(mesh);
    }
    for (const [cle, indices] of paquets) {
      const sep = cle.indexOf('|');
      const type = cle.slice(0, sep), ref = cle.slice(sep + 1);
      const mesh = new THREE.InstancedMesh(geometriePerle(type, this.detail), this._materiau(ref), indices.length);
      indices.forEach((idx, i) => mesh.setMatrixAt(i, this.plates[idx].m));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData.indices = indices;
      this.racine.add(mesh);
      this.maillages.push(mesh);
    }
  }

  /* un point du modèle → sa place dans le cadre [x, y] en pixels */
  ecran(p) { const v = new THREE.Vector3().fromArray(p).applyMatrix4(this.racine.matrixWorld).project(this.camera), d = this.renderer.domElement; return [(v.x + 1) / 2 * d.clientWidth, (1 - v.y) / 2 * d.clientHeight]; }

  /* Index (dans this.plates) de la perle sous le pointeur, ou -1 */
  pointer(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.maillages, false);
    if (!hits.length) return -1;
    return hits[0].object.userData.indices[hits[0].instanceId];
  }

  surligner(indices = []) {
    if (this.halo) { this.scene.remove(this.halo); this.halo.dispose(); this.halo = null; }
    if (!indices.length) return;
    const h = new THREE.InstancedMesh(this.geoHalo, this.matHalo, indices.length);
    const sc = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    indices.forEach((idx, i) => {
      const e = this.plates[idx]; if (!e) return;
      const r = typePerle(e.b.t).D * 0.62;
      e.m.decompose(p, q, s);
      sc.compose(p, q, s.set(r, r, r));
      h.setMatrixAt(i, sc);
    });
    h.instanceMatrix.needsUpdate = true;
    h.computeBoundingSphere();
    h.renderOrder = 2;
    this.halo = h;
    this.scene.add(h);
  }

  /* Replace la caméra de face (garde la distance) : départ de la rotation automatique */
  deFace(sens = 1) {                       // -1 : l'autre face du poisson
    const d = this.camera.position.distanceTo(this.controls.target) || 60;
    this.camera.position.copy(this.controls.target).add(DIR_FACE.clone().multiply(new THREE.Vector3(sens, 1, 1)).multiplyScalar(d));
    this.camera.lookAt(this.controls.target);
  }

  cadrer(marge = 1.25, points = null) {
    let box = new THREE.Box3().setFromObject(this.racine);
    if (box.isEmpty()) return;
    if (points?.length) {                     // cadrage sur une partie du modèle (ex. les breloques d'une chaîne de sac)
      this.racine.updateMatrixWorld(true);
      const b2 = new THREE.Box3(); for (const p of points) b2.expandByPoint(new THREE.Vector3().fromArray(p).applyMatrix4(this.racine.matrixWorld));
      if (!b2.isEmpty()) box = b2;
    }
    const c = box.getCenter(new THREE.Vector3());
    const rayon = box.getBoundingSphere(new THREE.Sphere()).radius;
    const dist = rayon * marge / Math.sin(this.camera.fov * DEG / 2);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(c);
    this.camera.position.copy(c).add(dir.multiplyScalar(dist));
    this.camera.near = dist / 100; this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
  }

  redimensionner() {
    const w = this.conteneur.clientWidth || 300, h = this.conteneur.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /* Rendu hors écran à une taille donnée (studio réseaux : story, post, vidéo qui tourne).
     angle = rotation (radians) autour de l'axe vertical, à partir de la vue actuelle.
     Avec restaurer:false la vue reste à cette taille (enchaîner les images d'une vidéo),
     puis restaurerVue(). Renvoie le canvas WebGL (fond transparent). */
  rendreVue({ largeur = 1080, hauteur = 1080, angle = 0, marge = 1.12, restaurer = true, deFace = true } = {}) {
    const r = this.renderer, cam = this.camera, ctl = this.controls;
    if (!this._vueSauvee) this._vueSauvee = { taille: r.getSize(new THREE.Vector2()), ratio: r.getPixelRatio(), pos: cam.position.clone(),
      cible: ctl.target.clone(), aspect: cam.aspect, near: cam.near, far: cam.far, halo: this.halo?.visible, pause: this.enPause };
    const v = this._vueSauvee;
    this.enPause = true;
    try {
    if (this.halo) this.halo.visible = false;
    const box = new THREE.Box3().setFromObject(this.racine);
    const c = box.isEmpty() ? v.cible.clone() : box.getCenter(new THREE.Vector3());
    const rayon = box.isEmpty() ? 20 : box.getBoundingSphere(new THREE.Sphere()).radius;
    const dir = (deFace ? DIR_FACE.clone() : v.pos.clone().sub(v.cible)).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).normalize();
    cam.aspect = largeur / hauteur;
    const demiV = cam.fov * DEG / 2, demiH = Math.atan(Math.tan(demiV) * cam.aspect);
    const dist = rayon * marge / Math.sin(Math.min(demiV, demiH));
    cam.position.copy(c).add(dir.multiplyScalar(dist)); cam.lookAt(c);
    cam.near = dist / 100; cam.far = dist * 20; cam.updateProjectionMatrix();
    const t = r.getSize(new THREE.Vector2());
    if (r.getPixelRatio() !== 1) r.setPixelRatio(1);
    if (t.x !== largeur || t.y !== hauteur) r.setSize(largeur, hauteur, false);
    r.render(this.scene, cam);
    if (restaurer) { const el = document.createElement('canvas'); el.width = largeur; el.height = hauteur; el.getContext('2d').drawImage(r.domElement, 0, 0); this.restaurerVue(); return el; }
    return r.domElement;
    } catch (e) { this.restaurerVue(); throw e; }          // jamais de vue 3D figée
  }
  restaurerVue() {
    const v = this._vueSauvee; if (!v) return;
    const r = this.renderer, cam = this.camera;
    r.setPixelRatio(v.ratio); r.setSize(v.taille.x, v.taille.y, false);
    cam.position.copy(v.pos); cam.aspect = v.aspect; cam.near = v.near; cam.far = v.far; cam.lookAt(v.cible); cam.updateProjectionMatrix();
    if (this.halo) this.halo.visible = v.halo;
    this.enPause = v.pause; this._vueSauvee = null;
    this.redimensionner();
  }

  /* Image PNG du rendu actuel (miniature panier, aperçu commande…) */
  capture() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  detruire() {
    cancelAnimationFrame(this._raf);
    this._ro.disconnect();
    this.controls.dispose();
    for (const m of this.maillages) m.dispose();
    for (const m of this.cacheMat.values()) m.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/* --------------------------------------------------------------------------
   6. BOUTIQUE (Supabase) — `sb` = ton client supabase-js
   Tables/vues créées par sql-modeles-3d.sql :
     modeles_3d      : modèles publiés (lecture publique), écriture admin seulement
     couleurs_perles : vue publique de `materiaux` (ref, nom, meta, en stock) sans prix
   -------------------------------------------------------------------------- */
/* Même sélection de perles que le configurateur boutique actuel */
export async function chargerCatalogueBoutique(sb) {
  const [mats, imgs] = await Promise.all([
    sb.from('materiaux').select('id,ref,mc,sc,designation,variante,qty,meta')
      .or('sc.ilike.%rocaille%,sc.ilike.%perle%,designation.ilike.%rocaille%,designation.ilike.%perle%,sc.ilike.%argile%,designation.ilike.%argile%,mc.ilike.%argile%')
      .order('ref'),
    sb.from('boutique_settings').select('value').eq('key', 'perles_images').maybeSingle(),
  ]);
  if (mats.error) throw mats.error;
  return regrouperVariantes(catalogueDepuisMateriaux(mats.data, imgs.data?.value || {}));
}
export async function chargerFermoirsBoutique(sb) {
  const { data, error } = await sb.from('materiaux').select('id,ref,mc,sc,designation,variante,qty')   // sans prix d'achat (non lisibles avec la clé publique)
    .or('sc.ilike.%fermoir%,sc.ilike.%breloque%,designation.ilike.%fermoir%,designation.ilike.%mousqueton%,variante.ilike.%mousqueton%')
    .order('ref');
  if (error) throw error;
  return regrouperVariantes((data || []).map(fermoirDepuisMateriau));
}
export async function chargerPrixBijou(sb, ref) {
  if (!ref) return null;
  const { data } = await sb.from('bijoux').select('pv').eq('ref', ref).maybeSingle();
  return data?.pv != null ? parseFloat(data.pv) : null;
}
/* Prix = prix de base du bijou + suppléments des options choisies */
export function prixConfiguration(modele, choixOptions = {}, prixBase = null) {
  let total = prixBase ?? modele.prix ?? 0;
  for (const o of modele.options || []) {
    const v = choixOptions[o.id];
    if (!v) continue;
    const c = o.choix?.find(x => x.ref === v);
    total += +(c?.supplement ?? o.supplement ?? 0) || 0;
  }
  return Math.round(total * 100) / 100;
}

/* Parties du configurateur boutique (pour reprendre leurs perles autorisées) */
export async function chargerPartiesConfigurateur(sb, idModele = 'sardine') {
  const { data } = await sb.from('boutique_settings').select('value').eq('key', 'configurateur_modeles').maybeSingle();
  const modeles = data?.value || [];
  return (modeles.find(m => m.id === idModele) || modeles[0])?.parties || [];
}
export async function chargerModeleBoutique(sb, slug, { brouillon = false } = {}) {
  let q = sb.from('modeles_3d').select('donnees, publie').eq('slug', slug);
  if (!brouillon) q = q.eq('publie', true);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return data?.donnees || null;
}
export async function listerModelesBoutique(sb) {
  const { data, error } = await sb.from('modeles_3d').select('slug, nom, publie, updated_at').order('updated_at', { ascending: false });
  if (error) throw error;
  return data || [];
}
export async function enregistrerModeleBoutique(sb, { slug, modele, publie = false, bij_id = null }) {
  const { error } = await sb.from('modeles_3d').upsert({
    slug, nom: modele.nom || slug, donnees: modele, publie, bij_id: bij_id || null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'slug' });
  if (error) throw error;
}
/* Garde-fou côté client : ne garde que des couleurs autorisées pour chaque zone */
export function validerConfiguration(modele, catalogue, config, parties = null) {
  const propre = {};
  for (const z of modele.zones || []) {
    const ok = couleursProposees(z, catalogue, parties).filter(c => c.enStock !== false).map(c => c.ref);
    // La couleur de départ du modèle reste affichée même épuisée (le modèle ne change pas) :
    // la pastille est barrée et la commande demande une autre couleur.
    if (config[z.id] && catalogue.some(c => c.masquee && c.ref === config[z.id])) { propre[z.id] = config[z.id]; continue; }      // forme d'un bundle, retirée du choix à l'unité : gardée telle quelle
    const tous = couleursProposees(z, catalogue, parties);
    const defaut = tous.some(c => c.ref === z.defaut) ? z.defaut : refParNom(z.defautNom, tous);
    propre[z.id] = ok.includes(config[z.id]) ? config[z.id]
      : (config[z.id] === undefined || config[z.id] === defaut) && defaut ? defaut : ok[0] ?? defaut ?? null;
  }
  return propre;
}

/* Couleurs choisies qui sont en rupture : [{ zone, nom }] (bloque la commande) */
export function couleursEpuisees(modele, catalogue, couleurs = {}) {
  const parRef = new Map(catalogue.map(c => [c.ref, c]));
  return (modele.zones || []).filter(z => z.client !== false && parRef.get(couleurs[z.id])?.enStock === false)
    .map(z => ({ zone: z.id, zoneNom: z.libelle || z.nom, nom: parRef.get(couleurs[z.id]).nom }));
}

/* --------------------------------------------------------------------------
   7. COMMANDE SUR MESURE (formulaire client -> bon de commande / facture)
   -------------------------------------------------------------------------- */
/* Lignes de la commande à partir des choix du client.
   prestation : lignes chiffrées (bijou, fermoir, options) ;
   creation   : fiche atelier, nombre de perles par partie, couleur et référence. */
export function lignesCommande(modele, { catalogue = [], fermoirs = [], couleurs = {}, options = {}, prixBase = null, bijRef = null } = {}) {
  const parRef = Object.fromEntries(catalogue.map(c => [c.ref, c]));
  const fermParRef = Object.fromEntries(fermoirs.map(f => [f.ref, f]));
  const zones = Object.fromEntries((modele.zones || []).map(z => [z.id, z]));
  const base = prixBase ?? modele.prix ?? 0;
  const prestation = [{ designation: (modele.nom || 'Bijou').replace(/\s*\(exemple\)\s*$/i, '') + ' — création sur mesure',
                        ref: bijRef || modele.bij_ref || '', qte: 1, pu: base }];
  const optF = (modele.options || []).find(o => o.type === 'fermoir');
  const accBase = modele.groupes?.[0]?.accessoires?.[0];
  const refF = (optF && options[optF.id]) || accBase?.ref;
  if (refF) {
    const f = fermParRef[refF], c = optF?.choix?.find(x => x.ref === refF);
    prestation.push({ designation: f?.type === 'mousqueton-pivot' ? 'Fermoir mousqueton' : f?.type === 'anneau-ressort' ? 'Fermoir ' + (c?.libelle || 'rond').toLowerCase() : 'Fermoir breloque ' + (c?.libelle || (f?.taille >= 15 ? 'grand' : 'petit')).toLowerCase(),
                      ref: refF, qte: 1, pu: +(c?.supplement ?? 0) || 0 });
  }
  for (const o of modele.options || []) {
    if (o.type !== 'perle' || !options[o.id]) continue;
    const c = parRef[options[o.id]];
    prestation.push({ designation: (o.nom || 'Perle') + ' — ' + (c?.nom || options[o.id]), ref: options[o.id], qte: 1, pu: +(o.supplement ?? 0) || 0 });
  }
  prestation.forEach(l => { l.total = Math.round(l.qte * l.pu * 100) / 100; });

  // fiche de création : perles comptées sur le modèle
  const cpt = new Map();
  for (const g of modele.groupes || []) for (const b of g.perles) {
    if (b.option) continue;                              // compté avec son option
    if (b.kNom && fixeIncluse(b.kNom)) continue;         // déjà dans la composition (fiche bijou) de la breloque
    const ref = b.k || couleurs[b.z] || zones[b.z]?.defaut || '—';
    const partie = b.lettre ? 'Lettres « ' + (modele.texte || '') + ' »' : b.k ? (b.partie || 'Détail fixe') : (zones[b.z]?.nom || 'Sans zone');
    const cle = partie + '|' + ref + '|' + b.t;
    cpt.set(cle, (cpt.get(cle) || 0) + 1);
    const d = zones[b.z]?.double;
    if (b.s === 'oeil' && d && parRef[ref]?.double && !fixeIncluse(d.kNom)) {           // petite perle plate blanche de l'œil double
      const k2 = d.kNom ? refFixe(d.k, d.kNom, catalogue) : d.k;
      const c2 = 'Yeux (petite perle plate)|' + k2 + '|' + d.t;
      cpt.set(c2, (cpt.get(c2) || 0) + 1);
    }
  }
  const creation = [...cpt].map(([cle, n]) => {
    const [partie, ref, type] = cle.split('|');
    return { partie, couleur: parRef[ref]?.nom || ref, ref, perle: typePerle(type).nom, quantite: n };
  });
  if (refF) creation.push({ partie: 'Fermoir', couleur: fermParRef[refF]?.nom || '', ref: refF, perle: '—', quantite: 1 });
  for (const o of modele.options || []) if (o.type === 'perle' && options[o.id])
    creation.push({ partie: o.nom || 'Option', couleur: parRef[options[o.id]]?.nom || '', ref: options[o.id], perle: typePerle(o.perle || 'etoile-8').nom, quantite: 1 });

  const total = Math.round(prestation.reduce((s, l) => s + l.total, 0) * 100) / 100;
  return { prestation, creation, total };
}

/* Envoi de la demande (fonction SQL creer_demande_perso) -> numéro de commande */
export async function envoyerDemande(sb, demande) {
  const { data, error } = await sb.rpc('creer_demande_perso', { p: demande });
  if (error) throw error;
  return typeof data === 'string' ? { numero: data, cle: null } : data;     // { numero, cle }
}
/* Relit une personnalisation enregistrée (lien de reprise), sans aucune donnée client */
export async function chargerPersonnalisation(sb, cle) {
  const { data, error } = await sb.rpc('lire_personnalisation', { p_cle: cle });
  if (error) throw error;
  return data;                                                               // { numero, choix, created_at } ou null
}
export async function listerDemandes(sb) {
  const { data, error } = await sb.from('demandes_perso').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}
export async function majDemande(sb, id, champs) {
  const { error } = await sb.from('demandes_perso').update(champs).eq('id', id);
  if (error) throw error;
}

/* --------------------------------------------------------------------------
   8. BUNDLE : une accroche (fermoir rond, mousqueton porte-clés…) qui porte
      une ou plusieurs breloques (poisson, arête…), chacune avec ses couleurs.
   -------------------------------------------------------------------------- */
/* Où se pose le fil de l'accroche dans la boucle du fermoir breloque (repère de la breloque) */
function pointAccrocheBreloque(modele, options, fermParRef, parRef) {
  const optF = (modele.options || []).find(o => o.type === 'fermoir');
  const acc = modele.groupes?.[0]?.accessoires?.[0];
  const f = fermParRef[(optF && options[optF.id]) || acc?.ref];
  const L = f?.taille || acc?.taille || 12;
  let decal = 0;
  if (f?.type === 'mousqueton-pivot') return geosMousquetonPivot(L).haut - 0.3;
  if (f?.type === 'anneau-ressort') { const r = geosAnneauRessort(L); return r.haut - 0.2 - r.attache.centre; }     // fermoir mousqueton (porte-clés) : on l'accroche par le haut de sa boucle
  for (const o of modele.options || []) if (o.type === 'perle' && !['texte', 'pampille', 'pampille-haut'].includes(o.place) && options[o.id])
    decal += typePerle(parRef[options[o.id]]?.perle || o.perle || 'etoile-8').H + 0.15;
  return -(0.049 * L - RAYON_FIL) - decal - 0.835 * L;
}

/* Demi-largeur angulaire d'une breloque vue depuis son point d'accroche (rad) */
function demiAngleBreloque(modele, zAcc) {
  let h = 0.12;
  for (const g of modele.groupes || []) {
    const gy = g.pos?.[1] || 0, gz = g.pos?.[2] || 0;
    for (const b of g.perles || []) {
      const T = typePerle(b.t), R = T.forme === 'argile' ? T.D / 2 : T.D / 2 + 0.2;
      for (let k = 0; k < 12; k++) {                     // contour de la perle dans le plan du bundle
        const y = Math.abs(b.p[1] + gy + R * Math.cos(k * Math.PI / 6)), z = b.p[2] + gz + R * Math.sin(k * Math.PI / 6) - zAcc;
        if (z > 1) h = Math.max(h, Math.atan2(y, z));
      }
    }
    for (const r of g.anneaux || []) {                   // chainmail
      const y = Math.abs(r.p[1] + gy) + r.R + r.e, z = r.p[2] + gz - zAcc;
      if (z > 1) h = Math.max(h, Math.atan2(y, z));
    }
  }
  return Math.min(h, 0.75);
}

/* breloques : [{ modele, couleurs, options }] ; pieces : fermoirs de l'accroche, de bas en haut.
   Renvoie un modèle unique (zones préfixées b0:, b1:…) + couleurs + options pour la scène. */
export function composerBundle({ breloques, pieces = [], fermoirs = [], catalogue = [] }) {
  const fermParRef = Object.fromEntries(fermoirs.map(f => [f.ref, f]));
  const parRef = Object.fromEntries(catalogue.map(c => [c.ref, c]));
  // breloque dont le fermoir mousqueton est le porte-clés principal : son mousqueton porte tout le bundle
  const fermDe = br => { const o = (br.modele.options || []).find(x => x.type === 'fermoir'); return fermParRef[(o && br.options?.[o.id]) || br.modele.groupes?.[0]?.accessoires?.[0]?.ref]; };
  const iP = breloques.findIndex(br => br.principal && fermDe(br)?.type === 'mousqueton-pivot');
  if (iP >= 0) pieces = [fermDe(breloques[iP])];
  const att = piecesAccroche(pieces)[0]?.attache || { centre: 0, rayon: 0 };
  const out = { version: 8, nom: 'Bundle', zones: [], groupes: [], options: [], support: pieces.length ? { pieces } : null };
  const couleurs = {}, options = {};
  const e = new THREE.Euler(), q = new THREE.Quaternion(), un = new THREE.Vector3(1, 1, 1);
  // mini chaîne dans le bundle : les breloques cochées « sur la chaîne » s'accrochent à ses anneaux de 10 mm
  const iMini = breloques.findIndex(br => (estMiniChaine(br.modele) || estMiniForme(br, parRef)) && !br.surChaine);
  const ptsMini = iMini >= 0 ? pointsSurChaine(anneauxDeForme(breloques[iMini], parRef), { vertical: true }) : [];
  const sur = breloques.map((br, i) => !!br.surChaine && i !== iMini && i !== iP && ptsMini.length > 0);
  const fan = breloques.map((_, i) => i).filter(i => !sur[i] && i !== iP);
  if (iP >= 0) fan.splice(Math.ceil(fan.length / 2), 0, iP);       // la pièce au mousqueton principal garde le milieu de l'éventail
  else if (iMini >= 0 && ptsMini.length && sur.some(Boolean)) { fan.splice(fan.indexOf(iMini), 1); fan.splice(Math.floor(fan.length / 2), 0, iMini); }   // la mini chaîne garnie : au milieu, bien droite
  const n = fan.length;
  // éventail : chaque breloque prend un angle à la mesure de sa largeur vue depuis l'accroche
  // (un galet d'argile de 30 mm s'écarte bien plus qu'un petit poisson de 9 mm)
  const zAccs = breloques.map(br => pointAccrocheBreloque(br.modele, br.options || {}, fermParRef, parRef));
  const demiAngles = fan.map(i => demiAngleBreloque(breloques[i].modele, zAccs[i]));
  const ECART = 0.07, thetas = [];
  demiAngles.forEach((h, k) => thetas.push(k ? thetas[k - 1] + demiAngles[k - 1] + h + ECART : 0));
  const milieu = n ? (thetas[0] + thetas[n - 1]) / 2 : 0;
  const ouverture = n ? (thetas[n - 1] - thetas[0]) / 2 : 0;
  const serre = ouverture > 1.35 ? 1.35 / ouverture : 1;   // beaucoup de breloques : l'éventail se resserre (au-delà de ≈ ±75° sur le bas de l'anneau)
  const Ms = [];
  fan.forEach((i, k) => {
    // point de l'anneau (ou de l'œillet) où pend la breloque, et éventail pour qu'elles ne se chevauchent pas
    // chaque breloque pend dans l'axe du rayon, à son propre point de tout le bas de l'anneau (pas toutes au même point)
    const th = n > 1 && !(i === iMini && sur.some(Boolean)) ? -(thetas[k] - milieu) * serre : 0;
    const a = n > 1 ? -th : 0;
    const A = new THREE.Vector3(0, att.rayon * Math.sin(a), att.centre + att.rayon * Math.cos(a));
    const rotX = new THREE.Matrix4().makeRotationX(th);
    const local = new THREE.Vector3(0, 0, zAccs[i]).applyMatrix4(rotX);
    Ms[i] = new THREE.Matrix4().makeTranslation(A.x - local.x, A.y - local.y, A.z - local.z).multiply(rotX);
  });
  if (iP >= 0) Ms[iP] = new THREE.Matrix4();                 // pendue à son propre mousqueton (dessiné comme accroche du bundle)
  // breloques « sur la chaîne » : réparties sur les anneaux de 10 mm de la mini chaîne, elles pendent droit
  const surI = breloques.map((_, i) => i).filter(i => sur[i]);
  surMini(surI, ptsMini, zAccs).forEach((M, k) => { Ms[surI[k]] = Ms[iMini].clone().multiply(M); });
  breloques.forEach((br, i) => {
    const pre = 'b' + i + ':', m = br.modele, M = Ms[i];
    const gi0 = out.groupes.length;
    for (const g of m.groupes || []) {
      const rot = g.rot || [0, 0, 0];
      const Mg = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(g.pos || [0, 0, 0]),
        q.setFromEuler(e.set(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG)), un);
      const W = M.clone().multiply(Mg);
      const p = new THREE.Vector3(), qq = new THREE.Quaternion(), sc = new THREE.Vector3();
      W.decompose(p, qq, sc);
      const ee = new THREE.Euler().setFromQuaternion(qq);
      out.groupes.push({ ...g, id: pre + g.id, ...(g.zoneForme ? { zoneForme: pre + g.zoneForme } : {}), pos: p.toArray(), rot: [ee.x / DEG, ee.y / DEG, ee.z / DEG],
        ...(i === iP ? { accessoires: [] } : {}), perles: g.perles.map(b => ({ ...b, z: b.z ? pre + b.z : b.z })) });
    }
    for (const z of m.zones || []) out.zones.push({ ...z, id: pre + z.id, breloque: i });
    for (const o of m.options || []) if (o.type !== 'accroche') out.options.push({ ...o, id: pre + o.id, gi: gi0 });
    for (const [k, v] of Object.entries(br.couleurs || {})) couleurs[pre + k] = v;
    for (const [k, v] of Object.entries(br.options || {})) options[pre + k] = v;
  });
  out.support = pieces.length ? { pieces } : null;
  return { modele: out, couleurs, options };
}
/* Breloques accrochées aux anneaux de 10 mm d'une mini chaîne (repère de la mini chaîne, elle pend vers +z) :
   réparties sur ses anneaux, puis en éventail comme sur le bundle (vers l'extérieur sur les pétales, ouvertes si plusieurs au même anneau) */
export function surMini(indices, pts, zAccs) {
  const places = repartir(indices.length, pts.length), out = [];
  indices.forEach((i, k) => {
    const j = places[k], P = pts[j], c = places.filter(x => x === j).length, r = places.slice(0, k).filter(x => x === j).length;
    const cote = Math.abs(P[1]) > 3 ? Math.sign(P[1]) : 0;
    const th = -cote * 0.35 + (c > 1 ? (r - (c - 1) / 2) * 0.45 : 0);
    out.push(new THREE.Matrix4().makeTranslation(P[0], P[1], P[2]).multiply(new THREE.Matrix4().makeRotationX(th)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -zAccs[i])));
  });
  return out;
}
/* k éléments répartis régulièrement sur m places (indices), en évitant de tout tasser au même bout */
export function repartir(k, m) {
  if (!k || !m) return [];
  return Array.from({ length: k }, (_, i) => Math.min(m - 1, Math.floor((i + 0.5) * m / k)));
}
/* anneaux d'une pièce chainmail (sa forme choisie, sinon ceux du modèle) */
export function anneauxDeForme(br, parRef) {
  const g = (br.modele.groupes || []).find(x => x.technique === 'chainmail'); if (!g) return [];
  const f = g.zoneForme && parRef[br.couleurs?.[g.zoneForme]]?.forme;
  if (!f || !FORMES_CHAINMAIL[f]) return g.anneaux || [];
  if (!cacheFormesGen.has(f)) cacheFormesGen.set(f, FORMES_CHAINMAIL[f].gen());
  return cacheFormesGen.get(f);
}
const cacheFormesGen = new Map(), cachePoints = new WeakMap();
/* Où accrocher des breloques sur une chaîne : ses anneaux de 10 mm (anneaux solo / connecteurs de la chaîne alternative,
   pétales du bas de la fleur, connecteurs de la chunky). Renvoie les points d'accroche (le bas de l'anneau).
   vertical : mini chaîne qui pend (bas = +z) ; sinon chaîne de sac (bas = -y). Le 1er et le dernier groupe (mousquetons / fermoir) sont exclus. */
export function pointsSurChaine(A, opts = {}) {
  const cle = (opts.vertical ? 'v' : 'h') + (opts.indices ? 'i' : 'p'); let c = cachePoints.get(A); if (!c) cachePoints.set(A, c = {});
  return c[cle] ||= pointsSurChaine0(A, opts);
}
function pointsSurChaine0(A, { vertical = false, indices = false } = {}) {
  const dix = A.map((a, i) => ({ a, i })).filter(({ a }) => !a.perle && a.R > 4 && Math.abs(a.n[0] / Math.hypot(...a.n)) > 0.97);
  const petales = dix.filter(({ a }) => vertical ? Math.abs(a.p[1]) > 4 : a.p[1] < -4);
  if (petales.length) {
    const L = vertical ? petales : petales;
    return L.map(({ a, i }) => indices ? i : vertical ? [a.p[0], a.p[1] + Math.sign(a.p[1]) * a.R * 0.35, a.p[2] + a.R * 0.9] : [a.p[0], a.p[1] - a.R, a.p[2]]);
  }
  const axe = dix.filter(({ a }) => Math.abs(a.p[1]) < 1.5).sort((x, y) => x.a.p[2] - y.a.p[2]);
  const groupes = [];
  for (const r of axe) { const g = groupes[groupes.length - 1]; if (g && Math.abs(r.a.p[2] - g[0].a.p[2]) < 2.5) g.push(r); else groupes.push([r]); }
  const garde = vertical ? groupes.slice(1) : groupes.slice(1, -1);
  return garde.map((g, k) => { const { a, i } = g[0]; if (indices) return i;
    const s = k % 2 ? -1 : 1;
    return vertical ? [a.p[0], a.p[1] + s * a.R * 0.75, a.p[2] + a.R * 0.6] : [a.p[0], a.p[1] - a.R, a.p[2]]; });
}

/* Offre bundle applicable ? (assez de breloques au prix demandé, et la pièce offerte est dans l'accroche) */
export function offreApplicable(offre, accroche, prixBreloques) {
  if (!offre || !accroche) return false;
  const n = prixBreloques.filter(p => (+p || 0) >= (offre.prixMin ?? 0)).length;
  return n >= (offre.min ?? 2) && (accroche.pieces || []).includes(offre.piece);
}

/* Lignes de commande d'un bundle : chaque breloque + les pièces de l'accroche */
export function lignesCommandeBundle({ breloques, accroche = null, accroches = null, remises = [], catalogue = [], fermoirs = [] }) {
  const fermParRef = Object.fromEntries(fermoirs.map(f => [f.ref, f]));
  const prestation = [], creation = [];
  const plusieurs = breloques.length > 1 || !!accroche || !!accroches?.length;
  breloques.forEach((br, i) => {
    const L = lignesCommande(br.modele, { catalogue, fermoirs, couleurs: br.couleurs, options: br.options, prixBase: br.prixBase, bijRef: br.bijRef });
    const pre = plusieurs ? 'Breloque ' + (i + 1) + ' · ' : '';
    L.prestation.forEach(l => prestation.push({ ...l, designation: pre + l.designation }));
    L.creation.forEach(l => creation.push({ ...l, partie: (plusieurs ? 'B' + (i + 1) + ' · ' : '') + l.partie }));
  });
  // plusieurs porte-clés (compositions bundle, mousqueton en supplément) : remise déjà calculée (offres non cumulables)
  for (const a of accroches || []) {
    (a.pieces || []).forEach((ref, k) => {
      const f = fermParRef[ref], pu = k === 0 ? +(a.supplement || 0) : 0;
      prestation.push({ designation: (k === 0 ? (a.libelle || 'Accroche') + ' — ' : '') + (f ? f.nom.replace(/\s*\d+([.,]\d+)?\s*mm/i, '') : ref), ref, qte: 1, pu, total: pu });
      creation.push({ partie: a.partie || 'Accroche', couleur: f?.nom || '', ref, perle: '—', quantite: 1 });
    });
    if (+a.remise > 0) prestation.push({ designation: 'Offre — ' + (a.offreLibelle || 'remise'), ref: a.pieces?.[0] || '', qte: 1, pu: -a.remise, total: -a.remise, offre: 'porte-cles' });
  }
  for (const r of remises || []) if (+r.montant > 0) prestation.push({ designation: 'Offre — ' + r.libelle, ref: r.ref || '', qte: 1, pu: -r.montant, total: -r.montant, offre: r.offre || 'lettres' });
  if (accroche && !accroches) {
    (accroche.pieces || []).forEach((ref, k) => {
      const f = fermParRef[ref];
      const pu = k === 0 ? +(accroche.supplement || 0) : 0;
      prestation.push({ designation: (k === 0 ? (accroche.libelle || 'Accroche') + ' — ' : '') + (f ? f.nom.replace(/\s*\d+([.,]\d+)?\s*mm/i, '') : ref),
                        ref, qte: 1, pu, total: pu });
      creation.push({ partie: 'Accroche', couleur: f?.nom || '', ref, perle: '—', quantite: 1 });
    });
    const offre = accroche.offre;
    if (offreApplicable(offre, accroche, breloques.filter(b => b.modele?.type !== 'chaine').map(b => b.prixBase ?? b.modele.prix))) {   // la chaîne de sac ne compte pas comme breloque
      const remise = Math.min(+offre.remise || 0, +accroche.supplement || 0);
      if (remise > 0) prestation.push({ designation: 'Offre bundle — ' + (offre.libelle || 'remise'), ref: offre.piece, qte: 1, pu: -remise, total: -remise, offre: 'porte-cles' });
    }
  }
  const total = Math.round(prestation.reduce((s, l) => s + l.total, 0) * 100) / 100;
  return { prestation, creation, total };
}

/* Accroches proposées (option 'accroche' du modèle), refs ramenées aux fermoirs réels */
export function accrochesProposees(modele, fermoirs) {
  const o = (modele.options || []).find(x => x.type === 'accroche');
  if (!o) return null;
  const refs = new Set(fermoirs.map(f => f.ref));
  const proche = ex => fermoirs.filter(f => f.type === ex.type).sort((a, b) => Math.abs(a.taille - ex.taille) - Math.abs(b.taille - ex.taille))[0];
  const choix = (o.choix || []).map(c => ({ ...c, pieces: (c.pieces || []).map(r => {
    if (refs.has(r)) return r;
    const ex = FERMOIRS_DEMO.find(f => f.ref === r); const f = ex && proche(ex);
    return f?.ref || null;
  }) })).filter(c => c.pieces.length && c.pieces.every(Boolean));
  let offre = o.offre?.active ? { ...o.offre } : null;
  if (offre && !refs.has(offre.piece)) { const ex = FERMOIRS_DEMO.find(f => f.ref === offre.piece); offre.piece = (ex && proche(ex))?.ref || null; }
  if (offre && !offre.piece) offre = null;
  return choix.length ? { ...o, choix, offre } : null;
}

/* Modèles publiés, proposés au client (poisson, arête…) */
export async function listerModelesPublies(sb) {
  const { data, error } = await sb.from('modeles_3d').select('slug, nom, donnees').eq('publie', true).order('nom');
  if (error) throw error;
  return (data || []).map(r => ({ ...r.donnees, slug: r.slug, nom: r.donnees?.nom || r.nom })).sort(ordreModeles);
}
/* --------------------------------------------------------------------------
   RUPTURES DE STOCK gérées depuis l'app de gestion (onglet 📦 Ruptures) :
   table config, clé « configurateur_ruptures » = liste de refs (matériaux, fiches bijoux,
   fermoirs) et de « modele:<slug> » pour retirer une breloque entière.
   S'ajoute au stock à 0 (qty), qui rend déjà un élément épuisé.
   -------------------------------------------------------------------------- */
export const CLE_RUPTURES = 'configurateur_ruptures';
export async function chargerRuptures(sb) {
  const { data, error } = await sb.from('config').select('value').eq('key', CLE_RUPTURES).maybeSingle();
  if (error) throw error;
  let v = data?.value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = []; } }
  return Array.isArray(v) ? v.map(String) : [];
}
/* Même config que d'autres réglages (couleurs par partie, idées et breloques masquées…) : `possede` dit quelles entrées
   cette page gère ; les autres sont relues dans la base et gardées, même si un autre onglet les a changées entre-temps. */
export async function enregistrerRuptures(sb, liste, possede = null) {
  if (possede) liste = [...(await chargerRuptures(sb)).filter(k => !possede(k)), ...liste.filter(possede)];
  liste = [...new Set(liste)];
  const { error } = await sb.from('config').upsert({ key: CLE_RUPTURES, value: liste });
  if (error) throw error;
  return liste;
}
export function appliquerRuptures(liste, catalogue, fermoirs) {
  const r = new Set(liste);
  for (const c of catalogue) if (r.has(c.ref)) c.enStock = false;
  for (const f of fermoirs) if (r.has(f.ref)) f.enStock = false;
  return m => !r.has('modele:' + m.slug);                 // filtre des breloques encore proposées
}

/* --------------------------------------------------------------------------
   LIENS DES RÉFÉRENCES D'EXEMPLE (onglet 🔗 Références de l'app de gestion)
   config « configurateur_liens » = { '#PV-ex01': '#PV004', '#AG-ex01': '#BIJ-030', … }
   La vraie référence prend la place de l'exemple partout : choix proposés, couleurs
   par défaut des modèles, fermoirs, note atelier, fiche de fabrication.
   -------------------------------------------------------------------------- */
export const CLE_LIENS = 'configurateur_liens';
export async function chargerLiens(sb) {
  const { data, error } = await sb.from('config').select('value').eq('key', CLE_LIENS).maybeSingle();
  if (error) throw error;
  let v = data?.value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = {}; } }
  v = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  // la petite plate blanche des yeux heishi est #PH001 ; #PP002 (4 mm) est une perle de pampille, comme #PP001 (3 mm)
  if (v['fixe:plate blanche 4 mm'] === '#PP002') v['fixe:plate blanche 4 mm'] = '#PH001';
  return v;
}
export async function enregistrerLiens(sb, liens) {
  const propre = Object.fromEntries(Object.entries(liens).filter(([k, v]) => k && v));
  const { error } = await sb.from('config').upsert({ key: CLE_LIENS, value: propre });
  if (error) throw error;
}
export const estExemple = ref => /-ex\d/.test(String(ref || ''));
/* toutes les entrées d'exemple (catalogue + fermoirs), pour savoir quel rôle reprend la vraie référence */
export const exemplesParRef = () => new Map([...CATALOGUE_DEMO, ...ARGILE_DEMO, ...CHAINMAIL_DEMO, ...MINI_DEMO, ...CHAINE_DEMO, ...CULTURE_DEMO, ...FERMOIRS_DEMO].map(x => [x.ref, x]));
/* Matériaux liés qui ne sont pas dans la sélection habituelle (autre sous-catégorie) */
export async function chargerMateriauxParRefs(sb, refs) {
  if (!refs.length) return [];
  const { data, error } = await sb.from('materiaux').select('id,ref,mc,sc,designation,variante,qty,meta').in('ref', refs);
  if (error) throw error;
  return data || [];
}
/* Remplace les refs d'exemple liées dans un modèle (zones, options, fermoirs, lettres, pampille…) */
export function relierModele(modele, liens = {}) {
  if (!Object.keys(liens).length && !ALIAS_VARIANTES.size) return modele;
  return JSON.parse(JSON.stringify(modele), (k, v) => typeof v === 'string' && (liens[v] || ALIAS_VARIANTES.has(v)) ? refGardee(liens[v] || v) : v);
}
/* Références d'exemple → tes vraies perles, sans rien faire : par le nom, sinon la couleur la plus proche dans la même famille.
   Tes liens (🔗 Références) passent toujours avant. Ainsi la commande, le stock et la production comptent la vraie perle.
   Rend { liens (pour appliquerLiens), modele (pour relierModele) }. */
export function liensAutomatiques(liens = {}, catalogue = []) {
  const reels = catalogue.filter(c => !/-ex\d/.test(c.ref) && !c.bijou && c.finition !== 'argile' && c.finition !== 'chainmail');
  const lab = h => { const c = new THREE.Color(h || '#999999'), v = {}; c.getHSL(v, THREE.SRGBColorSpace); const a = v.h * 2 * Math.PI, s = v.s * (1 - Math.abs(2 * v.l - 1)); return [s * Math.cos(a), s * Math.sin(a), v.l * 1.3]; };
  const ecart = (a, b) => { const x = lab(a), y = lab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  const proche = (l, hex, max = Infinity) => l.map(c => [ecart(c.hex, hex), c]).filter(x => x[0] <= max).sort((a, b) => (a[1].enStock === false) - (b[1].enStock === false) || a[0] - b[0])[0]?.[1];
  const autre = /rocaille|etoile|lettre|culture|fermoir/, T = texteCatalogue;
  const rocailles = reels.filter(c => /rocaille/.test(T(c))), heishi = reels.filter(c => /heishi/.test(T(c)));
  const plates = reels.filter(c => /\bplat|\bverre\b|rondelle|disque|pastille|\boeil\b|\byeux\b/.test(T(c)) && !autre.test(T(c)) && !/heishi/.test(T(c)));
  const special = {}, modele = {}, pris = new Set(Object.values(liens));
  for (const d of CATALOGUE_DEMO) {
    if (liens[d.ref]) continue;
    let r = null;
    if (/^#PR-/.test(d.ref)) { r = reels.find(c => c.ref === refParNom(d.nom, rocailles)) || proche(rocailles, d.hex); if (r) modele[d.ref] = r.ref; continue; }
    if (d.ref === '#PV-ex01') r = plates.find(c => /noir/.test(norm(c.nom)) && !pris.has(c.ref));
    if (d.ref === '#PV-ex03') r = plates.find(c => /blanc/.test(norm(c.nom)) && !/\b4\b/.test(norm(c.nom)) && !pris.has(c.ref));
    if (/^#PH-/.test(d.ref)) { const l = heishi.filter(c => !pris.has(c.ref)), mot = norm(d.nom).split(' ').pop(); r = l.find(c => norm(c.nom).includes(mot)) || proche(l, d.hex, .35); }
    if (r) { special[d.ref] = r.ref; pris.add(r.ref); }
  }
  return { liens: { ...special, ...liens }, modele: { ...modele, ...special, ...liens } };
}
/* La vraie référence reprend le rôle de l'exemple ; l'entrée d'exemple disparaît */
export function appliquerLiens(liens = {}, { catalogue, fermoirs, bijoux = [], lignesEnPlus = [] }) {
  const ex = exemplesParRef();
  let cat = [...catalogue], ferm = [...fermoirs];
  for (const [refEx, refLien] of Object.entries(liens)) {
    const d = ex.get(refEx); if (!d || !refLien) continue;
    const refVraie = refGardee(refLien);                    // une variante (#…b) renvoie à la ref gardée
    if (FERMOIRS_DEMO.includes(d)) {                       // fermoir / porte-clés
      if (!ferm.some(f => f.ref === refVraie)) {
        const l = lignesEnPlus.find(x => x.ref === refVraie), b = bijoux.find(x => x.ref === refVraie);
        if (l) ferm.push({ ...fermoirDepuisMateriau(l), type: d.type, taille: fermoirDepuisMateriau(l).taille || d.taille });
        else if (b) ferm.push({ ...d, ref: b.ref, bij_id: b.id, nom: [b.nom, b.variante].filter(Boolean).join(' – '),   // composition (fiche bijou)
          nomClient: b.nom || d.nom, prix: b.pv != null ? +b.pv : null, bijou: true, stock: null, enStock: true });
      } else ferm = ferm.map(f => f.ref === refVraie ? { ...f, type: d.type, taille: f.tailleLue ? f.taille : d.taille } : f);   // sans mm dans le nom : la taille de l'exemple (petit 12 / grand 18)
      // l'exemple disparaît… sauf s'il porte la même réf. que ton vrai fermoir (#FB001 relié à #FB001) : sinon ton fermoir disparaissait avec lui
      if (refVraie !== refEx) ferm = ferm.filter(f => f.ref !== refEx);
      continue;
    }
    let r = cat.find(c => c.ref === refVraie);
    if (!r) {
      const b = bijoux.find(x => x.ref === refVraie), l = lignesEnPlus.find(x => x.ref === refVraie);
      if (b) r = { ...d, ref: b.ref, bij_id: b.id, pv: b.pv, bijou: true, enStock: true };
      else if (l) r = catalogueDepuisMateriaux([l])[0] || null;
      if (r) cat.push(r);
    }
    if (!r) continue;
    // rôle de l'exemple : forme de la perle, œil double, motif argile, forme chainmail, finition spéciale
    r.lienDe = refEx;                                       // garde le rôle de l'exemple (ex. perle plate des yeux)
    for (const k of ['double', 'perle', 'motif', 'forme']) if (d[k] !== undefined) r[k] = d[k];
    if (['argile', 'chainmail', 'petrole', 'nacre', 'hematite', 'irise-metal'].includes(d.finition)) r.finition = d.finition;
    if (d.finition === 'argile' || d.finition === 'chainmail') r.categorie = d.categorie;
    if (/^#PC-ex/.test(refEx)) Object.assign(r, perleCulture(r));                   // perle de culture reliée : sa couleur, pas sa photo
    if (/^#P[VH]-ex/.test(refEx) && !r.bijou) Object.assign(r, perleOeil(r));       // perle des yeux reliée : sa couleur, pas sa photo
    if (refVraie !== refEx) cat = cat.filter(c => c.ref !== refEx);     // même réf. que l'exemple : on garde la tienne
  }
  return { catalogue: cat, fermoirs: ferm };
}

/* Ordre d'affichage : le petit poisson d'abord (champ « ordre » du modèle, sinon cette liste) */
export const ORDRE_MODELES = ['poisson-sardine', 'arete', 'lettres', 'argile', 'chainmail', 'perle-culture'];
export function ordreModeles(a, b) {
  const rang = m => m.ordre ?? (ORDRE_MODELES.includes(m.slug) ? ORDRE_MODELES.indexOf(m.slug) + 1 : 100);
  return rang(a) - rang(b) || String(a.nom).localeCompare(String(b.nom), 'fr');
}

/* --------------------------------------------------------------------------
   9. BRELOQUE PERLES LETTRES : 1 mot, ou 2 mots séparés par une perle étoile.
      8 lettres au plus au total. Fil vertical, fermoir breloque en haut.
   -------------------------------------------------------------------------- */
export function normaliserMot(m) {
  return String(m || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
}
export function verifierTexte(texte, max = 8) {
  const mode = texte?.mode === 2 ? 2 : 1;
  const mots = (texte?.mots || []).slice(0, mode).map(normaliserMot);
  const n = mots.reduce((s, m) => s + m.length, 0);
  if (!mots[0]) return { mots, n, erreur: 'Écrivez votre mot (lettres A à Z).' };
  if (mode === 2 && !mots[1]) return { mots, n, erreur: 'Écrivez votre deuxième mot.' };
  if (n > max) return { mots, n, erreur: `${n} lettres : ${max} au maximum.` };
  return { mots, n, erreur: null };
}

export function modeleLettresDemo() {
  const m = {
    version: 11, nom: 'Breloque lettre', slug: 'lettres', unite: 'mm', prix: 2, bij_ref: '',
    bijParMode: { 1: 'lettre.*1 mot', 2: 'lettre.*2 mots' },   // fiches bijoux « breloque lettre 1 mot » / « 2 mots »
    lettres: { max: 8, ref: '#PL-ex01', refNom: 'lettres blanches',
      haut: [{ t: 'rocaille-11', k: '#PR-ex27', kNom: 'argent 1' }, { t: 'ronde-4', k: '#PM-ex01', kNom: 'ronde argentée 4 mm' }],
      bas: [{ t: 'ronde-3', k: '#PM-ex02', kNom: 'ronde argentée 3 mm' }] },
    zones: [],
    options: [
      { id: 'fermoir', type: 'fermoir', nom: 'Fermoir', defaut: '#FB001',
        choix: [{ ref: '#FB001', libelle: 'Petit', supplement: 0 }, { ref: '#FB002', libelle: 'Grand', supplement: 0 }] },
      { id: 'etoile', type: 'perle', place: 'texte', nom: 'Perle étoile', perle: 'etoile-8', categorie: 'étoile', supplement: 0 },   // comprise dans la fiche « 2 mots »
    ],
    groupes: [{ id: 'g-lettres', nom: 'Lettres', technique: 'lettres', type: 'lettre-7', pos: [0, 0, 0], rot: [0, 0, 0],
      accessoires: [{ ref: '#FB001', type: 'mousqueton', metal: 'argent', taille: 12, pos: [0, 0, 0], rot: [0, 0, 0] }],
      fil: { actif: true, metal: 'argent' }, perles: [] }],
  };
  const r = construireLettres(m, { mode: 2, mots: ['BONA', 'NODI'] }, { etoile: '#PE-ex02' });   // étoile métal argent comme sur ta photo
  r.nom = m.nom;                                         // le texte d'exemple ne fait pas partie du nom du modèle
  return r;
}

/* Construit la breloque à partir du texte du client (le modèle publié sert de gabarit) */
export function construireLettres(gabarit, texte, options = {}, catalogue = []) {
  const m = JSON.parse(JSON.stringify(gabarit));
  const L = m.lettres || {};
  const parRef = new Map(catalogue.map(c => [c.ref, c])), parNom = new Map(catalogue.map(c => [norm(c.nom), c.ref]));
  const ref = (r, nom) => !catalogue.length ? r : nom ? refFixe(r, nom, catalogue) : parRef.has(r) ? r : r;
  const refLettre = ref(L.ref, L.refNom) || catalogue.find(c => /lettre/i.test(c.categorie || ''))?.ref || L.ref;
  const { mots } = verifierTexte(texte, L.max || 8);
  const etoile = (m.options || []).find(o => o.type === 'perle' && o.place === 'texte');
  const refEtoile = texte?.mode === 2 ? options[etoile?.id] : null;
  const Z = new THREE.Vector3(0, 0, 1), q = quatDe(Z);
  const perles = [];
  let z = 0.45, c = 0;
  const poser = (t, extra) => {
    const T = typePerle(t);
    let long = T.H, decal = 0;
    if (T.forme === 'lettre') long = T.D;
    if (T.forme === 'etoile') { const R = T.D / 2, r = R * (T.interieur ?? 0.48); long = R + r; decal = -(R - r) / 2; }
    perles.push({ t, p: [0, 0, +(z + long / 2 + decal).toFixed(4)], q, z: null, r: 1, c: c++, n: 0, l: 'texte', s: null, a: null, ...extra });
    z += long + 0.12;
  };
  for (const h of L.haut || []) poser(h.t, { k: ref(h.k, h.kNom), kNom: h.kNom, partie: 'Intercalaire' });
  // sens de lecture : « haut » = de haut en bas (lettres couchées), « bas » = de bas en haut, « droit » = lettres debout, l'une sous l'autre
  const sens = texte?.sens === 'bas' ? 'bas' : 'haut';
  const rl = sens === 'bas' ? Math.PI : 0;
  const items = [];
  mots.forEach((mot, i) => {
    if (i === 1 && refEtoile) items.push([parRef.get(refEtoile)?.perle || etoile?.perle || 'etoile-8', { k: refEtoile, option: true }]);
    for (const ch of mot) items.push(['lettre-7', { k: refLettre, lettre: ch, rl }]);
  });
  (sens === 'bas' ? items.reverse() : items).forEach(([t, x]) => poser(t, x));
  m.lettres = { ...(m.lettres || {}), sens };
  for (const b of L.bas || []) poser(b.t, { k: ref(b.k, b.kNom), kNom: b.kNom, partie: 'Intercalaire' });
  const g = m.groupes[0];
  g.perles = perles;
  g.finFil = z + 0.2;
  g.boucles = [[0, 0, 0.05], [0, 0, z + 0.5]];        // boucle du haut (prend l'œillet du fermoir) et arrêt du bas
  m.texte = mots.join(refEtoile ? ' ★ ' : ' ');
  m.nom = (gabarit.nom || 'Breloque lettre').replace(/\s*«.*$/, '') + (m.texte ? ' « ' + m.texte + ' »' : '');
  if (sens === 'bas') m.nom += ' (se lit de bas en haut)';
  return m;
}
export const estLettres = m => !!m?.lettres || m?.groupes?.some(g => g.technique === 'lettres');

/* --------------------------------------------------------------------------
   10. NOTE « PERSONNALISATION SUR MESURE » (pour la commande Shopify du client)
       Une note par breloque, courte (ligne de la commande Shopify), avec
       les noms de couleurs et les références, + les articles du panier.
   -------------------------------------------------------------------------- */
const nomBreloque = m => (m.nom || 'Breloque').replace(/\s*\(exemple\)\s*$/i, '').replace(/\s*Bona Nodi\s*$/i, '');
// modèle « unique » (chaîne de sac, perle de culture, argile, chainmail) : un seul modèle, c'est la fiche produit qui le nomme
export const modeleUnique = m => !!m && (m.type === 'chaine' || estChaineSac(m) || estPerleCulture(m) || estArgile(m) || estChainmail(m) || !!m.bijZone);
export function noteBreloque(modele, { couleurs = {}, options = {}, catalogue = [], fermoirs = [], refs = true, sansCouleurs = false, nomFiche = '' } = {}) {
  const parRef = Object.fromEntries(catalogue.map(c => [c.ref, c]));
  const fermParRef = Object.fromEntries(fermoirs.map(f => [f.ref, f]));
  const avec = ref => { const c = parRef[ref]; return (c?.nom || (refs ? ref : 'couleur choisie') || '—') + (refs && ref ? ' (' + ref + ')' : ''); };
  const morceaux = [nomFiche || nomBreloque(modele)];
  for (const z of (sansCouleurs ? [] : modele.zones || [])) {
    const ref = couleurs[z.id] || z.defaut;
    const nom = z.groupe ? z.groupe + ' ' + (z.libelle || '').toLowerCase() : z.nom;
    morceaux.push(nom.trim() + ' : ' + avec(ref));
  }
  const optF = (modele.options || []).find(o => o.type === 'fermoir');
  const refF = (optF && options[optF.id]) || modele.groupes?.[0]?.accessoires?.[0]?.ref;
  if (refF && modele.type === 'chaine') { if (refs) morceaux.push('mousquetons aux deux bouts (' + refF + ')'); }   // côté client : la fiche de la chaîne suffit
  else if (refF) {
    const f = fermParRef[refF], c = optF?.choix?.find(x => x.ref === refF);
    morceaux.push('fermoir ' + (c?.libelle || (f?.taille >= 15 ? 'grand' : 'petit')).toLowerCase() + (refs ? ' (' + refF + ')' : ''));
  }
  for (const o of modele.options || []) if (o.type === 'perle' && options[o.id])
    morceaux.push((o.place === 'texte' ? 'étoile du milieu : ' : o.place === 'pampille' ? 'pampille : ' : o.place === 'pampille-haut' ? 'perle de culture accrochée en haut : ' : 'étoile dans la bouche : ') + avec(options[o.id]));
  return morceaux.join(' · ');
}

/* breloques : [{ modele, couleurs, options, prixBase }] ; accroche : { id, libelle, pieces, supplement, offre } */
export function notePersonnalisation({ breloques, accroche = null, accroches = null, remises = [], placements = [], catalogue = [], fermoirs = [], numero = '', lien = '' }) {
  const fermParRef = Object.fromEntries(fermoirs.map(f => [f.ref, f]));
  const parRef = Object.fromEntries(catalogue.map(c => [c.ref, c]));
  const titre = 'Personnalisation sur mesure' + (numero ? ' ' + numero : '');
  const plusieurs = breloques.length > 1 || !!accroche || !!accroches?.length;
  const articles = [];
  const ajouter = a => { const x = articles.find(y => y.cle === a.cle && !a.note && !y.note); x ? x.quantite++ : articles.push({ quantite: 1, ...a }); };
  const notesAtelier = [], detail = [];      // détail des prix (re-détail de la facture), ligne par ligne
  const notes = breloques.map((b, i) => {
    const pre = titre + ' — ' + (plusieurs ? 'B' + (i + 1) + ' · ' : '');
    // la fiche bijou reconnue (ex. « Petit poisson · Sardine », #BIJ-013) : production et fiche atelier sur la bonne référence
    const fiche = b.ficheNom ? (b.modeleIdee || modeleUnique(b.modele) ? ' — Fiche : ' : ' — Personnalisé, à partir de la fiche : ') + b.ficheNom + (b.bijRef ? ' (' + b.bijRef + ')' : '') : '';
    notesAtelier.push(pre + noteBreloque(b.modele, { ...b, catalogue, fermoirs, refs: true }) + fiche);
    // modèle déjà existant (idée choisie telle quelle) : juste son nom ; sinon le détail des couleurs
    const sur = (b.surChaine === 'mini' ? ' — accrochée sur la mini chaîne' : b.surChaine ? ' — accrochée sur la chaîne' : '') + (b.principal ? ' — son mousqueton est le porte-clés principal (les autres breloques y sont accrochées)' : '');
    notesAtelier[notesAtelier.length - 1] += sur;
    // chaîne de sac, perle de culture, argile, chainmail : un seul modèle → le nom de la fiche, sans « Modèle : »
    const uni = modeleUnique(b.modele), nf = b.ficheNom ? nomSansParentheses(b.ficheNom) : '';
    const note = pre + noteBreloque(b.modele, { ...b, catalogue, fermoirs, refs: false, sansCouleurs: !!b.modeleIdee, nomFiche: uni ? nf : '' }) + (nf && !uni ? (b.modeleIdee ? ' — Modèle : ' + nf : ' — Personnalisé') : '') + sur;   // le client ne voit que les noms (sans tes parenthèses)
    const nomD = (plusieurs ? 'B' + (i + 1) + ' · ' : '') + (uni && nf ? nf : nomBreloque(b.modele));
    ajouter({ cle: b.modele.slug, bij: b.bijRef || b.modele.bij_ref || '', libelle: nomBreloque(b.modele), prix: +(b.prixBase ?? b.modele.prix ?? 0), note });
    detail.push({ libelle: nomD, prix: +(b.prixBase ?? b.modele.prix ?? 0) });
    const optF = (b.modele.options || []).find(o => o.type === 'fermoir');
    const cF = optF?.choix?.find(c => c.ref === b.options?.[optF.id]);
    if (cF && +cF.supplement) { ajouter({ cle: 'fermoir:' + cF.ref, libelle: fermParRef[cF.ref]?.nom || cF.ref, prix: +cF.supplement });
      detail.push({ libelle: '   + fermoir ' + (cF.libelle || fermParRef[cF.ref]?.nom || '').toLowerCase(), prix: +cF.supplement }); }
    for (const o of b.modele.options || []) if (o.type === 'perle' && b.options?.[o.id] && +o.supplement) {
      ajouter({ cle: 'option:' + o.id, libelle: (o.nom || 'Perle') + ' — ' + (parRef[b.options[o.id]]?.nom || ''), prix: +o.supplement });
      detail.push({ libelle: '   + ' + (o.nom || 'perle').toLowerCase(), prix: +o.supplement }); }
    return note;
  });
  let ligneAcc = '', ligneAccAtelier = '';
  if (accroches?.length) {                         // plusieurs porte-clés et / ou mousqueton en supplément
    for (const a of accroches) { ajouter({ cle: 'accroche:' + a.id + (+a.remise ? ':offre' : ''), libelle: a.libelle + (+a.remise ? ' (offre)' : ''), prix: Math.max(0, (+a.supplement || 0) - (+a.remise || 0)) });
      detail.push({ libelle: (a.nomCompo && a.nomCompo !== 'Mousqueton' ? a.nomCompo + ' · ' : '') + a.libelle, prix: +a.supplement || 0 });
      if (+a.remise) detail.push({ libelle: '   ' + (a.offreLibelle || 'offre'), prix: -a.remise }); }
    ligneAcc = accroches.map(a => (a.lotNom ? 'Porte-clés tout prêt : ' + a.lotNom + ' — ' : (a.nomCompo || 'Porte-clés') + ' : ') + a.libelle + (a.contenu ? ' — ' + (a.id === 'mousqueton' ? 'porte : ' : 'breloques ') + a.contenu : '') + (+a.remise ? ' — ' + (a.offreLibelle || 'offre') : '')).join('\n');
    ligneAccAtelier = accroches.map(a => (a.nomCompo || 'Porte-clés') + ' : ' + a.libelle + ' — ' + (a.pieces || []).map(r => (fermParRef[r]?.nom || r) + ' (' + r + ')').join(' + ')
      + (a.contenu ? ' — ' + (a.id === 'mousqueton' ? 'porte : ' : 'breloques ') + a.contenu : '') + (+a.remise ? ' — ' + (a.offreLibelle || 'offre') : '')).join('\n');
  } else if (accroche) {
    const offre = offreApplicable(accroche.offre, accroche, breloques.filter(b => b.modele?.type !== 'chaine').map(b => b.prixBase ?? b.modele.prix));
    const remise = offre ? Math.min(+accroche.offre.remise || 0, +accroche.supplement || 0) : 0;
    const prix = Math.max(0, (+accroche.supplement || 0) - remise);
    ajouter({ cle: 'accroche:' + accroche.id + (offre ? ':offre' : ''), libelle: accroche.libelle + (offre ? ' (offre)' : ''), prix });
    detail.push({ libelle: 'Porte-clés · ' + accroche.libelle, prix: +accroche.supplement || 0 });
    if (remise) detail.push({ libelle: '   ' + (accroche.offre.libelle || 'offre'), prix: -remise });
    ligneAcc = (accroche.lotNom ? 'Porte-clés tout prêt : ' + accroche.lotNom + ' — ' : 'Porte-clés : ') + accroche.libelle + (offre ? ' — ' + (accroche.offre.libelle || 'offre') : '');
    ligneAccAtelier = 'Porte-clés : ' + accroche.libelle + ' — ' + (accroche.pieces || []).map(r => (fermParRef[r]?.nom || r) + ' (' + r + ')').join(' + ')
      + (offre ? ' — ' + (accroche.offre.libelle || 'offre') : '');
  }
  if (placements?.length) { ligneAcc = [ligneAcc, ...placements].filter(Boolean).join('\n'); ligneAccAtelier = [ligneAccAtelier, ...placements].filter(Boolean).join('\n'); }
  for (const r of remises || []) if (+r.montant > 0) detail.push({ libelle: 'Offre · ' + r.libelle, prix: -r.montant });
  for (const r of remises || []) if (+r.montant > 0) { articles.push({ quantite: 1, cle: 'remise:' + r.libelle, libelle: 'Offre — ' + r.libelle, prix: -r.montant }); ligneAcc = [ligneAcc, 'Offre : ' + r.libelle].filter(Boolean).join('\n'); ligneAccAtelier = [ligneAccAtelier, 'Offre : ' + r.libelle].filter(Boolean).join('\n'); }
  const total = Math.round(articles.reduce((s, a) => s + a.prix * a.quantite, 0) * 100) / 100;
  const prixTxt = 'Total : ' + total.toFixed(2).replace('.', ',') + ' €';
  const eu = v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(2).replace('.', ',') + ' €';
  const detailTxt = detail.length > 1 ? 'Détail des prix :\n' + detail.map(d => d.libelle + ' : ' + eu(d.prix)).join('\n') : '';
  const lienTxt = lien ? 'Retrouver ou recommander ta personnalisation : ' + lien : '';
  const texte = [titre, ligneAcc, ...notes.map(n => n.replace(titre + ' — ', '')), detailTxt, prixTxt, lienTxt].filter(Boolean).join('\n');
  const texteAtelier = [titre, ligneAccAtelier, ...notesAtelier.map(n => n.replace(titre + ' — ', '')), detailTxt, prixTxt, lienTxt].filter(Boolean).join('\n');
  return { titre, notes, notesAtelier, ligneAcc, ligneAccAtelier, articles, detail, total, texte, texteAtelier, lien };
}
































/* Gabarits dégagés (générés par degager() à partir de periodeChaine / genCroixByzantine) : [x,y,z, nx,ny,nz, R,e] */
{ const D = {"continu":{"T":20.65,"a":[[-1.005,-0.14,0.051,1,-0.0003,-0.0007,3.5,0.5],[-0.024,0.146,0.015,1,0,0.0004,3.5,0.5],[0.951,-0.101,0.046,1,-0.0004,0.0006,3.5,0.5],[-2.414,0.037,5.1,0.9434,-0.0009,-0.3315,3.5,0.5],[-1.605,0.075,4.761,0.9452,0.0012,-0.3265,3.5,0.5],[1.604,0.061,4.642,0.9452,-0.0005,0.3266,3.5,0.5],[2.445,-0.023,5.007,0.9435,0.0008,0.3314,3.5,0.5],[0.017,-2.232,5.388,0.0012,0.9702,0.2424,3.5,0.5],[0.038,-1.28,5.774,0.0001,0.9701,0.2426,3.5,0.5],[-0.076,1.38,5.675,-0.0014,0.9701,-0.2429,3.5,0.5],[-0.038,2.307,5.268,0,0.97,-0.2429,3.5,0.5],[-2.361,0.005,15.608,0.9432,-0.0015,0.3323,3.5,0.5],[-1.582,-0.013,15.929,0.9445,0.0015,0.3285,3.5,0.5],[1.562,0.03,16.052,0.9441,0.0006,-0.3297,3.5,0.5],[2.41,-0.088,15.632,0.9437,-0.0003,-0.3309,3.5,0.5],[0,-2.252,15.267,0.0015,0.9701,-0.2429,3.5,0.5],[0.047,-1.37,14.874,-0.0002,0.9702,-0.2423,3.5,0.5],[-0.048,1.356,14.953,-0.0016,0.97,0.2429,3.5,0.5],[0.008,2.255,15.328,0.0002,0.9702,0.2425,3.5,0.5],[0.148,-0.857,10.286,0.0002,1,-0.0003,3.5,0.5],[-0.333,-0.003,10.291,0.0001,1,0.0005,3.5,0.5],[0.166,0.849,10.308,0,1,-0.0005,3.5,0.5]],"f":[[-0.99,-0.148,0.024,1,-0.0003,-0.0008,3.5,0.5],[-0.025,0.138,-0.004,1,-0.0002,0.0005,3.5,0.5],[0.976,-0.119,0.041,1,-0.0004,0.0008,3.5,0.5]]},"continu-10":{"T":25.96,"a":[[-0.498,-0.026,-0.072,1,-0.0006,-0.0002,4.4,0.6],[0.691,-0.006,0.038,1,0.0006,-0.0001,4.4,0.6],[-3.138,0.159,6.352,0.944,-0.0001,-0.33,4.4,0.6],[-1.985,-0.246,6.366,0.9443,-0.0001,-0.329,4.4,0.6],[1.786,0.075,5.72,0.944,-0.0001,0.3301,4.4,0.6],[2.882,0.221,6.302,0.9439,0,0.3302,4.4,0.6],[0.109,-2.812,6.876,0.0005,0.9702,0.2425,4.4,0.6],[-0.445,-1.771,7.258,0.0003,0.9703,0.242,4.4,0.6],[-0.044,1.434,7.464,-0.0004,0.9703,-0.2419,4.4,0.6],[0.019,2.561,7.023,-0.0004,0.9701,-0.2425,4.4,0.6],[-3.006,-0.093,19.643,0.944,0.0001,0.33,4.4,0.6],[-1.823,0.2,19.521,0.9445,0.0002,0.3286,4.4,0.6],[1.786,-0.087,20.358,0.944,0,-0.33,4.4,0.6],[2.835,-0.118,19.691,0.9439,0,-0.3303,4.4,0.6],[0.218,-2.603,18.867,0.0004,0.9702,-0.2425,4.4,0.6],[0.093,-1.445,18.434,0.0005,0.9702,-0.2422,4.4,0.6],[-0.279,1.736,18.719,-0.0003,0.9703,0.2419,4.4,0.6],[0.26,2.804,19.007,-0.0004,0.9702,0.2425,4.4,0.6],[0.226,-0.622,12.978,-0.0004,1,0.0003,4.4,0.6],[0.285,0.617,13.106,0.0003,1,0.0002,4.4,0.6]],"f":[[-0.498,-0.031,-0.064,1,-0.0007,-0.0002,4.4,0.6],[0.69,-0.009,0.043,1,0.0007,-0.0001,4.4,0.6]]},"intercalaire":{"T":21.294,"a":[[-0.044,0.044,0.012,1,0.0001,-0.0002,4.4,0.6],[-2.328,0.016,5.665,0.944,-0.0001,-0.3301,3.5,0.5],[-1.29,-0.1,5.789,0.9443,0.0001,-0.329,3.5,0.5],[1.005,-0.098,4.816,0.9439,0,0.3303,3.5,0.5],[1.93,0.043,5.355,0.9439,-0.0001,0.3303,3.5,0.5],[0.297,-2.294,6.366,0.0006,0.9702,0.2423,3.5,0.5],[-0.115,-1.356,6.419,0.0002,0.9702,0.2421,3.5,0.5],[-0.128,1.352,6.621,-0.0002,0.9703,-0.242,3.5,0.5],[0.312,2.279,6.513,-0.0005,0.9702,-0.2425,3.5,0.5],[-2.318,-0.005,15.645,0.944,0.0002,0.3299,3.5,0.5],[-1.271,0.068,15.514,0.9444,0.0001,0.3289,3.5,0.5],[1.021,0.059,16.483,0.9439,-0.0002,-0.3303,3.5,0.5],[1.953,-0.04,15.942,0.9439,0.0002,-0.3303,3.5,0.5],[0.351,-2.238,14.852,0.0005,0.9702,-0.2424,3.5,0.5],[-0.107,-1.35,14.617,0.0003,0.9702,-0.2422,3.5,0.5],[-0.097,1.347,14.888,-0.0002,0.9703,0.2421,3.5,0.5],[0.302,2.296,14.89,-0.0005,0.9702,0.2423,3.5,0.5],[0.243,-0.521,10.702,-0.0004,1,0.0002,3.5,0.5],[0.248,0.495,10.595,0.0003,1,0.0002,3.5,0.5]],"f":[[-0.055,0.041,0.02,1,0.0001,-0.0002,4.4,0.6]]},"fleur":{"T":21.294,"a":[[-0.624,-0.232,0.109,1,0.0003,-0.0001,4.4,0.6],[0.607,-0.281,-0.052,1,-0.0003,0.0003,4.4,0.6],[-2.504,0.114,5.371,0.9441,-0.0008,-0.3297,3.5,0.5],[-1.667,0.064,4.8,0.9443,0.0009,-0.3291,3.5,0.5],[1.685,0.09,5.009,0.9445,-0.001,0.3284,3.5,0.5],[2.533,0.104,5.459,0.9438,0.0006,0.3304,3.5,0.5],[-0.121,-2.603,6.137,-0.0001,0.9699,0.2433,3.5,0.5],[0.273,-1.776,6.57,-0.0002,0.97,0.2431,3.5,0.5],[0.329,1.898,6.447,0.0005,0.9698,-0.244,3.5,0.5],[0.009,2.676,5.932,0.0007,0.9698,-0.244,3.5,0.5],[-2.598,-0.053,15.821,0.9438,0.001,0.3306,3.5,0.5],[-1.786,-0.09,16.441,0.9444,-0.0008,0.3288,3.5,0.5],[1.724,-0.066,16.287,0.9443,-0.0006,-0.3291,3.5,0.5],[2.572,-0.044,15.728,0.9439,0.0011,-0.3301,3.5,0.5],[-0.159,-2.732,15.144,-0.0008,0.9698,-0.2438,3.5,0.5],[0.253,-1.885,14.83,0.0001,0.9699,-0.2434,3.5,0.5],[0.241,1.744,14.774,0.0004,0.9699,0.2435,3.5,0.5],[-0.147,2.571,15.213,-0.0002,0.9699,0.2436,3.5,0.5],[-0.237,-0.541,10.593,-0.0001,1,0.0004,3.5,0.5],[-0.218,0.497,10.699,0.0004,1,0.0003,3.5,0.5],[-0.029,-6.06,10.643,1,-0.0002,0.0005,4.4,0.6],[-0.028,6.058,10.809,1,0.0002,-0.0005,4.4,0.6]],"f":[[-0.499,0.158,-0.028,1,-0.0001,0.0002,4.4,0.6],[0.702,-0.158,-0.071,1,0,-0.0002,4.4,0.6]]}}, X = [[0.025,-0.009,4.477,1,-0.0004,-0.0003,4.4,0.6],[-2.783,-0.017,10.055,0.9495,0.0136,-0.3134,3.5,0.5],[-1.897,-0.125,9.587,0.9559,0.0048,-0.2938,3.5,0.5],[1.827,0.143,9.595,0.9577,0.0046,0.2879,3.5,0.5],[2.701,0.013,10.053,0.9493,0.002,0.3145,3.5,0.5],[-0.026,-2.585,10.645,-0.0091,0.9685,0.249,3.5,0.5],[-0.01,-1.651,11.005,0.001,0.9691,0.2468,3.5,0.5],[-0.028,1.683,11.021,0.006,0.9687,-0.2481,3.5,0.5],[-0.036,2.604,10.633,-0.0062,0.969,-0.2471,3.5,0.5],[-2.09,0.161,20.618,0.9783,-0.013,0.2069,3.5,0.5],[-0.54,0.364,20.92,0.9354,-0.0262,0.3525,3.5,0.5],[0.619,-0.382,20.853,0.9353,-0.0133,-0.3536,3.5,0.5],[2.131,-0.069,20.626,0.9768,0.0071,-0.2141,3.5,0.5],[-0.047,-2.144,19.507,0.0104,0.958,-0.2866,3.5,0.5],[0.446,-1.4,19.164,0.0032,0.9588,-0.284,3.5,0.5],[-0.037,1.461,19.129,0.0025,0.9564,0.2921,3.5,0.5],[0.244,2.068,19.707,0.0144,0.9556,0.2945,3.5,0.5],[-0.029,0.409,15.224,-0.0068,1,-0.0017,3.5,0.5],[0.02,-0.506,15.189,-0.0058,1,0.0031,3.5,0.5],[0.097,-5.617,14.123,0.9992,0.0121,-0.037,4.4,0.6],[-0.312,5.732,14.405,0.9983,0.0126,0.0572,4.4,0.6],[0.455,-0.029,24.953,0.9997,0.02,-0.0155,3.5,0.5],[-0.398,-0.468,24.866,0.9996,0.0236,-0.0151,3.5,0.5],[-0.062,-3,25.045,0,1,0,4.4,0.6],[-0.019,3,25.249,0,1,0,4.4,0.6],[-2.184,0.052,29.452,0.9698,-0.0067,-0.2439,3.5,0.5],[-0.743,0.613,29.33,0.9408,0.0197,-0.3384,3.5,0.5],[0.778,-0.435,29.343,0.9371,-0.0012,0.3492,3.5,0.5],[2.169,-0.021,29.456,0.9701,-0.0081,0.2425,3.5,0.5],[-0.072,-1.9,30.683,0.0127,0.9734,0.2289,3.5,0.5],[-0.063,-1.109,30.839,0.0057,0.9746,0.2239,3.5,0.5],[0.091,1.16,30.654,0.0095,0.9744,-0.2247,3.5,0.5],[-0.232,1.93,30.372,0.0001,0.9737,-0.2277,3.5,0.5],[0.033,-0.514,34.893,0.0002,1,0.0016,3.5,0.5],[-0.017,0.523,34.905,0.0005,1,-0.0003,3.5,0.5],[-0.011,0.012,39.776,1,0.0003,-0.0008,2.5,0.5]];
  const un = t => t.map(v => ({ p: v.slice(0, 3), n: v.slice(3, 6), R: v[6], e: v[7] }));
  definirGabarits(Object.fromEntries(Object.entries(D).map(([k, g]) => [k, { T: g.T, anneaux: un(g.a), fin: un(g.f) }])), un(X)); }
