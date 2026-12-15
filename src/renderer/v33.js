// LellekClient 3.3 – CrafterTeam, FPS & Benchmark, Shader-Empfehlung, Cloud-Sync, Modpacks teilen, gemeinsame Welten, Absturzberichte
const V33 = { fps: {}, ct: null };
const errText = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const dateDe = (t) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
api.v33.onProfilesChanged(() => { loadProfiles().catch(() => {}); });

// =====================================================================
// 1) CrafterTeam auf der Startseite
// =====================================================================
safe('ct-card', () => { const c = h('div.dash-card.ct-card#homeCT'); $('#homeLevel')?.before(c); renderCT(); setInterval(() => { if (state.view === 'play' && document.hasFocus()) renderCT(); }, 60000); });
async function renderCT() {
  const box = $('#homeCT'); if (!box) return;
  let i; try { i = V33.ct = await api.v33.ctInfo(); } catch { box.classList.add('hidden'); return; }
  box.classList.remove('hidden'); box.innerHTML = '';
  const st = i.status;
  const head = h('div.ct-head', h('div.ct-logo', '🐉'), h('div.grow', h('b', i.name), h('div.muted.small-note', i.address ? (st?.online ? `● ${st.players?.online ?? '?'} / ${st.players?.max ?? '?'} online` : '○ gerade nicht erreichbar') : 'Adresse noch nicht eingetragen')));
  const join = h('button.primary', { disabled: !i.address, onclick: async () => { join.disabled = true; join.textContent = 'Startet …'; try { await api.v33.ctJoin(); } catch (e) { toast(errText(e), true); } join.disabled = false; join.textContent = 'Beitreten'; } }, 'Beitreten');
  head.append(join); box.append(head);
  if (st?.online && st.motd) box.append(h('div.ct-motd', String(st.motd).replace(/§./g, '').slice(0, 120)));
  for (const n of i.news.slice(0, 3)) box.append(h('div.ct-news', h('span.pill' + (n.kind === 'event' ? '.acc' : n.kind === 'wartung' ? '.warn' : ''), n.kind === 'event' ? 'Event' : n.kind === 'wartung' ? 'Wartung' : 'News'), h('b', n.title), h('span.muted', n.text)));
  const links = h('div.row.gap.ct-links');
  if (i.discord) links.append(h('button.ghost.small', { onclick: () => api.bundle.open(i.discord) }, 'Discord'));
  if (i.website) links.append(h('button.ghost.small', { onclick: () => api.bundle.open(i.website) }, 'Webseite'));
  if (!i.address) links.append(h('button.ghost.small', { onclick: () => { showView('settings'); setTimeout(() => showOptCat('crafterteam'), 60); } }, 'Adresse eintragen'));
  if (links.children.length) box.append(links);
}

