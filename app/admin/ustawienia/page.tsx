"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Id } from "@/convex/_generated/dataModel";
import { ITKanbanTab } from "./ITKanbanTab";
import { ConstructionsTab } from "./ConstructionsTab";
import { OfferAdditionsTab } from "./OfferAdditionsTab";
import OfferTemplatesTab from "./OfferTemplatesTab";

type Tab =
  | "google-drive"
  | "jotform"
  | "fakturownia"
  | "szablony-ofert"
  | "sms"
  | "logi"
  | "konstrukcje"
  | "dodatki"
  | "it-kanban";

const MOVED_TO_KONFIGURACJE_TABS = new Set([
  "wydatki",
  "typy-wydarzen",
  "ekipy-montazowe",
  "szablony-zadan",
  "nazwy-vat",
  "szablony",
  "dostawcy",
  "crm",
  "uslugi",
]);

const siteUrl =
  process.env.NEXT_PUBLIC_CONVEX_URL?.replace(".cloud", ".site") ?? "";

// --- Status indicator component ---

function StatusDot({ status }: { status: string | undefined }) {
  switch (status) {
    case "connected":
      return (
        <span
          className="inline-block w-3 h-3 rounded-full bg-green-500"
          title="Polaczono"
        />
      );
    case "token_expiring":
      return (
        <span
          className="inline-block w-3 h-3 rounded-full bg-yellow-500"
          title="Token wygasa"
        />
      );
    case "expired":
    case "refresh_failed":
      return (
        <span
          className="inline-block w-3 h-3 rounded-full bg-red-500"
          title="Token wygasl"
        />
      );
    case "disconnected":
      return (
        <span
          className="inline-block w-3 h-3 rounded-full bg-slate-400"
          title="Rozlaczono"
        />
      );
    case "error":
      return (
        <span className="text-red-500 font-bold text-sm" title="Blad">
          ✕
        </span>
      );
    default:
      return (
        <span
          className="inline-block w-3 h-3 rounded-full bg-slate-300"
          title="Nieznany"
        />
      );
  }
}

// --- Relative time helper ---

function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diff = timestamp - now;
  const absDiff = Math.abs(diff);

  const minutes = Math.floor(absDiff / 60000);
  const hours = Math.floor(absDiff / 3600000);

  if (diff > 0) {
    // Future
    if (hours > 0) return `za ${hours} godz. ${minutes % 60} min`;
    return `za ${minutes} min`;
  }
  // Past
  if (hours > 0) return `${hours} godz. ${minutes % 60} min temu`;
  if (minutes > 0) return `${minutes} min temu`;
  return "przed chwila";
}

function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function getDriveStatusMeta(status: string | undefined) {
  switch (status) {
    case "connected":
      return {
        label: "Polaczono",
        tone: "bg-green-50 text-green-700 border-green-200",
        hint: "Google Drive jest gotowy do tworzenia folderow i dokumentow.",
      };
    case "token_expiring":
      return {
        label: "Token wygasa",
        tone: "bg-amber-50 text-amber-700 border-amber-200",
        hint: "Token wciaz dziala, ale powinien zostac odswiezony.",
      };
    case "refreshing":
      return {
        label: "Odswiezanie tokenu",
        tone: "bg-blue-50 text-blue-700 border-blue-200",
        hint: "Trwa automatyczne odnawianie dostepu do Google Drive.",
      };
    case "expired":
      return {
        label: "Token wygasl",
        tone: "bg-amber-50 text-amber-700 border-amber-200",
        hint: "Dostep wygasl. Odswiez token lub polacz konto ponownie.",
      };
    case "refresh_failed":
      return {
        label: "Wymaga ponownego polaczenia",
        tone: "bg-red-50 text-red-700 border-red-200",
        hint: "Refresh token nie zadzialal. Najpewniej trzeba polaczyc konto od nowa.",
      };
    case "error":
      return {
        label: "Blad polaczenia",
        tone: "bg-red-50 text-red-700 border-red-200",
        hint: "Google Drive zwrocil blad. Sprawdz polaczenie i uprawnienia.",
      };
    default:
      return {
        label: "Nieznany stan",
        tone: "bg-slate-50 text-slate-700 border-slate-200",
        hint: "Stan polaczenia nie zostal jeszcze okreslony.",
      };
  }
}

// --- Google Drive Tab ---

