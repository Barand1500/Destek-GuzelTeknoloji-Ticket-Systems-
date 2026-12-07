import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Clock3, MessageSquare, RefreshCw, ShieldCheck, Star, UserRound } from 'lucide-react';
import './ticket-rating.css';

export type TicketRatingState = 'ready' | 'submitted' | 'expired' | 'reopened' | 'unavailable' | 'loading' | 'error';
export type TicketRatingContext = {
  ticketNumber: string;
  subject: string;
  staffName: string;
  expiresAt: string;
};
export type TicketRatingAnswer = { rating: number; comment: string };
type Props = {
  state: TicketRatingState;
  context?: TicketRatingContext;
  onSubmit: (answer: TicketRatingAnswer) => Promise<void>;
  onRetry?: () => void;
  answer?: { rating: number; comment: string | null };
  inline?: boolean;
};

const scores = ['Hiç memnun kalmadım', 'Memnun kalmadım', 'Kararsızım', 'Memnun kaldım', 'Çok memnun kaldım'];
const notices = {
  submitted: ['Bu talep için değerlendirme alındı.', 'Her talep için bir değerlendirme yapılabilir. Geri bildiriminiz için teşekkür ederiz.'],
  expired: ['Değerlendirme süresi doldu.', 'Bu bağlantının 7 günlük değerlendirme süresi sona erdi. Artık puan verilemez.'],
  reopened: ['Talebiniz yeniden açıldı.', 'Destek süreciniz devam ediyor. Talebiniz tekrar çözüldüğünde, bağlantının süresi dolmamışsa değerlendirebilirsiniz.'],
  unavailable: ['Değerlendirme bağlantısı kullanılamıyor.', 'Bağlantı geçersiz veya artık kullanılamıyor. Size gönderilen bağlantıyı kontrol edin.'],
  loading: ['Değerlendirme yükleniyor…', 'Talebinize ait değerlendirme bilgileri hazırlanıyor.'],
  error: ['Değerlendirme yüklenemedi.', 'Şu anda bağlantı kurulamıyor. Lütfen tekrar deneyin.'],
} satisfies Record<Exclude<TicketRatingState, 'ready'>, [string, string]>;

