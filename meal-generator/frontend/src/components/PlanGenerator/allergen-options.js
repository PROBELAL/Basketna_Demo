export const ALLERGENS = ['Eggs', 'Fish', 'Gluten', 'Milk', 'Peanuts', 'Soy'];

export function supportedAllergens(values = []) {
  if (!Array.isArray(values)) return [];
  const selected = new Set(values.map((value) => String(value).trim().toLowerCase()));
  return ALLERGENS.filter((allergen) => selected.has(allergen.toLowerCase()));
}
