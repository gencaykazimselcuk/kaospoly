# KAOSPOLY 3D

Arkadaşlarla herkesin kendi bilgisayarından **oda kodu** ile oynayabileceği (2–8 oyuncu), **Three.js 3D** masa oyunu!

Monopoly'nin temel döngüsünü alıp çok daha kaotik, interaktif ve özelleştirilebilir hale getirir:
- **Tamamen Özelleştirilebilir Tahta:** Lobi ekranındaki **Tahtayı Özelleştir** sekmesinden tüm 32 karenin ismini, fiyatını, kirasını, para birimini ve bina isimlerini (Gecekondu → Gökdelen) canlı düzenle, hazır şablon seç (Kaos Şehri / İstanbul Kaos / Kampüs Kaosu) veya JSON dışa/içe aktar.
- **2–8 Kişilik Online Oda Kodu + Bot Desteği:** Oda kur, davet linkini paylaş, 8 farklı 3D piyon modelinden ve renkten seç, istersen yapay zekâ bot ekle.
- **Sadece Kodes Değil — 10 Absürt Ceza:** İmar Affı İptali (kaçak kat yıkımı), Yanlış Dolmuş, Kaldıraç Patladı (Batık Coin NFT), Zorunlu Robin Hood, Yengeç Yürüyüşü (ters yön), Komşu Şikayeti (mühür), Ağır Vasıta, Maliyeci Peşinde, Kamu Hizmeti, Acil Karantina.
- **10 Taktiksel Ödül / Avantaj Kartı:** Torpilli Zar, Kaçak Elektrik Hattı (%30 kira çalma), Mafya Koruması (%50 kira kalkanı), UFO Kaçırması (ışınlanma), Beleş Müteahhit, Suçu Üstüne At (Uno Reverse), Turist Akını, Pazarlık Ustası, Haciz Memuru, Gizli Tünel.
- **6 Grup Kaos Olayı:** Enflasyon Şoku, Büyük Deprem (3D tahta sallanır!), Müzik Durdu (koltuk kapmaca), Seçim Vaadi, Belediye Şenliği, Halk Oylaması.
- **3D Masa & Görsel Efektler:** Patch.gg üzerinden alınan CC0 PBR ceviz masa, stüdyo HDRI yansımalar, Kenney 3D bina modelleri, seken 3D zarlar, UFO ışını, altın yağmuru, yıkım enkazı ve Web Audio ses efektleri.

## Hızlı Kurulum (Yerel)

```bash
npm install
npm run dev
```

- İstemci: `http://localhost:5173`
- Sunucu: `http://localhost:3001`

Production build & çalıştırma:

```bash
npm run build
npm start
```

Testleri çalıştırma:

```bash
npm test
```

## Ücretsiz Deploy (Render.com — 1 Tıkla)

Repoda hazır `render.yaml` ve `Dockerfile` bulunur:
1. [render.com](https://render.com) hesabına gir → **New + → Blueprint** (veya **Web Service**).
2. `gencaykazimselcuk/kaospoly` GitHub reposunu seç.
3. Free plan ile deploy et — sana `https://kaospoly-xxxx.onrender.com` linkini verir.
4. Linki arkadaşlarına at, oda kodunu paylaş, herkes kendi PC'sinden girip oynasın!

## Varlık Lisansları

Tüm 3D modeller, PBR dokular ve HDRI aydınlatma CC0 1.0 lisansı ile [Patch.gg](https://patch.gg) kütüphanesinden alınmıştır. Detaylar için [CREDITS.md](CREDITS.md) dosyasına bakabilirsin.
