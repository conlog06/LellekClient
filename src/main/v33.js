// LellekClient 3.3 – CrafterTeam, FPS & Benchmark, Shader-Empfehlung, Cloud-Sync, Modpacks teilen (mit Updates),
// gemeinsame Welten (e4mc), Absturzberichte
const fs = require('fs'), fsp = require('fs/promises'), path = require('path'), os = require('os'), dns = require('dns').promises;
const AdmZip = require('adm-zip');
const MR = 'https://api.modrinth.com/v2';
module.exports = function v33(ctx) {
  const { app, ipcMain, dialog, clipboard, store, saveStore, send, handlers, wrapHandler, logLauncher, notify, profileById, instanceDir, kindDir, running,
    getJson, download, pool, sha1, withTimeout, pickVersion, pickFile, modrinthVersions, installModrinthVersion, ensureFabricApi, newProfileFrom, tmSnapshotQuiet,
    presenceCall, presenceBase, pingServer, CLIENT_VERSION, lineHooks, closeHooks, logLines } = ctx;
  const win = () => ctx.win;
  const adminHeaders = () => ({ 'Content-Type': 'application/json', 'X-Admin-Key': store.settings.adminKey || '' });
  const pub = async (method, p, body, admin) => {
    const r = await fetch(presenceBase() + p, { method, headers: admin ? adminHeaders() : { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: withTimeout(20000) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Server antwortet mit ${r.status}`); return j;
  };
  const authed = async (method, p, body) => { const r = await presenceCall(method, p, body); const j = r.status === 204 ? {} : await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Server antwortet mit ${r.status}`); return j; };

  // =====================================================================
  // 1) CrafterTeam
  // =====================================================================
  let cfgCache = null, cfgAt = 0;
  async function remoteConfig() { if (cfgCache && Date.now() - cfgAt < 10 * 60000) return cfgCache; try { cfgCache = await pub('GET', '/v1/config'); cfgAt = Date.now(); } catch { cfgCache = cfgCache || {}; } return cfgCache; }
  async function resolveAddr(address) {
    let [host, port] = String(address).trim().split(':'); port = Number(port) || 0;
    if (!port) { try { const srv = await dns.resolveSrv(`_minecraft._tcp.${host}`); if (srv[0]) return { host: srv[0].name, port: srv[0].port }; } catch {} port = 25565; }
    return { host, port };
  }
  ipcMain.handle('ct:info', async () => {
    const cfg = await remoteConfig(); const ct = { name: 'CrafterTeam', ...(cfg.crafterteam || {}) };
    const address = (store.settings.ctAddress || ct.address || '').trim();
    let news = []; try { news = (await pub('GET', '/v1/news')).filter(n => !n.until || n.until > Date.now()); } catch {}
    let status = null;
    if (address) { const { host, port } = await resolveAddr(address); status = await pingServer(host, port, 5000); }
    const prof = store.profiles.find(p => p.ctProfile);
    return { name: ct.name || 'CrafterTeam', address, discord: ct.discord || '', website: ct.website || '', status, news, profileId: prof?.id || null, isAdmin: !!store.settings.adminKey, storage: !!cfg.storage };
  });
  ipcMain.handle('ct:join', async () => {
    const cfg = await remoteConfig(); const address = (store.settings.ctAddress || cfg.crafterteam?.address || '').trim();
    if (!address) throw new Error('Noch keine CrafterTeam-Adresse eingetragen (Optionen → CrafterTeam)');
    // Version des Servers ermitteln (z. B. „Paper 26.3“ oder bei Proxys „BungeeCord 1.8.x-26.4“) → passende Instanz
    let target = null;
    try { const { host, port } = await resolveAddr(address); const st = await pingServer(host, port, 5000); const vs = String(st.version || '').match(/\b\d+\.\d+(\.\d+)?\b/g) || []; target = vs.sort((a, b) => ctx.cmpVer(a, b)).pop() || null; } catch {}
    const presets = await handlers['presets:list'](null);
    const fabric = presets.filter(x => x.loader === 'fabric').sort((a, b) => ctx.cmpVer(a.version, b.version));
    const pick = (target && (fabric.find(x => x.version === target) || [...fabric].reverse().find(x => ctx.cmpVer(x.version, target) <= 0))) || fabric[fabric.length - 1] || presets[0];
    let p = store.profiles.find(x => x.ctProfile);
    if (p && pick && target && p.version !== pick.version && ctx.cmpVer(p.version, target) > 0) { p.ctProfile = false; p.name = p.name === 'CrafterTeam' ? `CrafterTeam ${p.version}` : p.name; p = null; } // Instanz neuer als der Server → passende anlegen
    if (!p) {
      if (!pick) throw new Error('Keine passende Vorlage gefunden');
      send('launch:progress', { task: `CrafterTeam-Instanz (${pick.version}) wird eingerichtet`, percent: 0.1 });
      const r = await handlers['presets:create'](null, pick.key);
      p = profileById(r.id); p.name = 'CrafterTeam'; p.icon = '🐉'; p.color = '#2FA84F'; p.ctProfile = true; saveStore();
      send('profiles:changed', store.profiles);
    }
    await handlers['launch'](null, p.id, address);
    return { profileId: p.id };
  });
  // Admin: Adresse, Neuigkeiten, Absturzberichte
  ipcMain.handle('ct:adminConfig', async (_e, c) => { const r = await pub('POST', '/v1/config', { crafterteam: c }, true); cfgCache = null; return r; });
  ipcMain.handle('news:post', (_e, n) => pub('POST', '/v1/news', n, true));
  ipcMain.handle('news:delete', (_e, id) => pub('DELETE', '/v1/news', { id }, true));
  ipcMain.handle('crashes:list', () => pub('GET', '/v1/crashes', null, true));

  // =====================================================================
  // 4) FPS – LellekHUD schreibt lellek/perf.json
  // =====================================================================
  const fpsSessions = new Map(); // profileId → { samples: [], mods: [] }
  setInterval(async () => {
    for (const id of running.keys()) {
      const p = profileById(id); if (!p) continue;
      try {
        const j = JSON.parse(await fsp.readFile(path.join(instanceDir(p), 'lellek', 'perf.json'), 'utf8'));
        if (Date.now() - j.at > 6000) continue;
        let s = fpsSessions.get(id); if (!s) fpsSessions.set(id, s = { samples: [], start: Date.now(), mods: enabledMods(p) });
        if (j.where !== 'menu') { s.samples.push(j.fps); if (s.samples.length > 20000) s.samples.splice(0, 5000); }
        send('perf:fps', { profileId: id, fps: j.fps, where: j.where, rd: j.rd });
        try { ctx.logWin?.()?.webContents.send('perf:fps', { profileId: id, fps: j.fps, where: j.where }); } catch {}
      } catch {}
    }
  }, 2000).unref?.();
  function enabledMods(p) { try { return fs.readdirSync(path.join(instanceDir(p), 'mods')).filter(f => /\.jar$/i.test(f)).sort(); } catch { return []; } }
  closeHooks.push(({ profileId }) => {
    const s = fpsSessions.get(profileId); fpsSessions.delete(profileId); const p = profileById(profileId);
    if (!p || !s || s.samples.length < 10) return;
    const sorted = [...s.samples].sort((a, b) => a - b); const avg = Math.round(s.samples.reduce((a, b) => a + b, 0) / s.samples.length);
    const low = sorted[Math.floor(sorted.length * 0.01)] || sorted[0];
    (p.fpsHistory ??= []).push({ at: Date.now(), avg, low, max: sorted[sorted.length - 1], minutes: Math.round((Date.now() - s.start) / 60000), mods: s.mods });
    p.fpsHistory = p.fpsHistory.slice(-20); saveStore();
  });
  ipcMain.handle('fps:history', (_e, id) => {
    const p = profileById(id); if (!p) return [];
    const h = p.fpsHistory || [];
    return h.map((x, i) => { const prev = h[i - 1]; let change = null;
      if (prev) { const added = x.mods.filter(m => !prev.mods.includes(m)), removed = prev.mods.filter(m => !x.mods.includes(m)); if (added.length || removed.length) change = { added, removed, diff: prev.avg ? Math.round((x.avg - prev.avg) / prev.avg * 100) : null }; }
      return { at: x.at, avg: x.avg, low: x.low, max: x.max, minutes: x.minutes, change }; });
  });

  // =====================================================================
  // 5) Benchmark – über LellekHUD (benchmark-request.json → benchmark-result.json)
  // =====================================================================
  const hudOk = (p) => { try { const jars = fs.readdirSync(path.join(instanceDir(p), 'mods')).filter(f => /^LellekHUD.*\.jar$/i.test(f)); return jars.length > 0; } catch { return false; } };
  ipcMain.handle('bench:check', (_e, id) => { const p = profileById(id); if (!p) return null; return { hud: hudOk(p), hudAvailable: !!(p.loader === 'fabric' && /^26\.3/.test(p.version)), running: running.has(id), last: p.benchmark || null }; });
  ipcMain.handle('bench:start', async (_e, { id, steps }) => {
    const p = profileById(id); if (!p) throw new Error('Profil nicht gefunden');
    if (!hudOk(p)) {
      if (!(p.loader === 'fabric' && /^26\.3/.test(p.version))) throw new Error('Der Benchmark braucht LellekHUD – das gibt es mit Benchmark erst für 26.3 (Fabric)');
      await handlers['hud:set'](null, { id, on: true });
    }
    const dir = path.join(instanceDir(p), 'lellek'); await fsp.mkdir(dir, { recursive: true });
    await fsp.rm(path.join(dir, 'benchmark-result.json'), { force: true });
    await fsp.writeFile(path.join(dir, 'benchmark-request.json'), JSON.stringify({ steps: (steps || [6, 10, 16, 24]).map(Number) }));
    if (!running.has(id)) await handlers['launch'](null, id);
    watchBench(p);
    return { started: true };
  });
  const benchWatch = new Map();
  function watchBench(p) {
    clearInterval(benchWatch.get(p.id));
    const f = path.join(instanceDir(p), 'lellek', 'benchmark-result.json'); const t0 = Date.now();
    benchWatch.set(p.id, setInterval(async () => {
      if (Date.now() - t0 > 30 * 60000 || (!running.has(p.id) && Date.now() - t0 > 60000)) { clearInterval(benchWatch.get(p.id)); return; }
      try {
        const r = JSON.parse(await fsp.readFile(f, 'utf8')); clearInterval(benchWatch.get(p.id));
        const target = Number(store.settings.fpsTarget) || 60;
        const ok = r.results.filter(x => x.avg >= target && x.min >= target * 0.6);
        const rec = ok.length ? ok[ok.length - 1].rd : (r.results[0]?.rd || 8);
        p.benchmark = { at: r.at, results: r.results, recommend: rec, target, error: r.error }; saveStore();
        send('bench:result', { profileId: p.id, ...p.benchmark });
      } catch {}
    }, 2000));
  }
  ipcMain.handle('bench:apply', async (_e, { id, rd }) => {
    const p = profileById(id); if (!p) throw new Error('Profil nicht gefunden'); if (running.has(id)) throw new Error('Bitte erst Minecraft beenden');
    const o = ctx.readOpts(p); o.set('renderDistance', String(rd)); if (Number(rd) < 12) o.set('simulationDistance', String(Math.max(5, Math.min(Number(rd), 8)))); ctx.writeOpts(p, o); return true;
  });

  // =====================================================================
  // 6) Shader – Grafikkarte erkennen, Iris mitinstallieren
  // =====================================================================
  let gpuCache = null;
  ipcMain.handle('sys:gpu', async () => {
    if (gpuCache) return gpuCache;
    let names = [];
    try { const g = await app.getGPUInfo('complete'); names = (g.gpuDevice || []).map(d => d.driverVendor || '').concat([g.auxAttributes?.glRenderer || '']); } catch {}
    // Bevorzugt: was Minecraft selbst gemeldet hat (letztes Log)
    for (const p of store.profiles) { const m = /GPU: ([^(\n]+?)(\/PCIe| \(|$)/m.exec((p.lastGpu || '')); if (m) names.unshift(m[1]); }
    const name = names.find(n => /nvidia|geforce|rtx|gtx|radeon|rx |arc|intel|apple/i.test(n)) || names[0] || 'Unbekannt';
    const n = name.toLowerCase(); let tier = 'mid';
    if (/rtx\s?(40|50|30)[6-9]0|rx\s?(7[789]|9[07])\d\d|rx\s?6[89]\d\d|apple m[234] (pro|max|ultra)/.test(n)) tier = 'high';
    else if (/intel|uhd|iris|radeon\(tm\) graphics|radeon graphics|vega|610m|680m|780m|apple m1|mali|adreno/.test(n)) tier = 'low';
    gpuCache = { name: name.replace(/\(R\)|\(TM\)/gi, '').trim(), tier }; return gpuCache;
  });
  lineHooks.push((p, line) => { if (/\bGPU: /.test(line)) { p.lastGpu = line; } });
  // Shaderpacks brauchen Iris (Fabric) – automatisch mitinstallieren
  wrapHandler('browser:install', async (orig, e, a) => {
    const r = await orig(e, a);
    try {
      const p = a?.profileId && profileById(a.profileId);
      if (p && a.kind === 'shaderpacks' && p.loader === 'fabric') {
        const mods = enabledMods(p).join(' ').toLowerCase();
        if (!/iris/.test(mods)) { const v = pickVersion(await modrinthVersions('YL57xq9U', p, 'mods')); if (v) { await installModrinthVersion(p, 'mods', v); saveStore(); r.irisAdded = true; } }
      }
    } catch (err) { logLauncher('INFO', 'Iris nicht installiert: ' + err.message); }
    return r;
  });

  // =====================================================================
  // Gemeinsame Bausteine für Sync und Modpacks: Manifest bauen / anwenden
  // =====================================================================
  const hashCache = store.hashCache ??= {}; // sha1 → { projectId, versionId, title }
  async function buildManifest(p, kinds = ['mods', 'resourcepacks', 'shaderpacks']) {
    const items = [];
    for (const kind of kinds) {
      let files = []; try { files = (await fsp.readdir(kindDir(p.id, kind))).filter(f => /\.(jar|zip)(\.disabled)?$/i.test(f)); } catch {}
      for (const f of files) { if (/^LellekHUD/i.test(f)) continue; const full = path.join(kindDir(p.id, kind), f); items.push({ kind, file: f.replace(/\.disabled$/, ''), enabled: !f.endsWith('.disabled'), full, sha1: await sha1(full).catch(() => null) }); }
    }
    const unknown = items.filter(i => i.sha1 && !hashCache[i.sha1]).map(i => i.sha1);
    for (let k = 0; k < unknown.length; k += 200) {
      try {
        const r = await fetch(`${MR}/version_files`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'LellekClient' }, body: JSON.stringify({ hashes: unknown.slice(k, k + 200), algorithm: 'sha1' }), signal: withTimeout(20000) });
        const j = await r.json(); for (const [h, v] of Object.entries(j || {})) hashCache[h] = { projectId: v.project_id, versionId: v.id, title: v.name };
      } catch {}
    }
    for (const it of items) { const k = hashCache[it.sha1]; if (k) Object.assign(it, { projectId: k.projectId, versionId: k.versionId, title: k.title }); }
    saveStore();
    return items;
  }
  function collectFiles(p, { configs = true, options = true, maxEach = 64 * 1024, maxTotal = 600 * 1024 } = {}) {
    const out = []; let total = 0; const dir = instanceDir(p);
    const add = (rel) => { try { const b = fs.readFileSync(path.join(dir, rel)); if (b.length > maxEach || total + b.length > maxTotal) return; total += b.length; out.push({ path: rel.split(path.sep).join('/'), data: b.toString('base64') }); } catch {} };
    if (options) { add('options.txt'); add('servers.dat'); }
    if (configs) { const walk = (rel, depth) => { if (depth > 4) return; let ents = []; try { ents = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { return; } for (const e of ents) { const r = path.join(rel, e.name); if (e.isDirectory()) walk(r, depth + 1); else if (/\.(json5?|toml|properties|txt|cfg|yml|yaml|conf|ini|snbt)$/i.test(e.name)) add(r); } }; walk('config', 0); }
    return out;
  }
  async function applyManifest(p, mods, { log = () => {}, removeFiles = [] } = {}) {
    const res = { installed: [], missing: [], removed: [] };
    for (const f of removeFiles) { for (const kind of ['mods', 'resourcepacks', 'shaderpacks']) { for (const n of [f, f + '.disabled']) { const full = path.join(kindDir(p.id, kind), n); if (fs.existsSync(full)) { await fsp.rm(full, { force: true }); res.removed.push(f); } } } }
    let have = new Set(); for (const kind of ['mods', 'resourcepacks', 'shaderpacks']) { try { for (const f of fs.readdirSync(kindDir(p.id, kind))) have.add(f.replace(/\.disabled$/, '')); } catch {} }
    const todo = mods.filter(m => !have.has(m.file));
    let done = 0;
    await pool(todo, 4, async (m) => {
      try {
        if (!m.versionId) { res.missing.push(m.title || m.file); return; }
        const v = await getJson(`${MR}/version/${m.versionId}`);
        const file = m.kind === 'mods' ? pickFile(v, p.loader) : (v.files.find(f => f.primary) || v.files[0]);
        const dest = path.join(kindDir(p.id, m.kind || 'mods'), path.basename(file.filename) + (m.enabled === false ? '.disabled' : ''));
        await download(file.url, dest); res.installed.push(file.filename); if (m.projectId) (p.installed ??= {})[m.projectId] = path.basename(file.filename);
      } catch (e) { res.missing.push(m.title || m.file); log(`${m.title || m.file}: ${e.message}`); }
      send('launch:progress', { task: 'Mods werden geladen', percent: ++done / Math.max(1, todo.length) });
    });
    return res;
  }
  async function writeFiles(p, files) {
    const dir = instanceDir(p); let n = 0;
    for (const f of files || []) { const out = path.join(dir, f.path); if (!out.startsWith(dir) || /\.\./.test(f.path)) continue; await fsp.mkdir(path.dirname(out), { recursive: true }); await fsp.writeFile(out, Buffer.from(f.data, 'base64')); n++; }
    return n;
  }

  // =====================================================================
  // 7) Cloud-Sync über einen Cloud-Ordner (OneDrive, Google Drive, Dropbox …)
  // =====================================================================
  const syncRoot = () => store.settings.syncDir ? path.join(store.settings.syncDir, 'LellekClient-Sync') : null;
  ipcMain.handle('sync:pick', async () => {
    const r = await dialog.showOpenDialog(win(), { title: 'Cloud-Ordner für den Sync wählen (z. B. OneDrive oder Google Drive)', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null; store.settings.syncDir = r.filePaths[0]; saveStore(); return r.filePaths[0];
  });
  ipcMain.handle('sync:clear', () => { delete store.settings.syncDir; saveStore(); return null; });
  ipcMain.handle('sync:status', async () => {
    const root = syncRoot(); if (!root) return { dir: null };
    let remote = null; try { remote = JSON.parse(await fsp.readFile(path.join(root, 'sync.json'), 'utf8')); } catch {}
    const local = new Set(store.profiles.map(p => p.syncId || p.id));
    return { dir: store.settings.syncDir, lastPush: store.settings.syncLastPush || null, lastPull: store.settings.syncLastPull || null, remote: remote ? { at: remote.at, device: remote.device, instances: remote.instances.length, newHere: remote.instances.filter(i => !local.has(i.syncId)).map(i => i.name) } : null };
  });
  ipcMain.handle('sync:push', async () => {
    const root = syncRoot(); if (!root) throw new Error('Kein Cloud-Ordner gewählt');
    await fsp.mkdir(path.join(root, 'instances'), { recursive: true });
    let remote = { instances: [] }; try { remote = JSON.parse(await fsp.readFile(path.join(root, 'sync.json'), 'utf8')); } catch {}
    const byId = new Map(remote.instances.map(i => [i.syncId, i]));
    let n = 0;
    for (const p of store.profiles) {
      p.syncId ??= p.id; const items = await buildManifest(p);
      const own = items.filter(i => !i.projectId); const idir = path.join(root, 'instances', p.syncId); await fsp.mkdir(path.join(idir, 'files'), { recursive: true });
      for (const it of own) { try { await fsp.copyFile(it.full, path.join(idir, 'files', it.file)); } catch {} }
      const files = collectFiles(p, { maxTotal: 4 * 1024 * 1024, maxEach: 512 * 1024 });
      await fsp.writeFile(path.join(idir, 'files.json'), JSON.stringify(files));
      byId.set(p.syncId, { syncId: p.syncId, name: p.name, version: p.version, loader: p.loader || '', loaderVersion: p.loaderVersion || '', memory: p.memory, icon: p.icon || '', color: p.color || '', notes: p.notes || '', jvmArgs: p.jvmArgs || '', updated: Date.now(),
        mods: items.map(i => ({ kind: i.kind, file: i.file, enabled: i.enabled, projectId: i.projectId || null, versionId: i.versionId || null, title: i.title || i.file, own: !i.projectId })) });
      n++;
    }
    const s = store.settings; const settings = { theme: s.theme, memory: s.memory, notif: s.notif, gameMode: s.gameMode, gamePriority: s.gamePriority, optimizeJvm: s.optimizeJvm, fpsTarget: s.fpsTarget };
    const out = { at: Date.now(), device: os.hostname(), launcher: CLIENT_VERSION, instances: [...byId.values()], favorites: store.favorites || [], settings };
    await fsp.writeFile(path.join(root, 'sync.json.tmp'), JSON.stringify(out)); await fsp.rename(path.join(root, 'sync.json.tmp'), path.join(root, 'sync.json'));
    store.settings.syncLastPush = Date.now(); saveStore();
    return { instances: n };
  });
  ipcMain.handle('sync:pull', async (_e, { syncIds, settings: takeSettings } = {}) => {
    const root = syncRoot(); if (!root) throw new Error('Kein Cloud-Ordner gewählt');
    const remote = JSON.parse(await fsp.readFile(path.join(root, 'sync.json'), 'utf8'));
    const res = { created: [], updated: [], missing: [] };
    for (const ri of remote.instances) {
      if (syncIds && !syncIds.includes(ri.syncId)) continue;
      let p = store.profiles.find(x => (x.syncId || x.id) === ri.syncId);
      const isNew = !p;
      if (!p) { p = await newProfileFrom(ri.name, ri.version, ri.loader, ri.loaderVersion); Object.assign(p, { syncId: ri.syncId, memory: ri.memory, icon: ri.icon, color: ri.color, notes: ri.notes, jvmArgs: ri.jvmArgs }); }
      else { try { await tmSnapshotQuiet(p.id, 'Vor Cloud-Sync'); } catch {} }
      const r = await applyManifest(p, ri.mods.filter(m => !m.own));
      for (const m of ri.mods.filter(m => m.own)) { const src = path.join(root, 'instances', ri.syncId, 'files', m.file); const dest = path.join(kindDir(p.id, m.kind), m.file + (m.enabled ? '' : '.disabled')); if (fs.existsSync(src) && !fs.existsSync(dest) && !fs.existsSync(path.join(kindDir(p.id, m.kind), m.file))) { await fsp.copyFile(src, dest); r.installed.push(m.file); } }
      try { await writeFiles(p, JSON.parse(await fsp.readFile(path.join(root, 'instances', ri.syncId, 'files.json'), 'utf8'))); } catch {}
      if (p.loader === 'fabric') { try { await ensureFabricApi(p); } catch {} }
      (isNew ? res.created : res.updated).push(ri.name); res.missing.push(...r.missing);
    }
    if (takeSettings && remote.settings) { for (const [k, v] of Object.entries(remote.settings)) if (v !== undefined) store.settings[k] = v; if (remote.favorites?.length) store.favorites = remote.favorites; }
    store.settings.syncLastPull = Date.now(); saveStore(); send('profiles:changed', store.profiles);
    return res;
  });
  // automatisch hochladen, wenn ein Spiel endet (Einstellungen/Configs ändern sich meist im Spiel)
  closeHooks.push(() => { if (syncRoot() && store.settings.syncAuto !== false) setTimeout(() => handlers['sync:push'](null).catch(e => logLauncher('INFO', 'Sync: ' + e.message)), 5000); });

  // =====================================================================
  // 8 + 9) Modpacks teilen – mit automatischen Updates für alle, die es installiert haben
  // =====================================================================
  ipcMain.handle('pack:publish', async (_e, { id, name, desc, changelog, configs = true, options = false }) => {
    const p = profileById(id); if (!p) throw new Error('Profil nicht gefunden');
    const items = await buildManifest(p);
    const mods = items.filter(i => i.projectId).map(i => ({ projectId: i.projectId, versionId: i.versionId, file: i.file, title: i.title, kind: i.kind, enabled: i.enabled }));
    const notOnModrinth = items.filter(i => !i.projectId).map(i => i.file);
    const files = collectFiles(p, { configs, options });
    const r = await authed('POST', '/v1/packs', { code: p.packCode || undefined, name: name || p.name, desc, changelog, mc: p.version, loader: p.loader, loaderVersion: p.loaderVersion, icon: p.icon, memory: p.memory, mods, files });
    p.packCode = r.code; p.packRev = r.rev; saveStore();
    return { code: r.code, rev: r.rev, mods: mods.length, files: files.length, notOnModrinth };
  });
  ipcMain.handle('pack:mine', () => authed('GET', '/v1/packs'));
  ipcMain.handle('pack:unpublish', async (_e, code) => { await authed('DELETE', `/v1/packs/${code}`); for (const p of store.profiles) if (p.packCode === code) { delete p.packCode; delete p.packRev; } saveStore(); return true; });
  ipcMain.handle('pack:preview', async (_e, code) => { const c = String(code).trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); const p = await pub('GET', `/v1/packs/${c}`); return { code: c, name: p.name, desc: p.desc, mc: p.mc, loader: p.loader, ownerName: p.ownerName, rev: p.rev, updated: p.updated, mods: p.mods.length, files: p.files.length, installs: p.installs, changelog: p.changelog, installedAs: store.profiles.find(x => x.packSub?.code === c)?.id || null }; });
  async function installPack(code, existing) {
    const pk = await pub('GET', `/v1/packs/${code}?install=1`);
    let p = existing;
    if (!p) { p = await newProfileFrom(pk.name, pk.mc, pk.loader, pk.loaderVersion); Object.assign(p, { icon: pk.icon || '📦', memory: pk.memory || 4 }); }
    else { try { await tmSnapshotQuiet(p.id, `Vor Modpack-Update ${pk.name}`); } catch {} }
    const old = p.packSub?.files || [];
    const keep = new Set(pk.mods.map(m => m.file));
    const res = await applyManifest(p, pk.mods, { removeFiles: old.filter(f => !keep.has(f)) });
    await writeFiles(p, pk.files);
    if (p.loader === 'fabric') { try { await ensureFabricApi(p); } catch {} }
    if (existing && (existing.loaderVersion !== pk.loaderVersion || existing.version !== pk.mc)) { p.version = pk.mc; p.loaderVersion = pk.loaderVersion; }
    p.packSub = { code, rev: pk.rev, owner: pk.ownerName, files: pk.mods.map(m => m.file), updated: pk.updated, auto: p.packSub?.auto !== false };
    saveStore(); send('profiles:changed', store.profiles);
    return { id: p.id, name: p.name, rev: pk.rev, ...res, changelog: pk.changelog };
  }
  ipcMain.handle('pack:install', async (_e, code) => { const c = String(code).trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); const ex = store.profiles.find(x => x.packSub?.code === c); return installPack(c, ex || null); });
  async function checkPackUpdates(only) {
    const out = [];
    for (const p of store.profiles.filter(x => x.packSub && (!only || x.id === only))) {
      try { const r = await pub('GET', `/v1/packs/${p.packSub.code}/rev`); if (r.rev > p.packSub.rev) out.push({ id: p.id, name: p.name, code: p.packSub.code, from: p.packSub.rev, to: r.rev, auto: p.packSub.auto !== false }); } catch {}
    }
    return out;
  }
  ipcMain.handle('pack:checkUpdates', () => checkPackUpdates());
  ipcMain.handle('pack:update', async (_e, id) => { const p = profileById(id); if (!p?.packSub) throw new Error('Keine Modpack-Instanz'); if (running.has(id)) throw new Error('Bitte erst Minecraft beenden'); return installPack(p.packSub.code, p); });
  ipcMain.handle('pack:setAuto', (_e, { id, auto }) => { const p = profileById(id); if (p?.packSub) { p.packSub.auto = !!auto; saveStore(); } return true; });
  // vor dem Start automatisch aktualisieren
  wrapHandler('launch', async (orig, e, id, server) => {
    const p = profileById(id);
    if (p?.packSub && p.packSub.auto !== false && !running.has(id)) {
      try { const ups = await Promise.race([checkPackUpdates(id), new Promise(r => setTimeout(() => r([]), 6000))]); if (ups.length) { const r = await installPack(p.packSub.code, p); send('pack:updated', { profileId: id, name: p.name, rev: r.rev, installed: r.installed.length, removed: r.removed.length, changelog: r.changelog }); } }
      catch (err) { logLauncher('INFO', 'Modpack-Update übersprungen: ' + err.message); }
    }
    return orig(e, id, server);
  });
  setTimeout(async () => { const ups = await checkPackUpdates().catch(() => []); if (ups.length) send('pack:updates', ups); }, 15000);

  // =====================================================================
  // 12) Gemeinsame Welten – e4mc macht „Im LAN öffnen“ übers Internet erreichbar
  // =====================================================================
  const E4MC = 'qANg5Jrr';
  ipcMain.handle('world:shareStart', async (_e, { id, world }) => {
    const p = profileById(id); if (!p) throw new Error('Profil nicht gefunden');
    if (!p.loader) throw new Error('Gemeinsame Welten brauchen eine Instanz mit Fabric, Forge oder NeoForge');
    if (running.has(id)) throw new Error('Bitte erst Minecraft beenden – e4mc wird vor dem Start installiert');
    const has = enabledMods(p).some(f => /e4mc/i.test(f));
    if (!has) {
      let v = null; try { v = pickVersion(await modrinthVersions(E4MC, p, 'mods')); } catch {}
      if (!v) throw new Error(`e4mc gibt es für ${p.version} (${p.loader}) noch nicht – gemeinsame Welten gehen hier leider nicht`);
      await installModrinthVersion(p, 'mods', v); saveStore();
    }
    p.shareWorldPending = Date.now(); saveStore();
    await handlers['launch'](null, id, world ? 'world:' + world : undefined);
    return { installed: !has };
  });
  lineHooks.push((p, line) => {
    const m = /([a-z0-9-]+\.[a-z0-9-]+\.e4mc\.link|[a-z0-9-]+\.e4mc\.link)/i.exec(line);
    if (m && /e4mc/i.test(line)) { p.sharedWorld = { address: m[1].toLowerCase(), at: Date.now() }; send('world:shared', { profileId: p.id, address: m[1].toLowerCase(), version: p.version, loader: p.loader }); }
  });
  closeHooks.push(({ profileId }) => { const p = profileById(profileId); if (p?.sharedWorld) { delete p.sharedWorld; send('world:shareEnded', { profileId }); } });

  // =====================================================================
  // 14) Absturzberichte – anonym, nur mit Zustimmung
  // =====================================================================
  const anon = (s) => String(s || '')
    .replace(/[A-Z]:\\Users\\[^\\\s]+/gi, 'C:\\Users\\***').replace(/\/(home|Users)\/[^/\s]+/g, '/$1/***')
    .replace(/(--accessToken|--uuid|--username|--xuid|--clientId)\s+\S+/g, '$1 ***').replace(/\b[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/Setting user: \S+/g, 'Setting user: ***').replace(/eyJ[A-Za-z0-9._-]{20,}/g, '<token>');
  const lastCrash = new Map();
  closeHooks.push(({ profileId, code, analysis }) => {
    const p = profileById(profileId); if (!p || !code) return;
    const name = ctx.currentAuth?.profile?.name;
    let lines = logLines(profileId).slice(-160).join('\n'); if (name) lines = lines.split(name).join('***');
    const report = { launcher: CLIENT_VERSION, mc: p.version, loader: `${p.loader || 'vanilla'} ${p.loaderVersion || ''}`.trim(), os: `${process.platform} ${os.release()}`, java: '', code,
      cause: analysis?.title || analysis?.cause || analysis?.summary || '', mods: enabledMods(p), excerpt: anon(lines).slice(-12000), install: store.settings.installId || '' };
    lastCrash.set(profileId, report);
    const mode = store.settings.crashReports || 'ask';
    if (mode === 'always') sendCrash(report).catch(() => {});
    else if (mode === 'ask') send('crash:ask', { profileId, name: p.name, code, cause: report.cause });
  });
  store.settings.installId ??= require('crypto').randomBytes(6).toString('hex');
  async function sendCrash(r) { return pub('POST', '/v1/crash', r); }
  ipcMain.handle('crash:send', async (_e, { profileId, remember }) => { if (remember) { store.settings.crashReports = 'always'; saveStore(); } const r = lastCrash.get(profileId); if (!r) throw new Error('Kein Bericht vorhanden'); await sendCrash(r); lastCrash.delete(profileId); return true; });
  ipcMain.handle('crash:preview', (_e, profileId) => lastCrash.get(profileId) || null);

  ctx.v33 = { buildManifest, collectFiles, applyManifest, anon, checkPackUpdates };
  if (globalThis.__lellekTest) globalThis.__lellekTest.v33 = ctx.v33;
};
