import { convexTest } from "convex-test";
import { expect, test, describe } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { formatLocalDateInput, parseLocalDateInput } from "../../lib/dateUtils";
import { getWeekBoundaries, resolveTaskColumnKey } from "../../lib/taskColumnRouting";

type TestRuntime = ReturnType<typeof convexTest>;

async function setupAuthContext(t: TestRuntime, role: "admin" | "sales" | "montaz" = "admin") {
  const userId = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      email: `${role}@example.pl`,
      displayName: `${role.toUpperCase()} User`,
      role,
      isActive: true,
    });
  });
  return { asUser: t.withIdentity({ subject: userId }), userId };
}

describe("Dashboard Kanban & Tasks", () => {
  test("dateUtils correctly formats and parses local dates without timezone shift", () => {
    const timestamp = parseLocalDateInput("2026-11-04");
    const d = new Date(timestamp);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(10); // November is 10 (0-indexed)
    expect(d.getDate()).toBe(4);
    expect(d.getHours()).toBe(0);

    const formatted = formatLocalDateInput(timestamp);
    expect(formatted).toBe("2026-11-04");
  });

  test("createTask and dashboardTasks.list returns created tasks", async () => {
    const t = convexTest(schema);
    const { asUser, userId } = await setupAuthContext(t, "admin");

    const taskId = await asUser.mutation(api.dashboardTasks.adminCreate, {
      title: "Test Task 1",
      status: "todo",
      assignedUserId: userId,
      dueDate: parseLocalDateInput("2026-11-04"),
    });

    const tasks = await asUser.query(api.dashboardTasks.list, { filter: "all" });
    expect(tasks.length).toBe(1);
    expect(tasks[0]._id).toBe(taskId);
    expect(tasks[0].title).toBe("Test Task 1");
    expect(tasks[0].assignedUserId).toBe(userId);
    expect(tasks[0].dueDate).toBe(parseLocalDateInput("2026-11-04"));
  });

  test("reorder mutation atomically updates positions and dates", async () => {
    const t = convexTest(schema);
    const { asUser, userId } = await setupAuthContext(t, "admin");

    const t1 = await asUser.mutation(api.dashboardTasks.adminCreate, {
      title: "Task 1",
      status: "todo",
      assignedUserId: userId,
    });
    const t2 = await asUser.mutation(api.dashboardTasks.adminCreate, {
      title: "Task 2",
      status: "todo",
      assignedUserId: userId,
    });

    const targetDate = parseLocalDateInput("2026-11-05");
    await asUser.mutation(api.orderTasks.reorder, {
      updates: [
        { taskId: t2, position: 0, dueDate: targetDate, clearColumnId: true },
        { taskId: t1, position: 1000 },
      ],
    });

    const tasks = await asUser.query(api.dashboardTasks.list, { filter: "all" });
    const task1 = tasks.find((x) => x._id === t1);
    const task2 = tasks.find((x) => x._id === t2);

    expect(task2?.position).toBe(0);
    expect(task2?.dueDate).toBe(targetDate);
    expect(task2?.columnId).toBeUndefined();

    expect(task1?.position).toBe(1000);
  });

  test("marking task as done sets completedAt and can be archived", async () => {
    const t = convexTest(schema);
    const { asUser, userId } = await setupAuthContext(t, "admin");

    const taskId = await asUser.mutation(api.dashboardTasks.adminCreate, {
      title: "Task to complete",
      status: "todo",
      assignedUserId: userId,
    });

    await asUser.mutation(api.orderTasks.update, {
      taskId,
      status: "done",
    });

    let tasks = await asUser.query(api.dashboardTasks.list, { filter: "all" });
    expect(tasks[0].status).toBe("done");
    expect(tasks[0].completedAt).toBeDefined();

    await asUser.mutation(api.orderTasks.update, {
      taskId,
      archived: true,
    });

    tasks = await asUser.query(api.dashboardTasks.list, { filter: "all" });
    expect(tasks[0].archived).toBe(true);
    expect(tasks[0].archivedAt).toBeDefined();
  });

  test("admin can assign and clear systemType on a task column", async () => {
    const t = convexTest(schema);
    const { asUser } = await setupAuthContext(t, "admin");

    const colId = await asUser.mutation(api.taskColumns.create, {
      title: "Moja lista",
      color: "#4abbc3",
    });

    await asUser.mutation(api.taskColumns.setSystemType, {
      columnId: colId,
      systemType: "monday",
    });

    let cols = await asUser.query(api.taskColumns.list, {});
    expect(cols.find((c) => c._id === colId)?.systemType).toBe("monday");

    await asUser.mutation(api.taskColumns.setSystemType, {
      columnId: colId,
      systemType: null,
    });

    cols = await asUser.query(api.taskColumns.list, {});
    expect(cols.find((c) => c._id === colId)?.systemType).toBeUndefined();
  });

  test("setSystemType rejects duplicate systemType across columns", async () => {
    const t = convexTest(schema);
    const { asUser } = await setupAuthContext(t, "admin");

    const col1 = await asUser.mutation(api.taskColumns.create, {
      title: "Lista 1",
      color: "#4abbc3",
    });
    const col2 = await asUser.mutation(api.taskColumns.create, {
      title: "Lista 2",
      color: "#4abbc3",
    });

    await asUser.mutation(api.taskColumns.setSystemType, {
      columnId: col1,
      systemType: "tuesday",
    });

    await expect(
      asUser.mutation(api.taskColumns.setSystemType, {
        columnId: col2,
        systemType: "tuesday",
      }),
    ).rejects.toThrow("Lista 1");
  });

  test("setSystemType forbids non-admin users", async () => {
    const t = convexTest(schema);
    const { asUser: asAdmin } = await setupAuthContext(t, "admin");
    const { asUser: asSales } = await setupAuthContext(t, "sales");

    const colId = await asAdmin.mutation(api.taskColumns.create, {
      title: "Lista 1",
      color: "#4abbc3",
    });

    await expect(
      asSales.mutation(api.taskColumns.setSystemType, {
        columnId: colId,
        systemType: "wednesday",
      }),
    ).rejects.toThrow("Forbidden");
  });

  test("future-week dueDate routes exclusively to todo_list and moves to weekday when new week begins", () => {
    const groupedCol: Record<string, unknown[]> = {
      col_mon: [],
      col_tue: [],
      col_wed: [],
      col_thu: [],
      col_fri: [],
      col_this_week: [],
      col_next_week: [],
      col_todo: [],
    };
    const sysColIds: Record<string, string> = {
      monday: "col_mon",
      tuesday: "col_tue",
      wednesday: "col_wed",
      thursday: "col_thu",
      friday: "col_fri",
      this_week: "col_this_week",
      next_week: "col_next_week",
      todo_list: "col_todo",
    };

    const weekOfNov30 = new Date(2026, 10, 30, 15, 0, 0); // Monday 30.11.2026
    const weekOfDec7 = new Date(2026, 11, 7, 9, 0, 0);    // Monday 07.12.2026

    const taskDec7 = { dueDate: parseLocalDateInput("2026-12-07") };
    const taskDec9 = { dueDate: parseLocalDateInput("2026-12-09") };

    // During week of 30.11, next-week tasks must land in todo_list (even when next_week column exists)
    expect(resolveTaskColumnKey(taskDec7, groupedCol, sysColIds, weekOfNov30)).toBe("col_todo");
    expect(resolveTaskColumnKey(taskDec9, groupedCol, sysColIds, weekOfNov30)).toBe("col_todo");

    // Once week of 07.12 arrives, they automatically route to their specific weekday columns
    expect(resolveTaskColumnKey(taskDec7, groupedCol, sysColIds, weekOfDec7)).toBe("col_mon");
    expect(resolveTaskColumnKey(taskDec9, groupedCol, sysColIds, weekOfDec7)).toBe("col_wed");
  });

  test("getWeekBoundaries uses calendar arithmetic safe across DST transitions", () => {
    // Week containing DST transition (last Sunday of March 2026: 29.03.2026)
    const dstWeek = new Date(2026, 2, 25, 12, 0, 0); // Wednesday 25.03.2026
    const { mon, nextMon } = getWeekBoundaries(dstWeek);

    const monDate = new Date(mon);
    const nextMonDate = new Date(nextMon);
    expect(monDate.getHours()).toBe(0);
    expect(nextMonDate.getHours()).toBe(0);
    expect(nextMonDate.getFullYear()).toBe(2026);
    expect(nextMonDate.getMonth()).toBe(2);
    expect(nextMonDate.getDate()).toBe(30);
  });

  test("updating dueDate with clearColumnId detaches task from custom column", async () => {
    const t = convexTest(schema);
    const { asUser, userId } = await setupAuthContext(t, "admin");

    const customCol = await asUser.mutation(api.taskColumns.create, {
      title: "Własna kolumna",
      color: "#4abbc3",
    });
    const taskId = await asUser.mutation(api.dashboardTasks.adminCreate, {
      title: "Zadanie z własnej kolumny",
      status: "todo",
      assignedUserId: userId,
      columnId: customCol,
    });

    const targetDate = parseLocalDateInput("2026-12-07");
    await asUser.mutation(api.orderTasks.update, {
      taskId,
      dueDate: targetDate,
      clearColumnId: true,
    });

    const tasks = await asUser.query(api.dashboardTasks.list, { filter: "all" });
    const updated = tasks.find((x) => x._id === taskId);
    expect(updated?.dueDate).toBe(targetDate);
    expect(updated?.columnId).toBeUndefined();
  });
});
