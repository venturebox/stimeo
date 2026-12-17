import { getAuthUserId } from "@convex-dev/auth/server";
import { action } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v, ConvexError } from "convex/values";
import { api, internal } from "./_generated/api";
import { formatProductQuestionsMessage } from "./orders";
import { getSupplierOrderIssues } from "./lib/supplierOrderValidation";
import { resolveUserFullName } from "./lib/auth";

async function resolveAuthenticatedPartnerUserName(ctx: ActionCtx): Promise<string> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new ConvexError("Not authenticated");
  }
  const user: Doc<"users"> | null = await ctx.runQuery(
    internal.users._internalGetUser,
    { userId },
  );
  if (!user) {
    throw new ConvexError("Not authenticated");
  }
  if (user.isActive !== true) {
    throw new ConvexError("Account is inactive");
  }
  const identity = await ctx.auth.getUserIdentity();
  return (
    resolveUserFullName(user) ||
    identity?.name?.trim() ||
    identity?.email?.trim() ||
    String(user._id)
  );
}

export const sendDeliveryOrderToCrm = action({
  args: {
    orderId: v.id("orders"),
    deliveryIndex: v.number(),
  },
  handler: async (ctx, args): Promise<{ success: boolean; externalOrderId?: string; externalOrderNumber?: string }> => {
    const partnerUserName = await resolveAuthenticatedPartnerUserName(ctx);

    // 1. Pobierz zlecenie
    const order = await ctx.runQuery(api.orders.getById, { orderId: args.orderId });
    if (!order) {
      throw new ConvexError("Nie znaleziono zlecenia w systemie ADKokna.");
    }

    const deliveries = order.serviceDeliveries ?? [];
    const delivery = deliveries[args.deliveryIndex];
    if (!delivery) {
      throw new ConvexError("Nie znaleziono pozycji zamówienia u dostawcy.");
    }

    // 2. Pobierz dostawcę
    const supplier = await ctx.runQuery(api.suppliers.getByIdInternal, { supplierId: delivery.supplierId });
    if (!supplier) {
      throw new ConvexError("Nie znaleziono dostawcy.");
    }

    if (!supplier.isApiEnabled || !supplier.apiEndpoint || !supplier.apiKey) {
      throw new ConvexError(`Dostawca ${supplier.name} nie ma aktywnej integracji API lub brak skonfigurowanych parametrów.`);
    }

    // 3. Przygotuj notatkę do CRM (bez nagłówków i bloku Zlecenie/Usługa/Klient)
    const stripSpecHeader = (text: string) =>
      text.replace(/^📋 Specyfikacja produktów:\s*/i, "").trim();

    const rawFeedNotes = (delivery.notesFeed ?? [])
      .map((n: { note?: string }) => n.note?.trim())
      .filter((n): n is string => Boolean(n));

    const qaMessage = formatProductQuestionsMessage(delivery.selectedProducts);
    if (qaMessage && !rawFeedNotes.some((n) => n === qaMessage.trim())) {
      rawFeedNotes.unshift(qaMessage);
    }

    const feedNotesList = rawFeedNotes
      .map(stripSpecHeader)
      .filter((n): n is string => Boolean(n));

    const feedNotesText = feedNotesList.join("\n---\n");
    const notesCombined =
      feedNotesText || (delivery.notes ? stripSpecHeader(delivery.notes) : "");

    let rawSiteUrl =
      process.env.CONVEX_SITE_URL ||
      process.env.NEXT_PUBLIC_CONVEX_SITE_URL;
    if (!rawSiteUrl) {
      throw new ConvexError("Brak konfiguracji CONVEX_SITE_URL na serwerze.");
    }
    if (!rawSiteUrl.startsWith("http://") && !rawSiteUrl.startsWith("https://")) {
      rawSiteUrl = `https://${rawSiteUrl}`;
    }
    const webhookUrl = `${rawSiteUrl.replace(/\/+$/, "")}/api/webhooks/exalco`;

    const validationIssues = getSupplierOrderIssues({
      netAmount: delivery.netAmount,
      selectedProducts: delivery.selectedProducts,
      supplierProducts: supplier.products,
    });
    if (validationIssues.length > 0) {
      throw new ConvexError(validationIssues.map((issue) => issue.message).join(" "));
    }

    const payload = {
      orderId: String(order._id),
      orderNumber: order.name || order.customText || String(order._id),
      adkOrderId: String(order._id),
      valueNetto: delivery.netAmount,
      notes: notesCombined,
      partnerUserName,
      senderName: partnerUserName,
      authorName: partnerUserName || "Szklane ogrody",
      webhookUrl,
      callbackUrl: webhookUrl,
    };

    // 4. Wyślij żądanie HTTP POST do API CRM
    let rawEndpoint = supplier.apiEndpoint.trim();
    if (!rawEndpoint.startsWith("http://") && !rawEndpoint.startsWith("https://")) {
      rawEndpoint = `https://${rawEndpoint}`;
    }
    // Wyciągnij bazowy URL serwera CRM
    const baseUrl = rawEndpoint.replace(/\/api\/partner\/orders.*$/, "").replace(/\/+$/, "");
    const createOrderUrl = `${baseUrl}/api/partner/orders`;

    const response = await fetch(createOrderUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": supplier.apiKey,
        "X-Partner-User": encodeURIComponent(partnerUserName),
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new ConvexError(`Błąd wysyłania do CRM API (${response.status}): ${errorText}`);
    }

    const result = (await response.json()) as {
      success: boolean;
      orderId?: string;
      orderNumber?: string;
      message?: string;
    };

    if (!result.success) {
      throw new ConvexError(result.message || "Odpowiedź CRM API wskazała niepowodzenie.");
    }

    // 5. Zapisz zwrócone externalOrderId i externalOrderNumber w Convex
    await ctx.runMutation(api.orders.updateExternalOrderInfo, {
      orderId: args.orderId,
      deliveryIndex: args.deliveryIndex,
      externalOrderId: result.orderId,
      externalOrderNumber: result.orderNumber,
    });

    // Oznacz wszystkie dotychczasowe notatki z feedu jako wysłane do CRM
    await ctx.runMutation(api.orders.markAllDeliveryNotesSentToCrm, {
      orderId: args.orderId,
      deliveryIndex: args.deliveryIndex,
    });

    return {
      success: true,
      externalOrderId: result.orderId,
      externalOrderNumber: result.orderNumber,
    };
  },
});

