import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { dateText, fixed, messageText, nameOf, text } from '../../text.js';
import MealArtwork from './MealArtwork.jsx';
import AllergenPicker from '../PlanGenerator/AllergenPicker.jsx';
import { filterMeals } from './meal-filtering.js';
import Prices from './Prices.jsx';
import styles from './MealsCatalog.module.css';

const dietEmojis = {
  balanced: '🥗',
  keto: '🥑',
  tayyibat: '🍚',
  vegetarian: '🥦',
  christian_fasting: '🌿',
  high_protein: '💪',
  diabetes: '🍎',
};

const emptyForm = { name: '', type: 'breakfast', price: '', calories: '', allergens: '' };

export default function MealsCatalog({ lang, user, openLogin }) {
  const [meals, setMeals] = useState([]);
  const [meta, setMeta] = useState(null); // ingredients, shops, diets and counts
  const [view, setView] = useState('meals');
  const [diet, setDiet] = useState('');
  const [type, setType] = useState('');
  const [allergens, setAllergens] = useState([]);
  const [sort, setSort] = useState('cheapest');
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const tr = (key, vars) => text(key, lang, vars);

  async function loadMeals() {
    setLoading(true);
    setError('');
    try {
      const [response, metaResponse] = await Promise.all([apiFetch('/api/meals'), apiFetch('/api/meta')]);
      const data = await response.json();
      const metaData = await metaResponse.json();
      if (!response.ok) setError(messageText(data.message, lang));
      else if (!metaResponse.ok) setError(messageText(metaData.message, lang));
      else {
        setMeta(metaData);
        setMeals(data);
      }
    } catch {
      setError(tr('no_server'));
    }
    setLoading(false);
  }

  useEffect(() => {
    loadMeals();
  }, [lang]);

  async function addMeal(e) {
    e.preventDefault();
    setError('');
    try {
      const response = await apiFetch('/api/meals', {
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
      if (!response.ok) return setError(messageText(data.message, lang));
      setMeals([...meals, data]);
      setForm(emptyForm);
    } catch {
      setError(tr('no_server'));
    }
  }

  async function deleteMeal(id) {
    setError('');
    try {
      const response = await apiFetch(`/api/meals/${id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) return setError(messageText(data.message, lang));
      setMeals(meals.filter((m) => m._id !== id));
    } catch {
      setError(tr('no_server'));
    }
  }

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const price = (m) => m.costs?.[0]?.cost ?? m.price;
  const name = (m) => (lang === 'ar' && m.nameAr) || m.name;
  const shown = filterMeals(meals, { type, diet, allergens })
    .sort((a, b) => {
      if (sort === 'protein') return (b.proteinG ?? -1) - (a.proteinG ?? -1);
      if (sort === 'light') return a.calories - b.calories;
      if (sort === 'name') return name(a).localeCompare(name(b), lang);
      return price(a) - price(b);
    });
  const shopName = (key) => nameOf(meta?.shops.find((s) => s.key === key), lang);

  return (
    <section>
      <div className="section-head">
        <h2 className={styles.title}>{tr('Meals Catalog')}</h2>
        <span className="muted">{tr('n_meals', { n: meals.length })}</span>
      </div>

      <div className="pills">
        {['meals', 'prices'].map((v) => (
          <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{tr(`nav_${v}`)}</button>
        ))}
      </div>

      {view === 'prices' && <Prices lang={lang} />}

      {view === 'meals' && (
        <>
          {meta && meta.stats.meals > 0 && (
            <div className="stats">
              <div className="stat"><strong>{meta.stats.meals}</strong><span>{tr('stat_meals')}</span></div>
              <div className="stat"><strong>{meta.stats.shops}</strong><span>{tr('stat_shops')}</span></div>
              <div className="stat"><strong>{meta.stats.prices}</strong><span>{tr('stat_prices')}</span></div>
              <div className="stat"><strong>{dateText(meta.stats.latest, lang)}</strong><span>{tr('stat_latest')}</span></div>
            </div>
          )}

          {user ? <form className="card form-row" onSubmit={addMeal}>
            <label>{tr('name')}<input value={form.name} onChange={update('name')} required /></label>
            <label>{tr('type')}
              <select value={form.type} onChange={update('type')}>
                <option value="breakfast">{tr('breakfast')}</option>
                <option value="lunch">{tr('lunch')}</option>
                <option value="dinner">{tr('dinner')}</option>
              </select>
            </label>
            <label>{tr('price_egp')}<input type="number" min="0" step="any" value={form.price} onChange={update('price')} required /></label>
            <label>{tr('calories')}<input type="number" min="0" step="any" value={form.calories} onChange={update('calories')} required /></label>
            <label>{tr('allergens')}<input placeholder={tr('allergen_placeholder')} value={form.allergens} onChange={update('allergens')} /></label>
            <button type="submit">{tr('add_meal')}</button>
          </form> : <p className="card muted">{tr('auth_custom_meal_notice')}{' '}
            <button className="secondary" onClick={openLogin}>{tr('login')}</button></p>}
          {user && <p className="muted small">{tr('own_meal_hint')}</p>}

          {meta && (
            <div className="pills">
              <button aria-pressed={!diet} onClick={() => setDiet('')}>{tr('all')}</button>
              {meta.diets.filter((d) => d.key !== 'balanced').map((d) => (
                <button key={d.key} aria-pressed={diet === d.key} onClick={() => setDiet(d.key)}>
                  <span aria-hidden="true">{d.emoji || dietEmojis[d.key] || '🍽️'}</span> {tr(`diet_${d.key}`)}
                </button>
              ))}
            </div>
          )}
          <div className="card">
            <AllergenPicker value={allergens} onChange={setAllergens} lang={lang} />
          </div>
          <div className="pills">
            <button aria-pressed={!type} onClick={() => setType('')}>{tr('all')}</button>
            {['breakfast', 'lunch', 'dinner'].map((t) => (
              <button key={t} aria-pressed={type === t} onClick={() => setType(t)}>{tr(t)}</button>
            ))}
            <label className="small muted">{tr('sort_label')}{' '}
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                {['cheapest', 'protein', 'light', 'name'].map((s) => <option key={s} value={s}>{tr(`sort_${s}`)}</option>)}
              </select>
            </label>
          </div>

          {error && <p className="flash warn">{error}</p>}
          {loading && <p className="muted">{tr('loading')}</p>}
          {!loading && shown.length === 0 && <p className="card muted">{meals.length === 0 ? tr('no_meals') : tr('no_match')}</p>}

          <div className="meal-grid">
            {shown.map((meal) => (
              <article key={meal._id} className={`meal ${meal.type}`}>
                <div className="art" aria-hidden="true"><MealArtwork meal={{ ...meal, name: name(meal) }} /></div>
                <div className="body">
                  <span><span className={`chip ${meal.type}`}>{tr(meal.type)}</span></span>
                  <h3>{meal.emoji || '🍽️'} {name(meal)}</h3>
                  <div className="cost">{fixed(price(meal))} <small>{tr('egp')} {meal.costs && tr('per_serving')}</small></div>
                  {meal.costs?.length > 0 && <div className="muted small">{tr('at_shop', { shop: shopName(meal.costs[0].shop) })}</div>}
                  <div className="facts">
                    <span>🔥 {meal.calories} {tr('kcal_short')}</span>
                    {meal.costs && <span>💪 {Math.round(meal.proteinG)} {tr('protein_short')}</span>}
                    {meal.costs && <span>🌾 {Math.round(meal.netCarbsG)} {tr('net_carbs_short')}</span>}
                  </div>
                  {meal.allergens.length > 0 && (
                    <p className="fits">{meal.allergens.map((a) => <span key={a} className="badge">{tr(`allergen_${a}`) || a}</span>)}</p>
                  )}
                  {meal.diets?.length > 1 && (
                    <p className="muted small">{tr('fits')}: {meal.diets.filter((d) => d !== 'balanced').map((d) => tr(`diet_${d}`)).join(' · ')}</p>
                  )}
                  {meal.costs && meta && (
                    <p className="muted small">{tr('ingredients')}: {meal.ingredients.map((i) => nameOf(meta.staples[i.staple], lang)).join(' · ')}</p>
                  )}
                  {meal.costs?.length > 1 && (
                    <details className="small">
                      <summary>{tr('other_shops')}</summary>
                      {meal.costs.slice(1).map((c) => <div key={c.shop}>{shopName(c.shop)}: {fixed(c.cost)} {tr('egp')}</div>)}
                    </details>
                  )}
                  <div className={styles.footer}>
                    {user && !meal.key && meal.userId === user._id && <button className="danger" onClick={() => deleteMeal(meal._id)}>{tr('delete')}</button>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
