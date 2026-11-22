import type {
  PrivateChefPackage,
  StandardStayType,
  StayType,
  TransportMode,
  TransportOption,
  YachtOffer,
} from "../types/travel.ts";

export interface CityDirectoryItem {
  code: string;
  ru: string;
  en: string;
  countryCode: string;
  countryRu: string;
  countryEn: string;
  hubRu: string;
  hubEn: string;
  lat: number;
  lng: number;
}

export const CITY_DIRECTORY: CityDirectoryItem[] = [
  { code: "SVO", ru: "Москва (SVO)", en: "Moscow (SVO)", countryCode: "RU", countryRu: "Россия", countryEn: "Russia", hubRu: "Аэропорт Шереметьево / Казанский вокзал", hubEn: "Sheremetyevo Airport / Rail Hub", lat: 55.7558, lng: 37.6173 },
  { code: "LED", ru: "Санкт-Петербург (LED)", en: "Saint Petersburg (LED)", countryCode: "RU", countryRu: "Россия", countryEn: "Russia", hubRu: "Пулково / Московский вокзал", hubEn: "Pulkovo Airport / Rail Hub", lat: 59.9311, lng: 30.3609 },
  { code: "AER", ru: "Сочи (AER)", en: "Sochi (AER)", countryCode: "RU", countryRu: "Россия", countryEn: "Russia", hubRu: "Адлер / Морпорт Сочи", hubEn: "Sochi Airport / Marina", lat: 43.5855, lng: 39.7231 },
  { code: "KZN", ru: "Казань (KZN)", en: "Kazan (KZN)", countryCode: "RU", countryRu: "Россия", countryEn: "Russia", hubRu: "Аэропорт Казань", hubEn: "Kazan Airport", lat: 55.7961, lng: 49.1064 },
  { code: "IST", ru: "Стамбул (IST)", en: "Istanbul (IST)", countryCode: "TR", countryRu: "Турция", countryEn: "Turkey", hubRu: "Новый аэропорт / Сиркеджи / Кадыкёй", hubEn: "Istanbul Airport / Sirkeci / Kadikoy", lat: 41.0082, lng: 28.9784 },
  { code: "AYT", ru: "Анталья (AYT)", en: "Antalya (AYT)", countryCode: "TR", countryRu: "Турция", countryEn: "Turkey", hubRu: "Анталья / Калеичи", hubEn: "Antalya Airport / Marina", lat: 36.8969, lng: 30.7133 },
  { code: "BJV", ru: "Бодрум (BJV)", en: "Bodrum (BJV)", countryCode: "TR", countryRu: "Турция", countryEn: "Turkey", hubRu: "Бодрум / Ялыкавак Марина", hubEn: "Bodrum / Yalikavak Marina", lat: 37.0344, lng: 27.4305 },
  { code: "DXB", ru: "Дубай (DXB)", en: "Dubai (DXB)", countryCode: "AE", countryRu: "ОАЭ", countryEn: "UAE", hubRu: "DXB Терминал 3 / Dubai Marina", hubEn: "DXB Terminal 3 / Dubai Marina", lat: 25.2048, lng: 55.2708 },
  { code: "AUH", ru: "Абу-Даби (AUH)", en: "Abu Dhabi (AUH)", countryCode: "AE", countryRu: "ОАЭ", countryEn: "UAE", hubRu: "Zayed International", hubEn: "Zayed International", lat: 24.4539, lng: 54.3773 },
  { code: "RUH", ru: "Эр-Рияд (RUH)", en: "Riyadh (RUH)", countryCode: "SA", countryRu: "Саудовская Аравия", countryEn: "Saudi Arabia", hubRu: "King Khalid Int'l", hubEn: "King Khalid Int'l", lat: 24.7136, lng: 46.6753 },
  { code: "JED", ru: "Джидда (JED)", en: "Jeddah (JED)", countryCode: "SA", countryRu: "Саудовская Аравия", countryEn: "Saudi Arabia", hubRu: "King Abdulaziz Int'l", hubEn: "King Abdulaziz Int'l", lat: 21.4858, lng: 39.1925 },
  { code: "DOH", ru: "Доха (DOH)", en: "Doha (DOH)", countryCode: "QA", countryRu: "Катар", countryEn: "Qatar", hubRu: "Hamad International", hubEn: "Hamad International", lat: 25.2854, lng: 51.531 },
  { code: "BKK", ru: "Бангкок (BKK)", en: "Bangkok (BKK)", countryCode: "TH", countryRu: "Таиланд", countryEn: "Thailand", hubRu: "Суварнабхуми / Хуалампхонг", hubEn: "Suvarnabhumi Airport", lat: 13.7563, lng: 100.5018 },
  { code: "HKT", ru: "Пхукет (HKT)", en: "Phuket (HKT)", countryCode: "TH", countryRu: "Таиланд", countryEn: "Thailand", hubRu: "Пхукет / Яхт-марина Пхан-Нга", hubEn: "Phuket Airport / Ao Po Marina", lat: 7.8804, lng: 98.3923 },
  { code: "DPS", ru: "Бали · Улувату (DPS)", en: "Bali · Uluwatu (DPS)", countryCode: "ID", countryRu: "Индонезия", countryEn: "Indonesia", hubRu: "Нгурах-Рай / Беноа Марина", hubEn: "Ngurah Rai / Benoa Marina", lat: -8.65, lng: 115.2167 },
  { code: "TBS", ru: "Тбилиси (TBS)", en: "Tbilisi (TBS)", countryCode: "GE", countryRu: "Грузия", countryEn: "Georgia", hubRu: "Шота Руставели / Вокзал Тбилиси", hubEn: "Tbilisi Airport / Central Station", lat: 41.7151, lng: 44.8271 },
  { code: "EVN", ru: "Ереван (EVN)", en: "Yerevan (EVN)", countryCode: "AM", countryRu: "Армения", countryEn: "Armenia", hubRu: "Звартноц", hubEn: "Zvartnots Airport", lat: 40.1792, lng: 44.4991 },
  { code: "GYD", ru: "Баку (GYD)", en: "Baku (GYD)", countryCode: "AZ", countryRu: "Азербайджан", countryEn: "Azerbaijan", hubRu: "Гейдар Алиев", hubEn: "Heydar Aliyev Int'l", lat: 40.4093, lng: 49.8671 },
  { code: "ALA", ru: "Алматы (ALA)", en: "Almaty (ALA)", countryCode: "KZ", countryRu: "Казахстан", countryEn: "Kazakhstan", hubRu: "Аэропорт Алматы", hubEn: "Almaty Airport", lat: 43.222, lng: 76.8512 },
  { code: "TAS", ru: "Ташкент (TAS)", en: "Tashkent (TAS)", countryCode: "UZ", countryRu: "Узбекистан", countryEn: "Uzbekistan", hubRu: "Восточный / Северный вокзал", hubEn: "Tashkent Int'l / Rail Hub", lat: 41.2995, lng: 69.2401 },
  { code: "CAI", ru: "Каир (CAI)", en: "Cairo (CAI)", countryCode: "EG", countryRu: "Египет", countryEn: "Egypt", hubRu: "Каир / Рамзес", hubEn: "Cairo Airport / Ramses", lat: 30.0444, lng: 31.2357 },
  { code: "SSH", ru: "Шарм-эш-Шейх (SSH)", en: "Sharm El Sheikh (SSH)", countryCode: "EG", countryRu: "Египет", countryEn: "Egypt", hubRu: "Шарм-эш-Шейх / Naama Bay", hubEn: "SSH Airport / Naama Marina", lat: 27.9158, lng: 34.3299 },
  { code: "FCO", ru: "Рим (FCO)", en: "Rome (FCO)", countryCode: "IT", countryRu: "Италия", countryEn: "Italy", hubRu: "Фьюмичино / Термини", hubEn: "Fiumicino / Roma Termini", lat: 41.9028, lng: 12.4964 },
  { code: "MXP", ru: "Милан (MXP)", en: "Milan (MXP)", countryCode: "IT", countryRu: "Италия", countryEn: "Italy", hubRu: "Мальпенса / Чентрале", hubEn: "Malpensa / Milano Centrale", lat: 45.4642, lng: 9.19 },
  { code: "CDG", ru: "Париж (CDG)", en: "Paris (CDG)", countryCode: "FR", countryRu: "Франция", countryEn: "France", hubRu: "Шарль-де-Голль / Gare du Nord", hubEn: "Charles de Gaulle / Gare du Nord", lat: 48.8566, lng: 2.3522 },
  { code: "NCE", ru: "Ницца · Монако (NCE)", en: "Nice · Monaco (NCE)", countryCode: "FR", countryRu: "Франция", countryEn: "France", hubRu: "Лазурный Берег / Порт Эркюль", hubEn: "Nice Cote d'Azur / Port Hercule", lat: 43.7102, lng: 7.262 },
  { code: "BCN", ru: "Барселона (BCN)", en: "Barcelona (BCN)", countryCode: "ES", countryRu: "Испания", countryEn: "Spain", hubRu: "Эль-Прат / Сантс / Порт Велл", hubEn: "El Prat / Sants / Port Vell", lat: 41.3874, lng: 2.1686 },
  { code: "LIS", ru: "Лиссабон (LIS)", en: "Lisbon (LIS)", countryCode: "PT", countryRu: "Португалия", countryEn: "Portugal", hubRu: "Умберту Делгаду", hubEn: "Humberto Delgado", lat: 38.7223, lng: -9.1393 },
  { code: "ATH", ru: "Афины (ATH)", en: "Athens (ATH)", countryCode: "GR", countryRu: "Греция", countryEn: "Greece", hubRu: "Элефтериос Венизелос / Пирей", hubEn: "Athens Int'l / Piraeus Port", lat: 37.9838, lng: 23.7275 },
  { code: "LHR", ru: "Лондон (LHR)", en: "London (LHR)", countryCode: "GB", countryRu: "Великобритания", countryEn: "United Kingdom", hubRu: "Хитроу / Сент-Панкрас", hubEn: "Heathrow / St Pancras", lat: 51.5072, lng: -0.1276 },
  { code: "TYO", ru: "Токио (HND)", en: "Tokyo (HND)", countryCode: "JP", countryRu: "Япония", countryEn: "Japan", hubRu: "Ханэда / Токио Синкансэн", hubEn: "Haneda / Tokyo Station", lat: 35.6762, lng: 139.6503 },
  { code: "SIN", ru: "Сингапур (SIN)", en: "Singapore (SIN)", countryCode: "SG", countryRu: "Сингапур", countryEn: "Singapore", hubRu: "Чанги / One°15 Marina", hubEn: "Changi / One°15 Marina", lat: 1.3521, lng: 103.8198 },
  { code: "MLE", ru: "Мальдивы · Мале (MLE)", en: "Maldives · Male (MLE)", countryCode: "MV", countryRu: "Мальдивы", countryEn: "Maldives", hubRu: "Велана / Гидросамолёт", hubEn: "Velana / Seaplane Pier", lat: 4.1755, lng: 73.5093 },
  { code: "SGN", ru: "Хошимин (SGN)", en: "Ho Chi Minh (SGN)", countryCode: "VN", countryRu: "Вьетнам", countryEn: "Vietnam", hubRu: "Таншоннят", hubEn: "Tan Son Nhat", lat: 10.8231, lng: 106.6297 },
];

