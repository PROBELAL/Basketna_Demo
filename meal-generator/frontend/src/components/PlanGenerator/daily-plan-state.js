export function dailyPlanHasAllergen(plan, allergens = []) {
  const wanted = allergens.map((value) => String(value).trim().toLowerCase());
  if (!plan?.meals) return false;
  return Object.values(plan.meals).some((meal) =>
    (meal?.allergens || []).some((value) =>
      wanted.includes(String(value).trim().toLowerCase())));
}

export function dailyPlanFitsDiet(plan, diet = 'balanced') {
  if (!plan?.meals || diet === 'balanced') return true;
  return Object.values(plan.meals).every((meal) => {
    if (meal?.mine === true || meal?.own === true) return false;
    return Array.isArray(meal?.diets) && meal.diets.includes(diet);
  });
}

export function sanitizeDailyPlan(plan, allergens = [], diet = 'balanced') {
  return dailyPlanHasAllergen(plan, allergens) || !dailyPlanFitsDiet(plan, diet) ? null : plan;
}
