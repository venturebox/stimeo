"use client";

import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  X,
  AppWindow,
  DoorClosed,
  Warehouse,
  Building2,
  Maximize,
  Sun,
  Umbrella,
  Layers,
  AlignJustify,
  Sliders,
  ChevronDown,
  Home,
  Hammer,
  Wrench,
  ShieldCheck,
  Settings,
} from "lucide-react";

const IconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  AppWindow,
  DoorClosed,
  Warehouse,
  Building2,
  Maximize,
  Sun,
  Umbrella,
  Layers,
  AlignJustify,
  Sliders,
  ChevronDown,
  Home,
  Hammer,
  Wrench,
  ShieldCheck,
  Settings,
};

function ServiceIcon({ name, className = "h-4 w-4" }: { name?: string; className?: string }) {
  const IconComponent = name ? IconMap[name] : null;
  if (!IconComponent) return <Settings className={className} />;
  return <IconComponent className={className} />;
}

// --- Usługi Tab ---

export function ServicesTab() {
  const services = useQuery(api.services.list, { includeInactive: true });
  const allSuppliersRaw = useQuery(api.suppliers.list, {});
  const allSuppliers = useMemo(() => allSuppliersRaw ?? [], [allSuppliersRaw]);
  const createService = useMutation(api.services.create);
  const updateService = useMutation(api.services.update);
  const toggleActive = useMutation(api.services.toggleActive);
  const toggleShowOnWebsite = useMutation(api.services.toggleShowOnWebsite);
  const removeService = useMutation(api.services.remove);
  const reorderService = useMutation(api.services.reorder);
  const assignSuppliers = useMutation(api.services.assignSuppliers);
  const seedServices = useMutation(api.services.seed);

  function extractGoogleDocId(input: string): string {
    const trimmed = input.trim();
    const match = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) return match[1];
    return trimmed;
  }

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: "",
    description: "",
    icon: "Settings",
    showOnWebsite: true,
    offerTemplateGoogleDriveId: "",
    offerTemplateName: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supplierMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of allSuppliers) m.set(s._id, s.name);
    return m;
  }, [allSuppliers]);

  useEffect(() => {
    if (services !== undefined && services.length === 0) {
      seedServices().catch(() => {});
    }
  }, [services, seedServices]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await createService({ 
        name: form.name, 
        description: form.description || undefined, 
        icon: form.icon || undefined,
        showOnWebsite: form.showOnWebsite,
        offerTemplateGoogleDriveId: extractGoogleDocId(form.offerTemplateGoogleDriveId) || undefined,
        offerTemplateName: form.offerTemplateName || undefined,
        defaultTasks: [] 
      });
      setForm({
        name: "",
        description: "",
        icon: "Settings",
        showOnWebsite: true,
        offerTemplateGoogleDriveId: "",
        offerTemplateName: "",
      });
      setShowForm(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Błąd zapisu");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(id: Id<"services">, data: {
    name?: string;
    description?: string;
    icon?: string;
    showOnWebsite?: boolean;
    offerTemplateGoogleDriveId?: string;
    offerTemplateName?: string;
    defaultTasks?: { title: string; daysToComplete?: number }[];
  }) {
    await updateService({ id, ...data });
  }

  async function handleToggle(id: Id<"services">) {
    await toggleActive({ id });
  }

  async function handleToggleWebsite(id: Id<"services">) {
    await toggleShowOnWebsite({ id });
  }

  async function handleDelete(id: Id<"services">) {
    await removeService({ id });
  }

  async function handleMoveUp(id: Id<"services">, currentSort: number) {
    if (!services) return;
    const sorted = [...services].sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = sorted.findIndex((s) => s._id === id);
    if (idx <= 0) return;
    const prev = sorted[idx - 1];
    await reorderService({ id: prev._id, sortOrder: currentSort });
    await reorderService({ id, sortOrder: prev.sortOrder });
  }

  async function handleMoveDown(id: Id<"services">, currentSort: number) {
    if (!services) return;
    const sorted = [...services].sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = sorted.findIndex((s) => s._id === id);
    if (idx === -1 || idx >= sorted.length - 1) return;
    const next = sorted[idx + 1];
    await reorderService({ id: next._id, sortOrder: currentSort });
    await reorderService({ id, sortOrder: next.sortOrder });
  }

  async function handleAssignSuppliers(id: Id<"services">, supplierIds: Id<"suppliers">[]) {
    await assignSuppliers({ serviceId: id, supplierIds });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Katalog Usług</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Lista usług, przypisanych dostawców oraz widoczności na stronie WWW.
          </p>
        </div>
        {!showForm && (
          <button
            onClick={() => setShowForm(true)}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            + Dodaj usługę
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <h3 className="mb-4 text-xs font-bold uppercase tracking-wider text-slate-500">Nowa usługa</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="col-span-2">
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Nazwa *</label>
              <input
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="np. Okna"
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Opis</label>
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="opcjonalny opis"
              />
            </div>
            <div className="col-span-4 flex items-center gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.showOnWebsite}
                  onChange={(e) => setForm((f) => ({ ...f, showOnWebsite: e.target.checked }))}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 h-4 w-4"
                />
                <span>Pokaż na stronie www (formularz wyceny)</span>
              </label>
            </div>
            <div className="col-span-4">
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Ikonka</label>
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 p-2 bg-white max-h-24 overflow-y-auto">
                {Object.keys(IconMap).map((iconName) => {
                  const isSelected = form.icon === iconName;
                  return (
                    <button
                      key={iconName}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, icon: iconName }))}
                      className={`p-1.5 rounded-lg border hover:bg-slate-50 transition-all ${isSelected ? "border-[#3DAAB3] bg-[#3DAAB3]/10 text-[#3DAAB3]" : "border-slate-100 text-slate-500"}`}
                      title={iconName}
                    >
                      <ServiceIcon name={iconName} className="h-5 w-5" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button type="submit" disabled={busy}
              className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
              Dodaj
            </button>
            <button type="button" onClick={() => { setShowForm(false); setForm({ name: "", description: "", icon: "Settings", showOnWebsite: true, offerTemplateGoogleDriveId: "", offerTemplateName: "" }); setError(null); }}
              className="rounded-lg border border-slate-300 px-5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
              Anuluj
            </button>
          </div>
        </form>
      )}

      {services === undefined ? (
        <p className="text-sm text-slate-400">Ładowanie...</p>
      ) : services.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center">
          <p className="text-sm text-slate-400">Brak usług — dodaj pierwszą usługę</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="w-8 px-2 py-3" />
                <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Usługa</th>
                <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Dostawcy</th>
                <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500 text-center">Pokaż na WWW</th>
                <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                <th className="w-32" />
              </tr>
            </thead>
            <tbody>
              {[...services]
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((svc) => (
                  <ServicesRow
                    key={svc._id}
                    service={svc}
                    supplierMap={supplierMap}
                    allSuppliers={allSuppliers}
                    onSave={handleSave}
                    onToggle={handleToggle}
                    onToggleWebsite={handleToggleWebsite}
                    onDelete={handleDelete}
                    onAssignSuppliers={handleAssignSuppliers}
                    onMoveUp={handleMoveUp}
                    onMoveDown={handleMoveDown}
                  />
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ServicesRow({
  service,
  supplierMap,
  allSuppliers,
  onSave,
  onToggle,
  onToggleWebsite,
  onDelete,
  onAssignSuppliers,
  onMoveUp,
  onMoveDown,
}: {
  service: {
    _id: Id<"services">;
    name: string;
    description?: string;
    icon?: string;
    supplierIds?: Id<"suppliers">[];
    isActive: boolean;
    showOnWebsite?: boolean;
    sortOrder: number;
    offerTemplateGoogleDriveId?: string;
    offerTemplateName?: string;
    defaultTasks?: { title: string; daysToComplete?: number }[];
  };
  supplierMap: Map<string, string>;
  allSuppliers: { _id: Id<"suppliers">; name: string }[];
  onSave: (id: Id<"services">, data: {
    name?: string;
    description?: string;
    icon?: string;
    showOnWebsite?: boolean;
    offerTemplateGoogleDriveId?: string;
    offerTemplateName?: string;
    defaultTasks?: { title: string; daysToComplete?: number }[];
  }) => Promise<void>;
  onToggle: (id: Id<"services">) => Promise<void>;
  onToggleWebsite: (id: Id<"services">) => Promise<void>;
  onDelete: (id: Id<"services">) => Promise<void>;
  onAssignSuppliers: (id: Id<"services">, supplierIds: Id<"suppliers">[]) => Promise<void>;
  onMoveUp: (id: Id<"services">, sortOrder: number) => Promise<void>;
  onMoveDown: (id: Id<"services">, sortOrder: number) => Promise<void>;
}) {
  function extractGoogleDocId(input: string): string {
    const trimmed = input.trim();
    const match = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) return match[1];
    return trimmed;
  }

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({
    name: service.name,
    description: service.description ?? "",
    icon: service.icon ?? "Settings",
    showOnWebsite: service.showOnWebsite ?? true,
    supplierIds: service.supplierIds ?? [] as Id<"suppliers">[],
    offerTemplateGoogleDriveId: service.offerTemplateGoogleDriveId ?? "",
    offerTemplateName: service.offerTemplateName ?? "",
    defaultTasks: service.defaultTasks ?? [],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave(service._id, { 
        name: draft.name, 
        description: draft.description || undefined, 
        icon: draft.icon || undefined,
        showOnWebsite: draft.showOnWebsite,
        offerTemplateGoogleDriveId: extractGoogleDocId(draft.offerTemplateGoogleDriveId) || undefined,
        offerTemplateName: draft.offerTemplateName || undefined,
        defaultTasks: draft.defaultTasks 
      });
      await onAssignSuppliers(service._id, draft.supplierIds);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Błąd zapisu");
    } finally {
      setBusy(false);
    }
  }

  function toggleSupplier(id: Id<"suppliers">) {
    setDraft((d) => ({
      ...d,
      supplierIds: d.supplierIds.includes(id)
        ? d.supplierIds.filter((s) => s !== id)
        : [...d.supplierIds, id],
    }));
  }

  const assignedNames = (service.supplierIds ?? [])
    .map((id) => supplierMap.get(id))
    .filter(Boolean) as string[];

  if (editing) {
    return (
      <tr className="bg-blue-50">
        <td className="px-4 py-3" colSpan={6}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Nazwa</label>
                <input
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Opis</label>
                <input
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  value={draft.description}
                  onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={draft.showOnWebsite}
                  onChange={(e) => setDraft((d) => ({ ...d, showOnWebsite: e.target.checked }))}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 h-4 w-4"
                />
                <span>Pokaż na stronie www (formularz wyceny)</span>
              </label>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Ikonka</label>
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 p-2 bg-white max-h-24 overflow-y-auto">
                {Object.keys(IconMap).map((iconName) => {
                  const isSelected = draft.icon === iconName;
                  return (
                    <button
                      key={iconName}
                      type="button"
                      onClick={() => setDraft(d => ({ ...d, icon: iconName }))}
                      className={`p-1.5 rounded-lg border hover:bg-slate-50 transition-all ${isSelected ? "border-[#3DAAB3] bg-[#3DAAB3]/10 text-[#3DAAB3]" : "border-slate-100 text-slate-500"}`}
                      title={iconName}
                    >
                      <ServiceIcon name={iconName} className="h-5 w-5" />
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Dostawcy</label>
              {allSuppliers.length === 0 ? (
                <p className="text-xs text-slate-400">Brak dostawców — dodaj ich w zakładce Dostawcy.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {allSuppliers.map((s) => {
                    const active = draft.supplierIds.includes(s._id);
                    return (
                      <button
                        key={s._id}
                        type="button"
                        onClick={() => toggleSupplier(s._id)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                          active
                            ? "border-slate-800 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:bg-slate-100"
                        }`}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            
            {/* Sekcja domyślnych zadań */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Domyślne zadania (przy tworzeniu zlecenia)</label>
                <button
                  type="button"
                  onClick={() => setDraft(d => ({ ...d, defaultTasks: [...d.defaultTasks, { title: "Nowe zadanie" }] }))}
                  className="rounded bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-200"
                >
                  + Dodaj zadanie
                </button>
              </div>
              
              {draft.defaultTasks.length === 0 ? (
                <p className="text-xs text-slate-400">Brak domyślnych zadań dla tej usługi.</p>
              ) : (
                <div className="space-y-2">
                  {draft.defaultTasks.map((task, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                        placeholder="Tytuł zadania (np. Zamówienie u dostawcy)"
                        value={task.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft(d => {
                            const nt = [...d.defaultTasks];
                            nt[idx] = { ...nt[idx], title: val };
                            return { ...d, defaultTasks: nt };
                          });
                        }}
                      />
                      <input
                        className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                        type="number"
                        min="0"
                        placeholder="Dni"
                        title="Dni na realizację od momentu utworzenia (puste = brak terminu)"
                        value={task.daysToComplete === undefined ? "" : task.daysToComplete}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft(d => {
                            const nt = [...d.defaultTasks];
                            nt[idx] = { ...nt[idx], daysToComplete: val === "" ? undefined : parseInt(val, 10) };
                            return { ...d, defaultTasks: nt };
                          });
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(d => {
                            const nt = [...d.defaultTasks];
                            nt.splice(idx, 1);
                            return { ...d, defaultTasks: nt };
                          });
                        }}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                        title="Usuń zadanie"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button onClick={save} disabled={busy || !draft.name}
                className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
                Zapisz
              </button>
              <button onClick={() => setEditing(false)}
                className="rounded-lg border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                Anuluj
              </button>
            </div>
          </div>
        </td>
      </tr>
    );
  }

  const isShown = service.showOnWebsite !== false;

  return (
    <tr className={`group border-b border-slate-100 hover:bg-slate-50 ${!service.isActive ? "opacity-50" : ""}`}>
      <td className="px-2 py-3">
        <div className="flex flex-col items-center gap-0.5">
          <button
            onClick={() => onMoveUp(service._id, service.sortOrder)}
            className="text-slate-300 hover:text-slate-600"
            title="Przesuń w górę"
          >
            <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
            </svg>
          </button>
          <button
            onClick={() => onMoveDown(service._id, service.sortOrder)}
            className="text-slate-300 hover:text-slate-600"
            title="Przesuń w dół"
          >
            <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
      </td>
      <td className="px-4 py-3 text-sm font-medium text-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <ServiceIcon name={service.icon} className="h-4 w-4" />
          </div>
          <div>
            <span className="font-medium">{service.name}</span>
            {service.description && <span className="ml-1.5 text-xs text-slate-400">{service.description}</span>}
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        {assignedNames.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {assignedNames.map((name) => (
              <span key={name} className="inline-flex rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                {name}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-center">
        <button
          onClick={() => onToggleWebsite(service._id)}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold border cursor-pointer transition-all ${
            isShown
              ? "bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100"
              : "bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100"
          }`}
          title="Kliknij, aby zmienić widoczność na formularzu WWW"
        >
          <span>{isShown ? "✓ Pokaż" : "✕ Ukryj"}</span>
        </button>
      </td>
      <td className="px-4 py-3">
        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${service.isActive ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>
          {service.isActive ? "Aktywna" : "Nieaktywna"}
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <div className="invisible flex justify-end gap-1 group-hover:visible">
          <button onClick={() => setEditing(true)}
            className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-200">Edytuj</button>
          <button onClick={() => onToggle(service._id)} disabled={busy}
            className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-200">
            {service.isActive ? "Dezaktywuj" : "Aktywuj"}
          </button>
          <button onClick={() => onDelete(service._id)} disabled={busy}
            className="rounded px-2 py-1 text-xs text-red-500 hover:bg-red-50">Usuń</button>
        </div>
      </td>
    </tr>
  );
}