export interface StandardLodgingOption {
  id: StandardStayType;
  labelRu: string;
  labelEn: string;
  defaultStars: number;
  nightlyBaseRub: number;
  descRu: string;
  descEn: string;
}

export const STANDARD_LODGING_OPTIONS: StandardLodgingOption[] = [
  { id: "hostel", labelRu: "Хостел / Коливинг", labelEn: "Hostel / Co-living", defaultStars: 2, nightlyBaseRub: 2400, descRu: "Умная экономия для активных маршрутов", descEn: "Smart budget base" },
  { id: "apartment", labelRu: "Апартаменты", labelEn: "Apartments", defaultStars: 3, nightlyBaseRub: 5600, descRu: "Своя кухня, гостиная и свобода чек-ина", descEn: "Private kitchen & space" },
  { id: "boutique", labelRu: "Бутик-отель", labelEn: "Boutique Hotel", defaultStars: 4, nightlyBaseRub: 7800, descRu: "Исторический центр + завтраки", descEn: "Design stay & breakfast" },
  { id: "resort", labelRu: "Отель Resort", labelEn: "Resort Hotel", defaultStars: 5, nightlyBaseRub: 14500, descRu: "All-inclusive / Пляж и SPA-инфраструктура", descEn: "Beachfront, SPA & club" },
  { id: "villa", labelRu: "Частная вилла", labelEn: "Private Villa", defaultStars: 5, nightlyBaseRub: 28000, descRu: "Закрытая территория, бассейн и консьерж", descEn: "Gated villa & pool" },
];

