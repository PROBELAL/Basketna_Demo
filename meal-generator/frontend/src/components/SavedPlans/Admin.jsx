import { apiFetch } from '../../api.js';
import { useState } from 'react';
import { text } from '../../text.js';
import Dishes from './Dishes.jsx';
import Products from './Products.jsx';
import styles from './SavedPlans.module.css';

// The Admin page: sign in, then add, edit and delete dishes and products. Visitors do not need it.
export default function Admin({ lang, user, setUser }) {
  const [page, setPage] = useState('dishes');
  const [form, setForm] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const tr = (key, vars) => text(key, lang, vars);

  async function signIn(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) setError(response.status === 401 ? tr('login_failed') : data.message);
      else {
        setUser(data.user);
        setForm({ email: '', password: '' });
      }
    } catch {
      setError(tr('no_server'));
    }
    setLoading(false);
  }

  async function signOut() {
    try {
      const response = await apiFetch('/api/auth/logout', { method: 'POST' });
      if (response.ok) setUser(null);
    } catch {
      setError(tr('no_server'));
    }
  }

  if (!user) {
    return (
      <section>
        <h2 className={styles.title}>{tr('admin_title')}</h2>
        <form className={`card ${styles.login}`} onSubmit={signIn}>
          {error && <p className="flash warn">{error}</p>}
          <label>{tr('email')}
            <input type="email" autoComplete="username" dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required autoFocus />
          </label>
          <label>{tr('password')}
            <input type="password" autoComplete="current-password" dir="ltr" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          </label>
          <button type="submit" disabled={loading}>{tr('login')}</button>
        </form>
      </section>
    );
  }

  return (
    <section>
      <div className="pills">
        {['dishes', 'products'].map((p) => (
          <button key={p} aria-pressed={page === p} onClick={() => setPage(p)}>{tr(p)}</button>
        ))}
        <button onClick={signOut}>{tr('logout')}</button>
      </div>
      {error && <p className="flash warn">{error}</p>}
      {page === 'dishes' ? <Dishes lang={lang} /> : <Products lang={lang} />}
    </section>
  );
}
