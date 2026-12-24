import { apiFetch } from '../api.js';
import { useEffect, useRef, useState } from 'react';
import MealsCatalog from '../components/MealsCatalog/MealsCatalog.jsx';
import About from './About.jsx';
import PlanGenerator from '../components/PlanGenerator/PlanGenerator.jsx';
import SavedPlans from '../components/SavedPlans/SavedPlans.jsx';
import BmiCalculator from '../components/BmiCalculator/BmiCalculator.jsx';
import MyNutrition from '../components/BmiCalculator/MyNutrition.jsx';
import ShoppingList from '../components/ShoppingList/ShoppingList.jsx';
import { text } from '../text.js';
import { sanitizeDailyPlan } from '../components/PlanGenerator/daily-plan-state.js';
import { supportedAllergens } from '../components/PlanGenerator/allergen-options.js';
import { readNutrition, writeNutrition } from '../account-storage.js';
import Login from '../components/SavedPlans/Login.jsx';
import SignUp from '../components/Auth/SignUp.jsx';
import Admin from '../components/SavedPlans/Admin.jsx';

const tabs = ['About', 'Plan Generator', 'Meals Catalog', 'Saved Plans', 'BMI & Calories', 'Shopping List'];


// Restore the existing cookie session before mounting account-specific screens.
export default function Dashboard() {
  const [user, setUser] = useState(null);
  const userRef = useRef(null);
  const [currentPlan, setCurrentPlan] = useState(null);
  const [week, setWeek] = useState({ plan: {}, budget: '', allergens: [], diet: 'balanced' });
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);

  // Keep guest work when signing in, but discard it when leaving or changing an account.
  function changeUser(nextUser) {
    const previousId = userRef.current?._id || null;
    const nextId = nextUser?._id || null;
    if (previousId && previousId !== nextId) {
      setCurrentPlan(null);
      setWeek({ plan: {}, budget: '', allergens: [], diet: 'balanced' });
    }
    userRef.current = nextUser;
    setUser(nextUser);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function restoreSession() {
      try {
        const response = await apiFetch('/api/auth/me', { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error('Session unavailable');
        if (!controller.signal.aborted) changeUser(data.user || null);
      } catch {
        if (!controller.signal.aborted) setSessionError(true);
      } finally {
        if (!controller.signal.aborted) setSessionLoading(false);
      }
    }
    restoreSession();
    return () => controller.abort();
  }, []);

  // Changing account (including logout) remounts and clears all private UI state.
  return <AccountDashboard key={user?._id || 'guest'} user={user} setUser={changeUser}
    currentPlan={currentPlan} setCurrentPlan={setCurrentPlan} week={week} setWeek={setWeek}
    sessionLoading={sessionLoading} sessionError={sessionError} />;
}

