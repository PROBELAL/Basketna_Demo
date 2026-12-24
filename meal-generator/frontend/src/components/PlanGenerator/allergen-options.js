export const ALLERGENS = ['Eggs', 'Fish', 'Gluten', 'Milk', 'Peanuts', 'Soy'];

export function supportedAllergens(values = []) {
  if (!Array.isArray(values)) return [];
  const selected = new Set(values.map((value) => String(value).trim().toLowerCase()));
  return ALLERGENS.filter((allergen) => selected.has(allergen.toLowerCase()));
}

// The picker sends the complete next selection. Replace the previous state;
// do not interpret the array as a single allergen to toggle.
export function replaceAllergenSelection(_previous, next) {
  return supportedAllergens(next);
}
