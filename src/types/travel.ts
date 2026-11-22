export type CurrencyCode = "RUB" | "USD" | "EUR" | "AED" | "SAR";
export type AppLang = "RU" | "EN" | "AR";
export type ActiveTab = "budget" | "timeline" | "gastro" | "explore" | "pass";
export type EnvelopeCategory = "transport" | "stay" | "food" | "transitAndSights" | "reserve";
export type TripStyle = "streetfood" | "balanced" | "comfort" | "backpacker" | "vip_black";
export type StayType = "hostel" | "apartment" | "boutique" | "resort" | "villa" | "yacht";
export type TransportMode = "flight" | "train" | "car";

export interface BudgetEnvelopes {
  transport: number;
  stay: number;
  food: number;
  transitAndSights: number;
  reserve: number;
}

export interface TransportLeg {
  type: "flight" | "train" | "car" | "transfer" | "ferry";
  fromCode: string;
  toCode: string;
  fromLabel: string;
  toLabel: string;
  durationLabel: string;
  carrier: string;
  layoverNote?: string;
}

export interface TransportOption {
  id: string;
  mode: TransportMode;
  titleRu: string;
  titleEn: string;
  summaryRu: string;
  summaryEn: string;
  totalDurationRu: string;
  totalDurationEn: string;
  priceRub: number;
  stopsCount: number;
  legs: TransportLeg[];
}

export interface YachtOffer {
  id: string;
  name: string;
  marinaRu: string;
  marinaEn: string;
  regionTag: string;
  lengthMeters: number;
  capacityGuests: number;
  minHours: number;
  pricePerHourRub: number;
  halfDayPriceRub: number;
  includesRu: string;
  includesEn: string;
  imageUrl: string;
}

export interface YachtReservation {
  offerId: string;
  yachtName: string;
  marina: string;
  date: string;
  hours: number;
  guests: number;
  captainIncluded: boolean;
  totalCostRub: number;
}

export interface PrivateChefPackage {
  id: string;
  cityTag: string;
  titleRu: string;
  titleEn: string;
  chefName: string;
  cuisineRu: string;
  cuisineEn: string;
  priceRub: number;
  minGuests: number;
  menuHighlightsRu: string[];
  menuHighlightsEn: string[];
  pairedRestaurants: Array<{
    name: string;
    neighborhood: string;
    tierNoteRu: string;
    tierNoteEn: string;
    avgCheckRub: number;
  }>;
}

export interface TimelineItem {
  id: string;
  time: string;
  category: "food" | "sight" | "transit" | "stay";
  title: string;
  subtitle: string;
  estimatedCostRub: number;
  isStreetFood?: boolean;
  walkOrTransitNote?: string;
}

export interface DayPlan {
  dayNumber: number;
  title: string;
  neighborhood: string;
  items: TimelineItem[];
}

export interface GastroTour {
  id: string;
  title: string;
  stopsSummary: string;
  distanceKm: string;
  durationMin: number;
  costPerPersonRub: number;
  imageUrl?: string;
}

export interface TripPlan {
  id: string;
  fromCity: string;
  toDestination: string;
  nights: number;
  travelers: number;
  childAges?: number[];
  stayType?: StayType;
  stayStars?: number;
  transportMode?: TransportMode;
  selectedTransportId?: string;
  transportOptions?: TransportOption[];
  travelInsuranceEnabled?: boolean;
  travelInsuranceCostRub?: number;
  flightDelayInsuranceEnabled?: boolean;
  flightDelayInsuranceCostRub?: number;
  insuranceDocName?: string;
  yachtReservation?: YachtReservation | null;
  budgetRub: number;
  style: TripStyle;
  priorityFocus: number;
  transportDetail: string;
  stayDetail: string;
  foodDetail: string;
  transitDetail: string;
  envelopes: BudgetEnvelopes;
  days: DayPlan[];
  gastroTours: GastroTour[];
}

export type SubscriptionTier = "free" | "trip_pass" | "pro";

export interface GastroPackSpot {
  name: string;
  dish: string;
  priceHintRub: number;
  neighborhood: string;
}

export interface GastroPack {
  id: string;
  cityRu: string;
  cityEn: string;
  titleRu: string;
  titleEn: string;
  descriptionRu: string;
  descriptionEn: string;
  avgCheckRub: number;
  unlockMilesCost: number;
  priceUsd: string;
  spots: GastroPackSpot[];
}

export interface NearbyPlace {
  id: string;
  name: string;
  neighborhood: string;
  walkMinutes: number;
  distanceLabel: string;
  dishPick: string;
  estimatedCostRub: number;
  partnerDiscountPct: number;
  isStreetFood: boolean;
  reason: string;
}

export interface ScannedEntry {
  id: string;
  mode: "receipt" | "streetfood" | "voice";
  venue: string;
  legalEntity?: string;
  dishOrNote: string;
  city: string;
  localAmountLabel: string;
  amountRub: number;
  category: EnvelopeCategory;
  items: Array<{ name: string; price: string }>;
  milesFromAmount: number;
  scoutBonus: number;
  totalMiles: number;
  locationLabel: string;
  imageUrl?: string;
  stallImageUrl?: string;
  capturedAtDate?: string;
  createdAt: string;
  imageHash?: string;
  gpsLat?: number;
  gpsLng?: number;
  gpsDistanceKm?: number;
  antiFraudStatus?: "verified" | "gps_mismatch" | "no_gps";
}
