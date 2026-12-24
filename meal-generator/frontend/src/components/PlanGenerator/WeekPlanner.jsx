import { apiFetch } from '../../api.js';
import { useEffect, useRef, useState } from 'react';
import { dayNames, mealEmoji, messageText, money, nameOf, savedWeekInfo, text, weeklyAmount } from '../../text.js';
import WeekResults from './WeekResults.jsx';
import AllergenPicker, { hasAllergen } from './AllergenPicker.jsx';
import { supportedAllergens } from './allergen-options.js';
import { currentWeekEstimate, replaceWeekPlan, updateWeekAllergens, updateWeekPreferences, weeklyKnownCost } from './week-plan-state.js';
import styles from './PlanGenerator.module.css';

const slots = ['breakfast', 'lunch', 'dinner'];

export default function WeekPlanner({ lang, week, setWeek, nutrition, user }) {
  const [meta, setMeta] = useState(null);
  const [ownMeals, setOwnMeals] = useState([]);
  const [ownMealsLoaded, setOwnMealsLoaded] = useState(false);
  const [result, setResult] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [loading, setLoading] = useState('');
  const suggestionRequestId = useRef(0);
  const [error, setError] = useState(null);
  const tr = (key, vars) => text(key, lang, vars);
  const { diet, profile } = nutrition;
  const { plan, budget, savedTotal, todayTotal } = week;
  const allergens = supportedAllergens(week.allergens || []);
  const allergensKey = JSON.stringify(allergens);
  const planKey = JSON.stringify(plan);
  const suggestionContextRef = useRef(null);
  suggestionContextRef.current = { diet, profile, allergens, count: Number(week.people ?? meta?.settings.default_people), budget, planKey };
  const budgetValid = Number(budget) >= 1 && Number(budget) <= 1000000;
  const people = week.people ?? meta?.settings.default_people;
  const count = Number(people);
  const peopleValid = /^\d+$/.test(String(people).trim()) && Number.isInteger(count) && count >= 1 && count <= 20;
  const analysis = result?.plan === plan && result.count === count && result.diet === diet && result.profile === profile
    && JSON.stringify(result.allergens || []) === allergensKey ? result.data : null;
  const errorText = error?.key ? tr(error.key, error.vars) : messageText(error?.message, lang);

  function invalidateSuggestion() {
    suggestionRequestId.current += 1;
    setLoading('');
    setSuggestion(null);
  }

  useEffect(() => {
    let active = true;
    async function loadMeta() {
      try {
        const response = await apiFetch('/api/meta');
        const data = await response.json();
        if (!active) return;
        if (!response.ok) setError(data.message ? { message: data.message } : { key: 'no_server' });
        else setMeta(data);
      } catch {
        if (active) setError({ key: 'no_server' });
      }
    }
    loadMeta();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadOwnMeals() {
      if (!user?._id) {
        setOwnMeals([]);
        setOwnMealsLoaded(true);
        return;
      }
      try {
        const response = await apiFetch('/api/meals');
        const data = await response.json();
        if (active && response.ok) setOwnMeals(data.filter((meal) => !meal.key && meal.userId === user._id)
          .map((meal) => ({ ...meal, key: `own:${meal._id}`, slot: meal.type, own: true, nameEn: meal.name })));
      } catch {
        if (active) setOwnMeals([]);
      } finally {
        if (active) setOwnMealsLoaded(true);
      }
    }
    loadOwnMeals();
    return () => { active = false; };
  }, [user?._id]);

  useEffect(() => {
    if (!meta || !ownMealsLoaded) return;
    invalidateSuggestion();
    setWeek((current) => updateWeekPreferences(current, diet, meta.meals, ownMeals));
  }, [diet, allergensKey, meta, ownMeals, ownMealsLoaded]);

  useEffect(() => () => {
    suggestionRequestId.current += 1;
  }, []);

  useEffect(() => {
    if (!peopleValid || Object.keys(plan).length === 0) return;
    let active = true;
    async function analyze() {
      try {
        const response = await apiFetch('/api/week/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan, people: count, diet, allergens, profile: profile ?? undefined }),
        });
        const data = await response.json();
        if (!active) return;
        if (!response.ok) setError(data.message ? { message: data.message } : { key: 'no_server' });
        else setResult({ data, plan, count, diet, profile, allergens });
      } catch {
        if (active) setError({ key: 'no_server' });
      }
    }
    analyze();
    return () => { active = false; };
  }, [plan, count, peopleValid, diet, profile, JSON.stringify(allergens)]);

  async function suggest(kind) {
    const requestId = ++suggestionRequestId.current;
    const requestSnapshot = JSON.stringify({
      diet, profile, allergens, count,
      budget: kind === 'budget' ? Number(budget) : null,
      planKey,
    });
    const isCurrent = () => {
      const current = suggestionContextRef.current;
      return requestId === suggestionRequestId.current && requestSnapshot === JSON.stringify({
        diet: current.diet,
        profile: current.profile,
        allergens: current.allergens,
        count: current.count,
        budget: kind === 'budget' ? Number(current.budget) : null,
        planKey: current.planKey,
      });
    };
    if (!peopleValid) {
      setError({ key: 'people_invalid' });
      return;
    }
    if (kind === 'budget' && !budgetValid) {
      setError({ key: 'budget_invalid' });
      return;
    }
    setLoading(kind);
    setError(null);
    setSuggestion(null);
    try {
      const response = await apiFetch(`/api/week/${kind}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ people: count, budget: Number(budget), diet, allergens, profile: profile ?? undefined }),
      });
      const data = await response.json();
      if (!isCurrent()) return;
      if (!response.ok) {
        if (data.notice) {
          const vars = data.notice === 'budget_too_low' ? { minimum: money(data.minimum) } : undefined;
          setError({ key: data.notice, vars });
        } else {
          setError(data.message ? { message: data.message } : { key: 'no_server' });
        }
      } else {
        setSuggestion({ ...data, kind, count });
        setWeek((current) => replaceWeekPlan({ ...current, diet, allergens }, data.plan));
      }
    } catch {
      if (isCurrent()) setError({ key: 'no_server' });
    } finally {
      if (requestId === suggestionRequestId.current) setLoading('');
    }
  }

  function chooseMeal(cell, key) {
    const plan = Object.fromEntries(Object.entries(week.plan).filter(([, key]) => {
      const meal = meta.meals[key] || ownMeals.find((item) => item.key === key);
      return fitsDiet(meal) && !hasAllergen(meal, allergens);
    }));
    if (key) plan[cell] = key;
    else delete plan[cell];
    invalidateSuggestion();
    setWeek((current) => replaceWeekPlan(current, plan));
  }

  if (!meta) return <p className={error ? 'flash warn' : 'muted'}>{errorText || tr('loading')}</p>;
  if (Object.keys(meta.meals).length === 0 && ownMeals.length === 0) return <p className="card muted">{tr('no_prices')}</p>;

  const fitsDiet = (meal) => meal?.own ? diet === 'balanced' : meal?.diets?.includes(diet);
  const shopName = (key) => nameOf(meta.shops.find((shop) => shop.key === key), lang) || key;
  const targetName = (key) => {
    const target = analysis?.checks.find((check) => check.target.key === key)?.target;
    return target ? nameOf({ nameAr: target.labelAr, nameEn: target.labelEn }, lang) : tr(`target_${key}`);
  };
  const budgetSuggestion = suggestion?.kind === 'budget' ? suggestion : null;
  const row = budgetSuggestion
    ? analysis?.totals.find(({ shop }) => shop === budgetSuggestion.shop)
    : analysis?.totals.find(({ missing }) => missing.length === 0) ?? analysis?.totals[0];
  const hasComparedItems = analysis && Object.keys(analysis.qty).length > 0;
  const compared = row?.total ?? (hasComparedItems === false ? 0
    : budgetSuggestion?.count === count ? budgetSuggestion.total : null);
  const comparedComplete = row ? row.missing.length === 0 : hasComparedItems === false;
  const knownCost = weeklyKnownCost(analysis, row);
  const complete = comparedComplete && analysis?.outsideComplete;
  const difference = Number((Number(budget) - knownCost).toFixed(2));
  const overBudget = budgetValid && difference < 0;
  const showBudget = budgetValid && peopleValid && (analysis || budgetSuggestion);
  const amount = (value) => value == null ? '—' : `${weeklyAmount(value)} ${tr('egp')}`;

  return (
    <>
      <h2 className={styles.title}>{tr('plan_my_week')}</h2>
      <p className="muted small">{tr(`diet_${diet}`)}</p>
      <div className="card"><AllergenPicker value={allergens} onChange={(next) => {
        invalidateSuggestion();
        setWeek((current) => updateWeekAllergens(current, next, meta.meals, ownMeals, diet));
      }} lang={lang} /></div>
      <div className="card">
        <form className="form-row" noValidate onSubmit={(event) => { event.preventDefault(); suggest('cheapest'); }}>
          <label>{tr('people')}
            <input type="number" min="1" max="20" value={people ?? ''}
              onChange={(event) => {
                const people = event.target.value;
                invalidateSuggestion();
                setError(null);
                setWeek((current) => ({
                  ...current, people, todayTotal: current.todayTotal === undefined ? undefined : null,
                }));
              }} />
          </label>
          <button type="submit" disabled={loading !== ''}>
            {loading === 'cheapest' ? tr('generating') : `✨ ${tr('optimize')}`}
          </button>
        </form>
        <p className="muted small">{tr('optimize_hint', { times: meta.settings.max_repeat })}</p>
        <form className={styles.budget} noValidate onSubmit={(event) => { event.preventDefault(); suggest('budget'); }}>
          <div className="form-row">
            <label>💰 {tr('budget_label')}
              <input type="number" min="1" max="1000000" step="any" value={budget}
                onChange={(event) => { invalidateSuggestion(); setError(null); setWeek({ ...week, budget: event.target.value }); }} required />
            </label>
            <button type="submit" className="mint" disabled={loading !== ''}>
              {loading === 'budget' ? tr('generating') : tr('budget_button')}
            </button>
          </div>
          <p className="muted small">{tr('budget_hint')}</p>
        </form>
      </div>

      {errorText && <p className="flash warn" role="alert">{errorText}</p>}
      {todayTotal !== undefined && <p className="flash">
        {savedWeekInfo({ budget, savedTotal, total: currentWeekEstimate(analysis, todayTotal) }, lang)}
      </p>}
      {suggestion?.kind === 'cheapest' && (
        <p className="flash">{tr('optimized_at', { shop: shopName(suggestion.shop), cost: money(suggestion.costPerPerson) })}</p>
      )}
      {suggestion?.relaxed?.length > 0 && (
        <p className="flash warn">{tr('relaxed', { items: suggestion.relaxed.map(targetName).join(' · ') })}</p>
      )}
      {showBudget && (
        <div className={overBudget ? 'flash warn' : 'flash'}>
          <strong>{tr('budget_result_head', { budget: amount(budget) })}</strong>
          <div>{tr('budget_compared', { cost: amount(compared) })}
            {row?.missing.length > 0 && ' *'}
            {compared != null && (row?.shop || budgetSuggestion?.shop) &&
              ` · ${tr('at_shop', { shop: shopName(row?.shop ?? budgetSuggestion.shop) })}`}
          </div>
          <div>{tr('budget_personal_dishes', { cost: amount(analysis?.ownTotal ?? 0) })}</div>
          <div>{tr('budget_outside', { cost: amount(analysis?.outsideTotal) })}
            {analysis?.outside.map((item) => {
              const name = nameOf(meta.staples[item.staple], lang) || item.staple;
              return <div className="small" key={item.staple}>{item.cost == null
                ? tr('budget_unpriced', { item: name })
                : `${name}: ${amount(item.cost)}`}</div>;
            })}
          </div>
          <div>{complete ? tr('budget_complete', { cost: amount(knownCost) })
            : analysis ? tr('budget_incomplete') : tr('loading')}</div>
          {overBudget ? <div>{tr('budget_over', { cost: amount(-difference) })}</div>
            : complete && <div>{tr('budget_left', { cost: amount(difference) })}</div>}
          {budgetSuggestion && <div className="small">
            {tr('coverage_title')} {Object.entries(budgetSuggestion.coverage)
              .map(([key, value]) => `${targetName(key)} ${Math.round(value * 100)}%`).join(' · ')}
          </div>}
        </div>
      )}

      <div className="card table-wrap">
        <table className={styles.week}>
          <thead><tr><th />{slots.map((slot) => <th key={slot}>
            <span className={`chip ${slot}`}>{tr(slot)}</span>
          </th>)}</tr></thead>
          <tbody>
            {dayNames(lang).map((dayName, day) => (
              <tr key={day}>
                <th>{dayName}</th>
                {slots.map((slot) => {
                  const cell = `d${day}_${slot}`;
                  const selected = meta.meals[week.plan[cell]] || ownMeals.find((meal) => meal.key === week.plan[cell]);
                  const chosen = fitsDiet(selected) && !hasAllergen(selected, allergens) ? week.plan[cell] : '';
                  const choices = Object.values(meta.meals).filter((meal) =>
                    meal.slot === slot && fitsDiet(meal) && !hasAllergen(meal, allergens));
                  const personalChoices = ownMeals.filter((meal) => meal.slot === slot && fitsDiet(meal) && !hasAllergen(meal, allergens));
                  return (
                    <td key={slot}>
                      <select aria-label={`${dayName} ${tr(slot)}`} value={chosen}
                        onChange={(event) => chooseMeal(cell, event.target.value)}>
                        <option value="">—</option>
                        {personalChoices.length > 0 && <optgroup label={tr('my_dishes')}>
                          {personalChoices.map((meal) => <option key={meal.key} value={meal.key}>⭐ {nameOf({ nameEn: meal.nameEn, nameAr: meal.nameAr }, lang) || meal.name}</option>)}
                        </optgroup>}
                        <optgroup label={tr('catalog')}>
                          {choices.map((meal) => <option key={meal.key} value={meal.key}>{mealEmoji(meal.key, slot, meal.emoji)} {nameOf(meal, lang)}</option>)}
                        </optgroup>
                      </select>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ownMeals.length > 0 && <p className="muted small">{tr('own_dishes_week_hint')}</p>}
      {analysis ? <WeekResults analysis={analysis} meta={meta} lang={lang} />
        : <p className="card muted">{tr('rec_empty')}</p>}
    </>
  );
}
