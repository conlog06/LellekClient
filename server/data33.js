// LellekPresence 3.3 – dauerhafte Daten: geteilte Modpacks, Neuigkeiten, Absturzberichte, Einstellungen
// Speicherort: ein privater GitHub-Gist (Umgebungsvariablen GITHUB_TOKEN + GIST_ID). Ohne die beiden
// bleiben die Daten nur im Arbeitsspeicher (gehen beim Schlafen von Render verloren) – der Server läuft trotzdem.
const crypto = require('crypto');
const TOKEN = process.env.GITHUB_TOKEN || '', GIST = process.env.GIST_ID || '';
const ADMIN = process.env.ADMIN_KEY || '';
const FILE = 'lellek-data.json';
const PACK_MAX = 700_000, PACKS_PER_OWNER = 20, CRASH_KEEP = 300;
let data = { packs: {}, news: [], crashes: [], config: {} };
let dirty = false, loaded = false, saving = false;
const gh = (path, opts = {}) => fetch('https://api.github.com' + path, { ...opts, headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'LellekPresence', 'Content-Type': 'application/json', ...(opts.headers || {}) } });
async function load() {
  if (!TOKEN || !GIST) { console.log('Daten: nur im Arbeitsspeicher (GITHUB_TOKEN/GIST_ID fehlen)'); loaded = true; return; }
  try {
    const r = await gh(`/gists/${GIST}`); const j = await r.json(); const f = j.files?.[FILE];
    let txt = f?.content; if (f?.truncated && f.raw_url) txt = await (await fetch(f.raw_url, { headers: { Authorization: `Bearer ${TOKEN}` } })).text();
    if (txt) data = { ...data, ...JSON.parse(txt) };
    console.log(`Daten geladen: ${Object.keys(data.packs).length} Packs, ${data.news.length} News, ${data.crashes.length} Absturzberichte`);
  } catch (e) { console.log('Daten konnten nicht geladen werden: ' + e.message); }
  loaded = true;
}
async function save() {
  if (!dirty || saving || !TOKEN || !GIST) return; saving = true; dirty = false;
  try { const r = await gh(`/gists/${GIST}`, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify(data) } } }) }); if (!r.ok) { dirty = true; console.log('Speichern fehlgeschlagen: HTTP ' + r.status); } }
  catch (e) { dirty = true; console.log('Speichern fehlgeschlagen: ' + e.message); }
  saving = false;
}
setInterval(save, 15000).unref?.();
process.on('SIGTERM', async () => { await save(); process.exit(0); });
load();

const clean = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f<>]/g, '').trim().slice(0, n) : '');
const isAdmin = (req) => !!ADMIN && (req.headers['x-admin-key'] || '') === ADMIN;
const code6 = () => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (const b of crypto.randomBytes(7)) s += a[b % a.length]; return s; };