// =====================================================================
// 4) FPS + 5) Benchmark – Karte auf der Instanz-Seite
// =====================================================================
api.v33.onFps(({ profileId, fps, where }) => { V33.fps[profileId] = { fps, where, at: Date.now() }; const e = $('#instFps'); if (e && V3.inst === profileId) e.textContent = `${fps} FPS`; });
api.onClosed(({ profileId }) => { delete V33.fps[profileId]; });
async function fpsCard(p) {
  const box = h('div.start-card.fps-card');
  let hist = []; try { hist = await api.v33.fpsHistory(p.id); } catch {}
  const last = hist[hist.length - 1];
  box.append(h('div.row', h('h3', { style: { margin: 0 } }, '📈 FPS'), h('span.grow'), last ? h('b.start-big', `${last.avg}`) : h('span.muted', 'noch keine Messung'), last ? h('span.muted', { style: { marginLeft: '6px' } }, 'Ø FPS') : null));
  if (hist.length > 1) {
    const max = Math.max(...hist.map(x => x.max || x.avg)); const bars = h('div.start-bars');
    for (const x of hist.slice(-12)) { const b = h('div', { title: `${dateDe(x.at)}: Ø ${x.avg} FPS, 1 %-Tief ${x.low} (${x.minutes} min)` }); b.style.height = Math.max(8, Math.round(x.avg / max * 100)) + '%'; bars.append(b); }
    box.append(bars);
  }
  const ch = [...hist].reverse().find(x => x.change && x.change.diff != null && Math.abs(x.change.diff) >= 5);
  if (ch) { const what = [...ch.change.added.map(m => '+ ' + m.replace(/\.jar$/, '')), ...ch.change.removed.map(m => '− ' + m.replace(/\.jar$/, ''))].slice(0, 3).join(', '); box.append(h('p.small-note', `${ch.change.diff > 0 ? '🚀' : '🐢'} ${ch.change.diff > 0 ? '+' : ''}${ch.change.diff} % FPS nach Mod-Änderung (${what})`)); }
  if (!hist.length) box.append(h('p.muted.small-note', p.loader === 'fabric' && /^26\.3/.test(p.version) ? 'Wird mit LellekHUD beim Spielen gemessen.' : 'FPS-Messung braucht LellekHUD (26.3 Fabric).'));
  let chk = null; try { chk = await api.v33.benchCheck(p.id); } catch {}
  if (chk?.last?.results?.length) box.append(h('p.small-note', `Benchmark ${dateDe(chk.last.at)}: empfohlen Sichtweite ${chk.last.recommend} (Ziel ${chk.last.target} FPS)`));
  box.append(h('div.row.gap', { style: { marginTop: '8px' } }, h('button.ghost.small', { disabled: !(chk?.hud || chk?.hudAvailable), title: chk?.hud || chk?.hudAvailable ? '' : 'Braucht LellekHUD (26.3 Fabric)', onclick: () => openBenchmark(p) }, '⏱ Benchmark'), chk?.last ? h('button.ghost.small', { onclick: () => showBenchResult(p, chk.last) }, 'Letztes Ergebnis') : null));
  return box;
}
function openBenchmark(p) {
  const { body, foot, close } = v25Dialog();
  const target = h('select.select'); for (const v of [60, 75, 120, 144, 240]) target.add(new Option(`${v} FPS`, v));
  api.settings.get().then(s => { target.value = String(s.fpsTarget || 60); });
  body.append(h('h2', '⏱ Grafik-Benchmark'), h('p', 'Findet die beste Sichtweite für deinen PC:'),
    h('ol.muted', h('li', 'Minecraft startet (falls nötig mit LellekHUD).'), h('li', 'Betritt eine Welt oder einen Server und lass die Maus los – die Kamera dreht sich von selbst.'), h('li', 'Gemessen wird bei Sichtweite 6, 10, 16 und 24 – etwa eine Minute. Danach ist alles wie vorher.')),
    h('label.row.gap', { style: { display: 'flex', alignItems: 'center' } }, h('span', 'Ziel:'), target, h('span.muted.small-note', 'mindestens so viele FPS sollen es sein')));
  foot.append(h('button.ghost', { onclick: close }, 'Abbrechen'), h('button.primary', { onclick: async (e) => { e.target.disabled = true; try { await api.settings.save({ fpsTarget: Number(target.value) }); await api.v33.benchStart({ id: p.id }); close(); floatToast('Benchmark bereit', 'Betritt eine Welt – die Messung startet automatisch', { icon: '⏱', cat: 'important', ms: 9000 }); } catch (err) { toast(errText(err), true); e.target.disabled = false; } } }, 'Starten'));
}
api.v33.onBench((r) => { const p = state.profiles.find(x => x.id === r.profileId); if (p) showBenchResult(p, r); });
function showBenchResult(p, r) {
  const { body, foot, close } = v25Dialog();
  body.append(h('h2', '⏱ Benchmark-Ergebnis'), h('p.muted', `${p.name} · Ziel ${r.target} FPS${r.error ? ' · abgebrochen: ' + r.error : ''}`));
  const max = Math.max(...r.results.map(x => x.avg), 1); const t = h('div.bench-list');
  for (const x of r.results) t.append(h('div.bench-row' + (x.rd === r.recommend ? '.rec' : ''), h('b', `Sichtweite ${x.rd}`), h('div.bench-bar', h('i', { style: { width: Math.round(x.avg / max * 100) + '%' } })), h('span', `Ø ${x.avg} · min ${x.min} FPS`), x.rd === r.recommend ? h('span.pill.ok', 'empfohlen') : h('span')));
  body.append(t);
  foot.append(h('button.ghost', { onclick: close }, 'Schließen'), h('button.primary', { onclick: async () => { try { await api.v33.benchApply({ id: p.id, rd: r.recommend }); toast(`Sichtweite ${r.recommend} eingestellt`); close(); } catch (e) { toast(errText(e), true); } } }, `Sichtweite ${r.recommend} übernehmen`));
}

