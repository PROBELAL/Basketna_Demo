import { apiFetch } from '../../api.js';
import { useEffect, useRef, useState } from 'react';
import { fixed, mealEmoji, messageText, text } from '../../text.js';
import { requestDailyPlan } from './daily-plan-request.js';
import { sanitizeDailyPlan } from './daily-plan-state.js';
import WeekPlanner from './WeekPlanner.jsx';
import styles from './PlanGenerator.module.css';

const emoji = { breakfast: '🍳', lunch: '🍲', dinner: '🍽️' };

export default function PlanGenerator({ plan, setPlan, lang, week, setWeek, nutrition, user, initialView }) {
  const [view, setView] = useState(initialView ?? (Object.keys(week.plan).length > 0 ? 'week' : 'day'));
  const [budget, setBudget] = useState('');
  const allergens = week.allergens || [];
  const allergensKey = JSON.stringify(allergens);
  const diet = nutrition?.diet || 'balanced';
  const dailyRequestId = useRef(0);
  const dailyPreferencesRef = useRef(null);
  dailyPreferencesRef.current = { budget, diet, allergens };
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const tr = (key, vars) => text(key, lang, vars);
  const mealName = (meal) => (lang === 'ar' && meal.nameAr) || meal.name;

  useEffect(() => {
    dailyRequestId.current += 1;
    setLoading(false);
    setError(null);
    setPlan((current) => sanitizeDailyPlan(current, allergens, diet));
  }, [diet, allergensKey, view]);

  useEffect(() => () => {
    dailyRequestId.current += 1;
  }, []);

  async function generate(excludeMealIds = []) {
    const requestId = ++dailyRequestId.current;
    const snapshot = JSON.stringify({ budget: Number(budget), allergens, diet, excludeMealIds });
    setLoading(true);
    await requestDailyPlan({
      request: () => apiFetch('/api/generate-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ budget: Number(budget), allergens, diet, excludeMealIds }),
      }),
      setPlan,
      setError,
      isCurrent: () => requestId === dailyRequestId.current && snapshot === JSON.stringify({
        budget: Number(dailyPreferencesRef.current.budget),
        allergens: dailyPreferencesRef.current.allergens,
        diet: dailyPreferencesRef.current.diet,
        excludeMealIds,
      }),
    });
    if (requestId === dailyRequestId.current) setLoading(false);
  }

  function toggleAllergen(value) {
    const nextAllergens = allergens.includes(value)
      ? allergens.filter((item) => item !== value)
      : [...allergens, value];
    dailyRequestId.current += 1;
    setLoading(false);
    setPlan((current) => sanitizeDailyPlan(current, nextAllergens, diet));
    setError(null);
    setWeek((current) => ({
      ...current,
      allergens: nextAllergens,
      savedTotal: undefined,
      savedShop: undefined,
      todayTotal: undefined,
    }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    generate();
  }

  function regenerate() {
    const { breakfast, lunch, dinner } = plan.meals;
    generate([breakfast._id, lunch._id, dinner._id]);
  }

  return (
    <section>
      <div className="pills">
        {['day', 'week'].map((item) => (
          <button key={item} aria-pressed={view === item} onClick={() => setView(item)}>
            {tr(`plan_my_${item}`)}
          </button>
        ))}
      </div>

      {view === 'week' && <WeekPlanner lang={lang} week={week} setWeek={setWeek} nutrition={nutrition} user={user} />}

      {view === 'day' && <>
        <h2 className={styles.title}>{tr('plan_my_day')}</h2>
        <form className="card form-row" onSubmit={handleSubmit}>
          <label>{tr('daily_budget')}
            <input type="number" min="0" step="any" value={budget}
              onChange={(event) => setBudget(event.target.value)} required />
          </label>
          <div className={styles.allergenField}>
            <span className={styles.allergenLabel}>{tr('avoid_allergen')}</span>
            <div className={styles.allergenChoices} role="group" aria-label={tr('avoid_allergen')}>
              {['Eggs', 'Fish', 'Gluten', 'Milk', 'Sesame'].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`${styles.allergenChoice} ${allergens.includes(value) ? styles.allergenSelected : ''}`}
                  aria-pressed={allergens.includes(value)}
                  onClick={() => toggleAllergen(value)}
                >
                  {tr(`allergen_${value}`)}
                </button>
              ))}
            </div>
          </div>
          <button type="submit" disabled={loading}>{loading ? tr('generating') : tr('generate_plan')}</button>
          {plan && <button type="button" className="secondary" onClick={regenerate} disabled={loading}>
            {tr('regenerate')}
          </button>}
        </form>

        {error && <p className="flash warn">{error.key ? tr(error.key) : messageText(error.message, lang)}</p>}
        {plan && <>
          <div className="stats">
            <div className="stat"><strong>{fixed(plan.totalPrice)} {tr('egp')}</strong><span>{tr('total_price')}</span></div>
            <div className="stat"><strong>{plan.totalCalories}</strong><span>{tr('total_calories')}</span></div>
            <div className="stat"><strong>3</strong><span>{tr('meals_today')}</span></div>
          </div>
          <div className="meal-grid">
            {['breakfast', 'lunch', 'dinner'].map((type) => {
              const meal = plan.meals[type];
              return <article key={type} className={`meal ${type}`}>
                <div className="art" aria-hidden="true">{emoji[type]}</div>
                <div className="body">
                  <span><span className={`chip ${type}`}>{tr(type)}</span></span>
                  <h3>{meal.emoji || mealEmoji(meal.key, type)} {mealName(meal)}</h3>
                  {meal.mine === true && <span className="badge">⭐ {tr('my_dish')}</span>}
                  <div className="cost">{fixed(meal.price)} <small>{tr('egp')}</small></div>
                  <div className="facts"><span>🔥 {meal.calories} {tr('kcal_short')}</span></div>
                  {meal.allergens.length > 0 && <p className="fits">
                    {meal.allergens.map((allergenName) => <span key={allergenName} className="badge">
                      {tr(`allergen_${allergenName}`) || allergenName}</span>)}
                  </p>}
                </div>
              </article>;
            })}
          </div>
        </>}
      </>}
    </section>
  );
}
