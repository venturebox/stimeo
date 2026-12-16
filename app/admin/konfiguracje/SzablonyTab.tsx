"use client";

import { useState, useMemo } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ModalPortal from "@/components/ModalPortal";

const EMPTY_TEMPLATE = {
  type: "custom",
  key: "",
  name: "",
  googleDriveFileId: "",
  fileNamePattern: "",
};

const TEMPLATE_TYPES = [
  ["pomiar", "pomiar", "Pomiar", "Pomiar_{{firstName}}_{{lastName}}_{{city}}"],
  ["umowa", "umowa", "Umowa", "Umowa_{{firstName}}_{{lastName}}_{{city}}"],
  [
    "gwarancja",
    "gwarancja_",
    "Gwarancja",
    "Gwarancja_{{firstName}}_{{lastName}}_{{city}}",
  ],
  [
    "odbior_inwestor",
    "odbior_inwestor",
    "Odbior inwestor",
    "Odbior_{{firstName}}_{{lastName}}_{{city}}",
  ],
  [
    "protokol_montaz",
    "protokol_montaz",
    "Protokol montazu",
    "OdMontazysty_{{firstName}}_{{lastName}}_{{city}}",
  ],
  [
    "faktura",
    "faktura",
    "Faktura",
    "Faktura_{{firstName}}_{{lastName}}_{{city}}",
  ],
  [
    "reklamacja",
    "reklamacja",
    "Reklamacja",
    "Reklamacja_{{firstName}}_{{lastName}}_{{city}}",
  ],
  ["custom", "", "Inny / wlasny", ""],
] as const;

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function SzablonyTab() {
  const templates = useQuery(api.documentTemplates.list);
  const driveConnection = useQuery(api.googleDrive.getConnectionStatus);
  const createTemplate = useMutation(api.documentTemplates.create);
  const deleteTemplate = useMutation(api.documentTemplates.deleteTemplate);
  const listTemplateFiles = useAction(api.googleDrive.listTemplateFiles);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(EMPTY_TEMPLATE);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [availableFiles, setAvailableFiles] = useState<Array<{
    id: string;
    name: string;
  }> | null>(null);
  const [filesLoading, setFilesLoading] = useState(false);
  const [fileSearch, setFileSearch] = useState("");

  const filteredFiles = useMemo(() => {
    if (!availableFiles) return null;
    const query = fileSearch.trim().toLowerCase();
    if (!query) return availableFiles;
    return availableFiles.filter((file) =>
      file.name.toLowerCase().includes(query),
    );
  }, [availableFiles, fileSearch]);

  const handleLoadTemplateFiles = async () => {
    setFilesLoading(true);
    setNotice(null);
    try {
      const files = await listTemplateFiles();
      setAvailableFiles(files);
    } catch (error) {
      setNotice({
        type: "error",
        text: `Blad plikow: ${getErrorMessage(error, "Nieznany blad")}`,
      });
    } finally {
      setFilesLoading(false);
    }
  };

  const openCreateModal = () => {
    setShowModal(true);
    setNotice(null);
    setFileSearch("");
    if (driveConnection?.templatesFolderId && availableFiles === null) {
      void handleLoadTemplateFiles();
    }
  };

  const handleCreate = async () => {
    if (!form.key.trim() || !form.name.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      await createTemplate({
        key: form.key.trim(),
        name: form.name.trim(),
        googleDriveFileId: form.googleDriveFileId.trim() || undefined,
        fileNamePattern:
          form.fileNamePattern.trim() ||
          `${form.key}_{{firstName}}_{{lastName}}_{{city}}`,
        fieldMappings: [],
      });
      setForm(EMPTY_TEMPLATE);
      setShowModal(false);
      setNotice({ type: "success", text: "Szablon zostal utworzony." });
    } catch (error) {
      setNotice({
        type: "error",
        text: `Blad zapisu: ${getErrorMessage(error, "Nieznany blad")}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTypeChange = (type: string) => {
    const selectedType = TEMPLATE_TYPES.find((item) => item[0] === type);
    if (!selectedType) return;
    setForm((current) => ({
      ...current,
      type,
      key: selectedType[1] || current.key,
      name: selectedType[2] || current.name,
      fileNamePattern: selectedType[3] || current.fileNamePattern,
    }));
  };

  const handleDelete = async (id: Id<"documentTemplates">, name: string) => {
    if (!confirm(`Czy na pewno chcesz usunąć szablon "${name}"?`)) return;
    setDeleting(id);
    setNotice(null);
    try {
      await deleteTemplate({ id });
      setNotice({ type: "success", text: `Usunieto szablon „${name}".` });
    } catch (error) {
      setNotice({
        type: "error",
        text: `Blad usuwania: ${getErrorMessage(error, "Nieznany blad")}`,
      });
    } finally {
      setDeleting(null);
    }
  };

  if (templates === undefined) {
    return <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">
            Document Templates
          </p>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-900">
            Szablony dokumentow
          </h2>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Dodaj szablon
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.type === "success"
              ? "border-green-200 bg-green-50 text-green-700"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="space-y-4">
        {templates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="text-base font-medium text-slate-700">
              Brak szablonow dokumentow.
            </p>
            <p className="mt-2 text-sm text-slate-500">
              Zacznij od dodania pierwszego szablonu i podpiecia pliku z
              Google Drive.
            </p>
            <button
              onClick={openCreateModal}
              className="mt-5 inline-flex items-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Dodaj pierwszy szablon
            </button>
          </div>
        ) : (
          templates.map((template) => (
            <div
              key={template._id}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700">
                      {template.key}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        template.isActive
                          ? "bg-green-50 text-green-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {template.isActive ? "Aktywny" : "Nieaktywny"}
                    </span>
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                      v{template.version}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-xl font-bold tracking-tight text-slate-900">
                      {template.name}
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {template.fileNamePattern}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/admin/szablony/${template._id}`}
                    className="inline-flex items-center rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Edytuj mapper
                  </Link>
                  <button
                    onClick={() => handleDelete(template._id, template.name)}
                    disabled={deleting === template._id}
                    className="inline-flex items-center rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    {deleting === template._id ? "Usuwanie..." : "Usun"}
                  </button>
                </div>
              </div>

              <div className="mt-5 grid gap-3 md:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    Google Drive
                  </p>
                  <p className="mt-2 break-all font-mono text-xs text-slate-700">
                    {template.googleDriveFileId ?? "Brak wybranego pliku"}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    Mapowania
                  </p>
                  <p className="mt-2 text-2xl font-black tracking-tight text-slate-900">
                    {template.fieldMappings.length}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    Status integracji
                  </p>
                  <p className="mt-2 text-sm font-medium text-slate-700">
                    {template.googleDriveFileId
                      ? "Gotowy do kopiowania"
                      : "Wymaga wyboru pliku z Drive"}
                  </p>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {showModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
              onClick={() => setShowModal(false)}
            />
            <div className="relative w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="mb-6 flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                    Nowy szablon
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Utworz wpis szablonu, podepnij plik Google Drive i przygotuj
                    nazwe wynikowego dokumentu.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setShowModal(false);
                    setForm(EMPTY_TEMPLATE);
                  }}
                  className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                >
                  Zamknij
                </button>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Typ dokumentu
                  </label>
                  <select
                    value={form.type}
                    onChange={(e) => handleTypeChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {TEMPLATE_TYPES.map((type) => (
                      <option key={type[0]} value={type[0]}>
                        {type[2]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Klucz
                  </label>
                  <input
                    type="text"
                    value={form.key}
                    onChange={(e) => setForm({ ...form, key: e.target.value })}
                    placeholder="np. pomiar"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    disabled={form.type !== "custom" && form.type !== "gwarancja"}
                  />
                  {form.type === "gwarancja" ? (
                    <p className="mt-1 text-xs text-slate-400">
                      Klucz musi zaczynać się od <span className="font-mono">gwarancja_</span>
                    </p>
                  ) : form.type !== "custom" && (
                    <p className="mt-1 text-xs text-slate-400">
                      Klucz wynika z wybranego typu dokumentu.
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Nazwa
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="np. Pomiar 2026/03"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Plik z Google Drive
                  </label>
                  <input
                    type="text"
                    value={form.googleDriveFileId}
                    onChange={(e) =>
                      setForm({ ...form, googleDriveFileId: e.target.value })
                    }
                    placeholder="ID pliku na Google Drive"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                  {driveConnection?.templatesFolderId && (
                    <div className="mt-2 space-y-2">
                      <input
                        type="text"
                        value={fileSearch}
                        onChange={(e) => setFileSearch(e.target.value)}
                        placeholder="Szukaj pliku po nazwie..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => void handleLoadTemplateFiles()}
                        disabled={filesLoading}
                        className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50"
                      >
                        {filesLoading
                          ? "Ladowanie plikow..."
                          : "Pobierz pliki z folderu szablonow"}
                      </button>
                      {filteredFiles && filteredFiles.length > 0 && (
                        <select
                          value={form.googleDriveFileId}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              googleDriveFileId: e.target.value,
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        >
                          <option value="">Wybierz plik z Google Drive...</option>
                          {filteredFiles.map((file) => (
                            <option key={file.id} value={file.id}>
                              {file.name}
                            </option>
                          ))}
                        </select>
                      )}
                      {filteredFiles && filteredFiles.length === 0 && (
                        <p className="text-xs text-slate-500">
                          Brak plikow pasujacych do wyszukiwania.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Wzorzec nazwy pliku
                  </label>
                  <input
                    type="text"
                    value={form.fileNamePattern}
                    onChange={(e) =>
                      setForm({ ...form, fileNamePattern: e.target.value })
                    }
                    placeholder="Pomiar_{{firstName}}_{{lastName}}_{{city}}"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                  <p className="mt-2 text-xs text-slate-500">
                    Jesli zostawisz puste, system wygeneruje domyslny wzorzec z
                    klucza szablonu.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  onClick={() => {
                    setShowModal(false);
                    setForm(EMPTY_TEMPLATE);
                  }}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-800"
                >
                  Anuluj
                </button>
                <button
                  onClick={handleCreate}
                  disabled={saving || !form.key.trim() || !form.name.trim()}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {saving ? "Zapisywanie..." : "Utworz szablon"}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