// =====================================================================
// 6) Shader: Empfehlung nach Grafikkarte, Vergleich
// =====================================================================
const SHADER_REC = { low: ['makeup-ultra-fast-shaders', 'complementary-reimagined', 'sildurs-vibrant-shaders'], mid: ['complementary-reimagined', 'bsl-shaders', 'photon-shader'], high: ['complementary-unbound', 'bliss-shader', 'solas-shader'] };
const TIER_DE = { low: 'schwächere/integrierte Grafik', mid: 'Mittelklasse-Grafikkarte', high: 'starke Grafikkarte' };
const shaderCache = new Map();
{
  const _rd = renderDiscover;
  renderDiscover = async function () {
    await _rd();
    if (V3.disc.kind !== 'shaderpacks') return;
    safe('shader-rec', async () => {
      const grid = $('#discGrid'); if (!grid || $('#shaderRec')) return;
      const gpu = await api.v33.gpu();
      const box = h('div.shader-rec#shaderRec', h('div.row', h('b', `Empfohlen für deine ${gpu.name}`), h('span.muted', { style: { marginLeft: '8px' } }, `(${TIER_DE[gpu.tier]})`), h('span.grow'), h('button.ghost.small', { onclick: () => openShaderCompare(SHADER_REC[gpu.tier]) }, 'Nebeneinander vergleichen')));
      const row = h('div.shader-rec-row'); box.append(row); grid.before(box);
      for (const slug of SHADER_REC[gpu.tier]) {
        try { let pr = shaderCache.get(slug); if (!pr) { pr = await api.browser.project({ id: slug, profileId: discTarget()?.id }); shaderCache.set(slug, pr); }
          const img = pr.gallery?.[0]?.url || pr.icon || '';
          row.append(h('div.shader-tile', { onclick: () => openProject(pr.id, { title: pr.title, icon: pr.icon, desc: pr.desc }) }, h('div.st-img', { style: { backgroundImage: img ? `url("${img}")` : '' } }), h('b', pr.title), h('span.muted', pr.desc?.slice(0, 70) || '')));
        } catch {}
      }
    });
  };
}
async function openShaderCompare(slugs) {
  const { body, foot, close } = v25Dialog('wide-dlg');
  body.append(h('h2', 'Shader vergleichen'), h('p.muted', 'Je drei Bilder pro Shader – Klick öffnet die Großansicht.'));
  const g = h('div.shader-cmp'); body.append(g); foot.append(h('button.primary', { onclick: close }, 'Fertig'));
  for (const slug of slugs) {
    const col = h('div.sc-col', h('p.muted', 'Lädt …')); g.append(col);
    try { let pr = shaderCache.get(slug); if (!pr) { pr = await api.browser.project({ id: slug, profileId: discTarget()?.id }); shaderCache.set(slug, pr); }
      col.innerHTML = ''; col.append(h('div.row', h('b', pr.title), h('span.grow'), h('button.primary.small', { onclick: () => { close(); openProject(pr.id, { title: pr.title, icon: pr.icon }); } }, 'Ansehen')));
      for (const [k, im] of (pr.gallery || []).slice(0, 3).entries()) col.append(h('img', { src: im.url, alt: im.title || '', loading: 'lazy', onclick: () => lightbox(pr.gallery.map(x => ({ url: x.raw, caption: pr.title + (x.title ? ' – ' + x.title : '') })), k) }));
      if (!pr.gallery?.length) col.append(h('p.muted', 'Keine Bilder'));
    } catch (e) { col.innerHTML = ''; col.append(h('p.danger', errText(e))); }
  }
}

