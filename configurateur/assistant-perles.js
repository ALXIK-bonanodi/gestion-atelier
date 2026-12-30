/* Mode simple de l'éditeur de modèles en perles : 3 étapes (Forme · Couleurs · Enregistrer).
   La forme se règle sur le patron, rang par rang (dos / milieu / ventre), comme sur le schéma papier du petit poisson.
   Le mode avancé (groupes, zones, peinture perle par perle) reste disponible et travaille sur le même modèle. */
import { genPoisson, genArete, zonerPoisson, lireRangsPoisson, ecrireRangsPoisson, couleursProposees, resoudreDefauts, modeleDemo, modeleAreteDemo } from './bead-core.js?v=1f21449a';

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
  let plusRang = false, faceR = 'droite';                          // face réglée quand un rang n'est pas en miroir
  const face = r => r.b && faceR === 'droite' ? r.b : r, copieR = r => ({ ...r, ...(r.b ? { b: { ...r.b } } : {}), z: r.z ? JSON.parse(JSON.stringify(r.z)) : null });
  const faces = r => r.b ? [r, r.b] : [r], videZ = z => z && Object.keys(z).length ? z : null;
  const zFace = (g, i, R) => { const x = g.zonesRangs?.[i]; return R[i]?.b && faceR === 'droite' && x?.b ? x.b : x; };
  const poserSur = (r, f) => { if (r.b && !r.z?.b) r.z = { ...(r.z || {}), b: { ...(r.z || {}) } };      // chaque face garde ses zones
    if (r.b && faceR === 'droite') r.z.b = f({ ...r.z.b }); else { const { b, ...z } = r.z || {}; r.z = videZ({ ...f(z), ...(b ? { b } : {}) }); } };
  const BASE = ['dos', 'ventre', 'queue', 'arete', 'yeux', 'pupille', 'bouche'];
  let partieZ = 't', nouvelleZ = false, finZ = null, pinceau = null, deuxCotes = true, coteP = 'gauche', nouvelleP = false;
  /* ---------- zones perle par perle : une zone peut être faite de perles éparpillées (taches), ou de n'importe quel bout de rang ---------- */
  const normaleDe = (g, b) => zoneDuRang(g, b) ?? memo.zones[partie(b)] ?? null;
  const autreCote = l => l === 'gauche' ? 'droite' : l === 'droite' ? 'gauche' : l;
  function peindreCles(cles, z) { changer(g => { const idx = indexer(g.perles); cles.forEach(c => { const b = g.perles[idx.indexOf(c)]; if (!b) return; if (z === null || normaleDe(g, b) === z) memo.peintes.delete(c); else memo.peintes.set(c, { z }); }); }); }
  const miroirCle = c => { const p = c.split('|'); p[1] = autreCote(p[1]); return p.join('|'); };
  function toucherPerles(cles) { if (pinceau === null) return A.toast('Choisis d\'abord une zone'); const g = G(), idx = indexer(g.perles), z = pinceau || null, deja = z && cles.every(c => g.perles[idx.indexOf(c)]?.z === z);
    peindreCles(deuxCotes ? [...new Set([...cles, ...cles.map(miroirCle)])] : cles, deja ? null : z); }
  function parRang(g) { const idx = indexer(g.perles), R = {}; g.perles.forEach((b, i) => { if (b.l === coteP) (R[b.r] ||= []).push({ b, c: idx[i] }); }); Object.values(R).forEach(l => l.sort((x, y) => x.b.c - y.b.c)); return R; }
  function vuePinceau(g) {
    memoG(); const Zs = A.modele().zones.filter(z => !z.groupe && z.id !== 'bouche'), R = parRang(g), cpt = {}; for (const v of memo.peintes.values()) if (v.z) cpt[v.z] = (cpt[v.z] || 0) + 1;
    return `<section class="f-pin"><h2>Zones perle par perle<span class="aide">Choisis une zone, puis touche ses perles : à la suite ou éparpillées. Retouche une perle pour l'enlever. Tu peux aussi toucher le poisson en 3D.</span></h2>
      <div class="f-choixz" role="group" aria-label="Zone à poser">${Zs.map(z => `<button type="button" data-pin="${esc(z.id)}" aria-pressed="${pinceau === z.id}"><i style="background:${hex(z.id)}"></i>${esc(z.nom)}</button>`).join('')}<button type="button" data-pin="" aria-pressed="${pinceau === ''}">Couleur normale</button><button type="button" data-f="np">＋ Nouvelle zone</button>${pinceau !== null ? '<button type="button" data-f="pinfin">Terminé</button>' : ''}</div>
      ${nouvelleP ? '<div class="ligne f-nz"><input type="text" id="fZonePin" placeholder="Nom, ex. Taches" aria-label="Nom de la nouvelle zone"><button type="button" class="btn prim" data-f="npok">Créer</button></div>' : ''}
      <div class="f-perles ${pinceau === null ? 'repos' : ''}">${Object.keys(R).map(Number).sort((a, b) => b - a).map(k => `<div class="f-pr"><span>${R[k].map(({ b, c }) => b.s === 'oeil' || b.s === 'pupille' ? '<i class="oeil"></i>' : `<button type="button" data-perle="${esc(c)}" class="${memo.peintes.has(c) ? 'p' : ''}" style="background:${b.k ? '#999' : hex(b.z)}" aria-label="Rang ${k}, perle ${b.c + 1} : ${esc(b.z ? nomZone(b.z) : 'sans zone')}"></button>`).join('')}</span><button type="button" class="f-pt" data-rangp="${k}" aria-label="Tout le rang ${k}">${k}</button></div>`).join('')}</div>
      <p class="note">Touche le numéro d'un rang pour le poser en entier.</p>
      <label class="f-case"><input type="checkbox" data-deux ${deuxCotes ? 'checked' : ''}> Même chose des deux côtés du poisson</label>
      ${deuxCotes ? '' : `<label>Côté affiché<select data-cotep><option value="gauche" ${coteP === 'gauche' ? 'selected' : ''}>Gauche</option><option value="droite" ${coteP === 'droite' ? 'selected' : ''}>Droit</option></select></label>`}
      ${Object.keys(cpt).length ? `<div class="liste">${Object.entries(cpt).map(([z, n]) => `<div class="f-zl"><i style="background:${hex(z)}"></i><span><b>${esc(nomZone(z))}</b><small>${n} perle${n > 1 ? 's' : ''} posée${n > 1 ? 's' : ''} une par une</small></span><button type="button" class="btn danger" data-effp="${esc(z)}">Retirer</button></div>`).join('')}</div>` : ''}</section>`;
  }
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

  function schema() {
    const R0 = rangs(), R = R0.map(r => ({ ...face(r), diff: !!r.b })), Z = memoG().zones, g = G(), zr = (i, k) => { const x = zFace(g, i, R0); return x ? x.t || x[k] : null; }, o = g.options || {}, p = z => `<i style="background:${hex(z)}"></i>`;
    const col = (r, i) => `<button type="button" class="f-col ${i === choisi ? 'on' : ''}" data-rang="${i}" aria-label="Rang ${i + 2}${r.diff ? ', faces différentes' : ''} : dos ${r.d}, ${r.oeil ? 'œil' : 'milieu ' + r.m}, ventre ${r.v}">
      ${zr(i, 't') && zFace(g, i, R0)?.t && !r.oeil ? `<span class="h"></span><span class="m">${p(zr(i, 't')).repeat(total(r))}</span><span class="b"></span><small>${i + 2}${r.diff ? '≠' : ''}</small></button>` : `<span class="h">${p(zr(i, 'd') || Z.dos).repeat(r.d)}</span><span class="m">${r.oeil ? '<i class="oeil"></i>' : p(zr(i, 'm') || (Z.ligne ?? Z.dos)).repeat(r.m)}</span><span class="b">${p(zr(i, 'v') || Z.ventre).repeat(r.v)}</span><small>${i + 2}${r.diff ? '≠' : ''}</small></button>`}`;
    const bouche = `<span class="f-col fixe"><span class="h"></span><span class="m">${p(Z.bouche).repeat(o.bouche || 0)}</span><span class="b"></span><small>bouche</small></span>`;
    return `<div class="f-schema" role="group" aria-label="Patron du poisson, dans le même sens que la vue 3D">${R0.some(x => x.b) && faceR === 'gauche' ? bouche + R.map(col).join('') : R.map(col).reverse().join('') + bouche}</div>`;
  }
  function vueForme() {
    const g = G();
    if (!g) return `<section><h2>Forme</h2><p class="f-info">Ce modèle n'est pas un poisson tissé : sa forme se règle dans le mode avancé. Tu peux changer ses couleurs et l'enregistrer ici.</p>
      <button class="btn" type="button" data-f="avance">⚙ Ouvrir le mode avancé</button></section>`;
    const R = rangs(), o = g.options || {}; choisi = borne(choisi, 0, R.length - 1); const r0 = R[choisi], r = face(r0), arete = g.technique === 'arete', zc = zFace(g, choisi, R), entier = !!zc?.t, zonesR = A.modele().zones.filter(z => !z.groupe && z.id !== 'bouche' && z.id !== 'arete'), zrs = listeZR(g), zonesT = A.modele().zones.filter(z => !z.groupe && z.id !== 'bouche');
    if (finZ != null && (finZ < choisi || finZ >= R.length)) finZ = null;
    const memes = `<label class="f-case"><input type="checkbox" data-memes ${r0.b ? '' : 'checked'}> Les deux faces du poisson sont pareilles sur ce rang</label>`;
    return `<section><h2>Taille</h2><div class="f-duo">${pas('long', R.length + 1, arete ? 'Rangs de la tête' : 'Longueur (rangs)', { min: 3, max: 40 })}${pas('haut', Math.max(...R.flatMap(faces).map(total)), 'Hauteur (perles)', { min: 2, max: 14 })}</div></section>
      <section><h2>Patron<span class="aide">Touche un rang, puis change ses perles. Même sens que la 3D : bouche ${R.some(x => x.b) && faceR === 'gauche' ? 'à gauche' : 'à droite'}.${R.some(x => x.b) ? ' « ≠ » : les deux faces de ce rang sont différentes.' : ''}</span></h2>${R.some(x => x.b) ? `<div class="f-face" role="group" aria-label="Face du poisson">${[['gauche', 'Face gauche'], ['droite', 'Face droite']].map(([v, l]) => `<button type="button" class="btn" data-face="${v}" aria-pressed="${faceR === v}">${l}</button>`).join('')}</div>` : ''}${schema()}
        <div class="f-rang"><div class="f-rang-t"><b>Rang ${choisi + 2}</b><span><button type="button" class="btn" data-f="dup">⧉ Doubler</button> <button type="button" class="btn danger" data-f="ret" ${R.length < 3 ? 'disabled' : ''}>Retirer</button></span></div>
          ${r0.b ? `<p class="note">Tu règles la <b>face ${faceR}</b> : ses perles, son œil et ses couleurs. L'autre face ne bouge pas. <button type="button" class="btn" data-f="autreface">Régler la face ${faceR === 'gauche' ? 'droite' : 'gauche'}</button></p>` : ''}
          ${entier ? (r.oeil ? pas('d', r.d, 'Au-dessus de l\'œil', { max: 14 }) + pas('v', r.v, 'En dessous de l\'œil', { max: 14 }) : pas('tout', total(r), 'Perles du rang', { min: r0.b ? 0 : 1, max: 28 }))
            : pas('d', r.d, 'Dos', { max: 10 }) + (r.oeil ? '' : pas('m', r.m, 'Milieu', { max: 10 })) + pas('v', r.v, 'Ventre', { max: 10 })}
          <label class="f-case"><input type="checkbox" data-oeilr ${r.oeil ? 'checked' : ''}> 👁 L'œil est sur ce rang</label>
          <details class="f-plus" data-detail="rang" ${plusRang ? 'open' : ''}><summary>Couleur de ce rang, faces différentes</summary>
          ${memes}
          <div class="f-zr"><label>Partie colorée<select data-zpartie>${[['t', 'Rang entier'], ['d', 'Dos'], ['m', 'Milieu'], ['v', 'Ventre']].map(([v, l]) => `<option value="${v}" ${partieZ === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label>Zone de couleur<select data-zrang><option value="">Normale (dos, milieu, ventre)</option>${zonesR.map(z => `<option value="${esc(z.id)}" ${!nouvelleZ && zc?.[partieZ] === z.id ? 'selected' : ''}>${esc(z.nom)}</option>`).join('')}<option value="+" ${nouvelleZ ? 'selected' : ''}>＋ Nouvelle zone…</option></select></label>
            <label>Jusqu'au rang<select data-zfin>${R.map((_, i) => i < choisi ? '' : `<option value="${i}" ${i === (finZ ?? choisi) ? 'selected' : ''}>${i + 2}</option>`).join('')}</select></label></div>
          ${nouvelleZ ? `<div class="ligne f-nz"><input type="text" id="fNouvelleZone" placeholder="Nom, ex. Tête, Nageoire" aria-label="Nom de la nouvelle zone"><button type="button" class="btn prim" data-f="nz">Créer</button></div>` : ''}</details></div></section>
      ${vuePinceau(g)}
      ${zrs.length ? `<section><h2>Zones ajoutées sur le patron</h2><div class="liste">${zrs.map((x, i) => `<div class="f-zl"><i style="background:${hex(x.z)}"></i><span><b>${esc(nomZone(x.z))}</b><small>${{ t: 'rang entier', d: 'dos', m: 'milieu', v: 'ventre' }[x.p]}${x.f ? ' · face ' + x.f : ''} · ${x.a === x.b ? 'rang ' + (x.a + 2) : 'rangs ' + (x.a + 2) + ' à ' + (x.b + 2)}</small></span><button type="button" class="btn danger" data-ozr="${i}">Retirer</button></div>`).join('')}</div><p class="note">Le nom de chaque zone se change à l'étape Couleurs : c'est le titre que voit la cliente.</p></section>` : ''}
      ${arete ? `<section><h2>Arêtes<span class="aide">Nombre de perles de chaque côté.</span></h2>${(o.aretes || []).map((n, i) => pas('ar' + i, n, 'Arête ' + (i + 1), { min: 1, max: 8 })).join('')}
        <div class="ligne" style="margin-top:8px"><button type="button" class="btn" data-f="ar+">＋ Une arête</button><button type="button" class="btn" data-f="ar-" ${(o.aretes || []).length < 2 ? 'disabled' : ''}>Retirer la dernière</button></div></section>` : ''}
      <section><h2>Queue</h2>${pas('tiges', o.tiges ?? 2, 'Branches', { max: 5 })}${pas('perlesTige', o.perlesTige ?? 5, 'Perles par branche', { min: 1, max: 20 })}
        <label>Zone de couleur des branches<select data-ztige>${zonesT.map(z => `<option value="${esc(z.id)}" ${memoG().zones.tige === z.id ? 'selected' : ''}>${esc(z.nom)}</option>`).join('')}</select></label>
        <label class="f-curseur">Ouverture<input type="range" min="5" max="70" step="5" value="${o.angleTige ?? 30}" data-angle></label></section>
      <section><h2>Yeux et bouche</h2><label>Perle plate de l'œil<select data-oeil-t>${[['plate-4', 'Petite (4 mm)'], ['plate-6', 'Moyenne (6 mm)'], ['plate-8', 'Grande (8 mm)'], ['', 'Sans perle plate']].map(([v, l]) => `<option value="${v}" ${(o.typeOeil || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${R.some(x => x.oeil || x.b?.oeil) ? '' : '<p class="f-info">Aucun rang ne porte d\'œil : touche un rang de la tête, puis Milieu › œil.</p>'}
        ${pas('bouche', o.bouche ?? 2, 'Perles de bouche', { min: 1, max: 6 })}</section>`;
  }
  function vueCouleurs() {
    const m = A.modele(), cpt = {}; m.groupes.forEach(g => g.perles?.forEach(b => { if (b.z && !b.k) cpt[b.z] = (cpt[b.z] || 0) + 1; }));
    return `<section><h2>Couleurs de départ<span class="aide">Ce que la cliente voit en arrivant. Elle pourra ensuite choisir parmi toutes tes perles, sauf si tu bloques la partie. Le nom de chaque zone est le titre qu'elle voit, dans le même ordre.</span></h2>
      <div class="liste">${m.zones.map((z, i) => { const l = couleursProposees(z, A.catalogue()), c = A.catalogue().find(x => x.ref === z.defaut), ouvert = zoneOuverte === z.id;
        return `<div class="zone-carte ${ouvert ? 'actif' : ''}" data-zf="${esc(z.id)}"><button type="button" class="f-zone" data-ouvrir aria-expanded="${ouvert}"><i class="perle-ech" style="background:${c ? A.fond(c) : '#cfc3d3'}"></i><span><b>${esc(z.groupe ? z.groupe + ' · ' + (z.libelle || z.nom) : z.nom)}</b><small>${esc(c?.nom || 'à choisir')}${cpt[z.id] ? ' · ' + cpt[z.id] + ' perles' : ''}</small></span><em>${ouvert ? '▾' : '▸'}</em></button>
          <div class="f-nom"><input type="text" ${z.groupe ? 'data-nomz value="' + esc(z.libelle || z.nom) + '"' : 'data-nomz value="' + esc(z.nom) + '"'} aria-label="Nom montré à la cliente"><button type="button" class="btn" data-monter ${i ? '' : 'disabled'} aria-label="Monter ${esc(z.nom)}">↑</button><button type="button" class="btn" data-descendre ${i < m.zones.length - 1 ? '' : 'disabled'} aria-label="Descendre ${esc(z.nom)}">↓</button></div>
          ${ouvert ? `<div class="f-past">${l.map(x => `<button type="button" data-ref="${esc(x.ref)}" class="${x.ref === z.defaut ? 'on' : ''}" title="${esc(x.nom)}" aria-label="${esc(x.nom)}" style="background:${A.fond(x)}"></button>`).join('') || '<span class="note">Aucune perle dans cette catégorie.</span>'}</div>
          ${z.groupe ? `<label>Titre du groupe<input type="text" data-titre value="${esc(z.groupe)}"></label>` : ''}
          <label class="f-case"><input type="checkbox" data-libre ${z.client === false ? '' : 'checked'}> La cliente peut changer cette couleur</label>${BASE.includes(z.id) ? '' : `<button type="button" class="btn danger" data-supz>Supprimer cette zone</button>`}` : ''}</div>`; }).join('') || '<p class="note">Ce modèle n\'a pas encore de partie colorable (mode avancé › Zones).</p>'}</div>
      <p class="note">Pour retirer une perle d'une partie précise : menu « Couleurs par partie » de l'app.</p></section>`;
  }
  function vueSave() {
    const m = A.modele(), n = m.groupes.reduce((s, g) => s + (g.perles?.length || 0), 0), oeil = G() ? rangs().some(r => r.oeil || r.b?.oeil) : true;
    return `<section><h2>Enregistrer</h2><div class="pile">
        <label>Nom du modèle<input type="text" id="fNom" value="${esc(m.nom || '')}"></label>
        <label>Prix si aucune fiche n'est reliée (€)<input type="number" id="fPrix" min="0" step="0.5" value="${m.prix ?? ''}"></label></div>
        <ul class="f-recap"><li>${n} perles</li><li>${m.zones.filter(z => z.client !== false).length} parties au choix de la cliente</li>${oeil ? '' : '<li class="att">⚠ aucun œil sur le patron</li>'}</ul>
        ${A.session() ? `<div class="ligne"><button class="btn" type="button" data-f="brouillon">💾 Garder en brouillon</button><button class="btn prim" type="button" data-f="publier">🚀 Mettre en ligne</button></div>
          <p class="note"><b>Brouillon</b> : toi seule le vois. <b>En ligne</b> : il apparaît dans le configurateur. Ensuite, relie sa fiche produit dans « Vue d'ensemble ».</p>`
        : `<p class="f-info">Tu n'es pas connectée : le modèle est gardé sur cet appareil.</p><button class="btn prim" type="button" data-f="connexion">Se connecter</button>`}</section>`;
  }
  function rendre() {
    const y = hote.parentElement.scrollTop, x = hote.querySelector('.f-schema')?.scrollLeft || 0, xp = hote.querySelector('.f-perles')?.scrollLeft;
    hote.innerHTML = (etape === 1 ? vueForme() : etape === 2 ? vueCouleurs() : vueSave())
      + `<div class="f-nav">${etape > 1 ? `<button class="btn" type="button" data-etape="${etape - 1}">‹ Retour</button>` : '<span></span>'}${etape < 3 ? `<button class="btn prim" type="button" data-etape="${etape + 1}">${etape === 1 ? 'Couleurs' : 'Enregistrer'} ›</button>` : ''}</div>`;
    if (etape === 1) plier();
    hote.parentElement.scrollTop = y; const s = hote.querySelector('.f-schema'); if (s) s.scrollLeft = x || s.scrollWidth; const q = hote.querySelector('.f-perles'); if (q) q.scrollLeft = xp ?? q.scrollWidth;
  }
  /* étape Forme : chaque réglage est un volet, un seul ouvert ; le titre rappelle sa valeur */
  let volet = 'Patron';
  function plier() { const g = G(); if (!g) return; const o = g.options || {}, R = rangs(), oeil = R.findIndex(x => x.oeil || x.b?.oeil), info = { Taille: (R.length + 1) + ' rangs', Patron: 'rang ' + (choisi + 2), 'Zones perle par perle': memoG().peintes.size ? memo.peintes.size + ' perles' : 'aucune', Queue: (o.tiges ?? 2) + ' × ' + (o.perlesTige ?? 5), 'Yeux et bouche': oeil < 0 ? 'sans œil' : 'œil au rang ' + (oeil + 2), Arêtes: (o.aretes || []).join(' · ') };
    hote.querySelectorAll(':scope > section').forEach(sec => { const h = sec.querySelector('h2'), nom = h.firstChild.textContent.trim(), ouv = volet === nom, corps = document.createElement('div'); corps.className = 'f-corps'; const aide = h.querySelector('.aide'); if (aide) { corps.append(aide); aide.classList.add('f-aide'); }
      while (h.nextSibling) corps.append(h.nextSibling); corps.hidden = !ouv; h.innerHTML = `<button type="button" class="f-volet" data-volet="${esc(nom)}" aria-expanded="${ouv}"><span>${esc(nom)}</span><small>${esc(info[nom] || '')}</small><i aria-hidden="true">${ouv ? '▾' : '▸'}</i></button>`; sec.classList.add('f-pli'); sec.append(corps); });
  }
  function aller(n) { if (pinceau !== null) { pinceau = null; A.peindre?.(false); } etape = borne(+n || 1, 1, 3); document.querySelectorAll('[data-etape-f]').forEach(b => b.setAttribute('aria-selected', +b.dataset.etapeF === etape)); rendre(); hote.parentElement.scrollTop = 0; }

  hote.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.volet) { volet = volet === d.volet ? null : d.volet; if (volet !== 'Zones perle par perle' && pinceau !== null) { pinceau = null; A.peindre?.(false); } return rendre(); }
    if (d.etape) return aller(d.etape);
    if (d.rang) { choisi = +d.rang; nouvelleZ = false; finZ = null; return rendre(); }
    if (d.ozr) { const x = listeZR(G())[+d.ozr]; return majRangs(R => { for (let i = x.a; i <= x.b; i++) { const z = { ...R[i].z }; if (x.f === 'droite') { z.b = { ...z.b }; delete z.b[x.p]; } else delete z[x.p]; R[i].z = videZ(z); } }); }
    const voirFace = f => { faceR = coteP = f; A.voirFace?.(f); rendre(); };
    if (d.face) return voirFace(d.face);
    if (d.f === 'autreface') return voirFace(faceR === 'gauche' ? 'droite' : 'gauche');
    if (d.perle) return toucherPerles([d.perle]);
    if (d.rangp) return toucherPerles((parRang(G())[d.rangp] || []).filter(x => x.b.s !== 'oeil' && x.b.s !== 'pupille').map(x => x.c));
    if ('pin' in d) return choisirPinceau(pinceau === d.pin ? null : d.pin);
    if (d.f === 'pinfin') return choisirPinceau(null);
    if (d.f === 'np') { nouvelleP = !nouvelleP; rendre(); return $('#fZonePin')?.focus(); }
    if (d.f === 'npok') return validerPinceau();
    if (d.effp) { memoG(); return changer(() => { for (const [k, v] of memo.peintes) if (v.z === d.effp) memo.peintes.delete(k); }); }
    if (d.f === 'nz') return validerNouvelle();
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
    if ('ouvrir' in d) { zoneOuverte = zoneOuverte === z.id ? null : z.id; return rendre(); }
    if ('monter' in d || 'descendre' in d) { const Zs = A.modele().zones, i = Zs.indexOf(z), j = i + ('monter' in d ? -1 : 1); if (!Zs[j]) return; A.memoriser(); [Zs[i], Zs[j]] = [Zs[j], Zs[i]]; A.enregistrer(); return rendre(); }
    if ('supz' in d) { if (!confirm(`Supprimer la zone « ${z.nom} » ? Ses perles reprennent la couleur normale de leur partie.`)) return; const id = z.id, g = G();
      memoG(); A.memoriser(); if (g) { for (const p of Object.keys(memo.zones)) if (memo.zones[p] === id) memo.zones[p] = NATURELLES[p] || 'queue'; for (const [k, v] of memo.peintes) if (v.z === id) memo.peintes.delete(k); const net = x => Object.fromEntries(Object.entries(x || {}).filter(([, v]) => v !== id).map(([k, v]) => [k, k === 'b' ? net(v) : v])); g.zonesRangs = (g.zonesRangs || []).map(x => videZ(net(x))); if (!g.zonesRangs.some(Boolean)) delete g.zonesRangs; regenerer(g, memo); }
      A.modele().zones = A.modele().zones.filter(y => y.id !== id); A.modele().groupes.forEach(y => y.perles?.forEach(b => { if (b.z === id) b.z = null; })); zoneOuverte = null; A.enregistrer({ geometrie: true }); return rendre(); }
    if (d.ref) { A.memoriser(); z.defaut = d.ref; delete z.defautNom; A.enregistrer(); rendre(); }
  });
  /* la zone choisie s'applique du rang touché au rang « jusqu'au » ; un rang entier remplace les réglages par partie, et inversement */
  function poserZone(id) { const a = choisi, b = finZ ?? choisi, p = partieZ; nouvelleZ = false;
    majRangs(R => { for (let i = a; i <= b; i++) { poserSur(R[i], x => { const z = p === 't' ? {} : x; if (p !== 't') delete z.t; if (id) z[p] = id; else delete z[p]; return z; });
      const f = face(R[i]); if (p === 't' && id && !f.oeil && f.m) { const n = total(f); f.m = 0; f.d = Math.ceil(n / 2); f.v = n - f.d; } } }); }
  function validerNouvelle() { const n = $('#fNouvelleZone')?.value.trim(); if (!n) return A.toast('Donne un nom à la zone'); A.memoriser(); poserZone(creerZone(n)); A.toast(`Zone « ${n} » créée : règle sa couleur à l'étape Couleurs`); }
  function validerPinceau() { const n = $('#fZonePin')?.value.trim(); if (!n) return A.toast('Donne un nom à la zone'); A.memoriser(); const id = creerZone(n); A.enregistrer(); choisirPinceau(id); A.toast(`Zone « ${n} » créée : touche ses perles`); }
  hote.addEventListener('toggle', e => { if (e.target.dataset?.detail === 'rang') plusRang = e.target.open; }, true);
  hote.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'fZonePin') { e.preventDefault(); return validerPinceau(); } if (e.key === 'Enter' && e.target.id === 'fNouvelleZone') { e.preventDefault(); validerNouvelle(); } });
  hote.addEventListener('change', e => { const t = e.target, z = A.modele().zones.find(x => x.id === t.closest('[data-zf]')?.dataset.zf);
    if ('oeilr' in t.dataset) return majRangs(R => { const r = face(R[choisi]); r.oeil = t.checked; r.m = t.checked ? 1 : 0; if (!faces(R[choisi]).some(total)) r.d = 1; });
    if ('memes' in t.dataset) { if (!t.checked) { deuxCotes = false; coteP = faceR; }      // les couleurs aussi peuvent changer d'une face à l'autre
      return majRangs(R => { const r = R[choisi]; if (!t.checked) { const { z, b, ...f } = r; r.b = { ...f }; } else { const g = face(r), z = faceR === 'droite' ? r.z?.b : r.z; const { b: _, ...z1 } = z || {}; Object.assign(r, { d: g.d, m: g.m, v: g.v, oeil: g.oeil }); if (!total(r)) r.d = 1; delete r.b; r.z = videZ(z1); } }); }
    if ('deux' in t.dataset) { deuxCotes = t.checked; if (deuxCotes) coteP = 'gauche'; return rendre(); }
    if ('cotep' in t.dataset) { coteP = t.value; return rendre(); }
    if ('zpartie' in t.dataset) { partieZ = t.value; return rendre(); }
    if ('zfin' in t.dataset) { finZ = +t.value; const id = zFace(G(), choisi, rangs())?.[partieZ]; return id && !nouvelleZ ? poserZone(id) : rendre(); }
    if ('zrang' in t.dataset) { if (t.value === '+') { nouvelleZ = true; rendre(); return $('#fNouvelleZone')?.focus(); } return poserZone(t.value); }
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
  const DEPARTS = { grand: [modeleGrand, 'Grand poisson'], poisson: [modeleDemo, 'Nouveau poisson'], arete: [modeleAreteDemo, 'Nouvelle arête'] };
  return {
    rendre, aller,
    /* une perle touchée sur la 3D : la même règle que sur le patron, sans reconstruire à chaque perle */
    peindrePerle(g, b) { if (pinceau === null || b.s === 'oeil' || b.s === 'pupille') return false; if (g !== G()) { const z = pinceau || null; if (b.z === z) return false; b.z = z; return 'couleur'; }
      memoG(); const cles = indexer(g.perles), c = cles[g.perles.indexOf(b)], z = pinceau || normaleDe(g, b); if (b.z === z && !b.k) return false;
      (deuxCotes ? [c, miroirCle(c)] : [c]).forEach(k => { const x = g.perles[cles.indexOf(k)]; if (x) { x.z = z; delete x.k; } }); return 'couleur'; },
    perlesPeintes() { memoDe = null; memoG(); rendre(); },
    modeleChange() { memoDe = null; if (pinceau && !A.modele().zones.some(z => z.id === pinceau)) { pinceau = null; A.peindre?.(false); } choisi = 0; faceR = 'droite'; nouvelleZ = false; finZ = null; zoneOuverte = null; rendre(); },
    nouveau(base) { const [f, nom] = DEPARTS[base] || DEPARTS.poisson; this.copier(f(), nom); },
    copier(source, nom) { const n = nom || 'Copie de ' + (source.nom || 'modèle'); A.changerModele(resoudreDefauts(nouveauDepuis(source, n, A.slugLibre(n)), A.catalogue(), A.fermoirs()), { nouveau: true }); A.simple(); aller(1); },
  };
}
