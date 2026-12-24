export function filterMeals(meals, { type = '', diet = '', allergens = [] } = {}) {
  const selected = new Set(allergens.map((value) => String(value).trim().toLowerCase()));
  return meals.filter((meal) => {
    if (type && meal.type !== type) return false;
    if (diet && !meal.diets?.includes(diet)) return false;
    return !(meal.allergens || []).some((value) => selected.has(String(value).trim().toLowerCase()));
  });
}
