import { internalMutation, mutation } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { v } from "convex/values";
import { normalizePhoneForDb } from "./lib/phone";

const BATCH_SIZE = 100;

/**
 * Migracja: ustawia viewType na "table" dla wszystkich rekordów viewConfig
 * które mają przestarzałe wartości ("cards", "kanban").
 *
 * Uruchomienie:
 *   npx convex run migrations:fixViewConfigTypes
 *
 * Po zakończeniu zawęź viewTypeValidator w viewConfig.ts i schema.ts
 * z powrotem do v.literal("table").
 */
export const removeTestSuffixFromOrders = internalMutation({
  args: {
    cursor: v.optional(v.string()),
  },
  returns: v.object({
    processed: v.number(),
    hasMore: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("orders")
      .paginate({ numItems: BATCH_SIZE, cursor: args.cursor ?? null });

    let processed = 0;
    for (const order of result.page) {
      if (order.name && order.name.endsWith("_TEST")) {
        await ctx.db.patch(order._id, { name: order.name.slice(0, -5) });
        processed++;
      }
    }

    if (!result.isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.removeTestSuffixFromOrders,
        { cursor: result.continueCursor },
      );
    }

    return { processed, hasMore: !result.isDone };
  },
});

export const fixViewConfigTypes = internalMutation({
  args: {
    cursor: v.optional(v.string()),
  },
  returns: v.object({
    processed: v.number(),
    hasMore: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("viewConfig")
      .paginate({ numItems: BATCH_SIZE, cursor: args.cursor ?? null });

    let processed = 0;
    for (const doc of result.page) {
      if (doc.viewType !== "table") {
        await ctx.db.patch(doc._id, { viewType: "table" });
        processed++;
      }
    }

    if (!result.isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.fixViewConfigTypes,
        { cursor: result.continueCursor },
      );
    }

    return { processed, hasMore: !result.isDone };
  },
});

export const recalculateCustomExpensesNet = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const expenses = await ctx.db
      .query("fakturowniaExpensesCache")
      .filter((q) => q.eq(q.field("kind"), "custom_expense"))
      .collect();

    let count = 0;
    for (const exp of expenses) {
      if (exp.grossAmount === undefined) continue;
      const netAmount = Math.round((exp.grossAmount / 1.23) * 100) / 100;
      if (exp.netAmount !== netAmount) {
        await ctx.db.patch(exp._id, { netAmount });
        count++;
      }
    }
    return `Zaktualizowano ${count} wydatków własnych.`;
  },
});

export const resetOrderCounter = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const all = await ctx.db.query("orderCounters").collect();
    const counter = all.find((c) => c.year === 2026 && c.month === 5);
    if (counter) {
      await ctx.db.patch(counter._id, { lastNumber: 0 });
      return `Zresetowano: był ${counter.lastNumber}, ustawiono na 0`;
    }
    await ctx.db.insert("orderCounters", { year: 2026, month: 5, lastNumber: 0 });
    return "Nie było licznika — utworzono nowy z lastNumber=0";
  },
});

/**
 * Migracja jednorazowa: zmienia nazwę zlecenia k574vyb70wq0ks7ejb14148rys86324v
 * z "6/05/2026" na "1/05/2026" i ustawia licznik na 1 (następne będzie 2/05/2026).
 *
 * Uruchomienie:
 *   npx convex run migrations:fixFirstMayOrder
 */
export const fixFirstMayOrder = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const orders = await ctx.db.query("orders").collect();
    const order = orders.find((o) => o.name === "6/05/2026");
    if (!order) return "BŁĄD: zlecenie z nazwą '6/05/2026' nie znalezione";

    await ctx.db.patch(order._id, { name: "1/05/2026" });

    const counters = await ctx.db.query("orderCounters").collect();
    const counter = counters.find((c) => c.year === 2026 && c.month === 5);
    if (counter) {
      await ctx.db.patch(counter._id, { lastNumber: 1 });
    } else {
      await ctx.db.insert("orderCounters", { year: 2026, month: 5, lastNumber: 1 });
    }

    return `Zmieniono: "6/05/2026" → "1/05/2026". Licznik 05/2026 → 1 (następne zlecenie: 2/05/2026).`;
  },
});

/**
 * Migracja: usuwa pola trelloCardId i trelloCardUrl z istniejących rekordów.
 *
 * Uruchomienie (jednorazowe):
 *   npx convex run migrations:clearTrelloFields
 *
 * Po zakończeniu usuń pola trelloCardId/trelloCardUrl ze schematu
 * (są oznaczone komentarzem "Legacy — do usunięcia po migracji clearTrelloFields").
 */
