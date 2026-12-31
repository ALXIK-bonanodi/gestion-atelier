/* Mode simple de l'éditeur de modèles en perles : 3 étapes (Forme · Couleurs · Enregistrer).
   La forme se règle sur le patron, rang par rang (dos / milieu / ventre), comme sur le schéma papier du petit poisson.
   Le mode avancé (groupes, zones, peinture perle par perle) reste disponible et travaille sur le même modèle. */
import { genPoisson, genArete, zonerPoisson, lireRangsPoisson, ecrireRangsPoisson, couleursProposees, resoudreDefauts, modeleDemo, modeleAreteDemo } from './bead-core.js?v=195c3be2';

const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const estForme = g => (g?.technique === 'poisson' || g?.technique === 'arete') && !!g.patron;
export const groupePoisson = m => m?.groupes?.find(estForme) || null;

/* partie d'une perle : ce qui décide de sa zone de couleur */
const partie = b => b.l === 'bouche' ? 'bouche' : /^tige/.test(b.l || '') ? 'tige' : b.s;
function indexer(perles) {                       // clé stable : rang, côté, partie, n° dans la partie
  const n = {};
  return perles.map(b => { const k = `${b.r}|${b.l || ''}|${partie(b)}`; n[k] = (n[k] || 0) + 1; return k + '|' + n[k]; });
}
const NATURELLES = { dos: 'dos', ligne: 'queue', ventre: 'ventre' };
/* zone de chaque partie (la plus fréquente) + perles peintes à la main (qui s'en écartent) */
/* (b : { … } = zones de la face droite quand elle a les siennes)
   g.zonesRangs : pour chaque rang du patron, null ou { t: zone du rang entier } ou { d, m, v : zone d'une partie du rang } */
const zoneDuRang = (g, b) => { let x = /^(gauche|droite)$/.test(b.l || '') && g.zonesRangs?.[b.r - 2]; if (x?.b && b.l === 'droite') x = x.b; if (!x || !['dos', 'ligne', 'ventre'].includes(b.s)) return undefined; return x.t || x[{ dos: 'd', ligne: 'm', ventre: 'v' }[b.s]] || undefined; };
export function lireZones(g, existe = () => true) {
  const cpt = {}; g.perles.forEach(b => { if (zoneDuRang(g, b)) return; const p = partie(b), z = b.z ?? ''; (cpt[p] ||= {})[z] = (cpt[p][z] || 0) + 1; });
  const zones = Object.fromEntries(Object.entries(cpt).map(([p, c]) => [p, (NATURELLES[p] && c[NATURELLES[p]] ? NATURELLES[p] : Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]) || null]));
  for (const [p, z] of Object.entries(NATURELLES)) if (!(p in zones) && existe(z)) zones[p] = z;      // partie entièrement prise par des zones de rang
  const cles = indexer(g.perles), peintes = new Map();
  g.perles.forEach((b, i) => { if ((b.z ?? null) !== (zoneDuRang(g, b) ?? zones[partie(b)] ?? null) || b.k) peintes.set(cles[i], { z: b.z ?? null, k: b.k, kNom: b.kNom }); });
  return { zones, peintes };
}
/* reconstruit les perles du poisson d'après son patron et ses options, en gardant zones et perles peintes */
export function regenerer(g, memo) {
  const rangs = lireRangsPoisson(g.patron), arete = g.technique === 'arete';
  const perles = (arete ? genArete : genPoisson)({ type: g.type || 'rocaille-11', rangs, ...g.options });
  const Z = memo.zones, dos = Z.dos ?? Z.ligne ?? null;
  zonerPoisson(perles, { dos: Z.dos ?? null, ligne: Z.ligne ?? Z.tige ?? dos, ventre: Z.ventre ?? null, bouche: Z.bouche, yeux: Z.oeil || null, pupille: Z.pupille, arete: Z.arete });
  const cles = indexer(perles);
  perles.forEach((b, i) => { const zr = zoneDuRang(g, b); if (zr) b.z = zr; if (partie(b) === 'tige' && Z.tige !== undefined) b.z = Z.tige;
    const p = memo.peintes.get(cles[i]); if (p) { b.z = p.z; if (p.k) { b.k = p.k; if (p.kNom) b.kNom = p.kNom; } } });
  g.perles = perles; return g;
}
/* copie d'un modèle (ou modèle de départ) prête à devenir une nouvelle breloque : aucun lien avec la fiche d'origine */
export function nouveauDepuis(source, nom, slug) {
  const m = JSON.parse(JSON.stringify(source));
  m.nom = nom; m.slug = slug; m.bij_ref = ''; delete m.bijNom; delete m.bijLie; delete m.bijParMode; delete m.bijRefParMode;
  return m;
}