// =====================================================================
// 8 + 9) Modpacks teilen und einlösen
// =====================================================================
async function openPackShare(p) {
  const { body, foot, close } = v25Dialog();
  const name = h('input.input', { value: p.name, maxLength: 60 }), desc = h('input.input', { placeholder: 'Kurze Beschreibung (optional)', maxLength: 200 }), cl = h('input.input', { placeholder: p.packCode ? 'Was ist neu? (optional)' : '', maxLength: 200 });
  const cfg = h('input.sw', { type: 'checkbox', checked: true }), opt = h('input.sw', { type: 'checkbox' });
  body.append(h('h2', p.packCode ? `📦 Modpack aktualisieren` : '📦 Als Modpack teilen'),
    h('p.muted', p.packCode ? `Code ${p.packCode} – alle, die das Pack installiert haben, bekommen die Änderungen beim nächsten Start automatisch.` : 'Du bekommst einen Code. Freunde lösen ihn unter Profile → „Modpack-Code“ ein. Spätere Änderungen veröffentlichst du einfach erneut – alle bekommen sie automatisch.'),
    h('label', 'Name', name), h('label', 'Beschreibung', desc), ...(p.packCode ? [h('label', 'Änderungen', cl)] : []),
    h('label.opt-row', h('div', h('b', 'Einstellungen der Mods mitgeben'), h('span', 'Ordner config/ (Tasten, Mod-Optionen)')), cfg),
    h('label.opt-row', h('div', h('b', 'Spiel-Einstellungen und Serverliste mitgeben'), h('span', 'options.txt und servers.dat – überschreibt die der anderen')), opt));
  const go = h('button.primary', p.packCode ? 'Update veröffentlichen' : 'Veröffentlichen');
  foot.append(...[p.packCode ? h('button.ghost.danger', { onclick: async () => { if (!confirm('Modpack wirklich zurückziehen? Wer es installiert hat, behält es, bekommt aber keine Updates mehr.')) return; await api.v33.packUnpublish(p.packCode); close(); toast('Modpack zurückgezogen'); loadProfiles(); } }, 'Zurückziehen') : null, h('span.grow'), h('button.ghost', { onclick: close }, 'Abbrechen'), go].filter(Boolean));
  go.onclick = async () => {
    go.disabled = true; go.textContent = 'Mods werden erkannt …';
    try {
      const r = await api.v33.packPublish({ id: p.id, name: name.value.trim(), desc: desc.value.trim(), changelog: cl.value.trim(), configs: cfg.checked, options: opt.checked });
      body.innerHTML = ''; foot.innerHTML = '';
      body.append(h('h2', r.rev > 1 ? `Version ${r.rev} veröffentlicht` : 'Modpack veröffentlicht'), h('div.pack-code', r.code), h('p.muted', `${r.mods} Mods, ${r.files} Einstellungsdateien.`));
      if (r.notOnModrinth.length) body.append(h('p.small-note', `⚠ Nicht dabei (nicht auf Modrinth): ${r.notOnModrinth.join(', ')}`));
      foot.append(h('button.ghost', { onclick: () => { navigator.clipboard.writeText(r.code); toast('Code kopiert'); } }, 'Code kopieren'), h('button.primary', { onclick: close }, 'Fertig'));
      loadProfiles();
    } catch (e) { toast(errText(e), true); go.disabled = false; go.textContent = 'Veröffentlichen'; }
  };
}
async function openPackRedeem(prefill) {
  const { body, foot, close } = v25Dialog();
  const code = h('input.input.pack-input', { placeholder: 'z. B. K7M2Q9X', maxLength: 12, value: prefill || '', onkeydown: (e) => { if (e.key === 'Enter') look.click(); } });
  const out = h('div');
  const look = h('button.ghost', 'Anzeigen');
  body.append(h('h2', '📦 Modpack-Code einlösen'), h('div.row.gap', code, look), out);
  foot.append(h('button.ghost', { onclick: close }, 'Schließen'));
  look.onclick = async () => {
    out.innerHTML = ''; out.append(h('p.muted', 'Sucht …'));
    try {
      const pk = await api.v33.packPreview(code.value);
      out.innerHTML = '';
      out.append(h('div.pack-prev', h('b', pk.name), h('span.muted', `${pk.mc} · ${loaderName(pk.loader)} · ${pk.mods} Mods · von ${pk.ownerName} · Version ${pk.rev} · ${pk.installs} Installationen`), pk.desc ? h('p', pk.desc) : null, pk.changelog ? h('p.small-note', 'Neu: ' + pk.changelog) : null));
      const inst = h('button.primary', pk.installedAs ? 'Aktualisieren' : 'Installieren');
      inst.onclick = async () => { inst.disabled = true; inst.textContent = 'Installiert …'; try { const r = await api.v33.packInstall(pk.code); close(); await loadProfiles(); toast(`„${r.name}“ ist bereit – ${r.installed.length} Mods${r.missing.length ? `, ${r.missing.length} fehlen` : ''}`, !!r.missing.length); openInstance(r.id); } catch (e) { toast(errText(e), true); inst.disabled = false; inst.textContent = 'Installieren'; } };
      foot.innerHTML = ''; foot.append(h('button.ghost', { onclick: close }, 'Abbrechen'), inst);
    } catch (e) { out.innerHTML = ''; out.append(h('p.danger', errText(e))); }
  };
  if (prefill) look.click(); setTimeout(() => code.focus(), 50);
}
safe('pack-redeem-btn', () => { const bar = $('#profileSearch')?.parentElement; if (bar) bar.prepend(h('button.ghost', { onclick: () => openPackRedeem() }, '📦 Modpack-Code')); });
api.v33.onPackUpdated((r) => floatToast(`📦 ${r.name} aktualisiert (Version ${r.rev})`, [r.installed ? `+${r.installed} Mods` : '', r.removed ? `−${r.removed}` : '', r.changelog || ''].filter(Boolean).join(' · ') || 'Neueste Version installiert', { cat: 'updates', icon: '📦', ms: 7000 }));
api.v33.onPackUpdates((ups) => { const auto = ups.filter(u => u.auto); if (auto.length) floatToast(`📦 ${auto.length} Modpack-Update${auto.length > 1 ? 's' : ''}`, `${auto.map(u => u.name).join(', ')} – wird beim nächsten Start installiert`, { cat: 'updates', icon: '📦', ms: 7000 }); });

