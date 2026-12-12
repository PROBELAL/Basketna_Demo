import assert from 'node:assert/strict';
import test from 'node:test';
import { fixed, messageText, money, nameOf, text } from '../src/text.js';

test('the shared interface labels cover every existing screen in English and Arabic', () => {
  const keys = [
    'brand', 'document_title', 'change_language', 'Plan Generator', 'Meals Catalog',
    'Saved Plans', 'BMI & Calories', 'Shopping List', 'hero_title', 'hero_text', 'footer',
    'plan_my_day', 'daily_budget', 'avoid_allergen', 'generate_plan', 'total_price',
    'bmi_title', 'recent_calculations', 'total_cost', 'from_saved_plan', 'list_is_empty',
    'nav_meals', 'nav_prices', 'prices_intro', 'history_title', 'back_to_prices', 'missing_price', 'no_history',
  ];

  for (const key of keys) {
    assert.ok(text(key, 'en'), `missing English translation: ${key}`);
    assert.ok(text(key, 'ar'), `missing Arabic translation: ${key}`);
  }
});

test('known API errors are localized while unexpected Arabic errors stay in Arabic', () => {
  assert.equal(messageText('Invalid meal ID', 'ar'), text('api_meal_id_invalid', 'ar'));
  assert.equal(messageText('The lunch meal was not found', 'ar'), text('api_meal_type_missing', 'ar', { type: text('lunch', 'ar') }));
  assert.equal(messageText('Database detail', 'ar'), text('api_server_error', 'ar'));
  assert.equal(messageText('Database detail', 'en'), 'Database detail');
});

test('existing shared name and money formatters remain available', () => {
  assert.equal(nameOf({ nameEn: 'Rice', nameAr: 'أرز' }, 'en'), 'Rice');
  assert.equal(nameOf({ nameEn: 'Rice', nameAr: 'أرز' }, 'ar'), 'أرز');
  assert.equal(money(1200.4), '1,200');
  assert.equal(fixed(12.345), '12.35');
});
