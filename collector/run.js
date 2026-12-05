// Kullanım: node collector/run.js cloud | pc [--gece] [--only ih,mm]
// cloud: GitHub Actions'ta düz HTTP ile okur.  pc: bilgisayardaki Chrome/Edge ile okur ve sonucu GitHub'a gönderir.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SOURCES, gece, Blocked } from "./sources.js";
import { nowISO, sleep, writeJSON, isGeceWindow, ROOT } from "./util.js";

const runner = process.argv[2] === "pc" ? "pc" : "cloud";
const args = process.argv.slice(3);
const onlyArg = args.find(a => a.startsWith("--only="));
const PLAN = { cloud: ["ggt", "gg", "izle", "ih", "mm"], pc: ["izle", "ih", "mm", "it", "sn", "vt"] };
// Bulut sadece düz istek atar; bot doğrulaması çıkan site atlanır (korumayı aşmaya çalışılmaz).
const keys = onlyArg ? onlyArg.slice(7).split(",") : PLAN[runner];
const doGece = args.includes("--gece") || isGeceWindow();
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---- okuyucular ----
async function httpGetter() {
  let last = 0;
  return async url => {
    const wait = 1200 - (Date.now() - last); if (wait > 0) await sleep(wait); // siteye nazik ol
    last = Date.now();
    // Geçici sunucu hatalarında (5xx, bağlantı kopması) 3 kez dene
    for (let i = 0; ; i++) {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
      try {
        const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "user-agent": UA, "accept-language": "tr-TR,tr;q=0.9,en;q=0.6", accept: "text/html,application/xhtml+xml" } });
        const html = await r.text();
        if (r.status >= 500 && r.status !== 503 && i < 2) { await sleep(6000 * (i + 1)); continue; }
        return { status: r.status, html, url: r.url };
      } catch (e) { if (i >= 2) throw e; await sleep(6000 * (i + 1)); }
      finally { clearTimeout(t); }
    }
  };
}
let browser;
async function browserGetter() {
  const { chromium } = await import("playwright-core");
  const profile = path.join(os.homedir(), ".donanim-ofisi", "tarayici");
  fs.mkdirSync(profile, { recursive: true });
  // Gerçek Chrome/Edge, kendi profiliyle. Varsayılan: pencere ekran dışında açılır (görev çubuğunda kısa süre görünür).
  // GORUNUR=1 ile pencere ekranda açılır: bir siteye ilk kez elle girip doğrulamayı kendin geçmek için.
  const args = process.env.GORUNUR ? [] : ["--window-position=-2400,-2400", "--window-size=1280,900"];
  for (const channel of ["chrome", "msedge"]) {
    try { browser = await chromium.launchPersistentContext(profile, { channel, headless: false, args, locale: "tr-TR", viewport: { width: 1280, height: 900 } }); log("tarayıcı:", channel); break; }
    catch (e) { log(channel, "açılamadı:", e.message.split("\n")[0]); }
  }
  if (!browser) throw new Error("Chrome veya Edge bulunamadı");
  const page = browser.pages()[0] || await browser.newPage();
  return async url => {
    const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(e => ({ status: () => 0, err: e }));
    let html = await page.content().catch(() => "");
    // Cloudflare ara sayfası kendiliğinden geçerse bekle (en fazla 20 sn); geçmezse atla
    for (let i = 0; i < 10 && /cf_chl_opt|Just a moment|Bir dakika lütfen/i.test(html); i++) { await sleep(2000); html = await page.content().catch(() => ""); }
    await sleep(800);
    html = await page.content().catch(() => html);
    return { status: resp?.status?.() ?? 0, html, url: page.url() };
  };
}

// ---- çalıştır ----
const out = { at: nowISO(), runner, sites: {} };
const get = runner === "pc" ? await browserGetter() : await httpGetter();
async function scan(src, g) {
  const site = { ok: false, systems: [], parts: [] };
  try {
    site.systems = await src.systems(g);
    if (src.parts) site.parts = await src.parts(g);
    site.ok = true;
    site.note = `${site.systems.length} sistem${src.parts ? `, ${site.parts.length} parça` : ""}${src.lastNote ? ` (${src.lastNote})` : ""}`;
  } catch (e) {
    site.state = e instanceof Blocked ? "blocked" : "error";
    site.note = e.message.split("\n")[0].slice(0, 200);
  }
  return site;
}
for (const k of keys) {
  const src = SOURCES[k];
  if (!src) continue;
  const t0 = Date.now();
  let site = await scan(src, get);
  site.ms = Date.now() - t0;
  out.sites[k] = site;
  log(k, site.ok ? "OK" : site.state, site.note);
}
if (doGece) {
  try { out.gece = { at: nowISO(), ok: true, items: await gece.run(get) }; log("gece OK", out.gece.items.length); }
  catch (e) { out.gece = { at: nowISO(), ok: false, note: e.message.split("\n")[0] }; log("gece", out.gece.note); }
}
if (browser) await browser.close().catch(() => {});

const file = `raw/${runner}.json`;
writeJSON(file, out);
log("yazıldı:", file);

// ---- bilgisayar: sonucu GitHub'a gönder (bilgisayardaki git oturumuyla; token gerekmez) ----
// Bilgisayardaki klasör GitHub'ın aynası: en güncel hale getir, sadece data/raw/pc.json'u yaz, gönder.
if (runner === "pc" && !process.env.GONDERME) {
  const { execFileSync } = await import("node:child_process");
  const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { stdio: "pipe" }).toString().trim();
  const target = path.join(ROOT, "data", file);
  const content = fs.readFileSync(target);
  for (let i = 0; i < 4; i++) {
    try {
      try { git("rebase", "--quit"); } catch {}
      git("fetch", "-q", "origin", "main");
      git("reset", "-q", "--hard", "origin/main");
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
      git("add", `data/${file}`);
      git("-c", "user.name=ofis-pc", "-c", "user.email=ofis-pc@users.noreply.github.com", "commit", "-q", "-m", `bilgisayar taraması ${out.at.slice(0, 16)}`);
      git("push", "-q", "origin", "HEAD:main");
      log("GitHub'a gönderildi");
      process.exit(0);
    } catch (e) { log("gönderim denemesi", i + 1, String(e.stderr || e.message).slice(0, 300)); await sleep(5000); }
  }
  process.exit(1);
}
