import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import type { EnvironmentName } from '../types';
import {
  BrandMark,
  IconBars,
  IconCard,
  IconClose,
  IconCode,
  IconFlow,
  IconGrid,
  IconLayers,
  IconList,
  IconMenu,
  IconPalette,
  IconPlug,
  IconSliders,
} from './Icons';
import { Select } from './ui';

export function Layout() {
  const {
    user,
    projects,
    selectedProjectId,
    environment,
    setSelectedProjectId,
    setEnvironment,
    logout,
    toast,
    clearToast,
  } = useAppStore();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const navigate = useNavigate();

  const pid = selectedProjectId || projects[0]?.id || 'prj_retail_kyc';

  const navItems = [
    { to: '/dashboard', label: 'Overview', icon: IconGrid },
    { to: '/projects', label: 'Projects', icon: IconLayers },
    { to: `/projects/${pid}/flows`, label: 'Flow Builder', icon: IconFlow },
    { to: `/projects/${pid}/components`, label: 'Components', icon: IconList },
    { to: `/projects/${pid}/themes`, label: 'Theme Studio', icon: IconPalette },
    { to: `/projects/${pid}/integrations`, label: 'Sandbox', icon: IconPlug },
    { to: `/projects/${pid}/sessions`, label: 'Sessions', icon: IconList },
    { to: `/projects/${pid}/analytics`, label: 'Analytics', icon: IconBars },
    { to: `/projects/${pid}/sdk`, label: 'Developers', icon: IconCode },
    { to: `/projects/${pid}/webhooks`, label: 'Webhooks', icon: IconPlug },
    { to: '/organization/billing', label: 'Billing', icon: IconCard },
    { to: '/organization/settings', label: 'Settings', icon: IconSliders },
  ];

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="min-h-screen flex bg-white text-[#111827]">
      {/* Mobile backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/25 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[240px] shrink-0 bg-[#F7F8FA] border-r border-[#E5E7EB] flex flex-col transition-transform duration-150 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-5 border-b border-[#E5E7EB] flex items-center justify-between shrink-0">
          <Link to="/dashboard" className="flex items-center gap-2.5 whitespace-nowrap">
            <BrandMark className="w-5 h-5 text-[#111827]" />
            <span className="text-[15px] font-semibold tracking-tight text-[#111827]">
              EmbedKit
            </span>
          </Link>
          <button
            className="lg:hidden p-1 text-[#6B7280] hover:text-[#111827] cursor-pointer"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation"
          >
            <IconClose />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 h-9 px-3 rounded-[6px] text-[13px] whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-white text-[#111827] font-medium border border-[#E5E7EB]'
                      : 'text-[#6B7280] hover:text-[#111827] hover:bg-white/60 border border-transparent'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E5E7EB] shrink-0 space-y-2">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#111827] truncate">{user?.full_name}</p>
            <p className="text-[11px] text-[#6B7280] truncate">{user?.email}</p>
            <p className="text-[11px] text-[#6B7280] capitalize mt-0.5">
              {user?.role.replaceAll('_', ' ')}
            </p>
          </div>
          <div className="flex items-center justify-between pt-1">
            <Link
              to="/organization/team"
              className="text-[12px] text-[#6B7280] hover:text-[#111827]"
            >
              Team
            </Link>
            <button
              onClick={handleLogout}
              className="text-[12px] text-[#6B7280] hover:text-[#DC2626] cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-[#E5E7EB] px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-[#6B7280] hover:text-[#111827] cursor-pointer"
              aria-label="Open navigation"
            >
              <IconMenu />
            </button>
            <span className="text-[13px] font-medium text-[#111827] whitespace-nowrap truncate hidden sm:inline">
              {user?.organization?.name || 'Organization'}
            </span>
            <span className="text-[#E5E7EB] hidden sm:inline" aria-hidden="true">
              /
            </span>
            <Select
              aria-label="Active project"
              value={selectedProjectId || ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="h-8 text-[12px] max-w-[190px]"
            >
              {projects.length === 0 && <option value="">No projects</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center p-0.5 bg-[#F7F8FA] border border-[#E5E7EB] rounded-[6px]">
              {(['development', 'sandbox', 'production'] as EnvironmentName[]).map((env) => (
                <button
                  key={env}
                  onClick={() => setEnvironment(env)}
                  className={`h-7 px-2.5 text-[11px] font-medium capitalize rounded-[4px] whitespace-nowrap cursor-pointer transition-colors ${
                    environment === env
                      ? 'bg-white text-[#111827] border border-[#E5E7EB]'
                      : 'text-[#6B7280] hover:text-[#111827] border border-transparent'
                  }`}
                >
                  {env}
                </button>
              ))}
            </div>
            <Link
              to={`/projects/${pid}/sdk`}
              className="h-8 px-3 inline-flex items-center text-[12px] font-medium bg-[#111827] text-white rounded-[4px] hover:bg-[#1f2937] whitespace-nowrap shrink-0"
            >
              SDK Docs
            </Link>
          </div>
        </header>

        {/* Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 text-[13px] bg-white border rounded-[6px] flex items-center gap-4 ${
            toast.tone === 'danger'
              ? 'border-[#DC2626] text-[#DC2626]'
              : toast.tone === 'success'
              ? 'border-[#15803D] text-[#15803D]'
              : 'border-[#111827] text-[#111827]'
          }`}
        >
          <span>{toast.message}</span>
          <button
            onClick={clearToast}
            className="text-[11px] text-[#6B7280] hover:text-[#111827] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