function GoogleDriveTab() {
  const connection = useQuery(api.googleDrive.getConnectionStatus);
  const healthCheck = useAction(api.googleDrive.healthCheck);
  const listDrives = useAction(api.googleDrive.listSharedDrives);
  const listFolders = useAction(api.googleDrive.listFolders);
  const saveSharedDriveConfig = useMutation(
    api.googleDrive.saveSharedDriveConfig,
  );

  const [healthLoading, setHealthLoading] = useState(false);
  const [healthResult, setHealthResult] = useState<string | null>(null);
  const [drives, setDrives] = useState<Array<{
    id: string;
    name: string;
  }> | null>(null);
  const [drivesLoading, setDrivesLoading] = useState(false);
  const [templateFolders, setTemplateFolders] = useState<Array<{
    id: string;
    name: string;
  }> | null>(null);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [sharedDriveIdInput, setSharedDriveIdInput] = useState<string>();
  const [templateFolderIdInput, setTemplateFolderIdInput] = useState<string>();

  const config = useQuery(api.crmConfig.getConfig);
  const saveFoldersConfig = useMutation(api.crmConfig.saveGoogleDriveFoldersConfig);
  const templates = useQuery(api.documentTemplates.list);
  const updateTemplateTargetFolder = useMutation(api.documentTemplates.updateTargetFolder);

  const [oppValuation, setOppValuation] = useState("");
  const [oppReceived, setOppReceived] = useState("");
  const [oppSent, setOppSent] = useState("");
  const [oppPonzio, setOppPonzio] = useState("");

  const [orderInvoices, setOrderInvoices] = useState("");
  const [orderDocs, setOrderDocs] = useState("");
  const [orderMeasurements, setOrderMeasurements] = useState("");
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [customOppFolders, setCustomOppFolders] = useState<string[]>([]);
  const [foldersNotice, setFoldersNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [savingFolders, setSavingFolders] = useState(false);
  // document type → folder name routing (persisted in crmConfig)
  const [documentTypeRoutes, setDocumentTypeRoutes] = useState<Record<string, string>>({});

  const DOCUMENT_TYPE_OPTIONS = [
    { id: "pomiar", label: "Pomiar" },
    { id: "umowa", label: "Umowa" },
    { id: "gwarancja_alco", label: "Gwarancja ALCO" },
    { id: "odbior_inwestor", label: "Odbiór inwestorski" },
    { id: "faktura", label: "Faktura" },
    { id: "reklamacja", label: "Reklamacja" },
  ] as const;

  const templatesByFolder = useMemo(() => {
    const groups: Record<string, typeof templates> = {};
    if (!templates) return groups;

    const validFolders = new Set([
      oppValuation.trim(),
      oppReceived.trim(),
      oppSent.trim(),
      oppPonzio.trim(),
      ...customOppFolders.map((f) => f.trim()),
      orderInvoices.trim(),
      orderDocs.trim(),
      orderMeasurements.trim(),
      ...customFolders.map((f) => f.trim()),
    ]);

    for (const t of templates) {
      const tf = t.targetFolder?.trim() ?? "";
      if (tf && validFolders.has(tf)) {
        if (!groups[tf]) groups[tf] = [];
        groups[tf]!.push(t);
      } else {
        if (!groups[""]) groups[""] = [];
        groups[""]!.push(t);
      }
    }
    return groups;
  }, [templates, oppValuation, oppReceived, oppSent, oppPonzio, customOppFolders, orderInvoices, orderDocs, orderMeasurements, customFolders]);

  const renderMoveDropdown = (t: NonNullable<typeof templates>[number]) => {
    return (
      <select
        value={t.targetFolder ?? ""}
        onChange={async (e) => {
          try {
            await updateTemplateTargetFolder({
              id: t._id,
              targetFolder: e.target.value || undefined,
            });
          } catch (err) {
            console.error("Failed to move template", err);
          }
        }}
        className="ml-2 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-[10px] text-slate-500 hover:text-slate-700 hover:border-slate-300 focus:outline-none transition-all cursor-pointer font-sans"
      >
        <option value="">📁 Przenieś do...</option>
        <option value="">Główny folder klienta</option>
        <optgroup label="Szansa Sprzedaży">
          {oppValuation && <option value={oppValuation}>{oppValuation}</option>}
          {oppReceived && <option value={oppReceived}>{oppReceived}</option>}
          {oppSent && <option value={oppSent}>{oppSent}</option>}
          {oppPonzio && <option value={oppPonzio}>{oppPonzio}</option>}
          {customOppFolders.map((f) => f.trim() && <option key={f} value={f.trim()}>{f.trim()}</option>)}
        </optgroup>
        <optgroup label="Zlecenie">
          {orderInvoices && <option value={orderInvoices}>{orderInvoices}</option>}
          {orderDocs && <option value={orderDocs}>{orderDocs}</option>}
          {orderMeasurements && <option value={orderMeasurements}>{orderMeasurements}</option>}
          {customFolders.map((f) => f.trim() && <option key={f} value={f.trim()}>{f.trim()}</option>)}
        </optgroup>
      </select>
    );
  };

  const renderAssignTemplateDropdown = (folderName: string) => {
    if (!templates) return null;
    const availableTemplates = templates.filter(
      (t) => (t.targetFolder?.trim() ?? "") !== folderName.trim()
    );
    if (availableTemplates.length === 0) return null;

    return (
      <select
        value=""
        onChange={async (e) => {
          const val = e.target.value;
          if (!val) return;
          try {
            await updateTemplateTargetFolder({
              id: val as Id<"documentTemplates">,
              targetFolder: folderName || undefined,
            });
          } catch (err) {
            console.error("Failed to assign template", err);
          }
        }}
        className="ml-2 text-[9px] font-sans text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 hover:border-amber-300 rounded px-1.5 py-0.5 transition-all cursor-pointer focus:outline-none opacity-0 group-hover:opacity-100 font-medium"
      >
        <option value="">+ Przypisz szablon</option>
        {availableTemplates.map((t) => (
          <option key={t._id} value={t._id}>
            {t.name}
          </option>
        ))}
      </select>
    );
  };

  const renderUnassignButton = (t: NonNullable<typeof templates>[number]) => {
    return (
      <button
        type="button"
        onClick={async () => {
          try {
            await updateTemplateTargetFolder({
              id: t._id,
              targetFolder: undefined,
            });
          } catch (err) {
            console.error("Failed to unassign template", err);
          }
        }}
        className="ml-1 text-red-500 hover:text-red-700 p-0.5 rounded transition-all focus:outline-none"
        title="Usuń powiązanie z folderem"
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    );
  };

  // Renders dropdown to assign a document type to a folder (only for Order folders)
  const renderAssignDocTypeDropdown = (folderName: string) => {
    const alreadyAssigned = DOCUMENT_TYPE_OPTIONS.filter(
      (dt) => documentTypeRoutes[dt.id]?.trim() === folderName.trim()
    );
    const available = DOCUMENT_TYPE_OPTIONS.filter(
      (dt) => documentTypeRoutes[dt.id]?.trim() !== folderName.trim()
    );
    if (available.length === 0) return null;
    return (
      <select
        value=""
        onChange={(e) => {
          const dtId = e.target.value;
          if (!dtId) return;
          setDocumentTypeRoutes((prev) => ({ ...prev, [dtId]: folderName }));
        }}
        className="ml-2 text-[9px] font-sans text-violet-700 hover:text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 hover:border-violet-300 rounded px-1.5 py-0.5 transition-all cursor-pointer focus:outline-none opacity-0 group-hover:opacity-100 font-medium"
      >
        <option value="">+ Przypisz typ</option>
        {available.map((dt) => (
          <option key={dt.id} value={dt.id}>{dt.label}</option>
        ))}
      </select>
    );
    void alreadyAssigned; // used below in renderDocTypeChips
  };

  // Renders chips for document types already routed to this folder
  const renderDocTypeChips = (folderName: string) => {
    const assigned = DOCUMENT_TYPE_OPTIONS.filter(
      (dt) => documentTypeRoutes[dt.id]?.trim() === folderName.trim()
    );
    if (assigned.length === 0) return null;
    return (
      <span className="flex items-center gap-1 flex-wrap">
        {assigned.map((dt) => (
          <span
            key={dt.id}
            className="inline-flex items-center gap-0.5 text-[9px] font-medium bg-violet-100 text-violet-700 border border-violet-200 rounded px-1.5 py-0.5"
          >
            {dt.label}
            <button
              type="button"
              onClick={() =>
                setDocumentTypeRoutes((prev) => {
                  const next = { ...prev };
                  delete next[dt.id];
                  return next;
                })
              }
              className="ml-0.5 text-violet-400 hover:text-red-500 transition-colors focus:outline-none"
              title={`Odpiń typ ${dt.label}`}
            >
              ×
            </button>
          </span>
        ))}
      </span>
    );
  };

  const handleAddCustomFolder = () => {
    setCustomFolders((prev) => [...prev, "Nowy folder"]);
  };

  const handleUpdateCustomFolder = (index: number, name: string) => {
    setCustomFolders((prev) =>
      prev.map((f, i) => (i === index ? name : f))
    );
  };

  const handleDeleteCustomFolder = (index: number) => {
    setCustomFolders((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddCustomOppFolder = () => {
    setCustomOppFolders((prev) => [...prev, "Nowy folder"]);
  };

  const handleUpdateCustomOppFolder = (index: number, name: string) => {
    setCustomOppFolders((prev) =>
      prev.map((f, i) => (i === index ? name : f))
    );
  };

  const handleDeleteCustomOppFolder = (index: number) => {
    setCustomOppFolders((prev) => prev.filter((_, i) => i !== index));
  };

  useEffect(() => {
    if (config) {
      const folders = config.googleDriveFolders ?? {
        opportunity: {
          valuationFiles: "Pliki do wyceny od klienta - rzuty i przysłane",
          offersReceived: "Koszta - oferty od dostawców",
          offersSent: "Oferty - wysłane do Klienta",
          ponzioFiles: "Ponzio - pliki",
          customSubfolders: [],
        },
        order: {
          invoices: "Faktury - sprzedażowe, kosztowe, potwierdzenia, zamówienia",
          documents: "Dokumenty - gwarancje, protokoły, umowy",
          measurements: "Pomiary - ustalenia",
          customSubfolders: [
            "Zdjęcia budowy",
            "Rysunki konstrukcji do zamówienia"
          ]
        },
      };

      const oppFolders = folders.opportunity ?? {
        valuationFiles: "Pliki do wyceny od klienta - rzuty i przysłane",
        offersReceived: "Koszta - oferty od dostawców",
        offersSent: "Oferty - wysłane do Klienta",
        ponzioFiles: "Ponzio - pliki",
        customSubfolders: [],
      };

      const orderFolders = folders.order ?? {
        invoices: "Faktury - sprzedażowe, kosztowe, potwierdzenia, zamówienia",
        documents: "Dokumenty - gwarancje, protokoły, umowy",
        measurements: "Pomiary - ustalenia",
        customSubfolders: [
          "Zdjęcia budowy",
          "Rysunki konstrukcji do zamówienia"
        ]
      };

      const legacyCustomFolders = (config?.googleDriveFolders as Record<string, unknown> | undefined)?.customSubfolders as string[] | undefined;

      setOppValuation(oppFolders.valuationFiles);
      setOppReceived(oppFolders.offersReceived);
      setOppSent(oppFolders.offersSent);
      setOppPonzio(oppFolders.ponzioFiles);
      setCustomOppFolders(oppFolders.customSubfolders ?? []);

      setOrderInvoices(orderFolders.invoices);
      setOrderDocs(orderFolders.documents);
      setOrderMeasurements(orderFolders.measurements);
      setCustomFolders(orderFolders.customSubfolders ?? legacyCustomFolders ?? []);
      setDocumentTypeRoutes((orderFolders as Record<string, unknown>).documentTypeRoutes as Record<string, string> ?? {});
    }
  }, [config]);

  const handleSaveFolders = async () => {
    setSavingFolders(true);
    setFoldersNotice(null);
    try {
      await saveFoldersConfig({
        googleDriveFolders: {
          opportunity: {
            valuationFiles: oppValuation.trim() || "Pliki do wyceny od klienta - rzuty i przysłane",
            offersReceived: oppReceived.trim() || "Koszta - oferty od dostawców",
            offersSent: oppSent.trim() || "Oferty - wysłane do Klienta",
            ponzioFiles: oppPonzio.trim() || "Ponzio - pliki",
            customSubfolders: customOppFolders.map((f) => f.trim()).filter((f) => f.length > 0),
          },
          order: {
            invoices: orderInvoices.trim() || "Faktury - sprzedażowe, kosztowe, potwierdzenia, zamówienia",
            documents: orderDocs.trim() || "Dokumenty - gwarancje, protokoły, umowy",
            measurements: orderMeasurements.trim() || "Pomiary - ustalenia",
            customSubfolders: customFolders.map((f) => f.trim()).filter((f) => f.length > 0),
            documentTypeRoutes: Object.keys(documentTypeRoutes).length > 0 ? documentTypeRoutes : undefined,
          },
        },
      });
      setFoldersNotice({ type: "success", text: "Konfiguracja folderów została zapisana!" });
    } catch (e) {
      setFoldersNotice({ type: "error", text: e instanceof Error ? e.message : "Błąd zapisu" });
    } finally {
      setSavingFolders(false);
    }
  };

  const effectiveSharedDriveId =
    sharedDriveIdInput ?? connection?.sharedDriveId ?? "";
  const effectiveTemplateFolderId =
    templateFolderIdInput ?? connection?.templatesFolderId ?? "";

  const selectedDriveName = useMemo(
    () => drives?.find((drive) => drive.id === effectiveSharedDriveId)?.name,
    [drives, effectiveSharedDriveId],
  );

  const selectedTemplateFolderName = useMemo(
    () =>
      templateFolders?.find((folder) => folder.id === effectiveTemplateFolderId)
        ?.name,
    [templateFolders, effectiveTemplateFolderId],
  );

  const handleHealthCheck = useCallback(async () => {
    setHealthLoading(true);
    setHealthResult(null);
    setNotice(null);
    try {
      const result = await healthCheck();
      setHealthResult(
        result.status === "connected"
          ? "Polaczenie dziala poprawnie"
          : (result.error ?? `Status polaczenia: ${result.status}`),
      );
    } catch (error: unknown) {
      setHealthResult(`Blad: ${getErrorMessage(error, "Nieznany blad")}`);
    } finally {
      setHealthLoading(false);
    }
  }, [healthCheck]);

  const handleLoadDrives = useCallback(async () => {
    setDrivesLoading(true);
    setNotice(null);
    try {
      const result = await listDrives();
      setDrives(Array.isArray(result) ? result : []);
    } catch (error: unknown) {
      setNotice({
        type: "error",
        text: `Blad ladowania dyskow: ${getErrorMessage(error, "Nieznany blad")}`,
      });
    } finally {
      setDrivesLoading(false);
    }
  }, [listDrives]);

  const handleLoadTemplateFolders = useCallback(async () => {
    if (!connection?.sharedDriveId) return;

    setFoldersLoading(true);
    setNotice(null);
    try {
      const result = await listFolders({ driveId: connection.sharedDriveId });
      setTemplateFolders(Array.isArray(result) ? result : []);
    } catch (error: unknown) {
      setNotice({
        type: "error",
        text: `Blad folderow: ${getErrorMessage(error, "Nieznany blad")}`,
      });
    } finally {
      setFoldersLoading(false);
    }
  }, [connection?.sharedDriveId, listFolders]);

  const handleSaveSharedDrive = useCallback(async () => {
    if (!effectiveSharedDriveId.trim()) return;
    setNotice(null);
    try {
      await saveSharedDriveConfig({
        sharedDriveId: effectiveSharedDriveId.trim(),
      });
      setSharedDriveIdInput(undefined);
      setNotice({ type: "success", text: "Dysk wspoldzielony zapisany." });
    } catch (error: unknown) {
      setNotice({
        type: "error",
        text: `Blad zapisu dysku: ${getErrorMessage(error, "Nieznany blad")}`,
      });
    }
  }, [effectiveSharedDriveId, saveSharedDriveConfig]);

  const handleSaveTemplatesFolder = useCallback(async () => {
    if (!effectiveTemplateFolderId.trim()) return;
    setNotice(null);
    try {
      await saveSharedDriveConfig({
        templatesFolderId: effectiveTemplateFolderId.trim(),
      });
      setTemplateFolderIdInput(undefined);
      setNotice({ type: "success", text: "Folder szablonow zapisany." });
    } catch (error: unknown) {
      setNotice({
        type: "error",
        text: `Blad zapisu folderu: ${getErrorMessage(error, "Nieznany blad")}`,
      });
    }
  }, [effectiveTemplateFolderId, saveSharedDriveConfig]);

  // Loading state
  if (connection === undefined) {
    return (
      <div className="bg-white rounded-lg border border-slate-200 p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-slate-200 rounded w-1/3" />
          <div className="h-4 bg-slate-200 rounded w-1/2" />
          <div className="h-10 bg-slate-200 rounded w-48" />
        </div>
      </div>
    );
  }

  // Not connected state
  if (!connection || connection.connectionStatus === "disconnected") {
    return (
      <div className="bg-white rounded-lg border border-slate-200 p-8">
        <div className="text-center max-w-md mx-auto">
          <h3 className="text-base font-semibold text-slate-900 mb-2">
            Google Drive nie jest połączony
          </h3>
          <p className="text-sm text-slate-500">
            Połącz konto Google Drive w menu konta (prawy górny róg), aby skonfigurować Dysk współdzielony i folder szablonów.
          </p>
        </div>
      </div>
    );
  }

  // Connected state
  return (
    <div className="space-y-4">
      {notice && (
        <div
          className={`rounded-lg border p-4 text-sm ${
            notice.type === "success"
              ? "border-green-200 bg-green-50 text-green-700"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Folder browser */}
      <div className="bg-white rounded-lg border border-slate-200 p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Konfiguracja folderow
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              Wybierz dysk wspoldzielony dla klientow i folder, z ktorego
              aplikacja ma pobierac szablony.
            </p>
          </div>
        </div>

        {/* Folder klientów */}
        <div className="mb-6 rounded-lg border border-slate-200 p-4">
          <label className="block text-sm text-slate-500 mb-1">
            Dysk wspoldzielony klientow
          </label>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-mono text-slate-600">
              {effectiveSharedDriveId || "Brak ID dysku"}
            </span>
            {selectedDriveName && (
              <span className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                {selectedDriveName}
              </span>
            )}
            <button
              type="button"
              onClick={handleLoadDrives}
              disabled={drivesLoading}
              className="text-xs text-blue-600 hover:text-blue-700 font-medium disabled:opacity-50"
            >
              {drivesLoading ? "Ladowanie dyskow..." : "Pobierz dyski"}
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={effectiveSharedDriveId}
              onChange={(e) => setSharedDriveIdInput(e.target.value)}
              placeholder="ID dysku lub folderu glównego klientow"
              className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={handleSaveSharedDrive}
              disabled={!effectiveSharedDriveId.trim()}
              className="rounded-md bg-slate-900 px-3 py-2 text-sm text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Zapisz
            </button>
          </div>
          {drives && drives.length > 0 && (
            <select
              className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={effectiveSharedDriveId}
              onChange={(e) => {
                setSharedDriveIdInput(e.target.value);
              }}
            >
              <option value="">Wybierz dysk...</option>
              {drives.map((d: { id: string; name: string }) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          {drives && drives.length === 0 && (
            <p className="mt-2 text-xs text-slate-400">
              Nie znaleziono dyskow wspoldzielonych. Mozesz zapisac ID recznie.
            </p>
          )}
        </div>

        {/* Folder szablonów */}
        <div className="rounded-lg border border-slate-200 p-4">
          <label className="block text-sm text-slate-500 mb-1">
            Folder szablonow dokumentow
          </label>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-mono text-slate-600">
              {effectiveTemplateFolderId || "Brak ID folderu"}
            </span>
            {selectedTemplateFolderName && (
              <span className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                {selectedTemplateFolderName}
              </span>
            )}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              placeholder="ID folderu szablonow"
              value={effectiveTemplateFolderId}
              onChange={(e) => setTemplateFolderIdInput(e.target.value)}
              className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={handleSaveTemplatesFolder}
              disabled={!effectiveTemplateFolderId.trim()}
              className="rounded-md bg-slate-900 px-3 py-2 text-sm text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Zapisz
            </button>
            {connection.sharedDriveId && (
              <button
                type="button"
                onClick={handleLoadTemplateFolders}
                disabled={foldersLoading}
                className="px-3 py-2 text-sm border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 disabled:opacity-50"
              >
                {foldersLoading ? "Ladowanie..." : "Przegladaj foldery"}
              </button>
            )}
          </div>
          {templateFolders && templateFolders.length > 0 && (
            <select
              className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={effectiveTemplateFolderId}
              onChange={(e) => {
                setTemplateFolderIdInput(e.target.value);
              }}
            >
              <option value="">Wybierz folder szablonow...</option>
              {templateFolders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          )}
          <p className="text-xs text-slate-400 mt-1">
            Po zapisaniu tego folderu aplikacja pobiera z niego pliki szablonow
            dokumentow.
          </p>
        </div>
      </div>

      {/* Folder structure configuration */}
      <div className="bg-white rounded-lg border border-slate-200 p-6">
        <div className="mb-4">
          <h4 className="text-sm font-semibold text-slate-900">
            Zarządzanie strukturą folderów na Google Drive
          </h4>
          <p className="mt-1 text-xs text-slate-500">
            Poniżej znajduje się interaktywne drzewo folderów. Kliknij bezpośrednio na nazwę folderu w drzewie, aby zmienić jego nazwę.
          </p>
        </div>

        {foldersNotice && (
          <div
            className={`mb-4 rounded-lg border p-4 text-sm ${
              foldersNotice.type === "success"
                ? "border-green-200 bg-green-50 text-green-700"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {foldersNotice.text}
          </div>
        )}

        <div className="space-y-6">
          <div className="font-mono text-xs text-slate-600 space-y-2 bg-slate-50 border border-slate-200 rounded-lg p-5">
            {/* Root: Client folder */}
            <div className="flex items-center gap-1.5 text-slate-800 font-medium">
              <svg className="w-5 h-5 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
              </svg>
              <span className="font-sans font-semibold">Jan Kowalski (Warszawa, ul. Złota)</span>
              <span className="text-[10px] text-slate-400 font-normal italic font-sans ml-1">(Główny folder klienta)</span>
            </div>

            {/* Opportunity Branch */}
            <div className="pl-4 border-l border-slate-300">
              <div className="flex items-center gap-1.5 text-slate-700 mt-2 mb-1 group">
                <span className="text-slate-400">├──</span>
                <svg className="w-4.5 h-4.5 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                </svg>
                <span className="font-sans font-medium text-slate-800">2026-07-15_Złota_Wycena</span>
                <span className="text-[10px] text-blue-500 font-normal font-sans ml-1">[SZANSA SPRZEDAŻY]</span>
                <button
                  type="button"
                  onClick={handleAddCustomOppFolder}
                  className="ml-2 text-[10px] font-sans text-blue-600 hover:text-blue-700 flex items-center gap-0.5 font-medium bg-blue-50 hover:bg-blue-100 px-1.5 py-0.5 rounded transition-all opacity-0 group-hover:opacity-100"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                  </svg>
                  Dodaj podfolder
                </button>
              </div>

              {/* Opportunity Children */}
              <div className="pl-6 border-l border-slate-300 ml-4 space-y-1">
                {/* Valuation Files */}
                <div>
                  <div className="flex items-center gap-1.5 group">
                    <span className="text-slate-400">├──</span>
                    <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                    </svg>
                    <input
                      type="text"
                      value={oppValuation}
                      onChange={(e) => setOppValuation(e.target.value)}
                      className="font-sans text-xs text-slate-600 bg-transparent border border-transparent hover:border-slate-300 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none px-2 py-0.5 rounded transition-all w-80 font-medium"
                      placeholder="Folder wyceny..."
                    />
                    <span className="text-[9px] text-blue-500 font-sans font-medium bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded flex items-center gap-0.5 whitespace-nowrap ml-2">
                      <svg className="w-2.5 h-2.5 text-blue-400" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                      </svg>
                      kopiowany do zlecenia
                    </span>
                    {renderAssignTemplateDropdown(oppValuation)}
                    <span className="text-[9px] text-slate-400 opacity-0 group-hover:opacity-100 font-sans transition-opacity ml-1">(kliknij aby edytować)</span>
                  </div>
                  {/* Templates inside Valuation Files */}
                  {templatesByFolder[oppValuation.trim()]?.map((t) => (
                    <div key={t._id} className="flex items-center gap-1.5 py-0.5 pl-6 border-l border-slate-300 ml-4">
                      <span className="text-slate-400">├──</span>
                      <svg className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                      </svg>
                      <span className="font-sans text-slate-500 font-medium">{t.name}</span>
                      {renderMoveDropdown(t)}
                      {renderUnassignButton(t)}
                    </div>
                  ))}
                </div>

                {/* Offers Received */}
                <div>
                  <div className="flex items-center gap-1.5 group">
                    <span className="text-slate-400">├──</span>
                    <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                    </svg>
                    <input
                      type="text"
                      value={oppReceived}
                      onChange={(e) => setOppReceived(e.target.value)}
                      className="font-sans text-xs text-slate-600 bg-transparent border border-transparent hover:border-slate-300 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none px-2 py-0.5 rounded transition-all w-80 font-medium"
                      placeholder="Folder kosztów..."
                    />
                    <span className="text-[9px] text-blue-500 font-sans font-medium bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded flex items-center gap-0.5 whitespace-nowrap ml-2">
                      <svg className="w-2.5 h-2.5 text-blue-400" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                      </svg>
                      kopiowany do zlecenia
                    </span>
                    {renderAssignTemplateDropdown(oppReceived)}
                    <span className="text-[9px] text-slate-400 opacity-0 group-hover:opacity-100 font-sans transition-opacity ml-1">(kliknij aby edytować)</span>
                  </div>
                  {/* Templates inside Offers Received */}
                  {templatesByFolder[oppReceived.trim()]?.map((t) => (
                    <div key={t._id} className="flex items-center gap-1.5 py-0.5 pl-6 border-l border-slate-300 ml-4">
                      <span className="text-slate-400">├──</span>
                      <svg className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                      </svg>
                      <span className="font-sans text-slate-500 font-medium">{t.name}</span>
                      {renderMoveDropdown(t)}
                      {renderUnassignButton(t)}
                    </div>
                  ))}
                </div>

                {/* Offers Sent */}
                <div>
                  <div className="flex items-center gap-1.5 group">
                    <span className="text-slate-400">├──</span>
                    <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                    </svg>
                    <input
                      type="text"
                      value={oppSent}
                      onChange={(e) => setOppSent(e.target.value)}
                      className="font-sans text-xs text-slate-600 bg-transparent border border-transparent hover:border-slate-300 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none px-2 py-0.5 rounded transition-all w-80 font-medium"
                      placeholder="Folder ofert..."
                    />
                    <span className="text-[9px] text-blue-500 font-sans font-medium bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded flex items-center gap-0.5 whitespace-nowrap ml-2">
                      <svg className="w-2.5 h-2.5 text-blue-400" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                      </svg>
                      kopiowany do zlecenia
                    </span>
                    {renderAssignTemplateDropdown(oppSent)}
                    <span className="text-[9px] text-slate-400 opacity-0 group-hover:opacity-100 font-sans transition-opacity ml-1">(kliknij aby edytować)</span>
                  </div>
                  {/* Templates inside Offers Sent */}
                  {templatesByFolder[oppSent.trim()]?.map((t) => (
                    <div key={t._id} className="flex items-center gap-1.5 py-0.5 pl-6 border-l border-slate-300 ml-4">
                      <span className="text-slate-400">├──</span>
                      <svg className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                      </svg>
                      <span className="font-sans text-slate-500 font-medium">{t.name}</span>
                      {renderMoveDropdown(t)}
                      {renderUnassignButton(t)}
                    </div>
                  ))}
                </div>

                {/* Ponzio Files */}
                <div>
                  <div className="flex items-center gap-1.5 group">
                    <span className="text-slate-400">{customOppFolders.length === 0 ? "└──" : "├──"}</span>
                    <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                    </svg>
                    <input
                      type="text"
                      value={oppPonzio}
                      onChange={(e) => setOppPonzio(e.target.value)}
                      className="font-sans text-xs text-slate-600 bg-transparent border border-transparent hover:border-slate-300 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none px-2 py-0.5 rounded transition-all w-80 font-medium"
                      placeholder="Folder Ponzio..."
                    />
                    <span className="text-[9px] text-blue-500 font-sans font-medium bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded flex items-center gap-0.5 whitespace-nowrap ml-2">
                      <svg className="w-2.5 h-2.5 text-blue-400" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                      </svg>
                      kopiowany do zlecenia
                    </span>
                    {renderAssignTemplateDropdown(oppPonzio)}
                    <span className="text-[9px] text-slate-400 opacity-0 group-hover:opacity-100 font-sans transition-opacity ml-1">(kliknij aby edytować)</span>
                  </div>
                  {/* Templates inside Ponzio Files */}
                  {templatesByFolder[oppPonzio.trim()]?.map((t) => (
                    <div key={t._id} className="flex items-center gap-1.5 py-0.5 pl-6 border-l border-slate-300 ml-4">
                      <span className="text-slate-400">├──</span>
                      <svg className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                      </svg>
                      <span className="font-sans text-slate-500 font-medium">{t.name}</span>
                      {renderMoveDropdown(t)}
                      {renderUnassignButton(t)}
                    </div>
                  ))}
                </div>

                {/* Custom Opportunity Subfolders list */}
                {customOppFolders.map((cf, idx) => {
                  const isLast = idx === customOppFolders.length - 1;
                  const folderNameTrimmed = cf.trim();
                  return (
                    <div key={idx}>
                      <div className="flex items-center gap-1.5 group">
                        <span className="text-slate-400">{isLast ? "└──" : "├──"}</span>
                        <svg className="w-4.5 h-4.5 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                        </svg>
                        <input
                          type="text"
                          value={cf}
                          onChange={(e) => handleUpdateCustomOppFolder(idx, e.target.value)}
                          className="font-sans text-xs bg-transparent border border-transparent hover:border-slate-300 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none px-2 py-0.5 rounded transition-all w-80 font-medium text-blue-600 focus:text-slate-800"
                          placeholder="Nazwa podfolderu..."
                          autoFocus={cf === "Nowy folder"}
                        />
                        <span className="text-[9px] text-blue-500 font-sans font-medium bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded flex items-center gap-0.5 whitespace-nowrap ml-2">
                          <svg className="w-2.5 h-2.5 text-blue-400" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                          </svg>
                          kopiowany do zlecenia
                        </span>
                        {renderAssignTemplateDropdown(cf)}
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomOppFolder(idx)}
                          className="text-red-500 hover:text-red-700 opacity-0 group-hover:opacity-100 p-0.5 rounded transition-opacity ml-1"
                          title="Usuń folder"
                        >
                          <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24">
                            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                          </svg>
                        </button>
                      </div>
                      {/* Templates inside Custom Opp Folder */}
                      {folderNameTrimmed && templatesByFolder[folderNameTrimmed]?.map((t) => (
                        <div key={t._id} className="flex items-center gap-1.5 py-0.5 pl-6 border-l border-slate-300 ml-4">
                          <span className="text-slate-400">├──</span>
                          <svg className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                          </svg>
                          <span className="font-sans text-slate-500 font-medium">{t.name}</span>
                          {renderMoveDropdown(t)}
                          {renderUnassignButton(t)}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Order Branch */}
            <div className="pl-4 border-l border-slate-300">
              <div className="flex items-center gap-1.5 text-slate-700 mt-2 mb-1 group">
                <span className="text-slate-400">└──</span>
                <svg className="w-4.5 h-4.5 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                </svg>
                <span className="font-sans font-medium text-slate-800">2026-07-15_Złota</span>
                <span className="text-[10px] text-green-600 font-normal font-sans ml-1">[ZLECENIE]</span>
                <button
                  type="button"
                  onClick={handleAddCustomFolder}
                  className="ml-2 text-[10px] font-sans text-blue-600 hover:text-blue-700 flex items-center gap-0.5 font-medium bg-blue-50 hover:bg-blue-100 px-1.5 py-0.5 rounded transition-all opacity-0 group-hover:opacity-100"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                  </svg>
                  Dodaj podfolder
                </button>
              </div>

              {/* Order Children */}
              <div className="pl-6 ml-4 space-y-1">
                {/* Invoices */}
                <div>
                  <div className="flex items-center gap-1.5 group">
                    <span className="text-slate-400">├──</span>
                    <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                    </svg>
                    <input
                      type="text"
                      value={orderInvoices}
                      onChange={(e) => setOrderInvoices(e.target.value)}
                      className="font-sans text-xs text-slate-600 bg-transparent border border-transparent hover:border-slate-300 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none px-2 py-0.5 rounded transition-all w-80 font-medium"
                      placeholder="Folder faktur..."
                    />
                    {renderAssignTemplateDropdown(orderInvoices)}
                    {renderAssignDocTypeDropdown(orderInvoices)}
                    <span className="text-[9px] text-slate-400 opacity-0 group-hover:opacity-100 font-sans transition-opacity ml-1">(kliknij aby edytować)</span>
                  </div>
                  {renderDocTypeChips(orderInvoices)}
                  {/* Templates inside Invoices */}
                  {templatesByFolder[orderInvoices.trim()]?.map((t) => (
                    <div key={t._id} className="flex items-center gap-1.5 py-0.5 pl-6 border-l border-slate-300 ml-4">
                      <span className="text-slate-400">├──</span>
                      <svg className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                      </svg>
                      <span className="font-sans text-slate-500 font-medium">{t.name}</span>
                      {renderMoveDropdown(t)}
                      {renderUnassignButton(t)}
                    </div>
                  ))}
                </div>

                {/* Documents */}
                <div>
                  <div className="flex items-center gap-1.5 group">
                    <span className="text-slate-400">├──</span>
                    <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                    </svg>
                    <input
                      type="text"
                      value={orderDocs}
                      onChange={(e) => setOrderDocs(e.target.value)}
                      className="font-sans text-xs text-slate-600 bg-transparent border border-transparent hover:border-slate-300 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none px-2 py-0.5 rounded transition-all w-80 font-medium"
                      placeholder="Folder dokumentów..."
                    />
                    {renderAssignTemplateDropdown(orderDocs)}
                    {renderAssignDocTypeDropdown(orderDocs)}
                    <span className="text-[9px] text-slate-400 opacity-0 group-hover:opacity-100 font-sans transition-opacity ml-1">(kliknij aby edytować)</span>
                  </div>
                  {renderDocTypeChips(orderDocs)}
                  {/* Templates inside Documents */}
                  {templatesByFolder[orderDocs.trim()]?.map((t) => (
                    <div key={t._id} className="flex items-center gap-1.5 py-0.5 pl-6 border-l border-slate-300 ml-4">
                      <span className="text-slate-400">├──</span>
                      <svg className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                      </svg>
                      <span className="font-sans text-slate-500 font-medium">{t.name}</span>
                      {renderMoveDropdown(t)}
                      {renderUnassignButton(t)}
                    </div>
                  ))}
                </div>

                {/* Measurements */}
                <div>
                  <div className="flex items-center gap-1.5 group">
                    <span className="text-slate-400">{customFolders.length === 0 ? "└──" : "├──"}</span>
                    <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                    </svg>
                    <input
                      type="text"
                      value={orderMeasurements}
                      onChange={(e) => setOrderMeasurements(e.target.value)}
                      className="font-sans text-xs text-slate-600 bg-transparent border border-transparent hover:border-slate-300 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none px-2 py-0.5 rounded transition-all w-80 font-medium"
                      placeholder="Folder pomiarów..."
                    />
                    {renderAssignTemplateDropdown(orderMeasurements)}
                    {renderAssignDocTypeDropdown(orderMeasurements)}
                    <span className="text-[9px] text-slate-400 opacity-0 group-hover:opacity-100 font-sans transition-opacity ml-1">(kliknij aby edytować)</span>
                  </div>
                  {renderDocTypeChips(orderMeasurements)}
                  {/* Templates inside Measurements */}
                  {templatesByFolder[orderMeasurements.trim()]?.map((t) => (
                    <div key={t._id} className="flex items-center gap-1.5 py-0.5 pl-6 border-l border-slate-300 ml-4">
                      <span className="text-slate-400">├──</span>
                      <svg className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                      </svg>
                      <span className="font-sans text-slate-500 font-medium">{t.name}</span>
                      {renderMoveDropdown(t)}
                      {renderUnassignButton(t)}
                    </div>
                  ))}
                </div>

                {/* Custom Subfolders list */}
                {customFolders.map((cf, idx) => {
                  const isLast = idx === customFolders.length - 1;
                  const folderNameTrimmed = cf.trim();
                  return (
                    <div key={idx}>
                      <div className="flex items-center gap-1.5 group">
                        <span className="text-slate-400">{isLast ? "└──" : "├──"}</span>
                        <svg className="w-4.5 h-4.5 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                        </svg>
                        <input
                          type="text"
                          value={cf}
                          onChange={(e) => handleUpdateCustomFolder(idx, e.target.value)}
                          className="font-sans text-xs bg-transparent border border-transparent hover:border-slate-300 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none px-2 py-0.5 rounded transition-all w-80 font-medium text-blue-600 focus:text-slate-800"
                          placeholder="Nazwa podfolderu..."
                          autoFocus={cf === "Nowy folder"}
                        />
                        {renderAssignTemplateDropdown(cf)}
                        {renderAssignDocTypeDropdown(cf)}
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomFolder(idx)}
                          className="text-red-500 hover:text-red-700 opacity-0 group-hover:opacity-100 p-0.5 rounded transition-opacity"
                          title="Usuń folder"
                        >
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                          </svg>
                        </button>
                      </div>
                      {/* Doc type chips and templates inside Custom Order Folder */}
                      {folderNameTrimmed && renderDocTypeChips(folderNameTrimmed)}
                      {folderNameTrimmed && templatesByFolder[folderNameTrimmed]?.map((t) => (
                        <div key={t._id} className="flex items-center gap-1.5 py-0.5 pl-6 border-l border-slate-300 ml-4">
                          <span className="text-slate-400">├──</span>
                          <svg className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                          </svg>
                          <span className="font-sans text-slate-500 font-medium">{t.name}</span>
                          {renderMoveDropdown(t)}
                          {renderUnassignButton(t)}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end mt-4">
          <button
            type="button"
            onClick={handleSaveFolders}
            disabled={savingFolders || config === undefined}
            className="rounded-md bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors shadow-sm"
          >
            {savingFolders ? "Zapisywanie..." : "Zapisz strukturę folderów"}
          </button>
        </div>
      </div>

      {/* Health check */}
      <div className="bg-white rounded-lg border border-slate-200 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Diagnostyka
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Sprawdz czy polaczenie z Google Drive dziala poprawnie.
            </p>
          </div>
          <button
            onClick={handleHealthCheck}
            disabled={healthLoading}
            className="inline-flex items-center gap-2 bg-slate-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            {healthLoading ? (
              <>
                <svg
                  className="animate-spin h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                  />
                </svg>
                Sprawdzanie...
              </>
            ) : (
              "Testuj polaczenie"
            )}
          </button>
        </div>
        {healthResult && (
          <div
            className={`mt-4 p-3 rounded-md text-sm ${
              healthResult.startsWith("Blad")
                ? "bg-red-50 text-red-700 border border-red-200"
                : "bg-green-50 text-green-700 border border-green-200"
            }`}
          >
            {healthResult}
          </div>
        )}
      </div>
    </div>
  );
}

// --- Jotform Tab ---

function JotformTab() {
  const webhookUrl = `${siteUrl}/api/webhooks/jotform`;
  const jotformConfig = useQuery(api.jotformAdmin.getConfig);
  const saveConfig = useMutation(api.jotformAdmin.saveConfig);
  const registerWebhook = useAction(api.jotformAdmin.registerWebhook);
  const unregisterWebhook = useAction(api.jotformAdmin.unregisterWebhook);
  const checkStatus = useAction(api.jotformAdmin.checkWebhookStatus);
  const testConn = useAction(api.jotformAdmin.testConnection);
  const encryptApiKey = useAction(api.jotformAdmin.encryptApiKey);

  const [apiKey, setApiKey] = useState("");
  const [formId, setFormId] = useState("");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [connUser, setConnUser] = useState<string | null>(null);
  const hasSavedApiKey = jotformConfig?.hasApiKey ?? false;
  const effectiveApiKey = apiKey || (hasSavedApiKey ? "********" : "");
  const effectiveFormId = formId || jotformConfig?.formId || "";

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = webhookUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [webhookUrl]);

  const handleTestConnection = async () => {
    if (!apiKey.trim()) return;
    setLoading(true);
    setMessage(null);
    try {
      const result = await testConn({ apiKey: apiKey.trim() });
      if (result.success) {
        setConnUser(result.username ?? null);
        setMessage({
          type: "success",
          text: `Połączono jako: ${result.username ?? "OK"}`,
        });
      } else {
        setMessage({ type: "error", text: result.error ?? "Błąd połączenia" });
      }
    } catch (error: unknown) {
      setMessage({
        type: "error",
        text: getErrorMessage(error, "Błąd połączenia"),
      });
    }
    setLoading(false);
  };

  const handleSave = async () => {
    const nextFormId = effectiveFormId.trim();
    if (!nextFormId || (!apiKey.trim() && !hasSavedApiKey)) return;
    setLoading(true);
    try {
      const encryptedApiKey = apiKey.trim()
        ? await encryptApiKey({ apiKey: apiKey.trim() })
        : undefined;
      await saveConfig({ encryptedApiKey, formId: nextFormId });
      setMessage({ type: "success", text: "Konfiguracja zapisana" });
      if (apiKey.trim()) {
        setApiKey("");
      }
      if (formId) {
        setFormId(nextFormId);
      }
    } catch (error: unknown) {
      setMessage({
        type: "error",
        text: getErrorMessage(error, "Błąd zapisu"),
      });
    }
    setLoading(false);
  };

  const handleRegister = async () => {
    const nextFormId = effectiveFormId.trim();
    if (!nextFormId || (!apiKey.trim() && !hasSavedApiKey)) return;
    setLoading(true);
    setMessage(null);
    try {
      const encryptedApiKey = apiKey.trim()
        ? await encryptApiKey({ apiKey: apiKey.trim() })
        : undefined;
      await saveConfig({ encryptedApiKey, formId: nextFormId });
      // Zarejestruj webhook (klucz API czytany z bazy)
      const result = await registerWebhook({
        formId: nextFormId,
        webhookUrl,
      });
      if (result.success) {
        setMessage({
          type: "success",
          text: "Webhook zarejestrowany w Jotform!",
        });
        if (apiKey.trim()) {
          setApiKey("");
        }
        if (formId) {
          setFormId(nextFormId);
        }
      } else {
        setMessage({
          type: "error",
          text: result.error ?? "Nie udało się zarejestrować",
        });
      }
    } catch (error: unknown) {
      setMessage({
        type: "error",
        text: getErrorMessage(error, "Błąd rejestracji webhooka"),
      });
    }
    setLoading(false);
  };

  const handleUnregister = async () => {
    const nextFormId = effectiveFormId.trim();
    if (!nextFormId) return;
    setLoading(true);
    setMessage(null);
    try {
      const result = await unregisterWebhook({
        formId: nextFormId,
        webhookUrl,
      });
      if (result.success) {
        setMessage({ type: "success", text: "Webhook wyrejestrowany" });
      } else {
        setMessage({ type: "error", text: result.error ?? "Błąd" });
      }
    } catch (error: unknown) {
      setMessage({ type: "error", text: getErrorMessage(error, "Błąd") });
    }
    setLoading(false);
  };

  const handleCheckStatus = async () => {
    const nextFormId = effectiveFormId.trim();
    if (!nextFormId) return;
    setLoading(true);
    setMessage(null);
    try {
      const result = await checkStatus({
        formId: nextFormId,
        webhookUrl,
      });
      if (result.error) {
        setMessage({ type: "error", text: result.error });
      } else {
        setMessage({
          type: result.registered ? "success" : "error",
          text: result.registered
            ? "Webhook jest aktywny w Jotform"
            : "Webhook nie jest zarejestrowany w Jotform",
        });
      }
    } catch (error: unknown) {
      setMessage({ type: "error", text: getErrorMessage(error, "Błąd") });
    }
    setLoading(false);
  };

  return (
    <div className="space-y-6">
      {/* Webhook URL */}
      <div className="bg-white rounded-lg border border-slate-200 p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-1">
          Webhook URL
        </h3>
        <p className="text-sm text-slate-500 mb-4">
          Ten URL odbiera dane z formularza Jotform.
        </p>
        <div className="flex items-stretch gap-2">
          <input
            type="text"
            readOnly
            value={webhookUrl}
            className="flex-1 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-mono text-slate-700 select-all focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 bg-slate-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-slate-800 transition-colors shrink-0"
          >
            {copied ? "Skopiowano" : "Kopiuj"}
          </button>
        </div>
      </div>

      {/* Automatyczna rejestracja */}
      <div className="bg-white rounded-lg border border-slate-200 p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-1">
          Automatyczna rejestracja webhooka
        </h3>
        <p className="text-sm text-slate-500 mb-4">
          Podaj klucz API Jotform i ID formularza, aby automatycznie
          zarejestrować webhook.
        </p>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Jotform API Key
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={effectiveApiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Wklej API key z Jotform → Settings → API"
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                onClick={handleTestConnection}
                disabled={loading || !apiKey.trim()}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                Testuj
              </button>
            </div>
            {connUser && (
              <p className="mt-1 text-xs text-green-600">
                Połączono jako: {connUser}
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              ID formularza
            </label>
            <input
              type="text"
              value={effectiveFormId}
              onChange={(e) => setFormId(e.target.value)}
              placeholder="np. 260517926002047"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-slate-400">
              ID formularza &quot;Formularz bezpłatnej wyceny&quot; z PRD:
              260517926002047
            </p>
          </div>

          {/* Status */}
          {jotformConfig && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 p-3 rounded-md bg-slate-50 border border-slate-200">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${jotformConfig.hasApiKey ? "bg-green-500" : "bg-gray-400"}`}
                />
                <span className="text-sm text-slate-700">
                  {jotformConfig.hasApiKey
                    ? "Klucz API zapisany"
                    : "Klucz API nie skonfigurowany"}
                </span>
              </div>
              <div className="flex items-center gap-2 p-3 rounded-md bg-slate-50 border border-slate-200">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${jotformConfig.webhookRegistered ? "bg-green-500" : "bg-gray-400"}`}
                />
                <span className="text-sm text-slate-700">
                  {jotformConfig.webhookRegistered
                    ? "Webhook zarejestrowany"
                    : "Webhook nie zarejestrowany"}
                </span>
              </div>
            </div>
          )}

          {/* Message */}
          {message && (
            <div
              className={`p-3 rounded-md text-sm ${
                message.type === "success"
                  ? "bg-green-50 text-green-800 border border-green-200"
                  : "bg-red-50 text-red-800 border border-red-200"
              }`}
            >
              {message.text}
            </div>
          )}

          {/* Buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleSave}
              disabled={loading || !apiKey.trim() || !formId.trim()}
              className="px-4 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              Zapisz konfigurację
            </button>
            <button
              onClick={handleRegister}
              disabled={loading || !apiKey.trim() || !formId.trim()}
              className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors font-medium"
            >
              {loading ? "Rejestruję..." : "Zarejestruj webhook"}
            </button>
            <button
              onClick={handleCheckStatus}
              disabled={loading || !formId.trim()}
              className="px-4 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              Sprawdź status
            </button>
            {jotformConfig?.webhookRegistered && (
              <button
                onClick={handleUnregister}
                disabled={loading}
                className="px-4 py-2 text-sm text-red-600 border border-red-300 rounded-md hover:bg-red-50 disabled:opacity-50 transition-colors"
              >
                Wyrejestruj
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="p-3 bg-amber-50 border border-amber-200 rounded-md">
        <p className="text-xs text-amber-800">
          <strong>Uwaga:</strong> API key Jotform znajdziesz w: Jotform →
          Settings → API. Uprawnienia: wymagany dostęp do formularzy (Full
          Access lub Form Access).
        </p>
      </div>
    </div>
  );
}

// --- Fakturownia Tab ---

function FakturowniaTab() {
  const config = useQuery(api.fakturownia.getConfig);
  const saveConfig = useMutation(api.fakturownia.saveConfig);
  const encryptToken = useAction(api.fakturownia.encryptApiToken);
  const testConnection = useAction(api.fakturownia.testConnection);

  const [subdomain, setSubdomain] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasSavedToken = config?.hasApiToken ?? false;

  useEffect(() => {
    if (config && !initialized) {
      setSubdomain(config.subdomain ?? "");
      setInitialized(true);
    }
  }, [config, initialized]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setSaving(true);
    try {
      const sub = subdomain.trim().toLowerCase().replace(/\.fakturownia\.pl$/i, "");
      if (!sub) {
        throw new Error("Podaj subdomenę (np. moja-firma)");
      }
      let encrypted: string | undefined;
      const trimmedToken = apiToken.trim();
      if (trimmedToken) {
        encrypted = await encryptToken({ apiToken: trimmedToken });
      }
      await saveConfig({
        subdomain: sub,
        encryptedApiToken: encrypted,
      });
      setApiToken("");
      setMessage("Zapisano ustawienia Fakturowni.");
    } catch (err) {
      setError(getErrorMessage(err, "Błąd zapisu"));
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setMessage(null);
    setError(null);
    setTesting(true);
    try {
      const res = await testConnection({
        apiToken: apiToken.trim() || undefined,
      });
      if (res.ok) setMessage("Połączenie z API Fakturowni działa.");
      else setError(res.error ?? "Błąd testu");
    } catch (err) {
      setError(getErrorMessage(err, "Błąd testu"));
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-xl">
      <p className="text-sm text-slate-600">
        Integracja wysyła wycenę jako{" "}
        <strong>zamówienie</strong> (typ dokumentu &quot;estimate&quot; w API Fakturowni).
      </p>

      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Subdomena Fakturowni
          </label>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            placeholder="np. moja-firma (bez .fakturownia.pl)"
            value={subdomain}
            onChange={(e) => setSubdomain(e.target.value)}
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Token API
          </label>
          <input
            type="password"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            placeholder={hasSavedToken ? "•••• zapisany — wpisz nowy, aby zmienić" : "Z ustawień konta → Integracja"}
            value={apiToken}
            onChange={(e) => setApiToken(e.target.value)}
            autoComplete="off"
          />
          {config?.usingEnvToken && (
            <p className="mt-1 text-xs text-amber-700">
              Używany jest token ze zmiennej środowiskowej FAKTUROWNIA_API_TOKEN.
            </p>
          )}
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {message && <p className="text-sm text-emerald-700">{message}</p>}

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? "Zapisywanie…" : "Zapisz"}
          </button>
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {testing ? "Test…" : "Test połączenia"}
          </button>
        </div>
      </form>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        <p className="mb-2">
          Token: Ustawienia konta Fakturownia → Ustawienia → Integracja → kod autoryzacji API.
        </p>
        <p>
          Opcjonalnie na serwerze Convex:{" "}
          <code className="rounded bg-white px-1">FAKTUROWNIA_API_TOKEN</code>,{" "}
          <code className="rounded bg-white px-1">FAKTUROWNIA_SUBDOMAIN</code>.
        </p>
      </div>
    </div>
  );
}


// --- SMS Tab ---

type SmsRecipient = { name: string; phone: string };

function SmsTab() {
  const config = useQuery(api.sms.getConfig);
  const saveConfig = useMutation(api.sms.saveConfig);

  const [phone, setPhone] = useState("");
  const [sender, setSender] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [newRecipientName, setNewRecipientName] = useState("");
  const [newRecipientPhone, setNewRecipientPhone] = useState("");

  const effectivePhone = phone || config?.internalPhone || "";
  const effectiveSender = sender || config?.senderName || "Grupa ADK";
  const currentRecipients: SmsRecipient[] = config?.recipients ?? [];

  const saveWithRecipients = async (recipients: SmsRecipient[]) => {
    const phoneVal = effectivePhone.trim();
    const senderVal = effectiveSender.trim();
    if (!phoneVal || !senderVal) return;
    setSaving(true);
    setMessage(null);
    try {
      await saveConfig({ internalPhone: phoneVal, senderName: senderVal, recipients });
      setMessage({ type: "success", text: "Konfiguracja SMS zapisana." });
    } catch (error: unknown) {
      setMessage({ type: "error", text: getErrorMessage(error, "Błąd zapisu") });
    }
    setSaving(false);
  };

  const handleSave = async () => {
    setPhone("");
    setSender("");
    await saveWithRecipients(currentRecipients);
  };

  const handleAddRecipient = async () => {
    const name = newRecipientName.trim();
    const recipientPhone = newRecipientPhone.trim();
    if (!name || !recipientPhone) return;
    const updated = [...currentRecipients, { name, phone: recipientPhone }];
    await saveWithRecipients(updated);
    setNewRecipientName("");
    setNewRecipientPhone("");
  };

  const handleRemoveRecipient = async (index: number) => {
    const updated = currentRecipients.filter((_, i) => i !== index);
    await saveWithRecipients(updated);
  };

  if (config === undefined) {
    return <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-slate-200 p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-1">
          Konfiguracja SMS API
        </h3>
        <p className="text-sm text-slate-500 mb-6">
          Ustawienia wysyłki wiadomości SMS przez SMSAPI.pl. Token API
          konfigurowany jest jako zmienna środowiskowa{" "}
          <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">
            SMSAPI_TOKEN
          </code>{" "}
          w Convex Dashboard.
        </p>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Numer telefonu odbiorcy (wewnętrzny)
            </label>
            <input
              type="tel"
              value={effectivePhone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="np. 48515453090"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-slate-400">
              Używany przez przycisk &quot;Wyślij adres&quot; w karcie klienta. Podaj numer
              z prefiksem kraju bez znaku &quot;+&quot;, np.{" "}
              <code className="font-mono">48515453090</code>.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Nazwa nadawcy
            </label>
            <input
              type="text"
              value={effectiveSender}
              onChange={(e) => setSender(e.target.value)}
              placeholder="Grupa ADK"
              maxLength={11}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-slate-400">
              Nazwa wyświetlana jako nadawca SMS. Maksymalnie 11 znaków
              (ograniczenie operatora). Wymaga aktywacji w panelu SMSAPI.pl.
            </p>
          </div>

          {message && (
            <div
              className={`p-3 rounded-md text-sm ${
                message.type === "success"
                  ? "bg-green-50 text-green-800 border border-green-200"
                  : "bg-red-50 text-red-800 border border-red-200"
              }`}
            >
              {message.text}
            </div>
          )}

          <div className="pt-1">
            <button
              onClick={handleSave}
              disabled={saving || !effectivePhone.trim() || !effectiveSender.trim()}
              className="inline-flex items-center gap-2 bg-blue-600 text-white px-6 py-2.5 rounded-md text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {saving ? "Zapisywanie..." : "Zapisz konfigurację"}
            </button>
          </div>
        </div>
      </div>

      {/* Lista adresatów */}
      <div className="bg-white rounded-lg border border-slate-200 p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-1">
          Lista adresatów SMS
        </h3>
        <p className="text-sm text-slate-500 mb-5">
          Osoby, które można wybrać przy wysyłce adresu inwestycji ze zlecenia.
        </p>

        <div className="space-y-2 mb-5">
          {currentRecipients.length === 0 ? (
            <p className="text-sm text-slate-400 italic">Brak zapisanych adresatów.</p>
          ) : (
            currentRecipients.map((r, i) => (
              <div key={i} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2.5 bg-slate-50">
                <div className="min-w-0">
                  <span className="text-sm font-medium text-slate-800">{r.name}</span>
                  <span className="ml-2 font-mono text-xs text-slate-500">{r.phone}</span>
                </div>
                <button
                  onClick={() => void handleRemoveRecipient(i)}
                  disabled={saving}
                  className="ml-3 flex-shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 transition-colors disabled:opacity-40"
                  title="Usuń adresata"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))
          )}
        </div>

        <div className="border-t border-slate-100 pt-4">
          <p className="text-xs font-medium text-slate-600 mb-3">Dodaj nowego adresata</p>
          <div className="flex gap-2 flex-wrap">
            <input
              type="text"
              value={newRecipientName}
              onChange={(e) => setNewRecipientName(e.target.value)}
              placeholder="Imię i nazwisko"
              className="flex-1 min-w-[140px] rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="tel"
              value={newRecipientPhone}
              onChange={(e) => setNewRecipientPhone(e.target.value)}
              placeholder="np. 48515453090"
              className="flex-1 min-w-[140px] rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={(e) => { if (e.key === "Enter") void handleAddRecipient(); }}
            />
            <button
              onClick={() => void handleAddRecipient()}
              disabled={saving || !newRecipientName.trim() || !newRecipientPhone.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 text-white px-4 py-2 text-sm font-medium hover:bg-slate-700 transition-colors disabled:opacity-40"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              Dodaj
            </button>
          </div>
        </div>
      </div>

      <div className="p-3 bg-amber-50 border border-amber-200 rounded-md">
        <p className="text-xs text-amber-800">
          <strong>Uwaga:</strong> Token SMSAPI ustaw jako zmienną środowiskową{" "}
          <code className="font-mono">SMSAPI_TOKEN</code> w Convex Dashboard →
          Settings → Environment Variables. Aby używać nazwy nadawcy innej niż
          numer telefonu, aktywuj ją wcześniej w panelu SMSAPI.pl (Ustawienia →
          Pola nadawcy).
        </p>
      </div>
    </div>
  );
}

// --- Ogolne Tab ---

function OgolneTab() {
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-6">
      <p className="text-sm text-slate-500">
        Ustawienia ogolne pojawia sie tutaj.
      </p>
    </div>
  );
}

// --- Logi Tab ---

function LogiTab() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Logi systemowe</h2>
        <p className="mt-1 text-sm text-slate-500">
          Logi z akcji Convex (tworzenie folderów, błędy) zapisywane w czasie rzeczywistym.
        </p>
      </div>
      <Link
        href="/admin/logi"
        className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
      >
        Otwórz logi →
      </Link>
    </div>
  );
}

// --- Tabs config ---

const TABS: Array<{ key: Tab; label: string }> = [
  { key: "google-drive", label: "Google Drive" },
  { key: "jotform", label: "Jotform" },
  { key: "fakturownia", label: "Fakturownia" },
  { key: "sms", label: "SMS" },
  { key: "szablony-ofert", label: "Szablony ofert" },
  { key: "konstrukcje", label: "Baza konstrukcji CAD" },
  { key: "dodatki", label: "Katalog dodatków" },
  { key: "logi", label: "Logi" },
  { key: "it-kanban", label: "IT Kanban" },
];

// --- Main Page ---

export default function UstawieniaPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam && TABS.some((t) => t.key === tabParam)) return tabParam as Tab;
    }
    return "google-drive";
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    if (tabParam && MOVED_TO_KONFIGURACJE_TABS.has(tabParam)) {
      router.replace(`/admin/konfiguracje?tab=${encodeURIComponent(tabParam)}`);
    }
  }, [router]);

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam && MOVED_TO_KONFIGURACJE_TABS.has(tabParam)) {
        router.replace(`/admin/konfiguracje?tab=${encodeURIComponent(tabParam)}`);
        return;
      }
      if (tabParam && TABS.some((t) => t.key === tabParam)) {
        setActiveTab(tabParam as Tab);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [router]);

  const handleSelectTab = (key: Tab) => {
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
        <h1 className="text-2xl font-bold text-slate-900">Ustawienia</h1>
        <p className="text-slate-500 mt-1">Konfiguracja systemu.</p>
      </div>

      {/* Tab navigation */}
      <div className="border-b border-slate-200 mb-6">
        <nav className="flex gap-6 overflow-x-auto" aria-label="Zakladki ustawien">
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
      {activeTab === "google-drive" && <GoogleDriveTab />}
      {activeTab === "jotform" && <JotformTab />}
      {activeTab === "fakturownia" && <FakturowniaTab />}
      {activeTab === "sms" && <SmsTab />}
      {activeTab === "szablony-ofert" && <OfferTemplatesTab />}
      {activeTab === "konstrukcje" && <ConstructionsTab />}
      {activeTab === "dodatki" && <OfferAdditionsTab />}
      {activeTab === "logi" && <LogiTab />}
      {activeTab === "it-kanban" && <ITKanbanTab />}

      {/* ── TEST SENTRY — odkomentuj żeby sprawdzić czy błędy docierają do Sentry ──
      <div className="mt-8 p-4 border border-dashed border-red-300 rounded-lg">
        <p className="text-xs text-red-400 mb-2 font-mono">// Sentry test — usuń po weryfikacji</p>
        <button
          onClick={() => { throw new Error("Sentry test error — ADK CRM frontend"); }}
          className="rounded bg-red-500 px-3 py-1.5 text-sm text-white hover:bg-red-600"
        >
          Rzuć testowy błąd (frontend)
        </button>
      </div>
      ── */}
    </div>
  );
}