export const addNoteToCrmOrder = action({
  args: {
    orderId: v.id("orders"),
    deliveryIndex: v.number(),
    noteText: v.string(),
  },
  handler: async (ctx, args): Promise<unknown> => {
    const partnerUserName = await resolveAuthenticatedPartnerUserName(ctx);

    const order = await ctx.runQuery(api.orders.getById, { orderId: args.orderId });
    if (!order) throw new ConvexError("Nie znaleziono zlecenia.");
    const delivery = order.serviceDeliveries?.[args.deliveryIndex];
    if (!delivery || !delivery.externalOrderNumber) {
      throw new ConvexError("Zamówienie nie zostało jeszcze utworzone w CRM Exalco.");
    }
    const supplier = await ctx.runQuery(api.suppliers.getByIdInternal, { supplierId: delivery.supplierId });
    if (!supplier || !supplier.apiEndpoint || !supplier.apiKey) {
      throw new ConvexError("Dostawca nie posiada skonfigurowanego API.");
    }

    let rawEndpoint: string = supplier.apiEndpoint.trim();
    if (!rawEndpoint.startsWith("http://") && !rawEndpoint.startsWith("https://")) {
      rawEndpoint = `https://${rawEndpoint}`;
    }
    const baseUrl = rawEndpoint.replace(/\/api\/partner\/orders.*$/, "").replace(/\/+$/, "");
    const addNoteUrl = `${baseUrl}/api/partner/orders/add-note`;

    const response = await fetch(addNoteUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": supplier.apiKey,
        "X-Partner-User": encodeURIComponent(partnerUserName),
      },
      body: JSON.stringify({
        orderIdOrNumber: delivery.externalOrderNumber,
        notes: args.noteText,
        partnerUserName,
        senderName: partnerUserName,
        authorName: partnerUserName || "Szklane ogrody",
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new ConvexError(`Błąd dodawania notatki w CRM (${response.status}): ${errText}`);
    }

    const resJson = await response.json();

    await ctx.runMutation(api.orders.recordCrmNoteSent, {
      orderId: args.orderId,
      deliveryIndex: args.deliveryIndex,
      noteText: args.noteText.trim(),
    });

    return resJson;
  },
});

export const uploadFileToCrmOrder = action({
  args: {
    orderId: v.id("orders"),
    deliveryIndex: v.number(),
    fileId: v.optional(v.string()),
    fileType: v.union(v.literal("RW"), v.literal("Rysunek")),
    fileName: v.string(),
    fileBase64: v.string(),
    externalOrderNumber: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<unknown> => {
    await resolveAuthenticatedPartnerUserName(ctx);
    const order = await ctx.runQuery(api.orders.getById, { orderId: args.orderId });
    if (!order) throw new ConvexError("Nie znaleziono zlecenia.");
    const delivery = order.serviceDeliveries?.[args.deliveryIndex];
    const orderNumberToUse = args.externalOrderNumber || delivery?.externalOrderNumber;
    if (!orderNumberToUse) {
      throw new ConvexError("Zamówienie nie zostało jeszcze utworzone w CRM Exalco.");
    }
    const supplierIdToUse = delivery?.supplierId;
    if (!supplierIdToUse) {
      throw new ConvexError("Nie odnaleziono ID dostawcy w zamówieniu.");
    }
    const supplier = await ctx.runQuery(api.suppliers.getByIdInternal, { supplierId: supplierIdToUse });
    if (!supplier || !supplier.apiEndpoint || !supplier.apiKey) {
      throw new ConvexError("Dostawca nie posiada skonfigurowanego API.");
    }

    let rawEndpoint: string = supplier.apiEndpoint.trim();
    if (!rawEndpoint.startsWith("http://") && !rawEndpoint.startsWith("https://")) {
      rawEndpoint = `https://${rawEndpoint}`;
    }
    const baseUrl = rawEndpoint.replace(/\/api\/partner\/orders.*$/, "").replace(/\/+$/, "");
    const uploadFileUrl = `${baseUrl}/api/partner/orders/upload-file`;

    const response = await fetch(uploadFileUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": supplier.apiKey,
      },
      body: JSON.stringify({
        orderIdOrNumber: orderNumberToUse,
        fileType: args.fileType,
        fileName: args.fileName,
        fileBase64: args.fileBase64,
      }),
    });

    const resData = await response.json();
    try {
      await ctx.runMutation(internal.orders.recordSentApiFilesInternal, {
        orderId: args.orderId,
        deliveryIndex: args.deliveryIndex,
        files: [
          {
            fileId: args.fileId || args.fileName,
            fileName: args.fileName,
            fileType: args.fileType,
            sentAt: Date.now(),
          },
        ],
      });
    } catch (e) {
      console.warn("Nie udało się zapisać historii wysłanych plików:", e);
    }

    return resData;
  },
});

