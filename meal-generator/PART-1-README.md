# F-02: Shop Prices, Price History and Arabic

This upgrade extends the existing F-01 Meals Catalog. It adds prepared Egyptian meals and product prices, price comparison and history, and English/Arabic support while preserving the other application screens and APIs.

## What it adds

- Diet and meal-type filters, plus sorting by price, protein, calories or name.
- The latest product price at each shop, with its shop, observation date, outdated status and a clear missing-price label.
- Each prepared meal's complete shop costs, sorted cheapest first.
- A product history view with a chart and dated table.
- An English/Arabic language switch. The selected language is kept in `localStorage`, and Arabic sets the page direction to RTL.
- Prepared data for 59 meals, 44 staples, 12 shops and 832 price observations.
- An idempotent `npm run seed` command. It adds missing keyed data and dated prices without replacing user-created meals.

## Run it

Configure `backend/.env` with a MongoDB URI, then run:

```bash
cd meal-generator/backend
npm install
npm run seed
npm start
```

In a second terminal:

```bash
cd meal-generator/frontend
npm install
npm run dev
```

## Tests and build

```bash
cd meal-generator/backend
npm test

cd ../frontend
npm test
npm run build
```

Database integration tests use `MONGO_URI_TEST`, which must point to a disposable test database. They clear that database between tests. Never use a MongoDB Atlas production or shared project URI as `MONGO_URI_TEST`.

## Shared translations

Import the existing helpers from `src/text.js` in each component; relative import paths depend on the component folder:

```js
import { text, nameOf, money, fixed, dateText } from '../../text.js';

const tr = (key, vars) => text(key, lang, vars);
const shopLabel = nameOf(shop, lang);
```

`text(key, lang, vars)` translates interface labels and fills `{placeholders}`. `nameOf(record, lang)` selects `nameEn` or `nameAr`; `money(value)` rounds to a whole pound, while `fixed(value)` keeps up to two decimals; `dateText(isoDate, lang)` formats price dates. Pass `lang` from `Dashboard` to screens and use the same helpers rather than creating another translation dictionary. `messageText(message, lang)` localizes known API errors.

## API additions

- `GET /api/meta` returns products, shops, diet metadata, settings and counts.
- `GET /api/prices` returns each product's latest price per shop, including date and freshness status.
- `GET /api/prices/:staple` returns the product's non-retracted price history and chart points.
