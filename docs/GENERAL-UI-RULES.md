# Genel Arayüz ve Metin Kuralları

Bu rehber proje bağımsızdır. Yeni üründe mevcut tasarım sistemini incele; bu ilkeleri o sisteme uyarla. Kullanıcıya görünen metin, form alanı, seçim kutusu, buton ve takvimlerde tutarlı davran.

## Dil ve metin

- Arayüz dilini baştan sona tutarlı kullan. Türkçe arayüzde Türkçe karakterleri doğru yaz: `ş`, `ğ`, `ı`, `İ`, `ö`, `ü`, `ç`.
- Başlık Düzeni kullan: Her anlamlı kelimenin ilk harfi büyük olsun. Örnek: `Dönem Boyunca Toplam Kredi`, `Varsayılan Departman`, `Site Adresi`.
- Bağlaç ve edatları cümlenin akışına göre küçük bırakabilirsin; aynı ekrandaki yazımı tutarlı tut.
- Kısa, doğrudan ve eylem odaklı metin yaz. Gereksiz açıklama, tekrar, dolgu ve teknik ayrıntıyı arayüze taşıma.
- Butonda eylemi belirt: `Kaydet`, `Site Ekle`, `Talebi Gönder`. Genel veya belirsiz metin kullanma.
- Alan etiketini alanın anlamıyla eşleştir. Görünen etiket, erişilebilir ad ve doğrulama mesajı birbiriyle çelişmesin.
- Yükleniyor, boş, hata ve başarı durumlarını kısa ve açık belirt. Başarısız işlemi başarı gibi gösterme.
- Aynı kavram için ekranlar arasında farklı kelimeler kullanma. Ortak terimleri tek biçimde yaz.

## Input alanları

- Projede tanımlı ortak input görünümünü ve bileşenlerini kullan. Her ekranda ayrı stil üretme.
- Etiketleri alanın üstünde veya tasarım sistemindeki standart yüzen etiket biçiminde göster. Placeholder'ı etiket yerine kullanma.
- Gerekliyse zorunluluğu görünür belirt; aynı desenle uygula.
- Input yüksekliği, iç boşluğu, kenarlığı, radius'u ve odak görünümü diğer alanlarla aynı olsun.
- Odak durumunda klavye kullanıcısına görünür işaret sun. Hata durumunu yalnız renkle anlatma.
- Alan türüne uygun `type`, `inputMode`, `autoComplete`, sınır ve doğrulama kullan. Sunucu doğrulamasını da koru.
- Salt okunur, devre dışı ve hata durumlarının görünümü ayırt edilsin; metin okunaklı kalsın.
- Mobilde input ekranı taşırmasın; etiket, değer ve klavye kullanım alanı rahat seçilsin.

## Combo box ve seçim alanları

- Tarayıcının yerel select görünümünü ancak ürün tasarımı bunu gerektiriyorsa kullan. Aksi durumda projedeki özel combo box bileşenini yeniden kullan.
- Combo box etiketini, açma okunu, seçenek listesini, seçili durumu ve hover/focus durumunu ortak bileşenden al.
- Tek seçim ve çoklu seçim davranışlarını açık ayır. Çoklu seçimde mevcut seçimleri kaybetmeden ekleme/çıkarma yap.
- Uzun seçenek listesinde arama ve klavye erişimi sağla. Arama Türkçe büyük/küçük harfleri doğru ele alsın.
- Boş, yükleniyor, sonuç yok ve devre dışı durumlarını tasarımla uyumlu göster.
- Seçenek metinlerini de aynı Başlık Düzeni ve terim sözlüğüyle yaz.
- Açılır liste dar ekranda görünür alana sığsın; yatay taşma oluşturmasın.

## Takvim ve tarih seçimi

