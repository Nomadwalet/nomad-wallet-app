import { relations } from "drizzle-orm";
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { BudgetEnvelopes, DayPlan, GastroTour } from "../types/travel.ts";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  displayName: text("display_name"),
  activeTier: text("active_tier").notNull().default("free"),
  milesBalance: integer("miles_balance").notNull().default(520),
  unlockedPacks: jsonb("unlocked_packs").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const trips = pgTable("trips", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  externalId: text("external_id").notNull(),
  fromCity: text("from_city").notNull(),
  toDestination: text("to_destination").notNull(),
  nights: integer("nights").notNull(),
  travelers: integer("travelers").notNull(),
  budgetRub: integer("budget_rub").notNull(),
  style: text("style").notNull(),
  priorityFocus: integer("priority_focus").notNull().default(65),
  transportDetail: text("transport_detail").notNull().default(""),
  stayDetail: text("stay_detail").notNull().default(""),
  foodDetail: text("food_detail").notNull().default(""),
  transitDetail: text("transit_detail").notNull().default(""),
  envelopes: jsonb("envelopes").$type<BudgetEnvelopes>().notNull(),
  days: jsonb("days").$type<DayPlan[]>().notNull(),
  gastroTours: jsonb("gastro_tours").$type<GastroTour[]>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const milesLedger = pgTable("miles_ledger", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  delta: integer("delta").notNull(),
  reason: text("reason").notNull(),
  sourceType: text("source_type").notNull(),
  amountRub: integer("amount_rub").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  trips: many(trips),
  milesEntries: many(milesLedger),
}));

export const tripsRelations = relations(trips, ({ one }) => ({
  user: one(users, {
    fields: [trips.userId],
    references: [users.id],
  }),
}));

export const milesLedgerRelations = relations(milesLedger, ({ one }) => ({
  user: one(users, {
    fields: [milesLedger.userId],
    references: [users.id],
  }),
}));
