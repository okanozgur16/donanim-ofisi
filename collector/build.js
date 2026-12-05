// Ham tarama sonuçlarını birleştirir, fiyat geçmişini tutar, montaj hesabını ve kararı üretir,
// site için data/state.json yazar ve önemli değişiklikte telefona bildirim atar. Yapay zekâ kullanmaz.
import { readJSON, writeJSON, trDate, trParts, nowISO, tl, isDual32 } from "./util.js";
import { SITE_NAMES, SOURCES, classifyPart } from "./sources.js";
import { flagsFor } from "./util.js";

const NOW = new Date();
const TODAY = trDate(NOW);
const SITE_URL = process.env.SITE_URL || "https://okanozgur16.github.io/donanim-ofisi/";
const db = readJSON("db.json", { systems: {}, parts: {}, applied: {}, siteStatus: {}, market: {}, log: [], sent: {}, news: null, gece: null });
const prev = readJSON("state.json", null);
const raws = ["cloud", "pc"].map(r => readJSON(`raw/${r}.json`, null)).filter(Boolean);
const msgs = [], alerts = [];
const hoursSince = s => s ? (NOW - new Date(s)) / 36e5 : 1e9;
const pct = (a, b) => (b ? (a - b) / b * 100 : 0);
const fmtPct = p => `${p > 0 ? "+" : ""}${p.toFixed(1).replace(".", ",")}%`;
function upsertHist(h, d, p) {
  if (!p) return h;
  const last = h[h.length - 1];
  if (last && last.d === d) last.p = p; else h.push({ d, p });
  return h.slice(-400);
}
const histAt = (h, daysAgo) => { const cut = trDate(new Date(NOW - daysAgo * 864e5)); let v = null; for (const e of h) if (e.d <= cut) v = e.p; return v; };

// ---------- 1) Siteleri uygula ----------
for (const key of Object.keys(SITE_NAMES)) {
  const tries = raws.filter(r => r.sites?.[key]).map(r => ({ ...r.sites[key], at: r.at, runner: r.runner })).sort((a, b) => (a.at < b.at ? 1 : -1));
  if (!tries.length) continue;
  const last = tries[0], lastOk = tries.find(t => t.ok);
  const via = r => (r.runner === "pc" ? "bilgisayardan" : "buluttan");
  const prevS = db.siteStatus[key] || {};
  const okAt = lastOk?.at || prevS.lastOk || null, okVia = lastOk?.runner || prevS.via;
  const fresh = okAt && hoursSince(okAt) < 48;   // tek başarısız deneme siteyi "okunamıyor" yapmaz
  db.siteStatus[key] = {
    key, name: SITE_NAMES[key], via: okVia,
    state: fresh ? (okVia === "pc" ? "local" : "ok") : "blocked",
    lastOk: okAt,
    note: (lastOk ? `Son canlı okuma ${lastOk.at.slice(5, 16).replace("T", " ")} UTC, ${via(lastOk)}: ${lastOk.note}` : okAt ? `Son canlı okuma ${okAt.slice(5, 16).replace("T", " ")} UTC` : "Henüz okunamadı") +
      (!last.ok ? ` · Son deneme (${via(last)}): ${last.note}` : ""),
  };
  if (!lastOk || db.applied[key] === lastOk.at) continue;
  const store = SOURCES[key].store || "__yok__", d = trDate(new Date(lastOk.at));
  const seen = new Set();
  let up = 0, down = 0, fresh2 = 0;
  for (const s of lastOk.systems) {
    seen.add(s.id);
    const p = db.systems[s.id];
    if (p?.price && s.price) { if (s.price < p.price) down++; else if (s.price > p.price) up++; }
    if (!p) fresh2++;
    if (p?.price && s.price && s.price <= p.price * 0.97 && isDual32(s) && !s.watched) alerts.push({ k: `drop-${s.id}-${s.price}`, t: `${s.name} (${s.store}) ${tl(p.price)} → ${tl(s.price)} (${fmtPct(pct(s.price, p.price))})` });
    if (s.watched && p?.price && s.price && s.price !== p.price) alerts.push({ k: `izle-${s.id}-${s.price}`, t: `İzlenen: ${s.name.slice(0, 60)} (${s.store}) ${tl(p.price)} → ${tl(s.price)} (${fmtPct(pct(s.price, p.price))})` });
    db.systems[s.id] = { ...s, watched: s.watched || p?.watched, history: upsertHist(p?.history || [], d, s.price), firstSeen: p?.firstSeen || lastOk.at, seenAt: lastOk.at, checkedBy: lastOk.runner, missing: false };
  }
  for (const [id, s] of Object.entries(db.systems)) {
    if (s.store !== store || seen.has(id) || s.watched) continue;   // izlenenlerin tazeliğini kendi kaynağı belirler
    s.missing = true;
    if (hoursSince(s.seenAt) > 24 * 14) delete db.systems[id];
  }
  if (Array.isArray(lastOk.parts) && SOURCES[key].parts) {
    const pseen = new Set();
    for (const p of lastOk.parts) {
      pseen.add(p.id);
      const o = db.parts[p.id];
      db.parts[p.id] = { ...p, history: upsertHist(o?.history || [], d, p.price), seenAt: lastOk.at, missing: false };
    }
    for (const [id, p] of Object.entries(db.parts)) {
      if (p.store !== store || pseen.has(id)) continue;
      p.missing = true;
      if (hoursSince(p.seenAt) > 24 * 10) delete db.parts[id];
    }
  }
  db.applied[key] = lastOk.at;
  msgs.push(`${SITE_NAMES[key]} ${via(lastOk)}: ${lastOk.note}${up || down ? ` · ${down} düşüş, ${up} zam` : ""}${fresh2 && db.log.length ? ` · ${fresh2} yeni` : ""}`);
}
for (const r of raws) if (r.gece?.ok && (!db.gece || r.gece.at > db.gece.at)) db.gece = r.gece;

