# Kahvehane Pişti: online sunucu

Eşli (2'ye 2) Pişti. Oda kodu ile 4 kişiye kadar oynanır, boş koltuklara bilgisayar oturur.
Kartlar ve kurallar sunucuda tutulur, her oyuncuya yalnızca kendi eli gönderilir.

## Kendi bilgisayarında dene
    npm install
    npm start
Sonra tarayıcıda http://localhost:3000 adresini aç. Arkadaşların aynı ağdaysa bilgisayarının IP adresiyle girebilir.

## İnternete yayınlamak
WebSocket destekleyen herhangi bir Node.js barındırma hizmeti olur (Render, Railway, Fly.io gibi).
1. Bu klasörü bir GitHub deposuna yükle.
2. Barındırma hizmetinde yeni bir "Web Service" aç, depoyu seç.
3. Kurulum komutu: `npm install`   Başlatma komutu: `npm start`
4. Hizmet sana bir adres verir. Oyuncular o adresi açıp "Online Oda" ile oda kurar ve kodu paylaşır.

Dikkat: Odalar sunucunun belleğinde tutulur. Sunucu yeniden başlarsa ya da (bazı ücretsiz planlarda) uyursa açık odalar ve oyunlar silinir.
Aynı anda çok oyuncu gelirse planın sınırlarını kontrol et.

## Klasör
- `server.js`: oda, koltuk, sıra, bot ve yeniden bağlanma
- `engine.js`: Pişti kuralları (istemci ile ortak)
- `public/index.html`: oyunun kendisi (3B kahvehane), sunucu tarafından sunulur
- `test/nettest.js`: sunucu testi (`node test/nettest.js`)
- `kaynak/`: oyunun düzenlenebilir kaynağı. `python3 build.py` oyunu yeniden derler, çıktıyı `public/index.html` olarak koymayı unutma.

## Ayarlar
- `PORT`: dinlenecek port (barındırma hizmeti genelde kendisi verir)