export const STAY_TYPE_OPTIONS: Array<{
  id: StayType;
  labelRu: string;
  labelEn: string;
  defaultStars: number;
  descRu: string;
  descEn: string;
}> = [
  ...STANDARD_LODGING_OPTIONS,
  { id: "yacht", labelRu: "Яхта / Чартер", labelEn: "Yacht / Charter", defaultStars: 5, descRu: "Проживание и маршруты на яхте с капитаном", descEn: "Crewed yacht charter & coastal stay" },
];

export function estimateStandardLodgingRub(params: {
  lodgingType: StandardStayType;
  stayStars: number;
  nights: number;
  adults: number;
  childAges: number[];
}): { perNightRub: number; totalRub: number } {
  const option =
    STANDARD_LODGING_OPTIONS.find((o) => o.id === params.lodgingType) ||
    STANDARD_LODGING_OPTIONS[2];
  const stars = Math.max(1, Math.min(5, params.stayStars || option.defaultStars));
  const starFactor = 0.72 + stars * 0.14;
  const roomsFactor = Math.max(
    1,
    Math.ceil((params.adults + params.childAges.filter((a) => a > 3).length * 0.5) / 2.5)
  );
  const perNightRub = Math.round((option.nightlyBaseRub * starFactor * roomsFactor) / 100) * 100;
  const safeNights = Math.max(1, params.nights || 1);
  return {
    perNightRub,
    totalRub: perNightRub * safeNights,
  };
}

