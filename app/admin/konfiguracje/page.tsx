"use client";

import { useState, useEffect } from "react";
import { ExpenseCategoriesTab } from "./ExpenseCategoriesTab";
import { EventTypesTab } from "./EventTypesTab";
import { InstallationTeamsTab } from "./InstallationTeamsTab";
import { TaskTemplatesTab } from "./TaskTemplatesTab";
import { VatRateNamesTab } from "./VatRateNamesTab";
import { SzablonyTab } from "./SzablonyTab";
import { SuppliersTab } from "./SuppliersTab";
import { CrmTab } from "./CrmTab";
import { ServicesTab } from "./ServicesTab";

type ConfigTab =
  | "wydatki"
  | "typy-wydarzen"
  | "ekipy-montazowe"
  | "szablony-zadan"
  | "nazwy-vat"
  | "szablony"
  | "dostawcy"
  | "crm"
  | "uslugi";

const TABS: Array<{ key: ConfigTab; label: string }> = [
  { key: "wydatki", label: "Kategorie wydatków" },
  { key: "typy-wydarzen", label: "Typy wydarzeń" },
  { key: "ekipy-montazowe", label: "Ekipy montażowe" },
  { key: "szablony-zadan", label: "Szablony zadań" },
  { key: "nazwy-vat", label: "Nazwy pozycji (VAT)" },
  { key: "szablony", label: "Szablony" },
  { key: "dostawcy", label: "Dostawcy" },
  { key: "crm", label: "CRM" },
  { key: "uslugi", label: "Usługi" },
];

export default function KonfiguracjePage() {
  const [activeTab, setActiveTab] = useState<ConfigTab>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam && TABS.some((t) => t.key === tabParam)) {
        return tabParam as ConfigTab;
      }
    }
    return "wydatki";
  });

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam && TABS.some((t) => t.key === tabParam)) {
        setActiveTab(tabParam as ConfigTab);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleSelectTab = (key: ConfigTab) => {
    setActiveTab(key);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", key);
      window.history.pushState({}, "", url.toString());
    }
  };

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Konfiguracje</h1>
        <p className="text-slate-500 mt-1">
          Słowniki, szablony i elementy konfiguracyjne systemu.
        </p>
      </div>

      {/* Tab navigation */}
      <div className="border-b border-slate-200 mb-6">
        <nav className="flex gap-6 overflow-x-auto" aria-label="Zakładki konfiguracji">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => handleSelectTab(tab.key)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.key
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab content */}
      {activeTab === "wydatki" && <ExpenseCategoriesTab />}
      {activeTab === "typy-wydarzen" && <EventTypesTab />}
      {activeTab === "ekipy-montazowe" && <InstallationTeamsTab />}
      {activeTab === "szablony-zadan" && <TaskTemplatesTab />}
      {activeTab === "nazwy-vat" && <VatRateNamesTab />}
      {activeTab === "szablony" && <SzablonyTab />}
      {activeTab === "dostawcy" && <SuppliersTab />}
      {activeTab === "crm" && <CrmTab />}
      {activeTab === "uslugi" && <ServicesTab />}
    </div>
  );
}
