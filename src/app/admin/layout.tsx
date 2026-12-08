'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import AdminSidebar from '@/components/admin/AdminSidebar';
import { AdminUIProvider } from '@/components/admin/AdminUIContext';

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAuthPage =
    pathname === '/admin/login' ||
    pathname === '/admin/forgot-password' ||
    pathname === '/admin/reset-password';

  if (isAuthPage) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        {children}
      </div>
    );
  }

  const isStudio = pathname?.startsWith('/admin/ai/studio');

  return (
    <AdminUIProvider>
      <div
        className={`flex w-full bg-slate-100 dark:bg-[#090d16] text-slate-900 dark:text-slate-100 ${
          isStudio ? 'h-dvh overflow-hidden' : 'min-h-dvh'
        }`}
      >
        <AdminSidebar />
        <div
          className={`flex-1 flex flex-col min-w-0 ${
            isStudio ? 'h-full min-h-0 overflow-hidden' : 'min-h-dvh'
          }`}
        >
          {children}
        </div>
      </div>
    </AdminUIProvider>
  );
}
