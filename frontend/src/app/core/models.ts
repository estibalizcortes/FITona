export type Mode = 'SIMPLE' | 'BALANCED' | 'ADVANCED';

export type NutrientKey =
  | 'energyKcal' | 'proteinG' | 'carbsG' | 'sugarsG' | 'fatG' | 'satFatG' | 'fiberG' | 'saltG' | 'alcoholG';

/** Valores por 100 g. null/ausente = DESCONOCIDO (nunca 0). */
export type Nutrients = Partial<Record<NutrientKey, number | null>>;

export interface Portion { unitCode: string; grams: number; precision?: string }

export interface Food {
  variantId: number;
  foodId: number;
  name: string;
  displayName: string;
  quality: string;
  basis: string;
  per100: Nutrients;
  densityGPerMl: number | null;
  portions: Portion[];
  editable: boolean;
  source: string;
  icon: string | null;
  categoryCode: string | null;
  categoryName: string | null;
  /** false = está en el catálogo pero aún sin datos nutricionales (no se inventan). */
  hasNutrients: boolean;
  overridesCatalog: boolean;
}

export interface FoodCategory { code: string; name: string; icon: string; count: number }

export interface FoodRequest {
  name: string;
  per100: Nutrients;
  densityGPerMl?: number | null;
  portions?: Portion[];
  categoryCode?: string | null;
  /** Variante del catálogo a la que sustituye (solo para ti) con estos valores. */
  basedOnVariantId?: number | null;
}

export interface FoodResponse { food: Food; warnings: string[] }

export interface TotalValue { value: number | null; complete: boolean }

export interface Totals {
  nutrients: Record<NutrientKey, TotalValue>;
  quality: string;
  precision: string;
}

export interface ItemRequest {
  variantId?: number;
  recipeId?: string;
  quantity?: number;
  unitCode?: string;
  servings?: number;
  freeText?: string;
}

export interface CalcResponse {
  items: { kind: string; displayName: string; grams: number | null; totals: Totals }[];
  total: Totals;
}

export interface DiaryItem {
  id: string; kind: string; displayName: string; quantity: number | null; unitCode: string | null;
  grams: number | null; servings: number | null; totals: Totals;
}
export interface DiaryEntry {
  id: string; date: string; mealSlot: string; note: string | null; items: DiaryItem[]; totals: Totals;
}
export interface Diary { date: string; entries: DiaryEntry[]; totals: Totals }

// «¿Qué has comido?»: propuesta de alimentos a partir de un texto o una foto (no se guarda nada hasta que la persona confirma).
/** CONFIRMED = gramos escritos por la persona · ESTIMATED = medida casera, porción habitual o cálculo de la IA (a revisar) · UNKNOWN = sin cantidad. */
export type QuantityStatus = 'CONFIRMED' | 'ESTIMATED' | 'UNKNOWN';
export interface RecognitionItem {
  name: string; grams: number | null; candidates: Food[];
  quantity: number | null; unitCode: string | null; status: QuantityStatus; basis: 'TEXT_GRAMS' | 'HOUSEHOLD' | 'TYPICAL_PORTION' | 'AI' | null;
}
export interface DinnerSuggestion { recipeId: string; title: string; kcalPerServing: number; completeness: string }
export interface Dinner {
  date: string; entries: number; consumedKcal: number | null; consumedComplete: boolean; targetKcal: number | null;
  remainingKcal: number | null; note: string; suggestions: DinnerSuggestion[]; ideas: DinnerIdea[];
}
export interface DinnerIdea { title: string; kcal: number; items: { variantId: number; name: string; grams: number }[] }
export interface RecentMeal { id: string; date: string; mealSlot: string; summary: string }
export interface DayStats { date: string; entries: number; kcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null; fiberG: number | null; incompleteItems: number }
export interface MealStats { from: string; to: string; days: DayStats[]; avgKcal: number | null }
export interface WaterDay { date: string; totalMl: number; intakes: { id: string; ml: number }[] }
export interface Recognition { source: 'AI' | 'LOCAL'; items: RecognitionItem[] }
export interface RecognitionStatus { available: boolean; consent: boolean }

