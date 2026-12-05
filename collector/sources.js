// Her mağaza için: hangi sayfalar okunur, sayfadan sistem/parça nasıl çıkarılır.
// get(url) -> {status, html, url} (bulutta düz HTTP, bilgisayarda gerçek tarayıcı)
import * as cheerio from "cheerio";
import { parsePrice, specFrom, isTarget, flagsFor, slugify, CHALLENGE } from "./util.js";

export class Blocked extends Error {}
const ok = r => {
  if (CHALLENGE.test(r.html.slice(0, 40000))) throw new Blocked("Bot doğrulaması (Cloudflare)");
  if (r.status === 403 || r.status === 429 || r.status === 503) throw new Blocked(`Site erişimi reddetti (HTTP ${r.status})`);
  if (r.status >= 400 && r.status !== 404) throw new Error(`HTTP ${r.status}`);
  return r;
};
// Blok etiketlerini satır sonuna çevirerek metin al (tarayıcıdaki innerText'e yakın)
const textOf = el => cheerio.load(`<x>${(el.html() || "").replace(/<(\/?(?:p|div|li|br|h\d|tr|td|dd|dt|section|article|ul)\b[^>]*)>/gi, "\n<$1>")}</x>`)("x").text()
  .replace(/[ \t\u00a0]+/g, " ").replace(/ *\n[\s]*/g, "\n").trim();

