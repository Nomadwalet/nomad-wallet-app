import { desc, eq } from "drizzle-orm";
import { db } from "./index.ts";
import { milesLedger, trips, users } from "./schema.ts";
import type { SubscriptionTier, TripPlan } from "../types/travel.ts";

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error("Failed to upsert user:", error);
    throw new Error("Database user sync failed.", { cause: error });
  }
}

export async function getWalletStateForUser(uid: string, email: string, displayName?: string | null) {
  try {
    const user = await getOrCreateUser(uid, email, displayName);

    const activeTrips = await db
      .select()
      .from(trips)
      .where(eq(trips.userId, user.id))
      .orderBy(desc(trips.updatedAt))
      .limit(1);

    const ledger = await db
      .select()
      .from(milesLedger)
      .where(eq(milesLedger.userId, user.id))
      .orderBy(desc(milesLedger.createdAt))
      .limit(20);

    const activeTripRow = activeTrips[0];
    const activeTrip: TripPlan | null = activeTripRow
      ? {
          id: activeTripRow.externalId,
          fromCity: activeTripRow.fromCity,
          toDestination: activeTripRow.toDestination,
          nights: activeTripRow.nights,
          travelers: activeTripRow.travelers,
          budgetRub: activeTripRow.budgetRub,
          style: activeTripRow.style as TripPlan["style"],
          priorityFocus: activeTripRow.priorityFocus,
          transportDetail: activeTripRow.transportDetail,
          stayDetail: activeTripRow.stayDetail,
          foodDetail: activeTripRow.foodDetail,
          transitDetail: activeTripRow.transitDetail,
          envelopes: activeTripRow.envelopes,
          days: activeTripRow.days,
          gastroTours: activeTripRow.gastroTours,
        }
      : null;

    return {
      milesBalance: user.milesBalance,
      activeTier: user.activeTier as SubscriptionTier,
      unlockedPackIds: Array.isArray(user.unlockedPacks) ? user.unlockedPacks : [],
      activeTrip,
      ledger,
    };
  } catch (error) {
    console.error("Failed to load wallet state:", error);
    throw new Error("Failed to load wallet state from database.", { cause: error });
  }
}

export async function updateUserTierSql(uid: string, tier: SubscriptionTier) {
  try {
    const updated = await db
      .update(users)
      .set({ activeTier: tier, updatedAt: new Date() })
      .where(eq(users.uid, uid))
      .returning();
    return updated[0];
  } catch (error) {
    console.error("Failed to update tier:", error);
    throw new Error("Failed to update subscription tier.", { cause: error });
  }
}

export async function unlockGastroPackSql(
  uid: string,
  packId: string,
  milesCost: number
) {
  try {
    return await db.transaction(async (tx) => {
      const found = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
      const user = found[0];
      if (!user) {
        throw new Error("User record not found.");
      }

      const currentPacks = Array.isArray(user.unlockedPacks) ? user.unlockedPacks : [];
      if (currentPacks.includes(packId)) {
        return {
          milesBalance: user.milesBalance,
          unlockedPackIds: currentPacks,
        };
      }

      if (user.milesBalance < milesCost) {
        throw new Error("Insufficient Nomad Miles balance.");
      }

      const nextBalance = user.milesBalance - milesCost;
      const nextPacks = [...currentPacks, packId];

      await tx
        .update(users)
        .set({
          milesBalance: nextBalance,
          unlockedPacks: nextPacks,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      await tx.insert(milesLedger).values({
        userId: user.id,
        delta: -milesCost,
        reason: `Unlock pack: ${packId}`,
        sourceType: "pack_unlock",
        amountRub: 0,
      });

      return {
        milesBalance: nextBalance,
        unlockedPackIds: nextPacks,
      };
    });
  } catch (error) {
    console.error("Failed to unlock gastro pack:", error);
    throw new Error(
      error instanceof Error && error.message.includes("Insufficient")
        ? error.message
        : "Failed to unlock gastro pack.",
      { cause: error }
    );
  }
}

export async function creditMilesSql(
  uid: string,
  params: {
    delta: number;
    reason: string;
    sourceType: string;
    amountRub: number;
  }
) {
  try {
    return await db.transaction(async (tx) => {
      const found = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
      const user = found[0];
      if (!user) {
        throw new Error("User record not found.");
      }

      const nextBalance = Math.max(0, user.milesBalance + params.delta);

      await tx
        .update(users)
        .set({
          milesBalance: nextBalance,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      await tx.insert(milesLedger).values({
        userId: user.id,
        delta: params.delta,
        reason: params.reason.slice(0, 140),
        sourceType: params.sourceType.slice(0, 32),
        amountRub: Math.max(0, Math.round(params.amountRub)),
      });

      return { milesBalance: nextBalance };
    });
  } catch (error) {
    console.error("Failed to record miles transaction:", error);
    throw new Error("Failed to update miles balance.", { cause: error });
  }
}

export async function saveTripForUserSql(uid: string, plan: TripPlan) {
  try {
    const found = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const user = found[0];
    if (!user) {
      throw new Error("User record not found.");
    }

    const existing = await db
      .select()
      .from(trips)
      .where(eq(trips.userId, user.id))
      .limit(1);

    if (existing[0]) {
      const updated = await db
        .update(trips)
        .set({
          externalId: plan.id,
          fromCity: plan.fromCity,
          toDestination: plan.toDestination,
          nights: plan.nights,
          travelers: plan.travelers,
          budgetRub: plan.budgetRub,
          style: plan.style,
          priorityFocus: plan.priorityFocus,
          transportDetail: plan.transportDetail,
          stayDetail: plan.stayDetail,
          foodDetail: plan.foodDetail,
          transitDetail: plan.transitDetail,
          envelopes: plan.envelopes,
          days: plan.days,
          gastroTours: plan.gastroTours,
          updatedAt: new Date(),
        })
        .where(eq(trips.id, existing[0].id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(trips)
      .values({
        userId: user.id,
        externalId: plan.id,
        fromCity: plan.fromCity,
        toDestination: plan.toDestination,
        nights: plan.nights,
        travelers: plan.travelers,
        budgetRub: plan.budgetRub,
        style: plan.style,
        priorityFocus: plan.priorityFocus,
        transportDetail: plan.transportDetail,
        stayDetail: plan.stayDetail,
        foodDetail: plan.foodDetail,
        transitDetail: plan.transitDetail,
        envelopes: plan.envelopes,
        days: plan.days,
        gastroTours: plan.gastroTours,
        isActive: true,
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error("Failed to save trip:", error);
    throw new Error("Failed to persist trip plan.", { cause: error });
  }
}