// =====================================================================
// 12) Gemeinsame Welten (e4mc)
// =====================================================================
async function shareWorld(p, world) {
  const { body, foot, close } = v25Dialog();
  body.append(h('h2', '🌐 Mit Freunden spielen'), h('p', 'Deine Welt wird für Freunde übers Internet erreichbar – ganz ohne Server.'),
    h('ol.muted', h('li', 'LellekClient installiert dafür die kleine Mod e4mc und startet Minecraft.'), h('li', 'Im Spiel: ESC → „Im LAN öffnen“ → „Starten“.'), h('li', 'Die Adresse erscheint hier automatisch – Freunde einladen mit einem Klick.')),
    h('p.small-note', 'Freunde brauchen dieselbe Minecraft-Version und dieselben Mods (Tipp: als Modpack teilen).'));
  foot.append(h('button.ghost', { onclick: close }, 'Abbrechen'), h('button.primary', { onclick: async (e) => { e.target.disabled = true; try { const r = await api.v33.worldShare({ id: p.id, world }); close(); floatToast(r.installed ? 'e4mc installiert – Minecraft startet' : 'Minecraft startet', 'Im Spiel: ESC → „Im LAN öffnen“', { icon: '🌐', cat: 'important', ms: 9000 }); } catch (err) { toast(errText(err), true); e.target.disabled = false; } } }, 'Starten'));
}
api.v33.onWorldShared(async ({ profileId, address, version }) => {
  const { body, foot, close } = v25Dialog();
  body.append(h('h2', '🌐 Deine Welt ist online'), h('div.pack-code', address), h('p.muted', `Freunde verbinden sich in Minecraft ${version} über Mehrspieler → Direkt verbinden.`));
  const list = h('div.perf-list', h('p.muted', 'Freunde werden geladen …')); body.append(h('h3', 'Freunde einladen'), list);
  foot.append(h('button.ghost', { onclick: () => { navigator.clipboard.writeText(address); toast('Adresse kopiert'); } }, 'Adresse kopieren'), h('button.primary', { onclick: close }, 'Fertig'));
  try {
    const fl = await api.friends.list(); const on = (fl.friends || []).filter(f => f.online); list.innerHTML = '';
    if (!on.length) list.append(h('p.muted', 'Gerade ist kein Freund online – Adresse kopieren und schicken.'));
    for (const f of on) { const b = h('button.ghost.small', { onclick: async () => { b.disabled = true; try { await api.friends.invite({ uuid: f.uuid, message: 'Komm in meine Welt!', server: address }); b.textContent = '✓ eingeladen'; } catch (e) { toast(errText(e), true); b.disabled = false; } } }, 'Einladen'); list.append(h('div.perf-item', h('span', '👤'), h('div', h('b', f.name), h('span', f.server || f.state || 'online')), b)); }
  } catch { list.innerHTML = ''; list.append(h('p.muted', 'Freundesliste nicht erreichbar.')); }
});
api.v33.onWorldShareEnded(() => floatToast('🌐 Gemeinsame Welt beendet', '', { cat: 'confirm' }));

// =====================================================================
// 14) Absturzberichte
// =====================================================================
api.v33.onCrashAsk(async ({ profileId, name, code, cause }) => {
  setTimeout(async () => {
    if ($('#v25Dialog')?.open) { await new Promise(r => { const t = setInterval(() => { if (!$('#v25Dialog')?.open) { clearInterval(t); r(); } }, 800); }); }
    const { body, foot, close } = v25Dialog();
    const prev = h('pre.log-view', { style: { maxHeight: '180px', display: 'none' } });
    body.append(h('h2', '🛟 Absturzbericht senden?'), h('p', `„${name}“ ist abgestürzt (Code ${code}).${cause ? ' Vermutlich: ' + cause : ''}`),
      h('p.muted', 'Ein anonymer Bericht hilft, Fehler in LellekClient schneller zu beheben. Enthalten: Minecraft-/Loader-Version, Mod-Liste und die letzten Log-Zeilen – ohne Spielername, Konto-Daten oder Benutzerordner.'),
      h('button.ghost.small', { onclick: async () => { const r = await api.v33.crashPreview(profileId); prev.textContent = r ? JSON.stringify({ ...r, excerpt: r.excerpt.slice(-3000) }, null, 1) : '–'; prev.style.display = 'block'; } }, 'Inhalt ansehen'), prev);
    const send = async (remember) => { try { await api.v33.crashSend({ profileId, remember }); toast('Danke! Bericht gesendet'); } catch (e) { toast(errText(e), true); } close(); };
    foot.append(h('button.ghost', { onclick: () => { api.settings.save({ crashReports: 'never' }); close(); } }, 'Nie senden'), h('span.grow'), h('button.ghost', { onclick: close }, 'Nein'), h('button.ghost', { onclick: () => send(true) }, 'Immer senden'), h('button.primary', { onclick: () => send(false) }, 'Senden'));
  }, 1500);
});