export function calculateYachtCharterCostRub(yacht: YachtOffer, hours: number): number {
  const safeHours = Math.max(yacht.minHours, hours || yacht.minHours);
  if (safeHours === yacht.minHours) {
    return yacht.halfDayPriceRub;
  }
  if (safeHours >= 24) {
    return Math.round(yacht.pricePerHourRub * 12 * (safeHours / 24));
  }
  return yacht.pricePerHourRub * safeHours;
}

export function computeChildMultiplier(childAges: number[]): number {
  let factor = 0;
  for (const age of childAges) {
    if (age <= 2) factor += 0.15;
    else if (age <= 11) factor += 0.72;
    else factor += 0.92;
  }
  return factor;
}

export function buildTransportOptions(params: {
  fromCity: string;
  toDestination: string;
  adults: number;
  childAges: number[];
  baseTransportRub: number;
}): TransportOption[] {
  const fromCodeMatch = params.fromCity.match(/\(([A-Z]{3})\)/);
  const toCodeMatch = params.toDestination.match(/\(([A-Z]{3})\)/);
  const fromCode = fromCodeMatch?.[1] || "ORG";
  const toCode = toCodeMatch?.[1] || "DST";

  const effectivePax = Math.max(1, params.adults + computeChildMultiplier(params.childAges));
  const base = Math.max(18000, Math.round(params.baseTransportRub));
  const layoverPrice = Math.max(14000, Math.round(base * 0.78));
  const trainPrice = Math.max(9500, Math.round(effectivePax * 8800));
  const carPrice = Math.max(12000, Math.round(14500 + effectivePax * 2600));

  const hubStop =
    fromCode === "RUH" || fromCode === "DXB"
      ? { code: "DOH", labelRu: "Доха (DOH)", labelEn: "Doha (DOH)" }
      : { code: "MRV", labelRu: "Минеральные Воды (MRV)", labelEn: "Mineralnye Vody (MRV)" };

  return [
    {
      id: "tr-flight-direct",
      mode: "flight",
      titleRu: "Прямой перелёт + экспресс-трансфер",
      titleEn: "Direct Flight + Airport Express",
      summaryRu: `${fromCode} → ${toCode} (прямой) + трансфер в центр города`,
      summaryEn: `${fromCode} → ${toCode} (direct) + express city transfer`,
      totalDurationRu: "5ч 40м в пути",
      totalDurationEn: "5h 40m total",
      priceRub: base,
      stopsCount: 1,
      legs: [
        {
          type: "flight",
          fromCode,
          toCode,
          fromLabel: params.fromCity,
          toLabel: params.toDestination,
          durationLabel: "4ч 45м",
          carrier: "Turkish / Emirates / Aeroflot",
        },
        {
          type: "transfer",
          fromCode: toCode,
          toCode: "CITY",
          fromLabel: `Аэропорт ${toCode}`,
          toLabel: "Центр / Отель",
          durationLabel: "55 мин",
          carrier: "Havaist / Airport Rail Express",
          layoverNote: "Стыковка в терминале 25 мин",
        },
      ],
    },
    {
      id: "tr-flight-connection",
      mode: "flight",
      titleRu: `Сложный маршрут со стыковкой в ${hubStop.code}`,
      titleEn: `Multi-Leg Flight via ${hubStop.code}`,
      summaryRu: `${fromCode} → ${hubStop.code} → ${toCode} → ж/д + паром (экономия до 22%)`,
      summaryEn: `${fromCode} → ${hubStop.code} → ${toCode} → rail + ferry`,
      totalDurationRu: "9ч 15м · 2 пересадки",
      totalDurationEn: "9h 15m · 2 connections",
      priceRub: layoverPrice,
      stopsCount: 3,
      legs: [
        {
          type: "flight",
          fromCode,
          toCode: hubStop.code,
          fromLabel: params.fromCity,
          toLabel: hubStop.labelRu,
          durationLabel: "3ч 10м",
          carrier: "Smart Connecting Carrier",
          layoverNote: `Стыковка 1ч 50м в ${hubStop.code}`,
        },
        {
          type: "flight",
          fromCode: hubStop.code,
          toCode,
          fromLabel: hubStop.labelRu,
          toLabel: params.toDestination,
          durationLabel: "2ч 45м",
          carrier: "Connecting Segment",
        },
        {
          type: "train",
          fromCode: toCode,
          toCode: "FER",
          fromLabel: `Вокзал/Метро ${toCode}`,
          toLabel: "Пристань / Район отеля",
          durationLabel: "50 мин",
          carrier: "Скоростной поезд + городской паром",
          layoverNote: "Переход по крытой галерее 7 мин",
        },
      ],
    },
    {
      id: "tr-train-combo",
      mode: "train",
      titleRu: "Скоростной поезд + шаттл до курорта",
      titleEn: "High-Speed Rail + Resort Shuttle",
      summaryRu: "Комфортное купе / экспресс Ж/Д без досмотра в аэропорту",
      summaryEn: "Rail express with station transfer",
      totalDurationRu: "11ч 30м · 1 пересадка на вокзале",
      totalDurationEn: "11h 30m · 1 station transfer",
      priceRub: trainPrice,
      stopsCount: 2,
      legs: [
        {
          type: "train",
          fromCode: "RAIL-1",
          toCode: "HUB",
          fromLabel: `Центральный вокзал (${params.fromCity.split(" ")[0]})`,
          toLabel: "Узловой Ж/Д терминал",
          durationLabel: "8ч 20м",
          carrier: "Фирменный экспресс / Сапсан / YHT",
          layoverNote: "Пересадка на платформе 35 мин",
        },
        {
          type: "transfer",
          fromCode: "HUB",
          toCode: "HTL",
          fromLabel: "Вокзал прибытия",
          toLabel: params.toDestination,
          durationLabel: "2ч 35м",
          carrier: "Мультимодальный микроавтобус / паром",
        },
      ],
    },
    {
      id: "tr-car-route",
      mode: "car",
      titleRu: "Автотранспорт / Междугородний трансфер",
      titleEn: "Private Car / Road Trip Route",
      summaryRu: "Аренда кроссовера или минивэн с водителем + платные магистрали",
      summaryEn: "SUV rental or chauffeur van + toll highways",
      totalDurationRu: "Свободный график остановок",
      totalDurationEn: "Flexible door-to-door schedule",
      priceRub: carPrice,
      stopsCount: 1,
      legs: [
        {
          type: "car",
          fromCode: "DOOR",
          toCode: toCode,
          fromLabel: params.fromCity,
          toLabel: params.toDestination,
          durationLabel: "По маршруту М4/Е80",
          carrier: "Топливо + платные трассы + страховка ОСАГО/Green Card",
        },
      ],
    },
  ];
}

