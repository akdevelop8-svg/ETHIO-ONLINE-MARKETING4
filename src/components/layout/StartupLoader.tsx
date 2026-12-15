import React from 'react';
import { LoaderCircle } from 'lucide-react';

export const StartupLoader: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    aria-label="BIRQ GEBEYA is loading"
    className="fixed inset-0 z-[100] flex min-h-screen items-center justify-center bg-[#05070A] px-6"
  >
    <div className="flex w-full max-w-xs flex-col items-center text-center">
      <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-[1.65rem] border border-emerald-400/25 bg-gradient-to-br from-emerald-950 to-[#101a18] p-3 shadow-[0_0_50px_rgba(16,185,129,0.12)]">
        <img src="/logo.svg" alt="" className="h-full w-full object-contain" />
      </div>
      <p className="text-[10px] font-bold uppercase tracking-[0.34em] text-emerald-300">Welcome to</p>
      <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-50">BIRQ GEBEYA</h1>
      <p className="mt-2 text-xs text-slate-400">Ethiopia’s social media marketplace</p>
      <div className="mt-7 flex items-center gap-2 text-xs font-semibold text-emerald-200">
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Preparing your marketplace…</span>
      </div>
      <div className="mt-4 h-1 w-36 overflow-hidden rounded-full bg-slate-800">
        <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-emerald-500 to-amber-400" />
      </div>
    </div>
  </div>
);
