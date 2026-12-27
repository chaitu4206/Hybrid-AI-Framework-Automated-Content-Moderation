import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BookOpenCheck,
  ClipboardList,
  Cpu,
  FileSpreadsheet,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  Settings,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  showQueueCount?: boolean;
}

const STAFF_NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/reports', label: 'Reports Management', icon: FileText },
  { to: '/bulk-import', label: 'Bulk Import (CSV/JSON)', icon: FileSpreadsheet },
  { to: '/queue', label: 'Moderation Queue', icon: Scale, showQueueCount: true },
  { to: '/ai-analysis', label: 'AI Analysis', icon: Sparkles },
  { to: '/analytics', label: 'Analytics & Metrics', icon: BarChart3 },
  { to: '/audit-logs', label: 'Audit Logs', icon: History },
  { to: '/models', label: 'Model Management', icon: Cpu },
  { to: '/policies', label: 'Policy Catalog', icon: BookOpenCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const USER_NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Submit & Triage', icon: FileText, end: true },
  { to: '/bulk-import', label: 'Bulk Import (CSV/JSON)', icon: FileSpreadsheet },
  { to: '/my-reports', label: 'My Reports & History', icon: ClipboardList },
  { to: '/policies', label: 'Policy & AI Guide', icon: BookOpenCheck },
];

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [escalatedCount, setEscalatedCount] = useState<number>(0);

  const navItems = user?.role === 'user' ? USER_NAV_ITEMS : STAFF_NAV_ITEMS;

  useEffect(() => {
    if (!user || user.role === 'user') return;
    let active = true;
    const fetchQueueCount = () => {
      api
        .getModerationQueue({ filter_type: 'escalated', page: 1, page_size: 1 })
        .then((res) => {
          if (active) setEscalatedCount(res.total);
        })
        .catch(() => {});
    };
    fetchQueueCount();
    const timer = setInterval(fetchQueueCount, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-[#f8fafc] dark:bg-[#090d16]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200/90 bg-white text-slate-700 transition-transform dark:border-slate-800/90 dark:bg-[#0b1120] dark:text-slate-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200/80 px-5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-blue-600 to-violet-600 text-white shadow-md shadow-indigo-600/25">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold leading-tight tracking-tight text-slate-900 dark:text-white">
                Hybrid AI Framework
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Automated Content Moderation</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map(({ to, label, icon: Icon, end, showQueueCount }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-md shadow-indigo-600/20'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </span>
              {showQueueCount && escalatedCount > 0 && (
                <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm">
                  {escalatedCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-200/80 p-4 dark:border-slate-800">
          <div className="mb-3 rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/80 to-blue-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/90 dark:from-slate-900 dark:to-slate-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <Activity className="h-3.5 w-3.5" />
              <span>Report-Driven Pipeline</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              5 BERT Classifiers + RF Severity + Rule Engine
            </p>
          </div>
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{user?.full_name}</p>
              <p className="truncate text-xs capitalize text-slate-500 dark:text-slate-400">{user?.role}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/90 bg-white/85 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/85 sm:px-6">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden items-center gap-2 text-xs text-slate-500 dark:text-slate-400 sm:flex">
            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
            <span>Human-in-the-Loop Content Moderation Console</span>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Signed in as <strong className="text-slate-900 dark:text-white">{user?.username}</strong>
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
