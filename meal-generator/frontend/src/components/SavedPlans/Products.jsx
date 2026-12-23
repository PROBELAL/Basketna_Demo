import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { fixed, groupEmoji, nameOf, text } from '../../text.js';

const groups = ['vegetables', 'fruits', 'starchy', 'protein', 'dairy', 'grains', 'legumes', 'fats', 'sugars', 'other'];
const emptyForm = { key: '', name: '', nameAr: '', unit: 'kg', foodGroup: 'vegetables', prices: {} };

// Admin: add, edit and delete products, with their price at each shop
export default function Products({ lang }) {
  const [products, setProducts] = useState([]);
  const [shops, setShops] = useState([]);
  const [prices, setPrices] = useState({}); // the latest price for each "product|shop"
  const [form, setForm] = useState(null); // the product being added or edited
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const tr = (key, vars) => text(key, lang, vars);

  async function loadProducts() {
    try {
      const [response, metaResponse] = await Promise.all([apiFetch('/api/prices'), apiFetch('/api/meta')]);
      const data = await response.json();
      const meta = await metaResponse.json();
      if (!response.ok || !metaResponse.ok) return setError(data.message || meta.message);
      setProducts(Object.values(meta.staples));
      setShops(data.shops);
      setPrices(data.prices);
    } catch {
      setError(tr('no_server'));
    }
  }

  useEffect(() => {
    loadProducts();
  }, []);

  async function saveProduct(e) {
    e.preventDefault();
    setError('');
    try {
      const response = await apiFetch(form.key ? `/api/admin/products/${form.key}` : '/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          nameAr: form.nameAr,
          unit: form.unit,
          foodGroup: form.foodGroup,
          prices: Object.fromEntries(shops.map((s) => [s.key, form.prices[s.key] ? Number(form.prices[s.key]) : null])),
        }),
      });
      const data = await response.json();
      if (!response.ok) return setError(data.message);
      setForm(null);
      loadProducts();
    } catch {
      setError(tr('no_server'));
    }
  }

  async function deleteProduct(product) {
    if (!window.confirm(tr('confirm_delete', { name: nameOf(product, lang) }))) return;
    setError('');
    try {
      const response = await apiFetch(`/api/admin/products/${product.key}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) {
        window.scrollTo(0, 0);
        return setError(data.message);
      }
      loadProducts();
    } catch {
      setError(tr('no_server'));
    }
  }

  function editProduct(product) {
    setError('');
    const known = shops.filter((s) => prices[`${product.key}|${s.key}`]);
    setForm({
      key: product.key, name: product.nameEn, nameAr: product.nameAr, unit: product.unit, foodGroup: product.foodGroup,
      prices: Object.fromEntries(known.map((s) => [s.key, fixed(prices[`${product.key}|${s.key}`].unitPrice)])),
    });
    window.scrollTo(0, 0);
  }

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const cheapest = (product) => Math.min(...shops.map((s) => prices[`${product.key}|${s.key}`]?.unitPrice ?? Infinity));
  const shown = products.filter((p) => `${p.nameEn} ${p.nameAr}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      {error && <p className="flash warn">{error}</p>}

      {form ? (
        <form className="card" onSubmit={saveProduct}>
          <h3>{tr(form.key ? 'edit_product' : 'add_product')}</h3>
          <div className="form-row">
            <label>{tr('name_en')}<input maxLength="100" dir="ltr" value={form.name} onChange={update('name')} required autoFocus /></label>
            <label>{tr('name_ar')}<input maxLength="100" dir="rtl" value={form.nameAr} onChange={update('nameAr')} placeholder={tr('optional')} /></label>
            <label>{tr('product_type')}
              <select value={form.foodGroup} onChange={update('foodGroup')}>
                {groups.map((g) => <option key={g} value={g}>{tr(`group_${g}`)}</option>)}
              </select>
            </label>
            <label>{tr('sold_by')}
              <select value={form.unit} onChange={update('unit')} disabled={form.key !== ''}>
                {['kg', 'liter', 'piece'].map((u) => <option key={u} value={u}>{tr(u)}</option>)}
              </select>
            </label>
          </div>

          <p className="muted small">{tr('prices_per', { unit: tr(form.unit) })}</p>
          <div className="form-row">
            {shops.map((s) => (
              <label key={s.key}>{s.emoji || '🏪'} {nameOf(s, lang)}
                <input type="number" min="0.01" step="any" value={form.prices[s.key] || ''} onChange={(e) => setForm({ ...form, prices: { ...form.prices, [s.key]: e.target.value } })} />
              </label>
            ))}
          </div>

          <div className="actions">
            <button type="submit">{tr('save')}</button>
            <button type="button" className="secondary" onClick={() => setForm(null)}>{tr('cancel')}</button>
          </div>
        </form>
      ) : (
        <div className="actions">
          <button className="mint" onClick={() => { setError(''); setForm(emptyForm); }}>+ {tr('add_product')}</button>
          <input type="search" aria-label={tr('search')} placeholder={tr('search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      )}

      {!form && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>{tr('name')}</th><th>{tr('price_egp')}</th><th /></tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.key}>
                  <td>{p.emoji || groupEmoji(p.foodGroup)} {nameOf(p, lang)}</td>
                  <td className="num">{cheapest(p) < Infinity ? `${fixed(cheapest(p))} / ${tr(p.unit)}` : '—'}</td>
                  <td>
                    <button className="danger" onClick={() => editProduct(p)}>✏️ {tr('edit')}</button>
                    <button className="danger" onClick={() => deleteProduct(p)}>🗑️ {tr('delete')}</button>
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