export const YACHT_FLEET: YachtOffer[] = [
  {
    id: "yacht-bosphorus-68",
    name: "Azimut 68 Flybridge · Bosphorus Private",
    marinaRu: "Стамбул · Bebek / Kuruçeşme Marina",
    marinaEn: "Istanbul · Bebek / Kurucesme Marina",
    regionTag: "Стамбул",
    lengthMeters: 21,
    capacityGuests: 12,
    minHours: 4,
    pricePerHourRub: 34000,
    halfDayPriceRub: 124000,
    includesRu: "Капитан, стюард, топливо по Босфору, кофе и мезе-сет",
    includesEn: "Captain, crew, Bosphorus fuel, welcome coffee & meze",
    imageUrl: "/src/assets/images/yacht_bosphorus_charter_1794945242772.jpg",
  },
  {
    id: "yacht-dubai-88",
    name: "Sunseeker 88 Yacht · Dubai Marina",
    marinaRu: "Дубай · Dubai Harbour Pier 7",
    marinaEn: "Dubai · Dubai Harbour Pier 7",
    regionTag: "Дубай",
    lengthMeters: 27,
    capacityGuests: 18,
    minHours: 4,
    pricePerHourRub: 68000,
    halfDayPriceRub: 245000,
    includesRu: "Маршрут Palm Jumeirah + Burj Al Arab, гидроцикл, бар",
    includesEn: "Palm Jumeirah & Burj Al Arab cruise, jet ski, soft bar",
    imageUrl: "/src/assets/images/yacht_dubai_marina_1794945246842.jpg",
  },
  {
    id: "yacht-phuket-cat",
    name: "Lagoon 52F Catamaran · Phang Nga",
    marinaRu: "Пхукет · Ao Po Grand Marina",
    marinaEn: "Phuket · Ao Po Grand Marina",
    regionTag: "Пхукет",
    lengthMeters: 16,
    capacityGuests: 14,
    minHours: 6,
    pricePerHourRub: 26000,
    halfDayPriceRub: 138000,
    includesRu: "Острова Пхи-Пхи и Хонг, снорклинг, паддлборды, свежие фрукты",
    includesEn: "Phi Phi & Hong Islands, snorkel gear, SUPs & seafood lunch",
    imageUrl: "/src/assets/images/yacht_bosphorus_charter_1794945242772.jpg",
  },
  {
    id: "yacht-bali-phnisi",
    name: "Nusa Phinisi 75 · Bali & Komodo",
    marinaRu: "Бали · Benoa / Serangan Harbour",
    marinaEn: "Bali · Benoa / Serangan Harbour",
    regionTag: "Бали",
    lengthMeters: 23,
    capacityGuests: 10,
    minHours: 6,
    pricePerHourRub: 31000,
    halfDayPriceRub: 168000,
    includesRu: "Нуса-Пенида, Манта-поинт, 4 каюты и шеф-гриль на палубе",
    includesEn: "Nusa Penida, Manta Point, 4 suites & deck BBQ chef",
    imageUrl: "/src/assets/images/yacht_dubai_marina_1794945246842.jpg",
  },
];

