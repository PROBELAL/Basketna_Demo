import { useState } from 'react';
import { dateText, money, nameOf, recommendationText, text, weeklyAmount } from '../../text.js';
import styles from './PlanGenerator.module.css';

export default function WeekResults({ analysis, meta, lang }) {
  const [copied, setCopied] = useState(false);
  const tr = (key, vars) => text(key, lang, vars);
  const shopName = (key) => { const shop = meta.shops.find((item) => item.key === key); return `${shop?.emoji || '🏪'} ${nameOf(shop, lang) || key}`; };
  const stapleName = (key) => { const staple = meta.staples[key]; return `${staple?.emoji || '🥗'} ${nameOf(staple, lang) || key}`; };
  const targetName = (target) => `${target.emoji || '🎯'} ${lang === 'ar' ? target.labelAr : target.labelEn}`;
  const { recommendation: rec, totals, checks, outside } = analysis;
  const highest = Math.max(0, ...totals.map((row) => row.total));
  const isBest = (row) => rec.kind === 'single' && rec.best?.shop === row.shop;
  const complete = totals.filter((row) => row.missing.length === 0);
  const old = Math.max(0, ...complete.map((row) => row.stale.length));
  const advice = recommendationText(analysis, lang, shopName);
  const message = [
    `🧺 Budget Meals · ${meta.settings.neighborhood_en || meta.settings.city_en}`,
    `${tr('people')}: ${analysis.people}`,
    ...complete.map((row) => `• ${shopName(row.shop)}: ${weeklyAmount(row.total)} ${tr('egp')}`),
    ...(analysis.ownItems?.length ? [
      '',
      tr('my_dishes'),
      ...analysis.ownItems.map((item) =>
        `• ${lang === 'ar' ? item.nameAr || item.nameEn : item.nameEn}: ${tr('servings', { n: item.servings })} · ≈ ${money(item.cost)} ${tr('egp')}`),
    ] : []),
    advice,
    ...(complete.length ? [`${tr('oldest')}: ${dateText(complete.map((row) => row.oldest).sort()[0], lang)}`] : []),
    ...(old ? [`⚠️ ${tr('stale_warning', { n: old })}`] : []),
  ].join('\n');

  async function copy() {
    try { await navigator.clipboard.writeText(message); setCopied(true); }
    catch { setCopied(false); }
  }

  return (
    <>
      {analysis.ownItems?.length > 0 && <div className="card">
        <h3>⭐ {tr('my_dishes')}</h3>
        {analysis.ownItems.map((item) => <p key={item.key}>{lang === 'ar' ? item.nameAr || item.nameEn : item.nameEn} · {tr('servings', { n: item.servings })} · ≈ {weeklyAmount(item.cost)} {tr('egp')}</p>)}
        <p className="muted small">{tr('own_dishes_note')}</p>
      </div>}
      <div className={`card ${styles.advice} ${rec.kind === 'single' ? styles.clear : ''}`}>
        <strong>{advice}</strong>
        {rec.split && <>
          <p>{tr('split', { a: shopName(rec.split.shops[0]), b: shopName(rec.split.shops[1]), saving: money(rec.split.saving) })}</p>
          {rec.split.shops.map((shop) => <p key={shop} className="small">
            <strong>{tr('split_items', { shop: shopName(shop) })}</strong>{' '}
            {Object.entries(rec.split.assignment).filter(([, assigned]) => assigned === shop)
              .map(([staple]) => stapleName(staple)).join(' · ')}
          </p>)}
        </>}
      </div>
      {totals.length > 0 && <div className="card">
        <h3>📊 {tr('chart_totals')}</h3>
        <ul className={styles.bars}>
          {totals.map((row) => <li key={row.shop}>
            <span>{shopName(row.shop)}</span>
            <span className={styles.track}><span
              className={`${styles.fill} ${isBest(row) ? styles.best : ''} ${row.missing.length ? styles.incomplete : ''}`}
              style={{ width: `${highest ? 100 * row.total / highest : 0}%` }}>
              {weeklyAmount(row.total)} {tr('egp')}{row.missing.length ? ' *' : ''}
            </span></span>
          </li>)}
        </ul>
        {totals.some((row) => row.missing.length) && <p className="muted small">* {tr('missing_mark')}</p>}
        <div className="table-wrap"><table>
          <thead><tr><th>{tr('shop')}</th><th>{tr('total')}</th><th>{tr('checkout')}</th>
            <th>{tr('range')}</th><th>{tr('fresh_share')}</th><th>{tr('oldest')}</th><th>{tr('missing')}</th></tr></thead>
          <tbody>{totals.map((row) => <tr key={row.shop} className={isBest(row) ? styles.bestRow : undefined}>
            <th>{shopName(row.shop)}</th><td className="num">{weeklyAmount(row.total)}</td>
            <td className="num">{analysis.checkout[row.shop] == null ? '—' : money(analysis.checkout[row.shop])}</td>
            <td className="num">{money(row.low)}–{money(row.high)}</td>
            <td className="num">{Math.round(row.freshShare * 100)}%</td><td className="num">{dateText(row.oldest, lang)}</td>
            <td>{row.missing.length === 0 ? 0 : <details><summary>{row.missing.length}</summary>
              {row.missing.map(stapleName).join(' · ')}</details>}</td>
          </tr>)}</tbody>
        </table></div>
        {old > 0 && <p className="small">⚠️ {tr('stale_warning', { n: old })}</p>}
        <p className="muted small">{tr('cost_note')}</p>
      </div>}
      {outside.length > 0 && <div className="card">
        <h3>🥖 {tr('outside_title')}</h3>
        {outside.map((item) => <p key={item.staple}>
          <strong>{stapleName(item.staple)}</strong>: {Number(item.qty.toFixed(1))} {tr(item.unit)}{' '}
          <span className="muted small">{item.cost == null
            ? `* ${tr('budget_no_price')}`
            : `≈ ${weeklyAmount(item.cost)} ${tr('egp')}`}</span>
        </p>)}
        <p className="muted small">{tr('outside_note')}</p>
      </div>}
      {checks.length > 0 && <div className="card">
        <h3>🥗 {tr('nutrition')}</h3>
        <div className={styles.rings}>{checks.map(({ target, value, ok }) => {
          const goal = target.min ?? target.max;
          const share = goal ? Math.min(value / goal, 1) : 1;
          return <div key={target.key}>
            <svg viewBox="0 0 88 88" role="img" aria-label={`${targetName(target)} ${Math.round(share * 100)}%`}>
              <circle cx="44" cy="44" r="34" fill="none" stroke="var(--line)" strokeWidth="9" />
              <circle cx="44" cy="44" r="34" fill="none" stroke={ok ? 'var(--mint)' : 'var(--tomato)'}
                strokeWidth="9" strokeLinecap="round" strokeDasharray="213.6"
                strokeDashoffset={213.6 * (1 - share)} transform="rotate(-90 44 44)" />
              <text x="44" y="50" textAnchor="middle" fill="var(--ink)" fontWeight="800">{Math.round(share * 100)}%</text>
            </svg>
            <strong>{targetName(target)}</strong>
            <span className="muted small">{Math.round(value)} / {Math.round(goal)} {tr(target.unit)}</span>
          </div>;
        })}</div>
        <div className="table-wrap"><table>
          <thead><tr><th /><th>{tr('value')}</th><th>{tr('target')}</th><th /></tr></thead>
          <tbody>{checks.map(({ target, value, ok }) => <tr key={target.key}>
            <th>{targetName(target)}</th><td className="num">{Math.round(value)} {tr(target.unit)}</td>
            <td className="num" dir="ltr">{[target.min != null && `≥ ${Math.round(target.min)}`,
              target.max != null && `≤ ${Math.round(target.max)}`].filter(Boolean).join(' · ')}</td>
            <td>{ok ? `✓ ${tr('ok')}` : tr(target.min != null && value < target.min ? 'low_value' : 'high_value')}</td>
          </tr>)}</tbody>
        </table></div>
        {analysis.unknownNutrition.length > 0 && <p className="muted small">
          {tr('unknown_nutrition', { items: analysis.unknownNutrition.map(stapleName).join(' · ') })}</p>}
        <details className="muted small"><summary>{tr('sources_label')}</summary>
          {checks.filter((check) => check.target.source).map((check) =>
            <div key={check.target.key}>{targetName(check.target)}: {check.target.source}</div>)}
        </details>
      </div>}
      <div className="card">
        <h3>💬 {tr('whatsapp')}</h3>
        <textarea rows="7" readOnly value={message} aria-label={tr('whatsapp')} />
        <div className="actions">
          <button className="secondary" onClick={copy}>{copied ? tr('copied') : tr('copy')}</button>
          <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
            {tr('share_whatsapp')}</a>
        </div>
      </div>
    </>
  );
}