// Kurallar değişince eski kayıtları da düzelt: hatalı adlı sistemleri at, parçaları yeniden sınıfla, uyarıları yenile
for (const [id, s] of Object.entries(db.systems)) {
  if (/^(karşılaştır|incele|sepete ekle)$/i.test(s.name || "")) { delete db.systems[id]; continue; }
  const keep = (s.flags || []).filter(f => /PSU markası/.test(f));
  s.flags = [...new Set([...flagsFor(s), ...keep])];
}
for (const [id, p] of Object.entries(db.parts)) if (classifyPart(p.name)?.key !== p.key) delete db.parts[id];

// ---------- 2) Güncel listeler ----------
const live = s => !s.missing && s.inStock !== false && s.price;
const systems = Object.values(db.systems);
const parts = Object.values(db.parts);
const cheapestPart = key => parts.filter(p => p.key === key && live(p)).sort((a, b) => a.price - b.price)[0];

// Piyasa: her parça türünün en ucuz canlı fiyatı (günlük)
const MARKET = { RAM: ["ram-2x16"], SSD: ["ssd-1tb"], GPU: ["gpu-5070", "gpu-5070ti"], CPU: ["cpu-7800x3d", "cpu-9800x3d"] };
const LABEL = { "ram-2x16": "RAM 32 GB (2x16) DDR5", "ssd-1tb": "SSD 1 TB NVMe", "gpu-5070": "RTX 5070", "gpu-5070ti": "RTX 5070 Ti", "cpu-7800x3d": "Ryzen 7 7800X3D", "cpu-9800x3d": "Ryzen 7 9800X3D", "cpu-7500x3d": "Ryzen 5 7500X3D", "mobo-am5": "AM5 anakart", "psu-gold": "750-850W Gold PSU", cooler: "İşlemci soğutucu", case: "ATX kasa" };
for (const key of Object.keys(LABEL)) { const c = cheapestPart(key); if (c) db.market[key] = upsertHist(db.market[key] || [], TODAY, c.price); }
const trend = {}, marketRows = [];
for (const [cat, keys] of Object.entries(MARKET)) {
  const ch = keys.map(k => { const h = db.market[k] || []; const now = h.at(-1)?.p, w = histAt(h, 7) ?? h[0]?.p; return now && w ? pct(now, w) : null; }).filter(v => v != null);
  const avg = ch.length ? ch.reduce((a, b) => a + b, 0) / ch.length : 0;
  trend[cat] = !ch.length ? "flat" : avg > 2 ? "up" : avg < -2 ? "down" : "flat";
}
for (const key of Object.keys(LABEL)) {
  const h = db.market[key] || []; if (!h.length) continue;
  const now = h.at(-1).p, w = histAt(h, 7), m = histAt(h, 30), c = cheapestPart(key);
  marketRows.push({ h: LABEL[key], t: `en ucuz ${tl(now)}${c ? ` (${c.store})` : ""}${w ? ` · 7 gün ${fmtPct(pct(now, w))}` : ""}${m ? ` · 30 gün ${fmtPct(pct(now, m))}` : ""}`, src: c?.url });
}

