import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { messageText, text } from '../../text.js';
import styles from './BmiCalculator.module.css';

export default function BmiCalculator({ lang }) {
  const [form, setForm] = useState({ weightKg: '', heightCm: '', age: '' });
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const tr = (key, vars) => text(key, lang, vars);
  const dateText = (value) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB').format(new Date(value));

  async function loadHistory() {
    try {
      const response = await apiFetch('/api/calculations');
      const data = await response.json();
      if (!response.ok) setError(messageText(data.message, lang));
      else setHistory(data);
    } catch {
      setError(tr('no_server'));
    }
  }

  useEffect(() => {
    loadHistory();
  }, [lang]);

  async function calculate(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/calculations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weightKg: Number(form.weightKg),
          heightCm: Number(form.heightCm),
          age: Number(form.age),
        }),
      });
      const data = await response.json();
      if (!response.ok) setError(messageText(data.message, lang));
      else {
        setResult(data);
        setHistory([data, ...history].slice(0, 10));
      }
    } catch {
      setError(tr('no_server'));
    }
    setLoading(false);
  }

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  return (
    <section>
      <h2 className={styles.title}>{tr('bmi_title')}</h2>

      <form className="card form-row" onSubmit={calculate}>
        <label>{tr('weight_kg')}<input type="number" min="0" step="any" value={form.weightKg} onChange={update('weightKg')} required /></label>
        <label>{tr('height_cm')}<input type="number" min="0" step="any" value={form.heightCm} onChange={update('heightCm')} required /></label>
        <label>{tr('age')}<input type="number" min="0" step="any" value={form.age} onChange={update('age')} required /></label>
        <button type="submit" disabled={loading}>{loading ? tr('calculating') : tr('calculate')}</button>
      </form>

      {error && <p className="flash warn">{error}</p>}

      {result && (
        <>
          <div className="stats">
            <div className="stat"><strong>{result.bmi}</strong><span>{tr('bmi')}</span></div>
            <div className="stat"><strong>{tr(`bmi_${result.bmiCategory}`)}</strong><span>{tr('category')}</span></div>
            <div className="stat"><strong>{result.dailyCalories}</strong><span>{tr('daily_calories')} ({tr('kcal_short')})</span></div>
          </div>
          <p className="muted small">{tr('bmi_note')}</p>
        </>
      )}

      <div className="card">
        <h3>{tr('recent_calculations')}</h3>
        {history.length === 0 ? (
          <p className="muted">{tr('no_calculations')}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>{tr('date')}</th><th>{tr('weight_kg')}</th><th>{tr('height_cm')}</th><th>{tr('age')}</th><th>{tr('bmi')}</th><th>{tr('category')}</th><th>{tr('kcal_short')}</th></tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h._id}>
                    <td className="muted small">{dateText(h.createdAt)}</td>
                    <td>{h.weightKg} kg</td>
                    <td>{h.heightCm} cm</td>
                    <td>{h.age}</td>
                    <td className={styles.num}>{h.bmi}</td>
                    <td>{tr(`bmi_${h.bmiCategory}`)}</td>
                    <td className={styles.num}>{h.dailyCalories}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
