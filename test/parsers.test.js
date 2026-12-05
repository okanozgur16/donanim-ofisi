// Ayrıştırıcı testleri: sitelerde görülen gerçek yapıyı taklit eden örnek HTML ile.
import assert from "node:assert/strict";
import { SOURCES, gece, classifyPart, Blocked } from "../collector/sources.js";
import { specFrom, parsePrice, isTarget } from "../collector/util.js";

const dp = o => JSON.stringify(o).replace(/"/g, "&quot;");
const fake = pages => async url => {
  for (const [k, v] of Object.entries(pages)) if (url.includes(k)) return { status: 200, html: v, url };
  return { status: 404, html: "", url };
};

// util
assert.equal(parsePrice("789.899,00 ₺"), 789899);
assert.equal(parsePrice("40.472,82 TL"), 40472.82);
assert.equal(parsePrice("66.999 TL"), 66999);
let s = specFrom("Genesis Ultra | AMD Ryzen 7 7800X3D | 16 GB DDR5 | MSI RTX 5070 12 GB | 1 TB SSD OEM Paket");
assert.equal(s.cpu, "Ryzen 7 7800X3D"); assert.equal(s.gpu, "RTX 5070"); assert.equal(s.ramGB, 16); assert.equal(s.ssd, "1 TB");
s = specFrom("İşlemci: AMD Ryzen 7 7800X3D Ekran Kartı: Palit RTX 5070 Ti 16GB RAM 32GB (2x16) DDR5");
assert.equal(s.gpu, "RTX 5070 Ti"); assert.equal(s.ramMods, "2x16"); assert.equal(s.ramGB, 32);
s = specFrom("XPERION Acheron AMD Ryzen 7 7800X3D RGB LCU(360) Asus B850 WiFi Asus Dual RTX5070 12G 32 GB DDR5 Ram 1TB M2 SSD 850W FDOS");
assert.equal(s.gpu, "RTX 5070"); assert.equal(s.ramGB, 32); assert.ok(/B850/.test(s.mobo)); assert.equal(s.psu, "850W");
assert.ok(isTarget(s)); assert.ok(!isTarget(specFrom("MSI Laptop RTX 5070 Ryzen 9 8945HX"), "Gaming Laptop"));
assert.equal(classifyPart("AMD Ryzen 7 7800X3D 4.20GHz 8 Çekirdek Tray İşlemci").key, "cpu-7800x3d");
assert.equal(classifyPart("GAINWARD RTX5070 PYTHON III OC 12GB GDDR7").key, "gpu-5070");
assert.equal(classifyPart("MSI GeForce RTX 5070 Ti 16G Ventus 3X OC 16GB GDDR7").key, "gpu-5070ti");
assert.equal(classifyPart("Lexar THOR 32GB (2x16GB) DDR5 7200MHz CL38").key, "ram-2x16");
assert.equal(classifyPart("Lexar THOR 32GB (2x16GB) DDR5 5600MHz"), null);
assert.equal(classifyPart("GamePower AXG-850 850W 80+ Gold Full Modüler").key, "psu-gold");
assert.equal(classifyPart("GamePower Nebula RGB CPU Hava Soğutucusu"), null);
assert.equal(classifyPart("Thermalright Peerless Assassin 120 SE ARGB").key, "cooler");
assert.equal(classifyPart("Lexar LNM610 PRO 1TB NVMe PCIe Gen3 x4"), null);
assert.equal(classifyPart("Kingston NV3 1TB Gen 4x4 NVMe SSD").key, "ssd-1tb");
assert.equal(classifyPart("BLADE-5070 Sistem Tavsiyesi RTX 5070 7800X3D"), null);

// incehesap
const ihCard = (id, name, price, extra = "") => `<div class="card"><div><a href="/x-oem-paket-fiyati-${id}/" data-product="${dp({ id, name, price })}"><img></a></div><div>${name.split("|")[0]}\n${extra} ${price ? price.toLocaleString("tr-TR") + " TL" : "Stokta yok"}\nPeşin Fiyatına 6 Taksit\n12 Ay x 13.420 TL taksitle</div></div>`;
const ihPage = `<html><body>${ihCard(1, "Genesis Ultra | AMD Ryzen 7 7800X3D | 16 GB DDR5 | MSI RTX 5070 12 GB | 1 TB SSD OEM Paket", 139999)}${ihCard(2, "Quinn 5070 Ti | AMD Ryzen 7 7800X3D | 32 GB DDR5 | MSI RTX 5070 Ti 16 GB | 1 TB SSD OEM Paket", 185499)}${ihCard(3, "Cyber Strike | AMD Ryzen 5 7500F | 16 GB DDR5 | RX 9070 GRE | 1 TB SSD OEM Paket", 87999)}<a href="/oem-paket-fiyatlari/sayfa-2/">2</a></body></html>`;
const ihSys = await SOURCES.ih.systems(fake({ "oem-paket-fiyatlari": ihPage }));
assert.equal(ihSys.length, 2, "incehesap: 2 hedef sistem (sayfa 2 aynı ürünler, tekilleştirilir)");
const q = ihSys.find(x => x.name === "Quinn 5070 Ti");
assert.equal(q.price, 185499); assert.equal(q.gpu, "RTX 5070 Ti"); assert.equal(q.inst, "12 Ay × 13.420 TL");
assert.ok(ihSys.find(x => x.name === "Genesis Ultra").flags.includes("Tek 16 GB RAM"));
const ihParts = await SOURCES.ih.parts(fake({ "7800x3d": `<div>${ihCard(9, "AMD Ryzen 7 7800X3D 4.20GHz 8 Çekirdek Tray İşlemci", 17799)}</div>` }));
assert.equal(ihParts[0].key, "cpu-7800x3d"); assert.equal(ihParts[0].price, 17799);

// Gaming.gen.tr (WooCommerce)
const woo = (cls, url, title, lines, price, old) => `<li class="product type-product ${cls}"><a href="${url}" class="woocommerce-LoopProduct-link woocommerce-loop-product__link"><img></a><h2 class="woocommerce-loop-product__title">${title}</h2>${lines.join("<br>")}<span class="price">${old ? `<del><span class="woocommerce-Price-amount amount"><bdi>${old} ₺</bdi></span></del><ins><span class="woocommerce-Price-amount amount"><bdi>${price} ₺</bdi></span></ins>` : `<span class="woocommerce-Price-amount amount"><bdi>${price} ₺</bdi></span>`}</span></li>`;
const ggtPage = `<ul>${woo("instock", "https://www.gaming.gen.tr/urun/650949/blade-5070-amd-ryzen-7-7800x3d-tray-asus-dual-geforce-rtx-5070-oc-12gb-32gb-ram-1tb-m-2-ssd-sistem-tavsiyesi/", "BLADE-5070", ["AMD Ryzen 7 7800X3D", "ASUS PRIME B850M-K", "ASUS DUAL-RTX5070-O12G", "KLEVV 32 GB (2x16) DDR5", "WD 1 TB PCIe Gen4"], "158.999,00", "194.988,06")}${woo("instock", "https://www.gaming.gen.tr/urun/1/blade-tuf5090-amd-ryzen-9-9950x/", "BLADE-TUF5090", ["AMD Ryzen 9 9950X", "RTX 5090"], "789.899,00")}</ul>`;
const ggtSys = await SOURCES.ggt.systems(fake({ "hazir-sistemler/": ggtPage, "page/2": "<ul></ul>" }));
assert.equal(ggtSys.length, 1); assert.equal(ggtSys[0].price, 158999); assert.equal(ggtSys[0].oldPrice, 194988.06); assert.equal(ggtSys[0].ramMods, "2x16");
assert.ok(/B850M-K/.test(ggtSys[0].mobo), "anakart: " + ggtSys[0].mobo);

// Game Garaj
const ggCard = (slug, lines, price) => `<div class="grid"><div class="flex flex-col"><div class="relative"><button title="Karşılaştır">Karşılaştır</button><a href="/oem-paketler/${slug}/"><img></a></div><div>${lines.map(l => `<p>${l}</p>`).join("\n")}</div><div>${price}</div><a href="/oem-paketler/${slug}/">İNCELE</a></div></div>`;
const ggPage = `<a href="/oem-paketler/tum-oem-paketler/">Tümü</a>${ggCard("holiday-rtx5070ti", ["Holiday - RTX5070Ti", "İşlemci: AMD Ryzen 7 7800X3D", "Anakart: ASUS B850", "Ekran Kartı: Palit RTX 5070 Ti 16GB", "RAM: 32GB (2x16) DDR5", "SSD: 1 TB M.2 SSD", "Soğutucu: 240mm Sıvı", "Kasa: BitFenix", "Psu: 850W 80+ Bronze"], "166.505,17 TL")}${ggCard("onyx-5a", ["Onyx 5A", "İşlemci: AMD Ryzen 7 5700", "Ekran Kartı: Biostar RX580 8GB", "RAM: 16GB (1x16) DDR4"], "40.472,82 TL")}`;
const ggSys = await SOURCES.gg.systems(fake({ "oem-paketler/?page=2": "<p></p>", "oem-paketler/": ggPage }));
assert.equal(ggSys.length, 1); const hol = ggSys[0];
assert.equal(hol.name, "Holiday - RTX5070Ti"); assert.equal(hol.price, 166505.17); assert.equal(hol.mobo, "ASUS B850"); assert.equal(hol.psu, "850W 80+ Bronze"); assert.ok(hol.flags.includes("PSU Bronze")); assert.ok(hol.flags.includes("PSU markası yazmıyor"));

// MediaMarkt (JSON-LD ItemList)
const mmPage = `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "ItemList", itemListElement: [{ "@type": "ListItem", position: 1, item: { "@type": "Product", name: "XPERION Acheron AMD Ryzen 7 7800X3D RGB LCU(360) Asus B850 WiFi Asus Dual RTX5070 12G 32 GB DDR5 Ram 1TB M2 SSD 850W FDOS Gaming Masaüstü Bilgisayar", offers: { "@type": "Offer", price: 156999, priceCurrency: "TRY" }, url: "https://www.mediamarkt.com.tr/tr/product/_xperion-1253701.html" } }, { "@type": "ListItem", position: 2, item: { "@type": "Product", name: "GIGABYTE Aorus RTX5060 Ryzen 7 9700X", offers: { price: 102999 } } }] })}</script>`;
const mmSys = await SOURCES.mm.systems(fake({ mediamarkt: mmPage }));
assert.equal(mmSys.length, 1); assert.equal(mmSys[0].price, 156999);

// Cloudflare doğrulaması -> Blocked
await assert.rejects(SOURCES.it.systems(async u => ({ status: 403, html: "<title>Bir dakika lütfen...</title>", url: u })), Blocked);

// Gaming Gecesi
const gPage = `<div>${ihCard(5, "AMD Ryzen 7 7800X3D Tray İşlemci", 14999, "17.799 TL")}${ihCard(6, "Logitech Mouse", 999, "1.499 TL")}</div>`;
const g = await gece.run(fake({ "gaming-geceleri": gPage }));
assert.equal(g[0].name.includes("7800X3D"), true); assert.equal(g[0].normal, 17799); assert.equal(g[0].pct, 16); assert.ok(g[0].relevant);

// İzlenen ürün sayfası (MediaMarkt ürün sayfası, JSON-LD Product)
const mmProd = `<html><body><h1>XPERION Acheron</h1><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: "XPERION Acheron AMD Ryzen 7 7800X3D RGB LCU(360) Asus B850 WiFi Asus Dual RTX5070 12G 32 GB DDR5 Ram 1TB M2 SSD 850W FDOS", offers: { "@type": "Offer", price: 156999, priceCurrency: "TRY", availability: "https://schema.org/InStock" } })}</script><div>Ödeme seçenekleri 6 x 26.166,50 TL</div></body></html>`;
const izl = await SOURCES.izle.systems(fake({ "mediamarkt.com.tr": mmProd }));
assert.equal(izl.length, 1); assert.equal(izl[0].price, 156999); assert.ok(izl[0].watched); assert.equal(izl[0].store, "MediaMarkt"); assert.equal(izl[0].inst, "6 × 26.166,50 TL"); assert.equal(izl[0].gpu, "RTX 5070");
await assert.rejects(SOURCES.izle.systems(async u => ({ status: 403, html: "<title>Just a moment...</title>", url: u })), Blocked);

console.log("Tüm ayrıştırıcı testleri geçti ✓");
