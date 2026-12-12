import { useEffect, useState } from 'react';
import MealsCatalog from '../components/MealsCatalog/MealsCatalog.jsx';
import PlanGenerator from '../components/PlanGenerator/PlanGenerator.jsx';
import SavedPlans from '../components/SavedPlans/SavedPlans.jsx';
import BmiCalculator from '../components/BmiCalculator/BmiCalculator.jsx';
import ShoppingList from '../components/ShoppingList/ShoppingList.jsx';
import { text } from '../text.js';

const tabs = ['Plan Generator', 'Meals Catalog', 'Saved Plans', 'BMI & Calories', 'Shopping List'];

export default function Dashboard() {
  const [activeTab, setActiveTab] = useState(tabs[0]);
  const [lang, setLang] = useState(localStorage.getItem('lang') === 'ar' ? 'ar' : 'en');
  // The generated plan is shared so Saved Plans can save it
  const [currentPlan, setCurrentPlan] = useState(null);
  const [week, setWeek] = useState({ plan: {}, people: '' });
  const tr = (key, vars) => text(key, lang, vars);

  useEffect(() => {
    localStorage.setItem('lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = tr('document_title');
  }, [lang]);

  return (
    <>
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden="true">🧺</span>
          <span className="word">{tr('brand')}</span>
        </div>
        <nav>
          {tabs.map((tab) => (
            <button
              key={tab}
              aria-current={tab === activeTab ? 'page' : undefined}
              onClick={() => setActiveTab(tab)}
            >
              {tr(tab)}
            </button>
          ))}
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

        {activeTab === 'Plan Generator' && (
          <PlanGenerator plan={currentPlan} setPlan={setCurrentPlan} lang={lang} week={week} setWeek={setWeek} />
        )}
        {activeTab === 'Meals Catalog' && <MealsCatalog lang={lang} />}
        {activeTab === 'Saved Plans' && <SavedPlans currentPlan={currentPlan} lang={lang} />}
        {activeTab === 'BMI & Calories' && <BmiCalculator lang={lang} />}
        {activeTab === 'Shopping List' && <ShoppingList lang={lang} />}
      </main>

      <footer>
        <p>{tr('footer')}</p>
      </footer>
    </>
  );
}
