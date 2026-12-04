# CloudPanel üzerinde API başlangıcı

Proje kökündeki `ecosystem.config.cjs`, API dosyasını ve çalışma klasörünü
kendi konumundan hesaplar. Böylece PM2 hangi klasörden çağrılırsa çağrılsın
`backend/.env` dosyası aynı çalışma klasöründen okunur. Ayar dosyası parola içermez.

Sunucuda site kullanıcısıyla proje köküne gidin. İlk kurulumda:

```bash
cd ~/htdocs/destek.guzelteknoloji.com
npm run build -w backend
npm run server:startup
```

`server:startup`, uygulamayı yapılandırma dosyasından başlatır veya yeniden
başlatır, PM2 listesini kaydeder ve mevcut site kullanıcısına bir `@reboot`
görevi kurar. `sudo` veya CloudPanel formu gerekmez. Mevcut diğer cron görevleri
korunur; komut tekrar çalıştırıldığında kendi görevini günceller, çoğaltmaz.
Sunucuda çalışan cron servisi ve kullanıcı için `crontab` izni gerekir.

Normal güncellemeden sonra:

```bash
npm run build -w backend
npm run server:restart
```

Yalnızca başlatmak için `npm run server:start` kullanılabilir; bu komut da
aynı yapılandırmayı kullanır. Başlatma ve yeniden başlatma komutları PM2 listesini
kaydeder. Açılış görevi yalnızca `server:startup` komutuyla kurulur.
Node.js sürümü veya proje yolu değişirse yeni ortamda `server:startup` komutunu
yeniden çalıştırın. Açılış çıktısı `~/.pm2/destek-api-startup.log` dosyasındadır.

Mevcut süreç farklı bir ad kullanıyorsa önce `pm2 status` ile kontrol edin.
Aynı API'yi farklı adlarla iki kez başlatmayın; aynı portu kullanamazlar.

Bu tanım uygulama çöktüğünde artan bekleme süreleriyle yeniden başlatır.
Sunucu tamamen yeniden açıldığında, `server:startup` tarafından kurulan görev
aynı yapılandırmadan API'yi başlatır. `ecosystem.config.cjs` dosyasını yüklemek
tek başına açılış görevini kurmaz; kurulum komutu sunucuda çalıştırılmalıdır.

## Güvenlik ayarları hatası

Giriş ekranı `/api/v1/auth/security` isteği başarısız olduğunda bu hatayı gösterir.
API'nin durması, veritabanının erişilememesi ve şifreli ayarın açılamaması
ayrı nedenlerdir. Ekrandaki mesaj tek başına hangisinin gerçekleştiğini göstermez.

Cloudflare ayarları `TurnstileSettings` tablosunda saklanır. Kayıt yoksa
`TURNSTILE_*` ortam değişkenleri kullanılır. Veritabanındaki gizli anahtar
`JWT_ACCESS_SECRET` üzerinden türetilen anahtarla şifrelenir; bu değişkenin
farklı çalıştırmalarda değişmesi eski şifreli değerin okunmasını engeller.
Anahtarı veya gizli değerleri hata çıktılarıyla paylaşmayın.

Hata sırasında yeniden başlatmadan önce:

```bash
pm2 status
pm2 logs destek-api --lines 50 --nostream
curl -i http://127.0.0.1:3000/api/v1/auth/security
```

API farklı portta çalışıyorsa `3000` yerine yapılandırılmış portu kullanın.
Başlangıçta veritabanına bağlantı kurulamazsa API dinlemeye başlamadan kapanır;
PM2 ayarındaki gecikmeli yeniden başlatma bu geçici kesintide yeniden dener.