// ---------- 3) Montaj Masası ----------
const BUILDS = [
  { id: "b1-7800x3d-5070", title: "7800X3D + RTX 5070 · parça parça", cpu: "cpu-7800x3d", gpu: "gpu-5070", oemCpu: "7800X3D", oemGpu: "RTX 5070" },
  { id: "b2-7800x3d-5070ti", title: "7800X3D + RTX 5070 Ti · parça parça", cpu: "cpu-7800x3d", gpu: "gpu-5070ti", oemCpu: "7800X3D", oemGpu: "RTX 5070 Ti" },
  { id: "b3-9800x3d-5070ti", title: "9800X3D + RTX 5070 Ti · parça parça", cpu: "cpu-9800x3d", gpu: "gpu-5070ti", oemCpu: "9800X3D", oemGpu: "RTX 5070 Ti" },
];
const NOTE = { "ram-2x16": "BIOS'ta EXPO ile 6000 MHz'e ayarla (X3D için ideal)", cooler: "Kasaya sığdığını (yükseklik / radyatör yeri) kontrol et", case: "Ekran kartı uzunluğunun sığdığını kontrol et", "psu-gold": "5070 Ti için NVIDIA önerisi 750W" };
const builds = BUILDS.map(b => {
  const list = [b.cpu, "mobo-am5", b.gpu, "ram-2x16", "ssd-1tb", "psu-gold", "cooler", "case"].map(k => {
    const c = cheapestPart(k);
    const cat = ({ "mobo-am5": "Anakart", "ram-2x16": "RAM", "ssd-1tb": "SSD", "psu-gold": "Güç kaynağı", cooler: "Soğutucu", case: "Kasa" }[k]) || (k.startsWith("cpu") ? "İşlemci" : "Ekran kartı");
    return c ? { cat, name: c.name, price: c.price, store: c.store, url: c.url, note: NOTE[k] } : { cat, name: "Canlı fiyat bulunamadı", price: null, store: "", note: "Toplama dahil değil" };
  });
  const total = list.reduce((a, p) => a + (p.price || 0), 0);
  const missing = list.filter(p => !p.price).length;
  const oem = systems.filter(s => live(s) && (s.cpu || "").includes(b.oemCpu) && s.gpu === b.oemGpu && isDual32(s)).sort((a, c) => a.price - c.price)[0];
  const diff = oem ? oem.price - total : null;
  return {
    id: b.id, title: b.title, parts: list, total, missing, checkedAt: nowISO(),
    oemName: oem?.name, oemPrice: oem?.price, oemStore: oem?.store, oemUrl: oem?.url,
    note: !oem ? "Aynı sınıfta 2x16 GB'lık canlı hazır sistem yok." :
      `${missing ? `${missing} parçanın fiyatı okunamadı; ` : ""}Parça parça ${tl(total)}, en ucuz hazır ${oem.name} (${oem.store}) ${tl(oem.price)}: ${diff > 0 ? `parça parça ${tl(diff)} ucuz` : `hazır ${tl(-diff)} ucuz`}.`,
  };
});

