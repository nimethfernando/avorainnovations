'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AdminHeader from '@/components/admin/AdminHeader';
import { Sparkles, Loader2 } from 'lucide-react';

export default function AdminAIRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    async function checkConfigAndRedirect() {
      try {
        const res = await fetch('/api/admin/ai/config', { cache: 'no-store' });
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          if (data?.configured) {
            router.replace('/admin/ai/studio');
            return;
          }
        }
        router.replace('/admin/ai/setup');
      } catch {
        if (active) router.replace('/admin/ai/setup');
      }
    }
    checkConfigAndRedirect();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div className="flex-1 flex flex-col">
      <AdminHeader title="AI Content & Image Studio" />
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="max-w-md w-full p-8 rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-lg text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
            <Sparkles className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Launching AVORA AI Studio
            </h2>
            <p className="text-xs text-slate-500">
              Checking your connected AI model &amp; API key configuration...
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-blue-500 pt-1">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Redirecting...</span>
          </div>
        </div>
      </div>
    </div>
  );
}
