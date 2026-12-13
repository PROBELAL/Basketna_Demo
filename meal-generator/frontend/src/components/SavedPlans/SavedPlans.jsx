import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { fixed, messageText, text } from '../../text.js';
import styles from './SavedPlans.module.css';
import WeeklyPlans from './WeeklyPlans.jsx';

export default function SavedPlans({ currentPlan, lang, week, openWeek }) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const tr = (key, vars) => text(key, lang, vars);
  const mealName = (meal) => (lang === 'ar' && meal.nameAr) || meal.name;
  const dateTime = (value) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));

  async function loadPlans() {
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/plans');
      const data = await response.json();
      if (!response.ok) setError(messageText(data.message, lang));
      else setPlans(data);
    } catch {
      setError(tr('no_server'));
    }
    setLoading(false);
  }

  useEffect(() => {
    loadPlans();
  }, [lang]);

  async function saveCurrentPlan() {
    setError('');
    setMessage('');
    const { breakfast, lunch, dinner } = currentPlan.meals;
    try {
      const response = await apiFetch('/api/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mealIds: { breakfast: breakfast._id, lunch: lunch._id, dinner: dinner._id },
        }),
      });
      const data = await response.json();
      if (!response.ok) return setError(messageText(data.message, lang));
      setPlans([data, ...plans]);
      setMessage(tr('plan_saved'));
    } catch {
      setError(tr('no_server'));
    }
  }

  async function deletePlan(id) {
    setError('');
    try {
      const response = await apiFetch(`/api/plans/${id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) return setError(messageText(data.message, lang));
      setPlans(plans.filter((p) => p._id !== id));
    } catch {
      setError(tr('no_server'));
    }
  }

  return (
    <>
    <section>
      <div className="section-head">
        <h2 className={styles.title}>{tr('Saved Plans')}</h2>
        <span className="muted">{tr('n_saved', { n: plans.length })}</span>
      </div>

      <div className="actions">
        <button className="mint" onClick={saveCurrentPlan} disabled={!currentPlan}>{tr('save_current_plan')}</button>
        {!currentPlan && <span className="muted small">{tr('generate_first')}</span>}
      </div>

      {message && <p className="flash">{message}</p>}
      {error && <p className="flash warn">{error}</p>}
      {loading && <p className="muted">{tr('loading')}</p>}
      {!loading && plans.length === 0 && <p className="card muted">{tr('no_saved_plans')}</p>}

      {plans.map((plan) => (
        <article key={plan._id} className="card">
          <div className={styles.head}>
            <span className="muted small">{dateTime(plan.createdAt)}</span>
            <button className="danger" onClick={() => deletePlan(plan._id)}>{tr('delete')}</button>
          </div>
          <div className={styles.meals}>
            {['breakfast', 'lunch', 'dinner'].map((type) => (
              <span key={type}>
                <span className={`chip ${type}`}>{tr(type)}</span> {mealName(plan.meals[type])}
              </span>
            ))}
          </div>
          <p className={styles.totals}>
            <strong className={styles.price}>{fixed(plan.totalPrice)} {tr('egp')}</strong>
            <span className="muted"> · 🔥 {plan.totalCalories} {tr('kcal_short')}</span>
          </p>
        </article>
      ))}
    </section>
    <WeeklyPlans lang={lang} week={week} openWeek={openWeek} />
    </>
  );
}