// Action for sending delivery order with attached files to CRM
export const sendDeliveryOrderWithFilesToCrm = action({
  args: {
    orderId: v.id("orders"),
    deliveryIndex: v.number(),
    filesToUpload: v.optional(
      v.array(
        v.object({
          fileId: v.string(),
          fileName: v.string(),
          fileType: v.union(v.literal("RW"), v.literal("Rysunek")),
        })
      )
    ),
  },
  handler: async (ctx, args): Promise<unknown> => {
    // 1. Send delivery order to CRM
    const result = (await ctx.runAction(api.crmIntegration.sendDeliveryOrderToCrm, {
      orderId: args.orderId,
      deliveryIndex: args.deliveryIndex,
    })) as { success: boolean; externalOrderId?: string; externalOrderNumber?: string };

    // 2. Upload selected files sequentially if provided
    if (args.filesToUpload && args.filesToUpload.length > 0 && result.externalOrderNumber) {
      for (const fileItem of args.filesToUpload) {
        let uploaded = false;
        let lastError: unknown = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const downloaded = await ctx.runAction(api.googleDrive.downloadDriveFileBase64, {
              fileId: fileItem.fileId,
            });

            await ctx.runAction(api.crmIntegration.uploadFileToCrmOrder, {
              orderId: args.orderId,
              deliveryIndex: args.deliveryIndex,
              fileId: fileItem.fileId,
              fileType: fileItem.fileType,
              fileName: fileItem.fileName,
              fileBase64: downloaded.base64,
              externalOrderNumber: result.externalOrderNumber,
            });
            uploaded = true;
            break;
          } catch (err) {
            lastError = err;
            await new Promise((r) => setTimeout(r, 2000));
          }
        }
        if (!uploaded) {
          console.error(`Nie udało się przesłać pliku ${fileItem.fileName} po 3 próbach:`, lastError);
        }
      }
    }

    return result;
  },
});

