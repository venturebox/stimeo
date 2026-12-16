"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Clock } from "lucide-react";

// --- Dostawcy Tab ---

type ProductQuestionAnswerType =
  | "text"
  | "textarea"
  | "number"
  | "date"
  | "select"
  | "boolean";

const PRODUCT_QUESTION_ANSWER_TYPES: Array<{
  value: ProductQuestionAnswerType;
  label: string;
}> = [
  { value: "text", label: "Krótki tekst" },
  { value: "textarea", label: "Dłuższy tekst" },
  { value: "number", label: "Liczba" },
  { value: "date", label: "Data" },
  { value: "select", label: "Lista wyboru (dropdown)" },
  { value: "boolean", label: "Tak / Nie" },
];

type SupplierProductQuestionItem = {
  id: string;
  question: string;
  answerType?: ProductQuestionAnswerType;
  options?: string[];
};

type SupplierProductItem = {
  id: string;
  name: string;
  isActive: boolean;
  questions?: SupplierProductQuestionItem[];
};

function SupplierProductsEditor({
  products,
  onChange,
}: {
  products: SupplierProductItem[];
  onChange: (next: SupplierProductItem[]) => void;
}) {
  const [newProductName, setNewProductName] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);
  const [newQuestionDrafts, setNewQuestionDrafts] = useState<Record<string, string>>({});
  const [newQuestionTypes, setNewQuestionTypes] = useState<Record<string, ProductQuestionAnswerType>>({});
  const [newQuestionOptions, setNewQuestionOptions] = useState<Record<string, string[]>>({});
  const [newQuestionOptionDrafts, setNewQuestionOptionDrafts] = useState<Record<string, string>>({});
  const [newOptionDrafts, setNewOptionDrafts] = useState<Record<string, string>>({});

  function addProduct() {
    const trimmed = newProductName.trim();
    if (!trimmed) return;
    if (products.some((p) => p.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      setLocalError(`Produkt "${trimmed}" już istnieje na liście`);
      return;
    }
    setLocalError(null);
    onChange([
      ...products,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: trimmed,
        isActive: true,
        questions: [],
      },
    ]);
    setNewProductName("");
  }

  function renameProduct(id: string, name: string) {
    setLocalError(null);
    onChange(products.map((p) => (p.id === id ? { ...p, name } : p)));
  }

  function toggleProductActive(id: string) {
    onChange(products.map((p) => (p.id === id ? { ...p, isActive: !p.isActive } : p)));
  }

  function removeProduct(id: string) {
    setLocalError(null);
    if (expandedProductId === id) setExpandedProductId(null);
    onChange(products.filter((p) => p.id !== id));
  }

  function addDraftOptionForNewQuestion(productId: string) {
    const raw = (newQuestionOptionDrafts[productId] ?? "").trim();
    if (!raw) return;
    setNewQuestionOptions((prev) => {
      const curr = prev[productId] ?? [];
      if (curr.some((o) => o.toLowerCase() === raw.toLowerCase())) return prev;
      return { ...prev, [productId]: [...curr, raw] };
    });
    setNewQuestionOptionDrafts((prev) => ({ ...prev, [productId]: "" }));
  }

  function removeDraftOptionForNewQuestion(productId: string, optIndex: number) {
    setNewQuestionOptions((prev) => ({
      ...prev,
      [productId]: (prev[productId] ?? []).filter((_, idx) => idx !== optIndex),
    }));
  }

  function addQuestionToProduct(productId: string) {
    const raw = (newQuestionDrafts[productId] ?? "").trim();
    if (!raw) return;
    const answerType = newQuestionTypes[productId] ?? "text";
    const draftOpts = newQuestionOptions[productId] ?? [];
    onChange(
      products.map((p) => {
        if (p.id !== productId) return p;
        const currentQuestions = p.questions ?? [];
        return {
          ...p,
          questions: [
            ...currentQuestions,
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              question: raw,
              answerType,
              ...(answerType === "select" ? { options: draftOpts } : {}),
            },
          ],
        };
      })
    );
    setNewQuestionDrafts((prev) => ({ ...prev, [productId]: "" }));
    setNewQuestionOptions((prev) => ({ ...prev, [productId]: [] }));
    setNewQuestionOptionDrafts((prev) => ({ ...prev, [productId]: "" }));
  }

  function updateQuestionText(productId: string, questionId: string, text: string) {
    onChange(
      products.map((p) => {
        if (p.id !== productId) return p;
        return {
          ...p,
          questions: (p.questions ?? []).map((q) =>
            q.id === questionId ? { ...q, question: text } : q
          ),
        };
      })
    );
  }

  function updateQuestionAnswerType(
    productId: string,
    questionId: string,
    answerType: ProductQuestionAnswerType,
  ) {
    onChange(
      products.map((p) => {
        if (p.id !== productId) return p;
        return {
          ...p,
          questions: (p.questions ?? []).map((q) =>
            q.id === questionId
              ? {
                  ...q,
                  answerType,
                  options: answerType === "select" ? (q.options ?? []) : undefined,
                }
              : q,
          ),
        };
      }),
    );
  }

  function addOptionToQuestion(productId: string, questionId: string) {
    const key = `${productId}:${questionId}`;
    const rawOpt = (newOptionDrafts[key] ?? "").trim();
    if (!rawOpt) return;
    onChange(
      products.map((p) => {
        if (p.id !== productId) return p;
        return {
          ...p,
          questions: (p.questions ?? []).map((q) => {
            if (q.id !== questionId) return q;
            const currentOpts = q.options ?? [];
            if (currentOpts.some((o) => o.toLowerCase() === rawOpt.toLowerCase())) {
              return q;
            }
            return { ...q, options: [...currentOpts, rawOpt] };
          }),
        };
      }),
    );
    setNewOptionDrafts((prev) => ({ ...prev, [key]: "" }));
  }

  function removeOptionFromQuestion(productId: string, questionId: string, optIndex: number) {
    onChange(
      products.map((p) => {
        if (p.id !== productId) return p;
        return {
          ...p,
          questions: (p.questions ?? []).map((q) =>
            q.id === questionId
              ? { ...q, options: (q.options ?? []).filter((_, idx) => idx !== optIndex) }
              : q,
          ),
        };
      }),
    );
  }

  function removeQuestionFromProduct(productId: string, questionId: string) {
    onChange(
      products.map((p) => {
        if (p.id !== productId) return p;
        return {
          ...p,
          questions: (p.questions ?? []).filter((q) => q.id !== questionId),
        };
      })
    );
  }

  return (
    <div className="flex flex-col gap-2 pt-2 border-t border-slate-200/80">
      <div className="flex items-center justify-between">
        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Produkty dostawcy ({products.length})
        </label>
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={newProductName}
          onChange={(e) => {
            setNewProductName(e.target.value);
            if (localError) setLocalError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addProduct();
            }
          }}
          placeholder="Nazwa produktu, np. Pergola, Aluprof MB-86..."
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
        />
        <button
          type="button"
          onClick={addProduct}
          disabled={!newProductName.trim()}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          + Dodaj produkt
        </button>
      </div>
      {localError && <p className="text-[11px] font-medium text-red-600">{localError}</p>}
      {products.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {products.map((prod) => {
            const questions = prod.questions ?? [];
            const isExpanded = expandedProductId === prod.id;
            const draftQ = newQuestionDrafts[prod.id] ?? "";
            return (
              <div
                key={prod.id}
                className="flex shrink-0 flex-col rounded-lg border border-slate-200 bg-white overflow-hidden"
              >
                <div className="flex items-center gap-2 px-2.5 py-1.5">
                  <input
                    type="text"
                    value={prod.name}
                    onChange={(e) => renameProduct(prod.id, e.target.value)}
                    className={`flex-1 bg-transparent text-xs font-medium outline-none ${
                      prod.isActive ? "text-slate-800" : "text-slate-400 line-through"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setExpandedProductId(isExpanded ? null : prod.id)}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                      isExpanded || questions.length > 0
                        ? "bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                    title="Ustaw pytania zadawane podczas składania zamówienia dla tego produktu"
                  >
                    ❓ Pytania ({questions.length}) {isExpanded ? "▲" : "▼"}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleProductActive(prod.id)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      prod.isActive
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {prod.isActive ? "Aktywny" : "Nieaktywny"}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeProduct(prod.id)}
                    title="Usuń produkt"
                    className="rounded px-1.5 py-0.5 text-xs font-bold text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    ✕
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/80 px-3 py-2.5 flex flex-col gap-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Pytania do zamówienia dla produktu „{prod.name}”
                    </div>
                    {questions.length === 0 ? (
                      <p className="text-[11px] text-slate-400 italic">
                        Brak pytań dla tego produktu. Dodaj pytanie poniżej.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {questions.map((q, qIdx) => {
                          const qType = q.answerType ?? "text";
                          const optKey = `${prod.id}:${q.id}`;
                          const optDraft = newOptionDrafts[optKey] ?? "";
                          return (
                            <div
                              key={q.id}
                              className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5"
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold text-slate-400 select-none">
                                  {qIdx + 1}.
                                </span>
                                <input
                                  type="text"
                                  value={q.question}
                                  onChange={(e) => updateQuestionText(prod.id, q.id, e.target.value)}
                                  placeholder="Treść pytania..."
                                  className="flex-1 bg-transparent text-xs text-slate-800 outline-none"
                                />
                                <select
                                  value={qType}
                                  onChange={(e) =>
                                    updateQuestionAnswerType(
                                      prod.id,
                                      q.id,
                                      e.target.value as ProductQuestionAnswerType,
                                    )
                                  }
                                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                                  title="Typ odpowiedzi"
                                >
                                  {PRODUCT_QUESTION_ANSWER_TYPES.map((t) => (
                                    <option key={t.value} value={t.value}>
                                      {t.label}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => removeQuestionFromProduct(prod.id, q.id)}
                                  title="Usuń pytanie"
                                  className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-400 hover:bg-red-50 hover:text-red-600"
                                >
                                  ✕
                                </button>
                              </div>

                              {qType === "select" && (
                                <div className="pl-5 pt-1 border-t border-slate-100 flex flex-col gap-1.5">
                                  <div className="text-[10px] font-semibold text-slate-500">
                                    Zdefiniowane odpowiedzi ({(q.options ?? []).length}):
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1">
                                    {(q.options ?? []).length === 0 ? (
                                      <span className="text-[10px] text-amber-700 font-medium">
                                        Dodaj przynajmniej jedną opcję do wyboru:
                                      </span>
                                    ) : (
                                      (q.options ?? []).map((opt, optIdx) => (
                                        <span
                                          key={`${opt}-${optIdx}`}
                                          className="inline-flex items-center gap-1 rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                                        >
                                          <span>{opt}</span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              removeOptionFromQuestion(prod.id, q.id, optIdx)
                                            }
                                            className="text-slate-400 hover:text-red-600 font-bold leading-none"
                                            title="Usuń opcję"
                                          >
                                            ✕
                                          </button>
                                        </span>
                                      ))
                                    )}
                                  </div>
                                  <div className="flex gap-1.5">
                                    <input
                                      type="text"
                                      value={optDraft}
                                      onChange={(e) =>
                                        setNewOptionDrafts((prev) => ({
                                          ...prev,
                                          [optKey]: e.target.value,
                                        }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          addOptionToQuestion(prod.id, q.id);
                                        }
                                      }}
                                      placeholder="Wpisz opcję (np. RAL 7016)..."
                                      className="flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-800"
                                    />
                                    <button
                                      type="button"
                                      disabled={!optDraft.trim()}
                                      onClick={() => addOptionToQuestion(prod.id, q.id)}
                                      className="rounded bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                                    >
                                      + Opcja
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div className="flex gap-1.5 pt-0.5">
                      <input
                        type="text"
                        value={draftQ}
                        onChange={(e) =>
                          setNewQuestionDrafts((prev) => ({
                            ...prev,
                            [prod.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addQuestionToProduct(prod.id);
                          }
                        }}
                        placeholder="Wpisz pytanie, np. Jaki kolor profilu?, Jaki pakiet szybowy?..."
                        className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                      />
                      <select
                        value={newQuestionTypes[prod.id] ?? "text"}
                        onChange={(e) =>
                          setNewQuestionTypes((prev) => ({
                            ...prev,
                            [prod.id]: e.target.value as ProductQuestionAnswerType,
                          }))
                        }
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
                        title="Typ odpowiedzi dla nowego pytania"
                      >
                        {PRODUCT_QUESTION_ANSWER_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => addQuestionToProduct(prod.id)}
                        disabled={!draftQ.trim()}
                        className="rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                      >
                        + Dodaj pytanie
                      </button>
                    </div>
                    {(newQuestionTypes[prod.id] ?? "text") === "select" && (
                      <div className="rounded-md border border-slate-200 bg-white p-2 flex flex-col gap-1.5">
                        <div className="text-[10px] font-semibold text-slate-500">
                          Zdefiniuj odpowiedzi do wyboru ({(newQuestionOptions[prod.id] ?? []).length}):
                        </div>
                        {(newQuestionOptions[prod.id] ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {(newQuestionOptions[prod.id] ?? []).map((opt, optIdx) => (
                              <span
                                key={`${opt}-${optIdx}`}
                                className="inline-flex items-center gap-1 rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                              >
                                <span>{opt}</span>
                                <button
                                  type="button"
                                  onClick={() => removeDraftOptionForNewQuestion(prod.id, optIdx)}
                                  className="text-slate-400 hover:text-red-600 font-bold leading-none"
                                  title="Usuń odpowiedź"
                                >
                                  ✕
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={newQuestionOptionDrafts[prod.id] ?? ""}
                            onChange={(e) =>
                              setNewQuestionOptionDrafts((prev) => ({
                                ...prev,
                                [prod.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                addDraftOptionForNewQuestion(prod.id);
                              }
                            }}
                            placeholder="Wpisz odpowiedź (np. RAL 7016) i naciśnij Enter..."
                            className="flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-800"
                          />
                          <button
                            type="button"
                            disabled={!(newQuestionOptionDrafts[prod.id] ?? "").trim()}
                            onClick={() => addDraftOptionForNewQuestion(prod.id)}
                            className="rounded bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                          >
                            + Odpowiedź
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SuppliersTab() {
  const suppliers = useQuery(api.suppliers.list, { includeInactive: true });
  const createSupplier = useMutation(api.suppliers.create);
  const updateSupplier = useMutation(api.suppliers.update);
  const toggleActive = useMutation(api.suppliers.toggleActive);
  const removeSupplier = useMutation(api.suppliers.remove);

  const [showForm, setShowForm] = useState(false);
  const [formName, setFormName] = useState("");
  const [formLeadTime, setFormLeadTime] = useState("");
  const [formProducts, setFormProducts] = useState<SupplierProductItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await createSupplier({
        name: formName.trim(),
        estimatedLeadTime: formLeadTime.trim() || undefined,
        products: formProducts.length > 0 ? formProducts : undefined,
      });
      setFormName("");
      setFormLeadTime("");
      setFormProducts([]);
      setShowForm(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Błąd zapisu");
    } finally {
      setBusy(false);
    }
  }

  if (suppliers === undefined) {
    return <p className="text-sm text-slate-400">Ładowanie...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Dostawcy</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Zarządzaj dostawcami przypisywanymi do usług, ich produktami oraz przewidywanym czasem realizacji.
          </p>
        </div>
        {!showForm && (
          <button
            onClick={() => setShowForm(true)}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            + Dodaj dostawcę
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Nowy dostawca</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Nazwa *</label>
              <input
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="np. Alco"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Przewidywany czas realizacji</label>
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                value={formLeadTime}
                onChange={(e) => setFormLeadTime(e.target.value)}
                placeholder="np. 14 dni, 3-4 tygodnie"
              />
            </div>
          </div>
          <SupplierProductsEditor products={formProducts} onChange={setFormProducts} />
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !formName.trim()}
              className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
              Dodaj
            </button>
            <button type="button" onClick={() => { setShowForm(false); setFormName(""); setFormLeadTime(""); setFormProducts([]); setError(null); }}
              className="rounded-lg border border-slate-300 px-5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
              Anuluj
            </button>
          </div>
        </form>
      )}

      {suppliers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center">
          <p className="text-sm text-slate-400">Brak dostawców — dodaj pierwszego dostawcę</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Dostawca</th>
                <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Produkty</th>
                <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Czas realizacji</th>
                <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                <th className="w-32" />
              </tr>
            </thead>
            <tbody>
              {[...suppliers].map((s) => (
                <SupplierRow
                  key={s._id}
                  supplier={s}
                  onSave={(id, data) => updateSupplier({ id, ...data })}
                  onToggle={(id) => toggleActive({ id })}
                  onDelete={(id) => removeSupplier({ id })}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SupplierRow({
  supplier,
  onSave,
  onToggle,
  onDelete,
}: {
  supplier: {
    _id: Id<"suppliers">;
    name: string;
    isActive: boolean;
    apiEndpoint?: string;
    apiKey?: string;
    isApiEnabled?: boolean;
    estimatedLeadTime?: string;
    products?: SupplierProductItem[];
  };
  onSave: (
    id: Id<"suppliers">,
    data: {
      name?: string;
      apiEndpoint?: string;
      apiKey?: string;
      isApiEnabled?: boolean;
      estimatedLeadTime?: string;
      products?: SupplierProductItem[];
    }
  ) => Promise<unknown>;
  onToggle: (id: Id<"suppliers">) => Promise<unknown>;
  onDelete: (id: Id<"suppliers">) => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(supplier.name);
  const [draftLeadTime, setDraftLeadTime] = useState(supplier.estimatedLeadTime ?? "");
  const [draftEndpoint, setDraftEndpoint] = useState(supplier.apiEndpoint ?? "");
  const [draftKey, setDraftKey] = useState(supplier.apiKey ?? "");
  const [draftEnabled, setDraftEnabled] = useState(supplier.isApiEnabled ?? false);
  const [draftProducts, setDraftProducts] = useState<SupplierProductItem[]>(supplier.products ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startEditing() {
    setDraftName(supplier.name);
    setDraftLeadTime(supplier.estimatedLeadTime ?? "");
    setDraftEndpoint(supplier.apiEndpoint ?? "");
    setDraftKey(supplier.apiKey ?? "");
    setDraftEnabled(supplier.isApiEnabled ?? false);
    setDraftProducts(supplier.products ?? []);
    setError(null);
    setEditing(true);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave(supplier._id, {
        name: draftName,
        estimatedLeadTime: draftLeadTime.trim() || undefined,
        apiEndpoint: draftEndpoint.trim() || undefined,
        apiKey: draftKey.trim() || undefined,
        isApiEnabled: draftEnabled,
        products: draftProducts,
      });
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Błąd zapisu");
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <tr className="bg-blue-50/70 border-b border-blue-100">
        <td className="px-4 py-4" colSpan={5}>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Nazwa dostawcy</label>
                <input
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-800"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Przewidywany czas realizacji</label>
                <input
                  placeholder="np. 14 dni, 3-4 tygodnie"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 bg-white"
                  value={draftLeadTime}
                  onChange={(e) => setDraftLeadTime(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-bold text-slate-700 bg-white border border-slate-200 px-3 py-1.5 rounded-lg shadow-sm">
                <input
                  type="checkbox"
                  checked={draftEnabled}
                  onChange={(e) => setDraftEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <span>Integracja API aktywna</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-blue-100">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Endpoint API (URL)</label>
                <input
                  placeholder="https://...convex.site/api/partner/orders"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-800 bg-white font-mono"
                  value={draftEndpoint}
                  onChange={(e) => setDraftEndpoint(e.target.value)}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Klucz API (X-Api-Key)</label>
                <input
                  type="password"
                  placeholder="pk_live_..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-800 bg-white font-mono"
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                />
              </div>
            </div>

            <SupplierProductsEditor products={draftProducts} onChange={setDraftProducts} />

            {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={save}
                disabled={busy || !draftName.trim()}
                className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
              >
                Zapisz
              </button>
            </div>
          </div>
        </td>
      </tr>
    );
  }

  const activeProducts = (supplier.products ?? []).filter((p) => p.isActive);

  return (
    <tr className="border-b border-slate-100 hover:bg-slate-50/50">
      <td className="px-4 py-3 text-sm font-semibold text-slate-800">
        <div className="flex items-center gap-2">
          <span>{supplier.name}</span>
          {supplier.isApiEnabled && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full">
              API Active
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3 text-xs text-slate-600">
        {activeProducts.length === 0 ? (
          <span className="text-slate-300">—</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {activeProducts.slice(0, 4).map((p) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700"
              >
                <span>{p.name}</span>
                {p.questions && p.questions.length > 0 && (
                  <span className="rounded bg-blue-100 px-1 py-0.2 text-[9px] font-bold text-blue-700">
                    {p.questions.length} pyt.
                  </span>
                )}
              </span>
            ))}
            {activeProducts.length > 4 && (
              <span className="inline-flex items-center rounded-md bg-slate-50 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                +{activeProducts.length - 4}
              </span>
            )}
          </div>
        )}
      </td>
      <td className="px-4 py-3 text-xs text-slate-600 font-medium">
        {supplier.estimatedLeadTime ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-slate-700 font-medium">
            <Clock className="size-3 text-slate-400" />
            {supplier.estimatedLeadTime}
          </span>
        ) : (
          <span className="text-slate-300">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-xs">
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
            supplier.isActive
              ? "bg-emerald-100 text-emerald-800"
              : "bg-slate-100 text-slate-500"
          }`}
        >
          {supplier.isActive ? "Aktywny" : "Nieaktywny"}
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={startEditing}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            Edytuj
          </button>
          <button
            onClick={() => onToggle(supplier._id)}
            className="text-xs font-semibold text-slate-500 hover:text-slate-700"
          >
            {supplier.isActive ? "Dezaktywuj" : "Aktywuj"}
          </button>
        </div>
      </td>
    </tr>
  );
}
