import { useState } from 'react';
import MealsCatalog from '../components/MealsCatalog/MealsCatalog.jsx';

const tabs = ['Meals Catalog'];

export default function Dashboard() {
  const [activeTab, setActiveTab] = useState(tabs[0]);

  return (
    <>
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden="true">🧺</span>
          <span className="word">Budget Meals</span>
        </div>
        <nav>
          {tabs.map((tab) => (
            <button
              key={tab}
              aria-current={tab === activeTab ? 'page' : undefined}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </nav>
      </header>

      <main>
        <section className="hero">
          <h1>Eat well for less, every day</h1>
          <p>Three allergy-safe meals that never go over your daily budget.</p>
          <span className="deco" aria-hidden="true">🍳🍲🍽️</span>
        </section>
        {activeTab === 'Meals Catalog' && <MealsCatalog />}
      </main>

      <footer>
        <p>Daily Budget Meal Generator · No account needed · All prices in EGP</p>
      </footer>
    </>
  );
}
