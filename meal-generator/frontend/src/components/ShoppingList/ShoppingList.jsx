import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { fixed, text } from '../../text.js';
import WeekList from './WeekList.jsx';
import styles from './ShoppingList.module.css';

export default function ShoppingList({ lang, week, diet, openPlanner, userId, openLogin }) {
  const [view, setView] = useState(!userId || Object.keys(week.plan).length > 0 ? 'week_list' : 'my_list');
  const [list, setList] = useState({ _id: null, items: [] });
  const [plans, setPlans] = useState([]);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const tr = (key, vars) => text(key, lang, vars);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const listResponse = await apiFetch('/api/shopping-lists');
      const listData = await listResponse.json();
      if (!listResponse.ok) setError(listData.message);
      else setList(listData);

      const plansResponse = await apiFetch('/api/plans');
      const plansData = await plansResponse.json();
      if (plansResponse.ok) setPlans(plansData);
    } catch {
      setError(tr('no_server'));
    }
    setLoading(false);
  }

  useEffect(() => { if (userId) loadData(); }, [userId]);

  async function addItems(items) {
    setError('');
    try {
      const response = await apiFetch('/api/shopping-lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const data = await response.json();
      if (!response.ok) return setError(data.message);
      setList(data);
      return true;
    } catch {
      setError(tr('no_server'));
    }
  }

  async function addItem(event) {
    event.preventDefault();
    const ok = await addItems([{ name, estimatedPrice: Number(price) }]);
    if (ok) { setName(''); setPrice(''); }
  }

  function addFromPlan() {
    const plan = plans.find((item) => item._id === selectedPlanId);
    if (!plan) return;
    const { breakfast, lunch, dinner } = plan.meals;
    addItems([breakfast, lunch, dinner].map((meal) => ({
      name: (lang === 'ar' && meal.nameAr) || meal.name,
      estimatedPrice: meal.price,
    })));
  }

  async function togglePurchased(item) {
    setError('');
    try {
      const response = await apiFetch(`/api/shopping-lists/${list._id}/items/${item._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purchased: !item.purchased }),
      });
      const data = await response.json();
      if (!response.ok) setError(data.message);
      else setList(data);
    } catch {
      setError(tr('no_server'));
    }
  }

  async function deleteItem(itemId) {
    setError('');
    try {
      const response = await apiFetch(`/api/shopping-lists/${list._id}/items/${itemId}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) setError(data.message);
      else setList(data);
    } catch {
      setError(tr('no_server'));
    }
  }

  const total = list.items.reduce((sum, item) => sum + item.estimatedPrice, 0);
  const remaining = list.items.filter((item) => !item.purchased)
    .reduce((sum, item) => sum + item.estimatedPrice, 0);

  return (
    <section>
      <h2 className={styles.title}>{tr('Shopping List')}</h2>
      <div className="pills">
        {['my_list', 'week_list'].map((item) => (
          <button key={item} aria-pressed={view === item} onClick={() => setView(item)}>{tr(item)}</button>
        ))}
      </div>

      {view === 'week_list' && <WeekList lang={lang} week={week} diet={diet} openPlanner={openPlanner} userId={userId} />}

      {view === 'my_list' && (!userId ? (
        <div className="card">
          <p className="muted">{tr('guest_my_list')}</p>
          <button type="button" className="link" onClick={openLogin}>{tr('login')}</button>
        </div>
      ) : (
        <>
          <div className="stats">
            <div className="stat"><strong>{fixed(total)} {tr('egp')}</strong><span>{tr('total_cost')}</span></div>
            <div className="stat"><strong>{fixed(remaining)} {tr('egp')}</strong><span>{tr('still_to_buy')}</span></div>
            <div className="stat"><strong>{list.items.filter((item) => item.purchased).length}/{list.items.length}</strong><span>{tr('items_bought')}</span></div>
          </div>

          <form className="card form-row" onSubmit={addItem}>
            <label>{tr('item')}<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
            <label>{tr('estimated_price')}<input type="number" min="0" step="any" value={price}
              onChange={(event) => setPrice(event.target.value)} required /></label>
            <button type="submit">{tr('add_item')}</button>
          </form>

          {plans.length > 0 && (
            <div className="card form-row">
              <label className={styles.planPick}>{tr('from_saved_plan')}
                <select value={selectedPlanId} onChange={(event) => setSelectedPlanId(event.target.value)}>
                  <option value="">{tr('choose_saved_plan')}</option>
                  {plans.map((item) => (
                    <option key={item._id} value={item._id}>
                      {['breakfast', 'lunch', 'dinner'].map((slot) =>
                        (lang === 'ar' && item.meals[slot].nameAr) || item.meals[slot].name).join(' · ')}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="secondary" onClick={addFromPlan} disabled={!selectedPlanId}>
                {tr('add_plan_meals')}
              </button>
            </div>
          )}

          {error && <p className="flash warn">{error}</p>}
          {loading && <p className="muted">{tr('loading')}</p>}
          <div className="card">
            {!loading && list.items.length === 0 && <p className="muted">{tr('list_is_empty')}</p>}
            <ul className={styles.list}>
              {list.items.map((item) => (
                <li key={item._id}>
                  <label>
                    <input type="checkbox" checked={item.purchased} onChange={() => togglePurchased(item)} />
                    <span className={styles.name}>{item.name}</span>
                    <span className={styles.cost}>{fixed(item.estimatedPrice)} {tr('egp')}</span>
                  </label>
                  <button className="danger" onClick={() => deleteItem(item._id)}>{tr('delete')}</button>
                </li>
              ))}
            </ul>
          </div>
        </>
      ))}
    </section>
  );
}
