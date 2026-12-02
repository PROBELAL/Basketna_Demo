import { useState } from 'react';
import MealsCatalog from '../components/MealsCatalog/MealsCatalog.jsx';
import PlanGenerator from '../components/PlanGenerator/PlanGenerator.jsx';
import SavedPlans from '../components/SavedPlans/SavedPlans.jsx';
import BmiCalculator from '../components/BmiCalculator/BmiCalculator.jsx';
import ShoppingList from '../components/ShoppingList/ShoppingList.jsx';

const tabs = ['Plan Generator', 'Meals Catalog', 'Saved Plans', 'BMI & Calories', 'Shopping List'];

export default function Dashboard() {
  const [activeTab, setActiveTab] = useState(tabs[0]);
  // The generated plan is shared so Saved Plans can save it
  const [currentPlan, setCurrentPlan] = useState(null);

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

        {activeTab === 'Plan Generator' && (
          <PlanGenerator plan={currentPlan} setPlan={setCurrentPlan} />
        )}
        {activeTab === 'Meals Catalog' && <MealsCatalog />}
        {activeTab === 'Saved Plans' && <SavedPlans currentPlan={currentPlan} />}
        {activeTab === 'BMI & Calories' && <BmiCalculator />}
        {activeTab === 'Shopping List' && <ShoppingList />}
      </main>

      <footer>
        <p>Daily Budget Meal Generator · No account needed · All prices in EGP</p>
      </footer>
    </>
  );
}
