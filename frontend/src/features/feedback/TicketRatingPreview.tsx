import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { TicketRatingScreen, type TicketRatingState } from './TicketRatingScreen';

const states: Record<string, TicketRatingState> = {
  yanitlandi: 'submitted', 'suresi-doldu': 'expired', 'yeniden-acildi': 'reopened',
  gecersiz: 'unavailable', yukleniyor: 'loading', hata: 'error',
};

/** Development fixture only. No votes or messages are persisted or sent. */
export function TicketRatingPreview() {
  const [search, setSearch] = useSearchParams();
  const mode = search.get('durum') ?? '';
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.getItem('helpdesk-theme') === 'dark' ? 'dark' : 'light';
  }, []);
  return <>
    <p className="ticket-rating-preview-banner">Önizleme · Gerçek değerlendirme kaydedilmez.</p>
    <TicketRatingScreen key={mode} state={states[mode] ?? 'ready'} context={{
      ticketNumber: '#TK-00142',
      subject: mode === 'uzun' ? 'UzunTalepBaşlığı'.repeat(24) : 'E-posta bağlantı sorununun giderilmesi',
      staffName: mode === 'uzun' ? 'UzunPersonelAdı'.repeat(16) : 'Örnek Destek Personeli',
      expiresAt: '2026-12-12T20:59:59Z',
    }} onRetry={() => setSearch({})} onSubmit={async () => {
      if (mode === 'gonderim-hatasi') throw new Error('Preview failure');
      if (mode === 'gonderiliyor') await new Promise<void>(() => {});
    }} />
  </>;
}
