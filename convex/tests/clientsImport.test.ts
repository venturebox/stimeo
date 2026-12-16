import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";

describe("importClientsBatch", () => {
  test("skips existing clients by email, phone, nip, or name and inserts missing ones with clientEvents", async () => {
    const t = convexTest(schema);
    await t.run(async (ctx) => {
      await ctx.db.insert("clients", {
        firstName: "Anna",
        lastName: "Przybysz",
        email: "synteza.mm@wp.pl",
        phone: "668-674-129",
        source: "manual",
        createdBy: "wojtek",
      });
      await ctx.db.insert("clients", {
        firstName: "Mateusz",
        lastName: "Koseski",
        email: "mateusz@logictackle.pl",
        phone: "602-127-164",
        source: "manual",
        createdBy: "wojtek",
      });
    });

    const res = await t.mutation(internal.migrations.importClientsBatch, {
      clients: [
        {
          firstName: "Anna",
          lastName: "Przybysz",
          email: "SYNTEZA.MM@WP.PL",
          phone: "668-674-129",
          source: "manual",
          createdBy: "wojtek",
        },
        {
          firstName: "Mateusz",
          lastName: "Koseski",
          phone: "602127164",
          source: "manual",
          createdBy: "kamil",
        },
        {
          clientType: "individual",
          firstName: "Karolina",
          lastName: "Abramowska",
          email: "karolinaabramowska00@gmail.com",
          phone: "883-200-409",
          source: "manual",
          createdBy: "patryk",
        },
        {
          clientType: "individual",
          firstName: "Karolina",
          lastName: "Abramowska",
          email: "karolinaabramowska00@gmail.com",
          phone: "883-200-409",
          source: "manual",
          createdBy: "patryk",
        },
      ],
      delayStepMs: 0,
    });

    expect(res.inserted).toBe(1);
    expect(res.skipped).toBe(3);

    const allClients = await t.run((ctx) => ctx.db.query("clients").collect());
    expect(allClients).toHaveLength(3);

    const events = await t.run((ctx) => ctx.db.query("clientEvents").collect());
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("created");
  });
});
