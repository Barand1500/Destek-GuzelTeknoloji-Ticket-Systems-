import { Search as SearchField } from '../management/shared';
import { responseColor } from '../../utils/semantic-colors';
import { displayEmail } from "../../utils/email";
import { ResolveWithCreditModal } from '../agreements/Agreements';
import { useComposerFocus } from '../../components/useComposerFocus';
import { elapsedDuration } from "../../utils/elapsed-duration";
import { conversationChannels } from '../../utils/conversation-channels';
import { ReplyChannelSelector } from "./ReplyChannelSelector";
import { EditableCustomerSummary } from "./EditableCustomerSummary";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useWorkSession } from "../../components/WorkSession";
import { useConversationTyping } from '../../components/useConversationTyping';
import { activityActionLabel, activityValueLabel } from "../management/activity-log-format";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RotateCcw,
  ArrowLeft,
  ArrowRight,
  AtSign,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Plus,
  Send,
  LockKeyhole,
  History,
  MessageSquare,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { api, errorText } from "../../services/api";
import { DirectorySelect } from '../../components/DirectorySelect';
import { DeleteModal } from '../../components/DeleteModal';
import { DropdownSelect, MultiDropdownSelect } from '../../components/DropdownSelect';
import { SearchableDropdown } from '../../components/SearchableDropdown';
import { AttachmentLinks,CompactFilePicker,ComposerFiles,FilePicker,SavedReplyPicker,TagEditor,FormDropdown } from './TicketExtras';
import './extras.css';
import { useAuth } from "../auth/Auth";
import { CustomerTicketFeedback } from '../feedback/TicketFeedback';
import { hasPermission } from '../auth/permissions';
import {
  channels,
  statuses,
  priorities,
  type Department,
  type Message,
  type Page,
  type Conversation,
  type User,
  type Tag,
} from "../../types";
import { conversationLogPath, conversationPath, inboxPath, roleHome, workspacePath } from "../../router/paths";
const date = (value: string) =>
  new Date(value).toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const fullDate = (value: string) => new Date(value).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const durationBetween = (from: string, to: string) => {
  const minutes = Math.max(0, Math.floor((new Date(to).getTime() - new Date(from).getTime()) / 60000));
  if (minutes < 1) return "1 dk'dan kısa";
  if (minutes < 60) return `${minutes} dk`;
  const hours = Math.floor(minutes / 60), remainder = minutes % 60;
  return hours < 24 ? `${hours} sa${remainder ? ` ${remainder} dk` : ""}` : `${Math.floor(hours / 24)} gün`;
};
const responseTime = (startAt: string | null | undefined, responseAt: string | null | undefined, rules?: { responseFastFromMinutes: number; responseFastToMinutes: number; responseNormalFromMinutes: number; responseNormalToMinutes: number; responseLateFromMinutes: number; responseLateToMinutes: number; responseFastColor: string; responseNormalColor: string; responseLateColor: string }) => {
  if (!startAt || !responseAt) return { label: "Yanıt Bekliyor", state: "waiting", color: responseColor('late', rules?.responseLateColor) };
  const minutes = Math.max(0, Math.floor((new Date(responseAt).getTime() - new Date(startAt).getTime()) / 60000));
  const label = minutes < 1 ? "1 dk'dan kısa" : minutes < 60 ? `${minutes} dk` : (() => { const hours = Math.floor(minutes / 60); return hours < 24 ? `${hours} sa` : `${Math.floor(hours / 24)} gün`; })();
  const fast = !rules || (minutes >= rules.responseFastFromMinutes && minutes <= rules.responseFastToMinutes);
  const normal = rules && minutes >= rules.responseNormalFromMinutes && minutes <= rules.responseNormalToMinutes;
  return fast ? { label, state: "fast", color: responseColor('fast', rules?.responseFastColor) } : normal ? { label, state: "normal", color: responseColor('normal', rules.responseNormalColor) } : { label, state: "late", color: responseColor('late', rules?.responseLateColor) };
};
export function Badge({ status }: { status: Conversation["status"] }) {
  return (
    <span className={`badge status-${status}`}>
      <span />
      {statuses[status] ?? status}
    </span>
  );
}
export function QueryError({ error }: { error: unknown }) {
  return (
    <div className="error" role="alert">
      {errorText(error)}
    </div>
  );
}
type MentionCandidate = { id: string; name: string; role: "AGENT" | "SUPERVISOR" };
type SelectedMention = Pick<MentionCandidate, "id" | "name">;
type MentionTrigger = { start: number; end: number; search: string };
const mentionTriggerAt = (value: string, caret: number): MentionTrigger | null => {
  const beforeCaret = value.slice(0, caret);
  const match = beforeCaret.match(/(?:^|[\s(])@([^\s@\n]{0,50})$/);
  if (!match) return null;
  return { start: caret - match[1].length - 1, end: caret, search: match[1] };
};
function MentionTextarea({ conversationId, value, onChange, selected, onSelectedChange, disabled, placeholder, onSubmit }: { conversationId: string; value: string; onChange: (value: string) => void; selected: SelectedMention[]; onSelectedChange: (value: SelectedMention[]) => void; disabled: boolean; placeholder: string; onSubmit: () => void }) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [trigger, setTrigger] = useState<MentionTrigger | null>(null);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(trigger?.search.trim() ?? ""), 140);
    return () => window.clearTimeout(timer);
  }, [trigger?.search]);
  const candidates = useQuery({
    queryKey: ["mention-candidates", conversationId, search],
    queryFn: async () => (await api.get<{ data: MentionCandidate[] }>(`/conversations/${conversationId}/mention-candidates`, { params: { search, limit: search ? 8 : 6 } })).data.data,
    enabled: Boolean(trigger) && !disabled,
    staleTime: 30_000,
  });
  const options = (candidates.data ?? []).filter((candidate) => !selected.some((item) => item.id === candidate.id));
  useEffect(() => setActiveIndex(0), [search]);
  const updateTrigger = (text: string, caret: number) => {
    const nextTrigger = mentionTriggerAt(text, caret);
    if (!nextTrigger) { setTrigger(null); return; }
    const completedMention = selected.some((mention) => {
      const token = `@${mention.name}`;
      return text.startsWith(token, nextTrigger.start) && caret > nextTrigger.start + token.length;
    });
    setTrigger(completedMention ? null : nextTrigger);
  };
  const choose = (candidate: MentionCandidate) => {
    if (!trigger) return;
    const next = `${value.slice(0, trigger.start)}@${candidate.name} ${value.slice(trigger.end)}`;
    const caret = trigger.start + candidate.name.length + 2;
    onChange(next);
    onSelectedChange([...selected, { id: candidate.id, name: candidate.name }]);
    setTrigger(null);
    requestAnimationFrame(() => { textareaRef.current?.focus(); textareaRef.current?.setSelectionRange(caret, caret); });
  };
  return <div className="mention-composer">
    <textarea
      ref={textareaRef}
      className="internal-note-input"
      aria-label="Dahili Not"
      aria-autocomplete="list"
      aria-controls={trigger ? "mention-suggestions" : undefined}
      aria-expanded={Boolean(trigger)}
      value={value}
      onChange={(event) => {
        const next = event.target.value;
        onChange(next);
        onSelectedChange(selected.filter((mention) => next.includes(`@${mention.name}`)));
        updateTrigger(next, event.target.selectionStart);
      }}
      onClick={(event) => updateTrigger(event.currentTarget.value, event.currentTarget.selectionStart)}
      onKeyUp={(event) => { if (!["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(event.key)) updateTrigger(event.currentTarget.value, event.currentTarget.selectionStart); }}
      onKeyDown={(event) => {
        if (trigger) {
          if (event.key === "Escape") { event.preventDefault(); setTrigger(null); return; }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setActiveIndex((index) => options.length ? (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length : 0); return; }
          if ((event.key === "Enter" || event.key === "Tab") && options[activeIndex]) { event.preventDefault(); choose(options[activeIndex]); return; }
        }
        if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); if (!event.repeat) onSubmit(); }
      }}
      title="@ ile Personel Etiketleyin · Enter ile Gönderin · Shift+Enter ile Yeni Satır"
      placeholder={placeholder}
      disabled={disabled}
      required
      maxLength={10000}
      rows={3}
    />
    {trigger && <div className="mention-suggestions" id="mention-suggestions" role="listbox" aria-label="Etiketlenebilecek Personeller">
      <div className="mention-suggestions-heading"><AtSign size={14}/><span>{search ? `“${search}” için sonuçlar` : "Departmandaki kişiler"}</span><small>En fazla {search ? 8 : 6} kişi</small></div>
      {candidates.isPending && <p className="mention-state">Kişiler yükleniyor…</p>}
      {!candidates.isPending && options.map((candidate, index) => <button key={candidate.id} type="button" role="option" aria-selected={index === activeIndex} className={index === activeIndex ? "active" : ""} onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setActiveIndex(index)} onClick={() => choose(candidate)}>
        <span className="mention-avatar">{candidate.name.slice(0, 1).toLocaleUpperCase("tr-TR")}</span>
        <span><strong>{candidate.name}</strong><small>{candidate.role === "SUPERVISOR" ? "Departman sorumlusu" : "Destek uzmanı"}</small></span>
      </button>)}
      {!candidates.isPending && !options.length && <p className="mention-state">Uygun personel bulunamadı.</p>}
    </div>}
  </div>;
}
export function TicketList() {
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [expandedStaffRows, setExpandedStaffRows] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [deleteMenuOpen, setDeleteMenuOpen] = useState(false);
  const [deletePeriod, setDeletePeriod] = useState<"day" | "week" | "month" | "all" | null>(null);
  const page = Number(params.get("page") ?? 1);
  const requestedLimit = Number(params.get("limit") ?? 15);
  const limit = [10, 15, 20, 50].includes(requestedLimit) ? requestedLimit : 15;
  const formSources = useQuery({ queryKey: ['form-sources'], enabled: user?.role !== 'CUSTOMER', queryFn: async () => (await api.get('/integrations/form/sources')).data.data as { id: string; name: string; enabled: boolean }[] });
  const status = params.get("status") ?? "";
  const view = params.get("view") ?? "all";
  const defaultTabLabels: Record<string, string> = { all: "Tümü", ticket: "Telefon", mail: "Mail", sms: "SMS", whatsapp: "WhatsApp", form: "Form", mine: "Bana atanan", unassigned: "Atanmamış" };
  const filterDescriptions: Record<string, string> = { all: "Tüm talepler", ticket: "Telefon desteği ekranından açılan talepler", mail: "Gelen ve giden E-Posta görüşmeleri", sms: "SMS ile gelen talepler", whatsapp: "WhatsApp üzerinden gelen talepler", mine: "Size atanmış talepler", unassigned: "Atanmamış Talepler", today: "Bugün açılan talepler" };
  const [tabLabels, setTabLabels] = useState(defaultTabLabels);
  const [tabOrder, setTabOrder] = useState(Object.keys(defaultTabLabels));
  const [tabEnabled, setTabEnabled] = useState<Record<string, boolean>>(Object.fromEntries(Object.keys(defaultTabLabels).map((key) => [key, true])));
  type CustomTab = { id: string; label: string; tagId: string; enabled?: boolean };
  const [customTabs, setCustomTabs] = useState<CustomTab[]>([]);
  const [tabsModalOpen, setTabsModalOpen] = useState(false);
  const tagsQuery = useQuery({ queryKey: ["tags", "view-picker"], queryFn: async () => (await api.get<Page<Tag>>("/tags", { params: { limit: 100 } })).data });
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(`helpdesk-inbox-tabs-${user?.id}`) ?? "null");
      if (saved?.labels) setTabLabels({ ...defaultTabLabels, ...saved.labels });
      if (saved?.enabled) setTabEnabled({ ...Object.fromEntries(Object.keys(defaultTabLabels).map((key) => [key, true])), ...saved.enabled });
      const savedCustom: CustomTab[] = Array.isArray(saved?.custom) ? saved.custom : [];
      if (savedCustom.length) setCustomTabs(savedCustom);
      const savedOrder = Array.isArray(saved?.order)
        ? saved.order.filter((key: unknown): key is string => typeof key === "string" && Boolean(defaultTabLabels[key]) || typeof key === "string" && savedCustom.some((tab) => tab.id === key))
        : Object.keys(defaultTabLabels);
      setTabOrder([...savedOrder, ...Object.keys(defaultTabLabels).filter((key) => !savedOrder.includes(key)), ...savedCustom.map((tab) => tab.id).filter((id) => !savedOrder.includes(id))]);
    } catch { /* defaults */ }
  }, [user?.id]);
  useEffect(() => {
    const tags = tagsQuery.data?.data ?? [];
    if (!tags.length) return;
    const automaticTabs = tags.map((tag) => ({ id: `tag-${tag.id}`, label: tag.name, tagId: tag.id }));
    setCustomTabs(automaticTabs);
    setTabOrder((current) => {
      const valid = new Set([...Object.keys(defaultTabLabels), ...automaticTabs.map((tab) => tab.id)]);
      return [...current.filter((key) => valid.has(key)), ...automaticTabs.map((tab) => tab.id).filter((key) => !current.includes(key))];
    });
  }, [tagsQuery.dataUpdatedAt]);
  function saveTabs(labels: Record<string, string>, custom: CustomTab[], order = tabOrder) {
    setTabLabels(labels); setCustomTabs(custom);
    window.localStorage.setItem(`helpdesk-inbox-tabs-${user?.id}`, JSON.stringify({ labels, custom, order, enabled: tabEnabled }));
  }
  function moveTab(key: string, direction: -1 | 1) {
    setTabOrder((current) => { const index = current.indexOf(key); const target = index + direction; if (index < 0 || target < 0 || target >= current.length) return current; const next = [...current]; [next[index], next[target]] = [next[target], next[index]]; window.localStorage.setItem(`helpdesk-inbox-tabs-${user?.id}`, JSON.stringify({ labels: tabLabels, custom: customTabs, order: next, enabled: tabEnabled })); return next; });
  }
  type SortColumn = 'number' | 'subject' | 'department' | 'assignedAgent' | 'responseTime';
  const sortBy = params.get('sortBy');
  const sortDirection = params.get('sortDirection') ?? 'asc';
  function toggleSort(column: SortColumn) {
    setParams(current => {
      const next = new URLSearchParams(current);
      const first = 'asc';
      if (current.get('sortBy') !== column) { next.set('sortBy', column); next.set('sortDirection', first); }
      else if ((current.get('sortDirection') ?? first) === first) next.set('sortDirection', first === 'asc' ? 'desc' : 'asc');
      else { next.delete('sortBy'); next.delete('sortDirection'); }
      next.delete('page');
      return next;
    });
  }
  function sortHeader(column: SortColumn, label: string) {
    const active = sortBy === column;
    return <th className={column === 'number' ? 'inbox-number-cell' : undefined} aria-sort={active ? sortDirection === 'desc' ? 'descending' : 'ascending' : 'none'}><button className="inbox-sort-button" type="button" onClick={() => toggleSort(column)} title={column === 'responseTime' ? active ? sortDirection === 'asc' ? 'En uzun süreden en kısaya sırala' : 'Varsayılan sıralamaya dön' : 'En kısa süreden en uzuna sırala' : active && sortDirection === 'desc' ? 'Varsayılan sıralamaya dön' : column === 'number' ? active ? 'Büyükten küçüğe sırala' : 'Küçükten büyüğe sırala' : active ? 'Z → A sırala' : 'A → Z sırala'}>{label}<span aria-hidden="true">{active ? sortDirection === 'asc' ? '↑' : '↓' : '↕'}</span></button></th>;
  }
  const query = useQuery({
    queryKey: ["conversations", params.toString()],
    queryFn: async () =>
      (
        await api.get<Page<Conversation>>("/conversations", {
          params: { ...Object.fromEntries(params), limit },
        })
      ).data,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: false,
  });
  const remove = useMutation({
    mutationFn: (period: "day" | "week" | "month" | "all") =>
      api.delete("/conversations", { params: { period } }),
    onSuccess: async () => {
      setParams((current) => {
        current.delete("page");
        return current;
      });
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
  const deleteLabels = {
    day: "Son 24 saatteki talepleri sil",
    week: "Son 7 gündeki talepleri sil",
    month: "Son 30 gündeki talepleri sil",
    all: "Tüm talepleri sil",
  } as const;
  function filter(key: string, value: string) {
    setParams((p) => {
      value ? p.set(key, value) : p.delete(key);
      if (key === "view") p.delete("tagId");
      p.delete("page");
      return p;
    });
  }
  function selectView(key: string) {
    const custom = customTabs.find((tab) => tab.id === key);
    if (!custom) {
      const code = key === "form" ? "FORM" : key === "mail" ? "EMAIL" : key === "sms" ? "SMS" : key === "whatsapp" ? "WHATSAPP" : key === "ticket" ? "TICKET" : key === "all" ? "ALL" : key === "mine" ? "MINE" : "UNASSIGNED";
      setParams((p) => { p.set("view", ["mail", "sms", "whatsapp", "ticket", "form"].includes(key) ? "all" : key); p.set("category", code); p.delete("channel"); p.delete("tagId"); p.delete("page"); return p; });
      return;
    }
    const tag = tagsQuery.data?.data.find((item) => item.id === custom.tagId);
    setParams((p) => {
      p.set("view", "all");
      tag?.code ? p.set("category", tag.code) : p.delete("category");
      p.delete("channel");
      p.delete("status");
      p.delete("priority");
      p.delete("customerId");
      p.delete("tagId");
      p.delete("page");
      return p;
    });
  }
  const inboxViews: [string, string][] = user?.role === 'CUSTOMER' ? [['all', 'Tüm talepler']] : tabOrder.filter(key => {
    const custom = customTabs.find(tab => tab.id === key);
    return Boolean(defaultTabLabels[key]) || (tabEnabled[key] !== false && Boolean(custom));
  }).map(key => [key, defaultTabLabels[key] ? tabLabels[key] : customTabs.find(tab => tab.id === key)?.label ?? key]);
  const isSelectedView = (value: string) => customTabs.some(tab => tab.id === value)
    ? params.get('category') === tagsQuery.data?.data.find(tag => tag.id === customTabs.find(tab => tab.id === value)?.tagId)?.code
    : ['mail', 'sms', 'whatsapp', 'ticket', 'form'].includes(value)
      ? params.get('category') === ({ form: 'FORM', mail: 'EMAIL', sms: 'SMS', whatsapp: 'WHATSAPP', ticket: 'TICKET' } as Record<string, string>)[value]
      : view === value && !params.get('tagId') && (value === 'all' ? !params.get('category') || params.get('category') === 'ALL' : params.get('category') === value.toUpperCase());
  return (
    <main className="page">
      <div className={`page-heading${user?.role === 'CUSTOMER' ? ' customer-tickets-heading' : ''}`}>
        <div>
          <span className="eyebrow">DESTEK TALEPLERİ</span>
          <h1>
            {user?.role === "CUSTOMER" ? "Taleplerim" : params.get("customerId") && query.data?.data[0]?.customer?.name ? `${query.data.data[0].customer.name} adlı kişinin Gelen Kutusu` : "Gelen Kutusu"}
            <span className="count">{query.data?.pagination.total ?? "—"}</span>
          </h1>
          <p>{user?.role === 'CUSTOMER' ? 'Taleplerinizin son durumunu takip edin, ekibimizle iletişimde kalın.' : 'Yeni Talepleri, bekleyen yanıtları ve çözüm sürecini tek ekranda yönetin.'}</p>
        </div>
        {user?.role === "CUSTOMER" && (
          <Link className="button primary" to={workspacePath(user!.role, "tickets/new")}>
            <Plus size={17} />
            Yeni Talep
          </Link>
        )}
      </div>
      <section className="ticket-panel">
        {user?.role !== 'CUSTOMER' && <div className="staff-inbox-view-control">
          <DropdownSelect label="Görünüm" ariaLabel="Gelen Kutusu Görünümü" value={inboxViews.find(([value]) => isSelectedView(value))?.[0] ?? 'all'} onChange={selectView} options={inboxViews.map(([value, label]) => ({ value, label }))} />
          <button type="button" className="icon-button field-control-action" aria-label="Gelen Kutusu Görünümlerini Düzenle" onClick={() => setTabsModalOpen(true)}><Pencil size={15} /></button>
        </div>}
        <div className="tabs">
          {inboxViews.map(([value, label]) => (
            <button
              key={value}
              className={isSelectedView(value) ? "active" : ""}
              onClick={() => selectView(value)}
            >
              {label}
            </button>
          ))}
          {user?.role !== "CUSTOMER" && (
            <button type="button" className="tabs-edit-button" aria-label="Gelen Kutusu Görünümlerini Düzenle" onClick={() => setTabsModalOpen(true)}>
              <Pencil size={15} />
            </button>
          )}
        </div>
        <div className={`filters${mobileFiltersOpen ? ' customer-filters-expanded' : ''}`}>
          {user?.role === 'CUSTOMER' ? <div className="customer-filter-search-row">
            <SearchField label="Taleplerde Ara" value={search} onChange={value => { setSearch(value); filter("search", value); }} />
            <button type="button" className="customer-filter-toggle" aria-label="Talep Filtreleri" aria-expanded={mobileFiltersOpen} onClick={() => setMobileFiltersOpen(open => !open)}>Filtreler{status || params.get('priority') ? ` (${Number(Boolean(status)) + Number(Boolean(params.get('priority')))})` : ''}</button>
          </div> : <div className="staff-filter-search-row">
            <SearchField label="Taleplerde Ara" value={search} onChange={value => { setSearch(value); filter("search", value); }} />
            <button type="button" className="staff-filter-toggle" aria-label="Gelen Kutusu Filtreleri" aria-expanded={mobileFiltersOpen} onClick={() => setMobileFiltersOpen(open => !open)}>Filtreler{status || params.get('priority') || params.get('formSourceId') ? ' •' : ''}</button>
          </div>}
          <div className="notification-limit inbox-limit">
            <DropdownSelect
              label="Kayıt sayısı"
              value={String(limit)}
              ariaLabel="Kayıt Sayısı"
              onChange={(value) => {
                setParams((current) => {
                  current.set("limit", value);
                  current.delete("page");
                  return current;
                });
              }}
              options={[10, 15, 20, 50].map((value) => ({ value: String(value), label: String(value) }))}
            />
          </div>
          {user?.role !== 'CUSTOMER' && hasPermission(user, 'conversations.delete') && (
            <div className={`notification-delete inbox-delete${deleteMenuOpen ? " open" : ""}`}>
              <span className="styled-dropdown-label">Sil</span>
              <button type="button" className="notification-delete-trigger" aria-label="Talepleri Sil" aria-haspopup="menu" aria-expanded={deleteMenuOpen} onClick={() => setDeleteMenuOpen((open) => !open)}>
                <Trash2 size={16} aria-hidden="true" />
                <ChevronDown size={15} aria-hidden="true" />
              </button>
              {deleteMenuOpen && (
                <div className="notification-delete-menu" role="menu">
                  {Object.entries(deleteLabels).map(([period, label]) => (
                    <button key={period} type="button" role="menuitem" onClick={() => { setDeletePeriod(period as keyof typeof deleteLabels); setDeleteMenuOpen(false); }}>
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {user?.role !== 'CUSTOMER' && Boolean(formSources.data?.length) && <DropdownSelect label="Kaynak site" ariaLabel="Kaynak Siteye Göre Filtrele" value={params.get('formSourceId') ?? ''} onChange={value => filter('formSourceId', value)} options={[{ value: '', label: 'Tüm Kaynak Siteler' }, ...(formSources.data ?? []).map(source => ({ value: source.id, label: source.name + (source.enabled ? '' : ' (pasif)') }))]} />}
          <DropdownSelect label="Durum" ariaLabel="Duruma Göre Filtrele" value={status} onChange={(value) => filter("status", value)} options={[{ value: "", label: "Tüm Durumlar" }, ...Object.entries(statuses).map(([value, label]) => ({ value, label }))]} />
          <DropdownSelect label="Öncelik" ariaLabel="Önceliğe Göre Filtrele" value={params.get("priority") ?? ""} onChange={(value) => filter("priority", value)} options={[{ value: "", label: "Tüm Öncelikler" }, ...Object.entries(priorities).map(([value, label]) => ({ value, label }))]} />
          {user?.role !== 'CUSTOMER' && <div className="staff-mobile-sort staff-inbox-sort" role="group" aria-label="Gelen Kutusu Sıralaması">{([['number', 'Numara'], ['subject', 'Konu'], ['department', 'Departman'], ['assignedAgent', 'Atanan'], ['responseTime', 'Yanıt süresi']] as const).map(([field, label]) => <button key={field} type="button" aria-pressed={sortBy === field} onClick={() => toggleSort(field)}>{label} {sortBy === field ? sortDirection === 'asc' ? '↑' : '↓' : '↕'}</button>)}</div>}
        </div>
        {query.isPending ? (
          <div className="empty">Talepler yükleniyor…</div>
        ) : query.isError ? (
          <QueryError error={query.error} />
        ) : query.data.data.length === 0 ? (
          <div className="empty">
            <Inbox size={36} />
            <h2>Burada Henüz Talep Yok</h2>
            <p>
              {user?.role === "CUSTOMER"
                ? "Yeni bir destek talebi oluşturarak başlayabilirsiniz."
                : "Bu filtrelerle eşleşen erişilebilir bir talep bulunamadı."}
            </p>
          </div>
        ) : (
          <div className="table-scroll inbox-table-scroll">
            <table>
              <thead>
                <tr>
                  {sortHeader('number', 'No')}
                  {sortHeader('subject', 'TALEP')}
                  <th>KANAL</th>
                  <th>DURUM</th>
                  <th>ÖNCELİK</th>
                  {sortHeader('department', 'DEPARTMAN')}
                  {sortHeader('assignedAgent', 'ATANAN')}
                  <th>AÇILIŞ</th>
                  {sortHeader('responseTime', 'YANIT SÜRESİ')}
                  <th>SON GÜNCELLEME</th>
                  <th className="inbox-credit-cell">KULLANILAN KREDİ</th>
                </tr>
              </thead>
              <tbody>
                {query.data.data.map((ticket) => (
                  <tr key={ticket.id} className={`inbox-ticket-row${expandedStaffRows[ticket.id] ? ' staff-row-expanded' : ''}`}>
                    <td data-label="No" className="inbox-number-cell"><Link to={conversationPath(user!.role, ticket.id)} aria-label={`${ticket.number} numaralı talebi aç`}>#TK-{String(ticket.number).padStart(5, '0')}</Link></td>
                    <td data-label="Talep" className="inbox-clickable-cell" role="link" tabIndex={0} aria-label={`#TK-${String(ticket.number).padStart(5, "0")} ${ticket.subject}`} onClick={() => navigate(conversationPath(user!.role, ticket.id))} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(conversationPath(user!.role, ticket.id)); } }}>
                      <Link
                        className="ticket-title" title={ticket.subject}
                        to={conversationPath(user!.role, ticket.id)}
                      >
                        <span className="inbox-subject-text">{ticket.subject}</span>
                      </Link>
                      {ticket.formRequest?.sourceName && <small className="customer-name">Kaynak site: {ticket.formRequest.sourceName}</small>}
                      <span className="customer-name">
                        {[ticket.customer.parentCustomer?.company?.trim() || ticket.customer.parentCustomer?.name || ticket.customer.company?.trim(),ticket.customer.name].filter((value,index,array)=>value&&array.indexOf(value)===index).join(' · ')} <small>({ticket.customerMessageCount ?? 0})</small>
                      </span>
                    </td>
                    <td data-label="Kanal" className="inbox-clickable-cell" role="link" tabIndex={0} aria-label={`Kanal: ${conversationChannels(ticket).map(channel => channels[channel]).join(', ')}`} onClick={() => navigate(conversationPath(user!.role, ticket.id))} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(conversationPath(user!.role, ticket.id)); } }}>
                      <div className="inbox-channel-list">{conversationChannels(ticket).map(channel => <span className="management-pill" key={channel}>{channels[channel]}</span>)}</div>
                    </td>
                    <td data-label="Durum" className="inbox-clickable-cell" role="link" tabIndex={0} aria-label={`Durum: ${statuses[ticket.status]}`} onClick={() => navigate(conversationPath(user!.role, ticket.id))} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(conversationPath(user!.role, ticket.id)); } }}><span className="staff-inbox-channel">{conversationChannels(ticket).map(channel => <span className="management-pill" key={channel}>{channels[channel]}</span>)}</span><Badge status={ticket.status} />
                    </td>
                    <td data-label="Öncelik" className="inbox-clickable-cell" role="link" tabIndex={0} aria-label={`Öncelik: ${priorities[ticket.priority]}`} onClick={() => navigate(conversationPath(user!.role, ticket.id))} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(conversationPath(user!.role, ticket.id)); } }}>
                      <span className={`priority priority-${ticket.priority} inbox-priority-text`}>
                        ●
                      </span>{" "}
                      <span className="inbox-secondary-text">{priorities[ticket.priority]}</span>
                    </td>
                    <td data-label="Departman" className="inbox-clickable-cell inbox-department-text" role="link" tabIndex={0} aria-label={`Departman: ${ticket.department.name}`} onClick={() => navigate(conversationPath(user!.role, ticket.id))} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(conversationPath(user!.role, ticket.id)); } }}><span className="inbox-secondary-text">{ticket.department.name}</span></td>
                    <td data-label="Atanan" className="inbox-clickable-cell" role="link" tabIndex={0} aria-label={`Atanan: ${(ticket.assignees?.map(item => item.user.name).join(", ") || ticket.assignedAgent?.name || "Atanmamış")}`} onClick={() => navigate(conversationPath(user!.role, ticket.id))} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(conversationPath(user!.role, ticket.id)); } }}>
                      {ticket.assignees?.length ? ticket.assignees.map(item => <div className="inbox-secondary-text" key={item.userId}>{item.user.name} <small>({item.messageCount ?? 0})</small></div>) : ticket.assignedAgent ? <span className="inbox-secondary-text">{ticket.assignedAgent.name} <small>({ticket.assignedAgentMessageCount ?? 0})</small></span> : <span className="inbox-secondary-text">Atanmamış</span>}
                    </td>
                    <td data-label="Açılış" className="muted inbox-time-cell inbox-clickable-cell" role="link" tabIndex={0} aria-label={`Açılış: ${date(ticket.createdAt)}`} onClick={() => navigate(conversationPath(user!.role, ticket.id))} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(conversationPath(user!.role, ticket.id)); } }}>{date(ticket.createdAt)}{!["RESOLVED", "CLOSED"].includes(ticket.status) && <small className="inbox-elapsed-time">{elapsedDuration(ticket.createdAt, now)}</small>}</td>
                    <td data-label="Yanıt süresi" className={`ticket-response response-${responseTime(ticket.responseTimeStartAt, ticket.responseTimeAt, query.data.responseTimeRules).state} inbox-response-cell inbox-clickable-cell`} role="link" tabIndex={0} aria-label={`Yanıt süresi: ${responseTime(ticket.responseTimeStartAt, ticket.responseTimeAt, query.data.responseTimeRules).label}`} style={{ color: responseTime(ticket.responseTimeStartAt, ticket.responseTimeAt, query.data.responseTimeRules).color }} onClick={() => navigate(conversationPath(user!.role, ticket.id))} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(conversationPath(user!.role, ticket.id)); } }}>{responseTime(ticket.responseTimeStartAt, ticket.responseTimeAt, query.data.responseTimeRules).label}</td>
                    <td data-label="Son güncelleme" className="muted inbox-time-cell inbox-clickable-cell" role="link" tabIndex={0} aria-label={`Son güncelleme: ${date(ticket.updatedAt)}`} onClick={() => navigate(conversationPath(user!.role, ticket.id))} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(conversationPath(user!.role, ticket.id)); } }}>{date(ticket.updatedAt)}{!["RESOLVED", "CLOSED"].includes(ticket.status) && <small className="inbox-elapsed-time">{elapsedDuration(ticket.updatedAt, now)}</small>}</td>
                    <td data-label="Kullanılan kredi" className="inbox-credit-cell">{ticket.creditCharge ? <Link className="ticket-credit-pill" to={conversationPath(user!.role, ticket.id)} title={`Bu destek için kullanılan kredi: ${ticket.creditCharge.credits}`}><strong>{new Intl.NumberFormat('tr-TR').format(ticket.creditCharge.credits)}</strong></Link> : <span className="muted">—</span>}</td>
                    <td className="staff-row-toggle-cell"><button type="button" className="staff-row-toggle" aria-label={`${ticket.number} numaralı talebin detayları`} aria-expanded={Boolean(expandedStaffRows[ticket.id])} onClick={() => setExpandedStaffRows(current => ({ ...current, [ticket.id]: !current[ticket.id] }))}>{expandedStaffRows[ticket.id] ? 'Gizle' : 'Detaylar'} <span aria-hidden="true">{expandedStaffRows[ticket.id] ? '−' : '+'}</span></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pagination">
          <span>
            {query.data?.pagination.total ?? 0} talep · Sayfa {page} /{" "}
            {Math.max(1, query.data?.pagination.totalPages ?? 1)}
          </span>
          <div>
            <button
              className="icon-button"
              aria-label="Önceki Sayfa"
              disabled={page <= 1}
              onClick={() =>
                setParams((p) => {
                  p.set("page", String(page - 1));
                  return p;
                })
              }
            >
              <ArrowLeft size={17} />
            </button>
            <button
              className="icon-button"
              aria-label="Sonraki Sayfa"
              disabled={!query.data || page >= query.data.pagination.totalPages}
              onClick={() =>
                setParams((p) => {
                  p.set("page", String(page + 1));
                  return p;
                })
              }
            >
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      </section>
      <p className="page-note">
        <LockKeyhole size={13} /> Yalnızca erişim yetkiniz olan talepler
        gösterilir.
      </p>
      {tabsModalOpen && (
        <div className="confirm-backdrop" role="presentation">
          <section className="confirm-modal tabs-modal" role="dialog" aria-modal="true" aria-labelledby="tabs-modal-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="confirm-close" type="button" aria-label="Kapat" onClick={() => setTabsModalOpen(false)}><X size={18} /></button>
            <h2 id="tabs-modal-title">Görünümleri Düzenle</h2>
            <p>Gelen Kutusu sekmelerinin sırasını düzenleyin.</p>
            <div className="tabs-modal-list">
              {tabOrder.map((key) => {
                if (defaultTabLabels[key]) {
                  return (
                    <div className="tabs-modal-row" key={key}>
                      <strong>{tabLabels[key]}</strong>
                      <small>{filterDescriptions[key]}</small>
                      <button type="button" disabled={tabOrder.indexOf(key) === 0} onClick={() => moveTab(key, -1)} aria-label="Yukari Tasi">&#8593;</button>
                      <button type="button" disabled={tabOrder.indexOf(key) === tabOrder.length - 1} onClick={() => moveTab(key, 1)} aria-label="Asagi Tasi">&#8595;</button>
                    </div>
                  );
                }
                const tab = customTabs.find((item) => item.id === key);
                if (!tab) return null;
                return (
                  <div className="tabs-modal-row tabs-modal-custom-row" key={tab.id}>
                    <strong>{tab.label}</strong>
                    <small>{tagsQuery.data?.data.find((tag) => tag.id === tab.tagId)?.name ?? "Etiket"}</small>
                    <button type="button" disabled={tabOrder.indexOf(tab.id) === 0} onClick={() => moveTab(tab.id, -1)} aria-label="Yukari Tasi">&#8593;</button>
                    <button type="button" disabled={tabOrder.indexOf(tab.id) === tabOrder.length - 1} onClick={() => moveTab(tab.id, 1)} aria-label="Asagi Tasi">&#8595;</button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
      {deletePeriod && (
        <div className="confirm-backdrop" role="presentation">
          <section className="confirm-modal" role="dialog" aria-modal="true" aria-label="Talep Silme Onayı" onMouseDown={(event) => event.stopPropagation()}>
            <button className="confirm-close" type="button" onClick={() => setDeletePeriod(null)} aria-label="Kapat">×</button>
            <h2>{deleteLabels[deletePeriod]}</h2>
            <p>Bu talepleri silmek istediğinize emin misiniz?</p>
            {remove.isError && <QueryError error={remove.error} />}
            <div className="confirm-actions">

              <button className="button danger" type="button" disabled={remove.isPending} onClick={() => remove.mutate(deletePeriod, { onSuccess: () => setDeletePeriod(null) })}>
                {remove.isPending ? "Siliniyor…" : "Sil"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
export function NewTicket() {
  const [files,setFiles]=useState<File[]>([]),[departmentId,setDepartmentId]=useState('');
  const [websiteId,setWebsiteId]=useState('');
  const projects = useQuery({ queryKey: ['customer-project-options'], queryFn: async () => (await api.get<{ data: Array<{ id: string; name: string }> }>('/conversations/project-options')).data.data });
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const departments = useQuery({
    queryKey: ["departments"],
    queryFn: async () =>
      (await api.get("/departments")).data.data as Department[],
  });
  const mutation = useMutation({
    mutationFn: async (body: unknown) =>
      (await api.post("/conversations", body)).data.data as Conversation,
    onSuccess: (ticket) => {
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      navigate(conversationPath(user!.role, ticket.id));
    },
  });
  if (user?.role !== "CUSTOMER")
    return (
      <main className="page">
        <p>Yeni Talep oluşturmak için müşteri hesabı kullanın.</p>
      </main>
    );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('departmentId',departmentId);
    if (websiteId) form.set('websiteId', websiteId); else form.delete('websiteId');
    for(const file of files)form.append('files',file);
    mutation.mutate(form);
  }
  return (
    <main className="page">
      <Link className="back-link" to={inboxPath(user!.role)}>
        <ArrowLeft size={16} />
        Taleplere Dön
      </Link>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YANINIZDAYIZ</span>
          <h1>Size Nasıl Yardımcı Olabiliriz?</h1>
          <p>Konuyu bize anlatın, doğru ekibimiz sizinle iletişime geçsin.</p>
        </div>
      </div>
      <form className="form-card customer-new-ticket-form" onSubmit={submit}>
        <label>
          <span className="field-label">Konu</span>
          <input
            name="subject"
            required
            pattern={'.*\\S.*'}
            onInvalid={event => event.currentTarget.setCustomValidity('Konu boş bırakılamaz.')}
            onInput={event => event.currentTarget.setCustomValidity('')}
            maxLength={200}
            placeholder="Talebinizi kısaca özetleyin"
          />
        </label>
        <SearchableDropdown label="Proje" name="websiteId" value={websiteId} onChange={setWebsiteId} disabled={projects.isLoading || mutation.isPending} options={[{ value: "", label: "Proje seçin (isteğe bağlı)" }, ...(projects.data ?? []).map(project => ({ value: project.id, label: project.name }))]} />
        {projects.isError && <QueryError error={projects.error} />}
        <div className="form-row">
          <DirectorySelect label="Departman" endpoint="/departments" value={departmentId} onChange={setDepartmentId}/>
          <FormDropdown name="priority" label="Öncelik" defaultValue="NORMAL" options={Object.entries(priorities).map(([value, label]) => ({ value, label }))} />
        </div>
        <label>
          <span className="field-label">Açıklama</span>
          <textarea
            name="message"
            required
            maxLength={10000}
            rows={8}
            placeholder="Neler olduğunu ve size nasıl yardımcı olabileceğimizi paylaşın…"
          />
        </label>
        {departments.isError && <QueryError error={departments.error} />}{" "}
        <FilePicker files={files} setFiles={setFiles} disabled={mutation.isPending} showHint={user?.role !== 'CUSTOMER'}/>
        {mutation.isError && <QueryError error={mutation.error} />}
        <div className="form-footer">
          <button
            className="button primary"
            disabled={mutation.isPending || !departments.data?.length}
          >
            {mutation.isPending ? "Oluşturuluyor…" : "Talep Oluştur"}
            <ArrowRight size={16} />
          </button>
        </div>
      </form>
    </main>
  );
}
export function TicketDetail() {
  const [resolutionStatus, setResolutionStatus] = useState<string | null>(null);
  const [mobilePropertiesOpen, setMobilePropertiesOpen] = useState(false);
  const [mobileCustomerOpen, setMobileCustomerOpen] = useState(false);
  const { startNewRequest, forgetConversation } = useWorkSession();
  const navigate=useNavigate();
  const [files,setFiles]=useState<File[]>([]),[fileKey,setFileKey]=useState(0),[deleteConfirm,setDeleteConfirm]=useState(false);
  const [mobileFilesOpen, setMobileFilesOpen] = useState(false);
  useEffect(() => { if (!files.length) setMobileFilesOpen(false); }, [files.length]);
  const { id } = useParams();
  useEffect(() => setMobileCustomerOpen(false), [id]);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [selectedMentions, setSelectedMentions] = useState<SelectedMention[]>([]);
  const messageListRef = useRef<HTMLDivElement>(null);
  const initialMessagePage = useRef<{ id: string; page: number } | null>(null);
  const prependPosition = useRef<{ height: number; top: number } | null>(null);
  const sending = useRef(false);
  const stickToBottom = useRef(true);
  useLayoutEffect(() => { stickToBottom.current = true; prependPosition.current = null; }, [id]);
  const ticket = useQuery({
    queryKey: ["conversation", id],
    queryFn: async () => (await api.get(`/conversations/${id}`)).data.data as Conversation,
    refetchInterval: 15_000,
  });
  const messages = useInfiniteQuery({
    queryKey: ["messages", id],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const fetchPage = async (page: number) => (await api.get<Page<Message>>(`/conversations/${id}/messages`, { params: { page, limit: 50 }, signal })).data;
      if (pageParam > 0) return fetchPage(pageParam);
      const remembered = initialMessagePage.current;
      if (remembered && remembered.id === id) return fetchPage(remembered.page);
      const first = await fetchPage(1);
      const lastPage = Math.max(1, first.pagination.totalPages);
      const result = lastPage === 1 ? first : await fetchPage(lastPage);
      initialMessagePage.current = { id: id!, page: lastPage };
      return result;
    },
    getPreviousPageParam: first => first.pagination.page > 1 ? first.pagination.page - 1 : undefined,
    getNextPageParam: last => last.pagination.page < last.pagination.totalPages ? last.pagination.page + 1 : undefined,
    refetchInterval: 15_000,
  });
  const visibleMessages = [...new Map((messages.data?.pages.flatMap(chunk => chunk.data) ?? []).map(message => [message.id, message])).values()];
  const messageTotal = messages.data?.pages.at(-1)?.pagination.total ?? 0;
  function loadPreviousMessages() {
    const list = messageListRef.current;
    if (!list || !messages.hasPreviousPage || messages.isFetching) return;
    stickToBottom.current = false;
    prependPosition.current = { height: list.scrollHeight, top: list.scrollTop };
    void messages.fetchPreviousPage().catch(() => { prependPosition.current = null; });
  }
  const statusOptionsQuery = useQuery({
    queryKey: ["status-options"],
    queryFn: async () => (await api.get<Page<{ id: string; code: string; name: string; color: string }>>("/status-options", { params: { limit: 100 } })).data.data,
    enabled: !!user && user.role !== 'CUSTOMER',
  });
  const priorityOptionsQuery = useQuery({
    queryKey: ["priority-options"],
    queryFn: async () => (await api.get<Page<{ id: string; code: string; name: string; color: string }>>("/priority-options", { params: { limit: 100 } })).data.data,
    enabled: !!user && user.role !== 'CUSTOMER',
  });
  const statusOptions = statusOptionsQuery.data?.map((option) => ({ value: option.code, label: option.name })) ?? Object.entries(statuses).map(([value, label]) => ({ value, label }));
  const priorityOptions = priorityOptionsQuery.data?.map((option) => ({ value: option.code, label: option.name })) ?? Object.entries(priorities).map(([value, label]) => ({ value, label }));
  const manager = ["ADMIN", "SUPERVISOR"].includes(user?.role ?? "");
  const canEditProject = user?.role !== 'CUSTOMER' && hasPermission(user, 'conversations.update');
  const canAssignStaff = user?.role !== 'CUSTOMER' && hasPermission(user, 'conversations.assign');
  const canTransferDepartments = user?.role !== 'CUSTOMER' && hasPermission(user, 'conversations.transfer');
  const agents = useQuery({
    queryKey: ["agents", ticket.data?.department.id],
    queryFn: async () =>
      (
        await api.get(`/departments/${ticket.data?.department.id}/agents`, {
          params: { limit: 100 },
        })
      ).data.data as Array<User & { presence?: "ONLINE" | "IDLE" | "OFFLINE"; openConversationCount: number }>,
    enabled: canAssignStaff && !!ticket.data,
    refetchInterval: 30_000,
  });
  const presence = useQuery({ queryKey: ["/staff-presence"], enabled: canAssignStaff && !!ticket.data, queryFn: async () => (await api.get<{ data: { staff: Array<{ id: string; state: "ONLINE" | "IDLE" | "OFFLINE" }> } }>("/staff-presence")).data.data });
  const presenceById = new Map((presence.data?.staff ?? []).map((person) => [person.id, person.state]));
  const websites = useQuery({
    queryKey: ["websites", "conversation-picker", user?.role],
    queryFn: async () => user?.role === 'CUSTOMER' ? (await api.get<{data: Array<{id:string;name:string}>}>('/conversations/project-options')).data.data.map(site => ({...site,url:'',isActive:true})) : (await api.get<Page<{ id: string; name: string; url: string; isActive: boolean }>>("/websites", { params: { limit: 100 } })).data.data,
    enabled: canEditProject,
  });
  function invalidate() {
    for (const key of ["conversation", "conversations", "messages", "dashboard", "agreements", "credit-options"])
      void queryClient.invalidateQueries({ queryKey: [key] });
  }
  const reply = useMutation({
    mutationFn: async () => {
      const form=new FormData();form.set('body',body);form.set('type',internal ? 'INTERNAL_NOTE' : user?.role === 'CUSTOMER' ? 'CUSTOMER_MESSAGE' : 'AGENT_REPLY');if(internal&&selectedMentions.length)form.set('mentionUserIds',JSON.stringify(selectedMentions.map(mention=>mention.id)));for(const file of files)form.append('files',file);
      return api.post(`/conversations/${id}/messages`,form);
    },
    onSuccess: () => {
      setBody("");
      setSelectedMentions([]);
      setFiles([]);setFileKey(key=>key+1);
      stickToBottom.current = true;
      invalidate();
    },
    onSettled: () => { sending.current = false; },
  });
  const composerFocus = useComposerFocus(reply.isPending, id);
  const update = useMutation({
    mutationFn: async (input: unknown) => api.patch(`/conversations/${id}`, input),
    onSuccess: result => {
      queryClient.setQueryData<Conversation>(['conversation', id], current => current ? { ...current, ...result.data.data } : result.data.data);
      invalidate();
    },
  });
  const liveTyping = useConversationTyping(id, Boolean(ticket.data && !internal && !reply.isPending && ticket.data.status !== 'CLOSED' && (user?.role !== 'CUSTOMER' || ticket.data.customerId === user.id) && hasPermission(user, 'conversations.reply')));
  const claim = useMutation({ mutationFn: () => api.post(`/conversations/${id}/assign-to-me`), onSuccess: invalidate });
  const remove=useMutation({mutationFn:()=>api.delete(`/conversations/${id}`),onSuccess:()=>{invalidate();forgetConversation(conversationPath(user!.role, id!));navigate(inboxPath(user!.role));}});
  useLayoutEffect(() => {
    const list = messageListRef.current;
    if (!list) return;
    if (prependPosition.current && !messages.isFetchingPreviousPage) {
      const previous = prependPosition.current;
      list.scrollTop = previous.top + list.scrollHeight - previous.height;
      prependPosition.current = null;
    } else if (stickToBottom.current && !prependPosition.current) list.scrollTop = list.scrollHeight;
  }, [messages.data, messages.isFetchingPreviousPage, ticket.data?.id]);
  useEffect(() => {
    if (messages.hasNextPage && !messages.isFetching && !messages.isFetchNextPageError) void messages.fetchNextPage().catch(() => {});
  }, [messages.hasNextPage, messages.isFetching, messages.isFetchNextPageError, messages.fetchNextPage]);
  useEffect(() => {
    const list = messageListRef.current;
    if (list && list.scrollHeight <= list.clientHeight && messages.hasPreviousPage && !messages.isFetching && !messages.isFetchPreviousPageError) {
      void messages.fetchPreviousPage().catch(() => {});
    }
  }, [messages.data, messages.hasPreviousPage, messages.isFetching, messages.isFetchPreviousPageError, messages.fetchPreviousPage, ticket.data?.id]);
  if (ticket.isPending) return <main className="page">Talep yükleniyor…</main>;
  if (ticket.isError)
    return (
      <main className="page">
        <Link to={inboxPath(user!.role)}>Taleplere Dön</Link>
        <QueryError error={ticket.error} />
      </main>
    );
  const t = ticket.data;
  const agentById = new Map((agents.data ?? []).map((agent) => [agent.id, agent]));
  const assignedPeople = t.assignees?.length ? t.assignees.map(item => item.user) : t.assignedAgent ? [t.assignedAgent] : [];
  const assigneeOptions = [
    { value: '', label: 'Atanmamış' },
    ...assignedPeople.map(person => ({ value: person.id, label: person.name, presence: presenceById.get(person.id), openConversationCount: agentById.get(person.id)?.openConversationCount })),
    ...(agents.data ?? []).filter(agent => !assignedPeople.some(person => person.id === agent.id)).map(agent => ({ value: agent.id, label: agent.name, presence: presenceById.get(agent.id), openConversationCount: agent.openConversationCount })),
  ];
  const websiteOptions = [
    { value: "", label: "Proje Seçilmedi" },
    ...(t.website && !websites.data?.some((site) => site.id === t.website?.id) ? [{ value: t.website.id, label: t.website.name }] : []),
    ...(websites.data ?? []).filter((site) => site.isActive).map((site) => ({ value: site.id, label: site.name })),
  ];
  const agentNeedsClaim = user?.role === 'AGENT' && assignedPeople.length === 0;
  const canPublicReply = hasPermission(user, 'conversations.reply') && t.status !== 'CLOSED' && (user?.role !== 'CUSTOMER' || t.customerId === user.id);
  const canInternalNote = hasPermission(user, 'conversations.note') && t.status !== 'CLOSED' && user?.role !== 'CUSTOMER' && (user?.role !== 'AGENT' || Boolean(t.canAddInternalNote));
  const canWrite = internal ? canInternalNote : canPublicReply;
  const canSubmitReply = Boolean(body.trim() || files.length);
  return (
    <main className="page conversation-page">
      <div className="conversation-navigation">
      <Link className="back-link" to={inboxPath(user!.role)}>
        <ArrowLeft size={16} />
        Gelen Kutusuna Dön
      </Link>
      {user?.role !== "CUSTOMER" && <Link className="back-link" to={workspacePath(user!.role, "phone-support")} onClick={startNewRequest}><Plus size={16} />Yeni Talep</Link>}
      </div>
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            #TK-{String(t.number).padStart(5, "0")} · {t.department.name}
          </span>
          <h1>{t.subject}</h1>
          {t.formRequest?.sourceName && <p className="muted ticket-source-site">Kaynak site: <strong>{t.formRequest.sourceName}</strong> — {t.formRequest.sourceUrl}</p>}
        </div>
        <div className="ticket-status-cluster">
          {t.creditCharge && <span className="ticket-credit-pill">Bu destek için kullanılan kredi: <strong>{new Intl.NumberFormat('tr-TR').format(t.creditCharge.credits)}</strong></span>}
          <span className="management-pill created-pill">{(t.createdBy ?? t.customer).name} tarafından {date(t.createdAt)} tarihinde oluşturuldu.</span>
          <Badge status={t.status} />
        </div>
      </div>
      <section className={`ticket-customer-summary${mobileCustomerOpen ? ' mobile-customer-open' : ''}`} aria-label="Müşteri Bilgileri">
        <button type="button" className="mobile-customer-toggle" aria-expanded={mobileCustomerOpen} onClick={() => setMobileCustomerOpen(open => !open)}>
          #TK-{String(t.number).padStart(5, "0")}<span aria-hidden="true">{mobileCustomerOpen ? '−' : '+'}</span>
        </button>
        <span className="ticket-number">#TK-{String(t.number).padStart(5, "0")}</span>
        <EditableCustomerSummary key={t.customer.id} customer={t.customer} canEdit={hasPermission(user, "customers.update")} />
        <div className="ticket-mobile-context">
          <span>Oluşturan: {(t.createdBy ?? t.customer).name}</span>
          <time dateTime={t.createdAt}>{fullDate(t.createdAt)}</time>
          {t.creditCharge && <span>Kullanılan kredi: <strong>{new Intl.NumberFormat('tr-TR').format(t.creditCharge.credits)}</strong></span>}
        </div>
      </section>
      <div className="detail-grid">
        <section className="conversation">
          <div className="section-heading">
            <MessageSquare size={18} />
            Konuşma
          {liveTyping.people.length > 0 && <div className="conversation-typing" role="status" aria-live="polite"><span className="typing-dots" aria-hidden="true"><i /><i /><i /></span><span>{liveTyping.people.map(person => person.name).join(', ')} yazıyor…</span></div>}
            <Link className="conversation-log-link" to={conversationLogPath(user!.role, t.id)} title="Konuşma Logları" aria-label="Konuşma Loglarını Aç">
              <History size={15} />
              <span className="muted">{messageTotal} mesaj</span>
            </Link>
          </div>
          <div
            className="message-list"
            ref={messageListRef}
            onScroll={() => {
              const list = messageListRef.current;
              if (!list) return;
              stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 96;
              if (list.scrollTop < 80) loadPreviousMessages();
            }}
            onWheel={event => { if (event.deltaY < 0 && (messageListRef.current?.scrollTop ?? 0) < 80) loadPreviousMessages(); }}
          >
            {messages.isFetchingPreviousPage && <p className="muted" role="status">Eski mesajlar yükleniyor…</p>}
            {messages.isPending && <p>Mesajlar yükleniyor…</p>}
            {messages.isError && <QueryError error={messages.error} />}{" "}
            {visibleMessages.filter((message) => message.type !== "SYSTEM").map((message, index, visibleMessages) => {
              const priorCustomerMessage = message.type === "AGENT_REPLY" ? visibleMessages.slice(0, index).reverse().find((item) => item.type === "CUSTOMER_MESSAGE") : undefined;
              return (
              <article
                key={message.id}
                className={`message ${message.type === "INTERNAL_NOTE" ? "internal-note" : ""} ${message.author?.id === user?.id ? "outgoing" : "incoming"}`}
              >
                <span className="avatar">
                  {(message.author?.name ?? "Sistem").slice(0, 1).toLocaleUpperCase("tr-TR")}
                </span>
                <div className="message-content">
                  <header>
                    <span><strong>{message.author?.name ?? "Sistem"}</strong>{priorCustomerMessage && <small className="message-response-time">(Cevaplanma süresi: {durationBetween(priorCustomerMessage.createdAt, message.createdAt)})</small>}</span>
                    <time dateTime={message.createdAt} title={fullDate(message.createdAt)} aria-label={fullDate(message.createdAt)}><span className="message-time-full">{fullDate(message.createdAt)}</span><span className="message-time-mobile">{new Date(message.createdAt).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' })}</span></time>
                  </header>
                  {message.type === "INTERNAL_NOTE" && (
                    <span className="note-label">
                      <LockKeyhole size={12} />
                      Dahili not · Müşteriye görünmez
                    </span>
                  )}
                  <p>{message.body}</p>
                  {message.type === "INTERNAL_NOTE" && message.mentions?.length ? <div className="message-mentions" aria-label="Etiketlenen Personeller">{message.mentions.map(({user: mention}) => <span key={mention.id}><AtSign size={11}/>{mention.name}</span>)}</div> : null}
                  <AttachmentLinks attachments={message.attachments}/>
                </div>
              </article>
              );
            })}
            {user?.role === 'CUSTOMER' && t.customerId === user.id && ['RESOLVED', 'CLOSED'].includes(t.status) && <CustomerTicketFeedback key={t.id} conversationId={t.id} />}
          </div>
          <form
            ref={composerFocus.formRef}
            className={`composer ${internal ? "internal-note" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              if (sending.current || reply.isPending || !canWrite || !canSubmitReply) return;
              liveTyping.stop();
              sending.current = true;
              composerFocus.restoreAfterSend();
              reply.mutate();
            }}
          >
            <div className="composer-tabs">
              <button
                type="button"
                className={!internal ? "active" : ""}
                onClick={() => setInternal(false)}
              >
                Yanıt Yaz
              </button>
              {user?.role !== "CUSTOMER" && (
                <button
                  type="button"
                  className={internal ? "active" : ""}
                  onClick={() => setInternal(true)}
                >
                  <LockKeyhole size={13} />
                  Dahili Not
                </button>
              )}
              <ReplyChannelSelector key={t.id} conversation={t} editable={Boolean(user && user.role !== "CUSTOMER") && hasPermission(user, "conversations.reply") && !internal} />
            </div>
            {!internal && user?.role !== 'CUSTOMER' && <WhatsappWindowWarning conversation={t} />}
            <div className="composer-input-area">
            {internal ? <MentionTextarea
              conversationId={t.id}
              value={body}
              onChange={setBody}
              selected={selectedMentions}
              onSelectedChange={setSelectedMentions}
              disabled={reply.isPending || !canWrite}
              placeholder={t.status === "CLOSED" ? "Bu talep kapatıldı." : "@ yazarak departmandan bir kişiyi etiketleyin…"}
              onSubmit={() => { if (!sending.current && !reply.isPending && canWrite && canSubmitReply) { sending.current = true; composerFocus.restoreAfterSend(); reply.mutate(); } }}
            /> : <textarea
              aria-label={internal ? "Dahili Not" : "Yanıtınız"}
              value={body}
              onChange={(e) => { setBody(e.target.value); liveTyping.typing(e.target.value); }}
              onBlur={liveTyping.stop}
              onFocus={() => setMobileFilesOpen(false)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
                e.preventDefault();
                if (!e.repeat) e.currentTarget.form?.requestSubmit();
              }}
              title="Enter ile Gönder, Shift+Enter ile Yeni Satır"
              placeholder={
                t.status === "CLOSED"
                  ? "Bu talep kapatıldı."
                  : "Yanıtınızı yazın…"
              }
              disabled={reply.isPending || !canWrite}
              maxLength={10000}
              rows={3}
            />}
            {user?.role === 'CUSTOMER' && files.length > 0 && <div className={`composer-mobile-files${mobileFilesOpen ? ' composer-mobile-files-open' : ''}`}>
              <button type="button" className="composer-file-count" aria-label={`${files.length} seçili dosyayı göster veya gizle`} aria-expanded={mobileFilesOpen} onClick={() => setMobileFilesOpen(value => !value)}>+{files.length}</button>
              {mobileFilesOpen && <ComposerFiles files={files} setFiles={setFiles} disabled={reply.isPending || !canWrite} />}
            </div>}
            </div>
            {reply.isError && <QueryError error={reply.error} />}
            <div className="composer-footer">
              <div className="composer-desktop-files"><ComposerFiles files={files} setFiles={setFiles} disabled={reply.isPending || !canWrite}/></div>
              {user?.role === 'CUSTOMER' && <div className="composer-mobile-channel"><ReplyChannelSelector conversation={t} editable={false} /></div>}
              <div className="composer-tools">
              {user?.role !== "CUSTOMER" && <div className="composer-saved-reply"><SavedReplyPicker onSelect={setBody}/></div>}
              <CompactFilePicker key={fileKey} setFiles={setFiles} disabled={reply.isPending || !canWrite}/>
              <button
                className="button primary composer-send"
                aria-label="Gönder"
                title="Gönder"
                disabled={
                  reply.isPending || !canWrite || !canSubmitReply
                }
              >
                <Send size={17} strokeWidth={2.2} />
                {reply.isPending ? "Gönderiliyor…" : "Gönder"}
              </button>
              </div>
            </div>
          </form>
        </section>
        <aside className={`ticket-properties${mobilePropertiesOpen ? ' mobile-properties-open' : ''}`}>
          <button className="mobile-properties-toggle" type="button" aria-expanded={mobilePropertiesOpen} onClick={() => setMobilePropertiesOpen(value => !value)}>Talep Bilgileri <span aria-hidden="true">{mobilePropertiesOpen ? '−' : '+'}</span></button>
          <h2>Talep Bilgileri</h2>
          {(canEditProject || t.website || user?.role === 'CUSTOMER') && <div className="property-editor">
            {canEditProject ? <DropdownSelect label="Proje" ariaLabel="Proje" value={t.website?.id ?? ""} onChange={(websiteId) => { if (websiteId !== (t.website?.id ?? "")) update.mutate({ websiteId: websiteId || null }); }} options={websiteOptions} /> : <div className="customer-ticket-property"><span>Proje</span>{t.websiteUrl ? <a href={t.websiteUrl} target="_blank" rel="noreferrer">{t.website?.name ?? t.websiteUrl}</a> : <span>{t.website?.name ?? "Proje seçilmedi"}</span>}</div>}
          </div>}
          <div className="ticket-status-priority-row" style={{ display: "grid", gridTemplateColumns: user?.role === "CUSTOMER" ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))", gap: 12, order: 2, gridColumn: "1 / -1" }}>
          {user?.role !== "CUSTOMER" && <div className="property-editor">
              <SearchableDropdown label="Durum" name="status" disabled={!hasPermission(user, 'conversations.update') || t.status === 'CLOSED'} value={t.status} onEdit={() => user?.role === "ADMIN" && navigate("/admin/tags?section=statuses")} onChange={(value) => { if (!statusOptions.some((option) => option.value === value)) return; if (value === 'CLOSED' && t.status !== 'CLOSED') setResolutionStatus('CLOSED'); else update.mutate({ status: value }); }} options={statusOptions} />
          </div>}
          <div className="property-editor">
            {user?.role === "CUSTOMER" ? (
              <div className="customer-ticket-property"><span>Öncelik</span><strong>{priorityOptions.find((option) => option.value === t.priority)?.label ?? t.priority}</strong></div>
            ) : (
              <SearchableDropdown label="Öncelik" name="priority" disabled={!hasPermission(user, 'conversations.update')} value={t.priority} onEdit={() => user?.role === "ADMIN" && navigate("/admin/tags?section=priorities")} onChange={(value) => { if (priorityOptions.some((option) => option.value === value)) update.mutate({ priority: value }); }} options={priorityOptions} />
            )}
          </div>
          </div>
          <div className="ticket-assignee-property">
            {canAssignStaff ? (
              <MultiDropdownSelect preserveOrderWhileOpen className="assignee-multi-select" label="Atanan Personeller" ariaLabel="Atanan Personeller" value={assignedPeople.map(person => person.id)} selectionLabel={assignedPeople.map(person => person.name).join(', ')} emptyLabel="Atanmamış" disabled={update.isPending || !hasPermission(user, 'conversations.assign')} onChange={assignedAgentIds => update.mutate({ assignedAgentIds })} options={assigneeOptions.filter(option => option.value)} />
            ) : (
              <div className="customer-ticket-property"><span>Destek personeli</span><strong>{assignedPeople.map(person => person.name).join(", ") || "Atanmamış"}</strong></div>
            )}
          </div>
          {user?.role === "CUSTOMER" && <div className="customer-ticket-property"><span>Departman</span><strong>{t.department.name}</strong></div>}
          {agents.isError && <QueryError error={agents.error} />}
          {canTransferDepartments&&<DirectorySelect endpoint="/departments" label="Departmana Aktar" value={t.department.id} current={t.department} params={{ accessible: "true" }} onChange={departmentId=>update.mutate({departmentId})} disabled={update.isPending}/>}
          {user?.role!=='CUSTOMER'&&<TagEditor ticket={t} onChange={tagIds=>update.mutate({tagIds})} disabled={update.isPending || !hasPermission(user, 'conversations.update')}/>}

          {update.isError && <QueryError error={update.error} />}{" "}
          {agentNeedsClaim && <div><p className="muted">Yanıt verdiğinizde talebe otomatik atanırsınız.</p>{canAssignStaff && <button className="button primary" disabled={claim.isPending} onClick={() => claim.mutate()}>{claim.isPending ? 'Üzerinize Alınıyor…' : 'Üzerime Ata'}</button>}{claim.isError && <QueryError error={claim.error}/>}</div>}
          <div className="ticket-actions">
          {user?.role !== "CUSTOMER" &&
            t.status !== "RESOLVED" &&
            t.status !== "CLOSED" && (
              <button
                className="button secondary resolved-action"
                aria-label="Çözüldü Olarak İşaretle"
                title="Çözüldü Olarak İşaretle"
                disabled={update.isPending || !hasPermission(user, 'conversations.update')}
                onClick={() => update.mutate({ status: 'RESOLVED' })}
              >
                <CheckCheck size={16} /> Çözüldü Olarak İşaretle
              </button>
            )}
          {user?.role !== "CUSTOMER" &&
            t.status === "RESOLVED" && (
              <button
                className="button primary resolved-action"
                aria-label="Kaydı Kapat"
                title="Kaydı Kapat"
                disabled={update.isPending || !hasPermission(user, 'conversations.update')}
                onClick={() => setResolutionStatus('CLOSED')}
              >
                <CheckCheck size={16} /> Kaydı Kapat
              </button>
            )}
          {user?.role !== 'CUSTOMER' && hasPermission(user, 'conversations.delete')&&<button className="icon-button danger-icon" aria-label="Görüşmeyi Sil" title="Görüşmeyi Sil" onClick={()=>{remove.reset();setDeleteConfirm(true);}}><Trash2 size={16}/></button>}
          </div>
        </aside>
      </div>
      {resolutionStatus && <ResolveWithCreditModal conversationId={t.id} status={resolutionStatus} onClose={() => setResolutionStatus(null)} onResolved={invalidate} />}
      {user?.role !== 'CUSTOMER' && hasPermission(user, 'conversations.delete') && deleteConfirm && <DeleteModal title="Görüşmeyi Sil" pending={remove.isPending} onClose={() => setDeleteConfirm(false)} onConfirm={() => remove.mutate()} error={remove.isError ? <QueryError error={remove.error} /> : undefined}><p><strong>{t.subject}</strong> görüşmesi gelen kutusundan kaldırılacak. Silmek istediğinize emin misiniz?</p></DeleteModal>}
    </main>
  );
}

export function ConversationLog() {
  const { id } = useParams();
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [expandedEntries, setExpandedEntries] = useState<Record<string, boolean>>({});
  useEffect(() => setExpandedEntries({}), [id, page]);
  useEffect(() => setPage(1), [id]);
  type HistoryEntry = Message & { action: string; metadata: Record<string, unknown> | null };
  const logs = useQuery({
    queryKey: ["conversation-log", id, page],
    queryFn: async () => (await api.get<Page<HistoryEntry>>(`/conversations/${id}/history`, { params: { page, limit: 50 } })).data,
    enabled: Boolean(id),
  });
  const entries = logs.data?.data ?? [];
  const responseDurations = new Map<string, string>();
  let latestCustomerMessage: HistoryEntry | undefined;
  for (const entry of [...entries].reverse()) {
    if (entry.action === 'CUSTOMER_MESSAGE' || entry.action === 'INITIAL_MESSAGE') latestCustomerMessage = entry;
    if (entry.action === 'AGENT_REPLY' && latestCustomerMessage) responseDurations.set(entry.id, durationBetween(latestCustomerMessage.createdAt, entry.createdAt));
  }
  const labels: Record<string, string> = { INITIAL_MESSAGE: 'İlk talep mesajı', CUSTOMER_MESSAGE: 'Müşteri mesajı', AGENT_REPLY: 'Personel yanıtı', INTERNAL_NOTE: 'Dahili not', SYSTEM: 'Sistem değişikliği' };
  const fields: Record<string, string> = { channel: 'Mesajın geldiği kanal', replyChannels: 'Yanıt kanalları', subject: 'Konu', number: 'Talep numarası', status: 'Durum', priority: 'Öncelik', assignedAgentId: 'Personel', departmentId: 'Departman', websiteId: 'Web sitesi', tagIds: 'Etiketler', reason: 'Neden', responseCode: 'Sunucu kodu', recipient: 'Alıcı', messageId: 'Mesaj kimliği', smtpResponse: 'E-Posta sunucusu yanıtı', accepted: 'Kabul edilen alıcı sayısı' };
  return (
    <main className="page conversation-log-page">
      <Link className="back-link" to={user && id ? conversationPath(user.role, id) : roleHome(user?.role ?? "CUSTOMER")}>
        <ArrowLeft size={16} />
        Konuşmaya Dön
      </Link>
      <div className="page-heading">
        <div>
          <span className="eyebrow">KONUŞMA LOGU</span>
          <h1><History size={22} /> İşlem Geçmişi</h1>
          <p>{user?.role === 'CUSTOMER' ? 'Talebinizin açılışı, mesajlar ve temel değişiklikler. En yeni işlem en üsttedir.' : 'Mesajlar, dahili notlar ve talep değişiklikleri; işlemi yapan kişi ve tam zamanıyla. En yeni işlem en üsttedir.'}</p>
        </div>
      </div>
      <section className="conversation-log-panel">
        {logs.isPending && <p className="conversation-log-state">Loglar yükleniyor...</p>}
        {logs.isError && <QueryError error={logs.error} />}
        {!logs.isPending && !logs.isError && entries.length === 0 && <p className="muted conversation-log-state">Bu konuşma için henüz log kaydı yok.</p>}
        {entries.length > 0 && <div className="conversation-log-table-wrap">
          <table className="conversation-log-table" aria-label="Konuşma İşlem Geçmişi">
            <thead><tr><th scope="col">İşlem</th><th scope="col">İşlemi Yapan</th><th scope="col">Tarih / Saat <small>Türkiye saati</small></th><th scope="col">Kanal</th><th scope="col">Açıklama ve Dosyalar</th></tr></thead>
            <tbody>{entries.map((entry) => <tr className={`${entry.type === 'INTERNAL_NOTE' ? 'conversation-log-note' : ''}${expandedEntries[entry.id + entry.action] ? ' conversation-log-expanded' : ''}`} key={entry.id + entry.action}>
              <td><div className="conversation-log-action">{entry.type === 'INTERNAL_NOTE' ? <LockKeyhole size={16} /> : entry.type === 'SYSTEM' ? <History size={16} /> : <MessageSquare size={16} />}<strong>{labels[entry.action] ?? activityActionLabel(entry.action)}</strong></div></td>
              <td data-label="Kullanıcı" className="conversation-log-person"><strong>{entry.author?.name ?? 'Sistem'}</strong>{entry.author?.email && <small>{displayEmail(entry.author.email)}</small>}</td>
              <td data-label="Tarih" className="conversation-log-date"><time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time></td>
              <td data-label="Kanal" className="conversation-log-channel">{entry.metadata?.channel ? channels[String(entry.metadata.channel) as keyof typeof channels] ?? String(entry.metadata.channel) : Array.isArray(entry.metadata?.replyChannels) ? entry.metadata.replyChannels.map(channel => channels[channel as keyof typeof channels] ?? String(channel)).join(', ') : '—'}</td>
              <td data-label="Açıklama ve Dosyalar" className="conversation-log-description">
                {labels[entry.action] && <p>{entry.body}</p>}
                {entry.action === 'AGENT_REPLY' && <small className="conversation-log-response">Yanıt süresi: {responseDurations.get(entry.id) ?? 'hesaplanamadı'}</small>}
                {entry.metadata && Object.entries(entry.metadata).filter(([key]) => fields[key] && key !== 'channel' && key !== 'replyChannels').map(([key, value]) => <small key={key}>{fields[key]}: {value === null ? 'Yok' : statuses[String(value)] ?? priorities[String(value)] ?? activityValueLabel(value)}</small>)}
                {entry.attachments.length > 0 && <AttachmentLinks attachments={entry.attachments} />}
              </td>
              <td className="conversation-log-toggle"><button type="button" aria-expanded={Boolean(expandedEntries[entry.id + entry.action])} aria-label={`${labels[entry.action] ?? activityActionLabel(entry.action)} detayları`} onClick={() => setExpandedEntries(current => ({ ...current, [entry.id + entry.action]: !current[entry.id + entry.action] }))}>Detaylar <span aria-hidden="true">{expandedEntries[entry.id + entry.action] ? '−' : '+'}</span></button></td>
            </tr>)}</tbody>
          </table>
        </div>}
        {logs.data && logs.data.pagination.totalPages > 1 && <nav className="pagination" aria-label="İşlem Geçmişi Sayfaları"><button className="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Önceki</button><span>{page} / {logs.data.pagination.totalPages} · {logs.data.pagination.total} kayıt</span><button className="button" disabled={page >= logs.data.pagination.totalPages} onClick={() => setPage(value => value + 1)}>Sonraki</button></nav>}
      </section>
    </main>
  );
}
import { WhatsappWindowWarning } from './WhatsappWindowWarning';
