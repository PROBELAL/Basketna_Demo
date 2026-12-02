import { useEffect, useState } from 'react';
import styles from './ShoppingList.module.css';

export default function ShoppingList() {
  const [list, setList] = useState({ _id: null, items: [] });
  const [plans, setPlans] = useState([]);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const listResponse = await fetch('/api/shopping-lists');
      const listData = await listResponse.json();
      if (!listResponse.ok) setError(listData.message);
      else setList(listData);

      // Saved plans, so the user can add a plan's meals to the list
      const plansResponse = await fetch('/api/plans');
      const plansData = await plansResponse.json();
      if (plansResponse.ok) setPlans(plansData);
    } catch {
      setError('Could not reach the server');
    }
    setLoading(false);
  }

  useEffect(() => {
    loadData();
  }, []);

  async function addItems(items) {
    setError('');
    try {
      const response = await fetch('/api/shopping-lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const data = await response.json();
      if (!response.ok) return setError(data.message);
      setList(data);
      return true;
    } catch {
      setError('Could not reach the server');
    }
  }

  async function addItem(e) {
    e.preventDefault();
    const ok = await addItems([{ name, estimatedPrice: Number(price) }]);
    if (ok) {
      setName('');
      setPrice('');
    }
  }

  function addFromPlan() {
    const plan = plans.find((p) => p._id === selectedPlanId);
    if (!plan) return;
    const { breakfast, lunch, dinner } = plan.meals;
    addItems([breakfast, lunch, dinner].map((m) => ({ name: m.name, estimatedPrice: m.price })));
  }

  async function togglePurchased(item) {
    setError('');
    try {
      const response = await fetch(`/api/shopping-lists/${list._id}/items/${item._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purchased: !item.purchased }),
      });
      const data = await response.json();
      if (!response.ok) setError(data.message);
      else setList(data);
    } catch {
      setError('Could not reach the server');
    }
  }

  async function deleteItem(itemId) {
    setError('');
    try {
      const response = await fetch(`/api/shopping-lists/${list._id}/items/${itemId}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) setError(data.message);
      else setList(data);
    } catch {
      setError('Could not reach the server');
    }
  }

  const total = list.items.reduce((sum, i) => sum + i.estimatedPrice, 0);
  const remaining = list.items.filter((i) => !i.purchased).reduce((sum, i) => sum + i.estimatedPrice, 0);

  return (
    <section>
      <h2 className={styles.title}>Shopping List</h2>

      <div className="stats">
        <div className="stat"><strong>{total} EGP</strong><span>Total cost</span></div>
        <div className="stat"><strong>{remaining} EGP</strong><span>Still to buy</span></div>
        <div className="stat"><strong>{list.items.filter((i) => i.purchased).length}/{list.items.length}</strong><span>Items bought</span></div>
      </div>

      <form className="card form-row" onSubmit={addItem}>
        <label>Item<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label>Estimated price (EGP)<input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} required /></label>
        <button type="submit">Add item</button>
      </form>

      {plans.length > 0 && (
        <div className="card form-row">
          <label className={styles.planPick}>From a saved plan
            <select value={selectedPlanId} onChange={(e) => setSelectedPlanId(e.target.value)}>
              <option value="">Choose a saved plan…</option>
              {plans.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.meals.breakfast.name} · {p.meals.lunch.name} · {p.meals.dinner.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="secondary" onClick={addFromPlan} disabled={!selectedPlanId}>
            Add plan meals
          </button>
        </div>
      )}

      {error && <p className="flash warn">{error}</p>}
      {loading && <p className="muted">Loading…</p>}

      <div className="card">
        {!loading && list.items.length === 0 && <p className="muted">Your shopping list is empty.</p>}
        <ul className={styles.list}>
          {list.items.map((item) => (
            <li key={item._id}>
              <label>
                <input type="checkbox" checked={item.purchased} onChange={() => togglePurchased(item)} />
                <span className={styles.name}>{item.name}</span>
                <span className={styles.cost}>{item.estimatedPrice} EGP</span>
              </label>
              <button className="danger" onClick={() => deleteItem(item._id)}>Delete</button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
