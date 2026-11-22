import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { auth, firestoreDb } from "./firebase";
import { ScannedEntry } from "../types/travel";

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function sanitizeRuleString(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== "string") return fallback;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function toSafeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned || `scan_${Date.now()}`;
}

export function subscribeUserScans(
  uid: string,
  onScans: (scans: ScannedEntry[]) => void,
  onError?: (err: Error) => void
) {
  const scansPath = "scans";
  const q = query(
    collection(firestoreDb, scansPath),
    where("ownerId", "==", uid),
    orderBy("createdAt", "desc"),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ScannedEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const dist = Number(d.gpsDistanceKm);
        return {
          id: docSnap.id,
          mode:
            d.mode === "streetfood" || d.mode === "voice" ? d.mode : "receipt",
          venue: String(d.venue || ""),
          dishOrNote: String(d.dishOrNote || ""),
          city: String(d.city || ""),
          localAmountLabel: String(d.localAmountLabel || ""),
          amountRub: Number(d.amountRub) || 0,
          category: d.category || "food",
          items: Array.isArray(d.items) ? d.items : [],
          milesFromAmount: Number(d.milesFromAmount) || 0,
          scoutBonus: Number(d.scoutBonus) || 0,
          totalMiles: Number(d.totalMiles) || 0,
          locationLabel: String(d.locationLabel || ""),
          createdAt: String(d.createdAtLabel || ""),
          imageHash: typeof d.imageHash === "string" && d.imageHash ? d.imageHash : undefined,
          gpsDistanceKm: Number.isFinite(dist) && dist >= 0 ? dist : undefined,
          antiFraudStatus:
            d.antiFraudStatus === "verified" || d.antiFraudStatus === "gps_mismatch"
              ? d.antiFraudStatus
              : "no_gps",
        };
      });
      onScans(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, scansPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function saveScanToFirestore(uid: string, entry: ScannedEntry) {
  const safeId = toSafeDocId(entry.id);
  const path = `scans/${safeId}`;

  const safeItems = (Array.isArray(entry.items) ? entry.items : [])
    .slice(0, 8)
    .map((item) => ({
      name: sanitizeRuleString(item.name, "Item", 80),
      price: sanitizeRuleString(item.price, "0 ₽", 32),
    }));

  const safeHash =
    typeof entry.imageHash === "string" && /^[a-f0-9]{64}$/.test(entry.imageHash)
      ? entry.imageHash
      : "";
  const safeStatus: "verified" | "gps_mismatch" | "no_gps" =
    entry.antiFraudStatus === "verified" || entry.antiFraudStatus === "gps_mismatch"
      ? entry.antiFraudStatus
      : "no_gps";
  const safeDist =
    typeof entry.gpsDistanceKm === "number" && Number.isFinite(entry.gpsDistanceKm)
      ? Math.max(0, Math.min(25000, Math.round(entry.gpsDistanceKm)))
      : -1;

  // Enforce immutable global/cross-device SHA-256 lock first when photo hash exists
  if (safeHash) {
    try {
      await setDoc(doc(firestoreDb, "scan_hashes", safeHash), {
        ownerId: uid,
        scanId: safeId,
        antiFraudStatus: safeStatus,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `scan_hashes/${safeHash}`);
    }
  }

  const payload = {
    ownerId: uid,
    mode: entry.mode,
    venue: sanitizeRuleString(entry.venue, "Local Spot", 120),
    dishOrNote: sanitizeRuleString(entry.dishOrNote, "Travel expense", 240),
    city: sanitizeRuleString(entry.city, "Istanbul", 80),
    localAmountLabel: sanitizeRuleString(entry.localAmountLabel, "0 ₽", 40),
    amountRub: Math.max(0, Math.min(10_000_000, Math.round(entry.amountRub || 0))),
    category: entry.category,
    items: safeItems,
    milesFromAmount: Math.max(0, Math.min(500_000, Math.round(entry.milesFromAmount || 0))),
    scoutBonus: Math.max(0, Math.min(1000, Math.round(entry.scoutBonus || 0))),
    totalMiles: Math.max(0, Math.min(501_000, Math.round(entry.totalMiles || 0))),
    locationLabel: sanitizeRuleString(entry.locationLabel, "Istanbul", 140),
    imageHash: safeHash,
    antiFraudStatus: safeStatus,
    gpsDistanceKm: safeDist,
    createdAtLabel: sanitizeRuleString(entry.createdAt, "Just now", 64),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(firestoreDb, "scans", safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  // Publish street-food discoveries to crowdsourced community_spots (zero PII)
  if (entry.mode === "streetfood") {
    const spotId = toSafeDocId(`spot_${entry.id}`);
    const spotPath = `community_spots/${spotId}`;
    try {
      await setDoc(doc(firestoreDb, "community_spots", spotId), {
        authorId: uid,
        venue: payload.venue,
        dishOrNote: payload.dishOrNote,
        city: payload.city,
        localAmountLabel: payload.localAmountLabel,
        amountRub: payload.amountRub,
        locationLabel: payload.locationLabel,
        scoutMiles: Math.min(5000, payload.totalMiles),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, spotPath);
    }
  }
}
