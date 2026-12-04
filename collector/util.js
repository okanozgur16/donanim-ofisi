// Ortak yardımcılar: fiyat, tarih, donanım bilgisi çıkarma. Yapay zekâ yok, sadece kurallar.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = path.join(ROOT, "data");

export const readJSON = (f, def) => {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8")); } catch { return def; }
};
export const writeJSON = (f, obj) => {
  const p = path.join(DATA, f);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 1) + "\n");
};

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const nowISO = () => new Date().toISOString();

// Türkiye saatine göre tarih (YYYY-MM-DD) ve saat
export const trDate = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(d);
export const trParts = (d = new Date()) => {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const g = t => f.find(x => x.type === t)?.value;
  return { wd: g("weekday"), h: +g("hour"), m: +g("minute") };
};
// Gaming Gecesi penceresi: Cuma 19:00 (liste yayında) – Cumartesi 02:00 (TR)
export const isGeceWindow = (d = new Date()) => {
  const { wd, h } = trParts(d);
  return (wd === "Fri" && h >= 19) || (wd === "Sat" && h < 2);
};

// "789.899,00 ₺" / "40.472,82 TL" / "66.999 TL" / 156999 -> sayı
export function parsePrice(v) {
  if (typeof v === "number") return v > 0 ? v : null;
  if (!v) return null;
  let s = String(v).replace(/[^\d.,]/g, "");
  if (!s) return null;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/[.,]/g, "");
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}
export const tl = n => (n == null ? "—" : Math.round(n).toLocaleString("tr-TR") + " TL");

export const slugify = s => String(s).toLowerCase()
  .replace(/[çÇ]/g, "c").replace(/[ğĞ]/g, "g").replace(/[ıİI]/g, "i").replace(/[öÖ]/g, "o").replace(/[şŞ]/g, "s").replace(/[üÜ]/g, "u")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

