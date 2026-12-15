// 3.3: Cloud-Sync (hoch/runter), Modpack-Manifest, Absturzbericht-Anonymisierung, Benchmark-Anfrage
const path = require('path'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const sha = (b) => crypto.createHash('sha1').update(b).digest('hex');
const MODRINTH_JAR = Buffer.from('sodium-inhalt'), OWN_JAR = Buffer.from('eigene-mod');
const cloud = fs.mkdtempSync(path.join(os.tmpdir(), 'lellek-cloud-'));
const fetchStub = async (url, opt = {}) => {
  const u = String(url);
  if (u.endsWith('/version_files')) { const hashes = JSON.parse(opt.body).hashes; const out = {}; if (hashes.includes(sha(MODRINTH_JAR))) out[sha(MODRINTH_JAR)] = { project_id: 'AANobbMI', id: 'VER1', name: 'Sodium 0.9' }; return new Response(JSON.stringify(out)); }
  if (u.endsWith('/version/VER1')) return new Response(JSON.stringify({ id: 'VER1', project_id: 'AANobbMI', files: [{ filename: 'sodium.jar', url: 'https://cdn.example/sodium.jar', primary: true }], dependencies: [] }));
  if (u.includes('cdn.example/sodium.jar')) return new Response(MODRINTH_JAR, { headers: { 'content-length': String(MODRINTH_JAR.length) } });
  return new Response('{}');
};
const h = require('./harness')({ fetch: fetchStub, store: { profiles: [{ id: 'p1', name: 'Sync-Test', version: '26.3', loader: 'fabric', loaderVersion: '0.20.1', memory: 6, notes: 'Notiz', installed: {} }], accounts: [], settings: { syncDir: cloud } } });
(async () => {
  const inst = path.join(h.DATA, 'instances', 'p1');
  fs.mkdirSync(path.join(inst, 'mods'), { recursive: true }); fs.mkdirSync(path.join(inst, 'config'), { recursive: true });
  fs.writeFileSync(path.join(inst, 'mods', 'sodium.jar'), MODRINTH_JAR); fs.writeFileSync(path.join(inst, 'mods', 'eigene.jar.disabled'), OWN_JAR);
  fs.writeFileSync(path.join(inst, 'config', 'sodium.json'), '{"a":1}'); fs.writeFileSync(path.join(inst, 'options.txt'), 'renderDistance:14\n');
  const r = await h.call('sync:push'); h.ok(r.instances === 1, 'Sync: hochgeladen');
  const remote = JSON.parse(fs.readFileSync(path.join(cloud, 'LellekClient-Sync', 'sync.json'), 'utf8'));
  const mods = remote.instances[0].mods;
  h.ok(mods.find(m => m.file === 'sodium.jar')?.versionId === 'VER1' && mods.find(m => m.file === 'eigene.jar')?.own === true, 'Sync: Modrinth-Mods als Verweis, eigene Mods als Datei');
  // „zweiter PC“: Instanz lokal löschen, dann aus der Cloud holen
  await h.call('profiles:delete', 'p1');
  const pr = await h.call('sync:pull', {}); h.ok(pr.created.length === 1, 'Sync: Instanz auf neuem PC angelegt');
  await new Promise(r => setTimeout(r, 600));
  const np = JSON.parse(fs.readFileSync(path.join(h.DATA, 'lellek.json'), 'utf8')).profiles.find(p => p.syncId === 'p1');
  h.ok(np && np.memory === 6 && np.notes === 'Notiz', 'Sync: Einstellungen der Instanz übernommen');
  const nd = path.join(h.DATA, 'instances', np.id);
  h.ok(fs.existsSync(path.join(nd, 'mods', 'sodium.jar')) && fs.existsSync(path.join(nd, 'mods', 'eigene.jar.disabled')), 'Sync: Mods geladen/kopiert, deaktivierte bleiben aus');
  h.ok(fs.readFileSync(path.join(nd, 'config', 'sodium.json'), 'utf8') === '{"a":1}' && fs.readFileSync(path.join(nd, 'options.txt'), 'utf8').includes('renderDistance:14'), 'Sync: Configs und Spiel-Einstellungen übernommen');
  // Benchmark-Anfrage nur mit LellekHUD
  const bc = await h.call('bench:check', np.id); h.ok(bc && bc.hud === false && bc.hudAvailable === true, 'Benchmark: erkennt fehlendes LellekHUD (26.3 verfügbar)');
  // Anonymisierung
  const a = globalThis.__lellekTest.v33.anon('C:\\Users\\const\\AppData x --accessToken abc.def --uuid 0123456789abcdef0123456789abcdef Setting user: SujucDerBreite eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0');
  h.ok(!/const|abc\.def|0123456789abcdef|SujucDerBreite|eyJhbGci/.test(a), 'Absturzbericht: Benutzerordner, Token, UUID und Name entfernt');
  fs.rmSync(cloud, { recursive: true, force: true });
  h.done();
})().catch(e => { console.error(e); process.exit(1); });
