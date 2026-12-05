# Donanım Ofisi

Türkiye'deki RTX 5070 / 5070 Ti + AMD X3D hazır sistemlerin ve parçaların fiyat takibi.
**Yapay zekâ kullanmaz, token harcamaz.** Her şey GitHub üzerinde çalışır.

Site: https://okanozgur16.github.io/donanim-ofisi/

## Nasıl çalışır

| Parça | Nerede | Ne zaman | Siteler |
|---|---|---|---|
| Bulut taraması | GitHub Actions | 2 saatte bir, bilgisayar kapalıyken de | Gaming.gen.tr, Game Garaj, incehesap, MediaMarkt |
| Bilgisayar taraması | Windows görevi + gerçek Chrome | Bilgisayar açıksa her dilimde bir kez: 09:00–13:15, 13:15–19:00, 19:00–01:00 (30 dk'da bir kontrol + oturum açılınca) | incehesap, MediaMarkt, itopya, Sinerji, Vatan |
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
