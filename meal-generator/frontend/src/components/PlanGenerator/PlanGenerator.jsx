import { useState } from 'react';
import styles from './PlanGenerator.module.css';

const emoji = { breakfast: '🍳', lunch: '🍲', dinner: '🍽️' };

export default function PlanGenerator({ plan, setPlan }) {
  const [budget, setBudget] = useState('');
  const [allergen, setAllergen] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function generate(excludeMealIds = []) {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/generate-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ budget: Number(budget), allergen, excludeMealIds }),
      });
      const data = await response.json();
      if (!response.ok) setError(data.message);
      else setPlan(data);
    } catch {
      setError('Could not reach the server');
    }
    setLoading(false);
  }

  function handleSubmit(e) {
    e.preventDefault();
    generate();
  }

  function regenerate() {
    const { breakfast, lunch, dinner } = plan.meals;
    generate([breakfast._id, lunch._id, dinner._id]);
  }

  return (
    <section>
      <h2 className={styles.title}>Plan my day</h2>

      <form className="card form-row" onSubmit={handleSubmit}>
        <label>Daily budget (EGP)
          <input type="number" min="0" step="any" value={budget} onChange={(e) => setBudget(e.target.value)} required />
        </label>
        <label>Allergen to avoid (optional)
          <input placeholder="e.g. Peanuts" value={allergen} onChange={(e) => setAllergen(e.target.value)} />
        </label>
        <button type="submit" disabled={loading}>{loading ? 'Generating…' : 'Generate plan'}</button>
        {plan && (
          <button type="button" className="secondary" onClick={regenerate} disabled={loading}>
            Regenerate
          </button>
        )}
      </form>

      {error && <p className="flash warn">{error}</p>}

      {plan && (
        <>
          <div className="stats">
            <div className="stat"><strong>{plan.totalPrice} EGP</strong><span>Total price</span></div>
            <div className="stat"><strong>{plan.totalCalories}</strong><span>Total calories</span></div>
            <div className="stat"><strong>3</strong><span>Meals today</span></div>
          </div>

          <div className="meal-grid">
            {['breakfast', 'lunch', 'dinner'].map((type) => {
              const meal = plan.meals[type];
              return (
                <article key={type} className={`meal ${type}`}>
                  <div className="art" aria-hidden="true">{emoji[type]}</div>
                  <div className="body">
                    <span><span className={`chip ${type}`}>{type}</span></span>
                    <h3>{meal.name}</h3>
                    <div className="cost">{meal.price} <small>EGP</small></div>
                    <div className="facts"><span>🔥 {meal.calories} kcal</span></div>
                    {meal.allergens.length > 0 && (
                      <p className="fits">{meal.allergens.map((a) => <span key={a} className="badge">{a}</span>)}</p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