// =====================================================================
// Instanz-Seite: Menü, Übersicht, Welten erweitern
// =====================================================================
{
  const _ov = instOverview;
  instOverview = async function (p, body, ov) {
    await _ov(p, body, ov);
    const left = body.querySelector('.inst-grid > div'); if (left) { const c = await fpsCard(p); const st = left.querySelector('.start-card'); if (st) st.after(c); else left.prepend(c); }
    if (p.packSub) body.prepend(h('div.pack-banner', h('span', '📦'), h('div.grow', h('b', `Modpack von ${p.packSub.owner || '?'} · Version ${p.packSub.rev}`), h('div.muted.small-note', `Code ${p.packSub.code} · Updates ${p.packSub.auto !== false ? 'automatisch beim Start' : 'manuell'}`)),
      h('label.row.gap', { style: { display: 'flex', alignItems: 'center' } }, h('input.sw', { type: 'checkbox', checked: p.packSub.auto !== false, onchange: (e) => api.v33.packSetAuto({ id: p.id, auto: e.target.checked }).then(() => loadProfiles()) }), h('span.muted', 'Auto')),
      h('button.ghost.small', { onclick: async (e) => { e.target.disabled = true; try { const ups = await api.v33.packCheck(); if (!ups.some(u => u.id === p.id)) { toast('Modpack ist aktuell'); e.target.disabled = false; return; } const r = await api.v33.packUpdate(p.id); toast(`Auf Version ${r.rev} aktualisiert`); renderInstance(); } catch (err) { toast(errText(err), true); e.target.disabled = false; } } }, 'Nach Update suchen')));
  };
  const _w = instWorlds;
  instWorlds = async function (p, body) {
    await _w(p, body);
    if (!p.loader) return;
    for (const card of body.querySelectorAll('.wcard')) { const name = card.querySelector('b')?.textContent; const acts = card.querySelector('.actions'); if (name && acts) acts.append(h('button.ghost', { title: 'Freunde in diese Welt einladen (über e4mc, ohne Server)', onclick: () => shareWorld(p, name) }, '🌐 Mit Freunden'));
    }
  };
  const _pm = popMenu;
  popMenu = function (anchor, items) {
    if (state.view === 'instance' && anchor?.closest?.('.inst-actions')) {
      const p = state.profiles.find(x => x.id === V3.inst);
      if (p) { const i = items.indexOf('-'); const extra = [{ label: p.packCode ? `📦 Modpack aktualisieren (${p.packCode})` : '📦 Als Modpack teilen', run: () => openPackShare(p) }, ...(p.loader ? [{ label: '🌐 Welt mit Freunden spielen', run: () => shareWorld(p) }] : []), { label: '⏱ Grafik-Benchmark', run: () => openBenchmark(p) }]; items = i >= 0 ? [...items.slice(0, i), ...extra, ...items.slice(i)] : [...items, ...extra]; }
    }
    return _pm(anchor, items);
  };
  const _rI = renderInstance;
  renderInstance = async function () { await _rI(); const pills = $('#instRoot .inst-meta'); const id = V3.inst; if (pills && runningSet.has(id)) pills.append(h('span.pill#instFps', V33.fps[id] ? `${V33.fps[id].fps} FPS` : 'FPS …')); };
}

