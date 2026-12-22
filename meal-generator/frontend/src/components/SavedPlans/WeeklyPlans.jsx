import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { dateText, messageText, nameOf, savedWeekInfo, text } from '../../text.js';
import styles from './SavedPlans.module.css';

// Saved weeks
export default function WeeklyPlans({ lang, week, diet, openWeek }) {
  const [plans, setPlans] = useState([]);
  const [meta, setMeta] = useState(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const tr = (key, vars) => text(key, lang, vars);

  async function loadPlans() {
    try {
      const [plansResponse, metaResponse] = await Promise.all([apiFetch('/api/weekly-plans'), apiFetch('/api/meta')]);
      const plansData = await plansResponse.json();
      const metaData = await metaResponse.json();
      if (!plansResponse.ok || !metaResponse.ok) setError({ key: 'no_server' });
      else {
        setPlans(plansData);
        setMeta(metaData);
      }
    } catch {
      setError({ key: 'no_server' });
    }
    setLoading(false);
  }

  useEffect(() => {
    loadPlans();
  }, []);

  async function send(method, path, body) {
    setError(null);
    setBusy(true);
    try {
      const response = await apiFetch(`/api/weekly-plans${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) return setError(data.notice ? { key: data.notice } : { message: data.message });
      setTitle('');
      await loadPlans();
    } catch {
      setError({ key: 'no_server' });
    } finally { setBusy(false); }
  }

  async function reopen(id) {
    setError(null);
    setBusy(true);
    try {
      const response = await apiFetch(`/api/weekly-plans/${id}`);
      const saved = await response.json();
      if (!response.ok) return setError({ message: saved.message });
      openWeek({
        plan: saved.plan, people: saved.people, budget: saved.budget ?? '', diet: saved.diet || 'balanced', allergens: (saved.allergens || []).map((value) => ({ eggs: 'Eggs', fish: 'Fish', gluten: 'Gluten', milk: 'Milk', sesame: 'Sesame' }[value] || value)),
        savedTotal: saved.savedTotal, savedShop: saved.savedShop, todayTotal: saved.total,
      });
    } catch { setError({ key: 'no_server' }); }
    finally { setBusy(false); }
  }

  const shopName = (key) => nameOf(meta?.shops.find((s) => s.key === key), lang);
  const hasWeek = Object.keys(week.plan).length > 0;
  const budget = week.budget === '' || week.budget == null ? undefined : Number(week.budget);

  return (
    <>
      <div className="section-head">
        <h2 className={styles.title}>{tr('weekly_plans')}</h2>
        <span className="muted">{tr('n_saved', { n: plans.length })}</span>
      </div>

      <form className="card form-row" onSubmit={(e) => { e.preventDefault(); send('POST', '', { plan: week.plan, people: week.people, budget, title, allergens: week.allergens || [], diet }); }}>
        <label>{tr('plan_title')}
          <input maxLength="120" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('optional')} />
        </label>
        <button type="submit" className="mint" disabled={!hasWeek || busy}>{tr('save_week')}</button>
        {!hasWeek && <span className="muted small">{tr('week_first')}</span>}
      </form>

      {error && <p className="flash warn">{error.key ? tr(error.key) : messageText(error.message, lang)}</p>}
      {loading && <p className="muted">{tr('loading')}</p>}
      {!loading && plans.length === 0 && <p className="card muted">{tr('no_saved_weeks')}</p>}

      {plans.map((plan) => (
        <article key={plan._id} className="card">
          <div className={styles.head}>
            <strong>{plan.title}</strong>
            <span className="muted small">{dateText(plan.createdAt, lang)}</span>
          </div>
          <p className={styles.totals}>
            <strong>{savedWeekInfo(plan, lang)}</strong>{' '}
            <span className="muted">
              {plan.total != null && `${tr('at_shop', { shop: shopName(plan.shop) })} · `}
              {tr('people')}: {plan.people} · {tr('n_meals', { n: plan.mealCount })} · 🔥 {Math.round(plan.dailyCalories)} {tr('kcal_day')}
            </span>
          </p>
          <div className="actions">
            <button className="secondary" disabled={busy} onClick={() => reopen(plan._id)}>{tr('open')}</button>
            <button className="danger" disabled={busy} onClick={() => send('DELETE', `/${plan._id}`)}>{tr('delete')}</button>
          </div>
        </article>
      ))}
    </>
  );
}
