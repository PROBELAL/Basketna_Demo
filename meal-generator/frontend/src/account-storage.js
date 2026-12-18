const diets = ['balanced', 'keto', 'tayyibat', 'vegetarian', 'christian_fasting', 'high_protein', 'diabetes'];

export function readNutrition(storage, userId) {
  const defaults = { diet: 'balanced', profile: null };
  if (!userId) return defaults;
  try {
    const saved = JSON.parse(storage.getItem(`nutrition:${userId}`));
    if (saved && diets.includes(saved.diet)) {
      return {
        diet: saved.diet,
        profile: saved.profile && typeof saved.profile === 'object' && !Array.isArray(saved.profile)
          ? saved.profile : null,
      };
    }
  } catch {
    // Missing, corrupt or unavailable storage starts with this account's defaults.
  }
  return defaults;
}

export function writeNutrition(storage, userId, nutrition) {
  if (!userId) return;
  try {
    storage.setItem(`nutrition:${userId}`, JSON.stringify({ diet: nutrition.diet, profile: nutrition.profile }));
  } catch {
    // Preferences still work in memory when storage is unavailable.
  }
}
