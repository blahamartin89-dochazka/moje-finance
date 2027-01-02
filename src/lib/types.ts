export type Direction = "in" | "out";
export type Source = "csob_email" | "manual" | "apple_pay";
export type Kind = "card_auth" | "account_notice" | "manual" | "apple_pay";
export type CategoryIcon =
  | "bag"
  | "utensils"
  | "car"
  | "home"
  | "user"
  | "dots"
  | "gift"
  | "star"
  | "heart"
  | "plane"
  | "cart"
  | "coffee"
  | "beer"
  | "pizza"
  | "fuel"
  | "wrench"
  | "parking"
  | "train"
  | "bus"
  | "bolt"
  | "water"
  | "wifi"
  | "sofa"
  | "tools"
  | "child"
  | "baby"
  | "school"
  | "toy"
  | "pill"
  | "pulse"
  | "dentist"
  | "tv"
  | "music"
  | "game"
  | "film"
  | "ticket"
  | "shirt"
  | "tree"
  | "party"
  | "paw"
  | "dumbbell"
  | "bike"
  | "football"
  | "wallet"
  | "piggy"
  | "chart"
  | "card"
  | "phone"
  | "book";

export type Category = {
  id: string;
  label: string;
  icon: CategoryIcon;
  tint: string;
  color: string;
  hidden?: boolean;
  parent_id?: string | null;
  /** Manual tile order among siblings. Missing values stay after saved ones. */
  sort?: number;
};

export type Transaction = {
  id: string;
  booked_at: string;
  amount: number;
  currency: string;
  merchant: string | null;
  card_last4: string | null;
  account: string | null;
  direction: Direction;
  category: string | null;
  note: string | null;
  source: Source;
  external_id: string | null;
  split_parent_id: string | null;
  duplicate_of: string | null;
  /** Set when a pair looks related but the merchant is not clear enough to merge. */
  possible_duplicate_of?: string | null;
  kind: Kind | null;
  subject: string | null;
  created_at: string;
  updated_at: string;
  /** Phone edit time. The database trigger does not overwrite this. */
  client_updated_at?: string | null;
  user_id?: string | null;
};

export type Settings = {
  living_budget: number;
  fixed_costs: number;
  credit_balance: number;
  reserve_target: number;
  reserve_current: number;
  categories: Category[];
  updated_at: string;
  /** Last closed Co je nového version, such as muj-zivot-v21. */
  changelog_seen?: string | null;
  /** Shared-expense calculator: partner income, custom items, which bills are shared. */
  shared_split?: unknown;
};

export type IncomeRow = {
  month: string;
  income: number;
  updated_at: string;
  user_id?: string | null;
};

export type AppState = {
  demo: boolean;
  month: string;
  transactions: Transaction[];
  settings: Settings;
  incomes: IncomeRow[];
  pendingDeletes: string[];
  /** Rows the phone changed and still needs to upload. */
  dirtyIds: string[];
  /** Rows the user explicitly split back apart. */
  unmergedIds: string[];
};

export const STORAGE_KEY = "moje-finance-v1";
export const LOCAL_ONLY_KEY = "mojeFinance.localOnly";
