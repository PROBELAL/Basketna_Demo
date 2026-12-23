import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { fixed, money, nameOf, text } from '../../text.js';
import { buildWeekListMessage, readWeekTicks, writeWeekTicks } from './week-list-utils.js';
import styles from './ShoppingList.module.css';

export default function WeekList({ lang, week, diet, openPlanner, userId }) {
  const [meta, setMeta] = useState(null);
  const [list, setList] = useState(null);
  const [shop, setShop] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [ticks, setTicks] = useState(() => readWeekTicks(window.localStorage, userId));
  const tr = (key, vars) => text(key, lang, vars);
  const { plan, people } = week;
  const allergensKey = JSON.stringify(week.allergens || []);
  const hasWeek = Object.keys(plan || {}).length === 21;

  useEffect(() => {
    if (!hasWeek) { setList(null); return undefined; }
    let outdated = false;
    async function loadList() {
      setError('');
      setList(null);
      try {
        const [metaResponse, response] = await Promise.all([
          apiFetch('/api/meta'),
          apiFetch('/api/shopping-lists/week', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ plan, people, shop, diet, allergens: JSON.parse(allergensKey) }),
          }),
        ]);
        const metaData = await metaResponse.json();
        const data = await response.json();
        if (outdated) return;
        if (!metaResponse.ok || !response.ok) {
          setError(metaData.message || data.message || tr('no_server'));
          return;
        }
        setMeta(metaData);
        setList(data);
      } catch {
        if (!outdated) setError(tr('no_server'));
      }
    }
    loadList();
    return () => { outdated = true; };
  }, [hasWeek, plan, people, shop, diet, allergensKey]);

  if (!hasWeek) {
    return (
      <div className="card">
        <p className="muted">{tr('list_empty')}</p>
        <button className="secondary" onClick={openPlanner}>{tr('plan_my_week')}</button>
      </div>
    );
  }
  if (error) return <p className="flash warn">{error}</p>;
  if (!list || !meta) return <p className="muted">{tr('loading')}</p>;
  if (!list.shop) return <p className="card muted">{tr('no_prices')}</p>;

  const shopName = (key) => { const item = meta.shops.find((shop) => shop.key === key); return `${item?.emoji || '🏪'} ${nameOf(item, lang) || key}`; };
  const stapleName = (key) => { const item = meta.staples[key]; return `${item?.emoji || '🥗'} ${nameOf(item, lang) || key}`; };
  const unit = (key) => tr(meta.staples[key].unit);
  const formatPacks = (line) => tr('packs_of', {
    n: line.packs,
    size: Number(line.packSize.toFixed(3)),
    unit: unit(line.staple),
  });
  const weekKey = JSON.stringify([{ plan, people: people ?? '', diet, allergens: JSON.parse(allergensKey) }, list.shop]);
  const isTicked = (staple) => ticks.week === weekKey && ticks.items.includes(staple);

  function tick(staple) {
    const items = ticks.week === weekKey ? ticks.items : [];
    const next = {
      week: weekKey,
      items: items.includes(staple) ? items.filter((item) => item !== staple) : [...items, staple],
    };
    setTicks(next);
    writeWeekTicks(window.localStorage, next, userId);
  }

  const message = buildWeekListMessage({
    list,
    shopName,
    stapleName,
    formatPacks,
    tr,
    lang,
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <div className="stats">
        <div className="stat">
          <strong>{money(list.total)} {tr('egp')}</strong>
          <span>{tr(list.missing.length ? 'known_subtotal' : 'checkout_total')}</span>
        </div>
        <div className="stat"><strong>{money(list.usedTotal)} {tr('egp')}</strong><span>{tr('used_this_week')}</span></div>
        <div className="stat"><strong>{money(list.total - list.pantryTotal)} {tr('egp')}</strong><span>{tr('without_pantry')}</span></div>
      </div>

      <div className="card">
        <div className="form-row">
          <label className={styles.planPick}>{tr('list_shop')}
            <select value={list.shop} onChange={(event) => setShop(event.target.value)}>
              {list.options.map((option) => (
                <option key={option.shop} value={option.shop}>
                  {shopName(option.shop)} — {option.total == null
                    ? `${tr('missing')}: ${option.missing}`
                    : `${money(option.total)} ${tr('egp')}`}
                </option>
              ))}
            </select>
          </label>
          <span className="muted">{tr('people')}: {list.people}</span>
        </div>
        <p className="muted small">{tr('checkout_note')}</p>
        {list.missing.length > 0 && (
          <p className="small">⚠️ {tr('missing_at_shop', { items: list.missing.map(stapleName).join(' · ') })}</p>
        )}
        <p className="muted small">{tr('tick_hint')}</p>
      </div>

      {list.ownItems?.length > 0 && <div className="card">
        <h3>⭐ {tr('my_dishes')}</h3>
        <ul className={styles.list}>{list.ownItems.map((item) => (
          <li key={item.key}><label><input type="checkbox" checked={isTicked(item.key)} onChange={() => tick(item.key)} />
            <span className={styles.name}>{lang === 'ar' ? item.nameAr || item.nameEn : item.nameEn}
              <small className={styles.detail}>{tr('servings', { n: item.servings })}</small></span>
            <span className={styles.cost}>≈ {money(item.cost)} {tr('egp')}</span>
          </label></li>
        ))}</ul><p className="muted small">{tr('own_dishes_list_note')}</p>
      </div>}
      {list.aisles.map((aisle) => (
        <div key={aisle.aisle} className="card">
          <h3>{tr(`aisle_${aisle.aisle}`)}</h3>
          <ul className={styles.list}>
            {aisle.lines.map((line) => (
              <li key={line.staple}>
                <label>
                  <input type="checkbox" checked={isTicked(line.staple)} onChange={() => tick(line.staple)} />
                  <span className={styles.name}>
                    {stapleName(line.staple)}
                    <small className={styles.detail}>
                      {formatPacks(line)}
                      {line.price.productTitle && ` · ${line.price.productTitle}`}
                      {line.leftover > 0.0005 && ` · ${tr('leftover', {
                        amount: Number(line.leftover.toFixed(2)),
                        unit: unit(line.staple),
                      })}`}
                    </small>
                  </span>
                  <span className={styles.cost}>
                    {fixed(line.cost)} {tr('egp')}{' '}
                    {line.price.isPromo && <span className="badge">{tr('promo')}</span>}{' '}
                    {line.price.stale && <span className="badge">{tr('stale')}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {list.outside.some((item) => item.staple === 'bread_baladi') && (
        <div className="card">
          <h3>{tr('bakery')}</h3>
          <ul className={styles.list}>
            <li>
              <label>
                <input type="checkbox" checked={isTicked('bread_baladi')} onChange={() => tick('bread_baladi')} />
                <span className={styles.name}>
                  {tr('loaves', { n: Math.ceil(list.outside.find((item) => item.staple === 'bread_baladi').qty) })}
                </span>
              </label>
            </li>
          </ul>
        </div>
      )}

      <div className="actions">
        <button className="secondary" onClick={copy}>{copied ? tr('copied') : tr('copy')}</button>
        <button className="secondary" onClick={() => window.print()}>🖨️ {tr('print')}</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
          {tr('share_whatsapp')}
        </a>
      </div>
    </>
  );
}
