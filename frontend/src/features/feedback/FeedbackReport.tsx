import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DropdownSelect } from '../../components/DropdownSelect';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { api } from '../../services/api';
import { useAuth } from '../auth/Auth';
import { Pagination } from '../management/shared';
import { Link } from 'react-router-dom';
import { conversationPath } from '../../router/paths';
import { hasPermission } from '../auth/permissions';
import './feedback-report.css';

export type StaffFeedback = { id: string; name: string; count: number; average: number | null; distribution: Record<string, number> };
type Row = { id: string; createdAt: string; submittedAt: string | null; expiresAt: string; rating: number | null; comment: string | null; excludedAt: string | null; excludedReason: string | null; staff: { id: string; name: string }; customer: { id: string; name: string }; conversation: { id: string; number: number; subject: string }; delivery: { channel: string | null; status: string; lastError: string | null } };
type Result = { data: { rows: Row[]; staff: StaffFeedback[]; summary: { count: number; average: number | null } }; pagination: { page: number; limit: number; total: number; totalPages: number } };
export function useFeedbackAggregate(days: number) {
  return useQuery({ queryKey: ['feedback-aggregate', days], queryFn: async () => (await api.get<Result>('/feedback/reports', { params: { days, limit: 1 } })).data.data, staleTime: 30_000 });
}
export const feedbackLabel = (staff?: StaffFeedback) => staff?.count ? `${staff.average?.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) ?? '—'} / 5 · ${staff.count} değerlendirme${staff.count < 5 ? ' · Sınırlı veri' : ''}` : 'Henüz değerlendirme yok';

function ExcludeFeedback({ row, onClose }: { row: Row; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const client = useQueryClient();
  const mutation = useMutation({ mutationFn: () => api.patch(`/feedback/reports/${row.id}/exclude`, { reason: reason.trim() }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['feedback-reports'] }); void client.invalidateQueries({ queryKey: ['feedback-aggregate'] }); onClose(); } });
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="feedback-exclude-dialog confirm-modal" onCancel={event => { if (mutation.isPending) event.preventDefault(); else onClose(); }} aria-labelledby="feedback-exclude-title">
    <h2 id="feedback-exclude-title">Değerlendirmeyi hariç tut</h2><p>Kayıt ve gerekçe korunur; puan ortalamaya dahil edilmez.</p>
    <form onSubmit={event => { event.preventDefault(); if (reason.trim().length >= 10) mutation.mutate(); }}>
      <label htmlFor="feedback-exclude-reason">Gerekçe (en az 10 karakter)</label><textarea id="feedback-exclude-reason" minLength={10} maxLength={1000} required value={reason} onChange={event => setReason(event.target.value)} disabled={mutation.isPending} />
      {mutation.isError && <p role="alert">İşlem tamamlanamadı. Lütfen tekrar deneyin.</p>}
      <div className="confirm-actions"><button type="button" className="button secondary" disabled={mutation.isPending} onClick={onClose}>Vazgeç</button><button className="button danger" disabled={mutation.isPending || reason.trim().length < 10}>{mutation.isPending ? 'Kaydediliyor…' : 'Hariç Tut'}</button></div>
    </form>
  </dialog>;
}

