import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { PermissionNavLink as NavLink, PermissionScreen } from './PermissionNavigation';
import { hasPermission, screenPermission } from '../features/auth/permissions';
import {
  Inbox,
  Menu,
  LayoutDashboard,
  LogOut,
  Plus,
  Users,
  Tags,
  Bell,
  UserRound,
  FileText,
  Settings,
  History,
  ChevronDown,
  X,
  CheckCheck,
  Moon,
  Sun,
  Search,
  Timer,
  Activity,
  BookOpen,
  FolderOpen,
  Megaphone,
  ClipboardList,
  CalendarDays,
  BarChart3,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../features/auth/Auth";
import { conversationPath, inboxPath, workspacePath } from "../router/paths";
import { errorText } from "../services/api";
import { roles } from "../types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import { AnnouncementsModal } from "../features/announcements/AnnouncementsModal";
import { WorkScreenOutlet, WorkSessionProvider, useWorkSession } from "./WorkSession";
const quickIconByLabel: Record<string, string> = {
  "Genel Bakış": "dashboard",
  "Personel Etkinliği": "activity",
  "Gelen Kutusu": "inbox",
  Taleplerim: "inbox",
  Müşteriler: "users",
  Personeller: "users",
  Roller: "users",
  "Yeni Talep": "plus",
  "Talep Oluştur": "plus",
  Dosyalar: "folder",
  Entegrasyonlar: "settings",
  "Yanıt Süreleri": "timer",
  Kategoriler: "tags",
  Projeler: "tags",
  Rehber: "book",
  Anketler: "clipboard",
  Raporlar: "chart",
  "Hazır yanıtlar": "file",
  "İşlem Geçmişi": "history",
  Takvim: "calendar",
};
const quickIcons: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  activity: Activity,
  inbox: Inbox,
  users: Users,
  plus: Plus,
  folder: FolderOpen,
  settings: Settings,
  timer: Timer,
  tags: Tags,
  book: BookOpen,
  clipboard: ClipboardList,
  chart: BarChart3,
  file: FileText,
  history: History,
  calendar: CalendarDays,
};
function shortcutIcon(slot: { label: string; href: string; icon?: string }) {
  if (slot.icon && quickIcons[slot.icon]) return quickIcons[slot.icon];
  const label = slot.label.trim();
  if (quickIconByLabel[label]) return quickIcons[quickIconByLabel[label]];
  const route = slot.href.split(/[?#]/, 1)[0];
  if (route.endsWith("/dashboard")) return LayoutDashboard;
  if (route.endsWith("/conversations") || route.endsWith("/inbox") || route.endsWith("/tickets")) return Inbox;
  if (route.endsWith("/customers") || route.endsWith("/users") || route.endsWith("/roles")) return Users;
  if (route.endsWith("/tickets/new")) return Plus;
  if (route.endsWith("/files")) return FolderOpen;
  if (route.endsWith("/integrations/channels")) return Settings;
  if (route.endsWith("/response-time-rules")) return Timer;
  if (route.endsWith("/tags") || route.endsWith("/websites")) return Tags;
  if (route.includes("/guide/")) return BookOpen;
  if (route.endsWith("/surveys")) return ClipboardList;
  if (route.endsWith("/reports")) return BarChart3;
  if (route.endsWith("/saved-replies")) return FileText;
  if (route.endsWith("/activity-logs")) return History;
  if (route.endsWith("/calendar")) return CalendarDays;
  return LayoutDashboard;
}
export function Layout() {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading-screen">Oturum kontrol ediliyor…</div>;
  if (!user) return <Navigate to="/auth" replace />;
  return <WorkSessionProvider key={user.id} user={user}><WorkspaceLayout /></WorkSessionProvider>;
}
function WorkspaceLayout() {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => { setMobileMenuOpen(false); }, [location.pathname, location.search]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sidebar.current?.querySelector<HTMLButtonElement>('.mobile-menu-close')?.focus();
    const close = () => { setMobileMenuOpen(false); menuButton.current?.focus(); };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'Tab') {
        const items = Array.from(sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? []).filter(item => item.getClientRects().length);
        const first = items[0], last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    const viewport = window.matchMedia('(max-width: 1000px)');
    const resize = () => { if (!viewport.matches) close(); };
    document.addEventListener('keydown', keyboard);
    viewport.addEventListener('change', resize);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', keyboard); viewport.removeEventListener('change', resize); };
  }, [mobileMenuOpen]);
  const { user, loading, logout } = useAuth();
  const { startNewRequest } = useWorkSession();
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [announcementsOpen, setAnnouncementsOpen] = useState(false);
  useEffect(() => {
    if (
      !notificationsOpen ||
      !window.matchMedia("(max-width: 1000px)").matches
    ) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [notificationsOpen]);
  const [announcementsTab, setAnnouncementsTab] = useState<"new" | "history">(
    "new",
  );
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    window.localStorage.getItem("helpdesk-theme") === "dark" ? "dark" : "light",
  );
  const [globalSearch, setGlobalSearch] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const globalSearchInput = useRef<HTMLInputElement>(null);
  const [quickSlots, setQuickSlots] = useState<
    Array<{ label: string; href: string; icon?: string } | null>
  >([null, null, null, null]);
  const [quickSlotsReady, setQuickSlotsReady] = useState(false);
  useEffect(() => {
    if (!user) return;
    const storageKey = `helpdesk-quick-access-${user.id}`;
    try {
      const saved = window.localStorage.getItem(storageKey);
      const parsed = saved ? JSON.parse(saved) : null;
      setQuickSlots(
        Array.isArray(parsed) && parsed.length === 4
          ? parsed
          : [null, null, null, null],
      );
    } catch {
      setQuickSlots([null, null, null, null]);
    }
    setQuickSlotsReady(true);
  }, [user?.id]);
  useEffect(() => {
    if (!user || !quickSlotsReady) return;
    try {
      window.localStorage.setItem(
        `helpdesk-quick-access-${user.id}`,
        JSON.stringify(quickSlots),
      );
    } catch {
      // Storage can be unavailable in private browsing; shortcuts remain available for this session.
    }
  }, [quickSlots, quickSlotsReady, user]);
  const customerSearch = useQuery({
    queryKey: ["/customers", "global", globalSearch],
    queryFn: async () =>
      (
        await api.get<{
          data: Array<{
            id: string;
            name: string;
            email?: string | null;
            phone?: string | null;
          }>;
        }>("/customers", { params: { search: globalSearch, limit: 6 } })
      ).data.data,
    enabled: user?.role !== "CUSTOMER" && hasPermission(user, 'customers.view') && globalSearch.trim().length >= 2,
  });
  const queryClient = useQueryClient();
  const customerCredit = useQuery({
    queryKey: ['agreements', user?.id],
    enabled: user?.role === 'CUSTOMER',
    queryFn: async () => (await api.get<{ data: { availableCredits: number } }>(`/customers/${user!.id}/agreements`)).data.data,
  });
  const notifications = useQuery({
    queryKey: ["/notifications", "unread"],
    queryFn: async () =>
      (
        await api.get("/notifications", {
          params: { limit: 8, isRead: "false" },
        })
      ).data as {
        data: Array<{
          id: string;
          type: string;
          title: string;
          message: string;
          createdAt: string;
          isRead: boolean;
          conversationId?: string | null;
        }>;
        unreadCount: number;
        pagination: { total: number };
      },
    enabled: !!user,
    refetchInterval: 15_000,
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("helpdesk-theme", theme);
  }, [theme]);
  useEffect(() => {
    if (!notificationsOpen) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(".notification-trigger"))
        setNotificationsOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [notificationsOpen]);
  const markNotificationRead = useMutation({
    mutationFn: (id: string) => api.patch(`/notifications/${id}/read`),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ["/notifications"] }),
  });
  const clearNotifications = useMutation({
    mutationFn: () => api.patch("/notifications/read-all"),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/notifications"] });
    },
  });
  if (loading)
    return <div className="loading-screen">Oturum kontrol ediliyor…</div>;
  if (!user) return <Navigate to="/auth" replace />;
  const path = (suffix: string) => workspacePath(user.role, suffix);
  const searchItems = [
    { label: "Genel Bakış", group: "Sayfalar", to: path("dashboard") },
    {
      label: user.role === "CUSTOMER" ? "Taleplerim" : "Gelen Kutusu",
      group: "Sayfalar",
      to: inboxPath(user.role),
    },
    ...(user.role !== "CUSTOMER"
      ? [
          { label: "Müşteriler", group: "Sayfalar", to: path("customers") },
          { label: "Personeller", group: "Sayfalar", to: path("users") },
          {
            label: "Talep Oluştur",
            group: "Sayfalar",
            to: path("phone-support"),
          },
          { label: "Anketler", group: "Sayfalar", to: path("surveys") },
          { label: "Departmanlar", group: "Personeller", to: path("departments") },
          { label: "Projeler", group: "Yönetim", to: path("websites") },
          { label: "Kategoriler", group: "Yönetim", to: path("tags") },
          { label: "Raporlar", group: "Yönetim", to: path("reports") },
          { label: "Yetenekler", group: "Kategoriler", to: path("tags/skills") },
          { label: "Kredi ve Paketler", group: "Yönetim", to: path("credit-sales") },
          { label: "Ödeme Ayarları", group: "Yönetim", to: path("settings/payments") },
          { label: "Para Birimleri", group: "Yönetim", to: path("settings/currencies") },
          { label: "Entegrasyonlar", group: "Yönetim", to: path("integrations/channels") },
          { label: "Yanıt Süreleri", group: "Yönetim", to: path("response-time-rules") },
          { label: "Personel Etkinliği", group: "Yönetim", to: path("staff-presence") },
          { label: "İşlem Geçmişi", group: "Yönetim", to: path("activity-logs") },
          ...(user.role !== "ADMIN"
            ? [
                {
                  label: "Rehber",
                  group: "Sayfalar",
                  to: path("guide/projects"),
                },
              ]
            : []),
        ]
      : []),
    ...(user.role === "ADMIN" || user.role === "SUPERVISOR"
      ? [
          {
            label: "Entegrasyonlar",
            group: "Yönetim",
            to: path("integrations/channels"),
          },
          {
            label: "Yanıt Süreleri",
            group: "Yönetim",
            to: path("response-time-rules"),
          },
          {
            label: "Personel Etkinliği",
            group: "Yönetim",
            to: path("staff-presence"),
          },
          { label: "Kategoriler", group: "Yönetim", to: path("tags") },
          { label: "Projeler", group: "Yönetim", to: path("websites") },
          ...(user.role === "ADMIN"
            ? [{ label: "Raporlar", group: "Yönetim", to: path("reports") }]
            : []),
          ...(user.role === "ADMIN"
            ? [
                {
                  label: "Rehber",
                  group: "Yönetim",
                  to: path("guide/projects"),
                },
              ]
            : []),
        ]
      : []),
  ].filter(item => !screenPermission(item.to) || hasPermission(user, screenPermission(item.to)!)).filter((item) =>
    item.label
      .toLocaleLowerCase("tr-TR")
      .includes(globalSearch.toLocaleLowerCase("tr-TR")),
  );
  const workspaceName =
    user.role === "CUSTOMER"
      ? "Müşteri portalı"
      : user.role === "ADMIN"
        ? "Yönetim paneli"
        : "Destek çalışma alanı";
  const showSettings = user.role !== "CUSTOMER" && (
    (user.role === "ADMIN" && !user.accessRole) ||
    ["websites.view", "tags.view", "reports.view", "integrations.view", "creditSales.view", "payments.view", "currencies.view", "response.view", "guide.view", "surveys.view", "skills.view"].some(permission => hasPermission(user, permission))
  );
  return (
    <div className={`app-shell ${user.role === 'CUSTOMER' ? 'customer-workspace' : 'staff-workspace'}${mobileMenuOpen ? ' mobile-menu-open' : ''}`}>
      <div className="mobile-workspace-bar"><button ref={menuButton} type="button" aria-label="Çalışma Alanı Menüsünü Aç" aria-expanded={mobileMenuOpen} aria-controls="workspace-navigation" onClick={() => setMobileMenuOpen(true)}><Menu size={22} /></button><img src="/images/brand-mark.png" alt="" /><strong>destek.</strong>{user?.role === 'CUSTOMER' && typeof customerCredit.data?.availableCredits === 'number' && <div className="mobile-header-credit"><span>Kullanılabilir kredi</span><strong>{customerCredit.data.availableCredits.toLocaleString('tr-TR')}</strong></div>}</div>
      {mobileMenuOpen && <button className="mobile-menu-backdrop" type="button" aria-label="Menüyü Kapat" onClick={() => { setMobileMenuOpen(false); menuButton.current?.focus(); }} />}
      <aside ref={sidebar} id="workspace-navigation" className="sidebar" role={mobileMenuOpen ? 'dialog' : undefined} aria-modal={mobileMenuOpen ? true : undefined} aria-label="Çalışma Alanı" onClick={event => { if ((event.target as HTMLElement).closest('a')) setMobileMenuOpen(false); }}>
        <button className="mobile-menu-close" type="button" aria-label="Çalışma Alanı Menüsünü Kapat" onClick={() => { setMobileMenuOpen(false); menuButton.current?.focus(); }}><X size={22} /></button>
        <div className="brand">
          <img src="/images/brand-mark.png" alt="" /> destek
          <span className="brand-dot">.</span>
        </div>
        <span className="nav-label">ÇALIŞMA ALANI</span>
        <nav
          onDragStart={(event) => {
            const link = (event.target as HTMLElement).closest("a");
            if (link)
              event.dataTransfer?.setData(
                "text/plain",
                JSON.stringify({
                  label: link.textContent?.trim(),
                  href: link.getAttribute("href"),
                  icon: quickIconByLabel[link.textContent?.trim() ?? ""] ?? undefined,
                }),
              );
          }}
        >
          <NavLink to={path("dashboard")}>
            <LayoutDashboard size={19} />
            Genel Bakış
          </NavLink>
          {user.role !== "CUSTOMER" && (
            <NavLink to={path("staff-presence")}>
              <Activity size={19} />
              Personel Etkinliği
            </NavLink>
          )}
          <NavLink to={inboxPath(user.role)} end>
            <Inbox size={19} />
            {user.role === "CUSTOMER" ? "Taleplerim" : "Gelen Kutusu"}
          </NavLink>
          {user.role === "CUSTOMER" && (
            <NavLink to={path('agreements')}><FileText size={19} />Anlaşmalarım ve Kredilerim</NavLink>
          )}
          {user.role === "CUSTOMER" && (
            <NavLink to={path("tickets/new")}>
              <Plus size={19} />
              Yeni Talep
            </NavLink>
          )}
          {user.role !== "CUSTOMER" && (
            <>
              <NavLink to={path("customers")}>
                <Users size={19} />
                Müşteriler
              </NavLink>
              <NavLink to={path("users")}>
                <Users size={19} />
                Personeller
              </NavLink>
              <NavLink to={path("phone-support")} onClick={startNewRequest}>
                <Plus size={19} />
                Talep Oluştur
              </NavLink>
            </>
          )}
          {user.role !== "CUSTOMER" && (
            <NavLink to={path("files")}>
              <FolderOpen size={19} />
              Dosyalar
            </NavLink>
          )}
          {showSettings && (
            <>
              <button
                className={`settings-nav-toggle${settingsOpen ? " open" : ""}`}
                type="button"
                aria-expanded={settingsOpen}
                aria-controls="admin-settings-nav"
                onClick={() => setSettingsOpen((open) => !open)}
              >
                <Settings size={19} />
                Ayarlar
                <ChevronDown size={16} />
              </button>
              {settingsOpen && (
                <div className="settings-nav-links" id="admin-settings-nav">
                  {user.role === "ADMIN" && !user.accessRole && <NavLink to={path('roles')}><Users size={16}/>Roller</NavLink>}
                  <NavLink to={path("integrations/channels")}>
                    <Settings size={16} />
                    Entegrasyonlar
                  </NavLink>
                  <NavLink to={path("credit-sales")}><FileText size={16} />Kredi ve Paketler</NavLink>
                  <NavLink to={path("settings/payments")}><Settings size={16} />Ödeme Ayarları</NavLink>
                  <NavLink to={path("settings/currencies")}><Settings size={16} />Para Birimleri</NavLink>
                  <NavLink to={path("response-time-rules")}>
                    <Timer size={16} />
                    Yanıt Süreleri
                  </NavLink>
                  <NavLink to={path(hasPermission(user, "tags.view") ? "tags" : "tags/skills")}>
                    <Tags size={16} />
                    Kategoriler
                  </NavLink>
                  <NavLink to={path("websites")}>
                    <Tags size={16} />
                    Projeler
                  </NavLink>
                  <NavLink to={path("guide/projects")}>
                    <BookOpen size={16} />
                    Rehber
                  </NavLink>
                  <NavLink to={path("surveys")}>
                    <ClipboardList size={16} />
                    Anketler
                  </NavLink>
                  <NavLink to={path("reports")}>
                    <BarChart3 size={16} />
                    Raporlar
                  </NavLink>
                </div>
              )}
            </>
          )}
        </nav>
        <div className="sidebar-bottom">
          {user.role !== "CUSTOMER" && (
            <div className="sidebar-tools" aria-label="Personel Araçları">
              <NavLink
                to={path("saved-replies")}
                className="sidebar-tool"
                aria-label="Hazır Yanıtlar"
                title="Hazır Yanıtlar"
              >
                <FileText size={17} />
              </NavLink>
              <NavLink
                to={path("activity-logs")}
                className="sidebar-tool"
                aria-label="İşlem Geçmişi"
                title="İşlem Geçmişi"
              >
                <History size={17} />
              </NavLink>
              <NavLink
                to={path("calendar")}
                className="sidebar-tool"
                aria-label="Takvim"
                title="Takvim"
              >
                <CalendarDays size={17} />
              </NavLink>
            </div>
          )}
          <div className="sidebar-help">
            <span>Birlikte çözüme.</span>
            <p>Her konuşma, daha iyi bir deneyim için bir fırsat.</p>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      </aside>
      <div className="main-shell" inert={mobileMenuOpen}>
        <header className={`topbar${mobileSearchOpen ? ' customer-search-open' : ''}`}>
          <button type="button" className="workspace-mobile-search-toggle" aria-label="Genel Aramayı Aç veya Kapat" aria-expanded={mobileSearchOpen} onClick={() => { setMobileSearchOpen(open => !open); if (!mobileSearchOpen) requestAnimationFrame(() => globalSearchInput.current?.focus()); }}><Search size={19} /></button>
          <div className="global-search-wrap">
            <Search size={16} aria-hidden="true" />
            <input
              className="global-search"
              ref={globalSearchInput}
              value={globalSearch}
              onChange={(event) => setGlobalSearch(event.target.value)}
              placeholder="Ara"
              aria-label="Genel Arama"
            />
            {globalSearch && (
              <div className="global-search-results">
                {searchItems.map((item) => (
                  <NavLink
                    key={`${item.group}-${item.to}`}
                    to={item.to}
                    onClick={() => {
                      if (item.label === "Talep Oluştur") startNewRequest();
                      setGlobalSearch("");
                    }}
                  >
                    <small>{item.group}</small>
                    <span>{item.label}</span>
                  </NavLink>
                ))}
                {!!customerSearch.data?.length &&
                  customerSearch.data.map((customer) => (
                    <NavLink
                      key={customer.id}
                      to={path(`customers?customer=${customer.id}`)}
                      onClick={() => setGlobalSearch("")}
                    >
                      <small>Müşteriler</small>
                      <span>
                        {customer.name} ·{" "}
                        {customer.phone ||
                          customer.email ||
                          "İletişim bilgisi yok"}
                      </span>
                    </NavLink>
                  ))}
                {!searchItems.length && !customerSearch.data?.length && (
                  <p>
                    {customerSearch.isFetching
                      ? "Aranıyor…"
                      : "Sonuç bulunamadı."}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="quick-actions" aria-label="Hızlı Erişim">
            {quickSlots.map((slot, index) =>
              slot ? (
                <NavLink
                  key={index}
                  to={slot.href}
                  className="quick-action"
                  title={`${slot.label} — kaldırmak için sağ tıklayın`}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setQuickSlots((slots) =>
                      slots.map((value, i) => (i === index ? null : value)),
                    );
                  }}
                >
                  {(() => { const Icon = shortcutIcon(slot); return <Icon size={16} />; })()}
                </NavLink>
              ) : (
                <button
                  key={index}
                  className="quick-action quick-slot"
                  type="button"
                  title="Sol Menüden Sürükleyip Buraya Bırak"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    try {
                      const item = JSON.parse(
                        event.dataTransfer.getData("text/plain"),
                      );
                      if (item.href)
                        setQuickSlots((slots) =>
                          slots.map((value, i) => (i === index ? item : value)),
                        );
                    } catch {
                      /* ignore invalid drops */
                    }
                  }}
                >
                  +
                </button>
              ),
            )}
          </div>
          <div className="topbar-actions">
            {user.role !== 'CUSTOMER' && hasPermission(user, "announcements.create") && (
              <button
                className="topbar-icon-link"
                type="button"
                onClick={() => {
                  setAnnouncementsTab("new");
                  setAnnouncementsOpen(true);
                  setNotificationsOpen(false);
                }}
                aria-label="Duyurular"
                title="Duyurular"
              >
                <Megaphone size={19} />
              </button>
            )}
            <button
              className="topbar-icon-link theme-toggle"
              type="button"
              onClick={() =>
                setTheme((current) => (current === "dark" ? "light" : "dark"))
              }
              aria-label={
                theme === "dark" ? "Gündüz Moduna Geç" : "Gece Moduna Geç"
              }
              title={theme === "dark" ? "Gündüz Modu" : "Gece Modu"}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <div className="notification-trigger">
              <button
                className="topbar-icon-link"
                type="button"
                onClick={() => setNotificationsOpen((open) => !open)}
                aria-label="Bildirimler"
                title="Bildirimler"
              >
                <Bell size={19} />
                {notifications.data?.unreadCount ? (
                  <span className="notification-count">
                    {notifications.data.unreadCount > 99
                      ? "99+"
                      : notifications.data.unreadCount}
                  </span>
                ) : null}
              </button>
              {notificationsOpen && (
                <div
                  className="notification-popover"
                  role="dialog"
                  aria-label="Bildirimler"
                >
                  <div className="notification-popover-header">
                    <strong>Bildirimler</strong>
                    <span>{notifications.data?.unreadCount ?? 0}</span>
                    <span className="notification-popover-header-actions">
                      <button
                        type="button"
                        className="notification-clear"
                        onClick={() => clearNotifications.mutate()}
                        disabled={
                          clearNotifications.isPending ||
                          !notifications.data?.data.length
                        }
                        aria-label="Tümünü Okundu Olarak İşaretle"
                        title="Tümünü Okundu Olarak İşaretle"
                      >
                        <CheckCheck size={15} />
                      </button>
                      <button
                        type="button"
                        className="notification-close"
                        onClick={() => setNotificationsOpen(false)}
                        aria-label="Bildirimleri Kapat"
                      >
                        <X size={17} />
                      </button>
                    </span>
                  </div>
                  <div className="notification-popover-list">
                    {notifications.data?.data.length ? (
                      notifications.data.data.map((notification) => (
                        <NavLink
                          key={notification.id}
                          to={
                            notification.conversationId
                              ? conversationPath(
                                  user.role,
                                  notification.conversationId,
                                )
                              : notification.type?.startsWith("CREDIT_ORDER_") && user.role === "CUSTOMER" ? "/customer/agreements?view=orders" : notification.type?.startsWith("CREDIT_") && user.role === "CUSTOMER" ? "/customer/agreements" : path("notifications")
                          }
                          className="notification-popover-item unread"
                          onClick={(event) => {
                            if (
                              notification.type === "ANNOUNCEMENT" &&
                              user.role !== "CUSTOMER"
                            ) {
                              event.preventDefault();
                              setAnnouncementsTab("history");
                              setAnnouncementsOpen(true);
                            }
                            markNotificationRead.mutate(notification.id);
                            setNotificationsOpen(false);
                          }}
                        >
                          <span className="notification-popover-icon">
                            <Bell size={15} />
                          </span>
                          <span>
                            <strong>{notification.title}</strong>
                            <small>{notification.message}</small>
                          </span>
                          <time>
                            {new Date(
                              notification.createdAt,
                            ).toLocaleTimeString("tr-TR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </time>
                        </NavLink>
                      ))
                    ) : (
                      <p className="notification-popover-empty">
                        Yeni bildiriminiz yok.
                      </p>
                    )}
                  </div>
                  <div className="notification-popover-footer">
                    <NavLink
                      to={path("notifications")}
                      onClick={() => setNotificationsOpen(false)}
                    >
                      Bildirimlere Git
                    </NavLink>
                  </div>
                </div>
              )}
            </div>
            <NavLink
              className="topbar-profile-link"
              to={path("profile")}
              aria-label="Profilim"
              title="Profilim"
            >
              <span className="avatar">{user.name.slice(0, 1).toLocaleUpperCase("tr-TR")}</span>
              <span className="topbar-profile-name">{user.name}</span>
              <UserRound size={16} />
            </NavLink>
            <button
              className="topbar-icon-link logout-button"
              type="button"
              title="Çıkış Yap"
              aria-label="Çıkış Yap"
              onClick={() => logout().catch((e) => setError(errorText(e)))}
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <PermissionScreen><WorkScreenOutlet /></PermissionScreen>
        {user.role !== 'CUSTOMER' && announcementsOpen && (
          <AnnouncementsModal
            user={user}
            initialTab={announcementsTab}
            readOnly={announcementsTab === "history"}
            onClose={() => setAnnouncementsOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