- Projede özel takvim bileşeni varsa yeni tarih alanında onu kullan. Yerel tarayıcı tarih seçicisini kendiliğinden ekleme.
- Tek tarih, tarih aralığı ve tarih-saat ihtiyaçlarını ayır; uygun bileşeni seç.
- Takvim açma/kapatma, önceki/sonraki dönem, seçili gün, bugün, temizleme ve sınırlar tutarlı çalışsın.
- Takvim klavye ile kullanılabilsin. Escape kapatsın; odak takvimi açan kontrole dönsün.
- Takvim mobil ekranda görünür alana sığsın ve ekran dışına taşmasın.
- Tarih gösterimini ürünün yerel biçimine uydur; tarih verisini saat dilimi kaymasına yol açmayacak biçimde sakla.

## Butonlar ve kontroller

- Ortak buton sınıflarını/bileşenlerini kullan. Birincil, ikincil ve tehlikeli eylem görsel olarak ayırt edilsin.
- Birincil eylemi ekranda tek ve belirgin tut. İkincil eylemler onunla yarışmasın.
- Buton metni kısa ve eylem odaklı olsun. Simgeli butonda erişilebilir ad ekle.
- Yüklenirken tekrar gönderimi engelle ve kısa işlem durumu göster. Kontrolün devre dışı hali anlaşılır olsun.
- Mobilde dokunma hedefleri rahat seçilsin; yan yana butonlar birbirine yapışmasın veya ekrandan taşmasın.

## Görsel tutarlılık ve erişilebilirlik

- Mevcut renk, tipografi, boşluk, radius, gölge ve odak tokenlarını yeniden kullan. Yeni token gerekiyorsa ortaklaştır.
- Açık/koyu temayı, dar/geniş ekranı ve uzun metinleri kontrol et.
- Metin ve kontrol kontrastı okunaklı olsun. Bilgiyi sadece renk, hover veya simgeyle aktarma.
- Form kontrollerini gerçek etiket ve erişilebilir adla ilişkilendir. Durumu uygun ARIA özellikleriyle belirt.
- Hareketi gerekli olduğunda kullan; azaltılmış hareket tercihini gözet.

## Uygulama kontrolü

- Kod yazmadan önce projedeki ortak input, combo box, buton ve takvim bileşenlerini bul.
- Aynı iş için yeni özel bileşen oluşturmadan önce var olanı genişletmenin uygun olup olmadığını değerlendir.
- Değişiklikten sonra etkilenen ekranı masaüstü ve mobil genişlikte incele. Metin taşması, odak, açılır menü konumu ve form durumlarını kontrol et.
- Arayüz kuralını bir yerde değiştirdiysen aynı bileşeni kullanan diğer ekranlara etkisini tara.

## Bu projedeki bileşen ve yapı haritası

Bu bölüm bu depoya özeldir. Başka projede dosya adlarını kopyalama; önce o projenin bileşenlerini bul.

### Input

- Genel metin, sayı, tarih ve textarea alanları çoğunlukla yerel HTML kontrolleridir. Ortak görünüm `frontend/src/theme.css` içindeki `label:has(> .field-label)` ve `frontend/src/styles.css` içindeki tema kurallarıyla verilir.
- Yüzen etiket için `field-label` sınıfını kullan. Bileşen olmayan yeni bir input görünümü üretmeden önce bu standardı uygula.
- Özel inputlar: e-posta önerili `frontend/src/components/EmailInput.tsx`, para girişi `frontend/src/features/credit-store/MoneyInput.tsx`.

### Select ve ComboBox

- Temel tekli ve çoklu seçim: `frontend/src/components/DropdownSelect.tsx` içindeki `DropdownSelect` ve `MultiDropdownSelect`. `styled-dropdown` sınıflarını ve ortak seçenek stilini kullan.
- Aranabilir tek seçim: `frontend/src/components/SearchableDropdown.tsx` içindeki `SearchableDropdown`.
- Sunucudan sayfalı dizin seçimi: `frontend/src/components/DirectorySelect.tsx`; veri kaynağı için `DropdownSelect` kullanır.
- Projeye özgü seçimlerde önce bu bileşenleri değerlendir. Native `<select>` ekleyerek arayüzü parçalama.

### Modal

