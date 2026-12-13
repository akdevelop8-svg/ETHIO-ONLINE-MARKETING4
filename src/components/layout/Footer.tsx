import React from 'react';
import { ShieldCheck, Send, CheckCircle2, Lock, ExternalLink, Store } from 'lucide-react';
export interface FooterProps { onNavigate: (view: any) => void; onOpenAdminSupport: () => void; }
export const Footer: React.FC<FooterProps> = ({ onNavigate, onOpenAdminSupport }) => (
  <footer className="mt-12 border-t border-emerald-950/70 bg-[#080f12] pb-24 pt-8 text-left sm:pb-10">
    <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
      <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-3">
          <div className="flex items-center gap-3"><img src="/logo.svg" alt="BIRQ GEBEYA" className="h-11 w-11 object-contain" /><div><span className="block text-base font-black tracking-tight text-slate-100">BIRQ GEBEYA</span><span className="text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-300">Digital Marketplace</span></div></div>
          <p className="max-w-xs text-xs leading-relaxed text-slate-400">A marketplace for discovering, listing, and transferring social media channels through order-based payment review.</p>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-300"><ShieldCheck className="h-3 w-3" /> Order protection workflow</span>
        </div>
        <div className="space-y-3"><h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Marketplace</h4><ul className="space-y-2 text-xs text-slate-400">
          <li><button onClick={() => onNavigate('marketplace')} className="hover:text-emerald-300">Browse listings</button></li><li><button onClick={() => onNavigate('sell')} className="hover:text-emerald-300">List a channel</button></li><li><button onClick={() => onNavigate('order')} className="hover:text-emerald-300">My orders</button></li><li><button onClick={() => onNavigate('account')} className="hover:text-emerald-300">Account settings</button></li>
        </ul></div>
        <div className="space-y-3"><h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Trust & process</h4><ul className="space-y-2 text-xs text-slate-400">
          <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Listing review</li><li className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Order-linked payments</li><li className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Handover and dispute records</li><li className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5 text-amber-400" /> Admin-reviewed payment proof</li>
        </ul></div>
        <div className="space-y-3"><h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Official support</h4>
          <a href="https://t.me/BIRQ_GEBEYA" target="_blank" rel="noopener noreferrer" className="flex items-center justify-between rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 text-sky-300 hover:bg-sky-500/10"><span className="flex items-center gap-2 text-xs font-bold"><Send className="h-4 w-4" /> @BIRQ_GEBEYA</span><ExternalLink className="h-3.5 w-3.5" /></a>
          <button onClick={onOpenAdminSupport} className="flex w-full items-center gap-2 rounded-xl border border-slate-800 bg-[#101a1d] p-3 text-left text-xs text-slate-300 hover:border-emerald-500/40"><Store className="h-4 w-4 text-emerald-300" /> Open support and payment details</button>
        </div>
      </div>
      <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-800/80 pt-5 text-[10px] text-slate-500 sm:flex-row"><div className="flex flex-wrap items-center justify-center gap-3"><span>© {new Date().getFullYear()} BIRQ GEBEYA</span><span>•</span><a href="https://t.me/AK_DEVELOP2" target="_blank" rel="noopener noreferrer" className="text-emerald-300 hover:text-emerald-200">Powered by AK DEVELOP ™</a></div><span>Social media marketplace · Ethiopia</span></div>
    </div>
  </footer>
);