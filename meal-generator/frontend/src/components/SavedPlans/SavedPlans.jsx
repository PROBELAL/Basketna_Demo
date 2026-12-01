import { useEffect, useState } from 'react';
import styles from './SavedPlans.module.css';

export default function SavedPlans({ currentPlan }) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadPlans() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/plans');
      const data = await response.json();
      if (!response.ok) setError(data.message);
      else setPlans(data);
    } catch {
      setError('Could not reach the server');
    }
    setLoading(false);
  }

  useEffect(() => {
    loadPlans();
  }, []);

  async function saveCurrentPlan() {
    setError('');
    setMessage('');
    const { breakfast, lunch, dinner } = currentPlan.meals;
    try {
      const response = await fetch('/api/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mealIds: { breakfast: breakfast._id, lunch: lunch._id, dinner: dinner._id },
        }),
      });
      const data = await response.json();
      if (!response.ok) return setError(data.message);
      setPlans([data, ...plans]);
      setMessage('Plan saved');
    } catch {
      setError('Could not reach the server');
    }
  }

  async function deletePlan(id) {
    setError('');
    try {
      const response = await fetch(`/api/plans/${id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) return setError(data.message);
      setPlans(plans.filter((p) => p._id !== id));
    } catch {
      setError('Could not reach the server');
    }
  }

  return (
    <section>
      <div className="section-head">
        <h2 className={styles.title}>Saved Plans</h2>
        <span className="muted">{plans.length} saved</span>
      </div>

      <div className="actions">
        <button className="mint" onClick={saveCurrentPlan} disabled={!currentPlan}>Save current plan</button>
        {!currentPlan && <span className="muted small">Generate a plan first in Plan Generator.</span>}
      </div>

      {message && <p className="flash">{message}</p>}
      {error && <p className="flash warn">{error}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && plans.length === 0 && <p className="card muted">No saved plans yet.</p>}

      {plans.map((plan) => (
        <article key={plan._id} className="card">
          <div className={styles.head}>
            <span className="muted small">{new Date(plan.createdAt).toLocaleString()}</span>
            <button className="danger" onClick={() => deletePlan(plan._id)}>Delete</button>
          </div>
          <div className={styles.meals}>
            {['breakfast', 'lunch', 'dinner'].map((type) => (
              <span key={type}>
                <span className={`chip ${type}`}>{type}</span> {plan.meals[type].name}
              </span>
            ))}
          </div>
          <p className={styles.totals}>
            <strong className={styles.price}>{plan.totalPrice} EGP</strong>
            <span className="muted"> · 🔥 {plan.totalCalories} kcal</span>
          </p>
        </article>
      ))}
    </section>
  );
}
