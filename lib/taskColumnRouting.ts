export interface WeekBoundaries {
  mon: number;
  tue: number;
  wed: number;
  thu: number;
  fri: number;
  sat: number;
  nextMon: number;
}

/**
 * Computes local midnight timestamps for the current ISO week (Monday–Sunday)
 * using calendar day arithmetic so DST transitions never shift boundaries by ±1h.
 */
export function getWeekBoundaries(now: Date = new Date()): WeekBoundaries {
  const monday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0,
  );
  const day = monday.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  monday.setDate(monday.getDate() + diff);

  const dayTs = (offset: number) =>
    new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + offset,
      0,
      0,
      0,
      0,
    ).getTime();

  return {
    mon: dayTs(0),
    tue: dayTs(1),
    wed: dayTs(2),
    thu: dayTs(3),
    fri: dayTs(4),
    sat: dayTs(5),
    nextMon: dayTs(7),
  };
}

/**
 * Returns the dueDate timestamp corresponding to a system column type
 * (or undefined for todo_list / custom columns).
 */
export function getDateForSystemColumn(
  systemType?: string | null,
  now: Date = new Date(),
): number | undefined {
  if (!systemType || systemType === "todo_list") return undefined;
  const { mon, tue, wed, thu, fri, sat, nextMon } = getWeekBoundaries(now);
  if (systemType === "monday") return mon;
  if (systemType === "tuesday") return tue;
  if (systemType === "wednesday") return wed;
  if (systemType === "thursday") return thu;
  if (systemType === "friday") return fri;
  if (systemType === "this_week") return sat;
  if (systemType === "next_week") return nextMon;
  return undefined;
}

/**
 * Resolves which Kanban column key a task belongs to based on its explicit
 * custom columnId or its dueDate relative to the current week.
 *
 * Tasks dated in a future week (including next week) route exclusively to
 * `todo_list` ("DO ZROBIENIA"). Once that week arrives, they automatically
 * route to the matching weekday column (monday–friday).
 */
export function resolveTaskColumnKey(
  task: { columnId?: string; dueDate?: number },
  groupedCol: Record<string, unknown>,
  sysColIds: Record<string, string>,
  now: Date = new Date(),
): string {
  if (task.columnId && groupedCol[task.columnId]) return task.columnId;
  const fallback = sysColIds["todo_list"] ?? "unassigned";
  if (task.dueDate == null) return fallback;

  const { mon, tue, wed, thu, fri, sat, nextMon } = getWeekBoundaries(now);
  const ts = task.dueDate;

  let id: string | undefined;
  if (ts >= mon && ts < tue) id = sysColIds["monday"];
  else if (ts >= tue && ts < wed) id = sysColIds["tuesday"];
  else if (ts >= wed && ts < thu) id = sysColIds["wednesday"];
  else if (ts >= thu && ts < fri) id = sysColIds["thursday"];
  else if (ts >= fri && ts < sat) id = sysColIds["friday"];
  else if (ts >= sat && ts < nextMon) id = sysColIds["this_week"] ?? sysColIds["todo_list"];
  else id = sysColIds["todo_list"];

  return id && groupedCol[id] ? id : fallback;
}
