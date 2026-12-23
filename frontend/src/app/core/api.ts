import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  AccountPrefs, HomeSummary,
  CalcResponse, Diary, DiaryEntry, Food, FoodCategory, FoodRequest, FoodResponse, ItemRequest, Recipe, RecipeRequest,
  RecipeSummary, Reference, TemplateDetail, TemplateSummary, CalendarDay, NutritionProfile, NutritionProfileResponse, PlanCandidate,
  PlanChosen, PlanResponse, PlanSlot, WorkEntry, WorkEntryRequest, Recognition, RecognitionStatus, Dinner, Editable, RecentMeal, MealStats, WaterDay, ShopItem, Shopping } from './models';
import { PersonalEntry, PersonalModule, PersonalRequest } from './personal';

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1';

  reference(): Promise<Reference> { return firstValueFrom(this.http.get<Reference>(`${this.base}/reference`)); }

  searchFoods(q: string, category: string | null = null, limit = 25): Promise<Food[]> {
    const params: Record<string, string | number> = { q, limit };
    if (category) params['category'] = category;
    return firstValueFrom(this.http.get<Food[]>(`${this.base}/foods`, { params }));
  }
  foodCategories(): Promise<FoodCategory[]> { return firstValueFrom(this.http.get<FoodCategory[]>(`${this.base}/foods/categories`)); }
  getFood(id: number): Promise<Food> { return firstValueFrom(this.http.get<Food>(`${this.base}/foods/${id}`)); }
  createFood(r: FoodRequest): Promise<FoodResponse> { return firstValueFrom(this.http.post<FoodResponse>(`${this.base}/foods`, r)); }
  updateFood(id: number, r: FoodRequest): Promise<FoodResponse> { return firstValueFrom(this.http.put<FoodResponse>(`${this.base}/foods/${id}`, r)); }
  deleteFood(id: number): Promise<void> { return firstValueFrom(this.http.delete<void>(`${this.base}/foods/${id}`)); }

  calc(items: ItemRequest[]): Promise<CalcResponse> { return firstValueFrom(this.http.post<CalcResponse>(`${this.base}/calc`, { items })); }

  diary(date: string): Promise<Diary> { return firstValueFrom(this.http.get<Diary>(`${this.base}/diary`, { params: { date } })); }
  createEntry(body: { id?: string; date: string; mealSlot: string; note?: string; items: ItemRequest[] }): Promise<DiaryEntry> {
    return firstValueFrom(this.http.post<DiaryEntry>(`${this.base}/diary/entries`, body));
  }
  deleteEntry(id: string): Promise<void> { return firstValueFrom(this.http.delete<void>(`${this.base}/diary/entries/${id}`)); }

  /** Propone alimentos a partir de un texto y/o una foto (JPEG en base64). No guarda nada. */
  recognize(body: { text?: string; image?: string; mimeType?: string }): Promise<Recognition> {
    return firstValueFrom(this.http.post<Recognition>(`${this.base}/diary/recognize`, body));
  }
  dinner(date: string): Promise<Dinner> { return firstValueFrom(this.http.get<Dinner>(`${this.base}/diary/dinner`, { params: { date } })); }
  editableMeal(id: string): Promise<Editable> { return firstValueFrom(this.http.get<Editable>(`${this.base}/meals/${id}`)); }
  replaceMeal(id: string, body: { date: string; mealSlot: string; items: ItemRequest[] }): Promise<{ id: string }> {
    return firstValueFrom(this.http.put<{ id: string }>(`${this.base}/meals/${id}`, body));
  }
  /** Economía: llamadas genéricas bajo /money (el servidor valida y calcula todo). */
  money<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, params?: Record<string, string>): Promise<T> {
    return firstValueFrom(this.http.request<T>(method, `${this.base}/money${path}`, { body, params }));
  }
  moneyCsv(): Promise<string> { return firstValueFrom(this.http.get(`${this.base}/money/export`, { responseType: 'text' })); }
  care<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, params?: Record<string, string>): Promise<T> {
    return firstValueFrom(this.http.request<T>(method, `${this.base}/care${path}`, { body, params }));
  }
  health<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, params?: Record<string, string>): Promise<T> {
    return firstValueFrom(this.http.request<T>(method, `${this.base}/health${path}`, { body, params }));
  }
  sport<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, params?: Record<string, string>): Promise<T> {
    return firstValueFrom(this.http.request<T>(method, `${this.base}/sport${path}`, { body, params }));
  }
  workspace<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, params?: Record<string, string>): Promise<T> {
    return firstValueFrom(this.http.request<T>(method, `${this.base}/workspace${path}`, { body, params }));
  }
  /** Llamadas transversales (resumen, búsqueda, calendario general, objetivos) y comidas favoritas. */
  raw<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, params?: Record<string, string>): Promise<T> {
    return firstValueFrom(this.http.request<T>(method, `${this.base}${path}`, { body, params }));
  }
  recentMeals(): Promise<RecentMeal[]> { return firstValueFrom(this.http.get<RecentMeal[]>(`${this.base}/meals/recent`)); }
  repeatMeal(id: string, date: string, mealSlot: string): Promise<{ id: string }> {
    return firstValueFrom(this.http.post<{ id: string }>(`${this.base}/meals/${id}/repeat`, { date, mealSlot }));
  }
  mealStats(from: string, to: string): Promise<MealStats> { return firstValueFrom(this.http.get<MealStats>(`${this.base}/meals/stats`, { params: { from, to } })); }
  /** Lista de la compra: cada cambio devuelve la lista completa. */
  shopping(): Promise<Shopping> { return firstValueFrom(this.http.get<Shopping>(`${this.base}/shopping`)); }
  addShopping(i: { foodId?: number; name?: string; note?: string }): Promise<ShopItem[]> { return firstValueFrom(this.http.post<ShopItem[]>(`${this.base}/shopping/items`, i)); }
  changeShopping(id: string, c: { checked?: boolean; price?: number; clearPrice?: boolean }): Promise<ShopItem[]> { return firstValueFrom(this.http.put<ShopItem[]>(`${this.base}/shopping/items/${id}`, c)); }
  removeShopping(id: string): Promise<void> { return firstValueFrom(this.http.delete<void>(`${this.base}/shopping/items/${id}`)); }
  clearShopping(): Promise<ShopItem[]> { return firstValueFrom(this.http.delete<ShopItem[]>(`${this.base}/shopping/checked`)); }

  water(date: string): Promise<WaterDay> { return firstValueFrom(this.http.get<WaterDay>(`${this.base}/water`, { params: { date } })); }
  addWater(date: string, ml: number): Promise<WaterDay> { return firstValueFrom(this.http.post<WaterDay>(`${this.base}/water`, { date, ml })); }
  undoWater(id: string): Promise<void> { return firstValueFrom(this.http.delete<void>(`${this.base}/water/${id}`)); }
  recognitionStatus(): Promise<RecognitionStatus> { return firstValueFrom(this.http.get<RecognitionStatus>(`${this.base}/diary/recognize/status`)); }
  setRecognitionConsent(grant: boolean): Promise<RecognitionStatus> {
    const url = `${this.base}/diary/recognize/consent`;
    return firstValueFrom(grant ? this.http.post<RecognitionStatus>(url, {}) : this.http.delete<RecognitionStatus>(url));
  }

  recipes(): Promise<RecipeSummary[]> { return firstValueFrom(this.http.get<RecipeSummary[]>(`${this.base}/recipes`)); }
  recipe(id: string): Promise<Recipe> { return firstValueFrom(this.http.get<Recipe>(`${this.base}/recipes/${id}`)); }
  createRecipe(r: RecipeRequest): Promise<Recipe> { return firstValueFrom(this.http.post<Recipe>(`${this.base}/recipes`, r)); }
  updateRecipe(id: string, r: RecipeRequest): Promise<Recipe> { return firstValueFrom(this.http.put<Recipe>(`${this.base}/recipes/${id}`, r)); }
  recipeTemplates(): Promise<TemplateSummary[]> { return firstValueFrom(this.http.get<TemplateSummary[]>(`${this.base}/recipes/templates`)); }
  recipeTemplate(key: string): Promise<TemplateDetail> { return firstValueFrom(this.http.get<TemplateDetail>(`${this.base}/recipes/templates/${key}`)); }
  copyRecipeTemplate(key: string): Promise<Recipe> { return firstValueFrom(this.http.post<Recipe>(`${this.base}/recipes/templates/${key}/copy`, {})); }
  deleteRecipe(id: string): Promise<void> { return firstValueFrom(this.http.delete<void>(`${this.base}/recipes/${id}`)); }

  register(b: { email: string; password: string; adult: boolean; healthConsent: boolean }): Promise<{ token: string; email: string }> {
    return firstValueFrom(this.http.post<{ token: string; email: string }>(`${this.base}/auth/register`, b));
  }
  login(email: string, password: string): Promise<{ token: string; email: string }> {
    return firstValueFrom(this.http.post<{ token: string; email: string }>(`${this.base}/auth/login`, { email, password }));
  }
  logout(): Promise<void> { return firstValueFrom(this.http.post<void>(`${this.base}/auth/logout`, {})); }

  // Módulo Comida
  nutritionProfile(): Promise<NutritionProfileResponse | null> {
    return firstValueFrom(this.http.get<NutritionProfileResponse | null>(`${this.base}/nutrition/profile`));
  }
  saveNutritionProfile(p: NutritionProfile): Promise<NutritionProfileResponse> {
    return firstValueFrom(this.http.put<NutritionProfileResponse>(`${this.base}/nutrition/profile`, p));
  }
  planOptions(): Promise<PlanCandidate[]> { return firstValueFrom(this.http.get<PlanCandidate[]>(`${this.base}/plan/options`)); }
  planSuggest(body: { targetKcal?: number | null; date: string; chosen: PlanChosen[] }): Promise<PlanResponse> {
    return firstValueFrom(this.http.post<PlanResponse>(`${this.base}/plan/suggest`, body));
  }
  planLog(body: { id: string; date: string; slot: PlanSlot; kind: 'TEMPLATE' | 'RECIPE'; key?: string | null; recipeId?: string | null; servings: number }): Promise<DiaryEntry> {
    return firstValueFrom(this.http.post<DiaryEntry>(`${this.base}/plan/log`, body));
  }

  // Módulo Trabajo
  home(date: string): Promise<HomeSummary> { return firstValueFrom(this.http.get<HomeSummary>(`${this.base}/home`, { params: { date } })); }
  preferences(): Promise<AccountPrefs> { return firstValueFrom(this.http.get<AccountPrefs>(`${this.base}/me/preferences`)); }
  savePreferences(p: AccountPrefs): Promise<AccountPrefs> { return firstValueFrom(this.http.put<AccountPrefs>(`${this.base}/me/preferences`, p)); }
  workDay(date: string): Promise<WorkEntry[]> { return firstValueFrom(this.http.get<WorkEntry[]>(`${this.base}/work/entries`, { params: { date } })); }
  workCalendar(month: string): Promise<CalendarDay[]> { return firstValueFrom(this.http.get<CalendarDay[]>(`${this.base}/work/calendar`, { params: { month } })); }
  workSearch(q: string, kind: string, offset: number, limit = 30): Promise<WorkEntry[]> {
    return firstValueFrom(this.http.get<WorkEntry[]>(`${this.base}/work/entries/search`, { params: { q, kind, offset, limit } }));
  }
  workEntry(id: string): Promise<WorkEntry> { return firstValueFrom(this.http.get<WorkEntry>(`${this.base}/work/entries/${id}`)); }
  createWorkEntry(r: WorkEntryRequest): Promise<WorkEntry> { return firstValueFrom(this.http.post<WorkEntry>(`${this.base}/work/entries`, r)); }
  updateWorkEntry(id: string, r: WorkEntryRequest): Promise<WorkEntry> { return firstValueFrom(this.http.put<WorkEntry>(`${this.base}/work/entries/${id}`, r)); }
  deleteWorkEntry(id: string): Promise<void> { return firstValueFrom(this.http.delete<void>(`${this.base}/work/entries/${id}`)); }

  // Salud, Economía, Deporte y Cuidado personal
  personalConsent(): Promise<{ granted: boolean }> { return firstValueFrom(this.http.get<{ granted: boolean }>(`${this.base}/personal/consent`)); }
  grantPersonalConsent(): Promise<unknown> { return firstValueFrom(this.http.post(`${this.base}/personal/consent`, {})); }
  personalList(m: PersonalModule): Promise<PersonalEntry[]> { return firstValueFrom(this.http.get<PersonalEntry[]>(`${this.base}/personal/${m}/entries`)); }
  savePersonal(m: PersonalModule, r: PersonalRequest, id?: string): Promise<PersonalEntry> {
    const url = `${this.base}/personal/${m}/entries`;
    return firstValueFrom(id ? this.http.put<PersonalEntry>(`${url}/${id}`, r) : this.http.post<PersonalEntry>(url, r));
  }
  deletePersonal(m: PersonalModule, id: string): Promise<void> { return firstValueFrom(this.http.delete<void>(`${this.base}/personal/${m}/entries/${id}`)); }

  exportData(): Promise<unknown> { return firstValueFrom(this.http.get<unknown>(`${this.base}/me/export`)); }
  deleteAccount(): Promise<void> { return firstValueFrom(this.http.delete<void>(`${this.base}/me`)); }
}