// ---------- 4) Karar ----------
const okSites = Object.values(db.siteStatus).filter(s => s.state !== "blocked");
const blocked = Object.values(db.siteStatus).filter(s => s.state === "blocked").map(s => s.name);
const pool = gpu => systems.filter(s => live(s) && s.gpu === gpu && isDual32(s)).sort((a, b) => a.price - b.price);
const ti = pool("RTX 5070 Ti"), non = pool("RTX 5070");
const specLine = s => [s.cpu, s.gpu, s.ram, s.mobo, s.ssd].filter(Boolean).join(" · ");
const checkFor = s => {
  const c = [];
  if (!s.psu) c.push("güç kaynağının marka ve modelini sor");
  else if (/bronze/i.test(s.psu) || (s.flags || []).includes("PSU markası yazmıyor")) c.push(`PSU (${s.psu}) markasını sor, mümkünse markalı Gold iste`);
  if (!s.mobo) c.push("anakart modelini sor (RAM ve M.2 yuvası sayısı için)");
  if (!s.ramMods) c.push("RAM'in 2x16 olduğunu doğrulat");
  return c.length ? c.join("; ") + "." : "Sayfadaki parça listesini sepete eklemeden önce bir kez daha kontrol et.";
};
const minOf = (h, days) => { const cut = trDate(new Date(NOW - days * 864e5)); const v = h.filter(e => e.d >= cut).map(e => e.p); return v.length ? Math.min(...v) : null; };
const box = (s, others, build, isTi) => s && {
  name: s.name, store: s.store, spec: specLine(s), price: s.price, url: s.url,
  why: [
    `Canlı verideki en ucuz ${isTi ? "5070 Ti" : "5070"} + X3D + 32 GB (2x16) sistem`,
    others[0] ? `Sonraki en ucuz ${others[0].name} (${others[0].store}) ${tl(others[0].price - s.price)} daha pahalı` : null,
    build && build.total && !build.missing ? (build.total > s.price ? `Aynı sınıfı parça parça toplamaktan ${tl(build.total - s.price)} ucuz` : `Parça parça toplamak ${tl(s.price - build.total)} daha ucuz (Montaj Masası)`) : null,
    isTi ? "16 GB VRAM 2K/4K'da uzun vadede daha güvenli" : "12 GB VRAM 2K için yeterli, 4K'da sınırda",
    s.inst ? `Taksit: ${s.inst}` : null,
  ].filter(Boolean),
  check: checkFor(s),
};
const pick = ti[0], alt = non[0];
const { wd, h } = trParts(NOW);
let timing = "takip", timingWhy = "";
if (wd === "Thu" || (wd === "Fri" && h < 22)) { timing = "bekle"; timingWhy = "Cuma 22:00'de incehesap Gaming Gecesi var; indirime bakmadan alma."; }
else if (pick) {
  const ph = db.systems[pick.id]?.history || [];
  const low14 = minOf(ph, 14), w = histAt(ph, 7);
  const atLow = ph.length >= 3 && pick.price <= low14;
  if (atLow && ((w && pick.price < w) || trend.RAM === "up" || trend.GPU === "up")) { timing = "al"; timingWhy = "Fiyat son 14 günün en düşüğünde" + (trend.RAM === "up" || trend.GPU === "up" ? " ve parça fiyatları yükseliyor." : "."); }
  else timingWhy = ph.length < 7 ? "Fiyat geçmişi henüz kısa; birkaç gün daha izle." : "Fiyat son 2 haftanın en düşüğünde değil.";
}
const singles = systems.filter(s => live(s) && /5070/.test(s.gpu || "") && (s.ramGB || 0) < 32).sort((a, b) => a.price - b.price);
const avoid = [];
if (singles.length) avoid.push({ name: `Tek 16 GB RAM'li paketler (${singles.length} adet, ${singles.slice(0, 3).map(s => s.name).join(", ")}…)`, why: `${tl(singles[0].price)}'den başlıyor ama tek modül; X3D'de çift kanal kaybı ve sonradan ~20 bin TL RAM masrafı.` });
for (const s of systems.filter(s => live(s) && /5070/.test(s.gpu || "") && isDual32(s) && (s.flags || []).some(f => /PSU/.test(f))).sort((a, b) => a.price - b.price).slice(0, 2))
  if (s !== pick && s !== alt) avoid.push({ name: `${s.name} (${s.store})`, why: (s.flags || []).join(", ") });
