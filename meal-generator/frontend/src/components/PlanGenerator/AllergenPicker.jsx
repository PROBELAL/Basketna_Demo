import { text } from '../../text.js';
import styles from './PlanGenerator.module.css';

export const ALLERGENS = ['Eggs', 'Fish', 'Gluten', 'Milk', 'Sesame'];
export function hasAllergen(meal, wanted = []) {
  return (meal?.allergens || []).some((value) => wanted.some((item) => item.toLowerCase() === String(value).toLowerCase()));
}
export default function AllergenPicker({ value = [], onChange, lang }) {
  const tr = (key, vars) => text(key, lang, vars);
  function toggle(allergen) {
    onChange(value.includes(allergen) ? value.filter((item) => item !== allergen) : [...value, allergen]);
  }
  return <div className={styles.allergenField}>
    <span className={styles.allergenLabel}>{tr('avoid_allergen')}</span>
    <div className={styles.allergenChoices} role="group" aria-label={tr('avoid_allergen')}>
      {ALLERGENS.map((allergen) => <button key={allergen} type="button"
        className={`${styles.allergenChoice} ${value.includes(allergen) ? styles.allergenSelected : ''}`}
        aria-pressed={value.includes(allergen)} onClick={() => toggle(allergen)}>
        {tr(`allergen_${allergen}`)}
      </button>)}
    </div>
  </div>;
}
