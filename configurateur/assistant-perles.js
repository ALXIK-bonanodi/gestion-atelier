/* Mode simple de l'éditeur de modèles en perles : 3 étapes (Forme · Couleurs · Enregistrer).
   La forme se règle sur le patron, rang par rang (dos / milieu / ventre), comme sur le schéma papier du petit poisson.
   Le mode avancé (groupes, zones, peinture perle par perle) reste disponible et travaille sur le même modèle. */
import { genPoisson, genArete, zonerPoisson, lireRangsPoisson, ecrireRangsPoisson, couleursProposees, resoudreDefauts, modeleDemo, modeleAreteDemo } from './bead-core.js?v=61b7d1a3';

const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const estForme = g => (g?.technique === 'poisson' || g?.technique === 'arete') && !!g.patron;
export const groupePoisson = m => m?.groupes?.find(estForme) || null;

/* partie d'une perle : ce qui décide de sa zone de couleur */
const partie = b => b.l === 'bouche' ? 'bouche' : /^tige/.test(b.l || '') ? 'tige' : b.s;
function indexer(perles) {                       // clé stable : rang, côté, partie, n° dans la partie
  const n = {};
  return perles.map(b => { const k = `${b.r}|${b.l || ''}|${partie(b)}`; n[k] = (n[k] || 0) + 1; return k + '|' + n[k]; });
}
/* zone de chaque partie (la plus fréquente) + perles peintes à la main (qui s'en écartent) */
export function lireZones(g) {
  const cpt = {}; g.perles.forEach(b => { const p = partie(b), z = b.z ?? ''; (cpt[p] ||= {})[z] = (cpt[p][z] || 0) + 1; });
  const zones = Object.fromEntries(Object.entries(cpt).map(([p, c]) => [p, Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] || null]));
  const cles = indexer(g.perles), peintes = new Map();
  g.perles.forEach((b, i) => { if ((b.z ?? null) !== zones[partie(b)] || b.k) peintes.set(cles[i], { z: b.z ?? null, k: b.k, kNom: b.kNom }); });
  return { zones, peintes };
}
/* reconstruit les perles du poisson d'après son patron et ses options, en gardant zones et perles peintes */
export function regenerer(g, memo) {
  const rangs = lireRangsPoisson(g.patron), arete = g.technique === 'arete';
  const perles = (arete ? genArete : genPoisson)({ type: g.type || 'rocaille-11', rangs, ...g.options });
  const Z = memo.zones, dos = Z.dos ?? Z.ligne ?? null;
  zonerPoisson(perles, { dos: Z.dos ?? null, ligne: Z.ligne ?? Z.tige ?? dos, ventre: Z.ventre ?? null, bouche: Z.bouche, yeux: Z.oeil || null, pupille: Z.pupille, arete: Z.arete });
  const cles = indexer(perles);
  perles.forEach((b, i) => { if (partie(b) === 'tige' && Z.tige !== undefined) b.z = Z.tige;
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
  const memoG = () => { const g = G(); if (memoDe !== g) { memo = lireZones(g); memoDe = g; } return memo; };
  const hex = id => { const z = A.modele().zones.find(x => x.id === id), c = z && A.catalogue().find(x => x.ref === z.defaut); return c ? A.fond(c) : '#cfc3d3'; };

  function changer(f) {                          // toute modification du patron passe par ici
    const g = G(); memoG(); A.memoriser(); f(g); regenerer(g, memo); A.enregistrer({ geometrie: true }); rendre();
  }
  const majRangs = f => changer(g => { const r = lireRangsPoisson(g.patron); f(r); g.patron = ecrireRangsPoisson(r); });
  const total = r => r.d + (r.oeil ? 1 : r.m) + r.v;
  const pas = (id, val, lib, { min = 0, max = 99 } = {}) => `<div class="f-pas"><span>${lib}</span><button type="button" data-a="${id}" data-s="-1" ${val <= min ? 'disabled' : ''} aria-label="${lib} : moins">−</button><b>${val}</b><button type="button" data-a="${id}" data-s="1" ${val >= max ? 'disabled' : ''} aria-label="${lib} : plus">+</button></div>`;

  function schema() {
    const R = rangs(), Z = memoG().zones, g = G(), o = g.options || {}, p = z => `<i style="background:${hex(z)}"></i>`;
    const col = (r, i) => `<button type="button" class="f-col ${i === choisi ? 'on' : ''}" data-rang="${i}" aria-label="Rang ${i + 2} : dos ${r.d}, ${r.oeil ? 'œil' : 'milieu ' + r.m}, ventre ${r.v}">
      <span class="h">${p(Z.dos).repeat(r.d)}</span><span class="m">${r.oeil ? '<i class="oeil"></i>' : p(Z.ligne ?? Z.dos).repeat(r.m)}</span><span class="b">${p(Z.ventre).repeat(r.v)}</span><small>${i + 2}</small></button>`;
    const bouche = `<span class="f-col fixe"><span class="h"></span><span class="m">${p(Z.bouche).repeat(o.bouche || 0)}</span><span class="b"></span><small>bouche</small></span>`;
    return `<div class="f-schema" role="group" aria-label="Patron du poisson : la bouche à droite, la queue à gauche, comme sur la vue 3D">${R.map(col).reverse().join('')}${bouche}</div>`;
  }
  function vueForme() {
    const g = G();
    if (!g) return `<section><h2>Forme</h2><p class="f-info">Ce modèle n'est pas un poisson tissé : sa forme se règle dans le mode avancé. Tu peux changer ses couleurs et l'enregistrer ici.</p>
      <button class="btn" type="button" data-f="avance">⚙ Ouvrir le mode avancé</button></section>`;
    const R = rangs(), o = g.options || {}; choisi = borne(choisi, 0, R.length - 1); const r = R[choisi], arete = g.technique === 'arete';
    return `<section><h2>Taille</h2><div class="f-duo">${pas('long', R.length + 1, arete ? 'Rangs de la tête' : 'Longueur (rangs)', { min: 3, max: 40 })}${pas('haut', Math.max(...R.map(total)), 'Hauteur (perles)', { min: 2, max: 14 })}</div></section>
      <section><h2>Patron<span class="aide">Touche un rang, puis change ses perles. Même sens que la 3D : bouche à droite.</span></h2>${schema()}
        <div class="f-rang"><div class="f-rang-t"><b>Rang ${choisi + 2}</b><span><button type="button" class="btn" data-f="dup">⧉ Doubler</button> <button type="button" class="btn danger" data-f="ret" ${R.length < 3 ? 'disabled' : ''}>Retirer</button></span></div>
          ${pas('d', r.d, 'Dos', { max: 10 })}
          <div class="f-pas f-mil"><span>Milieu</span>${[['0', 'rien'], ['1', '1 perle'], ['y', '👁 œil']].map(([v, l]) => `<button type="button" class="t ${(r.oeil ? 'y' : String(r.m)) === v ? 'on' : ''}" data-mil="${v}">${l}</button>`).join('')}</div>
          ${pas('v', r.v, 'Ventre', { max: 10 })}</div></section>
      ${arete ? `<section><h2>Arêtes<span class="aide">Nombre de perles de chaque côté.</span></h2>${(o.aretes || []).map((n, i) => pas('ar' + i, n, 'Arête ' + (i + 1), { min: 1, max: 8 })).join('')}
        <div class="ligne" style="margin-top:8px"><button type="button" class="btn" data-f="ar+">＋ Une arête</button><button type="button" class="btn" data-f="ar-" ${(o.aretes || []).length < 2 ? 'disabled' : ''}>Retirer la dernière</button></div></section>` : ''}
      <section><h2>Queue</h2>${pas('tiges', o.tiges ?? 2, 'Branches', { max: 5 })}${pas('perlesTige', o.perlesTige ?? 5, 'Perles par branche', { min: 1, max: 20 })}
        <label class="f-curseur">Ouverture<input type="range" min="5" max="70" step="5" value="${o.angleTige ?? 30}" data-angle></label></section>
      <section><h2>Yeux et bouche</h2><label>Perle plate de l'œil<select data-oeil-t>${[['plate-4', 'Petite (4 mm)'], ['plate-6', 'Moyenne (6 mm)'], ['plate-8', 'Grande (8 mm)'], ['', 'Sans perle plate']].map(([v, l]) => `<option value="${v}" ${(o.typeOeil || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${R.some(x => x.oeil) ? '' : '<p class="f-info">Aucun rang ne porte d\'œil : touche un rang de la tête, puis Milieu › œil.</p>'}
        ${pas('bouche', o.bouche ?? 2, 'Perles de bouche', { min: 1, max: 6 })}</section>
      ${memoG().peintes.size ? `<p class="f-info">${memo.peintes.size} perle${memo.peintes.size > 1 ? 's ont' : ' a'} une couleur posée à la main : elle${memo.peintes.size > 1 ? 's restent' : ' reste'} à la même place si le rang existe toujours.</p>` : ''}`;
  }
  function vueCouleurs() {
    const m = A.modele(), cpt = {}; m.groupes.forEach(g => g.perles?.forEach(b => { if (b.z && !b.k) cpt[b.z] = (cpt[b.z] || 0) + 1; }));
    return `<section><h2>Couleurs de départ<span class="aide">Ce que la cliente voit en arrivant. Elle pourra ensuite choisir parmi toutes tes perles, sauf si tu bloques la partie.</span></h2>
      <div class="liste">${m.zones.map(z => { const l = couleursProposees(z, A.catalogue()), c = A.catalogue().find(x => x.ref === z.defaut), ouvert = zoneOuverte === z.id;
        return `<div class="zone-carte ${ouvert ? 'actif' : ''}" data-zf="${esc(z.id)}"><button type="button" class="f-zone" data-ouvrir aria-expanded="${ouvert}"><i class="perle-ech" style="background:${c ? A.fond(c) : '#cfc3d3'}"></i><span><b>${esc(z.nom)}</b><small>${esc(c?.nom || 'à choisir')}${cpt[z.id] ? ' · ' + cpt[z.id] + ' perles' : ''}</small></span><em>${ouvert ? '▾' : '▸'}</em></button>
          ${ouvert ? `<div class="f-past">${l.map(x => `<button type="button" data-ref="${esc(x.ref)}" class="${x.ref === z.defaut ? 'on' : ''}" title="${esc(x.nom)}" aria-label="${esc(x.nom)}" style="background:${A.fond(x)}"></button>`).join('') || '<span class="note">Aucune perle dans cette catégorie.</span>'}</div>
          <label>Nom de la partie<input type="text" data-nomz value="${esc(z.nom)}"></label>
          <label class="f-case"><input type="checkbox" data-libre ${z.client === false ? '' : 'checked'}> La cliente peut changer cette couleur</label>` : ''}</div>`; }).join('') || '<p class="note">Ce modèle n\'a pas encore de partie colorable (mode avancé › Zones).</p>'}</div>
      <p class="note">Pour retirer une perle d'une partie précise : menu « Couleurs par partie » de l'app.</p></section>`;
  }
  function vueSave() {
    const m = A.modele(), n = m.groupes.reduce((s, g) => s + (g.perles?.length || 0), 0), oeil = G() ? rangs().some(r => r.oeil) : true;
    return `<section><h2>Enregistrer</h2><div class="pile">
        <label>Nom du modèle<input type="text" id="fNom" value="${esc(m.nom || '')}"></label>
        <label>Prix si aucune fiche n'est reliée (€)<input type="number" id="fPrix" min="0" step="0.5" value="${m.prix ?? ''}"></label></div>
        <ul class="f-recap"><li>${n} perles</li><li>${m.zones.filter(z => z.client !== false).length} parties au choix de la cliente</li>${oeil ? '' : '<li class="att">⚠ aucun œil sur le patron</li>'}</ul>
        ${A.session() ? `<div class="ligne"><button class="btn" type="button" data-f="brouillon">💾 Garder en brouillon</button><button class="btn prim" type="button" data-f="publier">🚀 Mettre en ligne</button></div>
          <p class="note"><b>Brouillon</b> : toi seule le vois. <b>En ligne</b> : il apparaît dans le configurateur. Ensuite, relie sa fiche produit dans « Vue d'ensemble ».</p>`
        : `<p class="f-info">Tu n'es pas connectée : le modèle est gardé sur cet appareil.</p><button class="btn prim" type="button" data-f="connexion">Se connecter</button>`}</section>`;
  }
  function rendre() {
    const y = hote.parentElement.scrollTop, x = hote.querySelector('.f-schema')?.scrollLeft || 0;
    hote.innerHTML = (etape === 1 ? vueForme() : etape === 2 ? vueCouleurs() : vueSave())
      + `<div class="f-nav">${etape > 1 ? `<button class="btn" type="button" data-etape="${etape - 1}">‹ Retour</button>` : '<span></span>'}${etape < 3 ? `<button class="btn prim" type="button" data-etape="${etape + 1}">${etape === 1 ? 'Couleurs' : 'Enregistrer'} ›</button>` : ''}</div>`;
    hote.parentElement.scrollTop = y; const s = hote.querySelector('.f-schema'); if (s) s.scrollLeft = x || s.scrollWidth;
  }
  function aller(n) { etape = borne(+n || 1, 1, 3); document.querySelectorAll('[data-etape-f]').forEach(b => b.setAttribute('aria-selected', +b.dataset.etapeF === etape)); rendre(); hote.parentElement.scrollTop = 0; }

  hote.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.etape) return aller(d.etape);
    if (d.rang) { choisi = +d.rang; return rendre(); }
    if (d.mil) return majRangs(R => { const r = R[choisi]; r.oeil = d.mil === 'y'; r.m = r.oeil ? 1 : +d.mil; if (!r.d && !r.v && !r.m) r.d = 1; });
    if (d.a) { const s = +d.s, k = d.a;
      if (k === 'd' || k === 'v') return majRangs(R => { const r = R[choisi]; r[k] = borne(r[k] + s, 0, 10); if (!total(r)) r[k] = 1; });
      if (k === 'long') return majRangs(R => {                       // on allonge / raccourcit au milieu du corps, jamais la tête ni la pointe
        const i = borne(Math.round(R.length * .55), 1, R.length - 1); if (s > 0) R.splice(i, 0, { ...R[i], oeil: false, m: R[i].oeil ? 0 : R[i].m }); else { const j = R[i].oeil ? i + 1 : i; R.splice(j < R.length ? j : i, 1); } });
      if (k === 'haut') return majRangs(R => { const max = Math.max(...R.map(total)); R.forEach(r => { if (s > 0) { if (total(r) > 2 || max <= 2) r[r.d > r.v ? 'v' : 'd']++; } else if (total(r) > 2 || total(r) === max) { const c = r.d >= r.v ? 'd' : 'v'; if (r[c] > 0 && total(r) > 1) r[c]--; } }); });
      if (/^ar\d/.test(k)) return changer(g => { const i = +k.slice(2); g.options.aretes[i] = borne(g.options.aretes[i] + s, 1, 8); });
      return changer(g => { (g.options ||= {})[k] = borne((g.options[k] ?? { tiges: 2, perlesTige: 5, bouche: 2 }[k]) + s, 0, 20); }); }
    if (d.f === 'dup') { return majRangs(R => { R.splice(choisi + 1, 0, { ...R[choisi], oeil: false, m: R[choisi].oeil ? 0 : R[choisi].m }); choisi++; }); }
    if (d.f === 'ret') return majRangs(R => { R.splice(choisi, 1); choisi = Math.max(0, choisi - 1); });
    if (d.f === 'ar+') return changer(g => { g.options.aretes = [...(g.options.aretes || []), 2]; });
    if (d.f === 'ar-') return changer(g => { g.options.aretes = g.options.aretes.slice(0, -1); });
    if (d.f === 'avance') return A.avance('groupes');
    if (d.f === 'connexion') return A.avance('fichier');
    if (d.f === 'brouillon' || d.f === 'publier') return A.publier(d.f === 'publier');
    const c = b.closest('[data-zf]'); if (!c) return; const z = A.modele().zones.find(x => x.id === c.dataset.zf);
    if ('ouvrir' in d) { zoneOuverte = zoneOuverte === z.id ? null : z.id; return rendre(); }
    if (d.ref) { A.memoriser(); z.defaut = d.ref; delete z.defautNom; A.enregistrer(); rendre(); }
  });
  hote.addEventListener('change', e => { const t = e.target, z = A.modele().zones.find(x => x.id === t.closest('[data-zf]')?.dataset.zf);
    if ('angle' in t.dataset) changer(g => { (g.options ||= {}).angleTige = +t.value; });
    else if ('oeilT' in t.dataset) changer(g => { (g.options ||= {}).typeOeil = t.value || null; });
    else if ('nomz' in t.dataset) { z.nom = t.value.trim() || z.id; A.enregistrer(); rendre(); }
    else if ('libre' in t.dataset) { if (t.checked) delete z.client; else z.client = false; A.enregistrer(); }
    else if (t.id === 'fNom') { A.nommer(t.value.trim() || 'Sans nom'); }
    else if (t.id === 'fPrix') { A.modele().prix = t.value === '' ? undefined : +t.value; A.enregistrer(); } });
  document.querySelectorAll('[data-etape-f]').forEach(b => b.addEventListener('click', () => { A.simple(); aller(b.dataset.etapeF); }));

  const DEPARTS = { poisson: [modeleDemo, 'Nouveau poisson'], arete: [modeleAreteDemo, 'Nouvelle arête'] };
  return {
    rendre, aller,
    modeleChange() { memoDe = null; choisi = 0; zoneOuverte = null; rendre(); },
    nouveau(base) { const [f, nom] = DEPARTS[base] || DEPARTS.poisson; this.copier(f(), nom); },
    copier(source, nom) { const n = nom || 'Copie de ' + (source.nom || 'modèle'); A.changerModele(resoudreDefauts(nouveauDepuis(source, n, A.slugLibre(n)), A.catalogue(), A.fermoirs()), { nouveau: true }); A.simple(); aller(1); },
  };
}
