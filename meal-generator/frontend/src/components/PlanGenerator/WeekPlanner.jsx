import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { dayNames, mealEmoji, money, nameOf, text } from '../../text.js';
import WeekResults from './WeekResults.jsx';
import styles from './PlanGenerator.module.css';

const slots = ['breakfast', 'lunch', 'dinner'];

export default function WeekPlanner({ lang, week, setWeek, nutrition }) {
  const [meta, setMeta] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [budget, setBudget] = useState('');
  const [loading, setLoading] = useState('');
  const [error, setError] = useState('');
  const tr = (key, vars) => text(key, lang, vars);
  const { diet, profile } = nutrition;

  useEffect(() => {
    let active = true;
    async function loadMeta() {
      try {
        const response = await apiFetch('/api/meta');
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || tr('no_server'));
        if (active) setMeta(data);
      } catch (err) {
        if (active) setError(err.message || tr('no_server'));
      }
    }
    loadMeta();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!meta || Object.keys(week.plan).length === 0) {
      setAnalysis(null);
      return;
    }
    let active = true;
    async function analyze() {
      try {
        const response = await apiFetch('/api/week/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...week, diet, profile: profile ?? undefined }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || tr('no_server'));
        if (active) setAnalysis(data);
      } catch (err) {
        if (active) setError(err.message || tr('no_server'));
      }
    }
    analyze();
    return () => { active = false; };
  }, [week, meta, diet, profile]);

  async function suggest(kind) {
    setLoading(kind);
    setError('');
    setSuggestion(null);
    try {
      const response = await apiFetch(`/api/week/${kind}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ people: week.people, budget: Number(budget), diet, profile: profile ?? undefined }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.notice === 'budget_too_low'
          ? tr(data.notice, { minimum: money(data.minimum) })
          : data.notice ? tr(data.notice) : data.message || tr('no_server'));
      } else {
        setSuggestion({ ...data, kind });
        setWeek({ ...week, plan: data.plan });
      }
    } catch (err) {
      setError(err.message || tr('no_server'));
    } finally {
      setLoading('');
    }
  }

  function chooseMeal(cell, key) {
    const plan = Object.fromEntries(Object.entries(week.plan).filter(([, meal]) => fitsDiet(meta.meals[meal])));
    if (key) plan[cell] = key;
    else delete plan[cell];
    setSuggestion(null);
    setWeek({ ...week, plan });
  }

  if (!meta) return <p className={error ? 'flash warn' : 'muted'}>{error || tr('loading')}</p>;
  if (Object.keys(meta.meals).length === 0) return <p className="card muted">{tr('no_prices')}</p>;

  const fitsDiet = (meal) => meal?.diets.includes(diet);
  const shopName = (key) => nameOf(meta.shops.find((shop) => shop.key === key), lang) || key;
  const targetName = (key) => {
    const target = analysis?.checks.find((check) => check.target.key === key)?.target;
    return target ? nameOf({ nameAr: target.labelAr, nameEn: target.labelEn }, lang) : tr(`target_${key}`);
  };
  const people = week.people === '' ? meta.settings.default_people : week.people;

  return (
    <>
      <h2 className={styles.title}>{tr('plan_my_week')}</h2>
      <p className="muted small">{tr(`diet_${diet}`)}</p>
      <div className="card">
        <form className="form-row" onSubmit={(event) => { event.preventDefault(); suggest('cheapest'); }}>
          <label>{tr('people')}
            <input type="number" min="1" max="20" value={people}
              onChange={(event) => setWeek({ ...week, people: event.target.value })} />
          </label>
          <button type="submit" disabled={loading !== ''}>
            {loading === 'cheapest' ? tr('generating') : `✨ ${tr('optimize')}`}
          </button>
        </form>
        <p className="muted small">{tr('optimize_hint', { times: meta.settings.max_repeat })}</p>
        <form className={styles.budget} onSubmit={(event) => { event.preventDefault(); suggest('budget'); }}>
          <div className="form-row">
            <label>💰 {tr('budget_label')}
              <input type="number" min="1" max="1000000" step="any" value={budget}
                onChange={(event) => setBudget(event.target.value)} required />
            </label>
            <button type="submit" className="mint" disabled={loading !== ''}>
              {loading === 'budget' ? tr('generating') : tr('budget_button')}
            </button>
          </div>
          <p className="muted small">{tr('budget_hint')}</p>
        </form>
      </div>

      {error && <p className="flash warn">{error}</p>}
      {suggestion?.kind === 'cheapest' && (
        <p className="flash">{tr('optimized_at', { shop: shopName(suggestion.shop), cost: money(suggestion.costPerPerson) })}</p>
      )}
      {suggestion?.relaxed?.length > 0 && (
        <p className="flash warn">{tr('relaxed', { items: suggestion.relaxed.map(targetName).join(' · ') })}</p>
      )}
      {suggestion?.kind === 'budget' && (
        <div className="flash">
          {tr('budget_result', {
            budget: money(suggestion.budget), total: money(suggestion.total), shop: shopName(suggestion.shop),
            left: money(suggestion.budget - suggestion.total),
          })}
          <div className="small">
            {tr('coverage_title')} {Object.entries(suggestion.coverage)
              .map(([key, value]) => `${targetName(key)} ${Math.round(value * 100)}%`).join(' · ')}
          </div>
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
                  const chosen = fitsDiet(meta.meals[week.plan[cell]]) ? week.plan[cell] : '';
                  const choices = Object.values(meta.meals).filter((meal) =>
                    meal.slot === slot && fitsDiet(meal));
                  return (
                    <td key={slot}>
                      <select aria-label={`${dayName} ${tr(slot)}`} value={chosen}
                        onChange={(event) => chooseMeal(cell, event.target.value)}>
                        <option value="">—</option>
                        {choices.map((meal) => (
                          <option key={meal.key} value={meal.key}>
                            {mealEmoji(meal.key, slot)} {nameOf(meal, lang)}
                          </option>
                        ))}
                      </select>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {analysis ? <WeekResults analysis={analysis} meta={meta} lang={lang} />
        : <p className="card muted">{tr('rec_empty')}</p>}
    </>
  );
}