export const VIP_CHEF_PACKAGES: PrivateChefPackage[] = [
  {
    id: "chef-istanbul-vip",
    cityTag: "Стамбул",
    titleRu: "Шеф-повар на виллу / яхту · Анатолийский Fire-Grill",
    titleEn: "Private Villa Chef · Anatolian Fire-Grill",
    chefName: "Chef Kerem Demir (ex-Mikla)",
    cuisineRu: "Авторская османская гастрономия и свежий улов Босфора",
    cuisineEn: "Modern Ottoman tasting & fresh Bosphorus catch",
    priceRub: 95000,
    minGuests: 2,
    menuHighlightsRu: [
      "Тартар из сибаса с фисташковым маслом и сумахом",
      "Ягнёнок медленного томления с трюфельным каймаком",
      "Тёплая пахлава с жареным инжиром от шефа",
    ],
    menuHighlightsEn: [
      "Wild sea bass tartare with pistachio oil & sumac",
      "Slow-braised lamb loin with truffle kaymak",
      "Warm artisan baklava with roasted Aegean figs",
    ],
    pairedRestaurants: [
      {
        name: "Mikla (The Marmara Pera)",
        neighborhood: "Бейоглу · панорама Золотого Рога",
        tierNoteRu: "Michelin Guide 1★ · VIP стол на террасе",
        tierNoteEn: "Michelin 1★ · Priority sunset terrace table",
        avgCheckRub: 24000,
      },
      {
        name: "Neolokal",
        neighborhood: "Каракой · Salt Galata",
        tierNoteRu: "Michelin 1★ + Green Star · Дегустационный сет",
        tierNoteEn: "Michelin 1★ & Green Star · Sommelier pairing",
        avgCheckRub: 21000,
      },
    ],
  },
  {
    id: "chef-dubai-vip",
    cityTag: "Дубай",
    titleRu: "Шеф-повар на дом · Omakase & Wagyu на Palm Jumeirah",
    titleEn: "In-Villa Private Chef · Omakase & Wagyu",
    chefName: "Chef Kenji Sato",
    cuisineRu: "Японский Omakase + Ближневосточные специи",
    cuisineEn: "Japanese Omakase & Gulf Citrus",
    priceRub: 145000,
    minGuests: 2,
    menuHighlightsRu: [
      "Суши-бар из дикого голубого тунца Оторо и икры морского ежа",
      "Стейк Вагю A5 Миядзаки на углях бинчотан",
      "Юдзу-сорбет с золотым шафраном",
    ],
    menuHighlightsEn: [
      "Otoro & Hokkaido uni sushi counter at your villa",
      "A5 Miyazaki Wagyu over binchotan charcoal",
      "Yuzu & Iranian saffron palate cleanser",
    ],
    pairedRestaurants: [
      {
        name: "Ossiano (Atlantis The Palm)",
        neighborhood: "Palm Jumeirah · Подводный зал",
        tierNoteRu: "Michelin 1★ · Приватный столик у аквариума",
        tierNoteEn: "Michelin 1★ · Private aquarium glass table",
        avgCheckRub: 58000,
      },
      {
        name: "Tresind Studio",
        neighborhood: "Nakheel Mall Rooftop",
        tierNoteRu: "Michelin 2★ · 16 подач от шефа",
        tierNoteEn: "Michelin 2★ · 16-course tasting experience",
        avgCheckRub: 46000,
      },
    ],
  },
  {
    id: "chef-bali-vip",
    cityTag: "Бали / Пхукет",
    titleRu: "Шеф-повар на виллу · Лобстеры на гриле и тропический сет",
    titleEn: "Cliff Villa Chef · Wood-Fired Lobster & Island Tasting",
    chefName: "Chef Made Wijaya",
    cuisineRu: "Премиальный морепродукт Индийского океана и фермерские продукты",
    cuisineEn: "Indian Ocean seafood & heirloom Balinese botanicals",
    priceRub: 82000,
    minGuests: 2,
    menuHighlightsRu: [
      "Королевские лобстеры Джимбаран на кокосовых углях",
      "Севиче из тунца с маракуйей и цветком имбиря",
      "Дегустация редкого балийского какао у бассейна",
    ],
    menuHighlightsEn: [
      "Coconut-husk grilled Jimbaran lobsters",
      "Yellowfin tuna ceviche with passionfruit & torch ginger",
      "Single-origin Balinese cacao dessert ritual",
    ],
    pairedRestaurants: [
      {
        name: "Koral Restaurant (Apurva Kempinski)",
        neighborhood: "Нуса-Дуа · Подводный ресторан",
        tierNoteRu: "Закрытая бронь без листа ожидания",
        tierNoteEn: "Priority VIP table reservation",
        avgCheckRub: 29000,
      },
      {
        name: "Locavore NXT",
        neighborhood: "Убуд · Джунгли",
        tierNoteRu: "Asia's 50 Best · Закрытый дегустационный сет",
        tierNoteEn: "Asia's 50 Best · Private tasting counter",
        avgCheckRub: 26000,
      },
    ],
  },
];

