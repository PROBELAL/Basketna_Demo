import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { money, nameOf, text } from '../../text.js';
import styles from './BmiCalculator.module.css';

const activities = ['sedentary', 'light', 'moderate', 'active', 'very_active'];

const dietEmojis = {
  balanced: '🥗',
  keto: '🥑',
  tayyibat: '🍚',
  vegetarian: '🥦',
  christian_fasting: '🌿',
  high_protein: '💪',
  diabetes: '🍎',
};
const emptyProfile = { sex: 'f', age: '', weightKg: '', heightCm: '', activity: 'sedentary', goal: 'maintain' };

// Choose a diet and get personal daily targets. The weekly planner follows both.
export default function MyNutrition({ lang, nutrition, setNutrition, onDietChange, openPlanner, user, openLogin }) {
  const [meta, setMeta] = useState(null);
  const [targets, setTargets] = useState(null);
  const [form, setForm] = useState(nutrition.profile || emptyProfile);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const tr = (key, vars) => text(key, lang, vars);

  useEffect(() => {
    const controller = new AbortController();
    async function loadMeta() {
      try {
        const response = await apiFetch('/api/meta', { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) setError(data.message);
        else setMeta(data);
      } catch {
        if (!controller.signal.aborted) setError(tr('no_server'));
      }
    }
    loadMeta();
    return () => controller.abort();
  }, []);

  async function getTargets(wanted) {
    const response = await apiFetch('/api/nutrition/targets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(wanted),
    });
    const data = await response.json();
    if (response.status === 400) return null;
    if (!response.ok) throw new Error(data.message);
    return data;
  }

  useEffect(() => {
    let outdated = false;
    getTargets(nutrition)
      .then((data) => !outdated && setTargets(data))
      .catch(() => !outdated && setError(tr('no_server')));
    return () => { outdated = true; };
  }, [nutrition]);

  async function saveProfile(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const data = await getTargets({ diet: nutrition.diet, profile: form });
      if (!data?.profile) setError(tr('profile_invalid'));
      else {
        setForm(data.profile);
        setNutrition((current) => ({ ...current, profile: data.profile }));
      }
    } catch {
      setError(tr('no_server'));
    } finally {
      setSaving(false);
    }
  }

  function clearProfile() {
    setForm(emptyProfile);
    setError('');
    setNutrition((current) => ({ ...current, profile: null }));
  }

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const resolveNames = (keys) => {
    const resolved = [];
    let missing = 0;
    for (const key of keys) {
      const name = nameOf(meta?.staples?.[key], lang);
      if (name) resolved.push(name);
      else missing += 1;
    }
    return { names: resolved.join(' · '), missing };
  };
  const renderNames = (keys, emptyKey) => {
    if (!Array.isArray(keys)) return tr('ingredient_names_unavailable');
    if (keys.length === 0) return tr(emptyKey);
    const result = resolveNames(keys);
    return <>
      {result.names && <>{result.names} </>}
      {result.missing > 0 && <span className="muted">{tr(result.names ? 'ingredient_names_partial' : 'ingredient_names_unavailable')}</span>}
    </>;
  };

  return (
    <>
      <h2>🥗 {tr('nutrition_title')}</h2>
      <p className="muted">{tr('nutrition_intro')}</p>
      {!user && <p className="muted small">{tr('guest_nutrition_note')} <button type="button" className="link" onClick={openLogin}>{tr('login')}</button></p>}
      <p className="flash warn small">💡 {tr('medical_note')}</p>
      {error && <p className="flash warn">{error}</p>}

      <div className={styles.diets}>
        {meta?.diets.map((d) => (
          <article key={d.key} className={`card ${styles.diet} ${d.key === nutrition.diet ? styles.chosen : ''}`}>
            <h3>{dietEmojis[d.key] || '🍽️'} {tr(`diet_${d.key}`)}</h3>
            <p className="small">{tr(`diet_${d.key}_desc`)}</p>
            {Array.isArray(d.allowedOnly) && <p className="small"><strong>{tr('allowed_label')}:</strong> {renderNames(d.allowedOnly, 'no_allowed_items')}</p>}
            <p className="small"><strong>{tr('excluded_label')}:</strong> {renderNames(d.excluded, 'no_excluded_items')}</p>
            {d.caution && <p className="small">⚠️ {tr(`caution_${d.key}`)}</p>}
            {d.unconfirmed?.length > 0 && (() => {
              const unresolved = resolveNames(d.unconfirmed);
              return <p className="small">{unresolved.names && tr('uncertain_ingredients', { items: unresolved.names })}{unresolved.missing > 0 && <span className="muted">{tr(unresolved.names ? 'ingredient_names_partial' : 'ingredient_names_unavailable')}</span>}</p>;
            })()}
            {d.sources.length > 0 && (
              <details className="muted small">
                <summary>{tr('sources_label')}</summary>
                {d.sources.map((s) => <div key={s}>{s}</div>)}
              </details>
            )}
            <div className={styles.choose}>
              {d.key === nutrition.diet
                ? <span className="chip">✓ {tr('chosen')}</span>
                : <button className="secondary" onClick={() => onDietChange ? onDietChange(d.key) : setNutrition((current) => ({ ...current, diet: d.key }))}>{tr('choose')}</button>}
            </div>
          </article>
        ))}
      </div>

      <form className="card" onSubmit={saveProfile}>
        <h3>👤 {tr('profile_title')}</h3>
        <p className="muted small">{tr('profile_note')}</p>
        <div className="form-row">
          <label>{tr('sex')}
            <select value={form.sex} onChange={update('sex')}>
              <option value="f">{tr('sex_f')}</option>
              <option value="m">{tr('sex_m')}</option>
            </select>
          </label>
          <label>{tr('age')}<input type="number" min="18" max="100" value={form.age} onChange={update('age')} required /></label>
          <label>{tr('weight_kg')}<input type="number" min="30" max="250" step="any" value={form.weightKg} onChange={update('weightKg')} required /></label>
          <label>{tr('height_cm')}<input type="number" min="120" max="230" step="any" value={form.heightCm} onChange={update('heightCm')} required /></label>
          <label>{tr('activity')}
            <select value={form.activity} onChange={update('activity')}>
              {activities.map((a) => <option key={a} value={a}>{tr(`activity_${a}`)}</option>)}
            </select>
          </label>
          <label>{tr('goal')}
            <select value={form.goal} onChange={update('goal')}>
              {['lose', 'maintain', 'gain'].map((g) => <option key={g} value={g}>{tr(`goal_${g}`)}</option>)}
            </select>
          </label>
        </div>
        <div className="actions">
          <button type="submit" disabled={saving}>{tr('save_profile')}</button>
          {nutrition.profile && <button type="button" className="secondary" disabled={saving} onClick={clearProfile}>{tr('clear_profile')}</button>}
        </div>
      </form>

      {targets && (
        <div className="card">
          <h3>🎯 {tr('targets_title')}</h3>
          <p>{targets.energy ? tr('energy_line', { kcal: money(targets.energy) }) : tr('no_profile_line')}</p>
          <div className="table-wrap">
            <table>
              <tbody>
                {targets.targets.map((t) => (
                  <tr key={t.key}>
                    <th>{lang === 'ar' ? t.labelAr : t.labelEn}</th>
                    <td className="num" dir="ltr">
                      {[t.min != null && `≥ ${Math.round(t.min)}`, t.max != null && `≤ ${Math.round(t.max)}`].filter(Boolean).join(' · ')}
                    </td>
                    <td>{tr(t.unit)}</td>
                    <td className="muted small">{t.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="actions">
            <button className="mint" onClick={openPlanner}>✨ {tr('build_my_week')}</button>
          </div>
        </div>
      )}
    </>
  );
}
