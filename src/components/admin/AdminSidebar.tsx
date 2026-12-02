'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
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
} from 'lucide-react';

export default function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();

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

  return (
    <aside className="w-64 bg-slate-950 text-slate-300 border-r border-slate-800 flex flex-col justify-between h-screen sticky top-0 overflow-y-auto">
      <div>
        {/* Brand Header */}
        <div className="p-6 border-b border-slate-800 flex items-center justify-between">
          <Link href="/admin" className="flex items-center">
            <img
              src="/logo-horizontal-dark.png"
              alt="AVORA CMS"
              className="h-8 w-auto object-contain"
            />
          </Link>
        </div>

        {/* Navigation Links */}
        <nav className="p-4 space-y-1">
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
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="flex-1">{item.label}</span>
                {'badge' in item && item.badge && (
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
      <div className="p-4 border-t border-slate-800 space-y-2">
        <Link
          href="/"
          target="_blank"
          className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-900 transition-colors"
        >
          <span className="flex items-center gap-2">
            <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
            <span>View Public Website</span>
          </span>
          <span className="text-[10px] bg-slate-800 px-1.5 py-0.5 rounded text-slate-400">Live</span>
        </Link>

        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition-all cursor-pointer shadow-sm"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out of Portal</span>
        </button>
      </div>
    </aside>
  );
}