// Migracja clearTrelloFields została wykonana — dane są czyste (uruchomiona 2026-05-08).
// Pola trelloCardId/trelloCardUrl zostały usunięte z bazy danych i schematu.

export const migrateOrderDates = internalMutation({
  args: {
    cursor: v.optional(v.string()),
  },
  returns: v.object({
    processed: v.number(),
    hasMore: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("orders")
      .paginate({ numItems: BATCH_SIZE, cursor: args.cursor ?? null });

    let processed = 0;
    for (const order of result.page) {
      const anyOrder = order as any;
      const updates: any = {};
      
      if (anyOrder.productionDate || anyOrder.realizationStartDate) {
        updates.projectStartDate = anyOrder.productionDate ?? anyOrder.realizationStartDate;
      }
      if (anyOrder.completionDate || anyOrder.realizationEndDate) {
        updates.projectEndDate = anyOrder.completionDate ?? anyOrder.realizationEndDate;
      }
      if (anyOrder.installationStart) {
        updates.installationStartDate = anyOrder.installationStart;
      }
      
      updates.productionDate = undefined;
      updates.completionDate = undefined;
      updates.realizationStartDate = undefined;
      updates.realizationEndDate = undefined;
      updates.installationStart = undefined;
      updates.installationEnd = undefined;

      await ctx.db.patch(order._id, updates);
      processed++;
    }

    if (!result.isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.migrateOrderDates,
        { cursor: result.continueCursor },
      );
    }

    return { processed, hasMore: !result.isDone };
  },
});

export const fixInstallationDatesFormat = internalMutation({
  args: {},
  handler: async (ctx) => {
    const orders = await ctx.db.query("orders").collect();
    let count = 0;
    
    for (const order of orders) {
      // Szukamy zleceń, gdzie installationStartDate zapisano jako pełny timestamp (> 10000000)
      if (order.installationStartDate && order.installationStartDate > 10000000) {
        const d = new Date(order.installationStartDate);
        
        // Obliczamy północ w czasie lokalnym (timestamp) - trafia do projectEndDate
        const dateOnly = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        
        // Obliczamy liczbę minut od północy - trafia do installationStartDate
        const minutes = d.getHours() * 60 + d.getMinutes();
        
        await ctx.db.patch(order._id, {
          projectEndDate: dateOnly,
          installationStartDate: minutes,
        });
        count++;
      }
    }
    
    return `Naprawiono format daty dla ${count} zleceń.`;
  }
});

export const backfillKanbanTimestamps = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const now = Date.now();

    // 1. Update orderTasks
    const tasks = await ctx.db
      .query("orderTasks")
      .filter((q) => q.neq(q.field("columnId"), undefined))
      .collect();

    let taskCount = 0;
    for (const task of tasks) {
      if (task.columnChangedAt === undefined) {
        await ctx.db.patch(task._id, { columnChangedAt: now });
        taskCount++;
      }
    }

    // 2. Update orders
    const orders = await ctx.db
      .query("orders")
      .filter((q) => q.neq(q.field("status"), "archived"))
      .collect();

    let orderCount = 0;
    for (const order of orders) {
      if (order.statusChangedAt === undefined) {
        await ctx.db.patch(order._id, { statusChangedAt: now });
        orderCount++;
      }
    }

    // 3. Update pending submissions (opportunities)
    const pendings = await ctx.db
      .query("pendingJotformSubmissions")
      .filter((q) =>
        q.and(
          q.eq(q.field("processed"), false),
          q.neq(q.field("archived"), true),
        ),
      )
      .collect();

    let pendingCount = 0;
    for (const pending of pendings) {
      if (pending.stageChangedAt === undefined) {
        await ctx.db.patch(pending._id, { stageChangedAt: now });
        pendingCount++;
      }
    }

    return `Zaktualizowano: ${taskCount} zadań, ${orderCount} zleceń, ${pendingCount} szans.`;
  },
});

/**
 * Migracja: usuwa przedrostek "ZAM_" z nazwy (numeru) istniejących zleceń w CRM.
 * Prefiks ZAM_ pozostaje wyłącznie przy wysyłce do Fakturowni.
 *
 * Uruchomienie:
 *   npx convex run migrations:stripZamPrefixFromOrders
 */
export const stripZamPrefixFromOrders = internalMutation({
  args: {
    cursor: v.optional(v.string()),
  },
  returns: v.object({
    processed: v.number(),
    hasMore: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("orders")
      .paginate({ numItems: BATCH_SIZE, cursor: args.cursor ?? null });

    let processed = 0;
    for (const order of result.page) {
      if (order.name && /^ZAM_/i.test(order.name)) {
        await ctx.db.patch(order._id, { name: order.name.replace(/^ZAM_/i, "") });
        processed++;
      }
    }

    if (!result.isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.stripZamPrefixFromOrders,
        { cursor: result.continueCursor },
      );
    }

    return { processed, hasMore: !result.isDone };
  },
});

