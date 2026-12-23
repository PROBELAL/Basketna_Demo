import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { fixed, mealEmoji, nameOf, text } from '../../text.js';

const emptyForm = { name: '', nameAr: '', type: 'breakfast', price: '', calories: '', allergens: '', ingredients: [] };

// Admin: add, edit and delete dishes
export default function Dishes({ lang }) {
  const [dishes, setDishes] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(null); // the dish being added or edited
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('loading');
  const tr = (key, vars) => text(key, lang, vars);

  async function loadDishes() {
    setStatus('loading');
    try {
      const [response, metaResponse] = await Promise.all([apiFetch('/api/meals'), apiFetch('/api/meta')]);
      const data = await response.json();
      const meta = await metaResponse.json();
      if (!response.ok || !metaResponse.ok) {
        setStatus('failed');
        return;
      }
      setDishes(data.filter((dish) => Boolean(dish.key)));
      setProducts(Object.values(meta.staples));
      setStatus('loaded');
    } catch {
      setStatus('failed');
    }
  }

  useEffect(() => {
    loadDishes();
  }, []);

  async function saveDish(e) {
    e.preventDefault();
    setError('');
    try {
      const response = await apiFetch(form._id ? `/api/admin/meals/${form._id}` : '/api/admin/meals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          nameAr: form.nameAr,
          type: form.type,
          price: Number(form.price),
          calories: Number(form.calories),
          allergens: form.allergens.split(',').map((a) => a.trim()).filter(Boolean),
          ingredients: form.ingredients.map((i) => ({ staple: i.staple, qty: Number(i.qty) })),
        }),
      });
      const data = await response.json();
      if (!response.ok) return setError(data.message);
      setForm(null);
      loadDishes();
    } catch {
      setError(tr('no_server'));
    }
  }

  async function deleteDish(dish) {
    if (!window.confirm(tr('confirm_delete', { name: name(dish) }))) return;
    setError('');
    try {
      const response = await apiFetch(`/api/admin/meals/${dish._id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) return setError(data.message);
      setForm(null);
      loadDishes();
    } catch {
      setError(tr('no_server'));
    }
  }

  function openForm(dish) {
    setError('');
    setForm(dish._id ? { ...emptyForm, ...dish, allergens: dish.allergens.join(', ') } : emptyForm);
    window.scrollTo(0, 0);
  }

  const name = (dish) => (lang === 'ar' && dish.nameAr) || dish.name;
  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const updateIngredient = (index, field, value) => setForm({
    ...form, ingredients: form.ingredients.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
  });
  const unit = (key) => tr(products.find((p) => p.key === key)?.unit);
  const shown = dishes.filter((d) => `${d.name} ${d.nameAr || ''}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      {error && <p className="flash warn">{error}</p>}

      {form ? (
        <form className="card" onSubmit={saveDish}>
          <h3>{tr(form._id ? 'edit_dish' : 'add_dish')}</h3>
          <div className="form-row">
            <label>{tr('name_en')}<input maxLength="100" dir="ltr" value={form.name} onChange={update('name')} required autoFocus /></label>
            <label>{tr('name_ar')}<input maxLength="100" dir="rtl" value={form.nameAr} onChange={update('nameAr')} placeholder={tr('optional')} /></label>
            <label>{tr('type')}
              <select value={form.type} onChange={update('type')}>
                {['breakfast', 'lunch', 'dinner'].map((t) => <option key={t} value={t}>{tr(t)}</option>)}
              </select>
            </label>
            <label>{tr('price_egp')}<input type="number" min="0" step="any" value={form.price} onChange={update('price')} required /></label>
            <label>{tr('calories')}<input type="number" min="0" step="any" value={form.calories} onChange={update('calories')} required /></label>
            <label>{tr('allergens')}<input placeholder="Milk, Gluten" value={form.allergens} onChange={update('allergens')} /></label>
          </div>

          <h3>{tr('dish_products')}</h3>
          <p className="muted small">{tr('dish_products_note')}</p>
          {form.ingredients.map((item, i) => (
            <div key={i} className="actions">
              <select aria-label={tr('products')} value={item.staple} onChange={(e) => updateIngredient(i, 'staple', e.target.value)} required>
                <option value="" />
                {products.map((p) => <option key={p.key} value={p.key}>{p.emoji || '🥗'} {nameOf(p, lang)}</option>)}
              </select>
              <input type="number" aria-label={tr('quantity')} placeholder={tr('quantity')} min="0" step="any" value={item.qty} onChange={(e) => updateIngredient(i, 'qty', e.target.value)} required />
              <span>{unit(item.staple)}</span>
              <button type="button" className="danger" onClick={() => setForm({ ...form, ingredients: form.ingredients.filter((_, j) => j !== i) })}>{tr('delete')}</button>
            </div>
          ))}
          <button type="button" className="link" onClick={() => setForm({ ...form, ingredients: [...form.ingredients, { staple: '', qty: '' }] })}>+ {tr('add_product')}</button>

          <div className="actions">
            <button type="submit">{tr('save')}</button>
            <button type="button" className="secondary" onClick={() => setForm(null)}>{tr('cancel')}</button>
          </div>
        </form>
      ) : (
        <div className="actions">
          <button className="mint" onClick={() => openForm({})}>+ {tr('add_dish')}</button>
          <input type="search" aria-label={tr('search')} placeholder={tr('search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      )}

      {!form && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>{tr('name')}</th><th>{tr('type')}</th><th>{tr('price_egp')}</th><th /></tr></thead>
            <tbody>
              {status !== 'loaded' || dishes.length === 0 || shown.length === 0 ? (
                <tr><td colSpan={4} className="muted">
                  {status === 'loading' ? tr('loading')
                    : status === 'failed' ? tr('dishes_load_failed')
                      : dishes.length === 0 ? tr('dishes_empty') : tr('dishes_no_match')}
                </td></tr>
              ) : shown.map((dish) => (
                <tr key={dish._id}>
                  <td>{mealEmoji(dish.key, dish.type, dish.emoji)} {name(dish)}</td>
                  <td><span className={`chip ${dish.type}`}>{tr(dish.type)}</span></td>
                  <td className="num">{fixed(dish.price)}</td>
                  <td>
                    <button className="danger" onClick={() => openForm(dish)}>✏️ {tr('edit')}</button>
                    <button className="danger" onClick={() => deleteDish(dish)}>🗑️ {tr('delete')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