export interface CountryMapItem {
  code: string;
  ru: string;
  en: string;
  region: "CIS" | "MENA" | "Europe" | "Asia" | "Americas" | "Africa";
  // Coordinates on a 1000x500 Equirectangular SVG canvas
  x: number;
  y: number;
}

export const WORLD_COUNTRIES: CountryMapItem[] = [
  { code: "RU", ru: "Россия", en: "Russia", region: "CIS", x: 680, y: 125 },
  { code: "TR", ru: "Турция", en: "Turkey", region: "MENA", x: 565, y: 205 },
  { code: "AE", ru: "ОАЭ", en: "UAE", region: "MENA", x: 635, y: 255 },
  { code: "SA", ru: "Саудовская Аравия", en: "Saudi Arabia", region: "MENA", x: 605, y: 260 },
  { code: "QA", ru: "Катар", en: "Qatar", region: "MENA", x: 622, y: 253 },
  { code: "EG", ru: "Египет", en: "Egypt", region: "MENA", x: 565, y: 245 },
  { code: "GE", ru: "Грузия", en: "Georgia", region: "CIS", x: 598, y: 192 },
  { code: "AM", ru: "Армения", en: "Armenia", region: "CIS", x: 602, y: 199 },
  { code: "AZ", ru: "Азербайджан", en: "Azerbaijan", region: "CIS", x: 612, y: 197 },
  { code: "KZ", ru: "Казахстан", en: "Kazakhstan", region: "CIS", x: 675, y: 175 },
  { code: "UZ", ru: "Узбекистан", en: "Uzbekistan", region: "CIS", x: 660, y: 196 },
  { code: "TH", ru: "Таиланд", en: "Thailand", region: "Asia", x: 765, y: 280 },
  { code: "ID", ru: "Индонезия (Бали)", en: "Indonesia (Bali)", region: "Asia", x: 805, y: 345 },
  { code: "VN", ru: "Вьетнам", en: "Vietnam", region: "Asia", x: 785, y: 278 },
  { code: "SG", ru: "Сингапур", en: "Singapore", region: "Asia", x: 777, y: 325 },
  { code: "MV", ru: "Мальдивы", en: "Maldives", region: "Asia", x: 695, y: 318 },
  { code: "JP", ru: "Япония", en: "Japan", region: "Asia", x: 870, y: 205 },
  { code: "KR", ru: "Южная Корея", en: "South Korea", region: "Asia", x: 842, y: 208 },
  { code: "CN", ru: "Китай", en: "China", region: "Asia", x: 785, y: 210 },
  { code: "IN", ru: "Индия", en: "India", region: "Asia", x: 705, y: 260 },
  { code: "IT", ru: "Италия", en: "Italy", region: "Europe", x: 520, y: 190 },
  { code: "FR", ru: "Франция", en: "France", region: "Europe", x: 492, y: 178 },
  { code: "ES", ru: "Испания", en: "Spain", region: "Europe", x: 474, y: 196 },
  { code: "PT", ru: "Португалия", en: "Portugal", region: "Europe", x: 460, y: 198 },
  { code: "DE", ru: "Германия", en: "Germany", region: "Europe", x: 515, y: 162 },
  { code: "CH", ru: "Швейцария", en: "Switzerland", region: "Europe", x: 508, y: 176 },
  { code: "GB", ru: "Великобритания", en: "United Kingdom", region: "Europe", x: 478, y: 152 },
  { code: "GR", ru: "Греция", en: "Greece", region: "Europe", x: 545, y: 204 },
  { code: "US", ru: "США", en: "USA", region: "Americas", x: 225, y: 200 },
  { code: "MX", ru: "Мексика", en: "Mexico", region: "Americas", x: 215, y: 255 },
  { code: "BR", ru: "Бразилия", en: "Brazil", region: "Americas", x: 345, y: 350 },
  { code: "MA", ru: "Марокко", en: "Morocco", region: "Africa", x: 468, y: 232 },
  { code: "TZ", ru: "Танзания (Занзибар)", en: "Tanzania", region: "Africa", x: 585, y: 345 },
  { code: "ZA", ru: "ЮАР", en: "South Africa", region: "Africa", x: 552, y: 408 },
];