const mDiffs = builds.filter(b => b.oemPrice && !b.missing).map(b => ({ b, d: b.oemPrice - b.total }));
// Karar ana iki sınıfa göre (7800X3D + 5070 / 5070 Ti); 9800X3D sınıfı bilgi amaçlı
const manualWin = mDiffs.filter(x => x.b.id !== "b3-9800x3d-5070ti").find(x => x.d > 3000);
const verdict = {
  updated: nowISO(),
  confidence: `${okSites.length >= 4 ? "yüksek" : okSites.length >= 2 ? "orta" : "düşük"} (${okSites.length} site son 48 saatte canlı okundu${blocked.length ? `; okunamayan: ${blocked.join(", ")}` : ""})`,
  timing,
  headline: pick ? `5070 Ti için en mantıklı: ${pick.name} (${pick.store}) ${tl(pick.price)}.${alt ? ` 12 GB yeterliyse ${alt.name} (${alt.store}) ${tl(alt.price)}.` : ""} ${timingWhy}` : "Henüz uygun (X3D + 5070 Ti + 2x16 GB) canlı sistem yok.",
  pick: box(pick, ti.slice(1), builds[1], true),
  alt: box(alt, non.slice(1), builds[0], false),
  manual: {
    decision: manualWin ? "manuel" : "hazir",
    why: mDiffs.length ? mDiffs.map(({ b, d }) => `${b.title.split(" ·")[0]}: parça ${tl(b.total)} / hazır ${tl(b.oemPrice)} → ${d > 0 ? `parça ${tl(d)} ucuz` : `hazır ${tl(-d)} ucuz`}`).join(". ") + "." : "Parça fiyatları henüz tam okunamadı.",
  },
  avoid,
  caveats: [
    blocked.length ? `${blocked.join(", ")} şu an okunamıyor (bot koruması)` : null,
    ...Object.values(db.siteStatus).filter(s => s.state !== "blocked" && s.lastOk && hoursSince(s.lastOk) > 36).map(s => `${s.name} verisi ${Math.round(hoursSince(s.lastOk))} saat önceki`),
    "Montaj ve Windows lisansı dahil değil",
  ].filter(Boolean),
};
const pv = prev?.verdict;
if (pv?.pick?.name && pick && pv.pick.name !== pick.name) alerts.push({ k: `pick-${pick.id}-${pick.price}`, t: `Karar değişti: ${pick.name} (${pick.store}) ${tl(pick.price)}` });
if (pv?.manual?.decision && pv.manual.decision !== verdict.manual.decision) alerts.push({ k: `man-${verdict.manual.decision}-${TODAY}`, t: verdict.manual.decision === "manuel" ? "Parça parça toplamak artık hazırdan ucuz" : "Hazır sistem yine parça parçadan ucuz" });
if (pv && pv.timing !== "al" && timing === "al") alerts.push({ k: `al-${pick?.id}-${TODAY}`, t: `ŞİMDİ AL sinyali: ${pick.name} ${tl(pick.price)}` });

