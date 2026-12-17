"use client";

import type { ReactNode } from "react";
import { use, useState, useRef, useEffect, useMemo, Fragment } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import Link from "next/link";
import DriveFolderButton from "@/components/DriveFolderButton";
import { useRouter, useSearchParams } from "next/navigation";
import DocumentCheckboxes from "../../DocumentCheckboxes";
import OrderLineItems from "../../OrderLineItems";
import { useStatusLabels, useStatuses } from "@/components/StatusLabelsContext";
import { deriveStatusStyle } from "@/lib/statuses";
import { formatLocalDateInput, parseLocalDateInput } from "@/lib/dateUtils";
import OrderDriveBrowser from "./OrderDriveBrowser";
import OrderDriveFilePicker, { type SelectedFileItem } from "./OrderDriveFilePicker";
import TaskDrawer from "@/components/TaskDrawer";
import SideDrawer from "@/components/SideDrawer";
import CreateOrderTaskDrawer from "@/components/CreateOrderTaskDrawer";
import OrderStageChecklist from "@/components/OrderStageChecklist";
import InvestmentLocation from "../../InvestmentLocation";
import Notes from "../../Notes";
import InlineEdit from "../../InlineEdit";
import EventTimeline from "../../EventTimeline";
import {
  Table,
  TableBody,
  TableCell,
  TableFoot,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { ConvexError } from "convex/values";

const KIND_LABELS: Record<string, string> = {
  vat: "Faktura VAT",
  advance: "Zaliczkowa",
  final: "Końcowa",
  estimate: "Zamówienie",
  proforma: "Proforma",
  correction: "Korekta",
};

function convexErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof ConvexError) {
    return typeof e.data === "string" ? e.data : fallback;
  }
  return e instanceof Error ? e.message : fallback;
}

const KIND_VARIANTS: Record<string, string> = {
  vat: "default",
  advance: "warning",
  final: "success",
  estimate: "neutral",
  proforma: "neutral",
  correction: "error",
};

const STATUS_LABELS: Record<string, string> = {
  issued: "Wystawiona",
  sent: "Wysłana",
  paid: "Opłacona",
  unpaid: "Nieopłacona",
  partially_paid: "Częściowo opłacona",
  rejected: "Odrzucona",
  overdue: "Przeterminowana",
  draft: "Szkic",
};