/** Mensaje legible de un error HTTP (problem+json del backend). */
export function errorMessage(e: unknown): string {
  const err = e as { error?: { detail?: string; title?: string }; status?: number };
  if (err?.error?.detail) return err.error.detail;
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const status = err?.status ?? -1;
  // Sin red: el navegador da 0; con el service worker activo da un 504 vacío. Con el servidor gratuito dormido: 502/503/504.
  if (offline && (status === 0 || status === 502 || status === 503 || status === 504)) {
    return 'Sin conexión a Internet. Revisa tu red y vuelve a intentarlo: no se ha guardado nada.';
  }
  if ((e as { statusText?: string })?.statusText === 'timeout') return 'El servidor ha tardado demasiado en responder (tiempo de espera agotado). Pulsa «Reintentar»: si se repite, puede haber un problema en el servidor.';
  if (status === 0) return 'No se puede conectar con el servidor. Puede estar parado o despertando: espera un momento y pulsa «Reintentar».';
  if (status === 502 || status === 503 || status === 504) {
    return 'El servidor no responde ahora mismo (el alojamiento gratuito puede estar despertando). Espera un minuto y vuelve a intentarlo.';
  }
  if (status === 401) return 'Tu sesión ha caducado. Vuelve a iniciar sesión.';
  return 'Ha ocurrido un error inesperado.';
}
