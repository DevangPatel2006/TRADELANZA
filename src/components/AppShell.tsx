"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, BrainCircuit, Crosshair, Newspaper, Sparkles } from "lucide-react";

const TABS = [
  { href: "/", label: "Pulse", icon: Sparkles },
  { href: "/markets", label: "Markets", icon: Activity },
  { href: "/trade", label: "Trade", icon: Crosshair },
  { href: "/news", label: "News", icon: Newspaper },
  { href: "/intelligence", label: "Deep AI", icon: BrainCircuit },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-[#090B0F] text-[#E6EBF2] flex flex-col">
      {/* Minimalist Top Bar (Desktop & Mobile) */}
      <header className="sticky top-0 z-40 h-14 border-b border-white/[0.07] bg-[#090B0F]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-4 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
            <span className="text-sm font-semibold tracking-tight text-[#E6EBF2]">
              TraderLanza
            </span>
          </Link>

          {/* Desktop 5-Tab Pill Navigation */}
          <nav className="hidden sm:flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#0E1219] p-1">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active =
                tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                    active
                      ? "bg-[#1B2332] text-[#E6EBF2]"
                      : "text-[#8B95A7] hover:text-[#E6EBF2]"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? "text-[#10B981]" : ""}`} />
                  <span>{tab.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#8B95A7]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />
            <span>LIVE</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24 sm:pb-10">
        {children}
      </main>

      {/* Mobile Clean 5-Tab Bottom Navigation */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-40 h-16 border-t border-white/[0.08] bg-[#0B0E14]/95 backdrop-blur-md grid grid-cols-5">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active =
            tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium min-h-[48px] ${
                active ? "text-[#10B981]" : "text-[#8B95A7]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