// ---------- 5) Gaming Gecesi ----------
let geceNote = null;
if (db.gece?.ok && hoursSince(db.gece.at) < 24 * 7) {
  const items = db.gece.items || [];
  const rel = items.filter(i => i.target || i.relevant);
  geceNote = {
    id: "gaming-gecesi", lvl: "h", title: `Gaming Gecesi · ${db.gece.at.slice(0, 10)}`,
    text: `incehesap listesinde ${items.length} ürün, ${rel.length} tanesi ilgili. İndirim 22:00–02:00 (TR) arası, stoklu ve üye başına 1 adet.`,
    items: rel.slice(0, 15).map(i => `${i.name.split("|")[0].trim()} · ${tl(i.price)}${i.normal ? ` (normal ${tl(i.normal)}, %${i.pct})` : ""}${i.stock ? `, stok ${i.stock}` : ""}`),
    updated: db.gece.at,
  };
  const hot = rel.filter(i => i.target || (i.pct || 0) >= 20).slice(0, 4);
  if (hot.length) alerts.push({ k: `gece-${db.gece.at.slice(0, 10)}`, t: "Gaming Gecesi (02:00'de biter): " + hot.map(i => `${i.name.split("|")[0].trim()} ${tl(i.price)}${i.pct ? ` %${i.pct}` : ""}`).join(" · ") });
}

// ---------- 6) Haberler (Google News RSS, ücretsiz) ----------
async function news() {
  if (db.news && hoursSince(db.news.at) < 12) return;
  const qs = ["RAM fiyatları", "DRAM fiyat", "SSD fiyatları", "ekran kartı fiyatları", "DRAM price TrendForce"];
  const items = [];
  for (const q of qs) {
    try {
      const en = /price/.test(q);
      const r = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:14d")}&hl=${en ? "en-US&gl=US&ceid=US:en" : "tr&gl=TR&ceid=TR:tr"}`, { headers: { "user-agent": "Mozilla/5.0" } });
      const x = await r.text();
      for (const m of [...x.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6)) {
        const g = t => (m[1].match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1]?.replace(/<!\[CDATA\[|\]\]>/g, "").trim();
        items.push({ t: g("title"), src: g("link"), h: g("source") || "Haber", d: new Date(g("pubDate") || 0).toISOString().slice(0, 10) });
      }
    } catch {}
  }
  const seen = new Set();
  const list = items.filter(i => i.t && !seen.has(i.t) && seen.add(i.t)).sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 10);
  if (list.length) db.news = { at: nowISO(), items: list };
}
await news();
const arrowTxt = { up: "yükseliyor", down: "düşüyor", flat: "yatay" };
const report = {
  title: `Piyasa durumu · ${TODAY}`, date: TODAY, trend,
  items: [...marketRows, ...(db.news?.items || []).map(n => ({ h: `${n.h} · ${n.d}`, t: n.t, src: n.src }))],
  verdict: `Son 7 günde RAM ${arrowTxt[trend.RAM]}, SSD ${arrowTxt[trend.SSD]}, ekran kartı ${arrowTxt[trend.GPU]}, işlemci ${arrowTxt[trend.CPU]}. ` +
    (trend.RAM === "up" || trend.SSD === "up" ? "Parça fiyatları artarken hazır sistemlerin zam yapması gecikebilir; beğendiğin sistem dip fiyattaysa beklemek pahalıya patlayabilir." : "Parça tarafında baskı yok; acele etmeden takip etmek mantıklı."),
};

// ---------- 7) Atölye notları ----------
const staticNotes = readJSON("notes.json", []);
const nSingle = singles.length, nAll = systems.filter(live).length;
const autoNotes = [
  { id: "oto-ram", lvl: nSingle > nAll / 3 ? "h" : "m", title: "Tek modül RAM yaygınlığı", text: `Takip edilen ${nAll} canlı sistemin ${nSingle} tanesi tek 16 GB modülle geliyor. X3D işlemcide çift kanal (2x16) önemli; bu paketleri fiyat karşılaştırmasına dahil etmiyorum.`, items: singles.slice(0, 6).map(s => `${s.name} (${s.store}) ${tl(s.price)}`), updated: nowISO() },
];
const notes = [...(geceNote ? [geceNote] : []), ...autoNotes, ...staticNotes];

