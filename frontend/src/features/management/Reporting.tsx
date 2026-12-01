import { ResponsiveTable } from "../../components/ResponsiveTable";
import { displayEmail } from "../../utils/email";
import { SortableTableHead } from "../../components/TableSorting";
import { DateRangeField } from "../../components/DateRangeField";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../services/api";
import {
  Heading,
  ListState,
  Pagination,
  Search,
  formatDate,
  useList,
} from "./shared";

import { conversationPath } from "../../router/paths";
import { useAuth } from "../auth/Auth";
import { activityActionLabel, richDescriptionFor, type ActivityLog } from "./activity-log-format";
export function ActivityLogsPage() {
  const {user} = useAuth();
  const client = useQueryClient();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const list = useList<ActivityLog>("/activity-logs", {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  });
  const [deleteMenuOpen, setDeleteMenuOpen] = useState(false);
  const [deletePeriod, setDeletePeriod] = useState<"day" | "week" | "month" | "all" | null>(null);
  const remove = useMutation({ mutationFn: (period: string) => api.delete("/activity-logs", { params: { period } }), onSuccess: () => void client.invalidateQueries({ queryKey: ["/activity-logs"] }) });
  const deleteLabels = { day: "Son 24 saatteki kayıtları sil", week: "Son 7 gündeki kayıtları sil", month: "Son 30 gündeki kayıtları sil", all: "Tüm işlem geçmişini sil" };
  return (
    <main className="page activity-history-page">
      <Heading
        title="İşlem Geçmişi"
        description="Sistemdeki değişiklikleri ve işlemi yapan kullanıcıları inceleyin."
      />
      <section className="management-panel">
        <div className={`activity-log-toolbar${filtersOpen ? ' management-filters-open' : ''}`}><Search value={list.search} onChange={list.setSearch} label="İşlem Geçmişinde Ara" />
        <button type="button" className="management-filter-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>Filtreler</button>
        <DateRangeField label="Tarih" from={from} to={to} onChange={(range) => { setFrom(range.from); setTo(range.to); list.setPage(1); }} />
        <div className={`notification-delete${deleteMenuOpen ? " open" : ""}`}>
          <span className="styled-dropdown-label">Sil</span>
          <button type="button" className="notification-delete-trigger" aria-label="İşlem geçmişini silme seçenekleri" aria-haspopup="menu" aria-expanded={deleteMenuOpen} onClick={() => setDeleteMenuOpen((open) => !open)}><Trash2 size={16} /><span>Dönem seçin</span><ChevronDown size={15} /></button>
          {deleteMenuOpen && <div className="notification-delete-menu" role="menu">{Object.entries(deleteLabels).map(([period, label]) => <button key={period} type="button" role="menuitem" onClick={() => { setDeletePeriod(period as "day" | "week" | "month" | "all"); setDeleteMenuOpen(false); }}>{label}</button>)}</div>}
        </div>
        </div>
        <ListState
          loading={list.isPending}
          error={list.error}
          empty={!list.data?.data.length}
        />
        {!!list.data?.data.length && (
          <div className="management-table-wrap activity-log-scroll">
            <ResponsiveTable mobilePrimary={2} className="management-table activity-history-table mobile-record-table">
<SortableTableHead sorting={list} columns={[{label:'Tarih',field:'createdAt',date:true},{label:'Kullanıcı',field:'user'},{label:'İşlem',field:'action'},{label:'Açıklama',field:'description'}]} />
              <tbody>
                {list.data.data.map((log) => (
                  <tr key={log.id}>
                    <td data-label="Tarih">{formatDate(log.createdAt)}</td>
                    <td data-label="Kullanıcı">
                      {log.user?.name ?? log.actor?.name ?? "Sistem"}
                      <small>{displayEmail(log.user?.email ?? log.actor?.email)}</small>
                    </td>
                    <td data-label="İşlem">{activityActionLabel(log.action, log.metadata)}</td>
                    <td data-label="Açıklama">
                      <span>{richDescriptionFor(log)}</span>
                      {log.conversationId && (
                        <Link
                          className="button secondary"
                          to={conversationPath(user!.role, log.conversationId)}
                        >
                          Görüşmeyi Aç
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </ResponsiveTable>
          </div>
        )}
        <Pagination
          pagination={list.data?.pagination}
          onChange={list.setPage}
        />
      </section>
      {deletePeriod && <div className="confirm-backdrop" role="presentation"><section className="confirm-modal" role="dialog" aria-modal="true" aria-label="İşlem Geçmişi Silme Onayı" onMouseDown={(event) => event.stopPropagation()}><button className="confirm-close" type="button" onClick={() => setDeletePeriod(null)} aria-label="Kapat">×</button><h2>{deleteLabels[deletePeriod]}</h2><p>Seçilen işlem geçmişi kayıtları kalıcı olarak silinecek.</p><div className="confirm-actions"><button className="button danger" type="button" disabled={remove.isPending} onClick={() => remove.mutate(deletePeriod, { onSuccess: () => setDeletePeriod(null) })}>{remove.isPending ? "Siliniyor…" : "Sil"}</button></div></section></div>}
    </main>
  );
}

export { ReportsPage } from "./Reports";
