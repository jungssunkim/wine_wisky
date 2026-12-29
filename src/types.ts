export type BottleStatus = "owned" | "finished" | "wishlist";

export type BottleCategory =
  | "whisky"
  | "wine"
  | "sake"
  | "beer"
  | "baijiu"
  | "brandy"
  | "gin"
  | "rum"
  | "tequila"
  | "makgeolli"
  | "yakju"
  | "cheongju"
  | "soju"
  | "shochu"
  | "vodka"
  | "liqueur"
  | "fruitwine"
  | "huangjiu"
  | "other";

export interface TastingEntry {
  id: string;
  date: string;
  rating?: number;
  note: string;
  flavors: string[];
  serving?: string;
}

/** An independently recorded historical price; does not increase inventory. */
export interface PurchasePriceEntry {
  id: string;
  date: string;
  price: number;
  volumeMl: number;
  place?: string;
}

/** A completed physical bottle within a product's sequential inventory. */
export interface BottleCompletion {
  id: string;
  date: string;
  openedAt?: string;
  volumeMl: number;
}

export interface Bottle {
  id: string;
  name: string;
  shortName: string;
  brand: string;
  category: BottleCategory;
  country: string;
  region?: string;
  abv: number;
  volumeMl: number;
  price: number;
  status: BottleStatus;
  note: string;
  pairings: string[];
  shape: "classic" | "wine" | "sake" | "short" | "tall";
  tone: "amber" | "ruby" | "clear" | "green" | "dark";
  rating?: number;
  finishedAt?: string;
  completionHistory?: BottleCompletion[];
  purchaseDate?: string;
  purchasePlace?: string;
  purchaseHistory?: PurchasePriceEntry[];
  ageYears?: number;
  vintage?: number;
  tastingNote?: string;
  style?: string;
  openedAt?: string;
  remainingMl?: number;
  quantity?: number;
  favorite?: boolean;
  barcode?: string;
  tastings?: TastingEntry[];
  ingredients?: string;
  storageMethod?: string;
  bestBefore?: string;
  pasteurization?: "pasteurized" | "unpasteurized";
  bottleImageUrl?: string;
  originalBottleImageUrl?: string;
  priceIsUnknown?: boolean;
  entrySource?: "manual" | "demo";
  sourceLinks?: { title: string; url: string }[];
}