export function installerAssistant(A) {
  /* A : { $, esc, modele(), catalogue(), fermoirs(), fond(c), memoriser(), enregistrer(opts), changerModele(m), slugLibre(nom), publier(bool), avance(), toast(t), session() } */
  const { $, esc } = A;
  const hote = $('#facile');
  let etape = 1, choisi = 0, memo = null, memoDe = null, zoneOuverte = null;
  const G = () => groupePoisson(A.modele());
  const rangs = () => lireRangsPoisson(G().patron);
  const memoG = () => { const g = G(); if (memoDe !== g) { memo = lireZones(g, id => A.modele().zones.some(z => z.id === id)); memoDe = g; } return memo; };
  const hex = id => { const z = A.modele().zones.find(x => x.id === id), c = z && A.catalogue().find(x => x.ref === z.defaut); return c ? A.fond(c) : '#cfc3d3'; };

  function changer(f) {                          // toute modification du patron passe par ici
    const g = G(); memoG(); A.memoriser(); f(g); regenerer(g, memo); A.enregistrer({ geometrie: true }); rendre();
  }
  const majRangs = f => changer(g => { const r = lireRangsPoisson(g.patron); r.forEach((x, i) => { x.z = g.zonesRangs?.[i] || null; }); f(r, g); g.patron = ecrireRangsPoisson(r);
    if (r.some(x => x.z)) g.zonesRangs = r.map(x => x.z || null); else delete g.zonesRangs; });
  let faceR = 'droite';                          // face réglée quand un rang n'est pas en miroir
  const face = r => r.b && faceR === 'droite' ? r.b : r, copieR = r => ({ ...r, ...(r.b ? { b: { ...r.b } } : {}), z: r.z ? JSON.parse(JSON.stringify(r.z)) : null });
  const faces = r => r.b ? [r, r.b] : [r], videZ = z => z && Object.keys(z).length ? z : null;
  const BASE = ['dos', 'ventre', 'queue', 'arete', 'yeux', 'pupille', 'bouche'];
  let pinceau = null, deuxCotes = true, coteP = 'droite', nouvelleP = false;
  /* ---------- zones perle par perle : une zone peut être faite de perles éparpillées (taches), ou de n'importe quel bout de rang ---------- */
  const normaleDe = (g, b) => zoneDuRang(g, b) ?? memo.zones[partie(b)] ?? null;
  const autreCote = l => l === 'gauche' ? 'droite' : l === 'droite' ? 'gauche' : l;
  function peindreCles(cles, z) { changer(g => { const idx = indexer(g.perles); cles.forEach(c => { const b = g.perles[idx.indexOf(c)]; if (!b) return; if (z === null || normaleDe(g, b) === z) memo.peintes.delete(c); else memo.peintes.set(c, { z }); }); }); }
  const miroirCle = c => { const p = c.split('|'); p[1] = autreCote(p[1]); return p.join('|'); };
  function toucherPerles(cles) { if (pinceau === null) return A.toast('Choisis d\'abord une zone'); const g = G(), idx = indexer(g.perles), z = pinceau || null, deja = z && cles.every(c => g.perles[idx.indexOf(c)]?.z === z);
    peindreCles(deuxCotes ? [...new Set([...cles, ...cles.map(miroirCle)])] : cles, deja ? null : z); }
  function parRang(g) { const idx = indexer(g.perles), R = {}; g.perles.forEach((b, i) => { if (b.l === coteP) (R[b.r] ||= []).push({ b, c: idx[i] }); }); Object.values(R).forEach(l => l.sort((x, y) => x.b.c - y.b.c)); return R; }
  function choisirPinceau(z) { pinceau = z; nouvelleP = false; A.peindre?.(z !== null, z || null); rendre(); }
  const nomZone = id => A.modele().zones.find(z => z.id === id)?.nom || id;
  /* une zone de plus : perles de rocaille, couleur de départ de la queue (pour la voir tout de suite), rangée juste avant les yeux */
  function creerZone(nom) {
    const m = A.modele(), base = nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'zone';
    let id = base, n = 2; while (m.zones.some(z => z.id === id)) id = base + '-' + n++;
    const ref = m.zones.find(z => z.id === 'queue') || m.zones[0], i = m.zones.findIndex(z => z.groupe);
    const pris = new Set(m.zones.map(z => z.defaut)), libres = (ref ? couleursProposees(ref, A.catalogue()) : A.catalogue()).filter(x => !pris.has(x.ref)), vive = libres.find(x => /rouge|orange|rose/i.test(x.nom || '')) || libres[0];      // une couleur que l'on distingue tout de suite
    m.zones.splice(i < 0 ? m.zones.length : i, 0, { id, nom, defaut: vive?.ref || ref?.defaut || A.catalogue()[0]?.ref, repere: ['#d46a9b', '#5aa7a7', '#c98b2b', '#6d7bd6'][m.zones.length % 4], categorie: ref?.categorie || 'rocaille' });
    return id;
  }
  /* zones de rang regroupées : « Tête : rangs 2 à 5 » */
  function listeZR(g) {
    const out = [], voir = (x, i, f) => Object.entries(x || {}).forEach(([p, z]) => { if (p === 'b') return; const d = out.find(o => o.p === p && o.z === z && o.f === f && o.b === i - 1); if (d) d.b = i; else out.push({ p, z, a: i, b: i, f }); });
    (g.zonesRangs || []).forEach((x, i) => { voir(x, i, x?.b ? 'gauche' : ''); if (x?.b) voir(x.b, i, 'droite'); });
    return out;
  }
  const sansOeil = r0 => { const c = copieR(r0); faces(c).forEach(r => { if (r.oeil) { r.oeil = false; r.m = 0; } }); return c; };      // rang doublé : jamais un œil en plus
  const total = r => r.d + (r.oeil ? 1 : r.m) + r.v;
  const pas = (id, val, lib, { min = 0, max = 99 } = {}) => `<div class="f-pas"><span>${lib}</span><button type="button" data-a="${id}" data-s="-1" ${val <= min ? 'disabled' : ''} aria-label="${lib} : moins">−</button><b>${val}</b><button type="button" data-a="${id}" data-s="1" ${val >= max ? 'disabled' : ''} aria-label="${lib} : plus">+</button></div>`;

  /* ---------- étape Forme : le patron se modifie en touchant ses perles ---------- */
  let bloc = 'corps', mode = 'forme', cote = 'deux';
  function choisirCote(c) { cote = c; faceR = coteP = c === 'gauche' ? 'gauche' : 'droite'; deuxCotes = c === 'deux'; A.voirFace?.(faceR); rendre(); }
  // un changement de rang vaut pour les deux faces, ou crée la face différente
  const surRang = f => majRangs(R => { const r = R[choisi]; if (cote === 'deux') { f(r); if (r.b) f(r.b); } else { if (!r.b) { const { z, b, ...x } = r; r.b = x; } f(cote === 'droite' ? r.b : r); } if (!faces(r).some(total)) r.d = 1; });
  function patron(g) {
    const R0 = rangs(), P = parRang(g), n = R0.length, larg = (hote.clientWidth || 380) - 24, t = borne(Math.floor(larg / (n + 1.4)) - 3, 21, 30), F = mode === 'forme';
    const perle = (x, k, i) => F ? `<button type="button" class="${memo.peintes.has(x.c) ? 'p' : ''}" data-moins="${k}" data-r="${i}" style="background:${x.b.k ? '#999' : hex(x.b.z)}" aria-label="Rang ${i + 2} : enlever une perle (${{ d: 'dos', m: 'milieu', v: 'ventre' }[k]})"></button>`
      : `<button type="button" class="${memo.peintes.has(x.c) ? 'p' : ''}" data-perle="${esc(x.c)}" style="background:${x.b.k ? '#999' : hex(x.b.z)}" aria-label="Rang ${i + 2}, ${esc(x.b.z ? nomZone(x.b.z) : 'sans zone')}"></button>`;
    const plus = (k, i, l) => F ? `<button type="button" class="x" data-plus="${k}" data-r="${i}" aria-label="Rang ${i + 2} : ajouter une perle (${l})">+</button>` : '';
    const col = i => { const r = face(R0[i]), L = P[i + 2] || [], de = s => L.filter(x => x.b.s === s), oeil = r.oeil;
      return `<div class="pt-c ${i === choisi && F ? 'on' : ''}"><span class="h">${plus('d', i, 'dos')}${de('dos').map(x => perle(x, 'd', i)).join('')}</span>
        <span class="m">${oeil ? `<button type="button" class="oeil" data-rang="${i}" aria-label="Œil, rang ${i + 2}"></button>` : de('ligne').map(x => perle(x, 'm', i)).join('') + (F && (!r.m || (i === choisi && r.m < 3)) ? plus('m', i, 'milieu') : '')}</span>
        <span class="v">${de('ventre').map(x => perle(x, 'v', i)).join('')}${plus('v', i, 'ventre')}</span>
        <button type="button" class="nr" ${F ? `data-rang="${i}"` : `data-rangp="${i + 2}"`} aria-label="Rang ${i + 2}${R0[i].b ? ', faces différentes' : ''}">${i + 2}${R0[i].b ? '≠' : ''}</button></div>`; };
    const bouche = `<div class="pt-c b"><span class="h"></span><span class="m">${`<i style="background:${hex(memo.zones.bouche)}"></i>`.repeat(g.options?.bouche ?? 2)}</span><span class="v"></span><small>bouche</small></div>`;
    const cols = R0.map((_, i) => col(i));
    return `<div class="pt ${F ? '' : 'peint'}" style="--p:${t}px" role="group" aria-label="Patron, dans le même sens que la 3D">${faceR === 'gauche' ? bouche + cols.join('') : cols.reverse().join('') + bouche}</div>`;
  }
  const mini = (id, val, lib, opt) => pas(id, val, lib, opt).replace('class="f-pas"', 'class="f-pas mini"');
  function vueCorps(g) {
    const R = rangs(); choisi = borne(choisi, 0, R.length - 1); const r = face(R[choisi]), Zs = A.modele().zones.filter(z => !z.groupe && z.id !== 'bouche' && z.id !== 'arete'), zrs = listeZR(g), cpt = {}; memoG(); for (const v of memo.peintes.values()) if (v.z) cpt[v.z] = (cpt[v.z] || 0) + 1;
    return `<div class="seg" role="group" aria-label="Que veux-tu faire ?">${[['forme', '＋ − Perles'], ['zones', '🎨 Zones de couleur']].map(([v, l]) => `<button type="button" data-mode="${v}" aria-pressed="${mode === v}">${l}</button>`).join('')}</div>
      ${mode === 'forme' ? '<p class="note">Touche <b>+</b> pour ajouter une perle, touche une perle pour l\'enlever. Le numéro choisit le rang.</p>'
        : `<div class="f-choixz" role="group" aria-label="Zone à poser">${Zs.map(z => `<button type="button" data-pin="${esc(z.id)}" aria-pressed="${pinceau === z.id}"><i style="background:${hex(z.id)}"></i>${esc(z.nom)}</button>`).join('')}<button type="button" data-pin="" aria-pressed="${pinceau === ''}">Effacer</button><button type="button" data-f="np">＋ Nouvelle zone</button></div>
          ${nouvelleP ? '<div class="ligne f-nz"><input type="text" id="fZonePin" placeholder="Nom, ex. Tête, Taches" aria-label="Nom de la nouvelle zone"><button type="button" class="btn prim" data-f="npok">Créer</button></div>' : ''}
          <p class="note">Choisis une zone, puis touche ses perles, ou glisse dessus à la souris. Un numéro pose le rang entier.</p>`}
      ${patron(g)}
      <div class="seg petit" role="group" aria-label="Faces du poisson">${[['deux', 'Les deux faces'], ['droite', 'Face droite'], ['gauche', 'Face gauche']].map(([v, l]) => `<button type="button" data-cote="${v}" aria-pressed="${cote === v}">${l}</button>`).join('')}</div>
      ${mode === 'forme' ? `<div class="f-rang"><div class="f-rang-t"><b>Rang ${choisi + 2}</b><span class="note">${total(r)} perles${r.oeil ? ', avec l\'œil' : ''}</span></div>
          <div class="rang-a"><button type="button" class="btn" data-f="dup">⧉ Doubler ce rang</button><button type="button" class="btn" data-f="oeil">👁 ${r.oeil ? 'Enlever l\'œil' : 'Mettre l\'œil ici'}</button><button type="button" class="btn danger" data-f="ret" ${R.length < 3 ? 'disabled' : ''}>Retirer ce rang</button>${R[choisi].b ? '<button type="button" class="btn" data-f="memes">Remettre les deux faces pareilles</button>' : ''}</div></div>
          <div class="duo">${mini('long', R.length + 1, g.technique === 'arete' ? 'Rangs de la tête' : 'Longueur', { min: 3, max: 40 })}${mini('haut', Math.max(...R.flatMap(faces).map(total)), 'Hauteur', { min: 2, max: 14 })}</div>`
        : (zrs.length || Object.keys(cpt).length ? `<div class="liste">${zrs.map((x, i) => `<div class="f-zl"><i style="background:${hex(x.z)}"></i><span><b>${esc(nomZone(x.z))}</b><small>${{ t: 'rang entier', d: 'dos', m: 'milieu', v: 'ventre' }[x.p]}${x.f ? ' · face ' + x.f : ''} · ${x.a === x.b ? 'rang ' + (x.a + 2) : 'rangs ' + (x.a + 2) + ' à ' + (x.b + 2)}</small></span><button type="button" class="btn danger" data-ozr="${i}">Retirer</button></div>`).join('')}${Object.entries(cpt).map(([z, n]) => `<div class="f-zl"><i style="background:${hex(z)}"></i><span><b>${esc(nomZone(z))}</b><small>${n} perle${n > 1 ? 's' : ''} posée${n > 1 ? 's' : ''} à la main</small></span><button type="button" class="btn danger" data-effp="${esc(z)}">Retirer</button></div>`).join('')}</div>` : '')}`;
  }
  function vueForme() {
    const g = G();
    if (!g) return `<section><h2>Forme</h2><p class="f-info">Ce modèle n'est pas un poisson tissé : sa forme se règle dans le mode avancé. Tu peux changer ses couleurs et l'enregistrer ici.</p>
      <button class="btn" type="button" data-f="avance">⚙ Ouvrir le mode avancé</button></section>`;
    memoG(); const o = g.options || {}, arete = g.technique === 'arete', R = rangs(), zonesT = A.modele().zones.filter(z => !z.groupe && z.id !== 'bouche'), B = [['corps', arete ? 'Tête' : 'Corps'], ...(arete ? [['aretes', 'Arêtes']] : []), ['queue', 'Queue'], ['yeux', 'Yeux et bouche']];
    if (!B.some(x => x[0] === bloc)) bloc = 'corps';
    return `<div class="blocs" role="tablist" aria-label="Partie du modèle">${B.map(([v, l]) => `<button type="button" role="tab" data-bloc="${v}" aria-selected="${bloc === v}">${l}</button>`).join('')}</div>
      <section>${bloc === 'corps' ? vueCorps(g)
        : bloc === 'aretes' ? `<p class="note">Nombre de perles de chaque côté.</p>${(o.aretes || []).map((n, i) => pas('ar' + i, n, 'Arête ' + (i + 1), { min: 1, max: 8 })).join('')}
          <div class="ligne" style="margin-top:8px"><button type="button" class="btn" data-f="ar+">＋ Une arête</button><button type="button" class="btn" data-f="ar-" ${(o.aretes || []).length < 2 ? 'disabled' : ''}>Retirer la dernière</button></div>`
        : bloc === 'queue' ? `${pas('tiges', o.tiges ?? 2, 'Branches', { max: 5 })}${pas('perlesTige', o.perlesTige ?? 5, 'Perles par branche', { min: 1, max: 20 })}
          <label class="f-curseur">Ouverture<input type="range" min="5" max="70" step="5" value="${o.angleTige ?? 30}" data-angle></label>
          <label>Zone de couleur des branches<select data-ztige>${zonesT.map(z => `<option value="${esc(z.id)}" ${memo.zones.tige === z.id ? 'selected' : ''}>${esc(z.nom)}</option>`).join('')}</select></label>`
        : `${R.some(x => x.oeil || x.b?.oeil) ? '' : '<p class="f-info">Aucun œil pour l\'instant : partie Corps, choisis un rang puis « Mettre l\'œil ici ».</p>'}
          <label>Perle plate de l'œil<select data-oeil-t>${[['plate-4', 'Petite (4 mm)'], ['plate-6', 'Moyenne (6 mm)'], ['plate-8', 'Grande (8 mm)'], ['', 'Sans perle plate']].map(([v, l]) => `<option value="${v}" ${(o.typeOeil || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          ${pas('bouche', o.bouche ?? 2, 'Perles de bouche', { min: 1, max: 6 })}`}</section>`;
  }
  /* ---------- étape Couleurs : toutes les zones en haut, les perles de la zone choisie juste en dessous ---------- */
  function vueCouleurs() {
    const m = A.modele(), cpt = {}; m.groupes.forEach(g => g.perles?.forEach(b => { if (b.z && !b.k) cpt[b.z] = (cpt[b.z] || 0) + 1; }));
    if (!m.zones.length) return '<section><p class="note">Ce modèle n\'a pas encore de partie colorable (mode avancé › Zones).</p></section>';
    const z = m.zones.find(x => x.id === zoneOuverte) || m.zones[0], i = m.zones.indexOf(z), c0 = r => A.catalogue().find(x => x.ref === r), nomZ = x => x.groupe ? x.groupe + ' · ' + (x.libelle || x.nom) : x.nom; zoneOuverte = z.id;
    let l = couleursProposees(z, A.catalogue()); if (!l.length) l = A.catalogue().filter(x => /rocaille/i.test(x.categorie || ''));
    return `<section><p class="note">Choisis une zone, puis sa couleur de départ. La cliente pourra la changer ensuite.</p>
      <div class="zn">${m.zones.map(x => { const c = c0(x.defaut); return `<button type="button" data-zsel="${esc(x.id)}" aria-pressed="${x === z}"><i style="background:${c ? A.fond(c) : '#cfc3d3'}"></i><span><b>${esc(nomZ(x))}</b><small>${esc(c?.nom || 'à choisir')}${cpt[x.id] ? ' · ' + cpt[x.id] : ''}</small></span></button>`; }).join('')}</div></section>
      <section data-zf="${esc(z.id)}"><h2>Couleur : ${esc(nomZ(z))}</h2>
        <div class="pal">${l.map(x => `<button type="button" data-ref="${esc(x.ref)}" aria-pressed="${x.ref === z.defaut}"><i style="background:${A.fond(x)}"></i><small>${esc(x.nom)}</small></button>`).join('') || '<span class="note">Aucune perle dans cette catégorie.</span>'}</div>
        <div class="f-nom" style="margin-top:12px"><input type="text" data-nomz value="${esc(z.groupe ? z.libelle || z.nom : z.nom)}" aria-label="Nom de la zone, montré à la cliente"><button type="button" class="btn" data-monter ${i ? '' : 'disabled'} aria-label="Monter la zone">↑</button><button type="button" class="btn" data-descendre ${i < m.zones.length - 1 ? '' : 'disabled'} aria-label="Descendre la zone">↓</button></div>
        ${z.groupe ? `<label>Titre du groupe<input type="text" data-titre value="${esc(z.groupe)}"></label>` : ''}
        <label class="f-case"><input type="checkbox" data-libre ${z.client === false ? '' : 'checked'}> La cliente peut changer cette couleur</label>${BASE.includes(z.id) ? '' : '<button type="button" class="btn danger" data-supz>Supprimer cette zone</button>'}</section>`;
  }
  /* ---------- étape Enregistrer : nom, fiche produit, mise en ligne ---------- */
  let chercheF = '', changeF = false;
  const sansAcc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function resultatsF() {
    const F = A.fiches(), mots = sansAcc(chercheF).split(/\s+/).filter(Boolean), t = f => sansAcc([f.ref, f.nom, f.variante].join(' ')), cle = sansAcc(A.modele().nom).split(/\s+/)[0] || '';
    const l = F.filter(f => mots.every(m => t(f).includes(m))).sort((a, b) => (t(b).includes(cle) ? 1 : 0) - (t(a).includes(cle) ? 1 : 0));
    return l.slice(0, 8).map(f => `<button type="button" class="fp" data-fiche="${esc(f.ref)}"><span><b>${esc([f.nom, f.variante].filter(Boolean).join(' · '))}</b><small>${esc(f.ref)}${f.pv ? ' · ' + (+f.pv).toFixed(2).replace('.', ',') + ' €' : ''}</small></span><em>Relier</em></button>`).join('') + (l.length > 8 ? `<p class="note">${l.length - 8} autres : précise ta recherche.</p>` : l.length ? '' : '<p class="note">Aucune fiche ne correspond.</p>');
  }
  function vueSave() {
    const m = A.modele(), n = m.groupes.reduce((s, g) => s + (g.perles?.length || 0), 0), oeil = G() ? rangs().some(r => r.oeil || r.b?.oeil) : true, ref = A.lien(), f = ref && A.fiches().find(x => sansAcc(x.ref).replace('#', '') === sansAcc(ref).replace('#', ''));
    return `<section><h2>Nom du modèle</h2><input type="text" id="fNom" value="${esc(m.nom || '')}" aria-label="Nom du modèle"></section>
      <section><h2>Fiche produit</h2>${!A.session() ? '<p class="note">Connecte-toi pour relier une fiche.</p>' : ref && !changeF
        ? `<div class="fp ok"><span><b>✓ ${esc(f ? [f.nom, f.variante].filter(Boolean).join(' · ') : ref)}</b><small>${esc(ref)}</small></span><button type="button" class="btn" data-f="changerF">Changer</button><button type="button" class="btn danger" data-f="delierF">Délier</button></div>`
        : `<input type="search" id="fCherche" value="${esc(chercheF)}" placeholder="🔍 Nom ou référence de la fiche" aria-label="Chercher une fiche produit"><div class="liste" id="fResultats" style="margin-top:8px">${A.fiches().length ? resultatsF() : '<p class="note">Lecture de tes fiches…</p>'}</div>`}
        ${ref ? '' : `<label style="margin-top:8px">Prix tant qu'aucune fiche n'est reliée (€)<input type="number" id="fPrix" min="0" step="0.5" value="${m.prix ?? ''}"></label>`}</section>
      <section><p class="note">${n} perles, ${m.zones.filter(z => z.client !== false).length} zones au choix de la cliente.${oeil ? '' : ' <b style="color:var(--danger)">Aucun œil sur le patron.</b>'}</p>
        ${A.session() ? `<div class="ligne"><button class="btn" type="button" data-f="brouillon">💾 Garder en brouillon</button><button class="btn prim" type="button" data-f="publier">🚀 Mettre en ligne</button></div>
          <p class="note">En brouillon, toi seule le vois. En ligne, il apparaît dans le configurateur.</p>`
        : `<p class="f-info">Tu n'es pas connectée : le modèle est gardé sur cet appareil.</p><button class="btn prim" type="button" data-f="connexion">Se connecter</button>`}</section>`;
  }
  function rendre() {
    const y = hote.parentElement.scrollTop, x = hote.querySelector('.pt')?.scrollLeft, act = document.activeElement, cle = act && hote.contains(act) && ['plus', 'moins', 'perle', 'a', 'rang', 'ref', 'zsel'].map(k => act.dataset?.[k] != null ? `[data-${k}="${CSS.escape(act.dataset[k])}"]${act.dataset.r != null ? `[data-r="${act.dataset.r}"]` : ''}${act.dataset.s != null ? `[data-s="${act.dataset.s}"]` : ''}` : '').find(Boolean);
    hote.innerHTML = (etape === 1 ? vueForme() : etape === 2 ? vueCouleurs() : vueSave())
      + `<div class="f-nav">${etape > 1 ? `<button class="btn" type="button" data-etape="${etape - 1}">‹ ${etape === 2 ? 'Forme' : 'Couleurs'}</button>` : '<span></span>'}${etape < 3 ? `<button class="btn prim" type="button" data-etape="${etape + 1}">${etape === 1 ? 'Couleurs' : 'Enregistrer'} ›</button>` : ''}</div>`;
    hote.parentElement.scrollTop = y; const s = hote.querySelector('.pt'); if (s) s.scrollLeft = x ?? s.scrollWidth; if (cle) hote.querySelector(cle)?.focus({ preventScroll: true });
  }
  function aller(n) { mode = 'forme'; if (pinceau !== null) { pinceau = null; A.peindre?.(false); } etape = borne(+n || 1, 1, 3); document.querySelectorAll('[data-etape-f]').forEach(b => b.setAttribute('aria-selected', +b.dataset.etapeF === etape)); rendre(); hote.parentElement.scrollTop = 0; }

  /* à la souris : glisser sur plusieurs perles pose la zone d'un seul geste */
  const glisse = { cles: null, fait: false };
  const noter = b => { const c = b.dataset.perle; if (glisse.cles.has(c)) return; glisse.cles.add(c); if (glisse.cles.size > 1 && pinceau) glisse.cles.forEach(k => { const x = hote.querySelector(`[data-perle="${CSS.escape(k)}"]`); if (x) x.style.background = hex(pinceau); }); };
  hote.addEventListener('pointerdown', e => { glisse.fait = false; const b = e.target.closest('[data-perle]'); if (!b || e.pointerType !== 'mouse' || pinceau === null) return; glisse.cles = new Set(); noter(b); });
  hote.addEventListener('pointerover', e => { const b = glisse.cles && e.target.closest?.('[data-perle]'); if (b) noter(b); });
  addEventListener('pointerup', () => { const l = glisse.cles; glisse.cles = null; if (!l || l.size < 2) return; glisse.fait = true; setTimeout(() => { glisse.fait = false; }, 0); const z = pinceau || null, c = [...l]; peindreCles(deuxCotes ? [...new Set([...c, ...c.map(miroirCle)])] : c, z); });
  hote.addEventListener('input', e => { if (e.target.id === 'fCherche') { chercheF = e.target.value; $('#fResultats').innerHTML = resultatsF(); } });
  hote.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.bloc) { bloc = d.bloc; if (bloc !== 'corps' && pinceau !== null) { pinceau = null; mode = 'forme'; A.peindre?.(false); } return rendre(); }
    if (d.mode) { mode = d.mode; return mode === 'zones' ? choisirPinceau(pinceau ?? (A.modele().zones.find(z => !z.groupe && z.id !== 'bouche')?.id || '')) : choisirPinceau(null); }
    if (d.cote) return choisirCote(d.cote);
    if (d.plus) { choisi = +d.r; return surRang(x => { const k = d.plus; if (k === 'm' && x.oeil) return; x[k] = borne(x[k] + 1, 0, 14); }); }
    if (d.moins) { choisi = +d.r; if (total(face(rangs()[choisi])) < 2) { rendre(); return A.toast('Un rang garde au moins une perle : utilise « Retirer ce rang »'); } return surRang(x => { x[d.moins] = borne(x[d.moins] - 1, 0, 14); }); }
    if (d.f === 'oeil') { const on = !face(rangs()[choisi]).oeil; return majRangs(R => { const ote = x => { if (x?.oeil) { x.oeil = false; x.m = 0; } }, poser = x => { x.oeil = on; x.m = on ? 1 : 0; }; if (cote !== 'deux') R.forEach(r => { if (!r.b && (r.oeil || r === R[choisi])) { const { z, b, ...x } = r; r.b = x; } }); const vise = r => cote === 'deux' ? [r, r.b].filter(Boolean) : [cote === 'droite' ? r.b || r : r]; if (on) R.forEach(r => { if (cote === 'deux' || r.b) vise(r).forEach(ote); }); vise(R[choisi]).forEach(poser); }); }
    if (d.f === 'memes') { cote = 'deux'; deuxCotes = true; return majRangs(R => { const r = R[choisi], g = face(r), z = faceR === 'droite' ? r.z?.b || r.z : r.z; const { b: _, ...z1 } = z || {}; Object.assign(r, { d: g.d, m: g.m, v: g.v, oeil: g.oeil }); delete r.b; r.z = videZ(z1); }); }
    if (d.zsel) { zoneOuverte = d.zsel; return rendre(); }
    if (d.fiche) { changeF = false; chercheF = ''; return A.relier(d.fiche); }
    if (d.f === 'changerF') { changeF = true; rendre(); return $('#fCherche')?.focus(); }
    if (d.f === 'delierF') return A.relier('');
    if (d.etape) return aller(d.etape);
    if (d.rang) { choisi = +d.rang; return rendre(); }
    if (d.ozr) { const x = listeZR(G())[+d.ozr]; return majRangs(R => { for (let i = x.a; i <= x.b; i++) { const z = { ...R[i].z }; if (x.f === 'droite') { z.b = { ...z.b }; delete z.b[x.p]; } else delete z[x.p]; R[i].z = videZ(z); } }); }
    if (d.perle) { if (glisse.fait) { glisse.fait = false; return; } return toucherPerles([d.perle]); }
    if (d.rangp) return toucherPerles((parRang(G())[d.rangp] || []).filter(x => x.b.s !== 'oeil' && x.b.s !== 'pupille').map(x => x.c));
    if ('pin' in d) return choisirPinceau(pinceau === d.pin ? null : d.pin);
    if (d.f === 'pinfin') return choisirPinceau(null);
    if (d.f === 'np') { nouvelleP = !nouvelleP; rendre(); return $('#fZonePin')?.focus(); }
    if (d.f === 'npok') return validerPinceau();
    if (d.effp) { memoG(); return changer(() => { for (const [k, v] of memo.peintes) if (v.z === d.effp) memo.peintes.delete(k); }); }
    if (d.a) { const s = +d.s, k = d.a;
      if (k === 'tout') return majRangs(R => { const r = face(R[choisi]), n = borne(total(r) + s, R[choisi].b ? 0 : 1, 28); r.m = 0; r.d = Math.ceil(n / 2); r.v = n - r.d; });
      if (k === 'd' || k === 'v' || k === 'm') return majRangs(R => { const r = face(R[choisi]); r[k] = borne(r[k] + s, 0, 14); if (!faces(R[choisi]).some(total)) r[k] = 1; });
      if (k === 'long') return majRangs(R => {                       // on allonge / raccourcit au milieu du corps, jamais la tête ni la pointe
        const i = borne(Math.round(R.length * .55), 1, R.length - 1); if (s > 0) R.splice(i, 0, sansOeil(R[i])); else { const j = R[i].oeil ? i + 1 : i; R.splice(j < R.length ? j : i, 1); } });
      if (k === 'haut') return majRangs(R => { const F = R.flatMap(faces), max = Math.max(...F.map(total)); F.forEach(r => { if (s > 0) { if (total(r) > 2 || max <= 2) r[r.d > r.v ? 'v' : 'd']++; } else if (total(r) > 2 || total(r) === max) { const c = r.d >= r.v ? 'd' : 'v'; if (r[c] > 0 && total(r) > 1) r[c]--; } }); });
      if (/^ar\d/.test(k)) return changer(g => { const i = +k.slice(2); g.options.aretes[i] = borne(g.options.aretes[i] + s, 1, 8); });
      return changer(g => { (g.options ||= {})[k] = borne((g.options[k] ?? { tiges: 2, perlesTige: 5, bouche: 2 }[k]) + s, 0, 20); }); }
    if (d.f === 'dup') { return majRangs(R => { R.splice(choisi + 1, 0, sansOeil(R[choisi])); choisi++; }); }
    if (d.f === 'ret') return majRangs(R => { R.splice(choisi, 1); choisi = Math.max(0, choisi - 1); });
    if (d.f === 'ar+') return changer(g => { g.options.aretes = [...(g.options.aretes || []), 2]; });
    if (d.f === 'ar-') return changer(g => { g.options.aretes = g.options.aretes.slice(0, -1); });
    if (d.f === 'avance') return A.avance('groupes');
    if (d.f === 'connexion') return A.avance('fichier');
    if (d.f === 'brouillon' || d.f === 'publier') return A.publier(d.f === 'publier');
    const c = b.closest('[data-zf]'); if (!c) return; const z = A.modele().zones.find(x => x.id === c.dataset.zf);
    if ('monter' in d || 'descendre' in d) { const Zs = A.modele().zones, i = Zs.indexOf(z), j = i + ('monter' in d ? -1 : 1); if (!Zs[j]) return; A.memoriser(); [Zs[i], Zs[j]] = [Zs[j], Zs[i]]; A.enregistrer(); return rendre(); }
    if ('supz' in d) { if (!confirm(`Supprimer la zone « ${z.nom} » ? Ses perles reprennent la couleur normale de leur partie.`)) return; const id = z.id, g = G();
      memoG(); A.memoriser(); if (g) { for (const p of Object.keys(memo.zones)) if (memo.zones[p] === id) memo.zones[p] = NATURELLES[p] || 'queue'; for (const [k, v] of memo.peintes) if (v.z === id) memo.peintes.delete(k); const net = x => Object.fromEntries(Object.entries(x || {}).filter(([, v]) => v !== id).map(([k, v]) => [k, k === 'b' ? net(v) : v])); g.zonesRangs = (g.zonesRangs || []).map(x => videZ(net(x))); if (!g.zonesRangs.some(Boolean)) delete g.zonesRangs; regenerer(g, memo); }
      A.modele().zones = A.modele().zones.filter(y => y.id !== id); A.modele().groupes.forEach(y => y.perles?.forEach(b => { if (b.z === id) b.z = null; })); zoneOuverte = null; A.enregistrer({ geometrie: true }); return rendre(); }
    if (d.ref) { A.memoriser(); z.defaut = d.ref; delete z.defautNom; A.enregistrer(); rendre(); }
  });
  function validerPinceau() { const n = $('#fZonePin')?.value.trim(); if (!n) return A.toast('Donne un nom à la zone'); A.memoriser(); const id = creerZone(n); A.enregistrer(); choisirPinceau(id); A.toast(`Zone « ${n} » créée : touche ses perles`); }
  hote.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'fZonePin') { e.preventDefault(); return validerPinceau(); } });
  hote.addEventListener('change', e => { const t = e.target, z = A.modele().zones.find(x => x.id === t.closest('[data-zf]')?.dataset.zf);
    if ('ztige' in t.dataset) { memoG(); memo.zones.tige = t.value; return changer(() => {}); }
    if ('titre' in t.dataset) { const v = t.value.trim(); if (v) { const g0 = z.groupe; A.modele().zones.forEach(y => { if (y.groupe === g0) y.groupe = v; }); A.enregistrer(); } return rendre(); }
    if ('angle' in t.dataset) changer(g => { (g.options ||= {}).angleTige = +t.value; });
    else if ('oeilT' in t.dataset) changer(g => { (g.options ||= {}).typeOeil = t.value || null; });
    else if ('nomz' in t.dataset) { if (z.groupe) z.libelle = t.value.trim() || z.libelle; else z.nom = t.value.trim() || z.id; A.enregistrer(); rendre(); }
    else if ('libre' in t.dataset) { if (t.checked) delete z.client; else z.client = false; A.enregistrer(); }
    else if (t.id === 'fNom') { A.nommer(t.value.trim() || 'Sans nom'); }
    else if (t.id === 'fPrix') { A.modele().prix = t.value === '' ? undefined : +t.value; A.enregistrer(); } });
  document.querySelectorAll('[data-etape-f]').forEach(b => b.addEventListener('click', () => { A.simple(); aller(b.dataset.etapeF); }));

  /* grand poisson : une zone Tête comptée en rangs entiers, et une ligne du milieu à deux perles */
  function modeleGrand() {
    const m = modeleDemo(), g = groupePoisson(m); m.bij_ref = '';
    g.patron = '2/0/1, 3/0/2, 3/(yeux)/3, 4/0/4, 3/2/4, 4/2/4, 4/2/5, 4/2/5, 4/2/5, 4/2/4, 3/2/4, 3/2/3, 3/2/3, 2/2/2, 2/2/2, 1/2/1, 1/2/1, 1/1/1, 1/1/0';
    m.zones.unshift({ id: 'tete', nom: 'Tête', defaut: '#PR-ex15', defautNom: 'bleu 3', repere: '#d46a9b', categorie: 'rocaille' });
    g.zonesRangs = lireRangsPoisson(g.patron).map((_, i) => i < 4 ? { t: 'tete' } : null); g.options = { ...g.options, perlesTige: 8 };
    regenerer(g, { zones: { dos: 'dos', ligne: 'queue', ventre: 'ventre', bouche: 'bouche', oeil: 'yeux', pupille: 'pupille', tige: 'queue' }, peintes: new Map() }); return m;
  }
  /* vierge : un petit poisson (ou une petite arête) tout blanc, à construire perle par perle */
  const vierge = (f, patron) => () => { const m = f(), g = groupePoisson(m), Z = lireZones(g).zones; g.patron = patron; delete g.zonesRangs; regenerer(g, { zones: Z, peintes: new Map() });
    const blanc = A.catalogue().find(c => /blanc/i.test(c.nom || '') && /rocaille/i.test(c.categorie || '')); m.zones.forEach(z => { if (z.groupe || z.id === 'bouche' || !blanc) return; z.defaut = blanc.ref; z.defautNom = blanc.nom; }); return m; };
  const DEPARTS = { 'vierge-poisson': [vierge(modeleDemo, '1/0/1, 2/0/2, 2/(yeux)/2, 2/1/2, 2/1/2, 2/1/2, 1/1/1, 1/1/1, 1/1/0'), 'Nouveau poisson'], 'vierge-arete': [vierge(modeleAreteDemo, '1/0/1, 2/0/2, 2/(yeux)/2, 1/0/1'), 'Nouvelle arête'], grand: [modeleGrand, 'Grand poisson'], poisson: [modeleDemo, 'Nouveau poisson'], arete: [modeleAreteDemo, 'Nouvelle arête'] };
  return {
    rendre, aller,
    /* une perle touchée sur la 3D : la même règle que sur le patron, sans reconstruire à chaque perle */
    peindrePerle(g, b) { if (pinceau === null || b.s === 'oeil' || b.s === 'pupille') return false; if (g !== G()) { const z = pinceau || null; if (b.z === z) return false; b.z = z; return 'couleur'; }
      memoG(); const cles = indexer(g.perles), c = cles[g.perles.indexOf(b)], z = pinceau || normaleDe(g, b); if (b.z === z && !b.k) return false;
      (deuxCotes ? [c, miroirCle(c)] : [c]).forEach(k => { const x = g.perles[cles.indexOf(k)]; if (x) { x.z = z; delete x.k; } }); return 'couleur'; },
    perlesPeintes() { memoDe = null; memoG(); rendre(); },
    modeleChange() { memoDe = null; if (pinceau && !A.modele().zones.some(z => z.id === pinceau)) { pinceau = null; A.peindre?.(false); } choisi = 0; faceR = coteP = 'droite'; cote = 'deux'; deuxCotes = true; changeF = false; chercheF = ''; zoneOuverte = null; rendre(); },
    nouveau(base) { const [f, nom] = DEPARTS[base] || DEPARTS.poisson; this.copier(f(), nom); },
    copier(source, nom) { const n = nom || 'Copie de ' + (source.nom || 'modèle'); A.changerModele(resoudreDefauts(nouveauDepuis(source, n, A.slugLibre(n)), A.catalogue(), A.fermoirs()), { nouveau: true }); A.simple(); aller(1); },
  };
}
