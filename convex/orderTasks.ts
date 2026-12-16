import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { requireUser, userIdentifier } from "./lib/auth";
import { notifyTaskAssigned } from "./notifications";

async function withAssignee(ctx: Parameters<typeof requireUser>[0], task: Doc<"orderTasks">) {
  const assignedUser = task.assignedUserId
    ? await ctx.db.get(task.assignedUserId)
    : null;

  const assigneesArray = Array.from(new Set([
    ...(task.assignedUserId ? [task.assignedUserId] : []),
    ...(task.assignedUserIds || [])
  ]));
  
  const resolvedAssignees = await Promise.all(assigneesArray.map(async (uid) => {
    const u = await ctx.db.get(uid);
    if (!u) return null;
    return {
      id: u._id,
      name: u.displayName ?? u.email ?? null,
      color: u.color ?? undefined,
    };
  }));
  
  const assignees = resolvedAssignees.filter((u): u is NonNullable<typeof u> => u !== null);

  return {
    ...task,
    assignedUserName: assignedUser?.displayName ?? assignedUser?.email ?? null,
    assignedUserColor: assignedUser?.color ?? undefined,
    assignees,
  };
}

export const listByOrder = query({
  args: { orderId: v.id("orders") },
  handler: async (ctx, { orderId }) => {
    await requireUser(ctx);
    const tasks = await ctx.db
      .query("orderTasks")
      .withIndex("by_order", (q) => q.eq("orderId", orderId))
      .order("asc")
      .collect();

    return Promise.all(tasks.map((task) => withAssignee(ctx, task)));
  },
});

export const listByOpportunity = query({
  args: { opportunityId: v.id("pendingJotformSubmissions") },
  handler: async (ctx, { opportunityId }) => {
    await requireUser(ctx);
    const tasks = await ctx.db
      .query("orderTasks")
      .withIndex("by_opportunity", (q) => q.eq("opportunityId", opportunityId))
      .order("asc")
      .collect();

    return Promise.all(tasks.map((task) => withAssignee(ctx, task)));
  },
});

export const listByComplaint = query({
  args: { complaintId: v.id("complaints") },
  handler: async (ctx, { complaintId }) => {
    await requireUser(ctx);
    const tasks = await ctx.db
      .query("orderTasks")
      .withIndex("by_complaint", (q) => q.eq("complaintId", complaintId))
      .order("asc")
      .collect();

    return Promise.all(tasks.map((task) => withAssignee(ctx, task)));
  },
});

export const create = mutation({
  args: {
    orderId: v.optional(v.id("orders")),
    opportunityId: v.optional(v.id("pendingJotformSubmissions")),
    complaintId: v.optional(v.id("complaints")),
    title: v.string(),
    status: v.optional(
      v.union(v.literal("todo"), v.literal("in_progress"), v.literal("done")),
    ),
    dueDate: v.optional(v.number()),
    assignedUserId: v.optional(v.id("users")), // legacy
    assignedUserIds: v.optional(v.array(v.id("users"))),
    stageKey: v.optional(v.union(v.literal("kitting"), v.literal("production"), v.literal("installation"))),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const setCount = [args.orderId, args.opportunityId, args.complaintId].filter(Boolean).length;
    if (setCount !== 1) {
      throw new ConvexError(
        "Zadanie musi należeć dokładnie do jednego: zlecenia, szansy sprzedaży lub reklamacji.",
      );
    }
    const taskId = await ctx.db.insert("orderTasks", {
      orderId: args.orderId,
      opportunityId: args.opportunityId,
      complaintId: args.complaintId,
      stageKey: args.stageKey,
      title: args.title,
      dueDate: args.dueDate,
      status: args.status ?? "todo",
      assignedUserId: args.assignedUserId,
      assignedUserIds: args.assignedUserIds,
      createdBy: userIdentifier(user),
    });

    const recipientUserIds: Id<"users">[] = [
      ...(args.assignedUserId ? [args.assignedUserId] : []),
      ...(args.assignedUserIds ?? []),
    ];
    if (recipientUserIds.length > 0) {
      await notifyTaskAssigned(ctx, {
        taskId,
        recipientUserIds,
        assignedByUserId: user._id,
      });
    }

    return taskId;
  },
});