// Montaj Masası için takip edilen parça türleri
export const PART_DEFS = [
  { key: "cpu-7800x3d", cat: "İşlemci", re: /7800X3D/i },
  { key: "cpu-9800x3d", cat: "İşlemci", re: /9800X3D/i },
  { key: "cpu-7500x3d", cat: "İşlemci", re: /7500X3D/i },
  { key: "gpu-5070", cat: "Ekran kartı", re: /RTX\s*5070(?!\s*-?\s*Ti)/i, also: /12\s*GB/i },
  { key: "gpu-5070ti", cat: "Ekran kartı", re: /RTX\s*5070\s*-?\s*Ti/i, also: /16\s*GB/i },
  { key: "mobo-am5", cat: "Anakart", re: /\b[AB]?(B650|B850)[A-Z\-]*\b/i, also: /AM5|DDR5/i },
  { key: "ram-2x16", cat: "RAM", re: /(2\s*x\s*16\s*GB|32\s*GB\s*\(\s*2\s*x\s*16)/i, also: /DDR5/i, test: n => { const m = n.match(/(\d{4})\s*(MHz|MT)/i); return !m || +m[1] >= 6000; } },
  { key: "ssd-1tb", cat: "SSD", re: /\b1\s*TB\b/i, also: /NVMe|M\.2|PCIe/i, not: /harici|external|portable|taşınabilir|SATA|Gen\s*3|PCIe\s*3\.0|Gen3/i },
  { key: "psu-gold", cat: "Güç kaynağı", re: /\b(750|850)\s*W/i, also: /Gold/i },
  { key: "cooler", cat: "Soğutucu", re: /(Peerless Assassin 120|Phantom Spirit 120|AK620|AG620|AK500|Dark Rock|NH-D15|Frozen (Vision|Notte|Prism)|Liquid Freezer|\b(240|280|360)\s*mm\b.*(Sıvı|AIO|Liquid))/i, not: /fan\s*kit|termal macun|pasta|kasa fan/i },
  { key: "case", cat: "Kasa", re: /\bkasa\b/i, also: /ATX/i, not: /mini|ITX|kasa fan|PSU/i },
];
const NOT_PART = /sistem tavsiyesi|oem paket|hazır sistem|laptop|notebook|masaüstü bilgisayar|gaming pc/i;
export function classifyPart(name) {
  if (NOT_PART.test(name)) return null;
  for (const d of PART_DEFS) {
    if (d.re.test(name) && (!d.also || d.also.test(name)) && (!d.not || !d.not.test(name)) && (!d.test || d.test(name))) return d;
  }
  return null;
}
function keepCheapest(parts, perKey = 3) {
  const by = {};
  for (const p of parts) (by[p.key] ||= []).push(p);
  return Object.values(by).flatMap(a => a.filter(p => p.inStock !== false && p.price).sort((x, y) => x.price - y.price).slice(0, perKey));
}
function sysRecord(prefix, store, name, url, price, oldPrice, text, extra = {}) {
  const spec = { ...specFrom(text), ...extra };
  const s = { id: `${prefix}-${slugify(name)}`, store, name, url, price, oldPrice: oldPrice && oldPrice > price ? oldPrice : undefined, ...spec };
  s.flags = flagsFor(s);
  return s;
}

// ---------- Gaming.gen.tr (WooCommerce) ----------
function wooCards(html, base) {
  const $ = cheerio.load(html);
  const out = [];
  $("li.product").each((_, li) => {
    const $li = $(li);
    const a = $li.find("a.woocommerce-LoopProduct-link").first();
    const url = a.attr("href");
    const title = textOf($li.find(".woocommerce-loop-product__title").first()) || textOf(a).split("\n")[0];
    const pr = $li.find(".price").first();
    const price = parsePrice(pr.find("ins .amount").last().text() || pr.find(".amount").last().text());
    const old = parsePrice(pr.find("del .amount").first().text());
    out.push({ url, title, price, old, inStock: !$li.hasClass("outofstock"), text: textOf($li), slug: (url || "").split("/").filter(Boolean).pop()?.replace(/-/g, " ") || "" });
  });
  return out;
}
const ggt = {
  key: "ggt", store: "Gaming.gen.tr", name: "Gaming.gen.tr",
  async systems(get) {
    const res = [], seen = new Set();
    for (let p = 1; p <= 15; p++) {
      const r = ok(await get(`https://www.gaming.gen.tr/kategori/hazir-sistemler/${p > 1 ? `page/${p}/` : ""}`));
      if (r.status === 404) break;
      const cards = wooCards(r.html).filter(c => c.url && !seen.has(c.url));
      if (!cards.length) break;
      for (const c of cards) {
        seen.add(c.url);
        const spec = specFrom(c.text);
        const slugSpec = specFrom(c.slug);
        for (const k of ["cpu", "gpu", "ramGB", "ram", "ramMods", "ssd"]) if (!spec[k] && slugSpec[k]) spec[k] = slugSpec[k];
        if (!isTarget(spec, c.text) || !c.price) continue;
        const s = sysRecord("ggt", "Gaming.gen.tr", c.title, c.url, c.price, c.old, c.text, spec);
        s.inStock = c.inStock;
        res.push(s);
      }
    }
    return res;
  },
  async parts(get) {
    const terms = ["7800x3d", "9800x3d", "7500x3d", "rtx 5070", "rtx 5070 ti", "b650m", "b850m", "2x16gb ddr5", "1tb nvme", "850w gold", "750w gold", "peerless assassin", "atx kasa"];
    const res = [];
    for (const t of terms) {
      const r = ok(await get(`https://www.gaming.gen.tr/?s=${encodeURIComponent(t)}&post_type=product&orderby=price`));
      for (const c of wooCards(r.html)) {
        const d = classifyPart(c.title);
        if (!d || !c.price) continue;
        res.push({ id: `ggt-${d.key}-${slugify(c.title)}`, key: d.key, cat: d.cat, name: c.title, store: "Gaming.gen.tr", price: c.price, url: c.url, inStock: c.inStock });
      }
    }
    return keepCheapest(res);
  },
};

// ---------- Game Garaj ----------
const gg = {
  key: "gg", store: "Game Garaj", name: "Game Garaj",
  async systems(get) {
    const res = [], seen = new Set();
    for (let p = 1; p <= 10; p++) {
      const r = ok(await get(`https://www.gamegaraj.com/oem-paketler/${p > 1 ? `?page=${p}` : ""}`));
      const $ = cheerio.load(r.html);
      let found = 0;
      $("a[href]").each((_, a) => {
        const href = $(a).attr("href").replace(/^https?:\/\/www\.gamegaraj\.com/, "");
        if (!/^\/oem-paketler\/[^/?#]+\/$/.test(href) || /-oem-paketler\/$/.test(href) || seen.has(href)) return;
        let c = $(a);
        for (let i = 0; i < 8 && c.length && !(/İşlemci:/.test(c.text()) && /TL/.test(c.text())); i++) c = c.parent();
        if (!c.length || !/İşlemci:/.test(c.text())) return;
        seen.add(href); found++;
        const t = textOf(c);
        const lines = t.split("\n").map(s => s.trim()).filter(Boolean);
        const kv = {};
        for (const l of lines) { const m = l.match(/^([^:]{2,20}):\s*(.+)$/); if (m) kv[m[1].trim().toLocaleLowerCase("tr")] = m[2].trim(); }
        const prices = [...t.matchAll(/([\d.]+,\d{2})\s*TL/g)].map(m => parsePrice(m[1])).filter(Boolean);
        if (!prices.length) return;
        const iCpu = lines.findIndex(l => /^İşlemci:/.test(l));
        const name = (iCpu > 0 && !/karşılaştır|incele|sepet/i.test(lines[iCpu - 1]) ? lines[iCpu - 1] : null)
          || $(a).attr("title") || c.find("img[alt]").first().attr("alt") || href.split("/").filter(Boolean).pop().replace(/-/g, " ");
        const spec = specFrom(`${kv["işlemci"] || ""} ${kv["ekran kartı"] || ""} RAM ${kv["ram"] || ""}`);
        if (!isTarget(spec, t)) return;
        const s = sysRecord("gg", "Game Garaj", name, "https://www.gamegaraj.com" + href, Math.min(...prices), Math.max(...prices), t, {
          ...spec, mobo: kv["anakart"], ssd: kv["ssd"], psu: kv["psu"], cooler: kv["soğutucu"], case: kv["kasa"],
        });
        s.flags = flagsFor(s);
        if (s.psu && !/(ASUS|MSI|Corsair|Seasonic|Enermax|be quiet|Thermaltake|Cooler Master|GamePower|FSP|XPG|Lian Li|Gigabyte|Antec|DeepCool|NZXT|Super Flower|High Power|Frisby)/i.test(s.psu)) s.flags.push("PSU markası yazmıyor");
        res.push(s);
      });
      if (!found) break;
    }
    return res;
  },
};

// ---------- incehesap ----------
function ihCards(html) {
  const $ = cheerio.load(html);
  const by = new Map();
  $("[data-product]").each((_, e) => {
    let p; try { p = JSON.parse($(e).attr("data-product")); } catch { return; }
    if (!p?.id) return;
    let c = $(e);
    for (let i = 0; i < 7 && c.length && !/ TL/.test(c.text()); i++) c = c.parent();
    const text = textOf(c);
    const href = $(e).attr("href") || c.find("a[href]").first().attr("href") || "";
    const prev = by.get(p.id);
    if (!prev || (!prev.price && p.price)) by.set(p.id, { ...p, text, url: href.startsWith("http") ? href.split("#")[0] : "https://www.incehesap.com" + href.split("#")[0] });
  });
  const maxPage = Math.max(1, ...$("a[href*='/sayfa-']").map((_, a) => +(($(a).attr("href").match(/sayfa-(\d+)/) || [])[1] || 0)).get());
  return { items: [...by.values()], maxPage };
}
const ih = {
  key: "ih", store: "incehesap", name: "incehesap",
  async systems(get) {
    const res = [], seen = new Set();
    let max = 1;
    for (let p = 1; p <= Math.min(max, 40); p++) {
      const r = ok(await get(`https://www.incehesap.com/oem-paket-fiyatlari/${p > 1 ? `sayfa-${p}/` : ""}`));
      const { items, maxPage } = ihCards(r.html);
      if (p === 1) max = maxPage;
      for (const it of items) {
        if (seen.has(it.id)) continue;
        seen.add(it.id);
        const spec = specFrom(it.name);
        if (!isTarget(spec, it.name)) continue;
        const prices = [...it.text.matchAll(/([\d.]{4,})\s*TL/g)].map(m => parsePrice(m[1])).filter(n => n && n > 20000);
        const name = it.name.split("|")[0].trim();
        const s = sysRecord("ih", "incehesap", name, it.url, it.price || null, prices.length ? Math.max(...prices) : null, it.name + " " + it.text, spec);
        s.inStock = !!it.price;
        s.flags = flagsFor(s);
        if (s.price) res.push(s);
      }
    }
    return res;
  },
  async parts(get) {
    const urls = ["/q/7800x3d/", "/q/9800x3d/", "/q/7500x3d/", "/rtx-5070/sirala-ucuz/", "/q/b650/", "/q/b850/", "/ram-fiyatlari/sirala-ucuz/", "/q/ddr5-32gb/", "/q/1tb-nvme/", "/power-supply-fiyatlari/sirala-ucuz/", "/gaming-kasa-fiyatlari/sirala-ucuz/", "/q/sivi-sogutucu/"];
    const res = [];
    for (const u of urls) {
      const r = await get("https://www.incehesap.com" + u);
      if (r.status === 404) continue;
      ok(r);
      for (const it of ihCards(r.html).items) {
        const d = classifyPart(it.name);
        if (!d || !it.price) continue;
        res.push({ id: `ih-${d.key}-${slugify(it.name)}`, key: d.key, cat: d.cat, name: it.name, store: "incehesap", price: it.price, url: it.url, inStock: true });
      }
    }
    return keepCheapest(res);
  },
};

// incehesap Gaming Gecesi (Cuma 22:00–02:00 TR)
export const RELEVANT = /X3D|RTX\s*5070|AM5|B650|B850|X870|DDR5|NVMe|M\.2|Gold|Sıvı Soğut|AIO|360\s*mm|OEM Paket|Kasa/i;
export const gece = {
  key: "gece", store: "incehesap", name: "Gaming Gecesi",
  async run(get) {
    const r = ok(await get("https://www.incehesap.com/gaming-geceleri/"));
    const { items } = ihCards(r.html);
    return items.filter(it => it.price).map(it => {
      const prices = [...it.text.matchAll(/([\d.]{3,})\s*TL/g)].map(m => parsePrice(m[1])).filter(Boolean);
      const normal = prices.length ? Math.max(...prices) : null;
      const stock = (it.text.match(/(?:stok|son)\s*:?\s*(\d+)\s*(?:adet)?/i) || [])[1];
      return {
        name: it.name, price: it.price, normal: normal && normal > it.price ? normal : null,
        pct: normal && normal > it.price ? Math.round((1 - it.price / normal) * 100) : null,
        stock: stock ? +stock : null, url: it.url, relevant: RELEVANT.test(it.name), target: isTarget(specFrom(it.name), it.name),
      };
    }).sort((a, b) => (b.target - a.target) || (b.relevant - a.relevant) || ((b.pct || 0) - (a.pct || 0)));
  },
};

// ---------- JSON-LD tabanlı genel ayrıştırıcı (MediaMarkt, itopya, Sinerji, Vatan) ----------
function ldProducts(html) {
  const $ = cheerio.load(html);
  const out = [];
  const walk = o => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach(walk);
    const t = [].concat(o["@type"] || []);
    if (t.includes("Product")) {
      const off = [].concat(o.offers || [])[0] || {};
      out.push({ name: o.name, url: o.url || off.url, price: parsePrice(off.price ?? off.lowPrice), inStock: off.availability ? !/OutOfStock|SoldOut/i.test(off.availability) : undefined });
    }
    for (const k of ["@graph", "itemListElement", "item", "mainEntity"]) if (o[k]) walk(o[k]);
  };
  $('script[type="application/ld+json"]').each((_, s) => { try { walk(JSON.parse($(s).text())); } catch {} });
  return out;
}
// JSON-LD yoksa: içinde X3D ve 5070 geçen bağlantılar + yakınındaki fiyat
function heuristicProducts(html, base) {
  const $ = cheerio.load(html);
  const out = [], seen = new Set();
  $("a[href]").each((_, a) => {
    const name = ($(a).attr("title") || textOf($(a))).split("\n")[0].trim();
    if (!/X3D/i.test(name) || !/5070/.test(name)) return;
    let href = $(a).attr("href");
    if (!href.startsWith("http")) href = new URL(href, base).href;
    if (seen.has(href)) return;
    let c = $(a);
    for (let i = 0; i < 6 && c.length && !/(TL|₺)/.test(c.text()); i++) c = c.parent();
    const ps = [...c.text().matchAll(/([\d.]{4,}(?:,\d{2})?)\s*(TL|₺)/g)].map(m => parsePrice(m[1])).filter(n => n > 20000);
    if (!ps.length) return;
    seen.add(href);
    out.push({ name, url: href, price: Math.min(...ps), old: ps.length > 1 ? Math.max(...ps) : null });
  });
  return out;
}
function genericSource(key, store, prefix, urls) {
  return {
    key, store, name: store,
    async systems(get) {
      const res = [], seen = new Set();
      for (const u of urls) {
        const r = ok(await get(u));
        let items = ldProducts(r.html);
        if (!items.length) items = heuristicProducts(r.html, u);
        for (const it of items) {
          if (!it.name || !it.price) continue;
          const spec = specFrom(it.name);
          if (!isTarget(spec, it.name)) continue;
          const s = sysRecord(prefix, store, it.name, it.url, it.price, it.old, it.name, spec);
          if (seen.has(s.id)) continue;
          seen.add(s.id);
          if (it.inStock === false) { s.inStock = false; s.flags = flagsFor(s); }
          res.push(s);
        }
      }
      return res;
    },
  };
}
const mm = genericSource("mm", "MediaMarkt", "mm", ["x3d rtx 5070", "7800x3d 5070", "9800x3d 5070", "7500x3d 5070"].map(q => `https://www.mediamarkt.com.tr/tr/search.html?query=${encodeURIComponent(q)}`));
const it = genericSource("it", "itopya", "it", ["https://www.itopya.com/HazirSistemler", "https://www.itopya.com/HazirSistemler?pg=2", "https://www.itopya.com/HazirSistemler?pg=3"]);
const sn = genericSource("sn", "Sinerji", "sn", ["https://www.sinerji.gen.tr/arama?q=x3d+5070", "https://www.sinerji.gen.tr/arama?q=7800x3d+5070"]);
const vt = genericSource("vt", "Vatan", "vt", ["https://www.vatanbilgisayar.com/arama/x3d%205070/", "https://www.vatanbilgisayar.com/arama/7800x3d%205070/"]);

// ---------- İzlenen ürünler (data/izlenen.json): belirli ürün sayfaları her taramada okunur ----------
import fs from "node:fs";
import path from "node:path";
import { DATA } from "./util.js";
const HOSTS = { "mediamarkt.com.tr": ["mm", "MediaMarkt"], "itopya.com": ["it", "itopya"], "incehesap.com": ["ih", "incehesap"], "sinerji.gen.tr": ["sn", "Sinerji"], "vatanbilgisayar.com": ["vt", "Vatan"], "gaming.gen.tr": ["ggt", "Gaming.gen.tr"], "gamegaraj.com": ["gg", "Game Garaj"] };
export const izle = {
  key: "izle", name: "İzlenen ürünler",
  list() { try { return JSON.parse(fs.readFileSync(path.join(DATA, "izlenen.json"), "utf8")); } catch { return []; } },
  async systems(get) {
    const res = [], fails = [];
    for (const w of this.list()) {
      const url = w.url.split("#")[0];
      const host = new URL(url).hostname.replace(/^www\./, "");
      const [prefix, store] = HOSTS[host] || ["x", host];
      try {
        const r = ok(await get(url));
        const it = ldProducts(r.html).find(p => p.price) || {};
        const $ = cheerio.load(r.html);
        const text = $("body").text().replace(/\s+/g, " ");
        const name = it.name || $("h1").first().text().trim();
        const price = it.price || parsePrice((text.match(/([\d.]{5,},\d{2})\s*(TL|₺)/) || [])[1]);
        if (!name || !price) { fails.push(`${store}: fiyat okunamadı`); continue; }
        const inst = (text.match(/(\d{1,2})\s*(?:taksit|ay)?\s*[x×]\s*([\d.]+,\d{2})\s*(TL|₺)/i) || []);
        const s = sysRecord(prefix, store, name, url, price, null, name + " " + text.slice(0, 4000), specFrom(name));
        if (inst[1]) s.inst = `${inst[1]} × ${inst[2]} TL`;
        if (it.inStock === false || /stokta yok|tükendi|satışta değil/i.test(text.slice(0, 20000)) && !it.price) s.inStock = false;
        s.watched = true;
        s.flags = flagsFor(s);
        res.push(s);
      } catch (e) { fails.push(`${store}: ${e.message}`); if (!(e instanceof Blocked)) continue; }
    }
    if (!res.length && fails.length) { const e = new Blocked(fails.join("; ")); throw e; }
    this.lastNote = fails.join("; ");
    return res;
  },
};

export const SOURCES = { ggt, gg, ih, mm, it, sn, vt, izle };
export const SITE_NAMES = Object.fromEntries(Object.values(SOURCES).map(s => [s.key, s.name]));