const importClientValidator = v.object({
  clientType: v.optional(v.union(v.literal("individual"), v.literal("business"))),
  firstName: v.string(),
  lastName: v.string(),
  email: v.optional(v.string()),
  phone: v.optional(v.string()),
  nip: v.optional(v.string()),
  companyName: v.optional(v.string()),
  postalCode: v.optional(v.string()),
  city: v.optional(v.string()),
  street: v.optional(v.string()),
  buildingNumber: v.optional(v.string()),
  apartmentNumber: v.optional(v.string()),
  source: v.union(v.literal("jotform"), v.literal("manual")),
  createdBy: v.string(),
});

function normText(val?: string): string {
  return (val ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function normDigits(val?: string): string {
  return (val ?? "").replace(/\D/g, "");
}

export const importClientsBatch = internalMutation({
  args: {
    clients: v.array(importClientValidator),
    delayStepMs: v.optional(v.number()),
  },
  returns: v.object({
    inserted: v.number(),
    skipped: v.number(),
    skippedNames: v.array(v.string()),
  }),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("clients").collect();
    const delayStepMs = args.delayStepMs ?? 500;

    const existingEmails = new Set<string>();
    const existingPhones = new Set<string>();
    const existingNips = new Set<string>();
    const existingNames = new Set<string>();
    const existingCompanies = new Set<string>();

    for (const c of existing) {
      const email = normText(c.email);
      if (email) existingEmails.add(email);
      const phone = normDigits(normalizePhoneForDb(c.phone));
      if (phone.length >= 7) existingPhones.add(phone);
      const nip = normDigits(c.nip);
      if (nip.length >= 9) existingNips.add(nip);
      const fullName = `${normText(c.firstName)} ${normText(c.lastName)}`.trim();
      if (fullName) existingNames.add(fullName);
      const company = normText(c.companyName);
      if (company) existingCompanies.add(company);
    }

    let inserted = 0;
    let skipped = 0;
    const skippedNames: string[] = [];

    for (const item of args.clients) {
      const email = normText(item.email);
      const phoneFormatted = normalizePhoneForDb(item.phone);
      const phoneDigits = normDigits(phoneFormatted);
      const nipDigits = normDigits(item.nip);
      const fullName = `${normText(item.firstName)} ${normText(item.lastName)}`.trim();
      const company = normText(item.companyName);

      const isDuplicate =
        (email !== "" && existingEmails.has(email)) ||
        (phoneDigits.length >= 7 && existingPhones.has(phoneDigits)) ||
        (nipDigits.length >= 9 && existingNips.has(nipDigits)) ||
        (fullName !== "" && existingNames.has(fullName)) ||
        (company !== "" && existingCompanies.has(company));

      if (isDuplicate) {
        skipped++;
        skippedNames.push(fullName || company || email || phoneDigits);
        continue;
      }

      const clientId = await ctx.db.insert("clients", {
        ...(item.clientType !== undefined ? { clientType: item.clientType } : {}),
        firstName: item.firstName.trim(),
        lastName: item.lastName.trim(),
        ...(item.email?.trim() ? { email: item.email.trim() } : {}),
        ...(phoneFormatted ? { phone: phoneFormatted } : {}),
        ...(item.nip?.trim() ? { nip: item.nip.trim() } : {}),
        ...(item.companyName?.trim() ? { companyName: item.companyName.trim() } : {}),
        ...(item.postalCode?.trim() ? { postalCode: item.postalCode.trim() } : {}),
        ...(item.city?.trim() ? { city: item.city.trim() } : {}),
        ...(item.street?.trim() ? { street: item.street.trim() } : {}),
        ...(item.buildingNumber?.trim() ? { buildingNumber: item.buildingNumber.trim() } : {}),
        ...(item.apartmentNumber?.trim() ? { apartmentNumber: item.apartmentNumber.trim() } : {}),
        source: item.source,
        createdBy: item.createdBy,
      });

      await ctx.db.insert("clientEvents", {
        clientId,
        type: "created",
        details: { source: item.source },
        performedBy: item.createdBy,
      });

      await ctx.scheduler.runAfter(inserted * delayStepMs, api.googleDrive.createClientFolder, {
        clientId,
      });

      if (email) existingEmails.add(email);
      if (phoneDigits.length >= 7) existingPhones.add(phoneDigits);
      if (nipDigits.length >= 9) existingNips.add(nipDigits);
      if (fullName) existingNames.add(fullName);
      if (company) existingCompanies.add(company);

      inserted++;
    }

    return { inserted, skipped, skippedNames };
  },
});