const STATUS_STYLES: Record<string, React.CSSProperties> = {
  draft:          { background: "#f3f4f6", color: "#475569", border: "1px solid #cbd5e1" },
  issued:         { background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe" },
  unpaid:         { background: "#fff1f2", color: "#be123c", border: "1px solid #fecdd3" },
  sent:           { background: "#eef2ff", color: "#4338ca", border: "1px solid #c7d2fe" },
  paid:           { background: "#f0fdf4", color: "#15803d", border: "1px solid #bbf7d0" },
  partially_paid: { background: "#fff7ed", color: "#c2410c", border: "1px solid #fed7aa" },
  rejected:       { background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca" },
  overdue:        { background: "#fef2f2", color: "#dc2626", border: "1px solid #fca5a5" },
};

type CachedInvoice = {
  _id: Id<"fakturowniaInvoicesCache">;
  remoteId: string;
  number?: string;
  kind: string;
  status?: string;
  buyerName?: string;
  issueDate?: string;
  netAmount?: number;
  grossAmount?: number;
  currency?: string;
  orderId?: Id<"orders">;
  syncedAt?: number;
};

type CachedExpense = {
  _id: Id<"fakturowniaExpensesCache">;
  remoteId: string;
  number?: string;
  kind?: string;
  status?: string;
  sellerName?: string;
  issueDate?: string;
  netAmount?: number;
  grossAmount?: number;
  currency?: string;
  orderId?: Id<"orders">;
  categoryId?: Id<"expenseCategories">;
  installationTeamId?: Id<"installationTeams">;
  syncedAt?: number;
};




type Tab = "szczegoly" | "wycena" | "dokumenty" | "historia";
const ALLOWED_TABS: readonly Tab[] = ["szczegoly", "wycena", "dokumenty", "historia"];

function getProjectFileLinks(projectFiles: string | undefined) {
  if (!projectFiles) return [];
  return projectFiles
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function getFileName(url: string, index: number) {
  try {
    const pathname = new URL(url).pathname;
    return pathname.split("/").filter(Boolean).at(-1) || `Zalacznik ${index + 1}`;
  } catch {
    return `Zalacznik ${index + 1}`;
  }
}

// Ikona usługi dobierana po nazwie (okna/drzwi/brama/...). Domyślnie — tag.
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

function SectionCard({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="panel" style={{ overflow: "hidden" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 14px",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <span className="up mute">{title}</span>
        {action}
      </div>
      <div style={{ padding: 16 }}>{children}</div>
    </section>
  );
}

function CollapsibleSection({
  title,
  children,
  badge,
  defaultOpen = false,
}: {
  title: string;
  children: ReactNode;
  badge?: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="panel" style={{ overflow: "hidden" }}>
      <button
        onClick={() => setOpen(!open)}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 16px",
          width: "100%",
          borderBottom: open ? "1px solid var(--line)" : "none",
          background: "none",
          cursor: "pointer",
          fontFamily: "inherit",
        }}
      >
        <span className="up mute">{title}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {badge}
          <svg
            style={{
              transform: open ? "rotate(180deg)" : "none",
              transition: "transform 0.2s",
              color: "var(--text-mute)",
            }}
            width="14"
            height="14"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>
      {open && <div style={{ padding: 16 }}>{children}</div>}
    </section>
  );
}




const U_COLORS = ["#3b82f6","#8b5cf6","#ec4899","#f59e0b","#10b981","#ef4444","#06b6d4","#84cc16"];
function uColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return U_COLORS[h % U_COLORS.length];
}
function uInitials(name: string) {
  const p = name.trim().split(/\s+/);
  return p.length >= 2 ? (p[0][0] + p[p.length - 1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
}

type AssignableUser = { _id: Id<"users">; displayName?: string | null; login: string };

function UserPickerDropdown({
  value,
  onChange,
  users,
  compact = false,
  currentUserId,
}: {
  value: string;
  onChange: (id: string) => void;
  users: AssignableUser[];
  compact?: boolean;
  currentUserId?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Przypisz osobę"
      style={
        compact
          ? {
              fontSize: 11,
              color: value ? "var(--text)" : "var(--text-mute)",
              background: "var(--panel-2)",
              border: "1px solid var(--line)",
              borderRadius: 4,
              padding: "2px 6px",
              maxWidth: 120,
              cursor: "pointer",
            }
          : {
              padding: "4px 8px",
              background: "var(--panel-2)",
              border: "1px solid var(--line)",
              borderRadius: 6,
              cursor: "pointer",
              fontSize: 12,
              color: value ? "var(--text)" : "var(--text-mute)",
              minWidth: 140,
            }
      }
    >
      <option value="">{compact ? "Bez osoby" : "Nie przypisano"}</option>
      {users.map((u) => {
        const name = u.displayName ?? u.login;
        const isMe = currentUserId && u._id === currentUserId;
        return (
          <option key={u._id} value={u._id}>
            {isMe ? `${name} (Ty)` : name}
          </option>
        );
      })}
    </select>
  );
}

type KanbanTask = {
  _id: Id<"orderTasks">;
  title: string;
  status: "todo" | "in_progress" | "done";
  dueDate?: number;
  assignedUserId?: Id<"users">;
  assignedUserName?: string | null;
};

function TodoTaskRow({
  task,
  users,
  now,
  currentUserId,
  onRemove,
  onUpdate,
  onOpenDrawer,
}: {
  task: KanbanTask;
  users: AssignableUser[];
  now: number;
  currentUserId?: string;
  onRemove: () => void;
  onUpdate: (args: {
    title?: string;
    assignedUserId?: Id<"users">;
    clearAssignee?: boolean;
    dueDate?: number;
    clearDueDate?: boolean;
    status?: "todo" | "in_progress" | "done";
  }) => void;
  onOpenDrawer: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editingDate, setEditingDate] = useState(false);

  const isOverdue = task.dueDate && task.dueDate < now && task.status !== "done";
  const isDone = task.status === "done";

  function saveTitle() {
    const trimmed = editTitle.trim();
    if (trimmed && trimmed !== task.title) onUpdate({ title: trimmed });
    else setEditTitle(task.title);
    setEditingTitle(false);
  }

  function handleAssigneeChange(id: string) {
    if (id) onUpdate({ assignedUserId: id as Id<"users"> });
    else onUpdate({ clearAssignee: true });
  }

  const dueDateStr = formatLocalDateInput(task.dueDate);

  const toggleDone = () => {
    onUpdate({ status: isDone ? "todo" : "done" });
  };

  const cycleStatus = () => {
    if (isDone) {
      onUpdate({ status: "todo" });
    } else {
      onUpdate({ status: task.status === "todo" ? "in_progress" : "todo" });
    }
  };

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "8px 10px",
        borderRadius: 8,
        background: isDone ? "var(--panel-2)" : "#fff",
        border: isDone ? "1px solid var(--line)" : "1px solid var(--line)",
        boxShadow: hovered ? "0 1px 3px rgba(0,0,0,0.04)" : "none",
        transition: "all 0.12s",
      }}
    >
      {/* Lewa strona: Checkbox + Tytuł */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
        {/* Okrągły checkbox */}
        <button
          type="button"
          onClick={toggleDone}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 18,
            height: 18,
            borderRadius: "50%",
            border: isDone ? "1.5px solid #16a34a" : "1.5px solid var(--text-mute)",
            background: isDone ? "#16a34a" : "transparent",
            cursor: "pointer",
            flexShrink: 0,
            padding: 0,
            color: "#fff",
            transition: "all 0.1s",
          }}
          title={isDone ? "Oznacz jako niewykonane" : "Oznacz jako wykonane"}
        >
          {isDone && (
            <svg width="10" height="10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={4}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          )}
        </button>

        {/* Tytuł zadania (edycja inline) */}
        {editingTitle ? (
          <input
            autoFocus
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveTitle();
              if (e.key === "Escape") { setEditTitle(task.title); setEditingTitle(false); }
            }}
            style={{
              flex: 1,
              border: "none",
              background: "transparent",
              fontSize: 12.5,
              fontFamily: "inherit",
              outline: "none",
              color: "var(--text-strong)",
              padding: 0,
              cursor: "text",
            }}
          />
        ) : (
          <span
            onClick={() => { setEditTitle(task.title); setEditingTitle(true); }}
            title="Kliknij, aby edytować tytuł"
            style={{
              fontSize: 12.5,
              fontWeight: 500,
              color: isDone ? "var(--text-mute)" : "var(--text-strong)",
              textDecoration: isDone ? "line-through" : "none",
              cursor: "text",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              flex: 1,
            }}
          >
            {task.title}
          </span>
        )}
      </div>

      {/* Prawa strona: Badges + Akcje */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {/* Badge statusu - klikalny (rotuje status) */}
        <button
          type="button"
          onClick={cycleStatus}
          style={{
            fontSize: 9.5,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: 0.5,
            padding: "2px 6px",
            borderRadius: 6,
            cursor: "pointer",
            border: "none",
            background: isDone
              ? "var(--panel)"
              : task.status === "in_progress"
              ? "#ffedd5"
              : "#f1f5f9",
            color: isDone
              ? "var(--text-mute)"
              : task.status === "in_progress"
              ? "#b45309"
              : "#475569",
            transition: "all 0.15s",
          }}
          title="Kliknij, aby zmienić status zadania"
        >
          {isDone ? "Gotowe" : task.status === "in_progress" ? "W toku" : "Do zrobienia"}
        </button>

        {/* Termin */}
        {editingDate ? (
          <input
            type="date"
            autoFocus
            defaultValue={dueDateStr}
            onBlur={(e) => {
              const v = e.target.value;
              if (v) onUpdate({ dueDate: parseLocalDateInput(v) });
              else if (task.dueDate) onUpdate({ clearDueDate: true });
              setEditingDate(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setEditingDate(false);
            }}
            style={{
              fontSize: 11,
              border: "1px solid var(--line)",
              borderRadius: 4,
              padding: "1px 5px",
              background: "var(--panel-2)",
              color: "var(--text)",
              fontFamily: "inherit",
            }}
          />
        ) : task.dueDate ? (
          <button
            type="button"
            onClick={() => setEditingDate(true)}
            title="Zmień termin"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 3,
              fontSize: 10.5,
              fontWeight: isOverdue ? 600 : 400,
              color: isOverdue ? "#dc2626" : "var(--text-mute)",
              background: isOverdue ? "#fef2f2" : "var(--panel-2)",
              border: `1px solid ${isOverdue ? "#fecaca" : "var(--line)"}`,
              padding: "1px 6px",
              borderRadius: 4,
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            <svg width="9" height="9" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 9v7.5" />
            </svg>
            {new Date(task.dueDate).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" })}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setEditingDate(true)}
            title="Dodaj termin"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 2,
              fontSize: 10.5,
              color: "var(--text-mute)",
              background: "none",
              border: "1px dashed var(--line)",
              padding: "1px 6px",
              borderRadius: 4,
              cursor: "pointer",
              fontFamily: "inherit",
              opacity: hovered ? 0.7 : 0,
              transition: "opacity 0.15s",
            }}
          >
            Termin
          </button>
        )}

        {/* Przypisana osoba */}
        <span style={{ display: "inline-flex" }}>
          <UserPickerDropdown
            value={task.assignedUserId ?? ""}
            onChange={handleAssigneeChange}
            users={users}
            compact
            currentUserId={currentUserId}
          />
        </span>

        {/* Komentarze / szczegóły */}
        <button
          type="button"
          onClick={onOpenDrawer}
          title="Komentarze i szczegóły zadania"
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "var(--text-mute)",
            padding: "2px",
            borderRadius: 4,
            display: "flex",
            alignItems: "center",
            opacity: hovered ? 0.8 : 0.4,
            transition: "opacity 0.15s",
          }}
        >
          <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m-9.75 0h.008v.008H2.25V12zm.008-3.75h.008v.008H2.258v-.008zM14 6H4a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2V8a2 2 0 00-2-2z" />
          </svg>
        </button>

        {/* Usuń zadanie */}
        <button
          type="button"
          onClick={onRemove}
          title="Usuń zadanie"
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "var(--bad)",
            padding: "2px",
            borderRadius: 4,
            display: "flex",
            alignItems: "center",
            opacity: hovered ? 0.8 : 0,
            transition: "opacity 0.15s",
          }}
        >
          <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function TodoSection({ orderId }: { orderId: Id<"orders"> }) {
  const [activeTab, setActiveTab] = useState<"tasks" | "kitting" | "installation">("tasks");
  const tasks = useQuery(api.orderTasks.listByOrder, { orderId });
  const kittingItems = useQuery(api.stageChecklists.listByOrderStage, {
    orderId,
    stageKey: "kitting",
  });
  const installationItems = useQuery(api.stageChecklists.listByOrderStage, {
    orderId,
    stageKey: "installation",
  });
  const salesUsers = useQuery(api.users.listAssignable) ?? [];
  const me = useQuery(api.users.me);
  const updateTask = useMutation(api.orderTasks.update);
  const removeTask = useMutation(api.orderTasks.remove);

  const taskTemplates = useQuery(api.taskTemplates.list) ?? [];
  const applyTemplate = useMutation(api.taskTemplates.applyToOrder);

  const [createInStatus, setCreateInStatus] = useState<
    "todo" | "in_progress" | "done" | null
  >(null);
  const [openTaskId, setOpenTaskId] = useState<Id<"orderTasks"> | null>(null);

  const openCount = tasks?.filter((t) => t.status !== "done").length ?? 0;
  const kittingDone = kittingItems?.filter((i) => i.done).length ?? 0;
  const kittingTotal = kittingItems?.length ?? 0;
  const installationDone = installationItems?.filter((i) => i.done).length ?? 0;
  const installationTotal = installationItems?.length ?? 0;
  const activeAccentColor =
    activeTab === "kitting"
      ? "#0284c7"
      : activeTab === "installation"
      ? "#059669"
      : "#3b82f6";
  const [now, setNow] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setNow(Date.now());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const sortedTasks = [...(tasks ?? [])].sort((a, b) => {
    const aDone = a.status === "done" ? 1 : 0;
    const bDone = b.status === "done" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity);
  });

  async function handleApplyTemplate(templateId: Id<"taskTemplates">) {
    await applyTemplate({ templateId, orderId });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 4, height: 20, borderRadius: 3, background: activeAccentColor, flexShrink: 0, transition: "background 0.2s" }} />
          <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke={activeAccentColor} strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
          </svg>
          <span style={{ fontSize: 13, fontWeight: 800, color: "var(--text-strong)", textTransform: "uppercase", letterSpacing: 0.6 }}>
            Lista zadań
          </span>
          {activeTab === "tasks" && openCount > 0 && (
            <span style={{
              fontSize: 10, fontWeight: 700,
              background: "#eff6ff", color: "#1d4ed8",
              border: "1px solid #bfdbfe", borderRadius: 10, padding: "1px 7px",
            }}>
              {openCount}
            </span>
          )}
        </div>
        {activeTab === "tasks" && (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {/* Zastosuj szablon (natywny select) */}
          {taskTemplates.length > 0 && (
            <select
              value=""
              aria-label="Zastosuj szablon zadań"
              onChange={(e) => {
                const tplId = e.target.value;
                if (tplId) {
                  void handleApplyTemplate(tplId as Id<"taskTemplates">);
                }
              }}
              style={{
                fontSize: 11,
                padding: "3px 8px",
                borderRadius: 5,
                border: "1px solid var(--line-2)",
                background: "var(--panel)",
                color: "var(--text)",
                cursor: "pointer",
              }}
            >
              <option value="">Zastosuj szablon...</option>
              {taskTemplates.map((tpl) => (
                <option key={tpl._id} value={tpl._id}>
                  {tpl.name} ({tpl.items.length})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setCreateInStatus("todo")}
            className="btn btn-xs"
            style={{ fontSize: 11, padding: "3px 10px", display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            Dodaj zadanie
          </button>
          </div>
        )}
      </div>

      {/* Przełącznik: Lista zadań | Kompletacja | Montaż */}
      <div
        className="inline-flex items-center gap-1 p-1 rounded-lg border self-start"
        style={{
          background: "var(--panel-2, #f1f5f9)",
          borderColor: "var(--line, #e2e8f0)",
        }}
      >
        {(
          [
            {
              key: "tasks" as const,
              label: "Lista zadań",
              dotColor: "#3b82f6",
              badge: openCount > 0 ? String(openCount) : null,
            },
            {
              key: "kitting" as const,
              label: "Kompletacja",
              dotColor: "#0284c7",
              badge: kittingTotal > 0 ? `${kittingDone}/${kittingTotal}` : null,
            },
            {
              key: "installation" as const,
              label: "Montaż",
              dotColor: "#059669",
              badge:
                installationTotal > 0
                  ? `${installationDone}/${installationTotal}`
                  : null,
            },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-all cursor-pointer ${
                isActive ? "bg-white shadow-xs" : "hover:bg-white/60"
              }`}
              style={{
                color: isActive ? "var(--text-strong)" : "var(--text-mute)",
              }}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  background: tab.dotColor,
                  opacity: isActive ? 1 : 0.55,
                }}
              />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className="text-[10px] font-bold px-1.5 py-0.2 rounded-full tabular-nums"
                  style={{
                    background: isActive ? `${tab.dotColor}18` : "rgba(148,163,184,0.16)",
                    color: isActive ? tab.dotColor : "var(--text-mute)",
                  }}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Zawartość aktywnej zakładki */}
      {activeTab === "tasks" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 2 }}>
          {tasks === undefined ? (
            <div style={{ fontSize: 12.5, color: "var(--text-mute)" }}>Ładowanie...</div>
          ) : sortedTasks.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--text-mute)", padding: "12px 14px", borderRadius: 8, background: "var(--panel-2)", border: "1px dashed var(--line)" }}>
              Brak zadań w tym zleceniu. Kliknij „Dodaj zadanie”, aby dodać pierwsze zadanie.
            </div>
          ) : (
            sortedTasks.map((task) => (
              <TodoTaskRow
                key={task._id}
                task={task as KanbanTask}
                users={salesUsers as AssignableUser[]}
                now={now}
                currentUserId={me?._id}
                onRemove={() => void removeTask({ taskId: task._id })}
                onUpdate={(args) => void updateTask({ taskId: task._id, ...args })}
                onOpenDrawer={() => setOpenTaskId(task._id)}
              />
            ))
          )}
        </div>
      ) : (
        <OrderStageChecklist
          orderId={orderId}
          stageKey={activeTab}
          items={activeTab === "kitting" ? kittingItems : installationItems}
        />
      )}

      <TaskDrawer taskId={openTaskId} onClose={() => setOpenTaskId(null)} />
      <CreateOrderTaskDrawer
        orderId={orderId}
        initialStatus={createInStatus}
        onClose={() => setCreateInStatus(null)}
      />
    </div>
  );
}

const tsToDateStr = (ts: number | undefined | null) => {
  if (!ts) return "";
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const dateStrToTs = (str: string) => {
  if (!str) return undefined;
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};



// ── Zamówienia u dostawców — model kamieni milowych ──
type DeliveryField = "orderDate" | "confirmedDate" | "deliveryDate" | "receivedDate";

const DELIVERY_MILESTONES: Array<{
  key: DeliveryField;
  label: string;
  tone: string;
  soft: string;
  border: string;
}> = [
  { key: "orderDate", label: "Zamówienie", tone: "#2563eb", soft: "#eff6ff", border: "#bfdbfe" },
  { key: "confirmedDate", label: "Potwierdzenie", tone: "#7c3aed", soft: "#f5f3ff", border: "#ddd6fe" },
  { key: "deliveryDate", label: "Dostawa", tone: "#b45309", soft: "#fffbeb", border: "#fde68a" },
  { key: "receivedDate", label: "Odbiór", tone: "#15803d", soft: "#f0fdf4", border: "#bbf7d0" },
];

function deliveryStatusBadge(d: { orderDate?: number; confirmedDate?: number; deliveryDate?: number; receivedDate?: number }) {
  if (d.receivedDate) return { label: "Odebrane", bg: "#f0fdf4", fg: "#15803d", border: "#bbf7d0" };
  if (d.confirmedDate) return { label: "Potwierdzone", bg: "#f5f3ff", fg: "#7c3aed", border: "#ddd6fe" };
  if (d.orderDate) return { label: "Zamówione", bg: "#eff6ff", fg: "#1d4ed8", border: "#bfdbfe" };
  return { label: "Oczekuje", bg: "var(--panel-2)", fg: "var(--text-mute)", border: "var(--line)" };
}

// Chip kamienia milowego (widok) — kropka + etykieta + data w jednej linii.
function MilestonePill({
  label,
  tone,
  soft,
  border,
  date,
  fmt,
}: {
  label: string;
  tone: string;
  soft: string;
  border: string;
  date: number | undefined;
  fmt: (ts: number) => string;
}) {
  const set = date != null;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "3px 9px",
        borderRadius: 999,
        background: set ? soft : "var(--panel-2)",
        border: `1px solid ${set ? border : "var(--line)"}`,
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: set ? tone : "var(--line)", flexShrink: 0 }} />
      <span style={{ fontSize: 10, fontWeight: 700, color: set ? tone : "var(--text-mute)" }}>{label}</span>
      <span style={{ fontSize: 11.5, fontWeight: set ? 600 : 400, color: set ? "var(--text-strong)" : "var(--text-mute)" }}>
        {set ? fmt(date) : "—"}
      </span>
    </span>
  );
}

// Kafelek odbioru (widok) — interaktywny, logika jak w /admin/zamowienia-dostawcy:
// brak daty → przycisk „Odebrano” (ustawia dzisiejszą datę); jest data → data + „×”.
function OdbiorMilestone({
  tone,
  soft,
  border,
  date,
  fmt,
  onMark,
  onClear,
  label = "Odbiór",
  buttonLabel = "Odebrano",
  titleClear = "Usuń datę odbioru",
  titleMark = "Oznacz jako odebrane (dzisiejsza data)"
}: {
  tone: string;
  soft: string;
  border: string;
  date: number | undefined;
  fmt: (ts: number) => string;
  onMark: () => void;
  onClear: () => void;
  label?: string;
  buttonLabel?: string;
  titleClear?: string;
  titleMark?: string;
}) {
  const set = date != null;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "3px 9px",
        borderRadius: 999,
        background: set ? soft : "var(--panel-2)",
        border: `1px solid ${set ? border : "var(--line)"}`,
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: set ? tone : "var(--line)", flexShrink: 0 }} />
      <span style={{ fontSize: 10, fontWeight: 700, color: set ? tone : "var(--text-mute)" }}>{label}</span>
      {set ? (
        <>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-strong)" }}>{fmt(date)}</span>
          <button
            type="button"
            onClick={onClear}
            title={titleClear}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "var(--text-mute)",
              padding: 0,
              borderRadius: 4,
            }}
          >
            <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={onMark}
          title={titleMark}
          style={{
            background: "transparent",
            border: "none",
            cursor: "pointer",
            color: "var(--accent)",
            fontSize: 10,
            fontWeight: 600,
            padding: 0,
            textDecoration: "underline",
          }}
        >
          {buttonLabel}
        </button>
      )}
    </span>
  );
}

// Pole daty w trybie edycji z przyciskiem czyszczenia (×).
function EditDateField({
  label,
  tone,
  value,
  onChange,
}: {
  label: string;
  tone: string;
  value: number | undefined;
  onChange: (ts: number | undefined) => void;
}) {
  const set = value != null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <span
        style={{
          fontSize: 9.5,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: 0.5,
          color: set ? tone : "var(--text-mute)",
        }}
      >
        {label}
      </span>
      <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
        <input
          type="date"
          value={tsToDateStr(value)}
          onChange={(e) => onChange(dateStrToTs(e.target.value))}
          style={{
            fontSize: 12.5,
            padding: "4px 26px 4px 8px",
            borderRadius: 6,
            border: `1px solid ${set ? tone + "66" : "var(--line)"}`,
            background: "var(--card)",
            color: set ? "var(--text-strong)" : "var(--text-mute)",
            fontWeight: set ? 600 : 400,
            fontFamily: "inherit",
            width: 138,
          }}
        />
        {set && (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            title="Wyczyść datę"
            style={{
              position: "absolute",
              right: 4,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 17,
              height: 17,
              borderRadius: 4,
              border: "none",
              background: "var(--panel-2)",
              color: "var(--text-mute)",
              cursor: "pointer",
              padding: 0,
            }}
          >
            <svg width="9" height="9" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string; orderId: string }>;
}) {
  const { id, orderId } = use(params);
  const clientId = id as Id<"clients">;
  const orderIdTyped = orderId as Id<"orders">;
  const router = useRouter();

  const statusLabels = useStatusLabels();
  const statuses = useStatuses();
  // Stepper realizacji: statusy order-side (poza reklamacją/ukrytymi), wg kolejności rejestru.
  const visibleStatusOrder = statuses.filter(
    (s) => s.kind === "order" && !s.hidden && s.key !== "complaint",
  );
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const initialTab: Tab =
    rawTab && (ALLOWED_TABS as readonly string[]).includes(rawTab)
      ? (rawTab as Tab)
      : "szczegoly";
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);
  const [selectedDriveFolder, setSelectedDriveFolder] = useState<{ id: string; name: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showClearInstallationConfirm, setShowClearInstallationConfirm] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [showSmsModal, setShowSmsModal] = useState(false);
  const [showAssignDropdown, setShowAssignDropdown] = useState(false);
  const assignDropdownRef = useRef<HTMLDivElement | null>(null);
  const [smsSelectedRecipients, setSmsSelectedRecipients] = useState<
    Set<number>
  >(new Set());
  const [smsCustomPhone, setSmsCustomPhone] = useState("");
  const [sendingAddress, setSendingAddress] = useState(false);
  const [smsError, setSmsError] = useState<string | null>(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenseSearch, setExpenseSearch] = useState("");
  const [showAddCustomExpenseModal, setShowAddCustomExpenseModal] = useState(false);
  const [customExpenseTitle, setCustomExpenseTitle] = useState("");
  const [customExpenseAmount, setCustomExpenseAmount] = useState("");
  const [customExpenseVatRate, setCustomExpenseVatRate] = useState("23");
  const [customExpenseInputMode, setCustomExpenseInputMode] = useState<"brutto" | "netto">("netto");
  const [selectedExpense, setSelectedExpense] = useState<CachedExpense | null>(null);
  const [editExpenseTitle, setEditExpenseTitle] = useState("");
  const [editExpenseAmount, setEditExpenseAmount] = useState("");
  const [editExpenseVatRate, setEditExpenseVatRate] = useState("23");
  const [editExpenseInputMode, setEditExpenseInputMode] = useState<"brutto" | "netto">("brutto");
  const [editExpenseDate, setEditExpenseDate] = useState("");
  const [editExpenseCategory, setEditExpenseCategory] = useState("");
  const [customExpenseDate, setCustomExpenseDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [customExpenseCategory, setCustomExpenseCategory] = useState<string>("");
  const [customExpenseTeamId, setCustomExpenseTeamId] = useState<string>("");
  const [editExpenseTeamId, setEditExpenseTeamId] = useState<string>("");
  
  const calculateNet = (grossVal: string, vatVal: string) => {
    const gross = parseFloat(grossVal);
    if (isNaN(gross) || gross <= 0) return 0;
    if (vatVal === "exempt" || vatVal === "0") return gross;
    const vat = parseFloat(vatVal);
    if (isNaN(vat)) return gross;
    return Math.round((gross / (1 + vat / 100)) * 100) / 100;
  };

  const calculateGross = (netVal: string, vatVal: string) => {
    const net = parseFloat(netVal);
    if (isNaN(net) || net <= 0) return 0;
    if (vatVal === "exempt" || vatVal === "0") return net;
    const vat = parseFloat(vatVal);
    if (isNaN(vat)) return net;
    return Math.round((net * (1 + vat / 100)) * 100) / 100;
  };

  const [reminderInvoiceId, setReminderInvoiceId] =
    useState<Id<"fakturowniaInvoicesCache"> | null>(null);
  const [warningModalText, setWarningModalText] = useState<string | null>(null);

  const client = useQuery(api.clients.getById, { clientId });
  const order = useQuery(api.orders.getById, { orderId: orderIdTyped });
  const events = useQuery(api.events.listByOrder, { orderId: orderIdTyped });
  const assignedInvoices = useQuery(api.fakturownia.listCachedInvoicesByOrder, {
    orderId: orderIdTyped,
  });
  const expenses = useQuery(api.fakturownia.listCachedExpensesByOrder, {
    orderId: orderIdTyped,
  });
  const allInvoices = useQuery(
    api.fakturownia.listCachedInvoices,
  ) as CachedInvoice[] | undefined;
  const allExpenses = useQuery(
    api.fakturownia.listCachedExpenses,
  ) as CachedExpense[] | undefined;
  const fakturowniaConfig = useQuery(api.fakturownia.getConfig);
  const existingComplaint = useQuery(api.complaints.getByOrderId, {
    orderId: orderIdTyped,
  });
  const changeStatus = useMutation(api.orders.changeStatus);
  const assignInvoice = useMutation(api.fakturownia.assignInvoiceToOrder);
  const unassignInvoice = useMutation(api.fakturownia.unassignInvoiceFromOrder);
  const assignExpense = useMutation(api.fakturownia.assignExpense);
  const unassignExpense = useMutation(api.fakturownia.unassignExpense);
  const addCustomExpense = useMutation(api.fakturownia.addCustomExpense);
  const deleteCustomExpense = useMutation(api.fakturownia.deleteCustomExpense);
  const updateCustomExpense = useMutation(api.fakturownia.updateCustomExpense);
  const expenseCategories = useQuery(api.expenseCategories.list);
  const assignCategory = useMutation(api.fakturownia.assignCategory);
  const paymentReminders = useQuery(api.paymentReminders.listByOrder, {
    orderId: orderIdTyped,
  });
  const smsConfig = useQuery(api.sms.getConfig);
  const createOrderFolder = useAction(api.googleDrive.createOrderFolder);
  const deleteOrder = useAction(api.orders.deleteOrder);
  const sendOrderAddressSms = useAction(api.sms.sendOrderAddressSms);
  const me = useQuery(api.users.me);
  const currentUserAuthorName = useMemo(() => {
    const first = me?.firstName?.trim() || "";
    const last = me?.lastName?.trim() || "";
    if (first && last) return `${first} ${last}`;
    const display = me?.displayName?.trim();
    if (display) return display;
    const partial = [first, last].filter(Boolean).join(" ").trim();
    if (partial) return partial;
    return me?.login?.trim() || "Ja";
  }, [me]);
  const isAdmin = me?.role === "admin";
  const assignableUsers = useQuery(api.users.listAssignable) ?? [];
  const assignOrder = useMutation(api.orders.assignOrder);
  const servicesList = useQuery(api.services.list) ?? [];
  const allSuppliers = useQuery(api.suppliers.listActive) ?? [];
  const installationTeams = useQuery(api.installationTeams.listActive) ?? [];
  const updateOrder = useMutation(api.orders.update);
  const updateSupplier = useMutation(api.suppliers.update);
  const refreshOrderNumber = useMutation(api.orders.refreshOrderNumber);
  const setCustomText = useMutation(api.orders.setCustomText);
  const updateDeliveryDate = useMutation(api.orders.updateServiceDeliveryDate);
  const clearInstallationDate = useMutation(api.orders.clearInstallationDate);
  const [editingCustomText, setEditingCustomText] = useState(false);
  const [customTextDraft, setCustomTextDraft] = useState("");
  const [editingLeadSource, setEditingLeadSource] = useState(false);
  const [draftLeadSource, setDraftLeadSource] = useState("");

  useEffect(() => {
    if (order?.leadSource !== undefined) {
      setDraftLeadSource(order.leadSource ?? "");
    }
  }, [order?.leadSource]);

  const handleSaveLeadSource = async () => {
    try {
      const val = draftLeadSource.trim();
      await updateOrder({
        orderId: orderIdTyped,
        leadSource: val ? val : null,
      });
      setEditingLeadSource(false);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Błąd zapisu źródła leada");
    }
  };

  const [editingServices, setEditingServices] = useState(false);
  const [draftServices, setDraftServices] = useState<string[]>([]);
  const [editingDeliverySvc, setEditingDeliverySvc] = useState<string | null>(null);
  const [editingSupplierId, setEditingSupplierId] = useState<Id<"suppliers"> | null>(null);
  const [editingDeliveryIndex, setEditingDeliveryIndex] = useState<number | null>(null);
  const [draftDeliveryEntry, setDraftDeliveryEntry] = useState<{
    serviceName: string;
    supplierId: Id<"suppliers">;
    orderDate?: number;
    confirmedDate?: number;
    deliveryDate?: number;
    receivedDate?: number;
    netAmount?: number;
    notes?: string;
    externalOrderId?: string;
    externalOrderNumber?: string;
    lastCrmNoteSentAt?: number;
    crmNotesHistory?: Array<{
      note: string;
      sentAt: number;
      sentBy?: string;
    }>;
    sentApiFiles?: Array<{
      fileId: string;
      fileName: string;
      fileType: string;
      sentAt: number;
    }>;
    notesFeed?: Array<{
      id: string;
      note: string;
      createdAt: number;
      createdBy?: string;
      createdByName?: string;
      senderType?: "adk" | "exalco";
      sentToCrm?: boolean;
      errorSending?: boolean;
      errorMessage?: string;
      threadId?: string;
      targetRecipient?: "exalco" | "adk";
      attachments?: Array<{
        fileId: string;
        fileName: string;
        fileType?: string;
      }>;
    }>;
    unreadNotesCount?: number;
    selectedProducts?: Array<{
      id: string;
      name: string;
      answers?: Array<{
        questionId: string;
        question: string;
        answer: string;
      }>;
    }>;
  } | null>(null);

  const [newSupplierNoteText, setNewSupplierNoteText] = useState("");
  const [addingSupplierNote, setAddingSupplierNote] = useState(false);
  const [editingCrmNoteId, setEditingCrmNoteId] = useState<string | null>(null);
  const [editingCrmNoteText, setEditingCrmNoteText] = useState("");
  const [crmNoteExpandOverrides, setCrmNoteExpandOverrides] = useState<Record<string, boolean>>({});
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMinimized, setComposeMinimized] = useState(false);
  const [composeMaximized, setComposeMaximized] = useState(false);
  const [chatInputExpanded, setChatInputExpanded] = useState(false);
  const syncFakturowniaInvoices = useAction(api.fakturownia.syncInvoicesFromFakturownia);
  const syncFakturowniaExpenses = useAction(api.fakturownia.syncExpensesFromFakturownia);
  const [syncingFakturownia, setSyncingFakturownia] = useState(false);

  const fakturowniaLastSyncAt = useMemo(() => {
    const invTimes = allInvoices
      ? allInvoices
          .map((i) => i.syncedAt)
          .filter((t): t is number => typeof t === "number" && !isNaN(t) && isFinite(t))
      : [];
    const expTimes = allExpenses
      ? allExpenses
          .map((e) => e.syncedAt)
          .filter((t): t is number => typeof t === "number" && !isNaN(t) && isFinite(t))
      : [];
    const allTimes = [...invTimes, ...expTimes];
    return allTimes.length > 0 ? Math.max(...allTimes) : 0;
  }, [allInvoices, allExpenses]);

  const handleSyncFakturownia = async () => {
    setSyncingFakturownia(true);
    try {
      await Promise.all([
        syncFakturowniaInvoices({}),
        syncFakturowniaExpenses({}),
      ]);
    } catch (e) {
      alert(`Błąd synchronizacji: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSyncingFakturownia(false);
    }
  };


  useEffect(() => {
    if (!showAssignDropdown) return;
    function handleClick(e: MouseEvent) {
      if (!assignDropdownRef.current?.contains(e.target as Node)) {
        setShowAssignDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [showAssignDropdown]);

  if (client === undefined || order === undefined) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-sm text-slate-400">Ladowanie...</div>
      </div>
    );
  }

  if (!client || !order) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-4">
        <div className="text-sm text-slate-500">Nie znaleziono.</div>
        <Link
          href={`/admin/klient/${id}`}
          className="text-sm text-blue-600 hover:underline"
        >
          Wroc do klienta
        </Link>
      </div>
    );
  }

  const statusLabel = statusLabels[order.status] ?? order.status;
  const visibleStatusIndex = visibleStatusOrder.findIndex(
    (s) => s.key === order.status,
  );
  const isComplaint = order.status === "complaint";
  const isArchived = order.status === "archived";
  // Status nie należący do stepu (np. ukryty status własny) — pokazujemy osobny badge.
  const isStatusOutsideTimeline =
    visibleStatusIndex === -1 && !isComplaint && !isArchived;

  async function handleStatusChange(newStatus: string) {
    try {
      await changeStatus({ orderId: orderIdTyped, newStatus });
    } catch (error) {
      console.error("Status change failed:", error);
      setWarningModalText(convexErrorMessage(error, "Nie udało się zmienić statusu."));
    }
  }

  async function handleArchive() {
    if (order?.status === "archived") return;
    try {
      await changeStatus({ orderId: orderIdTyped, newStatus: "archived" });
    } catch (error) {
      console.error("Archive failed:", error);
      setWarningModalText(convexErrorMessage(error, "Błąd archiwizacji zlecenia."));
    }
  }

  async function handleRestore() {
    if (order?.status !== "archived") return;
    try {
      await changeStatus({ orderId: orderIdTyped, newStatus: "completed" });
    } catch (error) {
      console.error("Restore failed:", error);
      setWarningModalText(convexErrorMessage(error, "Błąd przywracania zlecenia."));
    }
  }

  async function handleCreateFolder() {
    setCreatingFolder(true);
    try {
      await createOrderFolder({ orderId: orderIdTyped });
    } catch (error) {
      console.error("Folder creation failed:", error);
    } finally {
      setCreatingFolder(false);
    }
  }

  function openSmsModal() {
    setSmsSelectedRecipients(new Set());
    setSmsCustomPhone("");
    setSmsError(null);
    setShowSmsModal(true);
  }

  async function handleSendAddress() {
    const phones: string[] = [];
    const recipients = smsConfig?.recipients ?? [];
    smsSelectedRecipients.forEach((i) => {
      if (recipients[i]) phones.push(recipients[i].phone);
    });
    const custom = smsCustomPhone.trim();
    if (custom) phones.push(custom);

    if (phones.length === 0) {
      setSmsError(
        "Wybierz co najmniej jednego adresata lub podaj numer telefonu.",
      );
      return;
    }

    setSendingAddress(true);
    setSmsError(null);
    try {
      await sendOrderAddressSms({ orderId: orderIdTyped, recipients: phones });
      setShowSmsModal(false);
    } catch (error) {
      console.error("Błąd wysyłki SMS z adresem zlecenia:", error);
      setSmsError(
        error instanceof Error ? error.message : "Błąd wysyłki SMS",
      );
    } finally {
      setSendingAddress(false);
    }
  }

  async function handleDelete() {
    setDeleteLoading(true);
    try {
      await deleteOrder({ orderId: orderIdTyped });
      router.push(`/admin/klient/${id}`);
    } catch (error) {
      console.error("Order deletion failed:", error);
      setDeleteLoading(false);
      setShowDeleteConfirm(false);
    }
  }

  function startEditServices() {
    setDraftServices(order?.services ?? []);
    setEditingServices(true);
  }

  function cancelEditServices() {
    setEditingServices(false);
    setDraftServices([]);
  }

  function toggleDraftService(name: string) {
    setDraftServices((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name],
    );
  }

  async function saveServices() {
    if (!order) return;
    await updateOrder({
      orderId: orderIdTyped,
      services: draftServices.length > 0 ? draftServices : undefined,
    });
    setEditingServices(false);
    setDraftServices([]);
  }

  function updateDraftSingleField<K extends keyof NonNullable<typeof draftDeliveryEntry>>(
    field: K,
    val: NonNullable<typeof draftDeliveryEntry>[K],
  ) {
    setDraftDeliveryEntry((prev) => (prev ? { ...prev, [field]: val } : prev));
  }

  // Szybki odbiór (jak w /admin/zamowienia-dostawcy): oznacz/wyczyść datę odbioru
  // bezpośrednio z widoku, bez wchodzenia w tryb edycji.
  function markReceived(deliveryIndex: number) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return updateDeliveryDate({ orderId: orderIdTyped, deliveryIndex, field: "receivedDate", value: d.getTime() });
  }
  function clearReceived(deliveryIndex: number) {
    return updateDeliveryDate({ orderId: orderIdTyped, deliveryIndex, field: "receivedDate", value: null });
  }

  function markConfirmed(deliveryIndex: number) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return updateDeliveryDate({ orderId: orderIdTyped, deliveryIndex, field: "confirmedDate", value: d.getTime() });
  }
  function clearConfirmed(deliveryIndex: number) {
    return updateDeliveryDate({ orderId: orderIdTyped, deliveryIndex, field: "confirmedDate", value: null });
  }

  const createdDate = new Date(order._creationTime).toLocaleDateString(
    "pl-PL",
    { day: "2-digit", month: "2-digit", year: "numeric" },
  );
  const fmtLocalDate = (ts: number) =>
    new Date(ts).toLocaleDateString("pl-PL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

  const fmtDateTime = (ts: number) =>
    new Date(ts).toLocaleString("pl-PL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  const minsToHour = (mins: number | undefined) => {
    if (mins == null) return undefined;
    return Math.floor(mins / 60);
  };
  const hourStr = (mins: number | undefined) => {
    const h = minsToHour(mins);
    return h != null ? `${h.toString().padStart(2, "0")}:00` : "";
  };
  const orderNumber = order.name ?? `Zlecenie z ${createdDate}`;
  const projectFileLinks = getProjectFileLinks(order.projectFiles);

  const tabs: Array<{ key: Tab; label: string }> = [
    { key: "szczegoly", label: "Szczegóły" },
    { key: "wycena", label: "Wycena" },
    { key: "dokumenty", label: "Dokumenty" },
    { key: "historia", label: "Historia zdarzeń" },
  ];

  const warrantyEvent = (events ?? []).find(
    (e) => e.type === "status_changed" && e.details?.to === "complaint",
  );



  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* ── Header panel ── */}
      <div className="panel" style={{ overflow: "visible" }}>
        {/* Breadcrumb + actions */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "10px 16px",
            background: "#2c73ff",
            borderBottom: "1px solid rgba(11, 18, 32, 0.15)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12,
              color: "#000000",
            }}
          >
            <Link
              href="/admin"
              style={{ color: "#000000", fontWeight: 600, textDecoration: "none" }}
              onMouseEnter={(e) => { e.currentTarget.style.textDecoration = "underline" }}
              onMouseLeave={(e) => { e.currentTarget.style.textDecoration = "none" }}
            >
              Klienci
            </Link>
            <span style={{ color: "#000000", opacity: 0.7, fontWeight: 700 }}>›</span>
            <Link
              href={`/admin/klient/${id}`}
              style={{
                color: "#000000",
                fontWeight: 600,
                textDecoration: "none",
                fontSize: 12,
              }}
              onMouseEnter={(e) => { e.currentTarget.style.textDecoration = "underline" }}
              onMouseLeave={(e) => { e.currentTarget.style.textDecoration = "none" }}
            >
              {client.clientType === "business" && client.companyName
                ? client.companyName
                : `${client.firstName} ${client.lastName}`}
            </Link>
            <span style={{ color: "#000000", opacity: 0.7, fontWeight: 700 }}>›</span>
            <span style={{ color: "#000000", fontWeight: 700 }}>
              {orderNumber}
            </span>
            <button
              type="button"
              title="Odśwież numer zlecenia (nowy numer z bieżącego miesiąca)"
              onClick={async () => {
                if (!confirm(`Czy na pewno chcesz zmienić numer zlecenia z "${orderNumber}" na nowy numer z bieżącego miesiąca?`)) return;
                try {
                  const result = await refreshOrderNumber({ orderId: orderIdTyped });
                  alert(`Numer zmieniony: ${result.oldName} → ${result.newName}`);
                } catch (err) {
                  alert(`Błąd: ${err instanceof Error ? err.message : String(err)}`);
                }
              }}
              style={{
                background: "rgba(255,255,255,0.35)",
                border: "1px solid rgba(0,0,0,0.15)",
                borderRadius: 4,
                padding: "2px 5px",
                cursor: "pointer",
                fontSize: 11,
                lineHeight: 1,
                color: "#000",
                display: "inline-flex",
                alignItems: "center",
                marginLeft: 4,
              }}
            >
              ↻
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {/* Przypisana osoba */}
            {(() => {
              const assigneesArray = Array.from(new Set([
                ...(order.assignedUserId ? [order.assignedUserId] : []),
                ...(order.assignedUserIds || [])
              ]));
              const assignedUsers = assigneesArray.map(id => assignableUsers.find((u) => u._id === id)).filter(Boolean);
              
              const assignedName = assignedUsers.length === 0
                ? null
                : assignedUsers.length === 1
                ? (assignedUsers[0]!.displayName ?? assignedUsers[0]!.login ?? "")
                : `${assignedUsers.length} osoby`;
              return (
                <div ref={assignDropdownRef} style={{ position: "relative" }}>
                  <button
                    onClick={() => setShowAssignDropdown((v) => !v)}
                    className="btn"
                    style={{
                      fontSize: 11,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: "#ffffff",
                      color: "#000000",
                      border: "1px solid rgba(0, 0, 0, 0.15)",
                      fontWeight: 600,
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
                      {/* Przypisz mnie */}
                      {me && (
                        <button
                          onClick={() => {
                            if (!assigneesArray.includes(me._id)) {
                              void assignOrder({ orderId: orderIdTyped, assignedUserIds: [...assigneesArray, me._id] });
                            }
                          }}
                          style={{
                            display: "block",
                            width: "100%",
                            textAlign: "left",
                            padding: "7px 12px",
                            fontSize: 12,
                            fontWeight: 600,
                            background: "var(--panel-2)",
                            border: "none",
                            borderBottom: "1px solid var(--line)",
                            cursor: "pointer",
                            color: "var(--text)",
                            fontFamily: "inherit",
                          }}
                          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "var(--accent-subtle, #f3e8ff)" }}
                          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "var(--panel-2)" }}
                        >
                          ✓ Przypisz mnie
                        </button>
                      )}
                      {/* Lista użytkowników */}
                      {assignableUsers.map((u) => (
                        <button
                          key={u._id}
                          onClick={() => {
                            if (assigneesArray.includes(u._id)) {
                              void assignOrder({ orderId: orderIdTyped, assignedUserIds: assigneesArray.filter(id => id !== u._id) });
                            } else {
                              void assignOrder({ orderId: orderIdTyped, assignedUserIds: [...assigneesArray, u._id] });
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
                          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "var(--panel-2)" }}
                          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = assigneesArray.includes(u._id) ? "var(--panel-2)" : "transparent" }}
                        >
                          {u.color && (
                            <span style={{ width: 8, height: 8, borderRadius: "50%", background: u.color, flexShrink: 0 }} />
                          )}
                          <span style={{ flex: 1 }}>{u.displayName ?? u.login}</span>
                          {me && u._id === me._id && (
                            <span style={{ fontSize: 10, fontWeight: 600, color: "#2563eb", background: "#eff6ff", borderRadius: 3, padding: "1px 5px", flexShrink: 0 }}>Ty</span>
                          )}
                          {assigneesArray.includes(u._id) && (
                            <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} style={{ color: "#2563eb", flexShrink: 0 }}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                            </svg>
                          )}
                        </button>
                      ))}
                      {/* Usuń przypisanie */}
                      {assigneesArray.length > 0 && (
                        <button
                          onClick={() => {
                            void assignOrder({ orderId: orderIdTyped, assignedUserIds: [] });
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
                          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "#fee2e2" }}
                          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "transparent" }}
                        >
                          Usuń przypisanie
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
            <span style={{ width: 1, height: 14, background: "rgba(0, 0, 0, 0.15)", display: "inline-block" }} />
            {/* Drive CTA */}
            <DriveFolderButton
              folderUrl={order.folderUrl}
              createdAt={order._creationTime}
              onCreate={() => void handleCreateFolder()}
              busy={creatingFolder}
              style={{
                fontSize: 11,
                background: "#ffffff",
                color: "#000000",
                border: "1px solid rgba(0, 0, 0, 0.15)",
                fontWeight: 600,
              }}
            />
            <button
              onClick={openSmsModal}
              className="btn"
              style={{
                fontSize: 11,
                background: "#ffffff",
                color: "#000000",
                border: "1px solid rgba(0, 0, 0, 0.15)",
                fontWeight: 600,
              }}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"
                />
              </svg>
              Wyślij adres
            </button>
            {order.status !== "archived" ? (
              <button
                onClick={() => void handleArchive()}
                className="btn"
                style={{
                  fontSize: 11,
                  background: "#ffffff",
                  color: "#000000",
                  border: "1px solid rgba(0, 0, 0, 0.15)",
                  fontWeight: 600,
                }}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z"
                  />
                </svg>
                Archiwizuj
              </button>
            ) : (
              <button
                onClick={() => void handleRestore()}
                className="btn"
                style={{
                  fontSize: 11,
                  background: "#ffffff",
                  color: "#000000",
                  border: "1px solid rgba(0, 0, 0, 0.15)",
                  fontWeight: 600,
                }}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M16.023 9.348h4.992V4.356M2.985 19.644v-4.992h4.992m0 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
                  />
                </svg>
                Przywróć
              </button>
            )}
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="btn"
              style={{
                fontSize: 11,
                background: "#ffffff",
                color: "var(--bad)",
                border: "1px solid oklch(0.72 0.18 25 / 0.4)",
                fontWeight: 600,
              }}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"
                />
              </svg>
              Usuń
            </button>
          </div>
        </div>

        {/* ── Status pills (nad numerem zlecenia, pod breadcrumb) ── */}
        <div
          style={{
            padding: "10px 20px",
            background: "var(--panel-2)",
            borderBottom: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            gap: 4,
            flexWrap: "wrap",
          }}
        >
          {/* Badge statusu spoza stepu */}
          {isStatusOutsideTimeline && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: "4px 10px",
                borderRadius: 4,
                background: "#eff6ff",
                color: "#1d4ed8",
                border: "1px solid #bfdbfe",
                marginRight: 6,
              }}
            >
              {statusLabel}
            </span>
          )}

          {visibleStatusOrder.map((step, index) => {
            const status = step.key;
            const style = deriveStatusStyle(step.color);
            const isPast =
              visibleStatusIndex > index ||
              isComplaint ||
              isArchived;
            const isCurrent =
              visibleStatusIndex === index && !isArchived;
            const canClick = !isCurrent && !isArchived;
            const prevStep = index > 0 ? visibleStatusOrder[index - 1] : null;
            const prevIsPast = prevStep ? (visibleStatusIndex > index - 1 || isComplaint || isArchived) : false;

            return (
              <div
                key={status}
                style={{ display: "flex", alignItems: "center", gap: 4 }}
              >
                {index > 0 && (
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke={prevIsPast && prevStep ? deriveStatusStyle(prevStep.color).text : "#d1d5db"}
                    strokeWidth={2.5}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 5l7 7-7 7"
                    />
                  </svg>
                )}
                <button
                  onClick={
                    canClick ? () => void handleStatusChange(status) : undefined
                  }
                  disabled={!canClick}
                  title={
                    canClick
                      ? `Zmień status na: ${step.label}`
                      : undefined
                  }
                  style={{
                    padding: "4px 11px",
                    borderRadius: 4,
                    fontSize: 11.5,
                    fontWeight: 600,
                    border: "1px solid",
                    borderColor: isPast
                      ? style.border
                      : isCurrent
                        ? "#fdba74"
                        : "#e5e7eb",
                    background: isPast
                      ? style.bg
                      : isCurrent
                        ? "#fff7ed"
                        : "var(--panel)",
                    color: isPast
                      ? style.text
                      : isCurrent
                        ? "#ea580c"
                        : "#9ca3af",
                    cursor: canClick ? "pointer" : "default",
                    transition: "all 0.15s",
                    fontFamily: "inherit",
                    whiteSpace: "nowrap",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  {isPast && (
                    <svg
                      width="10"
                      height="10"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={3}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                  )}
                  {step.label}
                </button>
              </div>
            );
          })}

          {/* Complaint badge at the end */}
          {isComplaint && (
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#fda4af"
                strokeWidth={2.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 5l7 7-7 7"
                />
              </svg>
              <span
                style={{
                  padding: "4px 11px",
                  borderRadius: 4,
                  fontSize: 11.5,
                  fontWeight: 600,
                  border: "1px solid #fca5a5",
                  background: "#fff1f2",
                  color: "#b91c1c",
                  whiteSpace: "nowrap",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <svg
                  width="10"
                  height="10"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={3}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5 13l4 4L19 7"
                  />
                </svg>
                Reklamacja
              </span>
            </div>
          )}
        </div>


        {/* Title + meta */}
        <div style={{ padding: "14px 20px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "6px 10px",
              marginBottom: 6,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 16,
                flexWrap: "wrap",
                flexBasis: "100%",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <h1
                  style={{
                    fontSize: 18,
                    fontWeight: 700,
                    margin: 0,
                    color: "var(--text-strong)",
                  }}
                >
                  {orderNumber}
                </h1>
                {editingCustomText ? (
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <input
                      autoFocus
                      type="text"
                      value={customTextDraft}
                      onChange={(e) => setCustomTextDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          const val = customTextDraft.trim();
                          if (val) {
                            setCustomText({ orderId: orderIdTyped, customText: val });
                          }
                          setEditingCustomText(false);
                        }
                        if (e.key === "Escape") setEditingCustomText(false);
                      }}
                      onBlur={() => {
                        const val = customTextDraft.trim();
                        if (val) {
                          setCustomText({ orderId: orderIdTyped, customText: val });
                        }
                        setEditingCustomText(false);
                      }}
                      placeholder="Tekst własny zlecenia…"
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        fontFamily: "inherit",
                        padding: "4px 8px",
                        borderRadius: 6,
                        border: "1px solid var(--accent)",
                        background: "var(--panel)",
                        color: "var(--text-strong)",
                        outline: "none",
                        boxShadow: "0 0 0 3px var(--accent-soft)",
                        width: 260,
                      }}
                    />
                  </div>
                ) : order.customText ? (
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "4px 8px 4px 10px",
                      borderRadius: 8,
                      borderLeft: "3px solid var(--accent)",
                      background: "var(--accent-soft)",
                      cursor: "pointer",
                    }}
                    title="Kliknij, aby edytować tekst własny"
                    onClick={() => { setCustomTextDraft(order.customText ?? ""); setEditingCustomText(true); }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        color: "var(--text-strong)",
                        whiteSpace: "nowrap",
                        maxWidth: 300,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {order.customText}
                    </span>
                  </div>
                ) : (
                  <button
                    onClick={() => { setCustomTextDraft(""); setEditingCustomText(true); }}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 4,
                      fontSize: 11.5, fontWeight: 500, color: "var(--text-mute)",
                      background: "transparent", border: "1px dashed var(--line-2)",
                      borderRadius: 6, padding: "3px 8px", cursor: "pointer",
                      fontFamily: "inherit",
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--accent-line)"; e.currentTarget.style.color = "var(--accent)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--line-2)"; e.currentTarget.style.color = "var(--text-mute)"; }}
                  >
                    + Dodaj tekst własny
                  </button>
                )}
                {/* Źródło leada (Od kogo) */}
                {editingLeadSource ? (
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <input
                      autoFocus
                      type="text"
                      value={draftLeadSource}
                      onChange={(e) => setDraftLeadSource(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveLeadSource();
                        if (e.key === "Escape") setEditingLeadSource(false);
                      }}
                      placeholder="np. FB, Polecenie..."
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        fontFamily: "inherit",
                        padding: "3px 8px",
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
                        padding: "3px 7px",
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
                        setDraftLeadSource(order.leadSource ?? "");
                        setEditingLeadSource(false);
                      }}
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "3px 7px",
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
                      setDraftLeadSource(order.leadSource ?? "");
                      setEditingLeadSource(true);
                    }}
                    title="Edytuj źródło leada"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11.5,
                      fontWeight: order.leadSource ? 600 : 500,
                      padding: "3px 8px",
                      borderRadius: 6,
                      border: `1px solid ${order.leadSource ? "var(--line-2)" : "1px dashed var(--line-2)"}`,
                      background: order.leadSource ? "var(--panel-2)" : "transparent",
                      color: order.leadSource ? "var(--text-strong)" : "var(--text-mute)",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <span style={{ color: "#2563eb", fontWeight: 700 }}>Źródło:</span>
                    {order.leadSource ? (
                      <span>{order.leadSource}</span>
                    ) : (
                      <span style={{ fontStyle: "italic", opacity: 0.8 }}>+ Dodaj źródło leada</span>
                    )}
                  </button>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>


                <InvestmentLocation
                  orderId={orderIdTyped}
                  investmentStreet={order.investmentStreet}
                  investmentBuildingNumber={order.investmentBuildingNumber}
                  investmentApartmentNumber={order.investmentApartmentNumber}
                  investmentPostalCode={order.investmentPostalCode}
                  investmentCity={order.investmentCity}
                />

                {/* Podsumowanie terminów montażu z szybkim przejściem do zakładki Montaż */}
                {(() => {
                  const datesCount = order.installationDates?.length ?? ((order.projectEndDate || (order.installationStartDate && order.installationStartDate > 10000000)) ? 1 : 0);
                  if (datesCount === 0) return null;

                  return (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "5px 10px",
                        borderRadius: 10,
                        background: "var(--card)",
                        border: "1px solid var(--line)",
                        fontSize: 12,
                        fontWeight: 600,
                        color: "var(--text-strong)",
                      }}
                    >
                      <span>Montaż: {datesCount} {datesCount === 1 ? "termin" : "terminy"}</span>
                    </span>
                  );
                })()}


              </div>
            </div>
            {isArchived && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 4,
                  background: "#f1f5f9",
                  color: "#64748b",
                  border: "1px solid #e2e8f0",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                Zarchiwizowane
              </span>
            )}
          </div>
        </div>

            {/* Zintegrowana sekcja "Usługi i wycena" */}
            <div style={{ margin: "0 16px 0", padding: "16px 20px", borderRadius: 12, background: "var(--accent-soft)", display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 4, height: 20, borderRadius: 3, background: "var(--accent)", flexShrink: 0 }} />
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="var(--accent)" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.527-.639.856-1.434.938-2.275L15.23 4.28a2.25 2.25 0 00-2.25-2.25H4.28a2.25 2.25 0 00-2.25 2.25v8.702c0 .841.329 1.636.938 2.275l3.03 2.496c.639.527 1.434.856 2.275.938L11.42 15.17z" />
                  </svg>
                  <span style={{ fontSize: 13, fontWeight: 800, color: "var(--text-strong)", textTransform: "uppercase", letterSpacing: 0.6 }}>
                    Usługi i wycena zlecenia
                  </span>
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    onClick={startEditServices}
                    title="Dodaj lub zarządzaj listą usług w zleceniu"
                    className="btn"
                    style={{ fontSize: 11.5, padding: "5px 12px", display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}
                  >
                    <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                    {(order.services ?? []).length > 0 ? "Zarządzaj usługami" : "Dodaj usługi"}
                  </button>


                </div>
              </div>

              {/* Panel wyboru usług z listy */}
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
                    Wybierz usługi przypisane do tego zlecenia
                  </span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {Array.from(new Set([
                      ...servicesList.map((s) => s.name),
                      ...(order.services ?? [])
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

              {/* Kafelki usług i edycja inline (bez modalu) */}
              {(order.services ?? []).length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-mute)", padding: "16px", borderRadius: 10, background: "var(--panel-2)", border: "1px dashed var(--line)", textAlign: "center" }}>
                  Brak przypisanych usług w zleceniu — kliknij przycisk <strong>„Dodaj usługi”</strong> powyżej, aby dodać zakres prac i wprowadzić ich wycenę.
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 14 }}>
                  {(order.services ?? []).map((svcName) => {
                    const f = (order.serviceFinances ?? []).find((x) => x.serviceName === svcName);
                    const earnings = f?.earningsAmount;
                    const days = f?.workDays;
                    const dailyRate = earnings && days && days > 0 ? earnings / days : null;
                    const isEditingThis = editingFinanceSvc === svcName;
                    const displayFinanceInfo = isEditingThis;

                    return (
                      <div
                        key={svcName}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          padding: displayFinanceInfo ? "16px" : "10px 14px",
                          borderRadius: displayFinanceInfo ? 14 : 10,
                          background: "#fff",
                          border: isEditingThis ? "1px solid var(--accent)" : "1px solid var(--line)",
                          boxShadow: isEditingThis ? "0 4px 16px rgba(0,0,0,0.06)" : "0 1px 3px rgba(0,0,0,0.02)",
                          transition: "all 0.15s ease",
                          maxWidth: displayFinanceInfo ? 380 : 260,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <span style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 700, fontSize: displayFinanceInfo ? 14 : 13, color: "var(--text-strong)", minWidth: 0 }}>
                            <span style={{
                              display: "inline-flex", alignItems: "center", justifyContent: "center",
                              width: displayFinanceInfo ? 30 : 24,
                              height: displayFinanceInfo ? 30 : 24,
                              borderRadius: 8,
                              background: "var(--accent-soft)",
                              color: "var(--accent)",
                              flexShrink: 0,
                            }}>
                              <ServiceIcon name={svcName} />
                            </span>
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={svcName}>
                              {svcName}
                            </span>
                          </span>

                          {displayFinanceInfo && !isEditingThis && (
                            <button
                              type="button"
                              onClick={() => startEditFinance(svcName)}
                              style={{
                                fontSize: 11, color: "var(--accent)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4,
                                background: "var(--panel)", padding: "4px 10px", borderRadius: 999, border: "1px solid var(--accent-line)",
                                cursor: "pointer", transition: "all 0.15s",
                                whiteSpace: "nowrap", flexShrink: 0,
                              }}
                              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--accent)"; e.currentTarget.style.color = "#fff"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.background = "var(--panel)"; e.currentTarget.style.color = "var(--accent)"; }}
                            >
                              <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                              </svg>
                              Edytuj stawki
                            </button>
                          )}
                        </div>

                        {displayFinanceInfo && (
                          <>
                            {isEditingThis ? (
                              /* Formularz edycji inline */
                              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                                <div>
                                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--text-mute)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>
                                    Kwota zarobku (przychód) [PLN]
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="np. 12500"
                                    value={draftEarnings}
                                    onChange={(e) => setDraftEarnings(e.target.value)}
                                    style={{
                                      width: "100%", fontSize: 13.5, padding: "7px 10px", borderRadius: 8,
                                      border: "1px solid var(--accent)", background: "var(--panel)", color: "var(--text-strong)",
                                      fontFamily: "monospace", fontWeight: 700,
                                    }}
                                    autoFocus
                                  />
                                </div>

                                <div>
                                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--text-mute)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>
                                    Ilość dni pracy [dni]
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="np. 3 lub 1.5"
                                    value={draftWorkDays}
                                    onChange={(e) => setDraftWorkDays(e.target.value)}
                                    style={{
                                      width: "100%", fontSize: 13.5, padding: "7px 10px", borderRadius: 8,
                                      border: "1px solid var(--accent)", background: "var(--panel)", color: "var(--text-strong)",
                                      fontFamily: "monospace", fontWeight: 700,
                                    }}
                                  />
                                </div>

                                {/* Wyliczona dniówka na żywo */}
                                {(() => {
                                  const eVal = draftEarnings.trim() !== "" ? parseFloat(draftEarnings.replace(",", ".")) : NaN;
                                  const dVal = draftWorkDays.trim() !== "" ? parseFloat(draftWorkDays.replace(",", ".")) : NaN;
                                  const rate = !isNaN(eVal) && !isNaN(dVal) && dVal > 0 ? eVal / dVal : null;
                                  return (
                                    <div style={{ background: "var(--accent-soft)", padding: "8px 12px", borderRadius: 8, border: "1px solid var(--accent-line)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                      <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-strong)" }}>Wyliczona dniówka:</span>
                                      <span style={{ fontSize: 13.5, fontWeight: 700, color: "var(--accent)", fontFamily: "monospace" }}>
                                        {rate !== null ? `${Math.round(rate).toLocaleString("pl-PL")} zł/dzień` : "—"}
                                      </span>
                                    </div>
                                  );
                                })()}

                                <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, marginTop: 4 }}>
                                  <button
                                    type="button"
                                    onClick={() => void saveFinance()}
                                    className="btn primary btn-xs"
                                    style={{ padding: "5px 14px", fontSize: 11.5 }}
                                  >
                                    Zapisz
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelEditFinance}
                                    className="btn btn-xs"
                                    style={{ padding: "5px 12px", fontSize: 11.5 }}
                                  >
                                    Anuluj
                                  </button>
                                </div>
                              </div>
                            ) : (
                              /* Widok zapisanych stawek */
                              <div style={{ marginTop: 12, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, background: "var(--panel-2)", padding: "10px 12px", borderRadius: 10, marginBottom: 10 }}>
                                  <div>
                                    <div style={{ fontSize: 9.5, color: "var(--text-mute)", fontWeight: 700, letterSpacing: 0.5 }}>KWOTA ZAROBKU</div>
                                    <div style={{ fontSize: 13.5, fontWeight: 700, color: earnings ? "var(--ok)" : "var(--text-mute)", fontFamily: "monospace", marginTop: 3 }}>
                                      {earnings ? `${earnings.toLocaleString("pl-PL")} zł` : "—"}
                                    </div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: 9.5, color: "var(--text-mute)", fontWeight: 700, letterSpacing: 0.5 }}>DNI PRACY</div>
                                    <div style={{ fontSize: 13.5, fontWeight: 700, color: days ? "var(--text-strong)" : "var(--text-mute)", fontFamily: "monospace", marginTop: 3 }}>
                                      {days ? `${days} dni` : "—"}
                                    </div>
                                  </div>
                                </div>

                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px dashed var(--line)", paddingTop: 10 }}>
                                  <span style={{ fontSize: 11.5, color: "var(--text-mute)", fontWeight: 600 }}>Wyliczona dniówka:</span>
                                  <span style={{ fontSize: 13.5, fontWeight: 700, color: dailyRate ? "var(--accent)" : "var(--text-mute)", fontFamily: "monospace" }}>
                                    {dailyRate ? `${Math.round(dailyRate).toLocaleString("pl-PL")} zł/dzień` : "—"}
                                  </span>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

        {/* Lista zadań, Zamówienia u dostawców oraz Notatki / Finanse zlecenia */}
        <div className="grid grid-cols-3 gap-4" style={{ padding: "16px 20px" }}>
          {/* Lewa kolumna (1): Lista zadań */}
          <div style={{ background: "var(--accent-soft)", borderRadius: 12, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
            <TodoSection orderId={orderIdTyped} />
          </div>

          {/* Środkowa kolumna (2): Zamówienia u dostawców (Podgląd) */}
          <div style={{ background: "var(--accent-soft)", borderRadius: 12, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ width: 4, height: 20, borderRadius: 3, background: "#f59e0b", flexShrink: 0 }} />
                <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="#f59e0b" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
                </svg>
                <span style={{ fontSize: 13, fontWeight: 800, color: "var(--text-strong)", textTransform: "uppercase", letterSpacing: 0.6 }}>
                  Zamówienia u dostawców
                </span>
              </div>
            </div>

            {(order.services ?? []).length === 0 ? (
              <div style={{ fontSize: 12.5, color: "var(--text-mute)", padding: "10px 12px", borderRadius: 8, background: "var(--panel-2)", border: "1px dashed var(--line)" }}>
                Brak usług w zleceniu.
              </div>
            ) : (
              (order.services ?? []).map((svcName) => {
                const assigned = (order.serviceDeliveries ?? []).filter((x) => x.serviceName === svcName);

                return (
                  <div key={svcName} style={{
                    display: "flex",
                    flexDirection: "column",
                    borderRadius: 10,
                    background: "#fff",
                    border: "1px solid var(--line)",
                    overflow: "hidden",
                  }}>
                    <div style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                      padding: "8px 12px", borderBottom: "1px solid var(--line)",
                      background: "var(--panel-2)",
                    }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <span style={{ width: 4, height: 14, borderRadius: 2, background: "var(--accent)", flexShrink: 0 }} />
                        <span style={{ fontWeight: 700, fontSize: 12.5, color: "var(--text-strong)", textTransform: "uppercase", letterSpacing: 0.4 }}>{svcName}</span>
                      </span>
                    </div>

                    {assigned.length === 0 ? (
                      <div style={{ padding: "8px 12px", fontSize: 12, color: "var(--text-mute)" }}>
                        Brak przypisanych dostawców.
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column" }}>
                        {assigned.map((d, i) => {
                          const supplier = allSuppliers.find((s) => s._id === d.supplierId);
                          const status = deliveryStatusBadge(d);
                          const isOrdered = d.orderDate != null;
                          const isConfirmed = d.confirmedDate != null;
                          const isDelivered = d.receivedDate != null;

                          let rowBg = "transparent";
                          if (!isDelivered) {
                            if (isConfirmed) rowBg = "#f0fdf4";
                            else if (isOrdered) rowBg = "#fffbeb";
                          }

                          return (
                            <div
                              key={`${d.supplierId}:${i}`}
                              style={{
                                display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap",
                                padding: "8px 12px",
                                borderTop: i > 0 ? "1px solid var(--line)" : "none",
                                background: rowBg,
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <span style={{ fontSize: 12.5, fontWeight: 600, color: supplier ? "var(--text-strong)" : "var(--text-mute)" }}>
                                  {supplier?.name ?? "— nieznany dostawca"}
                                </span>
                                <span style={{
                                  fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5,
                                  padding: "2px 7px", borderRadius: 999,
                                  background: status.bg, color: status.fg, border: `1px solid ${status.border}`,
                                  whiteSpace: "nowrap",
                                }}>
                                  {status.label}
                                </span>
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                {DELIVERY_MILESTONES.map((m) => (
                                  <MilestonePill
                                    key={m.key}
                                    label={m.label}
                                    tone={m.tone}
                                    soft={m.soft}
                                    border={m.border}
                                    date={d[m.key]}
                                    fmt={fmtLocalDate}
                                  />
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Prawa kolumna (3): Notatki oraz Finanse zlecenia */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Finanse zlecenia, Rating (Wykres kołowy) & Ekipa montażowa */}
            {(() => {
              const profit = order.profit;
              const workDays = order.workDays;
              const dailyProfit = (profit !== undefined && workDays && workDays > 0) ? Math.round(profit / workDays) : null;

              let rating: number | null = null;
              if (dailyProfit !== null) {
                if (dailyProfit >= 5000) rating = 5;
                else if (dailyProfit >= 4000) rating = 4;
                else if (dailyProfit >= 3000) rating = 3;
                else if (dailyProfit >= 2000) rating = 2;
                else if (dailyProfit >= 1000) rating = 1;
                else if (dailyProfit > 0) rating = 1;
                else rating = 0;
              }

              const C = 251.327; // 2 * PI * 40
              const pct = (rating ?? 0) / 5;
              const filledDash = C * pct;
              const strokeDasharray = `${filledDash} ${C - filledDash}`;

              const ratingColors: Record<number, string> = {
                5: "#10b981", // Zieleń dla najlepszego ratingu 5
                4: "#84cc16", // Limonkowa/Jasna zieleń dla 4
                3: "#3b82f6", // Niebieska dla 3
                2: "#f97316", // Pomarańczowa dla 2
                1: "#ef4444", // Czerwona dla 1
                0: "#94a3b8", // Szara dla 0
              };
              const ringColor = rating !== null ? (ratingColors[rating] ?? "#3b82f6") : "#cbd5e1";

              return (
                <div style={{ background: "var(--accent-soft)", borderRadius: 12, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 4, height: 18, borderRadius: 3, background: "var(--accent)", flexShrink: 0 }} />
                      <span style={{ fontSize: 12.5, fontWeight: 800, color: "var(--text-strong)", textTransform: "uppercase", letterSpacing: 0.5 }}>
                        Finanse i Rating zlecenia
                      </span>
                    </div>
                  </div>

                  {/* Kompaktowa siatka 2-kolumnowa: Rating po lewej, Pola 2x2 po prawej */}
                  <div style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: 10, alignItems: "stretch" }}>
                    
                    {/* Karta Ratingu z wykresem kołowym */}
                    <div
                      style={{
                        background: "var(--card)",
                        borderRadius: 10,
                        border: "1px solid var(--line)",
                        padding: "8px 6px",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justify: "center",
                        gap: 4,
                        textAlign: "center",
                        boxShadow: rating === 5 ? "0 4px 14px rgba(16, 185, 129, 0.15)" : "none",
                      }}
                    >
                      <div style={{ position: "relative", width: 64, height: 64, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <svg width="64" height="64" viewBox="0 0 100 100" style={{ transform: "rotate(-90deg)" }}>
                          <circle cx="50" cy="50" r="40" fill="none" stroke="var(--line)" strokeWidth="10" />
                          {rating !== null && (
                            <circle
                              cx="50"
                              cy="50"
                              r="40"
                              fill="none"
                              stroke={ringColor}
                              strokeWidth="10"
                              strokeDasharray={strokeDasharray}
                              strokeLinecap="round"
                              style={{ transition: "stroke-dasharray 0.5s ease" }}
                            />
                          )}
                        </svg>
                        <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1 }}>
                          <span style={{ fontSize: 18, fontWeight: 900, color: "var(--text-strong)", fontVariantNumeric: "tabular-nums" }}>
                            {rating !== null ? rating : "—"}
                          </span>
                          <span style={{ fontSize: 8, fontWeight: 700, color: "var(--text-mute)", marginTop: 1, textTransform: "uppercase" }}>
                            {rating !== null ? "z 5" : "brak"}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                        {rating !== null ? (
                          <>
                            <div style={{ fontSize: 11, fontWeight: 800, color: ringColor }}>
                              {dailyProfit !== null ? `${dailyProfit.toLocaleString("pl-PL")} zł/d` : "—"}
                            </div>
                            <div style={{ fontSize: 9.5, color: "var(--text-mute)", lineHeight: 1.1 }}>
                              {rating === 5 && "≥ 5k zł/d (Bardzo wysoki)"}
                              {rating === 4 && "≥ 4k zł/d (Wysoki)"}
                              {rating === 3 && "≥ 3k zł/d (Dobry)"}
                              {rating === 2 && "≥ 2k zł/d (Przeciętny)"}
                              {rating === 1 && "≥ 1k zł/d (Niski)"}
                              {rating === 0 && "< 1k zł/d"}
                            </div>
                          </>
                        ) : (
                          <div style={{ fontSize: 9.5, color: "var(--text-mute)", fontStyle: "italic", lineHeight: 1.2 }}>
                            Wpisz dane
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Siatka 2x2 pól finansowych */}
                    <div style={{ background: "var(--card)", padding: 8, borderRadius: 10, border: "1px solid var(--line)", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 10px", alignItems: "center" }}>
                      <InlineEdit
                        label="Koszt (PLN)"
                        suffix=" zł"
                        value={order.cost !== undefined ? String(order.cost) : ""}
                        placeholder="0"
                        onSave={(v) => {
                          const num = v.trim() ? parseFloat(v.replace(/,/g, ".")) : null;
                          if (num !== null && !isNaN(num)) {
                            const newProfit = order.price !== undefined ? order.price - num : order.profit;
                            void updateOrder({ orderId: orderIdTyped, cost: num, profit: newProfit });
                          } else {
                            void updateOrder({ orderId: orderIdTyped, cost: null });
                          }
                        }}
                      />
                      <InlineEdit
                        label="Cena (PLN)"
                        suffix=" zł"
                        value={order.price !== undefined ? String(order.price) : ""}
                        placeholder="0"
                        onSave={(v) => {
                          const num = v.trim() ? parseFloat(v.replace(/,/g, ".")) : null;
                          if (num !== null && !isNaN(num)) {
                            const newProfit = order.cost !== undefined ? num - order.cost : order.profit;
                            void updateOrder({ orderId: orderIdTyped, price: num, profit: newProfit });
                          } else {
                            void updateOrder({ orderId: orderIdTyped, price: null });
                          }
                        }}
                      />
                      {isAdmin && (
                        <InlineEdit
                          label="Zarobek (PLN)"
                          suffix=" zł"
                          value={order.profit !== undefined ? String(order.profit) : ""}
                          placeholder="0"
                          onSave={(v) => {
                            const num = v.trim() ? parseFloat(v.replace(/,/g, ".")) : null;
                            if (num !== null && !isNaN(num)) {
                              void updateOrder({ orderId: orderIdTyped, profit: num });
                            } else {
                              void updateOrder({ orderId: orderIdTyped, profit: null });
                            }
                          }}
                        />
                      )}
                      <InlineEdit
                        label="Dni montażu"
                        suffix=" dni"
                        value={order.workDays !== undefined ? String(order.workDays) : ""}
                        placeholder="np. 2"
                        onSave={(v) => {
                          const num = v.trim() ? parseFloat(v.replace(/,/g, ".")) : null;
                          if (num !== null && !isNaN(num) && num >= 0) {
                            void updateOrder({ orderId: orderIdTyped, workDays: num });
                          } else {
                            void updateOrder({ orderId: orderIdTyped, workDays: null });
                          }
                        }}
                      />
                    </div>
                  </div>


                </div>
              );
            })()}

            {/* Notatki */}
            <div style={{ background: "var(--accent-soft)", borderRadius: 12, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                <span style={{ width: 4, height: 20, borderRadius: 3, background: "#8b5cf6", flexShrink: 0 }} />
                <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="#8b5cf6" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
                </svg>
                <span style={{ fontSize: 13, fontWeight: 800, color: "var(--text-strong)", textTransform: "uppercase", letterSpacing: 0.6 }}>
                  Notatki
                </span>
              </div>
              <Notes clientId={clientId} orderId={orderIdTyped} />
            </div>
          </div>
        </div>

        {/* Czas realizacji */}
        {(() => {
          /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
          const ord = order as any;
          if (!ord.realizationStartDate && !ord.realizationEndDate) return null;
          return (
            <div style={{ margin: "0 16px", padding: "14px 20px", borderRadius: 12, background: "var(--panel)", display: "flex", flexWrap: "wrap", gap: 32 }}>
              {ord.realizationStartDate && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-mute)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 }}>Początek realizacji</div>
                  <div style={{ fontSize: 13, color: "var(--text-strong)", fontWeight: 500 }}>{fmtDateTime(ord.realizationStartDate)}</div>
                </div>
              )}
              {ord.realizationEndDate && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-mute)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 }}>Koniec realizacji</div>
                  <div style={{ fontSize: 13, color: "var(--text-strong)", fontWeight: 500 }}>{fmtDateTime(ord.realizationEndDate)}</div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Tabs */}
        <div style={{ display: "flex", borderTop: "1px solid var(--line)", gap: 2 }}>
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            const activeColor = "var(--accent)";
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                style={{
                  padding: "9px 16px",
                  fontSize: 12.5,
                  fontWeight: isActive ? 600 : 500,
                  color: isActive ? activeColor : "var(--text-mute)",
                  borderTop: "none",
                  borderLeft: "none",
                  borderRight: "none",
                  borderBottom: isActive
                    ? `2px solid ${activeColor}`
                    : "2px solid transparent",
                  marginBottom: -1,
                  background: "none",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  display: "inline-flex",
                  alignItems: "center",
                }}
              >
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Tab: Szczegóły ── */}
      {activeTab === "szczegoly" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>


          {/* Pliki zlecenia — dwa gridy side-by-side (master-detail) */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, alignItems: "stretch" }}>
            <OrderDriveBrowser
              orderId={orderIdTyped}
              rootFolderId={order.folderId}
              previewSide="left"
              title="Foldery zlecenia"
              selectedFolderId={selectedDriveFolder?.id}
              onSelectFolder={setSelectedDriveFolder}
              onFoldersLoaded={(folders) => {
                if (!selectedDriveFolder && folders.length > 0) {
                  setSelectedDriveFolder({ id: folders[0].id, name: folders[0].name });
                }
              }}
            />
            {selectedDriveFolder ? (
              <OrderDriveBrowser
                orderId={orderIdTyped}
                rootFolderId={selectedDriveFolder.id}
                rootFolderName={selectedDriveFolder.name}
                title={`Zawartość: ${selectedDriveFolder.name}`}
                previewSide="right"
              />
            ) : (
              <section
                className="panel"
                style={{
                  padding: 24,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  minHeight: 480,
                  height: "100%",
                  color: "var(--text-mute)",
                  textAlign: "center",
                  gap: 10,
                }}
              >
                <svg
                  style={{ width: 32, height: 32, color: "#d97706", opacity: 0.6 }}
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" />
                </svg>
                <span style={{ fontSize: 13, fontWeight: 500 }}>
                  Wybierz folder z listy po lewej stronie, aby wyświetlić jego zawartość.
                </span>
              </section>
            )}
          </div>


          {/* Szczegóły zlecenia (komentarz, pliki projektu) */}
          {(order.comment ||
            (order.driveProjectFiles && order.driveProjectFiles.length > 0) ||
            projectFileLinks.length > 0) && (
            <CollapsibleSection title="Szczegóły zlecenia">
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {order.comment && (
                  <div>
                    <div className="up mute" style={{ marginBottom: 4 }}>
                      Komentarz
                    </div>
                    <p
                      style={{
                        fontSize: 12,
                        color: "var(--text)",
                        margin: 0,
                        whiteSpace: "pre-wrap",
                        lineHeight: 1.5,
                      }}
                    >
                      {order.comment}
                    </p>
                  </div>
                )}
                {(order.driveProjectFiles?.length ?? projectFileLinks.length) > 0 && (
                  <div>
                    <div className="up mute" style={{ marginBottom: 6 }}>
                      Pliki projektu
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {order.driveProjectFiles?.length
                        ? order.driveProjectFiles.map((f) => (
                            <a
                              key={f.fileId}
                              href={f.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="chip"
                              style={{ textDecoration: "none" }}
                            >
                              {f.name}
                            </a>
                          ))
                        : projectFileLinks.map((url, i) => (
                            <a
                              key={i}
                              href={`${process.env.NEXT_PUBLIC_CONVEX_URL}/api/jotform/file?url=${encodeURIComponent(url)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="chip"
                              style={{ textDecoration: "none" }}
                            >
                              {getFileName(url, i)}
                            </a>
                          ))}
                    </div>
                  </div>
                )}
              </div>
            </CollapsibleSection>
          )}
        </div>
      )}


      {/* ── Tab: Dokumenty ── */}
      {activeTab === "dokumenty" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="panel" style={{ overflow: "hidden" }}>
            <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--line)" }}>
              <span className="up mute">Dokumenty</span>
            </div>
            <div style={{ padding: 16 }}>
              <DocumentCheckboxes
                orderId={orderIdTyped}
                documents={order.documents}
                warrantyDocs={order.warrantyDocs ?? {}}
                clientData={client ?? undefined}
                orderData={order}
              />
            </div>
          </div>
        </div>
      )}


      

      {/* ── Tab: Wycena ── */}
      {activeTab === "wycena" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <SectionCard title="Pozycje zamówienia">
            <OrderLineItems
              orderId={orderIdTyped}
              fakturownia={order.fakturownia}
              invoicePlan={order.invoicePlan}
            />
          </SectionCard>
        </div>
      )}



      {/* ── Tab: Historia zdarzeń ── */}
      {activeTab === "historia" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <SectionCard title="Historia zdarzeń zlecenia">
            <EventTimeline events={events} />
          </SectionCard>
        </div>
      )}

      {/* SMS modal */}
      {showSmsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => {
            if (!sendingAddress) setShowSmsModal(false);
          }}
        >
          <div
            className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl ring-1 ring-gray-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Wyślij adres inwestycji SMS
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">{orderNumber}</p>
              </div>
              <button
                onClick={() => setShowSmsModal(false)}
                disabled={sendingAddress}
                className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40"
              >
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              {(smsConfig?.recipients ?? []).length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-2">
                    Adresaci z listy
                  </p>
                  <div className="space-y-1.5">
                    {(smsConfig?.recipients ?? []).map((r, i) => (
                      <label
                        key={i}
                        className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 cursor-pointer hover:bg-slate-50 transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={smsSelectedRecipients.has(i)}
                          onChange={(e) => {
                            const next = new Set(smsSelectedRecipients);
                            if (e.target.checked) next.add(i);
                            else next.delete(i);
                            setSmsSelectedRecipients(next);
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <div className="min-w-0">
                          <span className="text-sm font-medium text-slate-800">
                            {r.name}
                          </span>
                          <span className="ml-2 font-mono text-xs text-slate-500">
                            {r.phone}
                          </span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="text-xs font-medium text-slate-600 mb-2">
                  Własny numer telefonu
                </p>
                <input
                  type="tel"
                  value={smsCustomPhone}
                  onChange={(e) => setSmsCustomPhone(e.target.value)}
                  placeholder="np. 48515453090"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="mt-1 text-xs text-slate-400">
                  Numer z prefiksem kraju bez &quot;+&quot;, np.{" "}
                  <code className="font-mono">48515453090</code>
                </p>
              </div>

              {smsError && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {smsError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-100 px-5 py-4">
              <button
                onClick={() => setShowSmsModal(false)}
                disabled={sendingAddress}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Anuluj
              </button>
              <button
                onClick={() => void handleSendAddress()}
                disabled={sendingAddress}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                  />
                </svg>
                {sendingAddress ? "Wysyłanie..." : "Wyślij SMS"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Warning/Constraint Alert Modal ("Potykacz") */}
      {warningModalText && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setWarningModalText(null)}
        >
          <div
            className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl ring-1 ring-black/5 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Accent Bar */}
            <div className="bg-amber-500 h-1.5 w-full" />
            
            <div className="p-6">
              <div className="flex items-start gap-4">
                {/* Icon Container */}
                <div className="flex-shrink-0 bg-amber-50 rounded-full p-2.5 text-amber-600">
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                
                {/* Content */}
                <div className="flex-grow min-w-0">
                  <h3 className="text-base font-bold text-slate-900 leading-6">
                    Wymagane wykonanie zadań
                  </h3>
                  <div className="mt-2 text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">
                    {warningModalText}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setWarningModalText(null)}
                  className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-xs font-semibold shadow transition-colors"
                >
                  Rozumiem
                </button>
              </div>
            </div>
          </div>
        </div>
      )}



      {/* Delete modal */}
      {showDeleteConfirm && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0.4)",
            padding: 16,
          }}
        >
          <div
            className="panel"
            style={{ width: "100%", maxWidth: 400, padding: 24 }}
          >
            <h2
              style={{
                fontSize: 16,
                fontWeight: 700,
                margin: "0 0 8px",
                color: "var(--text-strong)",
              }}
            >
              Usunąć zlecenie?
            </h2>
            <p
              style={{
                fontSize: 13,
                color: "var(--text-mute)",
                margin: "0 0 24px",
              }}
            >
              Zostaną usunięte wszystkie dane zlecenia, dokumenty i folder
              Google Drive.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleteLoading}
                className="btn"
              >
                Anuluj
              </button>
              <button
                onClick={() => void handleDelete()}
                disabled={deleteLoading}
                className="btn"
                style={{
                  background: "var(--bad)",
                  color: "#fff",
                  borderColor: "transparent",
                }}
              >
                {deleteLoading ? "Usuwanie…" : "Tak, usuń"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