export interface RecipeSummary {
  id: string; title: string; servings: number; completeness: string; energyKcalPerServing: number | null;
  proteinGPerServing: number | null; carbsGPerServing: number | null; fatGPerServing: number | null;
}
export interface RecipeIngredientRequest {
  variantId?: number | null; freeText?: string | null; quantity?: number | null; unitCode?: string | null; note?: string | null;
}
export interface RecipeRequest {
  title: string; description?: string | null; servings: number; prepMinutes?: number | null; cookMinutes?: number | null;
  ingredients: RecipeIngredientRequest[]; steps?: { instruction: string; durationMinutes?: number | null }[];
}
export interface Recipe {
  id: string; title: string; description: string | null; servings: number; prepMinutes: number | null;
  cookMinutes: number | null; version: number; completeness: string;
  ingredients: { variantId: number | null; name: string; freeText: string | null; quantity: number | null; unitCode: string | null; grams: number | null; note: string | null }[];
  steps: { number: number; instruction: string; durationMinutes: number | null }[];
  perServing: Totals; total: Totals;
}

export interface TemplateSummary { key: string; title: string; servings: number; ingredients: number; ingredientNames: string[] }
export interface TemplateDetail {
  key: string; title: string; description: string | null; servings: number;
  ingredients: { food: string; label: string | null; quantity: number; unit: string; note: string | null }[]; steps: string[];
}

export interface Unit { code: string; kind: string; singular: string; plural: string }
export interface Reference { units: Unit[]; mealSlots: { code: string; name: string }[] }

// ---------- Módulo Comida: perfil nutricional y plan ----------
export interface EnergyTargetResult { bmr: number; maintenance: number; target: number; deficit: number; bmi: number; notes: string[] }
export interface NutritionProfile {
  sex: 'F' | 'M' | 'X'; ageYears: number; heightCm: number; weightKg: number; targetWeightKg: number | null;
  dailyActivity: 'LOW' | 'MODERATE' | 'HIGH'; jobType: 'DESK' | 'ON_FEET' | 'PHYSICAL'; sportHoursWeek: number | null;
  mode: 'MAINTAIN' | 'DEFICIT'; activeDays: number | null; deficitKcal: number | null;
}
export interface NutritionProfileResponse extends NutritionProfile { target: EnergyTargetResult }

export type PlanSlot = 'BREAKFAST' | 'LUNCH' | 'SNACK' | 'DINNER';
export interface PlanCandidate { kind: 'TEMPLATE' | 'RECIPE'; key: string | null; recipeId: string | null; title: string; kcalPerServing: number; meals: PlanSlot[] }
export interface PlanOption { kind: 'TEMPLATE' | 'RECIPE' | 'FIXED'; key: string | null; recipeId: string | null; title: string; servings: number; kcalPerServing: number; kcal: number }
export interface PlanMeal { slot: PlanSlot; source: 'CHOSEN' | 'SUGGESTED' | 'SKIPPED'; option: PlanOption | null; alternatives: PlanOption[] }
export interface PlanResponse { targetKcal: number; chosenKcal: number; totalKcal: number; message: string; meals: PlanMeal[] }
export interface PlanChosen { slot: PlanSlot; kind: 'TEMPLATE' | 'RECIPE' | 'FIXED'; key?: string | null; recipeId?: string | null; servings?: number; kcal?: number; label?: string }

// ---------- Módulo Trabajo ----------
export type WorkKind = 'NOTE' | 'SUMMARY' | 'PROMPT';
export interface WorkEntry { id: string; date: string; kind: WorkKind; title: string | null; body: string; length: number; truncated: boolean; createdAt: string; updatedAt: string }
export interface WorkEntryRequest { date: string; kind: WorkKind; title: string | null; body: string }
export interface CalendarDay { date: string; count: number }

/** Preferencias de la pantalla principal guardadas en la cuenta. */
export interface AccountPrefs { homeOrder: string[]; homeHidden: string[]; homeIndicators: boolean }

/** Pantalla principal en una sola petición: preferencias de la cuenta + resumen de hoy. */
export interface HomeSummary { preferences: AccountPrefs; foodKcal: number | null; foodEntries: number; workEntries: number }

export interface EditItem { kind: 'FOOD' | 'RECIPE' | 'FREE_TEXT'; name: string; variantId: number | null; recipeId: string | null; quantity: number | null; unitCode: string | null; servings: number | null }
export interface Editable { id: string; date: string; mealSlot: string; items: EditItem[] }

export interface ShopItem { id: string; name: string; note: string | null; checked: boolean; category: string; icon: string; order: number; price: number | null; addedBy: string | null; checkedBy: string | null }
export interface ShopSwap { foodId: number; name: string; reason: string }
export interface ShopShare { owner: boolean; members: string[] }
export interface ShopUsual { foodId: number; name: string; days: number; category: string; icon: string; order: number; swap: ShopSwap | null }
export interface Shopping { items: ShopItem[]; usual: ShopUsual[]; loggedDays: number; swaps: Record<string, ShopSwap>; ideas: { text: string; foods: { foodId: number; name: string }[] } | null; share: ShopShare }
