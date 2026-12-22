export function currentWeekEstimate(analysis, fallback) {
  if (!analysis) return fallback;
  return analysis.totals.find((row) => row.missing.length === 0)?.total ?? null;
}

export function replaceWeekPlan(week, plan) {
  return { ...week, plan, savedTotal: null, savedShop: null, todayTotal: undefined };
}

export function sanitizeWeekPlan(plan, meals, ownMeals, diet, allergens = []) {
  const ownByKey = Object.fromEntries(ownMeals.map((meal) => [meal.key, meal]));
  const wanted = allergens.map((value) => String(value).trim().toLowerCase());
  return Object.fromEntries(Object.entries(plan).filter(([, key]) => {
    const meal = meals[key] || ownByKey[key];
    const fitsDiet = meal?.own ? diet === 'balanced' : meal?.diets?.includes(diet);
    const hasAllergen = (meal?.allergens || []).some((value) =>
      wanted.includes(String(value).trim().toLowerCase()));
    return Boolean(meal) && fitsDiet && !hasAllergen;
  }));
}

function samePlan(left, right) {
  const a = Object.entries(left || {}).sort(([x], [y]) => x.localeCompare(y));
  const b = Object.entries(right || {}).sort(([x], [y]) => x.localeCompare(y));
  return JSON.stringify(a) === JSON.stringify(b);
}

export function updateWeekPreferences(week, diet, meals, ownMeals) {
  const safePlan = sanitizeWeekPlan(week.plan, meals, ownMeals, diet, week.allergens || []);
  const dietChanged = (week.diet || 'balanced') !== diet;
  if (!dietChanged && samePlan(week.plan, safePlan)) return week;
  return { ...replaceWeekPlan(week, safePlan), diet };
}

export function updateWeekDiet(week, nextDiet, meals, ownMeals) {
  const safePlan = sanitizeWeekPlan(week.plan, meals, ownMeals, nextDiet, week.allergens || []);
  return { ...replaceWeekPlan(week, safePlan), diet: nextDiet };
}

export function updateWeekAllergens(week, nextAllergens, meals, ownMeals, diet) {
  const nextWeek = { ...week, allergens: nextAllergens, diet };
  return replaceWeekPlan(
    nextWeek,
    sanitizeWeekPlan(week.plan, meals, ownMeals, diet, nextAllergens),
  );
}

export function weeklyKnownCost(analysis, catalogRow) {
  return (catalogRow?.total ?? 0) + (analysis?.outsideTotal ?? 0) + (analysis?.ownTotal ?? 0);
}
