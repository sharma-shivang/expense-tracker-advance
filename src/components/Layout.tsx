import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Notifier from "./Notifier";
import UpiAutoSync from "./UpiAutoSync";
import QuickAdd from "./QuickAdd";
import QuickAddGate from "./QuickAddGate";
import GlobalReveal from "./GlobalReveal";
import ScrollProgress from "./ScrollProgress";
import ThemeToggle from "./ThemeToggle";
import { useGlassIndicator } from "../lib/useGlassIndicator";
import { usePresence } from "../lib/usePresence";
import {
  LayoutDashboard,
  Receipt,
  Target,
  RotateCcw,
  Users,
  PiggyBank,
  CreditCard,
  Settings,
  LogOut,
  User,
  DollarSign,
  Plus,
  MoreHorizontal,
  HandCoins,
} from "lucide-react";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/expenses", label: "Expenses", icon: Receipt },
  { to: "/budgets", label: "Budgets", icon: Target },
  { to: "/recurring", label: "Recurring", icon: RotateCcw },
  { to: "/splits", label: "Splits", icon: Users },
  { to: "/goals", label: "Goals", icon: Target },
  { to: "/accounts", label: "Accounts", icon: PiggyBank },
  { to: "/loans", label: "Loans", icon: HandCoins },
  { to: "/bills", label: "Bills", icon: CreditCard },
  { to: "/settings", label: "Settings", icon: Settings },
];

const MOBILE_PRIMARY = [
  { to: "/", label: "Home", icon: LayoutDashboard, end: true },
  { to: "/expenses", label: "Expenses", icon: Receipt },
];

const MOBILE_MORE = NAV.filter(
  (item) => !MOBILE_PRIMARY.some((p) => p.to === item.to) && item.to !== "/settings"
);