function AccountDashboard({ user, setUser, currentPlan, setCurrentPlan, week, setWeek, sessionLoading, sessionError }) {
  const [activeTab, setActiveTab] = useState(tabs[0]);
  const [lang, setLang] = useState(localStorage.getItem('lang') === 'ar' ? 'ar' : 'en');
  const [plannerView, setPlannerView] = useState(null);
  const [nutrition, setNutrition] = useState(() => readNutrition(window.localStorage, user?._id));
  const [loggingOut, setLoggingOut] = useState(false);
  const [authError, setAuthError] = useState('');
  const weekRef = useRef(week);
  weekRef.current = week;
  const weekDietRequestId = useRef(0);
  const tr = (key, vars) => text(key, lang, vars);

  useEffect(() => () => {
    weekDietRequestId.current += 1;
  }, []);

  useEffect(() => {
    localStorage.setItem('lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = tr('document_title');
  }, [lang]);

  useEffect(() => {
    writeNutrition(window.localStorage, user?._id, nutrition);
  }, [nutrition, user?._id]);

  async function signOut() {
    setLoggingOut(true);
    setAuthError('');
    try {
      const response = await apiFetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) setAuthError(tr('auth_logout_failed'));
      else setUser(null);
    } catch {
      setAuthError(tr('no_server'));
    } finally {
      setLoggingOut(false);
    }
  }

  function openWeek(saved) {
    weekDietRequestId.current += 1;
    const restoredDiet = saved.diet || 'balanced';
    const restoredAllergens = supportedAllergens(saved.allergens || []);
    setWeek({ ...saved, diet: restoredDiet, allergens: restoredAllergens });
    setNutrition((current) => ({ ...current, diet: restoredDiet }));
    setCurrentPlan((current) => sanitizeDailyPlan(current, restoredAllergens, restoredDiet));
    showWeeklyPlanner();
  }

  async function changeDiet(nextDiet) {
    const requestId = ++weekDietRequestId.current;
    const currentWeek = weekRef.current;
    const snapshot = JSON.stringify({
      plan: currentWeek.plan || {},
      people: currentWeek.people,
      allergens: currentWeek.allergens || [],
    });

    setNutrition((current) => ({ ...current, diet: nextDiet }));
    setCurrentPlan((current) => sanitizeDailyPlan(current, currentWeek.allergens || [], nextDiet));
    setWeek((current) => ({
      ...current,
      diet: nextDiet,
      savedTotal: null,
      savedShop: null,
      todayTotal: undefined,
    }));

    if (!Object.keys(currentWeek.plan || {}).length) return;
    try {
      const response = await apiFetch('/api/week/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: currentWeek.plan,
          people: currentWeek.people,
          diet: nextDiet,
          allergens: currentWeek.allergens || [],
        }),
      });
      const data = await response.json();
      const latest = weekRef.current;
      const stillSameWeek = snapshot === JSON.stringify({
        plan: latest.plan || {},
        people: latest.people,
        allergens: latest.allergens || [],
      });
      if (!response.ok || requestId !== weekDietRequestId.current || !stillSameWeek) return;
      setWeek((current) => ({
        ...current,
        plan: data.plan,
        diet: nextDiet,
        savedTotal: null,
        savedShop: null,
        todayTotal: undefined,
      }));
    } catch {
      // The weekly planner revalidates the plan when it is opened again.
    }
  }

  function showWeeklyPlanner() {
    setPlannerView('week');
    setActiveTab('Plan Generator');
  }

  if (sessionLoading) return <p className="flash" role="status">{tr('auth_loading')}</p>;

  return (
    <>
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden="true">🧺</span>
          <span className="word">
وجبات على قد الميزانية برعايه البشمهندس مونير</span>
        </div>
        <nav>
          {tabs.map((tab) => (
            <button
              key={tab}
              aria-current={tab === activeTab ? 'page' : undefined}
              onClick={() => { setPlannerView(null); setActiveTab(tab); }}
            >
              {tr(tab)}
            </button>
          ))}
          {user?.role === 'admin' && <button aria-current={activeTab === 'Admin' ? 'page' : undefined}
            onClick={() => setActiveTab('Admin')}>{tr('nav_admin')}</button>}
          {user ? <>
            <span className="muted small">{tr('auth_signed_in', { name: user.name })}</span>
            <button disabled={loggingOut} onClick={signOut}>{tr('logout')}</button>
          </> : <>
            <button onClick={() => setActiveTab('Login')}>{tr('login')}</button>
            <button onClick={() => setActiveTab('Sign Up')}>{tr('signup')}</button>
          </>}
          <button
            className="lang"
            aria-label={tr('change_language')}
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
          >
            {lang === 'ar' ? 'English' : 'عربي'}
          </button>
        </nav>
      </header>

      <main>
        <section className="hero">
          <h1>{tr('hero_title')}</h1>
          <p>{tr('hero_text')}</p>
          <span className="deco" aria-hidden="true">🍳🍲🍽️</span>
        </section>

        {authError && <p className="flash warn" role="alert">{authError}</p>}
        {sessionError && !user && <p className="flash warn">{tr('auth_restore_failed')}</p>}
        {(activeTab === 'Login' || (!user && ['Saved Plans', 'Admin'].includes(activeTab)))
          && <Login lang={lang} onLogin={setUser} onSignUp={() => setActiveTab('Sign Up')} />}
        {!user && activeTab === 'Sign Up' && <SignUp lang={lang} onLogin={() => setActiveTab('Login')} />}
        {activeTab === 'About' && <About lang={lang} user={user}
          openLogin={() => setActiveTab('Login')} openSignUp={() => setActiveTab('Sign Up')}
          startPlanning={() => setActiveTab('Plan Generator')} />}
        {activeTab === 'Plan Generator' && (
          <PlanGenerator plan={currentPlan} setPlan={setCurrentPlan} lang={lang} week={week} setWeek={setWeek}
            nutrition={nutrition} user={user} initialView={plannerView} />
        )}
        {activeTab === 'Meals Catalog' && <MealsCatalog lang={lang} user={user} openLogin={() => setActiveTab('Login')} />}
        {user && activeTab === 'Saved Plans' && <SavedPlans currentPlan={currentPlan} lang={lang} week={week} diet={nutrition.diet} openWeek={openWeek} />}
        {activeTab === 'BMI & Calories' && <>
          <BmiCalculator lang={lang} nutrition={nutrition} user={user} openLogin={() => setActiveTab('Login')} />
          <MyNutrition lang={lang} nutrition={nutrition} setNutrition={setNutrition} onDietChange={changeDiet} openPlanner={showWeeklyPlanner}
            user={user} openLogin={() => setActiveTab('Login')} />
        </>}
        {activeTab === 'Shopping List' && <ShoppingList lang={lang} week={week} diet={nutrition.diet} openPlanner={showWeeklyPlanner}
          userId={user?._id} openLogin={() => setActiveTab('Login')} />}
        {user?.role === 'admin' && activeTab === 'Admin' && <Admin lang={lang} user={user} setUser={setUser} />}
      </main>

      <footer>
        <p>{tr('footer')}</p>
      </footer>
    </>
  );
}
