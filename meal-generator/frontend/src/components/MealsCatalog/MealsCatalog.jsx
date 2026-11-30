import { useEffect, useState } from 'react';
import styles from './MealsCatalog.module.css';

const emptyForm = { name: '', type: 'breakfast', price: '', calories: '', allergens: '' };
const emoji = { breakfast: '🍳', lunch: '🍲', dinner: '🍽️' };

export default function MealsCatalog() {
  const [meals, setMeals] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadMeals() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/meals');
      const data = await response.json();
      if (!response.ok) setError(data.message);
      else setMeals(data);
    } catch {
      setError('Could not reach the server');
    }
    setLoading(false);
  }

  useEffect(() => {
    loadMeals();
  }, []);

  async function addMeal(e) {
    e.preventDefault();
    setError('');
    try {
      const response = await fetch('/api/meals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          type: form.type,
          price: Number(form.price),
          calories: Number(form.calories),
          allergens: form.allergens.split(',').map((a) => a.trim()).filter(Boolean),
        }),
      });
      const data = await response.json();
      if (!response.ok) return setError(data.message);
      setMeals([...meals, data]);
      setForm(emptyForm);
    } catch {
      setError('Could not reach the server');
    }
  }

  async function deleteMeal(id) {
    setError('');
    try {
      const response = await fetch(`/api/meals/${id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) return setError(data.message);
      setMeals(meals.filter((m) => m._id !== id));
    } catch {
      setError('Could not reach the server');
    }
  }

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  return (
    <section>
      <div className="section-head">
        <h2 className={styles.title}>Meals Catalog</h2>
        <span className="muted">{meals.length} meals</span>
      </div>

      <form className="card form-row" onSubmit={addMeal}>
        <label>Name<input value={form.name} onChange={update('name')} required /></label>
        <label>Type
          <select value={form.type} onChange={update('type')}>
            <option value="breakfast">Breakfast</option>
            <option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option>
          </select>
        </label>
        <label>Price (EGP)<input type="number" min="0" step="any" value={form.price} onChange={update('price')} required /></label>
        <label>Calories<input type="number" min="0" step="any" value={form.calories} onChange={update('calories')} required /></label>
        <label>Allergens<input placeholder="Milk, Gluten" value={form.allergens} onChange={update('allergens')} /></label>
        <button type="submit">Add meal</button>
      </form>

      {error && <p className="flash warn">{error}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && meals.length === 0 && <p className="card muted">No meals yet. Add some above.</p>}

      <div className="meal-grid">
        {meals.map((meal) => (
          <article key={meal._id} className={`meal ${meal.type}`}>
            <div className="art" aria-hidden="true">{emoji[meal.type]}</div>
            <div className="body">
              <span><span className={`chip ${meal.type}`}>{meal.type}</span></span>
              <h3>{meal.name}</h3>
              <div className="cost">{meal.price} <small>EGP</small></div>
              <div className="facts"><span>🔥 {meal.calories} kcal</span></div>
              {meal.allergens.length > 0 && (
                <p className="fits">{meal.allergens.map((a) => <span key={a} className="badge">{a}</span>)}</p>
              )}
              <div className={styles.footer}>
                <button className="danger" onClick={() => deleteMeal(meal._id)}>Delete</button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