export default function Layout() {
  const { user, logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { mounted: moreMounted, closing: moreClosing } = usePresence(moreOpen, 200);

  const sideNavRef = useRef<HTMLElement>(null);
  const sideIndicatorRef = useRef<HTMLSpanElement>(null);
  const bottomNavRef = useRef<HTMLElement>(null);
  const bottomIndicatorRef = useRef<HTMLSpanElement>(null);

  const moreRouteActive =
    MOBILE_MORE.some((item) => location.pathname === item.to) ||
    location.pathname === "/settings";

  useGlassIndicator(
    sideNavRef,
    sideIndicatorRef,
    () => sideNavRef.current?.querySelector<HTMLElement>("a.active") ?? null,
    [location.pathname],
    13
  );

  useGlassIndicator(
    bottomNavRef,
    bottomIndicatorRef,
    () => {
      const nav = bottomNavRef.current;
      if (!nav) return null;
      // While the More sheet is open it takes the indicator even if the
      // current route item is also active underneath.
      if (moreOpen) {
        return nav.querySelector<HTMLElement>(".bottom-nav-more > button.active");
      }
      return nav.querySelector<HTMLElement>(".bottom-nav-item.active");
    },
    [location.pathname, moreOpen],
    14
  );

  // Track navigation direction (history idx) for directional page transitions
  // and reset scroll on forward navigation.
  const prevIdx = useRef<number | null>(null);
  const prevPath = useRef(location.pathname);
  useLayoutEffect(() => {
    const idx = Number((window.history.state as { idx?: number } | null)?.idx ?? 0);
    const dir = prevIdx.current !== null && idx < prevIdx.current ? "back" : "forward";
    prevIdx.current = idx;
    document.documentElement.dataset.navDir = dir;
    if (prevPath.current !== location.pathname) {
      prevPath.current = location.pathname;
      window.scrollTo(0, 0);
    }
  }, [location.key, location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const close = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  // Close the More sheet on route change.
  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  return (
    <div className="app-shell">
      <Notifier />
      <UpiAutoSync />
      <QuickAdd />
      <GlobalReveal />
      <ScrollProgress />
      <aside className="sidebar">
        <div className="brand">
          <DollarSign className="logo" />
          <span>Expense Tracker</span>
          <ThemeToggle className="sidebar-theme-toggle" />
        </div>
        <nav ref={sideNavRef}>
          <span
            ref={sideIndicatorRef}
            className="glass-nav-indicator"
            aria-hidden="true"
          />
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              <span className="nav-icon">
                <item.icon className="lucide-icon" />
              </span>
              <span className="nav-label">{item.label}</span>
            </NavLink>
          ))}
          <button className="logout-btn logout-mobile" onClick={logout}>
            <span className="nav-icon">
              <LogOut className="lucide-icon" />
            </span>
            <span className="nav-label">Log out</span>
          </button>
        </nav>
        <div className="sidebar-footer">
          <div className="user-info">
            <div className="name">
              <User className="lucide-icon inline" /> {user?.username}
            </div>
            <div className="email">{user?.email}</div>
          </div>
          <button className="logout-btn" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>
      <QuickAddGate />
      <div className="mobile-content">
        <header className="mobile-header">
          <div className="mobile-header-brand">
            <DollarSign className="lucide-icon" style={{ color: "var(--primary)" }} />
            <span className="mobile-header-title">Expense Tracker</span>
          </div>
          <div className="mobile-header-actions">
            <ThemeToggle />
          </div>
        </header>
        <main className="main">
          <div className="page-enter" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>
      {moreMounted && (
        <div
          className={`more-menu-scrim${moreClosing ? " is-closing" : ""}`}
          onClick={() => setMoreOpen(false)}
          aria-hidden="true"
        />
      )}
      <nav
        className="bottom-nav"
        aria-label="Mobile navigation"
        ref={bottomNavRef}
        data-more-open={moreOpen ? "true" : undefined}
      >
        <span
          ref={bottomIndicatorRef}
          className="glass-nav-indicator"
          aria-hidden="true"
        />
        <NavLink
          to="/"
          end
          className={({ isActive }) => `bottom-nav-item${isActive ? " active" : ""}`}
        >
          <LayoutDashboard className="lucide-icon" />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/expenses"
          className={({ isActive }) => `bottom-nav-item${isActive ? " active" : ""}`}
        >
          <Receipt className="lucide-icon" />
          <span>Expenses</span>
        </NavLink>
        <NavLink
          to="/expenses?new=1"
          className="bottom-nav-item bottom-nav-add"
          aria-label="Add transaction"
          onClick={() => setMoreOpen(false)}
        >
          <Plus className="lucide-icon" />
        </NavLink>
        <div className="bottom-nav-more" ref={moreRef}>
          <button
            className={`bottom-nav-item${moreOpen || moreRouteActive ? " active" : ""}`}
            onClick={() => setMoreOpen(!moreOpen)}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            aria-label="More navigation options"
          >
            <MoreHorizontal className="lucide-icon" />
            <span>More</span>
          </button>
          {moreMounted && (
            <div
              className={`more-menu${moreClosing ? " is-closing" : " is-open"}`}
              role="menu"
            >
              {MOBILE_MORE.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  role="menuitem"
                  className={({ isActive }) => `more-menu-item${isActive ? " active" : ""}`}
                  onClick={() => setMoreOpen(false)}
                >
                  <item.icon className="lucide-icon" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
              <NavLink
                to="/settings"
                role="menuitem"
                className={({ isActive }) => `more-menu-item${isActive ? " active" : ""}`}
                onClick={() => setMoreOpen(false)}
              >
                <Settings className="lucide-icon" />
                <span>Settings</span>
              </NavLink>
              <button
                role="menuitem"
                className="more-menu-item more-logout"
                onClick={() => {
                  setMoreOpen(false);
                  logout();
                }}
              >
                <LogOut className="lucide-icon" />
                <span>Log out</span>
              </button>
            </div>
          )}
        </div>
      </nav>
    </div>
  );
}
