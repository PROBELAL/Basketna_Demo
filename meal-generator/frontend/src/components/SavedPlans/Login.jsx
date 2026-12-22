import { useState } from 'react';
import { apiFetch } from '../../api.js';
import { messageText, text } from '../../text.js';
import styles from './SavedPlans.module.css';

export default function Login({ lang, onLogin, onSignUp }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const tr = (key) => text(key, lang);

  async function signIn(event) {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) return setError(tr('auth_credentials_required'));
    setLoading(true);
    try {
      const response = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await response.json();
      if (!response.ok) setError(messageText(data.message, lang));
      else {
        setPassword('');
        onLogin(data.user);
      }
    } catch {
      setError(tr('no_server'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <h2>{tr('auth_login_title')}</h2>
      <p className="muted">{tr('auth_required')}</p>
      <form className={`card ${styles.login}`} onSubmit={signIn}>
        {error && <p className="flash warn" role="alert">{error}</p>}
        <label>{tr('email')}
          <input type="email" dir="ltr" autoComplete="username" maxLength={254}
            value={email} onChange={(event) => setEmail(event.target.value)} required autoFocus />
        </label>
        <label>{tr('password')}
          <input type={showPassword ? "text" : "password"} dir="ltr" autoComplete="current-password"
            value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        <div className="actions">
          <button type="button" className="link small" aria-pressed={showPassword}
            onClick={() => setShowPassword((shown) => !shown)}>{tr(showPassword ? 'hide_password' : 'show_password')}</button>
        </div>
        <div className="actions">
          <button type="submit" disabled={loading}>{tr(loading ? 'auth_signing_in' : 'login')}</button>
        </div>
        {onSignUp && <button type="button" className="secondary" onClick={onSignUp}>{tr('signup')}</button>}
      </form>
    </section>
  );
}
