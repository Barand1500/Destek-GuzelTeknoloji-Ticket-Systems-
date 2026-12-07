# Finans ekranlarını rol izinlerine ayırma

Kullanıcı kredi/paket, ödeme ayarları ve para birimi ekranlarının özel rollere atanmasını onayladı. Her ekran için görüntüleme ve düzenleme izni olacak. Sistem yöneticisi erişimi korunacak. Mevcut özel rollere otomatik izin eklenmeyecek; entegrasyon izni bu ekranları açmayacak.

1. `permissions.ts` kataloğuna creditSales, payments ve currencies gruplarını ekle. Kredi/paket siparişleri, abonelikler ve ödeme iade işlemleri creditSales iznine bağlı kalacak. Ödeme sağlayıcı ayarları payments, kur işlemleri currencies kullanacak.
2. Frontend route/menü/ilk erişilebilir sayfa haritasını ve dört finans bileşeninin düzenleme kontrollerini yeni izinlere bağla. Rol editöründe işlem açıklamalarını güncelle.
3. Önce başarısız regresyon: izin grupları, birbirinden bağımsız okuma, izinsiz değişikliklerin reddi. Sonra backend/frontend tip kontrolü ve özel rollü tarayıcıyla menü, salt okunur ekranlar ve rol kataloğunu doğrula. Sentetik veritabanı kullan; gerçek ödeme veya sağlayıcı çağrısı yapma.
