import { convexTest } from "convex-test";
import { expect, test, describe } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";

type TestRuntime = ReturnType<typeof convexTest>;

async function createTestUser(
  t: TestRuntime,
  email: string,
  role: "admin" | "sales" | "montaz" = "sales",
) {
  const userId = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      email,
      displayName: email.split("@")[0],
      role,
      isActive: true,
    });
  });
  return { userId, asUser: t.withIdentity({ subject: userId }) };
}

describe("In-App Notification System", () => {
  test("does not generate notifications when a new opportunity is created", async () => {
    const t = convexTest(schema);

    const user1 = await createTestUser(t, "sales1@example.pl", "sales");
    const user2 = await createTestUser(t, "sales2@example.pl", "sales");
    const admin = await createTestUser(t, "admin@example.pl", "admin");
    const montaz = await createTestUser(t, "montaz@example.pl", "montaz");

    // user1 creates a manual opportunity
    const oppId = await user1.asUser.mutation(api.salesOpportunities.createManualOpportunity, {
      firstName: "Marek",
      lastName: "Nowak",
      email: "marek@example.pl",
      phone: "+48 501 222 333",
      city: "Kraków",
      services: ["Okna", "Drzwi"],
    });

    expect(oppId).toBeDefined();

    // No user should receive a new_opportunity notification
    expect(await user1.asUser.query(api.notifications.list, {})).toEqual([]);
    expect(await user2.asUser.query(api.notifications.list, {})).toEqual([]);
    expect(await admin.asUser.query(api.notifications.list, {})).toEqual([]);
    expect(await montaz.asUser.query(api.notifications.list, {})).toEqual([]);
  });

  test("manages unread count, markAsRead, and markAllAsRead correctly", async () => {
    const t = convexTest(schema);

    const user = await createTestUser(t, "user@example.pl", "sales");

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("notifications", {
        userId: user.userId,
        type: "order_message",
        title: "Wiadomość 1",
        message: "Treść 1",
        read: false,
        createdAt: now,
      });
      await ctx.db.insert("notifications", {
        userId: user.userId,
        type: "order_message",
        title: "Wiadomość 2",
        message: "Treść 2",
        read: false,
        createdAt: now + 1,
      });
    });

    // Check unread count
    let unreadCount = await user.asUser.query(api.notifications.getUnreadCount, {});
    expect(unreadCount).toBe(2);

    const list = await user.asUser.query(api.notifications.list, {});
    expect(list.length).toBe(2);

    // Mark the first one as read
    await user.asUser.mutation(api.notifications.markAsRead, {
      notificationId: list[0]._id,
    });

    unreadCount = await user.asUser.query(api.notifications.getUnreadCount, {});
    expect(unreadCount).toBe(1);

    // Mark all as read
    await user.asUser.mutation(api.notifications.markAllAsRead, {});
    unreadCount = await user.asUser.query(api.notifications.getUnreadCount, {});
    expect(unreadCount).toBe(0);
  });

  test("allows deleting notifications with proper ownership check", async () => {
    const t = convexTest(schema);

    const user1 = await createTestUser(t, "u1@example.pl", "sales");
    const user2 = await createTestUser(t, "u2@example.pl", "sales");

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("notifications", {
        userId: user1.userId,
        type: "order_message",
        title: "Powiadomienie 1",
        message: "Treść",
        read: false,
        createdAt: now,
      });
      await ctx.db.insert("notifications", {
        userId: user2.userId,
        type: "order_message",
        title: "Powiadomienie 2",
        message: "Treść",
        read: false,
        createdAt: now,
      });
    });

    const user1List = await user1.asUser.query(api.notifications.list, {});
    const user2List = await user2.asUser.query(api.notifications.list, {});

    expect(user1List.length).toBe(1);
    expect(user2List.length).toBe(1);

    // user2 cannot delete user1's notification
    await expect(
      user2.asUser.mutation(api.notifications.deleteNotification, {
        notificationId: user1List[0]._id,
      }),
    ).rejects.toThrow("Brak uprawnień do usunięcia tego powiadomienia.");

    // user1 can delete their own notification
    await user1.asUser.mutation(api.notifications.deleteNotification, {
      notificationId: user1List[0]._id,
    });

    const refreshedList = await user1.asUser.query(api.notifications.list, {});
    expect(refreshedList.length).toBe(0);

    // user2 still has their notification intact
    const user2Refreshed = await user2.asUser.query(api.notifications.list, {});
    expect(user2Refreshed.length).toBe(1);
  });

  test("generates order_message notification on Exalco webhook note and clears it when supplier notes are marked read", async () => {
    const t = convexTest(schema);

    const admin = await createTestUser(t, "admin_exalco@example.pl", "admin");
    const sales = await createTestUser(t, "sales_exalco@example.pl", "sales");

    const supplierId = await t.run(async (ctx) => {
      return await ctx.db.insert("suppliers", {
        name: "Exalco",
        isActive: true,
        createdBy: "test",
      });
    });

    const clientId = await admin.asUser.mutation(api.clients.create, {
      firstName: "Kamil",
      lastName: "Nowicki",
    });

    const orderId = await admin.asUser.mutation(api.orders.create, { clientId });

    await t.run(async (ctx) => {
      await ctx.db.patch(orderId, {
        serviceDeliveries: [
          {
            serviceName: "Okna ALU",
            supplierId,
            externalOrderNumber: "EX-NOTIF-001",
          },
        ],
      });
    });

    // Receive note from Exalco webhook
    await t.mutation(api.orders.receiveNoteFromExalcoWebhook, {
      orderIdOrNumber: "EX-NOTIF-001",
      noteText: "Towar został spakowany i oczekuje na odbiór.",
      authorName: "Magazyn Exalco",
    });

    // Check notifications for admin and sales
    const adminNotifs = await admin.asUser.query(api.notifications.list, {});
    const salesNotifs = await sales.asUser.query(api.notifications.list, {});

    expect(adminNotifs.length).toBe(1);
    expect(adminNotifs[0].type).toBe("order_message");
    expect(adminNotifs[0].title).toContain("Exalco");
    expect(adminNotifs[0].message).toContain("Towar został spakowany");
    expect(adminNotifs[0].link).toContain(`/admin/klient/${clientId}/zlecenie/${orderId}?tab=zamowienia&deliveryIndex=0`);
    expect(adminNotifs[0].read).toBe(false);

    expect(salesNotifs.length).toBe(1);
    expect(salesNotifs[0].type).toBe("order_message");

    // Admin opens delivery -> marks notes as read
    await admin.asUser.mutation(api.orders.markSupplierNotesAsRead, {
      orderId,
      deliveryIndex: 0,
    });

    // Admin's notification should be marked as read
    const adminNotifsAfter = await admin.asUser.query(api.notifications.list, {});
    expect(adminNotifsAfter[0].read).toBe(true);

    const adminUnread = await admin.asUser.query(api.notifications.getUnreadCount, {});
    expect(adminUnread).toBe(0);
  });

  test("notifies other users when ADK user adds an internal note (excludes author)", async () => {
    const t = convexTest(schema);

    const author = await createTestUser(t, "author@example.pl", "sales");
    const colleague = await createTestUser(t, "colleague@example.pl", "sales");

    const supplierId = await t.run(async (ctx) => {
      return await ctx.db.insert("suppliers", {
        name: "Aliplast",
        isActive: true,
        createdBy: "test",
      });
    });

    const clientId = await author.asUser.mutation(api.clients.create, {
      firstName: "Ewa",
      lastName: "Dąbrowska",
    });

    const orderId = await author.asUser.mutation(api.orders.create, { clientId });

    await t.run(async (ctx) => {
      await ctx.db.patch(orderId, {
        serviceDeliveries: [
          {
            serviceName: "Konstrukcje",
            supplierId,
          },
        ],
      });
    });

    // Author adds note
    await author.asUser.mutation(api.orders.addInternalSupplierNote, {
      orderId,
      deliveryIndex: 0,
      noteText: "Wysłałem zapytanie o rabat do opiekuna.",
    });

    // Author should NOT receive a notification (excluded)
    const authorNotifs = await author.asUser.query(api.notifications.list, {});
    expect(authorNotifs.length).toBe(0);

    // Colleague SHOULD receive a notification
    const colleagueNotifs = await colleague.asUser.query(api.notifications.list, {});
    expect(colleagueNotifs.length).toBe(1);
    expect(colleagueNotifs[0].type).toBe("order_message");
    expect(colleagueNotifs[0].message).toContain("Wysłałem zapytanie o rabat");
  });

  test("notifies assignee when dashboard task is created for another user", async () => {
    const t = convexTest(schema);

    const admin = await createTestUser(t, "wojtek@example.pl", "admin");
    const assignee = await createTestUser(t, "kamil@example.pl", "sales");

    const taskId = await admin.asUser.mutation(api.dashboardTasks.adminCreate, {
      title: "Przygotować wycenę ogrodzenia",
      assignedUserId: assignee.userId,
    });

    const assigneeNotifs = await assignee.asUser.query(api.notifications.list, {});
    expect(assigneeNotifs).toHaveLength(1);
    expect(assigneeNotifs[0].type).toBe("task_assigned");
    expect(assigneeNotifs[0].entityType).toBe("task");
    expect(assigneeNotifs[0].entityId).toBe(taskId);
    expect(assigneeNotifs[0].title).toBe("Przypisano Cię do zadania");
    expect(assigneeNotifs[0].message).toContain("wojtek");
    expect(assigneeNotifs[0].message).toContain("Przygotować wycenę ogrodzenia");
    expect(assigneeNotifs[0].link).toBe(`/admin/dashboard?taskId=${taskId}`);
    expect(assigneeNotifs[0].read).toBe(false);

    // Creator should not receive a notification
    expect(await admin.asUser.query(api.notifications.list, {})).toHaveLength(0);
  });

  test("does not notify when self-assigning a dashboard task", async () => {
    const t = convexTest(schema);

    const admin = await createTestUser(t, "wojtek@example.pl", "admin");

    await admin.asUser.mutation(api.dashboardTasks.adminCreate, {
      title: "Moje własne zadanie",
      assignedUserId: admin.userId,
    });

    expect(await admin.asUser.query(api.notifications.list, {})).toHaveLength(0);
  });

  test("notifies only newly assigned users on orderTasks.update and ignores non-assignment edits", async () => {
    const t = convexTest(schema);

    const admin = await createTestUser(t, "wojtek@example.pl", "admin");
    const userA = await createTestUser(t, "arek@example.pl", "sales");
    const userB = await createTestUser(t, "bartek@example.pl", "sales");

    const taskId = await admin.asUser.mutation(api.dashboardTasks.adminCreate, {
      title: "Zadanie testowe",
      assignedUserId: userA.userId,
    });

    expect(await userA.asUser.query(api.notifications.list, {})).toHaveLength(1);
    expect(await userB.asUser.query(api.notifications.list, {})).toHaveLength(0);

    // Adding userB alongside userA + admin: only userB should get a new notification
    await admin.asUser.mutation(api.orderTasks.update, {
      taskId,
      assignedUserIds: [userA.userId, userB.userId, admin.userId],
    });

    expect(await userA.asUser.query(api.notifications.list, {})).toHaveLength(1);
    const userBNotifs = await userB.asUser.query(api.notifications.list, {});
    expect(userBNotifs).toHaveLength(1);
    expect(userBNotifs[0].type).toBe("task_assigned");
    expect(userBNotifs[0].link).toBe(`/admin/dashboard?taskId=${taskId}`);
    expect(await admin.asUser.query(api.notifications.list, {})).toHaveLength(0);

    // Non-assignment update (title & status) should not create notifications
    await admin.asUser.mutation(api.orderTasks.update, {
      taskId,
      title: "Zadanie testowe zmienione",
      status: "in_progress",
    });

    expect(await userA.asUser.query(api.notifications.list, {})).toHaveLength(1);
    expect(await userB.asUser.query(api.notifications.list, {})).toHaveLength(1);
  });

  test("does not notify inactive users when assigned to a task", async () => {
    const t = convexTest(schema);

    const admin = await createTestUser(t, "wojtek@example.pl", "admin");
    const inactiveUserId = await t.run(async (ctx) => {
      return await ctx.db.insert("users", {
        email: "inactive@example.pl",
        displayName: "Nieaktywny",
        role: "sales",
        isActive: false,
      });
    });

    await admin.asUser.mutation(api.dashboardTasks.adminCreate, {
      title: "Zadanie dla nieaktywnego",
      assignedUserId: inactiveUserId,
    });

    const notifs = await t.run(async (ctx) => {
      return await ctx.db
        .query("notifications")
        .withIndex("by_user", (q) => q.eq("userId", inactiveUserId))
        .collect();
    });
    expect(notifs).toHaveLength(0);
  });

  test("notifies assignee when task is created via orderTasks.create with order context", async () => {
    const t = convexTest(schema);

    const author = await createTestUser(t, "wojtek@example.pl", "admin");
    const assignee = await createTestUser(t, "sylwia@example.pl", "sales");

    const clientId = await author.asUser.mutation(api.clients.create, {
      firstName: "Jan",
      lastName: "Kowalski",
    });
    const orderId = await author.asUser.mutation(api.orders.create, { clientId });
    await t.run(async (ctx) => {
      await ctx.db.patch(orderId, { name: "ZAM_42" });
    });

    const taskId = await author.asUser.mutation(api.orderTasks.create, {
      orderId,
      title: "Zamówić szyby",
      assignedUserIds: [assignee.userId],
    });

    const notifs = await assignee.asUser.query(api.notifications.list, {});
    expect(notifs).toHaveLength(1);
    expect(notifs[0].type).toBe("task_assigned");
    expect(notifs[0].title).toContain("ZAM_42");
    expect(notifs[0].message).toContain("Zamówić szyby");
    expect(notifs[0].link).toBe(`/admin/dashboard?taskId=${taskId}`);
  });
});
