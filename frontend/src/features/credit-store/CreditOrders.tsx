import { ResponsiveTable } from "../../components/ResponsiveTable";
import { bankCancellationConfirmed } from './reversal-labels';
import { PaymentReversalPanel } from "./PaymentReversalPanel";
import { PaymentReviews } from "./PaymentSettings";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/api";
import { DropdownSelect } from "../../components/DropdownSelect";
import { ErrorMessage, Pagination } from "../management/shared";
import { useAuth } from "../auth/Auth";
import { hasPermission } from "../auth/permissions";
import { count, money, periodLabel } from "./types";
import "./credit-orders.css";

type Order = {
  id: string;
  number: number | string;
  kind: "TOP_UP" | "SUBSCRIPTION";
  name: string;
  credits: number;
  usedCredits?: number;
  canBankCancel?: boolean;
  refundRequest?: { status: string } | null;
  total: string;
  currency: string;
  unitPrice: string | null;
  validityDays: number | null;
  periodMonths: number | null;
  periodName?: string | null;
  status: "PENDING" | "CANCELLED" | "PAID" | "FAILED" | "PARTIAL_REFUND" | "REFUNDED";
  reversals?: { id: string; kind?: string; status: string; amount: string; credits: number }[];
  createdAt: string;
  paidAt?: string | null;
  cancelledAt: string | null;
  paymentInProgress?: boolean;
  bankTransferPending?: boolean;
  bankTransferNote?: string | null;
  customer?: { id: string; name: string; company?: string | null };
};
type OrdersPage = {
  data: Order[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};
const statuses = {
  PENDING: "Ödeme bekliyor",
  CANCELLED: "İptal edildi",
  PAID: "Ödendi",
  FAILED: "Başarısız",
  PARTIAL_REFUND: "Kısmen iade edildi",
  REFUNDED: "İade edildi",
};
export function CreditOrders({ admin = false }: { admin?: boolean }) {
  const { user } = useAuth(),
    client = useQueryClient();
  const [params] = useSearchParams();
  const subscriptionId = params.get("subscriptionId") || undefined;
  const base = admin ? "/credit-sales/orders" : "/my/credit-store/orders";
  const canCancel = admin ? hasPermission(user, "integrations.update") : user?.role === 'CUSTOMER';
  const [page, setPage] = useState(1),
    [limit, setLimit] = useState(20),
    [search, setSearch] = useState(""),
    [term, setTerm] = useState(""),
    [status, setStatus] = useState("");
  const refundRequested = status === "refund-request";
  const [target, setTarget] = useState<Order | null>(null),
    [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [reviewOrderId, setReviewOrderId] = useState<string | null>(null);
  const [expandedOrders, setExpandedOrders] = useState<Record<string, boolean>>({});
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [reversalKind, setReversalKind] = useState<'REFUND' | 'CANCEL'>('REFUND');
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const orders = useQuery({
    queryKey: [base, { page, limit, search: term, status, subscriptionId, refundRequested }],
    queryFn: async () =>
      (
        await api.get(base, {
          params: {
            page,
            limit,
            ...(refundRequested ? { refundRequested: 'true' } : {}),
            ...(subscriptionId ? { subscriptionId } : {}),
            ...(term ? { search: term } : {}),
            ...(!refundRequested && status ? { status } : {}),
          },
        })
      ).data as OrdersPage,
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api.post(`${base}/${id}/cancel`),
    onSuccess: async () => {
      setTarget(null);
      setMessage("Sipariş iptal edildi. Kredi bakiyeniz değişmedi.");
      await Promise.all([
        client.invalidateQueries({ queryKey: [base] }),
        client.invalidateQueries({ queryKey: ["credit-store"] }),
        client.invalidateQueries({ queryKey: ["/my/credit-store/subscriptions"] }),
        client.invalidateQueries({ queryKey: ["agreements"] }),
        client.invalidateQueries({ queryKey: ["notifications"] }),
      ]);
    },
  });
  const approveTransfer = useMutation({
    mutationFn: (id: string) => api.post(`/credit-sales/orders/${id}/bank-transfer/approve`),
    onSuccess: async () => {
      setMessage("Havale ödemesi onaylandı ve krediler müşteriye tanımlandı.");
      await Promise.all([
        client.invalidateQueries({ queryKey: [base] }),
        client.invalidateQueries({ queryKey: ["agreements"] }),
        client.invalidateQueries({ queryKey: ["notifications"] }),
      ]);
    },
  });
  const rejectTransfer = useMutation({
    mutationFn: (id: string) => api.post(`/credit-sales/orders/${id}/bank-transfer/reject`, {}),
    onSuccess: async () => {
      setMessage("Havale ödeme bildirimi reddedildi.");
      await client.invalidateQueries({ queryKey: [base] });
    },
  });
  useEffect(() => {
    if (target && !dialog.current?.open) dialog.current?.showModal();
  }, [target]);
  useEffect(() => { setPage(1); }, [subscriptionId]);
  const rows = orders.data?.data ?? [];
  useEffect(() => {
    const pagination = orders.data?.pagination;
    if (pagination && page > Math.max(1, pagination.totalPages))
      setPage(Math.max(1, pagination.totalPages));
  }, [orders.data, page]);
  return (
    <section className="credit-orders" aria-label="Siparişler">
      {admin && refundOrderId && <PaymentReversalPanel key={`${refundOrderId}-${reversalKind}`} kind={reversalKind} orderId={refundOrderId} onClose={() => setRefundOrderId(null)} />}
      {admin && reviewOrderId && <PaymentReviews key={reviewOrderId} editable={canCancel} orderId={reviewOrderId} onClose={() => setReviewOrderId(null)} />}
      {subscriptionId && <div className="credit-store-notice" role="status">Yalnızca seçilen aboneliğin siparişleri gösteriliyor. <Link to={(() => { const next = new URLSearchParams(params); next.delete('subscriptionId'); return '?' + next.toString(); })()} onClick={() => { setPage(1); setSearch(''); setTerm(''); setStatus(''); }}>Tüm siparişleri göster</Link></div>}
      <div className={`credit-orders-filters${mobileFiltersOpen ? ' customer-filters-expanded' : ''}`}>
        <label className="credit-orders-search">
          <span className="field-label">Ara</span>
          <input
            aria-label="Sipariş Ara"
            maxLength={100}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {<button type="button" className="customer-filter-toggle" aria-label="Sipariş Filtreleri" aria-expanded={mobileFiltersOpen} onClick={() => setMobileFiltersOpen(open => !open)}>Filtreler{status ? ' (1)' : ''}</button>}
        <DropdownSelect
          label="Durum"
          ariaLabel="Sipariş Durumu"
          value={status}
          options={[
            { value: "", label: "Tüm durumlar" },
            ...(admin ? [{ value: "refund-request", label: "İade talebi bekliyor" }] : []),
            ...Object.entries(statuses).map(([value, label]) => ({
              value,
              label,
            })),
          ]}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <DropdownSelect
          label="Sayfa başına"
          ariaLabel="Sipariş Sayısı"
          value={String(limit)}
          options={[20, 50, 100].map((value) => ({
            value: String(value),
            label: String(value),
          }))}
          onChange={(value) => {
            setLimit(Number(value));
            setPage(1);
          }}
        />
      </div>
      {message && <p role="status">{message}</p>}
      {orders.isPending && <p role="status">Siparişler yükleniyor…</p>}
      {orders.isError && (
        <div>
          <ErrorMessage error={orders.error} />
          <button
            type="button"
            className="button secondary"
            onClick={() => void orders.refetch()}
          >
            Tekrar Dene
          </button>
        </div>
      )}
      {!orders.isPending && !orders.isError && (
        <>
          {rows.length === 0 ? (
            <p className="management-empty">Bu görünümde sipariş bulunamadı.</p>
          ) : (
            <div className="credit-orders-table-wrap">
              <ResponsiveTable mobilePrimary={admin ? 3 : 2} className="credit-orders-table">
                <thead>
                  <tr>
                    <th>Tarih</th>
                    <th>Sipariş No</th>
                    {admin && <th>Müşteri</th>}
                    <th>Paket</th>
                    <th>Kredi</th>
                    <th>Tutar</th>
                    <th>Durum</th>
                    {(canCancel || !admin) && (
                      <th>
                        <span className="credit-orders-action-label">
                          İşlem
                        </span>
                      </th>
                    )}
                    {!admin && <th className="customer-row-toggle-cell">Detaylar</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((order) => (
                    <tr key={order.id} className={expandedOrders[order.id] ? 'customer-row-expanded' : undefined}>
                      <td data-label="Tarih" className="customer-row-detail">
                        <time dateTime={order.createdAt}>
                          {new Date(order.createdAt).toLocaleString("tr-TR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </time>
                      </td>
                      <td data-label="Sipariş No" className="customer-row-detail">{order.number}</td>
                      {admin && (
                        <td>
                          {order.customer?.name ?? "—"}
                          {order.customer?.company && (
                            <small>{order.customer.company}</small>
                          )}
                        </td>
                      )}
                      <td className="customer-row-title">
                        {order.name}
                        <small>
                          {order.kind === "SUBSCRIPTION"
                            ? periodLabel({
                                ...order,
                                periodDays: order.validityDays,
                              })
                            : order.validityDays
                              ? `${count(order.validityDays)} gün geçerli`
                              : "Ek kredi"}
                        </small>
                      </td>
                      <td data-label="Kredi" className="customer-row-detail">{count(order.credits)}</td>
                      <td className="customer-row-amount">
                        {money(order.total, order.currency)}
                        <small>{order.currency}</small>
                      </td>
                      <td className="customer-row-status">
                        <span
                          className={`credit-order-status credit-order-status-${order.status.toLowerCase()}`}
                        >
                          {order.bankTransferPending ? 'Havale onayı bekliyor' : order.paymentInProgress ? 'Ödeme doğrulanamadı' : order.status === 'REFUNDED' && bankCancellationConfirmed(order.reversals) ? 'Ödeme iptal edildi' : statuses[order.status]}
                        </span>
                        {order.bankTransferPending && order.bankTransferNote && <small>{order.bankTransferNote}</small>}
                        {order.refundRequest?.status === 'OPEN' && <small className="credit-order-status credit-order-status-pending">İade talebi bekliyor</small>}
                        {order.reversals?.some(row => ['PENDING', 'REVIEW'].includes(row.status)) && <small>{order.reversals.some(row => row.kind === 'CANCEL' && ['PENDING', 'REVIEW'].includes(row.status)) ? 'Ödeme iptali bekleniyor' : 'İade sonucu bekleniyor'}</small>}
                        {!!order.reversals?.some(row => row.status === 'SUCCEEDED') && <small>{bankCancellationConfirmed(order.reversals) ? 'İptal tutarı' : 'İade'}: {money(order.reversals.filter(row => row.status === 'SUCCEEDED').reduce((sum, row) => sum + Number(row.amount), 0), order.currency)}</small>}
                      </td>
                      {(canCancel || !admin) && (
                        <td className="customer-row-actions">
                          <div className="credit-order-actions">
                            {admin && ["PAID", "PARTIAL_REFUND", "REFUNDED"].includes(order.status) && <button className="button secondary" type="button" onClick={() => { setReversalKind(order.canBankCancel ? 'CANCEL' : 'REFUND'); setRefundOrderId(order.id); }}>{order.reversals?.some(row => ['PENDING', 'REVIEW'].includes(row.status)) ? (order.reversals.some(row => row.kind === 'CANCEL' && ['PENDING', 'REVIEW'].includes(row.status)) ? 'İptal Detayı' : 'İade Detayı') : order.status === 'REFUNDED' ? (bankCancellationConfirmed(order.reversals) ? 'İptal Detayı' : 'İade Detayı') : order.refundRequest?.status === 'OPEN' ? 'İade Talebini İncele' : order.canBankCancel ? 'Ödemeyi İptal Et' : 'İade Et'}</button>}
                            {admin && canCancel && order.bankTransferPending && (
                              <>
                                <button className="button primary" type="button" disabled={approveTransfer.isPending || rejectTransfer.isPending} onClick={() => approveTransfer.mutate(order.id)}>
                                  {approveTransfer.isPending ? 'Onaylanıyor…' : 'Havaleyi Onayla'}
                                </button>
                                <button className="button secondary" type="button" disabled={approveTransfer.isPending || rejectTransfer.isPending} onClick={() => rejectTransfer.mutate(order.id)}>
                                  Reddet
                                </button>
                              </>
                            )}
                            {!admin && !order.paymentInProgress && !order.bankTransferPending && ["PENDING", "FAILED"].includes(order.status) && <Link className="button primary" to={`/customer/agreements?view=checkout&orderId=${encodeURIComponent(order.id)}`}>Ödemeye Geç</Link>}
                            {admin && order.paymentInProgress && <button className="button secondary" type="button" onClick={() => { setRefundOrderId(null); setReviewOrderId(order.id); }}>Ödemeyi İncele</button>}
                            {canCancel && !order.bankTransferPending && ["PENDING", "FAILED"].includes(order.status) && (
                              <button
                                type="button"
                                className="button secondary"
                                disabled={cancel.isPending || order.paymentInProgress}
                                title={order.paymentInProgress ? 'Ödeme sonucu bekleniyor.' : undefined}
                                aria-label="Siparişi İptal Et"
                                onClick={() => {
                                  cancel.reset();
                                  setMessage("");
                                  setTarget(order);
                                }}
                              >
                                İptal Et
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                      {!admin && <td className="customer-row-toggle-cell">
                        <button type="button" className="customer-row-toggle" aria-label={`${order.number} numaralı siparişin detayları`} aria-expanded={Boolean(expandedOrders[order.id])} onClick={() => setExpandedOrders(current => ({ ...current, [order.id]: !current[order.id] }))}>
                          {expandedOrders[order.id] ? 'Detayları Gizle' : 'Detaylar'} <span aria-hidden="true">{expandedOrders[order.id] ? '−' : '+'}</span>
                        </button>
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
          <Pagination
            pagination={orders.data?.pagination}
            onChange={setPage}
            alwaysVisible
          />
        </>
      )}
      {target && (
        <dialog
          ref={dialog}
          className="credit-order-dialog"
          aria-label="Siparişi İptal Et"
          onCancel={(event) => {
            if (cancel.isPending) event.preventDefault();
            else setTarget(null);
          }}
        >
          <h2>Siparişi İptal Et</h2>
          <p>
            <strong>{target.number}</strong> numaralı siparişi iptal etmek
            istiyor musunuz?
          </p>
          <p>
            Kredi bakiyeniz değişmez. Herhangi bir ödeme veya iade yapılmaz.
          </p>
          <ErrorMessage error={cancel.error} />
          <div className="credit-order-dialog-actions">
            <button
              autoFocus
              type="button"
              className="button secondary"
              disabled={cancel.isPending}
              onClick={() => setTarget(null)}
            >
              Vazgeç
            </button>
            <button
              type="button"
              className="button danger"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate(target.id)}
            >
              {cancel.isPending ? "İptal ediliyor…" : "İptali Onayla"}
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
