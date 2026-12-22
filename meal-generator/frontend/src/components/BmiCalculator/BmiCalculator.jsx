import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { messageText, text } from '../../text.js';
import styles from './BmiCalculator.module.css';

export default function BmiCalculator({ lang, nutrition, user, openLogin }) {
  const profile = nutrition?.profile;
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
    if (user) loadHistory();
    else setHistory([]);
  }, [lang, user]);
  useEffect(() => { setResult(null); setError(''); }, [profile]);

  async function calculate(e) {
    e.preventDefault();
    if (!profile) { setError(tr('bmi_profile_missing')); return; }
    if (!Number.isInteger(profile.age) || !Number.isFinite(profile.age) || profile.age < 18 || profile.age > 100) {
      setError(tr('bmi_invalid_age')); return;
    }
    if (typeof profile.weightKg !== 'number' || !Number.isFinite(profile.weightKg) || profile.weightKg < 30 || profile.weightKg > 250) {
      setError(tr('bmi_invalid_weight')); return;
    }
    if (typeof profile.heightCm !== 'number' || !Number.isFinite(profile.heightCm) || profile.heightCm < 120 || profile.heightCm > 230) {
      setError(tr('bmi_invalid_height')); return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/calculations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weightKg: Number(profile.weightKg),
          heightCm: Number(profile.heightCm),
          age: Number(profile.age),
          profile,
        }),
      });
      const data = await response.json();
      if (!response.ok) setError(messageText(data.message, lang));
      else {
        setResult(data);
        if (data.saved !== false) setHistory((current) => [data, ...current].slice(0, 10));
      }
    } catch {
      setError(tr('no_server'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <h2 className={styles.title}>{tr('bmi_title')}</h2>
      <form className="card form-row" onSubmit={calculate}>
        {profile ? <p className="muted small">{tr('bmi_profile_summary', { age: profile.age, weight: profile.weightKg, height: profile.heightCm })}</p>
          : <p className="muted small">{tr('bmi_profile_missing')}</p>}
        <button type="submit" disabled={loading || !profile}>{loading ? tr('calculating') : tr('calculate')}</button>
      </form>
      {error && <p className="flash warn">{error}</p>}
      {result && <>
        <div className="stats">
          <div className="stat"><strong>{result.bmi}</strong><span>{tr('bmi')}</span></div>
          <div className="stat"><strong>{tr('bmi_' + result.bmiCategory)}</strong><span>{tr('category')}</span></div>
          <div className="stat"><strong>{result.dailyCalories}</strong><span>{tr('daily_calories')}</span></div>
        </div>
        <p className="muted small">{tr('bmi_note')}</p>
      </>}
      <div className="card">
        <h3>{tr('recent_calculations')}</h3>
        {!user ? <div><p className="muted">{tr('guest_bmi_history')}</p>
          <button type="button" className="link" onClick={openLogin}>{tr('login')}</button></div>
          : history.length === 0 ? <p className="muted">{tr('no_calculations')}</p> :
          <div className="table-wrap"><table>
            <thead><tr><th>{tr('date')}</th><th>{tr('weight_kg')}</th><th>{tr('height_cm')}</th><th>{tr('age')}</th><th>{tr('bmi')}</th><th>{tr('category')}</th><th>{tr('daily_calories')}</th></tr></thead>
            <tbody>{history.map((h) => <tr key={h._id}>
              <td className="muted small">{dateText(h.createdAt)}</td><td>{h.weightKg} kg</td><td>{h.heightCm} cm</td><td>{h.age}</td>
              <td className={styles.num}>{h.bmi}</td><td>{tr('bmi_' + h.bmiCategory)}</td>
              <td className={styles.num}>{h.dailyCalories}<div className="muted small">{tr(h.calorieMethod === 'personalized_profile' ? 'planner_profile_method' : 'legacy_method')}</div></td>
            </tr>)}</tbody>
          </table></div>}
      </div>
    </section>
  );
}
