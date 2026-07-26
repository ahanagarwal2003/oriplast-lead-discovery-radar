import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ori-Plast Lead Discovery Radar",
  description: "Discover, verify, enrich, score and approve new leads before they enter the Lead Command Center.",
};

const NAV_SECTIONS: { title: string; items: { href: string; label: string; icon: string }[] }[] = [
  {
    title: "Discover",
    items: [
      { href: "/", label: "Discovery Dashboard", icon: "📡" },
      { href: "/campaigns", label: "Search Campaigns", icon: "🔍" },
      { href: "/source-review", label: "Source Review Queue", icon: "📋" },
      { href: "/tenders", label: "Tender Notices", icon: "📜" },
    ],
  },
  {
    title: "Prospect",
    items: [
      { href: "/accounts/universe", label: "Account Universe", icon: "🌐" },
      { href: "/industry-codes", label: "Industry-Code Targeting", icon: "🏷️" },
      { href: "/directories", label: "Directory Imports", icon: "📇" },
      { href: "/publications", label: "Publication Monitor", icon: "📰" },
      { href: "/canvassing", label: "Cold-Canvassing Planner", icon: "🚗" },
      { href: "/events", label: "Trade-Fair Campaigns", icon: "🎪" },
      { href: "/collectors", label: "Web Collectors", icon: "🕷️" },
    ],
  },
  {
    title: "Qualify",
    items: [
      { href: "/review-queue", label: "Review Queue", icon: "✅" },
      { href: "/windows", label: "Procurement Windows", icon: "⏱️" },
      { href: "/pipeline", label: "Project Stage Pipeline", icon: "🏁" },
      { href: "/evidence", label: "Evidence Review", icon: "🧾" },
      { href: "/decision-chains", label: "Decision Chains", icon: "🔗" },
      { href: "/duplicates", label: "Duplicate Review", icon: "🔁" },
      { href: "/enrichment", label: "Enrichment Queue", icon: "💎" },
      { href: "/contacts", label: "Contact Review", icon: "👤" },
      { href: "/triggers", label: "Trigger Monitoring", icon: "🔔" },
    ],
  },
  {
    title: "Intelligence",
    items: [
      { href: "/propensity", label: "Propensity & Lookalike", icon: "📈" },
      { href: "/competitors", label: "Competitor Mapping", icon: "🎯" },
      { href: "/network", label: "Referral Network", icon: "🕸️" },
    ],
  },
  {
    title: "Lead Engines",
    items: [
      { href: "/domestic", label: "Domestic Projects", icon: "🏗️" },
      { href: "/accounts", label: "Recurring Accounts", icon: "🔂" },
      { href: "/export-leads", label: "Export Buyers", icon: "🚢" },
      { href: "/export-gaps", label: "Export Gap Analysis", icon: "🗺️" },
      { href: "/engines/pvco", label: "PVCO / O-PVC", icon: "🛢️" },
      { href: "/engines/siphonic", label: "Siphonic Drainage", icon: "🌧️" },
      { href: "/engines/tanks", label: "Water Tanks", icon: "🛁" },
      { href: "/engines/suction-hose", label: "Suction Hose", icon: "🪱" },
      { href: "/engines/hydroponics", label: "Hydroponics", icon: "🌱" },
      { href: "/engines/plant-guard", label: "Plant Guards", icon: "🌳" },
    ],
  },
  {
    title: "Analytics",
    items: [
      { href: "/roi", label: "Campaign ROI", icon: "💰" },
      { href: "/sources", label: "Source Quality", icon: "📊" },
      { href: "/performance", label: "Conversion Performance", icon: "📈" },
      { href: "/model-performance", label: "Model Performance", icon: "🎛️" },
      { href: "/governance", label: "Data & Consent Audit", icon: "🛡️" },
    ],
  },
  {
    title: "Act",
    items: [
      { href: "/lookalike", label: "Lookalike Accounts", icon: "🧬" },
      { href: "/approved-export", label: "Approved Leads Export", icon: "📤" },
      { href: "/settings", label: "Settings", icon: "⚙️" },
    ],
  },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">
        <div className="flex min-h-screen">
          <aside className="fixed inset-y-0 w-60 shrink-0 overflow-y-auto border-r border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-4 py-4">
              <div className="text-base font-bold text-blue-700">Ori-Plast</div>
              <div className="text-xs font-medium text-slate-500">Lead Discovery Radar</div>
            </div>
            <nav className="p-2">
              {NAV_SECTIONS.map((section) => (
                <div key={section.title} className="mb-2">
                  <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{section.title}</div>
                  <div className="space-y-0.5">
                    {section.items.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <span>{item.icon}</span>
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </nav>
            <div className="p-4 text-[10px] leading-relaxed text-slate-400">
              Discover broadly, verify cheaply, enrich selectively. No auto-outreach — messages are copy-only.
            </div>
          </aside>
          <main className="ml-60 flex-1 p-6">{children}</main>
        </div>
      </body>
    </html>
  );
}
