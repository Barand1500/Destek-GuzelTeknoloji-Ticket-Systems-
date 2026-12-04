const pages: Record<string, string> = {
  dashboard: 'Genel Bakış',
  inbox: 'Gelen Kutusu',
  conversations: 'Gelen Kutusu',
  tickets: 'Taleplerim',
  'phone-support': 'Telefon desteği',
  customers: 'Müşteriler',
  users: 'Personeller',
  departments: 'Departmanlar',
  roles: 'Yetki Rolleri',
  websites: 'Projeler',
  tags: 'Kategoriler',
  skills: 'Personel Yetenekleri',
  reports: 'Raporlar',
  'credit-sales': 'Kredi ve Paketler',
  agreements: 'Anlaşmalar ve Krediler',
  'response-time-rules': 'Yanıt Süreleri',
  'staff-presence': 'Personel Etkinliği',
  'activity-logs': 'İşlem Geçmişi',
  'saved-replies': 'Hazır Yanıtlar',
  calendar: 'Takvim',
  files: 'Dosyalar',
  notifications: 'Bildirimler',
  profile: 'Profil',
  surveys: 'Anketler',
  integrations: 'Entegrasyonlar',
  'notification-settings': 'Entegrasyonlar',
  settings: 'Ayarlar',
  guide: 'Rehber',
  'project-guide': 'Proje Rehberi',
};

export function presencePage(pathname: string, search = ''): string {
  const [workspace, page, detail, extra] = pathname.split('/').filter(Boolean);
  if (!['admin', 'agent', 'customer'].includes(workspace)) return 'Uygulamada';
  const params = new URLSearchParams(search);
  if (page === 'conversations' || page === 'tickets') {
    if (detail === 'new') return 'Yeni Talep';
    if (detail && extra === 'log') return 'Talep İşlem Geçmişi';
    if (detail) return 'Talep üzerinde çalışıyor';
  }
  if (page === 'customers' && detail) {
    const section = params.get('section') === 'company' ? params.get('companySection') ?? 'agreements' : params.get('section');
    const sections: Record<string, string> = {
      details: 'Müşteri Bilgileri', agreements: 'Müşteri Anlaşmaları ve Kredileri',
      people: 'Müşteri Kişileri', history: 'Müşteri Kredi Hareketleri',
      conversations: 'Müşteri Görüşmeleri', request: 'Müşteri Adına Talep Açma',
    };
    return sections[section ?? 'details'] ?? sections.details;
  }
  if (page === 'tags') {
    if (detail === 'skills') return 'Personel Yetenekleri';
    if (params.get('section') === 'statuses') return 'Kategoriler · Durumlar';
    if (params.get('section') === 'priorities') return 'Kategoriler · Öncelikler';
    return 'Kategoriler · Etiketler';
  }
  if (page === 'settings' && detail === 'payments') return 'Ödeme Ayarları';
  if (page === 'settings' && detail === 'currencies') return 'Para Birimleri';
  if (page === 'saved-replies' && params.get('tab') === 'templates') return 'Duyuru Şablonları';
  if (page === 'credit-sales') {
    if (params.get('view') === 'orders') return 'Kredi Siparişleri';
    if (params.get('view') === 'subscriptions') return 'Kredi Abonelikleri';
  }
  if (page === 'guide' && detail === 'projects') return 'Proje Rehberi';
  if (page === 'guide' && detail === 'system') return 'Sistem Rehberi';
  return pages[page] ?? 'Uygulamada';
}
