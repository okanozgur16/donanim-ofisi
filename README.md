# Donanım Ofisi

Türkiye'deki RTX 5070 / 5070 Ti + AMD X3D hazır sistemlerin ve parçaların fiyat takibi.
**Yapay zekâ kullanmaz, token harcamaz.** Her şey GitHub üzerinde çalışır.

Site: https://okanozgur16.github.io/donanim-ofisi/

## Nasıl çalışır

| Parça | Nerede | Ne zaman | Siteler |
|---|---|---|---|
| Bulut taraması | GitHub Actions | 2 saatte bir, bilgisayar kapalıyken de | Gaming.gen.tr, Game Garaj, incehesap, MediaMarkt |
| Bilgisayar taraması | Windows görevi + gerçek Chrome | Açılınca, 09:00, 19:00 (en fazla 3 saatte bir) | incehesap, MediaMarkt, itopya, Sinerji, Vatan |
| Gaming Gecesi | İkisi de | Cuma 22:00–02:00 (TR) | incehesap indirim listesi |

1. Toplayıcılar (`collector/run.js`) sayfaları okur, sonucu `data/raw/` altına yazar.
   Bilgisayar taraması dosyayı GitHub'a gönderir; bu da Actions'ı tetikler.
2. `collector/build.js` sonuçları birleştirir: fiyat geçmişi, Montaj Masası hesabı, karar,
   piyasa trendi (parça fiyatları + Google Haberler başlıkları), bildirimler.
3. Site (`site/index.html`) `data/state.json` dosyasını okur, 5 dakikada bir yeniler.

Bir site bot korumasına takılırsa o site atlanır, korumayı aşmaya çalışılmaz.
Santral odasında hangi sitenin en son ne zaman okunduğu görünür.

## Kurulum

1. **ntfy bildirimi:** Telefona ntfy uygulamasını kur, `NTFY_TOPIC` gizli değişkenindeki kanal adına abone ol.
2. **Bilgisayar:** Repo klasöründe `BASLAT.bat` dosyasına çift tıkla (bir kez). Token gerekmez; bilgisayardaki git oturumu kullanılır.
   - `pc/elle-tara.bat`: hemen tara
   - `pc/dogrulama-gec.bat`: itopya/Sinerji/Vatan doğrulamasını kendin geçmek için tarayıcıyı ekranda açar
   - Kaldırmak: `Unregister-ScheduledTask DonanimOfisiTarama`

## Bakım

Bir mağaza site tasarımını değiştirirse o sitenin ayrıştırıcısı (`collector/sources.js`) bozulabilir.
Santral'da "0 sistem" veya hata görünür; `npm test` örnek sayfalarla ayrıştırıcıları dener.