export const update = mutation({
  args: {
    taskId: v.id("orderTasks"),
    title: v.optional(v.string()),
    dueDate: v.optional(v.number()),
    clearDueDate: v.optional(v.boolean()),
    status: v.optional(
      v.union(v.literal("todo"), v.literal("in_progress"), v.literal("done")),
    ),
    assignedUserId: v.optional(v.id("users")), // legacy
    assignedUserIds: v.optional(v.array(v.id("users"))),
    priority: v.optional(v.union(v.literal("high"), v.literal("normal"))),
    clearPriority: v.optional(v.boolean()),
    clearAssignee: v.optional(v.boolean()),
    orderId: v.optional(v.id("orders")),
    opportunityId: v.optional(v.id("pendingJotformSubmissions")),
    columnId: v.optional(v.id("taskColumns")),
    clearColumnId: v.optional(v.boolean()),
    archived: v.optional(v.boolean()),
    addedToCalendar: v.optional(v.boolean()),
    position: v.optional(v.number()),
    labelIds: v.optional(v.array(v.id("taskLabels"))),
    stageKey: v.optional(v.union(v.literal("kitting"), v.literal("production"), v.literal("installation"))),
    clearStageKey: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const { taskId, clearDueDate, clearAssignee, clearColumnId, clearStageKey, ...rest } = args;
    const existing = await ctx.db.get(taskId);
    if (!existing) {
      throw new ConvexError("Zadanie nie istnieje.");
    }
    const prevAssignees = new Set<Id<"users">>([
      ...(existing.assignedUserId ? [existing.assignedUserId] : []),
      ...(existing.assignedUserIds ?? []),
    ]);

    const patch: Record<string, unknown> = {};
    if (rest.title !== undefined) patch.title = rest.title;
    if (rest.status !== undefined) {
      patch.status = rest.status;
      // Znacznik realizacji: ustawiamy przy przejściu w "done", czyścimy przy powrocie.
      patch.completedAt = rest.status === "done" ? Date.now() : undefined;
    }
    if (rest.archived !== undefined) {
      patch.archived = rest.archived;
      patch.archivedAt = rest.archived ? Date.now() : undefined;
    }
    if (rest.addedToCalendar !== undefined) patch.addedToCalendar = rest.addedToCalendar;
    if (rest.dueDate !== undefined) patch.dueDate = rest.dueDate;
    if (clearDueDate) patch.dueDate = undefined;
    if (rest.priority !== undefined) patch.priority = rest.priority;
    if (args.clearPriority) patch.priority = undefined;
    if (rest.assignedUserId !== undefined) patch.assignedUserId = rest.assignedUserId;
    if (rest.assignedUserIds !== undefined) patch.assignedUserIds = rest.assignedUserIds;
    if (clearAssignee) {
      patch.assignedUserId = undefined;
      patch.assignedUserIds = undefined;
    }
    if (rest.orderId !== undefined) patch.orderId = rest.orderId;
    if (rest.opportunityId !== undefined) patch.opportunityId = rest.opportunityId;
    if (rest.columnId !== undefined) {
      patch.columnId = rest.columnId;
      patch.columnChangedAt = Date.now();
    }
    if (clearColumnId) {
      patch.columnId = undefined;
      patch.columnChangedAt = undefined;
    }
    if (rest.position !== undefined) patch.position = rest.position;
    if (rest.labelIds !== undefined) patch.labelIds = rest.labelIds;
    if (rest.stageKey !== undefined) patch.stageKey = rest.stageKey;
    if (clearStageKey) patch.stageKey = undefined;
    await ctx.db.patch(taskId, patch);

    if (!clearAssignee && (rest.assignedUserId !== undefined || rest.assignedUserIds !== undefined)) {
      const incomingIds: Id<"users">[] = [
        ...(rest.assignedUserId ? [rest.assignedUserId] : []),
        ...(rest.assignedUserIds ?? []),
      ];
      const newlyAssigned = incomingIds.filter((id) => !prevAssignees.has(id));
      if (newlyAssigned.length > 0) {
        await notifyTaskAssigned(ctx, {
          taskId,
          recipientUserIds: newlyAssigned,
          assignedByUserId: user._id,
        });
      }
    }
  },
});