/** Availability and recipient identity must come from the server, never URL parameters. */
export function TicketRatingScreen({ state, context, onSubmit, onRetry, answer, inline }: Props) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const successHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (sent) successHeading.current?.focus(); }, [sent]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || sent || state !== 'ready' || !context || rating < 1 || rating > 5) return;
    submitting.current = true;
    setPending(true);
    setError('');
    try {
      await onSubmit({ rating, comment: comment.trim() });
      setSent(true);
    } catch {
      setError('Değerlendirmeniz gönderilemedi. Puanınız ve yorumunuz korunuyor; lütfen tekrar deneyin.');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const ready = state === 'ready' && !!context && !sent;
  const noticeState = state === 'ready' ? 'unavailable' : state;
  const [title, description] = sent
    ? ['Değerlendirmeniz için teşekkür ederiz.', 'Geri bildiriminiz alındı. Destek deneyimimizi geliştirmemize yardımcı oldunuz.']
    : notices[noticeState];
  const NoticeIcon = sent || state === 'submitted' ? Check : state === 'expired' ? Clock3 : MessageSquare;
  const expiry = context ? new Date(context.expiresAt) : null;
  const expiryLabel = expiry && !Number.isNaN(expiry.getTime())
    ? new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long' }).format(expiry) : null;

  const Container = inline ? 'div' : 'main';
  return <Container className={inline ? 'ticket-rating-inline' : 'ticket-rating-page'}>
    <div className="ticket-rating-shell">
      {!inline && <div className="ticket-rating-brand" aria-label="Destek">
        <img src="/images/brand-mark.png" alt="" width="36" height="36" />
        <span>destek.</span>
      </div>}
      <section className="ticket-rating-card" aria-labelledby="ticket-rating-title" aria-busy={pending || state === 'loading'}>
        {ready ? <>
          <header className="ticket-rating-heading">
            {!inline && <span className="ticket-rating-eyebrow">DESTEK DENEYİMİNİZ</span>}
            <h1 id="ticket-rating-title">Desteğimizi değerlendirin</h1>
            {!inline && <p>Personelimizin desteğini nasıl değerlendirirsiniz?</p>}
          </header>
          <div className="ticket-rating-context">
            {!inline && <><span className="ticket-rating-number">{context.ticketNumber}</span>
            <strong>{context.subject}</strong></>}
            <div className="ticket-rating-person"><UserRound size={18} aria-hidden="true" /><span>Değerlendirilen personel<strong>{context.staffName}</strong></span></div>
          </div>
          <form onSubmit={submit}>
            <fieldset className="ticket-rating-scores" disabled={pending} aria-describedby="ticket-rating-score-hint">
              <legend>Memnuniyet puanınız</legend>
              <div className="ticket-rating-stars">
                {scores.map((label, index) => <label className={`ticket-rating-star${rating > index ? ' is-selected' : ''}`} key={label}>
                  <input type="radio" name="ticket-rating" value={index + 1} checked={rating === index + 1}
                    onChange={() => setRating(index + 1)} aria-label={`${index + 1} yıldız · ${label}`} required />
                  <Star size={29} aria-hidden="true" />
                </label>)}
              </div>
              <p id="ticket-rating-score-hint" aria-live="polite">{rating ? `${rating} / 5 · ${scores[rating - 1]}` : '1 en düşük, 5 en yüksek puan'}</p>
            </fieldset>
            <label className="ticket-rating-comment" htmlFor="ticket-rating-comment">Yorumunuz (isteğe bağlı)</label>
            <textarea id="ticket-rating-comment" value={comment} onChange={event => setComment(event.target.value)}
              maxLength={2000} rows={inline ? 2 : 4} disabled={pending} placeholder="Destek deneyiminizi paylaşabilirsiniz."
              aria-describedby="ticket-rating-comment-hint" />
            <div id="ticket-rating-comment-hint" className="ticket-rating-comment-hint"><span>Yorumunuza şifre veya özel bilgi eklemeyin.</span><span>{comment.length} / 2000</span></div>
            {error && <p className="ticket-rating-error" role="alert">{error}</p>}
            <button className="button primary ticket-rating-submit" type="submit" disabled={!rating || pending}>
              {pending ? 'Gönderiliyor…' : 'Değerlendirmeyi Gönder'}
            </button>
            <p className="ticket-rating-note"><ShieldCheck size={17} aria-hidden="true" /><span>Bu talep için yalnızca bir değerlendirme yapabilirsiniz. Gönderdikten sonra değiştirilemez.</span></p>
            {!inline && expiryLabel && <p className="ticket-rating-expiry">Son değerlendirme tarihi: {expiryLabel}</p>}
          </form>
        </> : <div className="ticket-rating-notice" role="status">
          <span className="ticket-rating-notice-icon"><NoticeIcon size={28} aria-hidden="true" /></span>
          <h1 id="ticket-rating-title" ref={successHeading} tabIndex={-1}>{title}</h1>
          <p>{description}</p>
          {(state === 'submitted' || sent) && <div className="ticket-rating-result">
            {(answer?.rating ?? rating) > 0 && <div className="ticket-rating-result-stars" aria-hidden="true">{[1,2,3,4,5].map(score => <Star key={score} size={20} fill={score <= (answer?.rating ?? rating) ? 'currentColor' : 'none'} />)}</div>}
            <strong>{(answer?.rating ?? rating) ? `${answer?.rating ?? rating} / 5 yıldız` : ''}</strong>
            {(answer?.comment ?? comment) && <p>{answer?.comment ?? comment}</p>}
          </div>}
          {state === 'error' && onRetry && <button className="button secondary" type="button" onClick={onRetry}><RefreshCw size={16} aria-hidden="true" />Tekrar Dene</button>}
        </div>}
      </section>
      <p className="ticket-rating-footer">Görüşleriniz, destek kalitemizi geliştirmemize yardımcı olur.</p>
    </div>
  </Container>;
}