/** Routen für 3.3 – gibt true zurück, wenn die Anfrage behandelt wurde */
async function route(req, res, u, { send, auth, rawBody }) {
  // ---- Einstellungen für alle Launcher (z. B. CrafterTeam-Adresse) ----
  if (req.method === 'GET' && u.pathname === '/v1/config') { send(res, 200, { ...data.config, storage: !!(TOKEN && GIST) }); return true; }
  if (req.method === 'POST' && u.pathname === '/v1/config') {
    if (!isAdmin(req)) { send(res, 403, { error: 'Admin-Schlüssel fehlt oder falsch' }); return true; }
    const b = JSON.parse(await rawBody(req, 20000) || '{}');
    data.config = { ...data.config, crafterteam: { address: clean(b.crafterteam?.address, 80), name: clean(b.crafterteam?.name, 40) || 'CrafterTeam', discord: clean(b.crafterteam?.discord, 120), website: clean(b.crafterteam?.website, 120) } };
    dirty = true; send(res, 200, data.config); return true;
  }
  // ---- Neuigkeiten ----
  if (req.method === 'GET' && u.pathname === '/v1/news') { send(res, 200, data.news.slice(0, 20)); return true; }
  if ((req.method === 'POST' || req.method === 'DELETE') && u.pathname === '/v1/news') {
    if (!isAdmin(req)) { send(res, 403, { error: 'Admin-Schlüssel fehlt oder falsch' }); return true; }
    const b = JSON.parse(await rawBody(req, 20000) || '{}');
    if (req.method === 'DELETE') data.news = data.news.filter(n => n.id !== b.id);
    else data.news.unshift({ id: code6(), title: clean(b.title, 100), text: clean(b.text, 1500), kind: ['news', 'event', 'wartung'].includes(b.kind) ? b.kind : 'news', at: Date.now(), until: Number(b.until) || null });
    data.news = data.news.slice(0, 50); dirty = true; send(res, 200, data.news); return true;
  }
  // ---- Absturzberichte (anonym, freiwillig) ----
  if (req.method === 'POST' && u.pathname === '/v1/crash') {
    const b = JSON.parse(await rawBody(req, 40000) || '{}');
    const r = { id: code6(), at: Date.now(), launcher: clean(b.launcher, 20), mc: clean(b.mc, 20), loader: clean(b.loader, 30), os: clean(b.os, 40), java: clean(b.java, 20), code: Number(b.code) || 0,
      cause: clean(b.cause, 300), mods: (Array.isArray(b.mods) ? b.mods : []).slice(0, 300).map(m => clean(m, 80)), excerpt: clean(b.excerpt, 12000), install: clean(b.install, 40) };
    data.crashes.unshift(r); data.crashes = data.crashes.slice(0, CRASH_KEEP); dirty = true; send(res, 200, { ok: true, id: r.id }); return true;
  }
  if (req.method === 'GET' && u.pathname === '/v1/crashes') {
    if (!isAdmin(req)) { send(res, 403, { error: 'Admin-Schlüssel fehlt oder falsch' }); return true; }
    send(res, 200, data.crashes); return true;
  }
  // ---- Geteilte Modpacks ----
  const m = /^\/v1\/packs(?:\/([A-Z0-9]{7}))?(\/rev)?$/.exec(u.pathname);
  if (m) {
    const code = m[1];
    if (req.method === 'GET' && code) { const p = data.packs[code]; if (!p) { send(res, 404, { error: 'Pack nicht gefunden' }); return true; } if (m[2]) send(res, 200, { rev: p.rev, updated: p.updated, name: p.name }); else { p.installs = (p.installs || 0) + (u.searchParams.get('install') ? 1 : 0); if (u.searchParams.get('install')) dirty = true; const { owner, ...pub } = p; send(res, 200, pub); } return true; }
    if (req.method === 'GET' && !code) { const s = auth(req); if (!s) { send(res, 401, { error: 'Nicht angemeldet' }); return true; } send(res, 200, Object.values(data.packs).filter(p => p.owner === s.uuid).map(p => ({ code: p.code, name: p.name, rev: p.rev, updated: p.updated, installs: p.installs || 0, mc: p.mc, loader: p.loader }))); return true; }
    if (req.method === 'POST' && !code) {
      const s = auth(req); if (!s) { send(res, 401, { error: 'Nicht angemeldet' }); return true; }
      const raw = await rawBody(req, PACK_MAX); if (!raw) { send(res, 413, { error: 'Pack zu groß (max. 700 KB – Konfigurationen kleiner machen)' }); return true; }
      const b = JSON.parse(raw);
      let p = b.code ? data.packs[b.code] : null;
      if (p && p.owner !== s.uuid) { send(res, 403, { error: 'Das Pack gehört jemand anderem' }); return true; }
      if (!p) { if (Object.values(data.packs).filter(x => x.owner === s.uuid).length >= PACKS_PER_OWNER) { send(res, 400, { error: `Maximal ${PACKS_PER_OWNER} Packs pro Spieler` }); return true; } let c; do c = code6(); while (data.packs[c]); p = { code: c, owner: s.uuid, ownerName: s.name, rev: 0, created: Date.now(), installs: 0 }; data.packs[c] = p; }
      Object.assign(p, { name: clean(b.name, 60) || 'Modpack', desc: clean(b.desc, 500), mc: clean(b.mc, 20), loader: clean(b.loader, 20), loaderVersion: clean(b.loaderVersion, 40), icon: clean(b.icon, 4), memory: Math.min(32, Math.max(1, Number(b.memory) || 4)),
        mods: (Array.isArray(b.mods) ? b.mods : []).slice(0, 400).map(x => ({ projectId: clean(x.projectId, 20), versionId: clean(x.versionId, 20), file: clean(x.file, 120), title: clean(x.title, 80), kind: ['mods', 'resourcepacks', 'shaderpacks'].includes(x.kind) ? x.kind : 'mods', enabled: x.enabled !== false })),
        files: (Array.isArray(b.files) ? b.files : []).slice(0, 300).filter(f => typeof f.path === 'string' && !/\.\.|^[\/\\]/.test(f.path) && /^(config|options\.txt|servers\.dat|resourcepacks\/|shaderpacks\/)/.test(f.path)).map(f => ({ path: clean(f.path, 200), data: String(f.data || '').slice(0, 400000) })),
        changelog: clean(b.changelog, 500), rev: p.rev + 1, updated: Date.now(), ownerName: s.name });
      dirty = true; send(res, 200, { code: p.code, rev: p.rev }); return true;
    }
    if (req.method === 'DELETE' && code) { const s = auth(req); const p = data.packs[code]; if (!s || !p || p.owner !== s.uuid) { send(res, 403, { error: 'Nicht erlaubt' }); return true; } delete data.packs[code]; dirty = true; send(res, 204); return true; }
  }
  return false;
}
module.exports = { route, status: () => ({ storage: !!(TOKEN && GIST), loaded, packs: Object.keys(data.packs).length }) };