// =====================================================================
// Optionen: CrafterTeam & Admin, Cloud-Sync, Absturzberichte
// =====================================================================
safe('opts-v33', () => {
  const nav = $('#optNav'); const anchor = $('.opt-sec[data-cat="game"]'); if (!nav || !anchor) return;
  const addCat = (cat, label, after) => { const ref = nav.querySelector(`[data-cat="${after}"]`) || nav.lastElementChild; const b = ref.cloneNode(false); b.dataset.cat = cat; b.textContent = label; b.classList.remove('active'); ref.after(b); b.onclick = () => showOptCat(cat); const sec = h('section.opt-sec', { dataset: { cat } }); anchor.parentElement.append(sec); return sec; };
  const row = (t, s, c) => h('div.opt-row', h('div', h('b', t), h('span', s)), c);
  // CrafterTeam
  const ct = addCat('crafterteam', 'CrafterTeam', 'notif');
  const addr = h('input.input', { placeholder: 'leer = Adresse vom LellekClient-Server', style: { width: '240px' } });
  const adminKey = h('input.input', { type: 'password', placeholder: 'nur für Admins', style: { width: '240px' } });
  const adminBox = h('div');
  ct.append(h('h3', 'CrafterTeam'),
    row('Server-Adresse', 'Für „Beitreten“ und die Spielerzahl auf der Startseite. Leer lassen = Adresse, die du als Admin für alle festlegst', h('div.row.gap', addr, h('button.ghost', { onclick: () => api.settings.save({ ctAddress: addr.value.trim() }).then(() => { flashSaved(); renderCT(); }) }, 'Speichern'))),
    h('h3', 'Admin'), row('Admin-Schlüssel', 'Der ADMIN_KEY des LellekClient-Servers – damit legst du die Adresse für alle fest, schreibst Neuigkeiten und liest Absturzberichte', h('div.row.gap', adminKey, h('button.ghost', { onclick: () => api.settings.save({ adminKey: adminKey.value.trim() }).then(() => { flashSaved(); drawAdmin(); }) }, 'Speichern'))), adminBox);
  async function drawAdmin() {
    adminBox.innerHTML = ''; const s = await api.settings.get(); if (!s.adminKey) return;
    const i = await api.v33.ctInfo().catch(() => ({}));
    const f = { address: h('input.input', { value: (await api.v33.ctInfo().catch(() => ({}))).address || '', placeholder: 'play.crafterteam.de' }), name: h('input.input', { value: i.name || 'CrafterTeam' }), discord: h('input.input', { value: i.discord || '', placeholder: 'https://discord.gg/…' }), website: h('input.input', { value: i.website || '', placeholder: 'https://…' }) };
    adminBox.append(h('div.admin-card', h('b', 'Für alle Spieler festlegen'), h('div.grid2', h('label', 'Adresse', f.address), h('label', 'Name', f.name), h('label', 'Discord', f.discord), h('label', 'Webseite', f.website)),
      h('button.primary.small', { onclick: async () => { try { await api.v33.ctAdminConfig({ address: f.address.value.trim(), name: f.name.value.trim(), discord: f.discord.value.trim(), website: f.website.value.trim() }); toast('Für alle gespeichert'); renderCT(); } catch (e) { toast(errText(e), true); } } }, 'Für alle speichern')));
    const nt = h('input.input', { placeholder: 'Titel', maxLength: 100 }), nx = h('input.input', { placeholder: 'Text', maxLength: 300 }), nk = h('select.select'); for (const [v, t] of [['news', 'News'], ['event', 'Event'], ['wartung', 'Wartung']]) nk.add(new Option(t, v));
    const nl = h('div.perf-list'); const drawNews = () => { nl.innerHTML = ''; for (const n of (V33.ct?.news || [])) nl.append(h('div.perf-item', h('span', n.kind === 'event' ? '🎉' : n.kind === 'wartung' ? '🛠' : '📰'), h('div', h('b', n.title), h('span', n.text)), h('button.ghost.small', { onclick: async () => { await api.v33.newsDelete(n.id); await renderCT(); drawNews(); } }, 'Löschen'))); };
    adminBox.append(h('div.admin-card', h('b', 'Neuigkeiten auf der Startseite'), h('div.row.gap', nk, nt, nx, h('button.primary.small', { onclick: async () => { if (!nt.value.trim()) return; try { await api.v33.newsPost({ title: nt.value.trim(), text: nx.value.trim(), kind: nk.value }); nt.value = nx.value = ''; await renderCT(); drawNews(); } catch (e) { toast(errText(e), true); } } }, 'Veröffentlichen')), nl));
    drawNews();
    adminBox.append(h('div.admin-card', h('b', 'Absturzberichte'), h('button.ghost.small', { onclick: openCrashReports }, 'Anzeigen')));
  }
  // Cloud-Sync
  const sy = addCat('sync', 'Cloud-Sync', 'crafterteam');
  const syInfo = h('span', '…'), syBtns = h('div.row.gap'); const syAuto = h('input.sw', { type: 'checkbox', checked: true, onchange: () => api.settings.save({ syncAuto: syAuto.checked }).then(flashSaved) });
  sy.append(h('h3', 'Cloud-Sync'), h('p.muted', { style: { margin: '0 0 10px' } }, 'Instanzen (Mod-Listen, Mod-Einstellungen, Tasten, Serverliste, Notizen) über einen Cloud-Ordner zwischen deinen PCs abgleichen – z. B. OneDrive, Google Drive oder Dropbox. Welten nicht (dafür gibt es den Backup-Spiegel).'),
    h('div.opt-row', h('div', h('b', 'Cloud-Ordner'), syInfo), syBtns), h('label.opt-row', h('div', h('b', 'Nach jedem Spiel automatisch hochladen'), h('span', 'Änderungen landen sofort in der Cloud')), syAuto));
  async function drawSync() {
    const st = await api.v33.syncStatus().catch(() => ({})); syBtns.innerHTML = '';
    syInfo.textContent = st.dir ? `${st.dir}${st.lastPush ? ' · hochgeladen ' + ago(st.lastPush) : ''}${st.remote ? ` · Cloud: ${st.remote.instances} Instanzen von ${st.remote.device}` : ''}` : 'Kein Ordner gewählt';
    syBtns.append(h('button.ghost', { onclick: async () => { if (await api.v33.syncPick()) drawSync(); } }, st.dir ? 'Ändern' : 'Ordner wählen …'));
    if (st.dir) syBtns.append(h('button.ghost', { onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'Lädt hoch …'; try { const r = await api.v33.syncPush(); toast(`${r.instances} Instanzen hochgeladen`); } catch (err) { toast(errText(err), true); } drawSync(); } }, 'Jetzt hochladen'),
      h('button.primary', { disabled: !st.remote, onclick: () => openSyncPull(st) }, 'Aus der Cloud übernehmen'));
  }
  async function openSyncPull(st) {
    const { body, foot, close } = v25Dialog();
    body.append(h('h2', 'Aus der Cloud übernehmen'), h('p.muted', `Stand von ${st.remote.device} · ${new Date(st.remote.at).toLocaleString('de-DE')}. Neue Instanzen werden angelegt, bestehende bekommen fehlende Mods und die Einstellungen aus der Cloud (vorher sichert die Zeitmaschine).`));
    const set = h('input.sw', { type: 'checkbox', checked: true });
    body.append(st.remote.newHere.length ? h('p', `Neu auf diesem PC: ${st.remote.newHere.join(', ')}`) : h('p.muted', 'Alle Instanzen gibt es hier schon – sie werden abgeglichen.'), h('label.opt-row', h('div', h('b', 'Launcher-Einstellungen übernehmen'), h('span', 'Design, Speicher, Benachrichtigungen, Server-Favoriten')), set));
    const go = h('button.primary', { onclick: async () => { go.disabled = true; go.textContent = 'Übernimmt …'; try { const r = await api.v33.syncPull({ settings: set.checked }); close(); await loadProfiles(); toast(`${r.created.length} neu, ${r.updated.length} abgeglichen${r.missing.length ? ` – ${r.missing.length} Mods nicht gefunden` : ''}`, !!r.missing.length); } catch (e) { toast(errText(e), true); go.disabled = false; go.textContent = 'Übernehmen'; } } }, 'Übernehmen');
    foot.append(h('button.ghost', { onclick: close }, 'Abbrechen'), go);
  }
  // Absturzberichte (für alle)
  const crash = h('select.select', { onchange: () => api.settings.save({ crashReports: crash.value }).then(flashSaved) }); for (const [v, t] of [['ask', 'Jedes Mal fragen'], ['always', 'Immer senden'], ['never', 'Nie senden']]) crash.add(new Option(t, v));
  const diag = $('.opt-sec[data-cat="diag"]') || anchor; diag.append(h('h3', 'Absturzberichte'), row('Anonyme Absturzberichte', 'Helfen, Fehler in LellekClient schneller zu beheben – ohne Spielername oder Konto-Daten', crash));
  const _ls = loadSettings;
  loadSettings = async function (...a) { const r = await _ls.apply(this, a); try { const s = await api.settings.get(); addr.value = s.ctAddress || ''; adminKey.value = s.adminKey || ''; syAuto.checked = s.syncAuto !== false; crash.value = s.crashReports || 'ask'; drawSync(); drawAdmin(); } catch {} return r; };
});
async function openCrashReports() {
  const { body, foot, close } = v25Dialog('wide-dlg');
  body.append(h('h2', 'Absturzberichte'));
  const l = h('div.perf-list', { style: { maxHeight: '60vh', overflowY: 'auto' } }, h('p.muted', 'Lädt …')); body.append(l); foot.append(h('button.primary', { onclick: close }, 'Schließen'));
  try {
    const list = await api.v33.crashesList(); l.innerHTML = '';
    if (!list.length) l.append(h('p.muted', 'Noch keine Berichte.'));
    const byCause = {}; for (const c of list) { const k = c.cause || `Code ${c.code}`; byCause[k] = (byCause[k] || 0) + 1; }
    l.append(h('div.row.gap', { style: { flexWrap: 'wrap', marginBottom: '8px' } }, ...Object.entries(byCause).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => h('span.pill', `${n}× ${k}`))));
    for (const c of list) { const pre = h('pre.log-view', { style: { display: 'none', maxHeight: '260px' } }, c.excerpt);
      l.append(h('div.perf-item', { style: { cursor: 'pointer' }, onclick: () => { pre.style.display = pre.style.display === 'none' ? 'block' : 'none'; } }, h('span', '💥'), h('div', h('b', c.cause || `Code ${c.code}`), h('span', `${new Date(c.at).toLocaleString('de-DE')} · ${c.mc} ${c.loader} · ${c.mods.length} Mods · LellekClient ${c.launcher} · ${c.os}`)), h('span')), pre); }
  } catch (e) { l.innerHTML = ''; l.append(h('p.danger', errText(e))); }
}
// Befehlspalette
{ const _pi = paletteItems; paletteItems = function () { const items = _pi(); items.push({ group: 'Aktion', label: 'CrafterTeam beitreten', hint: 'Server', run: () => api.v33.ctJoin().catch(e => toast(errText(e), true)) }, { group: 'Aktion', label: 'Modpack-Code einlösen', hint: 'Profile', run: () => openPackRedeem() }); return items; }; }
