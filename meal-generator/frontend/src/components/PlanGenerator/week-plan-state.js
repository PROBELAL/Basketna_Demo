export function currentWeekEstimate(analysis, fallback) {
  if (!analysis) return fallback;
  return analysis.totals.find((row) => row.missing.length === 0)?.total ?? null;
}

export function replaceWeekPlan(week, plan) {
  return { ...week, plan, savedTotal: null, savedShop: null, todayTotal: undefined };
}

export function sanitizeWeekPlan(plan, meals, ownMeals, diet, allergens) {
  const ownByKey = Object.fromEntries(ownMeals.map((meal) => [meal.key, meal]));
  return Object.fromEntries(Object.entries(plan).filter(([, key]) => {
    const meal = meals[key] || ownByKey[key];
    const fitsDiet = meal?.own ? diet === 'balanced' : meal?.diets?.includes(diet);
    const hasAllergen = (meal?.allergens || []).some((value) =>
      allergens.some((allergen) => allergen.toLowerCase() === String(value).toLowerCase()));
    return Boolean(meal) && fitsDiet && !hasAllergen;
  }));
}

export function updateWeekAllergens(week, nextAllergens, meals, ownMeals, diet) {
  return replaceWeekPlan(
    { ...week, allergens: nextAllergens },
    sanitizeWeekPlan(week.plan, meals, ownMeals, diet, nextAllergens),
  );
}