export const applyDefaultStageChecklist = mutation({
  args: {
    orderId: v.id("orders"),
    stageKey: v.union(v.literal("kitting"), v.literal("production"), v.literal("installation")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const order = await ctx.db.get(args.orderId);
    if (!order) throw new ConvexError("Zlecenie nie znalezione.");

    const DEFAULT_CHECKLISTS: Record<
      "kitting" | "production" | "installation",
      string[]
    > = {
      kitting: [
        "Zamówienie profili i akcesoriów systemowych",
        "Weryfikacja terminu dostawy pakietów szybowych",
        "Kompletacja okuć, uszczelek i łączników",
        "Kontrola jakości komponentów przed przekazaniem do produkcji",
      ],
      production: [
        "Cięcie i zbrojenie profili",
        "Zgrzewanie i frezowanie naroży",
        "Szklenie i klinowanie pakietów szybowych",
        "Okucie i wstępna regulacja skrzydeł",
        "Kontrola jakościowa i pakowanie do transportu",
      ],
      installation: [
        "Weryfikacja gotowości otworów na budowie z klientem",
        "Załadunek stolarki i zabezpieczenie transportu",
        "Montaż stolarki z warstwowym uszczelnieniem",
        "Końcowa regulacja okuć i test działania",
        "Podpisanie protokołu odbioru prac montażowych",
      ],
    };

    const items = DEFAULT_CHECKLISTS[args.stageKey];
    const createdBy = userIdentifier(user);

    const existingTasks = await ctx.db
      .query("orderTasks")
      .withIndex("by_order", (q) => q.eq("orderId", args.orderId))
      .collect();

    const existingTitles = new Set(
      existingTasks
        .filter((t) => t.stageKey === args.stageKey)
        .map((t) => t.title.trim().toLowerCase()),
    );

    for (const title of items) {
      if (!existingTitles.has(title.trim().toLowerCase())) {
        await ctx.db.insert("orderTasks", {
          orderId: args.orderId,
          stageKey: args.stageKey,
          title,
          status: "todo",
          createdBy,
        });
      }
    }
  },
});

export const reorder = mutation({
  args: {
    updates: v.array(
      v.object({
        taskId: v.id("orderTasks"),
        position: v.number(),
        dueDate: v.optional(v.number()),
        clearDueDate: v.optional(v.boolean()),
        columnId: v.optional(v.id("taskColumns")),
        clearColumnId: v.optional(v.boolean()),
      }),
    ),
  },
  handler: async (ctx, { updates }) => {
    await requireUser(ctx);
    for (const item of updates) {
      const patch: Record<string, unknown> = { position: item.position };
      if (item.dueDate !== undefined) patch.dueDate = item.dueDate;
      if (item.clearDueDate) patch.dueDate = undefined;
      if (item.columnId !== undefined) {
        patch.columnId = item.columnId;
        patch.columnChangedAt = Date.now();
      }
      if (item.clearColumnId) {
        patch.columnId = undefined;
        patch.columnChangedAt = undefined;
      }
      await ctx.db.patch(item.taskId, patch);
    }
  },
});

export const remove = mutation({
  args: { taskId: v.id("orderTasks") },
  handler: async (ctx, { taskId }) => {
    await requireUser(ctx);
    // Usuń powiązane komentarze, by nie zostały osierocone
    const comments = await ctx.db
      .query("taskComments")
      .withIndex("by_task", (q) => q.eq("taskId", taskId))
      .collect();
    await Promise.all(comments.map((c) => ctx.db.delete(c._id)));
    await ctx.db.delete(taskId);
  },
});
