"use client";

import { useState, useMemo } from "react";
import { useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { useStatusLabels, useStatuses } from "@/components/StatusLabelsContext";
import { deriveStatusStyle } from "@/lib/statuses";
import NewOrderModal from "@/app/admin/klient/[id]/NewOrderModal";
import {
  Plus,
  Search,
  X,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  ClipboardList,
  Loader2,
} from "lucide-react";

type SortField = "name" | "client" | "status" | "totalGross" | "createdAt";
type SortDirection = "asc" | "desc";

function SortIcon({
  field,
  sortField,
  sortDir,
}: {
  field: SortField;
  sortField: SortField;
  sortDir: SortDirection;
}) {
  const cls = "ml-1 inline";
  if (sortField !== field) {
    return (
      <ChevronsUpDown
        className={`${cls} size-3`}
        style={{ color: "var(--text-mute)", opacity: 0.5 }}
      />
    );
  }
  return sortDir === "asc" ? (
    <ChevronUp className={`${cls} size-3`} style={{ color: "var(--text-strong)" }} />
  ) : (
    <ChevronDown className={`${cls} size-3`} style={{ color: "var(--text-strong)" }} />
  );
}

function getClientDisplayName(
  client: {
    firstName: string;
    lastName: string;
    clientType?: "individual" | "business";
    companyName?: string;
  } | null,
): string {
  if (!client) return "Brak klienta";
  if (client.clientType === "business" && client.companyName) {
    return client.companyName;
  }
  return `${client.firstName} ${client.lastName}`.trim() || "Brak nazwy";
}

function getUserInitials(name: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export default function ZleceniaPage() {
  const router = useRouter();
  const orders = useQuery(api.orders.list);
  const statusLabels = useStatusLabels();
  const statuses = useStatuses();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [sortField, setSortField] = useState<SortField>("createdAt");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [showNewOrderModal, setShowNewOrderModal] = useState(false);

  const orderStatuses = useMemo(
    () =>
      statuses.filter(
        (s) => s.kind === "order" && !s.hidden && s.key !== "complaint" && s.key !== "archived",
      ),
    [statuses],
  );

  const statusColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of statuses) {
      map[s.key] = s.color;
    }
    return map;
  }, [statuses]);

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "createdAt" || field === "totalGross" ? "desc" : "asc");
    }
  }

  const filteredAndSorted = useMemo(() => {
    if (!orders) return [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = orders.filter((order) => {
      if (!showArchived && order.status === "archived") return false;
      if (statusFilter !== "all" && order.status !== statusFilter) return false;
      if (!q) return true;

      const clientName = getClientDisplayName(order.client).toLowerCase();
      const city = (order.investmentCity || order.client?.city || "").toLowerCase();
      const name = (order.name || "").toLowerCase();
      const customText = (order.customText || "").toLowerCase();
      const services = (order.services ?? []).join(" ").toLowerCase();

      return (
        name.includes(q) ||
        clientName.includes(q) ||
        city.includes(q) ||
        customText.includes(q) ||
        services.includes(q)
      );
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortField) {
        case "name":
          return (a.name || "").localeCompare(b.name || "", "pl") * dir;
        case "client":
          return (
            getClientDisplayName(a.client).localeCompare(getClientDisplayName(b.client), "pl") *
            dir
          );
        case "status":
          return (
            (statusLabels[a.status] ?? a.status).localeCompare(
              statusLabels[b.status] ?? b.status,
              "pl",
            ) * dir
          );
        case "totalGross":
          return ((a.totalGross ?? -1) - (b.totalGross ?? -1)) * dir;
        case "createdAt":
        default:
          return (a._creationTime - b._creationTime) * dir;
      }
    });
  }, [orders, searchQuery, statusFilter, showArchived, sortField, sortDir, statusLabels]);

  const activeTotalCount = useMemo(
    () => (orders ?? []).filter((o) => o.status !== "archived").length,
    [orders],
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0b1220] tracking-tight">Zlecenia</h1>
          <p className="text-xs text-[#7c8597] mt-0.5 tabular-nums">
            {orders === undefined
              ? "Ładowanie..."
              : `${activeTotalCount} ${activeTotalCount === 1 ? "aktywne zlecenie" : "aktywnych zleceń"}`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewOrderModal(true)}
          className="btn primary self-start sm:self-auto"
          style={{ padding: "8px 14px", fontSize: 13 }}
        >
          <Plus size={15} />
          <span>Nowe zlecenie</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="panel p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7c8597]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Szukaj po numerze, kliencie, mieście lub usłudze..."
              className="w-full pl-9 pr-8 py-1.5 text-xs bg-[#f8fafc] border border-[#d4dae3] rounded-md focus:outline-none focus:border-[#2c73ff] focus:bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Wyczyść wyszukiwanie"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7c8597] hover:text-[#0b1220]"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtruj po statusie"
            className="text-xs bg-[#f8fafc] border border-[#d4dae3] rounded-md px-2.5 py-1.5 text-[#1f2937] focus:outline-none focus:border-[#2c73ff] focus:bg-white"
          >
            <option value="all">Wszystkie statusy</option>
            {orderStatuses.map((s) => (
              <option key={s.key} value={s.key}>
                {statusLabels[s.key] ?? s.label}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-[#4b5563] cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="size-3.5 rounded border-[#cbd5e1] accent-[#2c73ff]"
            />
            <span>Pokaż zarchiwizowane</span>
          </label>
        </div>

        {orders !== undefined && (
          <span className="text-xs text-[#7c8597] tabular-nums whitespace-nowrap">
            Widocznych: <strong className="text-[#0b1220]">{filteredAndSorted.length}</strong>
          </span>
        )}
      </div>

      {/* Flat Orders Table */}
      {orders === undefined ? (
        <div className="py-16 flex flex-col items-center justify-center text-[#7c8597] gap-2">
          <Loader2 className="animate-spin text-[#2c73ff]" size={24} />
          <span className="text-xs">Ładowanie zleceń...</span>
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <div className="panel p-12 text-center space-y-3">
          <div className="w-11 h-11 rounded-full bg-[#f3f5f8] flex items-center justify-center mx-auto text-[#7c8597]">
            <ClipboardList size={20} />
          </div>
          <h3 className="font-semibold text-[#0b1220] text-sm">Brak zleceń</h3>
          <p className="text-xs text-[#7c8597] max-w-sm mx-auto">
            {searchQuery || statusFilter !== "all"
              ? "Nie znaleziono zleceń pasujących do wybranych filtrów."
              : "Dodaj pierwsze zlecenie, aby rozpocząć realizację."}
          </p>
          {!searchQuery && statusFilter === "all" && (
            <button
              type="button"
              onClick={() => setShowNewOrderModal(true)}
              className="btn primary"
              style={{ padding: "6px 14px", fontSize: 12 }}
            >
              <Plus size={14} />
              <span>Nowe zlecenie</span>
            </button>
          )}
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th
                    className="cursor-pointer select-none whitespace-nowrap"
                    onClick={() => handleSort("name")}
                  >
                    Zlecenie
                    <SortIcon field="name" sortField={sortField} sortDir={sortDir} />
                  </th>
                  <th
                    className="cursor-pointer select-none whitespace-nowrap"
                    onClick={() => handleSort("client")}
                  >
                    Klient
                    <SortIcon field="client" sortField={sortField} sortDir={sortDir} />
                  </th>
                  <th className="whitespace-nowrap">Usługi</th>
                  <th
                    className="cursor-pointer select-none whitespace-nowrap"
                    onClick={() => handleSort("status")}
                  >
                    Status
                    <SortIcon field="status" sortField={sortField} sortDir={sortDir} />
                  </th>
                  <th
                    className="cursor-pointer select-none whitespace-nowrap text-right"
                    onClick={() => handleSort("totalGross")}
                  >
                    Wartość brutto
                    <SortIcon field="totalGross" sortField={sortField} sortDir={sortDir} />
                  </th>
                  <th className="whitespace-nowrap">Przypisani</th>
                  <th
                    className="cursor-pointer select-none whitespace-nowrap text-right"
                    onClick={() => handleSort("createdAt")}
                  >
                    Utworzono
                    <SortIcon field="createdAt" sortField={sortField} sortDir={sortDir} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSorted.map((order) => {
                  const statusColor = statusColorMap[order.status] ?? "#64748b";
                  const style = deriveStatusStyle(statusColor);
                  const statusLabel = statusLabels[order.status] ?? order.status;
                  const city = order.investmentCity || order.client?.city;

                  return (
                    <tr
                      key={order._id}
                      onClick={() =>
                        router.push(`/admin/klient/${order.clientId}/zlecenie/${order._id}`)
                      }
                      className="cursor-pointer hover:bg-[#f8fafc] transition-colors"
                    >
                      <td className="align-middle">
                        <div className="flex flex-col gap-1 min-w-[140px]">
                          <span className="font-semibold text-[#0b1220] tabular-nums">
                            {order.name || "Bez numeru"}
                          </span>
                          {order.customText && (
                            <span className="chip-custom w-fit">{order.customText}</span>
                          )}
                        </div>
                      </td>

                      <td className="align-middle">
                        <div className="flex flex-col min-w-[160px]">
                          <span className="font-medium text-[#0b1220]">
                            {getClientDisplayName(order.client)}
                          </span>
                          {city && <span className="text-[11px] text-[#7c8597]">{city}</span>}
                        </div>
                      </td>

                      <td className="align-middle">
                        <div className="flex flex-wrap gap-1 max-w-[240px]">
                          {(order.services ?? []).length > 0 ? (
                            (order.services ?? []).map((svc) => (
                              <span key={svc} className="chip">
                                {svc}
                              </span>
                            ))
                          ) : (
                            <span className="text-[11px] text-[#94a3b8]">—</span>
                          )}
                        </div>
                      </td>

                      <td className="align-middle whitespace-nowrap">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border"
                          style={{
                            background: style.bg,
                            color: style.color,
                            borderColor: style.border,
                          }}
                        >
                          <span
                            className="size-1.5 rounded-full shrink-0"
                            style={{ background: statusColor }}
                          />
                          {statusLabel}
                        </span>
                      </td>

                      <td className="align-middle text-right whitespace-nowrap tabular-nums font-medium text-[#0b1220]">
                        {order.totalGross !== null && order.totalGross !== undefined
                          ? `${order.totalGross.toLocaleString("pl-PL", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })} zł`
                          : "—"}
                      </td>

                      <td className="align-middle whitespace-nowrap">
                        {order.assignees && order.assignees.length > 0 ? (
                          <div className="flex items-center -space-x-1">
                            {order.assignees.map((u) => (
                              <span
                                key={u.id}
                                title={u.name ?? "Użytkownik"}
                                className="inline-flex size-6 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-white"
                                style={{ background: u.color ?? "#2c73ff" }}
                              >
                                {getUserInitials(u.name)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#94a3b8]">—</span>
                        )}
                      </td>

                      <td className="align-middle text-right whitespace-nowrap text-xs text-[#7c8597] tabular-nums">
                        {new Date(order._creationTime).toLocaleDateString("pl-PL", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                        })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showNewOrderModal && (
        <NewOrderModal
          onClose={() => setShowNewOrderModal(false)}
          onSuccess={(orderId, clientId) => {
            setShowNewOrderModal(false);
            router.push(`/admin/klient/${clientId}/zlecenie/${orderId}`);
          }}
        />
      )}
    </div>
  );
}
