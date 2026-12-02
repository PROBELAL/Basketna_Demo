import { useEffect, useState } from 'react';
import styles from './BmiCalculator.module.css';

export default function BmiCalculator() {
  const [form, setForm] = useState({ weightKg: '', heightCm: '', age: '' });
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadHistory() {
    try {
      const response = await fetch('/api/calculations');
      const data = await response.json();
      if (!response.ok) setError(data.message);
      else setHistory(data);
    } catch {
      setError('Could not reach the server');
    }
  }

  useEffect(() => {
    loadHistory();
  }, []);

  async function calculate(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/calculations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weightKg: Number(form.weightKg),
          heightCm: Number(form.heightCm),
          age: Number(form.age),
        }),
      });
      const data = await response.json();
      if (!response.ok) setError(data.message);
      else {
        setResult(data);
        setHistory([data, ...history].slice(0, 10));
      }
    } catch {
      setError('Could not reach the server');
    }
    setLoading(false);
  }

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  return (
    <section>
      <h2 className={styles.title}>BMI & Daily Calories</h2>

      <form className="card form-row" onSubmit={calculate}>
        <label>Weight (kg)<input type="number" min="0" step="any" value={form.weightKg} onChange={update('weightKg')} required /></label>
        <label>Height (cm)<input type="number" min="0" step="any" value={form.heightCm} onChange={update('heightCm')} required /></label>
        <label>Age<input type="number" min="0" step="any" value={form.age} onChange={update('age')} required /></label>
        <button type="submit" disabled={loading}>{loading ? 'Calculating…' : 'Calculate'}</button>
      </form>

      {error && <p className="flash warn">{error}</p>}

      {result && (
        <>
          <div className="stats">
            <div className="stat"><strong>{result.bmi}</strong><span>BMI</span></div>
            <div className="stat"><strong>{result.bmiCategory}</strong><span>Category</span></div>
            <div className="stat"><strong>{result.dailyCalories}</strong><span>Daily calories (kcal)</span></div>
          </div>
          <p className="muted small">Daily calories use Mifflin-St Jeor (average of male and female) at a sedentary activity level.</p>
        </>
      )}

      <div className="card">
        <h3>Recent calculations</h3>
        {history.length === 0 ? (
          <p className="muted">No calculations yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Weight</th><th>Height</th><th>Age</th><th>BMI</th><th>Category</th><th>kcal</th></tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h._id}>
                    <td className="muted small">{new Date(h.createdAt).toLocaleDateString()}</td>
                    <td>{h.weightKg} kg</td>
                    <td>{h.heightCm} cm</td>
                    <td>{h.age}</td>
                    <td className={styles.num}>{h.bmi}</td>
                    <td>{h.bmiCategory}</td>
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