export function FeedbackReport({ days, initialStaffId = '', staffOptions = [] }: { days: number; initialStaffId?: string; staffOptions?: { id: string; name: string }[] }) {
  const { user } = useAuth();
  const [staffId, setStaffId] = useState(initialStaffId);
  const [rating, setRating] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const [exclude, setExclude] = useState<Row | null>(null);
  useEffect(() => { setPage(1); }, [days]);
  const query = useQuery({ queryKey: ['feedback-reports', days, staffId, rating, search, page, limit], queryFn: async ({ signal }) => (await api.get<Result>('/feedback/reports', { signal, params: { days, staffId: staffId || undefined, rating: rating || undefined, search: search || undefined, page, limit } })).data });
  const rows = Array.isArray(query.data?.data?.rows) ? query.data.data.rows : [];
  const staff = [...new Map([...staffOptions, ...(Array.isArray(query.data?.data?.staff) ? query.data.data.staff : [])].map(person => [person.id, person])).values()];
  const aggregates = Array.isArray(query.data?.data?.staff) ? query.data.data.staff : [];
  const distribution = [5, 4, 3, 2, 1].map(score => ({
    score,
    count: aggregates.reduce((count, person) => count + (person.distribution?.[String(score)] ?? 0), 0),
  }));
  const totalScore = distribution.reduce((total, item) => total + item.score * item.count, 0);
  const evaluationCount = distribution.reduce((total, item) => total + item.count, 0);
  const averageScore = evaluationCount ? (totalScore / evaluationCount).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '—';
  return <section className="report-panel feedback-report" aria-label="Personel Değerlendirmeleri">
    <div className="report-panel-heading"><h2>Değerlendirmeler</h2>
      {!query.isPending && !query.isError && <div className="feedback-distribution" aria-label="Puan dağılımı">
        {distribution.map(({ score, count }) => <span key={score} aria-label={`${score} yıldız: ${count}`}>{score}: <strong>{count}</strong></span>)}
        <span className="feedback-total-score" aria-label={`Ortalama puan: ${averageScore} / 5`} title="5 üzerinden ortalama puan">Toplam: <strong>{averageScore} / 5</strong></span>
        <span aria-label={`Toplam değerlendirme: ${evaluationCount}`}>Değerlendirme: <strong>{evaluationCount}</strong></span>
      </div>}
    </div>
    <div className="feedback-report-filters">
      <label className="feedback-search management-search"><span className="field-label">Ara</span><input type="search" value={search} maxLength={100} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
      <DropdownSelect label="Personel" ariaLabel="Değerlendirme Personeli" value={staffId} onChange={value => { setStaffId(value); setPage(1); }} options={[{ value: '', label: 'Tüm Personel' }, ...staff.map(person => ({ value: person.id, label: person.name }))]} />
      <DropdownSelect label="Puan" ariaLabel="Değerlendirme Puanı" value={rating} onChange={value => { setRating(value); setPage(1); }} options={[{ value: '', label: 'Tüm Puanlar' }, ...[5,4,3,2,1].map(value => ({ value: String(value), label: `${value} yıldız` }))]} />
      <DropdownSelect label="Kayıt Sayısı" ariaLabel="Değerlendirme Kayıt Sayısı" value={String(limit)} onChange={value => { setLimit(Number(value)); setPage(1); }} options={[10,15,20,50].map(value => ({ value: String(value), label: String(value) }))} />
    </div>
    {query.isPending && <p role="status">Değerlendirmeler yükleniyor…</p>}
    {query.isError && <div><p role="alert">Değerlendirmeler yüklenemedi.</p><button className="button secondary" onClick={() => void query.refetch()}>Tekrar Dene</button></div>}
    {!query.isPending && !query.isError && <>
      <div className="management-table-wrap"><ResponsiveTable mobilePrimary={1} className="management-table feedback-report-table" aria-label="Değerlendirme kayıtları"><thead><tr><th>Tarih</th><th>Talep / Müşteri</th><th>Personel</th><th>Puan</th><th>Yorum</th><th>Gönderim</th><th>Durum</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}>
        <td data-label="Tarih">{new Date(row.submittedAt ?? row.createdAt).toLocaleString('tr-TR')}</td>
        <td data-label="Talep / Müşteri">{hasPermission(user, 'conversations.view') ? <Link to={conversationPath(user!.role, row.conversation.id)}>#TK-{String(row.conversation.number).padStart(5, '0')}</Link> : <strong>#TK-{String(row.conversation.number).padStart(5, '0')}</strong>}<small>{row.conversation.subject}</small><small>{row.customer.name}</small></td>
        <td data-label="Personel">{row.staff.name}</td><td data-label="Puan">{row.rating === null ? 'Yanıt bekleniyor' : `${row.rating} / 5`}</td><td data-label="Yorum">{row.comment || '—'}</td>
        <td data-label="Gönderim">{row.delivery.channel || 'Kanal yok'}{!['SENT', 'DELIVERED', 'IN_APP'].includes(row.delivery.status) && <> · {({ FAILED: 'Gönderilemedi', PENDING: 'Bekliyor', PROCESSING: 'Gönderiliyor', CANCELLED: 'İptal edildi', NOT_AVAILABLE: 'Gönderim yok', UNAVAILABLE: 'Gönderim yok' } as Record<string, string>)[row.delivery.status] ?? row.delivery.status}</>}{row.delivery.lastError && <small>{row.delivery.lastError}</small>}</td>
        <td data-label="Durum">{row.excludedAt ? <><strong>Hariç tutuldu</strong><small>{row.excludedReason}</small></> : <>{row.rating === null ? 'Bekliyor' : 'Dahil'}{user?.role === 'ADMIN' && row.rating !== null && <button className="button secondary" type="button" onClick={() => setExclude(row)}>Hariç Tut</button>}</>}</td>
      </tr>)}</tbody></ResponsiveTable></div>
      {!rows.length && <p className="report-note">Filtrelere uygun değerlendirme bulunmuyor.</p>}
      {!!query.data?.pagination?.total && <Pagination pagination={query.data.pagination} onChange={setPage} alwaysVisible />}
    </>}
    {exclude && <ExcludeFeedback row={exclude} onClose={() => setExclude(null)} />}
  </section>;
}