// ---------- 8) Bildirim ----------
const newAlerts = alerts.filter(a => !db.sent[a.k]);
for (const a of newAlerts) db.sent[a.k] = TODAY;
for (const [k, d] of Object.entries(db.sent)) if (d < trDate(new Date(NOW - 30 * 864e5))) delete db.sent[k];
if (newAlerts.length && process.env.NTFY_TOPIC) {
  try {
    const r = await fetch(`https://ntfy.sh/${process.env.NTFY_TOPIC}`, {
      method: "POST", body: newAlerts.slice(0, 5).map(a => "• " + a.t).join("\n"),
      headers: { Title: "Donanim Ofisi", Tags: "computer", Click: SITE_URL, Priority: newAlerts.some(a => /gece|AL/.test(a.k)) ? "high" : "default" },
    });
    msgs.push(`Bildirim gönderildi (${newAlerts.length}): ${r.status}`);
  } catch (e) { msgs.push("Bildirim gönderilemedi: " + e.message); }
} else if (newAlerts.length) msgs.push(`Bildirim (kanal ayarlı değil): ${newAlerts.map(a => a.t).join(" | ")}`);

// ---------- 9) Yaz ----------
if (msgs.length) db.log.push({ at: nowISO(), msg: msgs.join(" · ") });
db.log = db.log.slice(-60);
writeJSON("db.json", db);
const siteSys = systems.filter(s => !s.missing || hoursSince(s.seenAt) < 72).map(s => ({
  id: s.id, store: s.store, name: s.name, cpu: s.cpu, gpu: s.gpu, ram: s.ram, ramGB: s.ramGB, ramMods: s.ramMods, ssd: s.ssd, mobo: s.mobo, psu: s.psu, cooler: s.cooler,
  price: s.price, oldPrice: s.oldPrice, inst: s.inst, url: s.url, source: "canli", checkedAt: s.seenAt, checkedBy: s.checkedBy, watched: s.watched || undefined,
  flag: [...(s.flags || []), ...(s.missing ? ["Satışta görünmüyor"] : [])].join(" · ") || undefined,
  history: (s.history || []).slice(-120),
}));
const izlenen = readJSON("izlenen.json", []).map(w => {
  const u = w.url.split("#")[0];
  const s = Object.values(db.systems).find(x => (x.url || "").split("#")[0] === u);
  return { url: u, not: w.not, found: !!s, name: s?.name, store: s?.store, price: s?.price, inst: s?.inst, inStock: s?.inStock, checkedAt: s?.seenAt, flags: s?.flags, history: (s?.history || []).slice(-120) };
});
const cloudAt = raws.find(r => r.runner === "cloud")?.at, pcAt = raws.find(r => r.runner === "pc")?.at;
writeJSON("state.json", {
  updated: nowISO(),
  sys: siteSys,
  parts: parts.filter(p => !p.missing).map(p => ({ id: p.id, key: p.key, cat: p.cat, name: p.name, store: p.store, price: p.price, url: p.url, history: (p.history || []).slice(-120) })),
  izlenen, builds, verdict, notes, specs: readJSON("specs.json", []), reports: [report], gece: db.gece,
  status: {
    lastCloud: cloudAt, lastLocal: pcAt,
    sites: Object.keys(SITE_NAMES).map(k => db.siteStatus[k] || { name: SITE_NAMES[k], state: "blocked", note: "Henüz denenmedi" }),
    jobs: [
      { name: "Bulut taraması (GitHub Actions)", when: "2 saatte bir, bilgisayar kapalıyken de", what: "Gaming.gen.tr, Game Garaj; izlenen ürünler, incehesap ve MediaMarkt denenir (bot doğrulaması çıkarsa atlanır)" },
      { name: "Bilgisayar taraması", when: "Bilgisayar açıksa her dilimde bir kez: 09:00–13:15, 13:15–19:00, 19:00–01:00", what: "incehesap, MediaMarkt, itopya, Sinerji, Vatan gerçek tarayıcıyla" },
      { name: "Gaming Gecesi", when: "Her Cuma 22:00–02:00 (TR), bilgisayar açıksa saatte bir", what: "incehesap indirim listesi, ilgili ürün varsa telefona bildirim" },
    ],
    log: db.log.slice(-40),
  },
});
console.log("state.json yazıldı:", siteSys.length, "sistem,", parts.length, "parça,", newAlerts.length, "bildirim");
