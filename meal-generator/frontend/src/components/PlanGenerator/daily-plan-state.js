export function dailyPlanHasAllergen(plan, allergens = []) {
  if (!plan?.meals) return false;
  return Object.values(plan.meals).some((meal) =>
    (meal?.allergens || []).some((value) =>
      allergens.some((allergen) => allergen.toLowerCase() === String(value).toLowerCase())));
}

export function sanitizeDailyPlan(plan, allergens = []) {
  return dailyPlanHasAllergen(plan, allergens) ? null : plan;
}