// Metinden donanım bilgisi çıkar
export function specFrom(text) {
  const t = " " + String(text).replace(/\s+/g, " ") + " ";
  const out = {};
  const cpu = t.match(/(Ryzen\s*[3579])?\s*(\d{4}X3D2?)/i);
  if (cpu) {
    const model = cpu[2].toUpperCase();
    const tier = cpu[1] ? cpu[1].replace(/\s+/g, " ").replace(/ryzen/i, "Ryzen") : ({ "7500X3D": "Ryzen 5", "7600X3D": "Ryzen 5", "7800X3D": "Ryzen 7", "9800X3D": "Ryzen 7", "9850X3D": "Ryzen 7", "7700X3D": "Ryzen 7" }[model] || "Ryzen");
    out.cpu = `${tier} ${model}`;
  } else {
    const c2 = t.match(/(Ryzen\s*[3579]\s*\d{4}[A-Z]*|Core\s*(Ultra\s*)?[i3579-]*\s*\d{3,5}[A-Z]*)/i);
    if (c2) out.cpu = c2[1].replace(/\s+/g, " ");
  }
  if (/RTX\s*™?\s*50\s*70\s*-?\s*Ti/i.test(t)) out.gpu = "RTX 5070 Ti";
  else if (/RTX\s*™?\s*5070(?!\s*-?\s*Ti)/i.test(t)) out.gpu = "RTX 5070";
  else { const g = t.match(/(RTX\s*™?\s*\d{4}\s*(Ti|SUPER)?|RX\s*\d{4}\s*(XT|GRE)?)/i); if (g) out.gpu = g[1].replace(/\s+/g, " ").replace("™", ""); }
  const gb = t.match(/\b(ASUS|MSI|Gigabyte|GIGABYTE|Palit|Gainward|Zotac|ZOTAC|PNY|Inno3D|INNO3D|Powercolor|Sapphire)\b[^|/\n]{0,25}?RTX\s*™?\s*5070/i);
  if (gb && out.gpu) out.gpuBrand = gb[1].toUpperCase();

  // RAM: "32 GB (2x16) DDR5", "16GB (1x16) DDR4", "2x16 GB DDR5", "32GB RAM"
  let m = t.match(/(\d{1,3})\s*GB\s*\(?\s*(\d)\s*x\s*(\d{1,2})\s*(GB)?\s*\)?\s*(DDR\d)?/i);
  if (m) { out.ramGB = +m[1]; out.ramMods = `${m[2]}x${m[3]}`; out.ramType = m[5]?.toUpperCase(); }
  else if ((m = t.match(/(\d)\s*x\s*(\d{1,2})\s*GB\s*(DDR\d)?/i))) { out.ramGB = +m[1] * +m[2]; out.ramMods = `${m[1]}x${m[2]}`; out.ramType = m[3]?.toUpperCase(); }
  else if ((m = t.match(/(\d{2,3})\s*GB\s*(DDR\d|RAM)/i))) { out.ramGB = +m[1]; out.ramType = /DDR/i.test(m[2]) ? m[2].toUpperCase() : undefined; }
  if (out.ramGB) out.ram = `${out.ramGB} GB${out.ramMods ? ` (${out.ramMods})` : ""}${out.ramType ? " " + out.ramType : ""}`;

  m = t.match(/(\d+(?:[.,]\d)?)\s*(TB|GB)\s*(M\.?2|NVMe|SSD|PCIe)/i);
  if (m) out.ssd = `${m[1]} ${m[2].toUpperCase()}`;
  m = t.match(/\b(ASUS|MSI|Gigabyte|GIGABYTE|Biostar|BIOSTAR|ASRock)?\s*((?:PRIME|TUF GAMING|ROG STRIX|PRO|MAG|MPG|AORUS|EAGLE)?\s*[ABX]\d{3}E?[A-Z\-]*(?:\s*(?:WIFI|PLUS|ELITE|TOMAHAWK|GAMING|AORUS|K|A|E))*)\b/);
  if (m && /[ABX](6|8)\d0/.test(m[2])) out.mobo = `${m[1] ? m[1].toUpperCase() + " " : ""}${m[2].trim()}`.replace(/\s+/g, " ");
  m = t.match(/(\d{3,4})\s*W\b[^|/]{0,25}?(80\s*\+?\s*(Gold|Bronze|Platinum|White|Titanium)|Gold|Bronze|Platinum)?/i);
  if (m && +m[1] >= 450 && +m[1] <= 1600) out.psu = `${m[1]}W${m[3] || m[2] ? " " + (m[3] || m[2]).replace(/80\s*\+?\s*/i, "80+ ") : ""}`.trim();
  m = t.match(/(\d{3})\s*mm\s*(sıvı|AIO|liquid)|(sıvı soğut\w*|AIO|LCU\s*\(?\d{3}\)?)/i);
  if (m) out.cooler = m[0].replace(/\s+/g, " ");
  m = t.match(/(\d+)\s*Ay\s*x\s*([\d.]+(?:,\d+)?)\s*TL/i);
  if (m) out.inst = `${m[1]} Ay × ${m[2]} TL`;
  return out;
}

// Hedef sistem mi? X3D işlemci + RTX 5070 / 5070 Ti, laptop değil
export function isTarget(spec, text = "") {
  return /X3D/i.test(spec.cpu || "") && /^RTX 5070( Ti)?$/.test(spec.gpu || "") && !/laptop|notebook|dizüstü/i.test(text);
}

export function flagsFor(s) {
  const f = [];
  if (s.ramGB && s.ramGB < 32) f.push(`Tek ${s.ramGB} GB RAM`);
  else if (s.ramMods && s.ramMods.startsWith("1x")) f.push("Tek modül RAM");
  if (s.psu && /bronze|white/i.test(s.psu)) f.push("PSU Bronze");
  if (/DDR4/i.test(s.ram || "") || /\b5\d00X3D/.test(s.cpu || "")) f.push("Eski platform (AM4/DDR4)");
  if (s.inStock === false) f.push("Stokta yok");
  return f;
}

export const isDual32 = s => (s.ramGB || 0) >= 32 && !(s.ramMods && s.ramMods.startsWith("1x"));

// Cloudflare doğrulama sayfası işaretleri (normal sayfalarda geçmeyenler)
export const CHALLENGE = /cf_chl_opt|<title>Just a moment\.\.\.|<title>Bir dakika lütfen|Güvenlik doğrulaması yapılıyor|<title>Attention Required/i;