- Ortak silme/onay modalı: `frontend/src/components/DeleteModal.tsx`. Portal, `role="dialog"`, `aria-modal`, Escape ile kapatma, odak yönetimi ve bekleyen işlem koruması içerir.
- Görsel temel sınıflar `.confirm-backdrop` ve `.confirm-modal`, `frontend/src/styles.css` içindedir. Bazı geniş iş akışları bu sınıfları özelleştirerek kullanır.
- Projede bütün modal türlerini kapsayan tek bir modal bileşeni yok. Yeni modal açmadan önce `DeleteModal` ve mevcut `confirm-modal` kullanımını incele; özel modal gerekiyorsa ortak odak, Escape, mobil boyut ve tema davranışlarını koru.

### Tablo

- Mobilde açılır kayıt görünümüne dönüşen tablo: `frontend/src/components/ResponsiveTable.tsx` (`ResponsiveTable`). Mevcut masaüstü tablosunu korur.
- Sıralanabilir başlık ve sıralama mantığı: `frontend/src/components/TableSorting.tsx` (`SortableTableHead`, `useTableSort`, `sortTableRows`).
- Standart yönetim tablo sınıfları `management-table` ve sarmalayıcı stilleri ana stil dosyalarında tanımlıdır. Tabloyu mobilde yatay taşmaya bırakmadan önce `ResponsiveTable` kullan.

### Tarih ve takvim

- Tarih aralığı seçimi: `frontend/src/components/DateRangeField.tsx`, stilleri `frontend/src/components/date-range.css`.
- Tek tarih ve min/max sınırları: `frontend/src/components/AgreementDateField.tsx`.
- Yeni tarih alanı eklerken uygun özel takvimi yeniden kullan. Tarayıcının native date picker'ını varsayılan olarak kullanma.

### API çağrısı ve veri durumu

- HTTP istemcisi `frontend/src/services/api.ts` içindeki Axios `api` örneğidir. Taban adresi `/api/v1`; cookie, token yenileme ve hata metni burada yönetilir.
- Ekran verisi için projede yaygın yaklaşım TanStack Query `useQuery` ve `useMutation` ile `api.get/post/put/patch/delete` çağırmaktır.
- Başarılı yazma işleminden sonra ilgili query anahtarlarını geçersiz kıl. Ekrana özel `fetch` veya ikinci HTTP istemcisi ekleme.
- Sunucu hata metnini kullanıcıya sunarken `errorText` yardımcı işlevini kullan.

### Form doğrulama

- İstemcide HTML doğrulamasını (`required`, `type`, `min`, `max`, `pattern`, `maxLength`) uygun yerde kullan. Gerekirse `reportValidity()` veya `setCustomValidity()` ile anlaşılır alan hatası göster.
- İstemci kontrolü sunucu doğrulamasının yerine geçmez. API sınırında backend şemaları çoğunlukla Zod ile tanımlıdır (`backend/src/routes`, `backend/src/validators`).
- Hata mesajında alanı belirt, düzeltme yolunu anlaşılır kıl ve hatayı yalnız renkle verme.

### Tasarım tokenları ve responsive stil

- Temel renk ve yüzey tokenları `frontend/src/theme.css` içindeki `:root` ve tema seçicilerinde tanımlıdır. Öne çıkanlar: `--surface`, `--border`, `--text`, `--muted`, `--ui-text-primary`, `--ui-text-secondary`, `--ui-accent`, `--ui-tab-indicator`.
- Tipografi tokenları `frontend/src/typography.css`; okunabilirlik ve boyut ayarları `frontend/src/readability.css` içindedir.
- Genel bileşen ve tema kuralları `frontend/src/styles.css`; mobil düzenler ilgili `*-mobile.css` dosyaları ve bileşen stillerindeki media query'lerde bulunur.
- Sabit renk ve boyut değerlerini yeni ekranda çoğaltma. Önce var olan tokenı kullan; gerçekten ortak bir değer eksikse token ekle.
- Responsive kontrolü en az dar telefon ve geniş masaüstünde yap. Modal ve dropdown'ların viewport dışına çıkmadığını, input ve tablo içeriklerinin yatay taşmadığını doğrula.
