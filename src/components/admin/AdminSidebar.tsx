'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAdminUI } from './AdminUIContext';
import {
  LayoutDashboard,
  Layers,
  FileText,
  Inbox,
  Sliders,
  User,
  LogOut,
  ExternalLink,
  Cpu,
  Building,
  CheckCircle,
  Star,
  Users,
  Menu,
  Image as ImageIcon,
  Search,
  Megaphone,
  Terminal,
  HelpCircle,
  Calculator,
  MapPin,
  Key,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';

export default function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { sidebarCollapsed, setSidebarCollapsed, mobileMenuOpen, setMobileMenuOpen } = useAdminUI();

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
      router.push('/admin/login');
      router.refresh();
    } catch {
      router.push('/admin/login');
    }
  };

  const nav = [
    { label: 'Overview', href: '/admin', icon: LayoutDashboard },
    { label: 'AI Studio', href: '/admin/ai', icon: Sparkles, badge: 'AI' },
    { label: 'Visual Page Builder', href: '/admin/pages/builder', icon: Layers },
    { label: 'All Pages', href: '/admin/pages', icon: Layers },
    { label: 'Services & Sub-Services', href: '/admin/services', icon: Cpu },
    { label: 'Industry Verticals', href: '/admin/industries', icon: Building },
    { label: 'Technology Stacks', href: '/admin/technologies', icon: Terminal },
    { label: 'Case Studies', href: '/admin/case-studies', icon: CheckCircle },
    { label: 'Leadership Team', href: '/admin/leadership', icon: Users },
    { label: 'Client Testimonials', href: '/admin/testimonials', icon: Star },
    { label: 'Blog Manager', href: '/admin/blogs', icon: FileText },
    { label: 'Site FAQs', href: '/admin/faqs', icon: HelpCircle },
    { label: 'Navigation Menus', href: '/admin/navigation', icon: Menu },
    { label: 'CTAs & Banners', href: '/admin/ctas', icon: Megaphone },
    { label: 'Cost Calculator', href: '/admin/calculator', icon: Calculator },
    { label: 'Media & Images', href: '/admin/media', icon: ImageIcon },
    { label: 'SEO & Metadata', href: '/admin/seo', icon: Search },
    { label: 'Leads & Inquiries', href: '/admin/inquiries', icon: Inbox },
    { label: 'Office Locations', href: '/admin/locations', icon: MapPin },
    { label: 'Global Branding', href: '/admin/settings', icon: Sliders },
    { label: 'Admin Profile', href: '/admin/profile', icon: User },
    { label: 'Change Password', href: '/admin/change-password', icon: Key },
  ];

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const compact = !isMobileDrawer && sidebarCollapsed;

    return (
      <div className="flex flex-col justify-between h-full">
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Header */}
          <div
            className={`h-16 shrink-0 border-b border-slate-800 flex items-center ${
              compact ? 'justify-center px-2' : 'justify-between px-4'
            }`}
          >
            {!compact && (
              <Link href="/admin" className="flex items-center min-w-0">
                <img
                  src="/logo-horizontal-dark.png"
                  alt="AVORA CMS"
                  className="h-7 w-auto object-contain"
                />
              </Link>
            )}

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer"
                title="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSidebarCollapsed((v) => !v)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer shrink-0"
                title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {compact ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            )}
          </div>

          {/* Navigation Links */}
          <nav className={`flex-1 overflow-y-auto overscroll-contain space-y-1 ${compact ? 'p-2' : 'p-3'}`}>
            {nav.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/admin'
                  ? pathname === '/admin'
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={compact ? item.label : undefined}
                  onClick={() => isMobileDrawer && setMobileMenuOpen(false)}
                  className={`flex items-center rounded-xl text-xs font-semibold transition-colors ${
                    compact ? 'justify-center p-2.5 relative' : 'gap-3 px-3 py-2.5'
                  } ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                      : 'text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!compact && <span className="flex-1 truncate">{item.label}</span>}
                  {!compact && 'badge' in item && item.badge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-gradient-to-r from-blue-600 to-purple-600 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Footer controls */}
        <div className={`border-t border-slate-800 space-y-2 shrink-0 ${compact ? 'p-2' : 'p-3'}`}>
          <Link
            href="/"
            target="_blank"
            title={compact ? 'View Public Website' : undefined}
            className={`flex items-center rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-900 transition-colors ${
              compact ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
            }`}
          >
            <span className="flex items-center gap-2">
              <ExternalLink className="w-4 h-4 text-blue-400 shrink-0" />
              {!compact && <span>View Public Website</span>}
            </span>
            {!compact && (
              <span className="text-[10px] bg-slate-800 px-1.5 py-0.5 rounded text-slate-400">Live</span>
            )}
          </Link>

          <button
            onClick={handleLogout}
            title={compact ? 'Sign Out of Portal' : undefined}
            className={`w-full flex items-center justify-center rounded-xl text-xs font-bold text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition-all cursor-pointer shadow-sm ${
              compact ? 'p-2.5' : 'gap-2 px-3 py-2.5'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!compact && <span>Sign Out of Portal</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sticky / Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-slate-950 text-slate-300 border-r border-slate-800 h-dvh sticky top-0 transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[70px]' : 'w-60 xl:w-64'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile / Narrow-Window Overlay Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-slate-950 text-slate-300 border-r border-slate-800 shadow-2xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