export function resolveCityCoords(
  query: string
): { lat: number; lng: number; countryCode: string; label: string } | null {
  const q = (query || "").toLowerCase().trim();
  if (!q) return null;

  const codeMatch = q.match(/\(([a-z]{3})\)/i);
  if (codeMatch) {
    const code = codeMatch[1].toUpperCase();
    const byCode = CITY_DIRECTORY.find((c) => c.code === code);
    if (byCode) {
      return {
        lat: byCode.lat,
        lng: byCode.lng,
        countryCode: byCode.countryCode,
        label: byCode.ru,
      };
    }
  }

  const normalized = q.replace(/\s*\([a-z]{3}\)\s*/gi, "").trim();
  const byCity = CITY_DIRECTORY.find((c) => {
    const ruBase = c.ru.split("(")[0].split("·")[0].trim().toLowerCase();
    const enBase = c.en.split("(")[0].split("·")[0].trim().toLowerCase();
    return (
      q.includes(ruBase) ||
      (normalized.length >= 2 && ruBase.includes(normalized)) ||
      q.includes(enBase) ||
      (normalized.length >= 2 && enBase.includes(normalized)) ||
      q.includes(c.countryRu.toLowerCase()) ||
      q.includes(c.countryEn.toLowerCase())
    );
  });

  if (byCity) {
    return {
      lat: byCity.lat,
      lng: byCity.lng,
      countryCode: byCity.countryCode,
      label: byCity.ru,
    };
  }
  return null;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function getTripCountryCodes(fromCity: string, toDestination: string): string[] {
  const codes: string[] = [];
  const resolveSingle = (val: string): string | null => {
    const cityRes = resolveCityCoords(val);
    if (cityRes) return cityRes.countryCode;
    const low = (val || "").toLowerCase();
    const countryMatch = WORLD_COUNTRIES.find(
      (c) => low.includes(c.ru.toLowerCase()) || low.includes(c.en.toLowerCase())
    );
    return countryMatch ? countryMatch.code : null;
  };
  const fromCode = resolveSingle(fromCity);
  const toCode = resolveSingle(toDestination);
  if (fromCode) codes.push(fromCode);
  if (toCode && !codes.includes(toCode)) codes.push(toCode);
  return codes;
}
