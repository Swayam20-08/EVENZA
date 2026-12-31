import type { ReactNode } from "react";
import { TopBar } from "./TopBar";
import { BottomNav } from "./BottomNav";
import { Toast } from "./ui";
import { useApp } from "../context/AppContext";

export function Layout({
  children,
  hideBottomNav = false,
  noContainer = false,
}: {
  children: ReactNode;
  hideBottomNav?: boolean;
  noContainer?: boolean;
}) {
  const { notice, clearNotice } = useApp();

  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <TopBar />
      <Toast notice={notice} onClose={clearNotice} />
      <main
        className={`flex-1 ${hideBottomNav ? "pb-8" : "pb-24 lg:pb-12"} ${
          noContainer ? "" : "mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6 lg:pt-8"
        }`}
      >
        {children}
      </main>
      <footer className="hidden border-t border-[#292929] bg-[#080808] lg:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 text-xs text-[#A0A0A0]">
          <span className="font-bold tracking-widest text-white">EVENZA</span>
          <span>Every event. One place.</span>
          <span>Local-first ticketing</span>
        </div>
      </footer>
      {!hideBottomNav && <BottomNav />}
    </div>
  );
}
