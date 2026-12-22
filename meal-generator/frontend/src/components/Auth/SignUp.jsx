import { useState } from 'react';
import { apiFetch } from '../../api.js';
import { text } from '../../text.js';
import styles from '../SavedPlans/SavedPlans.module.css';
import { signupError } from './signup-validation.js';

const emptyForm = { name: '', email: '', password: '', confirmPassword: '' };

export default function SignUp({ lang, onLogin }) {
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const tr = (key) => text(key, lang);
  const update = (field) => (event) => {
    const { value } = event.target;
    setForm((current) => ({ ...current, [field]: value }));
  };

  async function register(event) {
    event.preventDefault();
    if (loading) return;
    const validation = signupError(form);
    setError(validation);
    if (validation) return;

    setLoading(true);
    try {
      const response = await apiFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name.trim(), email: form.email.trim(), password: form.password }),
      });
      if (!response.ok) {
        const { code } = await response.json();
        setError(code || 'failed');
        return;
      }
      setForm(emptyForm);
      setCreated(true);
    } catch {
      setError('failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <h2>{tr('signup')}</h2>
      {created ? <div className={`card ${styles.login}`}>
        <p className="flash" role="status">{tr('signup_success')}</p>
        <button type="button" onClick={onLogin}>{tr('signup_back_to_login')}</button>
      </div> : <form className={`card ${styles.login}`} onSubmit={register} noValidate>
        {error && <p className="flash warn" role="alert">{tr(`signup_${error}`) || tr('signup_failed')}</p>}
        <label>{tr('signup_full_name')}
          <input autoComplete="name" maxLength={100} value={form.name} onChange={update('name')} required autoFocus />
        </label>
        <label>{tr('email')}
          <input type="email" dir="ltr" autoComplete="username" maxLength={254}
            value={form.email} onChange={update('email')} required />
        </label>
        <label>{tr('password')}
          <input type={showPassword ? "text" : "password"} dir="ltr" autoComplete="new-password"
            value={form.password} onChange={update('password')} required />
        </label>
        <label>{tr('signup_confirm_password')}
          <input type={showPassword ? "text" : "password"} dir="ltr" autoComplete="new-password"
            value={form.confirmPassword} onChange={update('confirmPassword')} required />
        </label>
        <div className="actions">
          <button type="button" className="link small" aria-pressed={showPassword}
            onClick={() => setShowPassword((shown) => !shown)}>{tr(showPassword ? 'hide_password' : 'show_password')}</button>
        </div>
        <div className="actions">
          <button type="submit" disabled={loading}>{tr(loading ? 'signup_creating' : 'signup_create')}</button>
        </div>
        <button type="button" className="secondary" onClick={onLogin}>{tr('signup_back_to_login')}</button>
      </form>}
    </section>
  );
}
