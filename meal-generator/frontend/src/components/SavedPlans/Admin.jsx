import { useState } from 'react';
import { text } from '../../text.js';
import Login from './Login.jsx';
import Dishes from './Dishes.jsx';
import Products from './Products.jsx';

// Frontend visibility complements the server's adminOnly authorization.
export default function Admin({ lang, user, setUser }) {
  const [page, setPage] = useState('dishes');
  const tr = (key) => text(key, lang);
  if (!user) return <Login lang={lang} onLogin={setUser} />;
  if (user.role !== 'admin') return <p className="flash warn">{tr('auth_admin_only')}</p>;

  return (
    <section>
      <div className="pills">
        {['dishes', 'products'].map((p) => (
          <button key={p} aria-pressed={page === p} onClick={() => setPage(p)}>{tr(p)}</button>
        ))}
      </div>
      {page === 'dishes' ? <Dishes lang={lang} /> : <Products lang={lang} />}
    </section>
  );
}
