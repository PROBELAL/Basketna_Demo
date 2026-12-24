import { text } from '../../text.js';
import styles from './PlanGenerator.module.css';
import { ALLERGENS } from './allergen-options.js';
export { ALLERGENS, supportedAllergens } from './allergen-options.js';

export function hasAllergen(meal, wanted = []) {
  const selected = new Set(wanted.map((item) => String(item).trim().toLowerCase()));
  return (meal?.allergens || []).some((value) => selected.has(String(value).trim().toLowerCase()));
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
    <p className="muted small">{tr('allergen_data_notice')}</p>
  </div>;
}
