import { useState } from "react";
import { Sidebar, TopBar, MobileNav } from "./LayoutComponents";
import { CreateStoryModal } from "@/components/CreateStoryModal";
import { useLocation } from "wouter";

export default function Layout({ children }: { children: React.ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  // "+" on a client's or lead's page starts the story on that client or lead
  const [location] = useLocation();
  const onClient = location.match(/^\/clients\/([^/]+)$/)?.[1];
  const onLead = location.match(/^\/leads\/([^/]+)$/)?.[1];

  return (
    <div className="flex min-h-dvh bg-background overflow-hidden relative font-sans selection:bg-primary/20">
      <Sidebar mobileOpen={mobileMenuOpen} onMobileClose={() => setMobileMenuOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col h-dvh overflow-hidden relative z-10">
        <TopBar onMenuClick={() => setMobileMenuOpen(true)} />
        <main className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-6 lg:px-8 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-6 scroll-smooth">
          <div className="max-w-[1600px] mx-auto space-y-4 sm:space-y-6 pb-24 sm:pb-20">
            {children}
          </div>
        </main>
      </div>

      <MobileNav onMore={() => setMobileMenuOpen(true)} onAdd={() => setAddOpen(true)} />
      <CreateStoryModal open={addOpen} onOpenChange={setAddOpen} defaultClientId={onClient} defaultLeadId={onLead} />
    </div>
  );
}
