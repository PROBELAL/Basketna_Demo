import { text } from '../text.js';

export default function About({ lang, user, openLogin, openSignUp, startPlanning }) {
  const tr = (key) => text(key, lang);

  return (
    <section>
      <h2>{tr('about_title')}</h2>
      <p>{tr('about_purpose')}</p>

      <h3>{tr('about_users_title')}</h3>
      <p>{tr('about_users')}</p>

      <h3>{tr('about_how_title')}</h3>
      <div className="stats">
        <div className="stat"><strong>1</strong><span>{tr('about_step_budget')}</span></div>
        <div className="stat"><strong>2</strong><span>{tr('about_step_meals')}</span></div>
        <div className="stat"><strong>3</strong><span>{tr('about_step_list')}</span></div>
      </div>

      {user
        ? <button className="mint" type="button" onClick={startPlanning}>{tr('about_start')}</button>
        : <div className="actions">
          <button type="button" onClick={openLogin}>{tr('login')}</button>
          <button type="button" className="secondary" onClick={openSignUp}>{tr('signup')}</button>
        </div>}
    </section>
  );
}
