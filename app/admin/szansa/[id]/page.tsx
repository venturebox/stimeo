"use client";

import { use, useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import InlineEdit from "@/app/admin/klient/[id]/InlineEdit";
import AddressSearch, { type AddressData } from "@/components/AddressSearch";
import { useStatusLabel } from "@/components/StatusLabelsContext";
import {
  Archive,
  ArchiveRestore,
  Trash2,
  Send,
  MapPin,
  Building2,
  Layers,
  ArrowRight,
  Plus,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from "lucide-react";
import DriveFolderButton from "@/components/DriveFolderButton";
import OpportunityAttachmentsSection from "./OpportunityAttachmentsSection";
import OpportunityNotesFeed from "./OpportunityNotesFeed";

const FIELD_LABEL: React.CSSProperties = {
  fontSize: 10.5,
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: 0.5,
  color: "var(--text-mute)",
  margin: 0,
  marginBottom: 4,
};

const OFFER_STATUS_CONFIG: Record<
  string,
  { label: string; border: string; bg: string; text: string }
> = {
  draft: { label: "Robocza", border: "#94a3b8", bg: "#f1f5f9", text: "#475569" },
  sent: { label: "Wysłana", border: "#0284c7", bg: "#e0f2fe", text: "#0369a1" },
  accepted: { label: "Zaakceptowana", border: "#16a34a", bg: "#dcfce7", text: "#15803d" },
  rejected: { label: "Odrzucona", border: "#dc2626", bg: "#fee2e2", text: "#b91c1c" },
};

// Ikona usługi dopasowana do nazwy — jak w widoku zlecenia
function ServiceIcon({ name, size = 15 }: { name: string; size?: number }) {
  const n = name.toLowerCase();
  let path: string;
  if (n.includes("okn")) {
    path = "M4 4h16v16H4zM12 4v16M4 12h16";
  } else if (n.includes("drzw")) {
    path = "M6 21V4a1 1 0 011-1h8a1 1 0 011 1v17M5 21h14M13.5 12h.01";
  } else if (n.includes("bram")) {
    path = "M4 21V6a2 2 0 012-2h12a2 2 0 012 2v15M4 21h16M4 9.5h16M4 13.5h16M4 17.5h16";
  } else if (n.includes("taras") || n.includes("zabud")) {
    path = "M3 21h18M5 21V10l7-5 7 5v11M9.5 21v-5h5v5";
  } else if (n.includes("alumin") || n.includes("konstr")) {
    path = "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z";
  } else if (n.includes("ogrodz")) {
    path = "M3 13h18M3 17h18M6 21V7l1.5-2L9 7v14M15 21V7l1.5-2L18 7v14";
  } else if (
    n.includes("słoneczn") || n.includes("sloneczn") ||
    n.includes("rolet") || n.includes("przeciw")
  ) {
    path = "M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4M12 8a4 4 0 100 8 4 4 0 000-8z";
  } else {
    path = "M9.6 3.6 3.6 9.6a2 2 0 0 0 0 2.8l8 8a2 2 0 0 0 2.8 0l6-6a2 2 0 0 0 0-2.8l-8-8A2 2 0 0 0 11 3H5a2 2 0 0 0-2 2v6M7.5 7.5h.01";
  }
  return (
    <svg
      width={size}
      height={size}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

export default function OpportunityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const opportunityId = id as Id<"pendingJotformSubmissions">;
  const router = useRouter();
  const opp = useQuery(api.salesOpportunities.getSalesOpportunity, { opportunityId });
  const updateField = useMutation(api.salesOpportunities.updateOpportunity);
  const updateStage = useMutation(api.salesOpportunities.updateOpportunityStage);
  const archive = useMutation(api.salesOpportunities.archiveOpportunity);
  const unarchive = useMutation(api.salesOpportunities.unarchiveOpportunity);
  const deleteOpp = useMutation(api.salesOpportunities.deleteSalesOpportunity);
  const convert = useMutation(api.salesOpportunities.convertToOrder);
  const retryFolder = useMutation(api.salesOpportunities.retryCreateFolderAndUploadFiles);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [converting, setConverting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAssignDropdown, setShowAssignDropdown] = useState(false);
  const [editingServices, setEditingServices] = useState(false);
  const [draftServices, setDraftServices] = useState<string[]>([]);
  const [sameAddress, setSameAddress] = useState<boolean>(false);
  const [editingLeadSource, setEditingLeadSource] = useState(false);
  const [draftLeadSource, setDraftLeadSource] = useState("");

  useEffect(() => {
    if (opp?.leadSource !== undefined) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraftLeadSource(opp.leadSource ?? "");
    }
  }, [opp?.leadSource]);

  const handleSaveLeadSource = async () => {
    try {
      const val = draftLeadSource.trim();
      await updateField({
        opportunityId,
        leadSource: val ? val : null,
      });
      setEditingLeadSource(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Błąd zapisu źródła leada";
      setError(msg);
    }
  };

  const assignDropdownRef = useRef<HTMLDivElement>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);

  const me = useQuery(api.users.me);
  const isAdmin = me?.role === "admin";
  const assignOpportunity = useMutation(api.salesOpportunities.assignOpportunity);
  const createOfferForOpportunity = useMutation(api.offers.createOfferForOpportunity);
  const [creatingOffer, setCreatingOffer] = useState(false);
  const [isOffersExpanded, setIsOffersExpanded] = useState(false);

  const assignableUsers = useQuery(api.users.listAllActive) ?? [];
  const servicesList = useQuery(api.services.list, {}) ?? [];
  const linkedOffers = useQuery(api.offers.listByOpportunity, {
    opportunityId: opportunityId as Id<"pendingJotformSubmissions">,
  }) ?? [];

  const handleCreateNewOffer = async () => {
    if (creatingOffer) return;
    setCreatingOffer(true);
    try {
      const newId = await createOfferForOpportunity({
        opportunityId: opportunityId as Id<"pendingJotformSubmissions">,
      });
      router.push(`/admin/oferta?offerId=${newId}`);
    } catch (err) {
      console.error("Błąd tworzenia oferty:", err);
    } finally {
      setCreatingOffer(false);
    }
  };

  // Synchronizacja checkboxa "Taki sam jak klienta" gdy dane opp się załadują
  useEffect(() => {
    if (opp) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSameAddress(
        (opp.investmentStreet ?? "") === (opp.street ?? "") &&
        (opp.investmentBuildingNumber ?? "") === (opp.buildingNumber ?? "") &&
        (opp.investmentPostalCode ?? "") === (opp.postalCode ?? "") &&
        (opp.investmentCity ?? "") === (opp.city ?? "") &&
        !!(opp.street || opp.city)
      );
    }
  }, [opp, opp?.street, opp?.buildingNumber, opp?.postalCode, opp?.city, opp?.investmentStreet, opp?.investmentBuildingNumber, opp?.investmentPostalCode, opp?.investmentCity]);

  useEffect(() => {
    const el = commentRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [opp?.comment]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (assignDropdownRef.current && !assignDropdownRef.current.contains(e.target as Node)) {
        setShowAssignDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);



  const stage = opp?.stage ?? "lead";
  const stageLabel = useStatusLabel(stage);

  if (opp === undefined) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 256 }}>
        <span className="mute" style={{ fontSize: 13 }}>Ładowanie…</span>
      </div>
    );
  }

  if (opp === null) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 256, gap: 16 }}>
        <span className="mute" style={{ fontSize: 13 }}>Szansa sprzedaży nie znaleziona.</span>
        <Link href="/admin/panel?tab=opportunities" style={{ fontSize: 13, color: "var(--accent)" }}>Wróć do panelu</Link>
      </div>
    );
  }



  const save = (field: string, value: string | string[] | number | null | undefined) => {
    updateField({ opportunityId, [field]: value }).catch((err) => {
      setError(err instanceof Error ? err.message : "Wystąpił błąd");
      setTimeout(() => setError(null), 3000);
    });
  };


  async function handleStageChange(next: "lead" | "inquiry") {
    if (stage === next) return;
    try {
      await updateStage({ opportunityId, stage: next });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Błąd zmiany etapu");
    }
  }

  async function handleConvert() {
    setError(null);
    setConverting(true);
    try {
      const { clientId, orderId } = await convert({ opportunityId });
      router.push(`/admin/klient/${clientId}/zlecenie/${orderId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się utworzyć zlecenia");
      setConverting(false);
    }
  }

  async function handleArchive() {
    try {
      if (opp?.archived) {
        await unarchive({ opportunityId });
      } else {
        await archive({ opportunityId });
      }
      router.push("/admin/panel?tab=opportunities");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Błąd archiwizacji");
    }
  }

  async function handleDelete() {
    try {
      await deleteOpp({ opportunityId });
      router.push("/admin/panel?tab=opportunities");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Błąd usuwania");
    }
  }

  async function handleRetryFolder() {
    setError(null);
    setRetrying(true);
    try {
      await retryFolder({ opportunityId });
      await new Promise((resolve) => setTimeout(resolve, 2000));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Błąd tworzenia folderu");
      setRetrying(false);
    }
  }

  const selectedServices = opp.services ?? [];

  const mainStreetPart = [opp.street, [opp.buildingNumber, opp.apartmentNumber].filter(Boolean).join("/")].filter(Boolean).join(" ");
  const mainCityPart = [opp.postalCode, opp.city].filter(Boolean).join(" ");
  const mainAddressStr = [mainStreetPart, mainCityPart].filter(Boolean).join(", ");

  const investStreetPart = [opp.investmentStreet, [opp.investmentBuildingNumber, opp.investmentApartmentNumber].filter(Boolean).join("/")].filter(Boolean).join(" ");
  const investCityPart = [opp.investmentPostalCode, opp.investmentCity].filter(Boolean).join(" ");
  const investmentAddressStr = [investStreetPart, investCityPart].filter(Boolean).join(", ");

  const mainMapsUrl = mainAddressStr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mainAddressStr)}` : null;
  const investmentMapsUrl = investmentAddressStr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(investmentAddressStr)}` : null;



  function handleAddress(a: AddressData) {
    const patch: Record<string, string> = {};
    if (a.street) patch.street = a.street;
    if (a.buildingNumber) patch.buildingNumber = a.buildingNumber;
    if (a.postalCode) patch.postalCode = a.postalCode;
    if (a.city) patch.city = a.city;
    if (Object.keys(patch).length > 0) {
      void updateField({ opportunityId, ...patch });
      // Jezeli "taki sam" to aktualizuj rowniez adres inwestycji
      if (sameAddress) {
        const investPatch: Record<string, string> = {};
        if (a.street) investPatch.investmentStreet = a.street;
        if (a.buildingNumber) investPatch.investmentBuildingNumber = a.buildingNumber;
        if (a.postalCode) investPatch.investmentPostalCode = a.postalCode;
        if (a.city) investPatch.investmentCity = a.city;
        void updateField({ opportunityId, ...investPatch });
      }
    }
  }

  function handleInvestmentAddress(a: AddressData) {
    const patch: Record<string, string> = {};
    if (a.street) patch.investmentStreet = a.street;
    if (a.buildingNumber) patch.investmentBuildingNumber = a.buildingNumber;
    if (a.postalCode) patch.investmentPostalCode = a.postalCode;
    if (a.city) patch.investmentCity = a.city;
    if (Object.keys(patch).length > 0) {
      void updateField({ opportunityId, ...patch });
    }
  }

  function handleSameAddressToggle(checked: boolean) {
    setSameAddress(checked);
    if (checked && opp) {
      // Skopiuj adres klienta do adresu inwestycji
      void updateField({
        opportunityId,
        investmentStreet: opp.street,
        investmentBuildingNumber: opp.buildingNumber,
        investmentApartmentNumber: opp.apartmentNumber,
        investmentPostalCode: opp.postalCode,
        investmentCity: opp.city,
      });
    }
  }

  // Rating finansowy (jak w zleceniu)
  const profit = opp.profit;
  const workDays = opp.workDays;
  const dailyProfit = (profit !== undefined && workDays && workDays > 0) ? Math.round(profit / workDays) : null;
  let rating: number | null = null;
  if (dailyProfit !== null) {
    if (dailyProfit >= 5000) rating = 5;
    else if (dailyProfit >= 4000) rating = 4;
    else if (dailyProfit >= 3000) rating = 3;
    else if (dailyProfit >= 2000) rating = 2;
    else if (dailyProfit >= 1000) rating = 1;
    else rating = 0;
  }
  const C = 251.327;
  const pct = (rating ?? 0) / 5;
  const filledDash = C * pct;
  const strokeDasharray = `${filledDash} ${C - filledDash}`;
  const ratingColors: Record<number, string> = {
    5: "#10b981",
    4: "#84cc16",
    3: "#3b82f6",
    2: "#f97316",
    1: "#ef4444",
    0: "#94a3b8",
  };
  const ringColor = rating !== null ? (ratingColors[rating] ?? "#3b82f6") : "#cbd5e1";

  function startEditServices() {
    setDraftServices(selectedServices);
    setEditingServices(true);
  }
  function toggleDraftService(name: string) {
    setDraftServices((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]
    );
  }
  function saveServices() {
    save("services", draftServices.length > 0 ? draftServices : undefined);
    setEditingServices(false);
  }
  function cancelEditServices() {
    setEditingServices(false);
    setDraftServices([]);
  }

  // Assignees
  const assigneesArray = Array.from(new Set([
    ...(opp.assignedUserId ? [opp.assignedUserId] : []),
    ...(opp.assignedUserIds || [])
  ]));
  const assignedUsers = assigneesArray.map(uid => assignableUsers.find((u) => u._id === uid)).filter(Boolean);
  const assignedName = assignedUsers.length === 0
    ? null
    : assignedUsers.length === 1
    ? (assignedUsers[0]!.displayName ?? assignedUsers[0]!.login ?? "")
    : `${assignedUsers.length} osoby`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {opp.processed && (
        <div style={{
          backgroundColor: "#fef3c7",
          border: "1px solid #f59e0b",
          borderRadius: 12,
          padding: "12px 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, fontWeight: 600, color: "#92400e" }}>
            <span style={{ fontSize: 18 }}>ℹ️</span>
            <span>Ta szansa została już przekonwertowana do zlecenia. Możesz nadal przeglądać jej dane i historię.</span>
          </div>
          {opp.convertedOrder ? (
            <Link
              href={`/admin/klient/${opp.convertedOrder.clientId}/zlecenie/${opp.convertedOrder._id}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 14px",
                borderRadius: 8,
                backgroundColor: "#0284c7",
                color: "#ffffff",
                fontWeight: 600,
                fontSize: 13,
                textDecoration: "none",
                boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
              }}
            >
              Przejdź do Zlecenia ({opp.convertedOrder.name ?? "Zlecenie"}) &rarr;
            </Link>
          ) : opp.clientId ? (
            <Link
              href={`/admin/klient/${opp.clientId}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 14px",
                borderRadius: 8,
                backgroundColor: "#0284c7",
                color: "#ffffff",
                fontWeight: 600,
                fontSize: 13,
                textDecoration: "none",
                boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
              }}
            >
              Przejdź do Klienta &rarr;
            </Link>
          ) : null}
        </div>
      )}
      {/* ── Header panel ── */}
      <div className="panel" style={{ overflow: "visible" }}>
        {/* Breadcrumb + actions */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "10px 16px",
            background: "#4abbc3",
            borderBottom: "1px solid rgba(11, 18, 32, 0.15)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#000000" }}>
            <Link
              href="/admin/panel?tab=opportunities"
              style={{ color: "#000000", fontWeight: 600, textDecoration: "none" }}
              onMouseEnter={(e) => { e.currentTarget.style.textDecoration = "underline"; }}
              onMouseLeave={(e) => { e.currentTarget.style.textDecoration = "none"; }}
            >
              Zlecenia
            </Link>
            <span style={{ color: "#000000", opacity: 0.7, fontWeight: 700 }}>›</span>
            <span style={{ color: "#000000", fontWeight: 500 }}>Szansa sprzedaży</span>
            {opp.submissionId && (
              <>
                <span style={{ color: "#000000", opacity: 0.7, fontWeight: 700 }}>›</span>
                <span style={{ color: "#000000", fontWeight: 600 }}>#{opp.submissionId}</span>
              </>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {/* Przypisana osoba */}
            <div ref={assignDropdownRef} style={{ position: "relative" }}>
              <button
                onClick={() => setShowAssignDropdown((v) => !v)}
                className="btn"
                style={{
                  fontSize: 11,
                  padding: "4px 10px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  ...(assignedUsers.length === 1 && assignedUsers[0]!.color
                    ? { borderColor: assignedUsers[0]!.color + "80", color: assignedUsers[0]!.color }
                    : {}),
                }}
                title={assignedName ? `Przypisany: ${assignedName}` : "Przypisz osobę"}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                </svg>
                {assignedName ?? "+ Przypisz"}
              </button>
              {showAssignDropdown && (
                <div
                  style={{
                    position: "absolute",
                    top: "calc(100% + 4px)",
                    right: 0,
                    minWidth: 180,
                    background: "var(--panel)",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
                    zIndex: 500,
                    overflow: "hidden",
                  }}
                >
                  {assignableUsers.map((u) => (
                    <button
                      key={u._id}
                      onClick={() => {
                        if (assigneesArray.includes(u._id)) {
                          void assignOpportunity({ opportunityId, assignedUserIds: assigneesArray.filter(uid => uid !== u._id) });
                        } else {
                          void assignOpportunity({ opportunityId, assignedUserIds: [...assigneesArray, u._id] });
                        }
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        width: "100%",
                        textAlign: "left",
                        padding: "6px 12px",
                        fontSize: 12,
                        background: assigneesArray.includes(u._id) ? "var(--panel-2)" : "transparent",
                        border: "none",
                        borderBottom: "1px solid var(--line)",
                        cursor: "pointer",
                        color: "var(--text)",
                        fontFamily: "inherit",
                        fontWeight: assigneesArray.includes(u._id) ? 600 : 400,
                      }}
                    >
                      {u.color && (
                        <span style={{ width: 8, height: 8, borderRadius: "50%", background: u.color, flexShrink: 0 }} />
                      )}
                      <span style={{ flex: 1 }}>{u.displayName ?? u.login}</span>
                      {assigneesArray.includes(u._id) && (
                        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} style={{ color: "#2563eb", flexShrink: 0 }}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                        </svg>
                      )}
                    </button>
                  ))}
                  {assigneesArray.length > 0 && (
                    <button
                      onClick={() => {
                        void assignOpportunity({ opportunityId, assignedUserIds: [] });
                        setShowAssignDropdown(false);
                      }}
                      style={{
                        display: "block",
                        width: "100%",
                        textAlign: "left",
                        padding: "6px 12px",
                        fontSize: 12,
                        background: "transparent",
                        border: "none",
                        cursor: "pointer",
                        color: "var(--bad, #ef4444)",
                        fontFamily: "inherit",
                      }}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "#fee2e2"; }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                    >
                      Usuń przypisanie
                    </button>
                  )}
                </div>
              )}
            </div>

            <DriveFolderButton
              folderUrl={opp.opportunityFolderUrl}
              createdAt={opp._creationTime}
              onCreate={handleRetryFolder}
              busy={retrying}
            />
            <button
              onClick={handleArchive}
              className="btn"
              style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 10px", fontSize: 11.5 }}
              title={opp.archived ? "Przywróć z archiwum" : "Archiwizuj"}
            >
              {opp.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
              {opp.archived ? "Przywróć" : "Archiwizuj"}
            </button>
            <button
              onClick={() => setConfirmDelete(true)}
              className="btn"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "5px 10px",
                fontSize: 11.5,
                color: "#dc2626",
                borderColor: "#fca5a5",
              }}
              title="Usuń szansę"
            >
              <Trash2 size={13} /> Usuń
            </button>
          </div>
        </div>

        {/* Title + stage bar */}
        <div style={{ padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", borderBottom: "1px solid var(--line)" }}>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, color: "var(--text-strong)", margin: 0, lineHeight: 1.2 }}>
              {opp.customText?.trim() ||
                `${opp.firstName} ${opp.lastName}`
                  .replace(/\bPrzedstawiciel\b/gi, "")
                  .replace(/\s{2,}/g, " ")
                  .trim() ||
                `${opp.firstName} ${opp.lastName}`}
            </h1>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              <span style={{ fontSize: 12, color: "var(--text-mute)" }}>
                Szansa sprzedaży · {stageLabel}
                {opp.submissionId && ` · #${opp.submissionId}`}
                {opp.archived && " · ZARCHIWIZOWANA"}
              </span>

              {opp.clientId && (
                <>
                  <span style={{ fontSize: 12, color: "var(--text-mute)" }}>·</span>
                  <Link
                    href={`/admin/klient/${opp.clientId}`}
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: "var(--accent)",
                      textDecoration: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.textDecoration = "underline"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.textDecoration = "none"; }}
                  >
                    <Building2 size={13} />
                    <span>Profil klienta &rarr;</span>
                  </Link>
                </>
              )}

              <span style={{ fontSize: 12, color: "var(--text-mute)" }}>·</span>

              {editingLeadSource ? (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <input
                    type="text"
                    value={draftLeadSource}
                    onChange={(e) => setDraftLeadSource(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveLeadSource();
                      if (e.key === "Escape") {
                        setDraftLeadSource(opp.leadSource ?? "");
                        setEditingLeadSource(false);
                      }
                    }}
                    autoFocus
                    placeholder="od kogo lead..."
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 6,
                      border: "1px solid var(--accent)",
                      background: "var(--panel)",
                      color: "var(--text-strong)",
                      outline: "none",
                      width: 170,
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleSaveLeadSource}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "2px 6px",
                      borderRadius: 4,
                      background: "#2563eb",
                      color: "#fff",
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftLeadSource(opp.leadSource ?? "");
                      setEditingLeadSource(false);
                    }}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "2px 6px",
                      borderRadius: 4,
                      background: "transparent",
                      color: "var(--text-mute)",
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    Anuluj
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDraftLeadSource(opp.leadSource ?? "");
                    setEditingLeadSource(true);
                  }}
                  title="Edytuj źródło leada"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 11.5,
                    fontWeight: opp.leadSource ? 600 : 500,
                    padding: "2px 8px",
                    borderRadius: 6,
                    border: `1px solid ${opp.leadSource ? "var(--line-2)" : "1px dashed #cbd5e1"}`,
                    background: opp.leadSource ? "var(--panel)" : "rgba(241, 245, 249, 0.6)",
                    color: opp.leadSource ? "var(--text-strong)" : "var(--text-mute)",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <span style={{ color: "#2563eb", fontWeight: 700 }}>Źródło:</span>
                  {opp.leadSource ? (
                    <span>{opp.leadSource}</span>
                  ) : (
                    <span style={{ fontStyle: "italic", opacity: 0.8 }}>+ Dodaj od kogo lead</span>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Etap + konwersja */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={FIELD_LABEL}>Etap:</span>
              <div style={{ display: "flex", gap: 4 }}>
                {(["lead", "inquiry"] as const).map((s) => {
                  const active = stage === s;
                  return (
                    <button
                      key={s}
                      onClick={() => handleStageChange(s)}
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        padding: "4px 12px",
                        borderRadius: 6,
                        border: `1px solid ${active ? "#1d4ed8" : "var(--line)"}`,
                        background: active ? "#2563eb" : "var(--panel)",
                        color: active ? "#fff" : "var(--text)",
                        cursor: "pointer",
                        transition: "all 0.1s ease",
                      }}
                    >
                      {s === "lead" ? "Oferty" : "Oferta wysłana"}
                    </button>
                  );
                })}
              </div>
            </div>
            {linkedOffers.length === 0 && (
              <button
                type="button"
                onClick={handleCreateNewOffer}
                disabled={creatingOffer}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "5px 14px",
                  borderRadius: 8,
                  background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
                  color: "#ffffff",
                  border: "1px solid rgba(74, 187, 195, 0.4)",
                  cursor: "pointer",
                  boxShadow: "0 2px 6px rgba(14, 116, 144, 0.2)",
                }}
                title="Utwórz pierwszą ofertę CAD dla tej szansy"
              >
                <Layers size={14} style={{ color: "#4ABBC3" }} />
                <span>{creatingOffer ? "Tworzenie..." : "Utwórz ofertę"}</span>
                <ArrowRight size={13} style={{ opacity: 0.85 }} />
              </button>
            )}
            {opp.processed ? (
              opp.convertedOrder ? (
                <Link
                  href={`/admin/klient/${opp.convertedOrder.clientId}/zlecenie/${opp.convertedOrder._id}`}
                  className="btn primary"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    padding: "5px 12px",
                    textDecoration: "none",
                  }}
                >
                  <Send size={13} />
                  Przejdź do zlecenia ({opp.convertedOrder.name ?? "Zlecenie"})
                </Link>
              ) : (
                <button
                  disabled
                  className="btn"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    padding: "5px 12px",
                    opacity: 0.6,
                    cursor: "not-allowed",
                  }}
                >
                  Zlecenie utworzone
                </button>
              )
            ) : (
              <button
                onClick={handleConvert}
                disabled={stage !== "inquiry" || converting}
                className="btn primary"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  padding: "5px 12px",
                  opacity: stage !== "inquiry" || converting ? 0.5 : 1,
                  cursor: stage !== "inquiry" || converting ? "not-allowed" : "pointer",
                }}
              >
                <Send size={13} />
                {converting ? "Tworzenie..." : "Utwórz zlecenie"}
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fca5a5",
            color: "#dc2626",
            borderRadius: 6,
            padding: "8px 14px",
            fontSize: 12,
            fontWeight: 500,
          }}
        >
          {error}
        </div>
      )}

      {/* ── Sekcja Ofert (minimalistyczna i rozwijana) ── */}
      <div
        style={{
          borderRadius: 8,
          border: "1px solid var(--line)",
          background: "var(--panel)",
          fontSize: 12,
          overflow: "hidden",
        }}
      >
        {/* Pasek nagłówka - zwarty, jednoliniowy */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "6px 12px",
            background: "var(--panel-2)",
            gap: 8,
          }}
        >
          {/* Lewa strona: klikalny toggle do rozwinięcia */}
          <button
            type="button"
            onClick={() => setIsOffersExpanded((prev) => !prev)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: "none",
              border: "none",
              padding: 0,
              cursor: "pointer",
              color: "inherit",
              textAlign: "left",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <Layers size={13} color="var(--accent)" />
              <span style={{ fontWeight: 700, color: "var(--text-strong)" }}>Oferty</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-mute)",
                  background: "var(--panel-3)",
                  borderRadius: 10,
                  padding: "0 6px",
                  lineHeight: "16px",
                }}
              >
                {linkedOffers.length}
              </span>
            </div>

            {/* Skrót w nagłówku gdy zwinięte */}
            {linkedOffers.length > 0 && !isOffersExpanded && (
              <span style={{ fontSize: 11, color: "var(--text-mute)", display: "flex", alignItems: "center", gap: 6 }}>
                <span>·</span>
                <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600, color: "var(--text-strong)" }}>
                  {linkedOffers[0].offerNumber}
                </span>
                {linkedOffers[0].totalPriceNet > 0 && (
                  <span>({linkedOffers[0].totalPriceNet.toLocaleString("pl-PL")} zł)</span>
                )}
                {linkedOffers.length > 1 && (
                  <span style={{ color: "var(--accent)" }}>+{linkedOffers.length - 1} wariant(y)</span>
                )}
              </span>
            )}

            <span style={{ color: "var(--text-mute)", display: "flex", alignItems: "center", marginLeft: 4 }}>
              {isOffersExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </span>
          </button>

          {/* Prawa strona: szybkie akcje */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {linkedOffers.length > 0 && (
              <Link
                href={`/admin/oferta?offerId=${linkedOffers[0]._id}`}
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--accent)",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                }}
              >
                Otwórz ostatnią <ExternalLink size={10} />
              </Link>
            )}
            <button
              type="button"
              onClick={handleCreateNewOffer}
              disabled={creatingOffer}
              style={{
                background: "none",
                border: "none",
                color: "var(--accent)",
                fontSize: 11,
                fontWeight: 700,
                cursor: creatingOffer ? "not-allowed" : "pointer",
                opacity: creatingOffer ? 0.5 : 1,
                display: "inline-flex",
                alignItems: "center",
                gap: 3,
                padding: "2px 4px",
              }}
            >
              <Plus size={11} />
              {creatingOffer ? "Tworzenie…" : "Nowa"}
            </button>
          </div>
        </div>

        {/* Rozwijana lista ofert */}
        {isOffersExpanded && (
          <div style={{ borderTop: "1px solid var(--line)" }}>
            {linkedOffers.length === 0 ? (
              <div
                style={{
                  padding: "10px 14px",
                  fontSize: 11.5,
                  color: "var(--text-mute)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <span>Brak ofert przypisanych do tej szansy.</span>
                <button
                  type="button"
                  onClick={handleCreateNewOffer}
                  disabled={creatingOffer}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--accent)",
                    fontWeight: 700,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  + Utwórz pierwszą
                </button>
              </div>
            ) : (
              linkedOffers.map((offer, idx) => {
                const statusCfg = OFFER_STATUS_CONFIG[offer.status] ?? OFFER_STATUS_CONFIG.draft;
                return (
                  <Link
                    key={offer._id}
                    href={`/admin/oferta?offerId=${offer._id}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 12px",
                      textDecoration: "none",
                      color: "inherit",
                      borderBottom: idx < linkedOffers.length - 1 ? "1px solid var(--line)" : undefined,
                      borderLeft: `3px solid ${statusCfg.border}`,
                      background: "var(--panel)",
                    }}
                    className="hover:bg-[var(--panel-2)] transition-colors"
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      <span
                        style={{
                          fontFamily: "var(--font-mono, monospace)",
                          fontSize: 11,
                          fontWeight: 700,
                          color: "var(--text-strong)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {offer.offerNumber}
                      </span>
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 5px",
                          borderRadius: 3,
                          background: statusCfg.bg,
                          color: statusCfg.text,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {statusCfg.label}
                      </span>
                      {offer.title && (
                        <span
                          style={{
                            fontSize: 11,
                            color: "var(--text-mute)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {offer.title}
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                      <span style={{ fontSize: 10.5, color: "var(--text-mute)" }}>{offer.itemsCount} poz.</span>
                      <span
                        style={{
                          fontFamily: "var(--font-mono, monospace)",
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: "var(--text-strong)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {offer.totalPriceNet.toLocaleString("pl-PL")} zł
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        )}
      </div>


      {/* ── Główny horyzontalny box: Dane klienta + Adresy + Finanse i Rating — 4 kolumny ── */}
      <div style={{ background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 12, overflow: "hidden" }}>
        {/* Nagłówek */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 16px", borderBottom: "1px solid var(--line)" }}>
          <span style={{ width: 4, height: 18, borderRadius: 3, background: "var(--accent)", flexShrink: 0 }} />
          <Building2 size={14} color="var(--accent)" />
          <span style={{ fontSize: 12.5, fontWeight: 800, color: "var(--text-strong)", textTransform: "uppercase", letterSpacing: 0.5 }}>
            Dane klienta, Finanse i Adresy
          </span>
        </div>

        {/* 4-kolumnowy układ */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 0 }}>

          {/* Kolumna 1: Dane klienta */}
          <div style={{ padding: "14px 16px", borderRight: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ ...FIELD_LABEL, marginBottom: 6 }}>Dane kontaktowe</p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <InlineEdit label="Imię" value={opp.firstName} onSave={(v) => save("firstName", v || null)} />
              <InlineEdit label="Nazwisko" value={opp.lastName} onSave={(v) => save("lastName", v || null)} />
              <InlineEdit label="E-mail" value={opp.email ?? ""} placeholder="—" onSave={(v) => save("email", v || null)} />
              <InlineEdit label="Telefon" value={opp.phone ?? ""} placeholder="—" onSave={(v) => save("phone", v || null)} />
            </div>
            <div style={{ marginTop: 4, paddingTop: 8, borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 8 }}>
              <InlineEdit
                label="Źródło leada (Od kogo)"
                value={opp.leadSource ?? ""}
                placeholder="np. Polecenie, FB, Strona www..."
                onSave={(v) => save("leadSource", v || null)}
              />
              <InlineEdit
                label="Tekst własny (Kanban / Drive)"
                value={opp.customText ?? ""}
                placeholder="np. KOWALSKI – Zabudowa tarasu"
                onSave={(v) => save("customText", v.trim() || null)}
              />
            </div>
          </div>

          {/* Kolumna 2: Adres klienta */}
          <div style={{ padding: "14px 16px", borderRight: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 2 }}>
              <p style={FIELD_LABEL}>Adres klienta</p>
              {mainMapsUrl && (
                <a href={mainMapsUrl} target="_blank" rel="noreferrer" style={{ fontSize: 10.5, color: "#2563eb", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 3 }}>
                  <MapPin size={11} /> Maps
                </a>
              )}
            </div>
            <AddressSearch onSelect={handleAddress} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <InlineEdit label="Ulica" value={opp.street ?? ""} placeholder="—" onSave={(v) => { save("street", v || null); if (sameAddress) save("investmentStreet", v || null); }} />
              <InlineEdit label="Nr bud. / mieszk." value={[opp.buildingNumber, opp.apartmentNumber].filter(Boolean).join("/")} placeholder="—" onSave={(v) => {
                const parts = v ? v.split("/") : [];
                save("buildingNumber", parts[0] || null);
                save("apartmentNumber", parts[1] || null);
                if (sameAddress) {
                  save("investmentBuildingNumber", parts[0] || null);
                  save("investmentApartmentNumber", parts[1] || null);
                }
              }} />
              <InlineEdit label="Kod pocztowy" value={opp.postalCode ?? ""} placeholder="—" onSave={(v) => { save("postalCode", v || null); if (sameAddress) save("investmentPostalCode", v || null); }} />
              <InlineEdit label="Miejscowość" value={opp.city ?? ""} placeholder="—" onSave={(v) => { save("city", v || null); if (sameAddress) save("investmentCity", v || null); }} />
            </div>
          </div>

          {/* Kolumna 3: Adres inwestycji + toggle */}
          <div style={{ padding: "14px 16px", borderRight: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 2 }}>
              <p style={FIELD_LABEL}>Adres inwestycji (montaż)</p>

              {/* Toggle „Taki sam jak klienta" */}
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", userSelect: "none" }}>
                <div
                  onClick={() => handleSameAddressToggle(!sameAddress)}
                  style={{
                    width: 30,
                    height: 16,
                    borderRadius: 8,
                    background: sameAddress ? "var(--accent)" : "var(--line)",
                    position: "relative",
                    flexShrink: 0,
                    cursor: "pointer",
                    transition: "background 0.2s",
                  }}
                >
                  <div style={{
                    position: "absolute",
                    top: 2,
                    left: sameAddress ? 16 : 2,
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    background: "#fff",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                    transition: "left 0.2s",
                  }} />
                </div>
                <span style={{ fontSize: 10.5, fontWeight: 600, color: sameAddress ? "var(--accent)" : "var(--text-mute)" }}>
                  Taki sam
                </span>
              </label>
            </div>

            {sameAddress ? (
              /* Kompaktowy box gdy adresy są takie same */
              <div style={{
                padding: "8px 10px",
                borderRadius: 8,
                background: "var(--accent-soft)",
                border: "1px solid rgba(74, 187, 195, 0.25)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                  <MapPin size={13} color="var(--accent)" style={{ flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-strong)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {mainAddressStr || "Identyczny jak adres klienta"}
                    </div>
                  </div>
                </div>
                {mainMapsUrl && (
                  <a href={mainMapsUrl} target="_blank" rel="noreferrer" style={{ fontSize: 10.5, color: "var(--accent)", fontWeight: 700, textDecoration: "none", flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 2 }}>
                    Maps &rarr;
                  </a>
                )}
              </div>
            ) : (
              /* Pola adresu inwestycji */
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <AddressSearch onSelect={handleInvestmentAddress} />
                  </div>
                  {investmentMapsUrl && (
                    <a href={investmentMapsUrl} target="_blank" rel="noreferrer" style={{ fontSize: 10.5, color: "#0284C7", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <MapPin size={11} /> Maps
                    </a>
                  )}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <InlineEdit label="Ulica" value={opp.investmentStreet ?? ""} placeholder="—" onSave={(v) => save("investmentStreet", v || null)} />
                  <InlineEdit label="Nr bud. / mieszk." value={[opp.investmentBuildingNumber, opp.investmentApartmentNumber].filter(Boolean).join("/")} placeholder="—" onSave={(v) => {
                    const parts = v ? v.split("/") : [];
                    save("investmentBuildingNumber", parts[0] || null);
                    save("investmentApartmentNumber", parts[1] || null);
                  }} />
                  <InlineEdit label="Kod pocztowy" value={opp.investmentPostalCode ?? ""} placeholder="—" onSave={(v) => save("investmentPostalCode", v || null)} />
                  <InlineEdit label="Miejscowość" value={opp.investmentCity ?? ""} placeholder="—" onSave={(v) => save("investmentCity", v || null)} />
                </div>
              </>
            )}
          </div>

          {/* Kolumna 4 (ostatnia): Finanse i Rating */}
          <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ ...FIELD_LABEL, marginBottom: 6 }}>Finanse i Rating</p>

            {/* Kompaktowy grid: Donut po lewej, pola po prawej */}
            <div style={{ display: "grid", gridTemplateColumns: "90px 1fr", gap: 8, alignItems: "stretch" }}>

              {/* Wykres donut ratingu */}
              <div style={{
                background: "var(--card)",
                borderRadius: 10,
                border: "1px solid var(--line)",
                padding: "6px 4px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
                textAlign: "center",
              }}>
                <div style={{ position: "relative", width: 56, height: 56, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="56" height="56" viewBox="0 0 100 100" style={{ transform: "rotate(-90deg)" }}>
                    <circle cx="50" cy="50" r="40" fill="none" stroke="var(--line)" strokeWidth="14" />
                    {rating !== null && (
                      <circle
                        cx="50" cy="50" r="40"
                        fill="none"
                        stroke={ringColor}
                        strokeWidth="14"
                        strokeDasharray={strokeDasharray}
                        strokeLinecap="round"
                        style={{ transition: "stroke-dasharray 0.5s ease" }}
                      />
                    )}
                  </svg>
                  <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1 }}>
                    <span style={{ fontSize: 16, fontWeight: 900, color: "var(--text-strong)", fontVariantNumeric: "tabular-nums" }}>
                      {rating !== null ? rating : "—"}
                    </span>
                    <span style={{ fontSize: 7.5, fontWeight: 700, color: "var(--text-mute)", marginTop: 1, textTransform: "uppercase" }}>
                      {rating !== null ? "z 5" : "brak"}
                    </span>
                  </div>
                </div>
                {rating !== null ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                    <div style={{ fontSize: 9.5, fontWeight: 800, color: ringColor }}>
                      {dailyProfit !== null ? `${dailyProfit.toLocaleString("pl-PL")} zł/d` : "—"}
                    </div>
                    <div style={{ fontSize: 8.5, color: "var(--text-mute)", lineHeight: 1.1 }}>
                      {rating === 5 && "≥ 5k zł/d"}
                      {rating === 4 && "≥ 4k zł/d"}
                      {rating === 3 && "≥ 3k zł/d"}
                      {rating === 2 && "≥ 2k zł/d"}
                      {rating === 1 && "≥ 1k zł/d"}
                      {rating === 0 && "< 1k zł/d"}
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 8.5, color: "var(--text-mute)", fontStyle: "italic" }}>Wpisz dane</div>
                )}
              </div>

              {/* Pola finansowe — Zarobek tylko dla admina */}
              <div style={{ background: "var(--card)", padding: 8, borderRadius: 10, border: "1px solid var(--line)", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 8px", alignItems: "start" }}>
                <InlineEdit
                  label="Koszt (PLN)"
                  suffix=" zł"
                  value={opp.cost !== undefined && opp.cost !== null ? String(Math.round(opp.cost)) : ""}
                  placeholder="0"
                  onSave={(v) => {
                    const num = v ? parseFloat(v.replace(/,/g, ".")) : null;
                    if (num !== null && !isNaN(num)) {
                      const roundedCost = Math.round(num);
                      save("cost", roundedCost);
                      if (opp.price !== undefined && opp.price !== null) {
                        save("profit", Math.round(opp.price - roundedCost));
                      }
                    } else save("cost", null);
                  }}
                />
                <InlineEdit
                  label="Cena (PLN)"
                  suffix=" zł"
                  value={opp.price !== undefined && opp.price !== null ? String(Math.round(opp.price)) : ""}
                  placeholder="0"
                  onSave={(v) => {
                    const num = v ? parseFloat(v.replace(/,/g, ".")) : null;
                    if (num !== null && !isNaN(num)) {
                      const roundedPrice = Math.round(num);
                      save("price", roundedPrice);
                      if (opp.cost !== undefined && opp.cost !== null) {
                        save("profit", Math.round(roundedPrice - opp.cost));
                      }
                    } else save("price", null);
                  }}
                />
                <InlineEdit
                  label="Dni montażu"
                  suffix=" dni"
                  value={opp.workDays !== undefined && opp.workDays !== null ? String(opp.workDays) : ""}
                  placeholder="np. 2"
                  onSave={(v) => {
                    const num = v ? parseFloat(v.replace(/,/g, ".")) : null;
                    if (num !== null && !isNaN(num) && num >= 0) save("workDays", num);
                    else save("workDays", null);
                  }}
                />
                {isAdmin && (
                  <InlineEdit
                    label="Zarobek (PLN)"
                    suffix=" zł"
                    value={opp.profit !== undefined && opp.profit !== null ? String(Math.round(opp.profit)) : ""}
                    placeholder="0"
                    onSave={(v) => {
                      const num = v ? parseFloat(v.replace(/,/g, ".")) : null;
                      if (num !== null && !isNaN(num)) save("profit", Math.round(num));
                      else save("profit", null);
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Usługi (styl jak w zleceniu) ── */}
      <div style={{ background: "var(--accent-soft)", borderRadius: 12, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 4, height: 20, borderRadius: 3, background: "var(--accent)", flexShrink: 0 }} />
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="var(--accent)" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.527-.639.856-1.434.938-2.275L15.23 4.28a2.25 2.25 0 00-2.25-2.25H4.28a2.25 2.25 0 00-2.25 2.25v8.702c0 .841.329 1.636.938 2.275l3.03 2.496c.639.527 1.434.856 2.275.938L11.42 15.17z" />
            </svg>
            <span style={{ fontSize: 13, fontWeight: 800, color: "var(--text-strong)", textTransform: "uppercase", letterSpacing: 0.6 }}>
              Wybrane usługi
            </span>
          </div>
          <button
            type="button"
            onClick={startEditServices}
            title="Dodaj lub zarządzaj usługami"
            className="btn"
            style={{ fontSize: 11.5, padding: "5px 12px", display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}
          >
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            {selectedServices.length > 0 ? "Zarządzaj usługami" : "Dodaj usługi"}
          </button>
        </div>

        {/* Panel wyboru usług */}
        {servicesList.length > 0 && editingServices && (
          <div
            style={{
              padding: 14,
              borderRadius: 12,
              border: "1px solid var(--accent-line)",
              background: "var(--accent-soft)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.7, color: "var(--accent)" }}>
              Wybierz usługi przypisane do tej szansy
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {Array.from(new Set([
                ...servicesList.map((s) => s.name),
                ...selectedServices
              ])).map((svcName) => {
                const active = draftServices.includes(svcName);
                return (
                  <button
                    key={svcName}
                    type="button"
                    onClick={() => toggleDraftService(svcName)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      fontSize: 12.5,
                      fontWeight: 600,
                      padding: "6px 12px 6px 8px",
                      borderRadius: 10,
                      border: active ? "1px solid var(--accent)" : "1px solid var(--line)",
                      background: active ? "var(--accent)" : "var(--card)",
                      color: active ? "#fff" : "var(--text-strong)",
                      cursor: "pointer",
                      transition: "all 0.15s",
                    }}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: 24,
                        height: 24,
                        borderRadius: 6,
                        background: active ? "rgba(255,255,255,0.2)" : "var(--panel-2)",
                        color: active ? "#fff" : "var(--text-mute)",
                        flexShrink: 0,
                      }}
                    >
                      <ServiceIcon name={svcName} />
                    </span>
                    {svcName}
                  </button>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button onClick={saveServices} className="btn primary btn-xs" style={{ padding: "5px 14px", fontSize: 11.5 }}>
                Zapisz usługi
              </button>
              <button onClick={cancelEditServices} className="btn btn-xs" style={{ padding: "5px 12px", fontSize: 11.5 }}>
                Anuluj
              </button>
            </div>
          </div>
        )}

        {/* Kafelki wybranych usług */}
        {selectedServices.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-mute)", padding: "16px", borderRadius: 10, background: "var(--panel-2)", border: "1px dashed var(--line)", textAlign: "center" }}>
            Brak przypisanych usług — kliknij <strong>&bdquo;Dodaj usługi&rdquo;</strong> powyżej, aby dodać zakres prac.
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {selectedServices.map((svcName) => (
              <div
                key={svcName}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  fontSize: 12.5,
                  fontWeight: 600,
                  padding: "6px 12px 6px 8px",
                  borderRadius: 10,
                  border: "1px solid var(--accent)",
                  background: "var(--accent)",
                  color: "#fff",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    background: "rgba(255,255,255,0.2)",
                    color: "#fff",
                    flexShrink: 0,
                  }}
                >
                  <ServiceIcon name={svcName} />
                </span>
                {svcName}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── 2-kolumnowy układ: Pliki (po lewej) + Komentarz (po prawej) ── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {/* Załączniki (Pliki) */}
        <div style={{ background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 12, padding: 14 }}>
          <OpportunityAttachmentsSection
            opportunityId={opportunityId}
            opportunityFolderId={opp.opportunityFolderId}
          />
        </div>

        {/* Komentarz / Feed notatek */}
        <OpportunityNotesFeed
          opportunityId={opportunityId}
          clientId={opp.clientId}
          initialComment={opp.comment}
        />
      </div>

      {/* Modal Potwierdzenia usuwania */}
      {confirmDelete && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            background: "rgba(15,23,42,0.5)",
          }}
          onClick={() => setConfirmDelete(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--panel)",
              border: "1px solid var(--line)",
              borderRadius: 10,
              padding: 20,
              maxWidth: 400,
              width: "100%",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--text-strong)", margin: 0 }}>
              Usunąć szansę sprzedaży?
            </h3>
            <p style={{ fontSize: 12.5, color: "var(--text-mute)", margin: 0 }}>
              {"Operacja nieodwracalna. Je\u015bli chcesz tylko schowa\u0107 szans\u0119 z listy, u\u017cyj \u201eArchiwizuj\u201d."}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
              <button onClick={() => setConfirmDelete(false)} className="btn">
                Anuluj
              </button>
              <button
                onClick={() => {
                  setConfirmDelete(false);
                  void handleDelete();
                }}
                className="btn"
                style={{ background: "#ef4444", color: "#fff", borderColor: "#dc2626" }}
              >
                Usuń
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
