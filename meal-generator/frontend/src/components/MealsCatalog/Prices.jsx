import { apiFetch } from '../../api.js';
import { useEffect, useState } from 'react';
import { dateText, fixed, groupEmoji, messageText, nameOf, text } from '../../text.js';
import styles from './MealsCatalog.module.css';

const colors = ['var(--tomato)', 'var(--nile)', 'var(--mint)', 'var(--saffron)', '#8e44ad', '#c2185b', '#00838f', '#6d4c41', '#558b2f'];

// Latest price of every ingredient at every shop, and one ingredient's price history
export default function Prices({ lang }) {
  const [meta, setMeta] = useState(null);
  const [data, setData] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const tr = (key, vars) => text(key, lang, vars);

  async function loadPrices() {
    try {
      const [metaResponse, response] = await Promise.all([apiFetch('/api/meta'), apiFetch('/api/prices')]);
      const metaData = await metaResponse.json();
      const prices = await response.json();
      if (!metaResponse.ok || !response.ok) return setError(messageText(metaData.message || prices.message, lang));
      setMeta(metaData);
      setData(prices);
    } catch {
      setError(tr('no_server'));
    }
  }

  useEffect(() => {
    loadPrices();
  }, [lang]);

  async function openHistory(staple) {
    setError('');
    try {
      const response = await apiFetch(`/api/prices/${staple}`);
      const result = await response.json();
      if (!response.ok) setError(messageText(result.message, lang));
      else setHistory(result);
    } catch {
      setError(tr('no_server'));
    }
  }

  if (error) return <p className="flash warn">{error}</p>;
  if (!data) return <p className="muted">{tr('loading')}</p>;
  const shopName = (key) => { const shop = meta.shops.find((s) => s.key === key); return `${shop?.emoji || '🏪'} ${nameOf(shop, lang) || key}`; };

  if (history) {
    const { staple, rows, chart } = history;
    const shops = Object.keys(chart.lines);
    return (
      <>
        <button className="secondary" onClick={() => setHistory(null)}>{tr('back_to_prices')}</button>
        <h3 className={styles.historyTitle}>{staple.emoji || groupEmoji(staple.foodGroup)} {tr('history_title', { name: nameOf(staple, lang) })}</h3>
        <p className="muted">{tr('history_note')} ({tr('egp')} / {tr(staple.unit)})</p>

        {shops.length > 0 && (
          <div className="card">
            <svg className={styles.chart} viewBox={`0 0 ${chart.width} ${chart.height}`} role="img" direction="ltr" aria-label={tr('history_title', { name: nameOf(staple, lang) })}>
              {chart.yTicks.map((tick) => (
                <g key={tick.y}>
                  <line x1="40" x2={chart.width - 40} y1={tick.y} y2={tick.y} stroke="var(--line)" />
                  <text x="36" y={tick.y + 4} textAnchor="end">{Math.round(tick.value)}</text>
                </g>
              ))}
              {chart.xTicks.map((tick) => (
                <text key={tick.x} x={tick.x} y={chart.height - 12} textAnchor="middle">{dateText(tick.date, lang)}</text>
              ))}
              {shops.map((shop, i) => (
                <g key={shop} style={{ color: colors[i % colors.length] }}>
                  <polyline points={chart.lines[shop].map((d) => `${d.x},${d.y}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="3" />
                  {chart.lines[shop].map((d, j) => (
                    <circle key={j} cx={d.x} cy={d.y} r="6" fill="currentColor">
                      <title>{`${shopName(shop)} · ${dateText(d.date, lang)} · ${fixed(d.value)}`}</title>
                    </circle>
                  ))}
                </g>
              ))}
            </svg>
            <p className={styles.legend}>
              {shops.map((shop, i) => <span key={shop}><i style={{ background: colors[i % colors.length] }} />{shopName(shop)}</span>)}
            </p>
          </div>
        )}

        {rows.length === 0 ? (
          <p className="card muted">{tr('no_history')}</p>
        ) : (
          <div className="card table-wrap">
            <table>
              <thead>
                <tr><th>{tr('date')}</th><th>{tr('shop')}</th><th>{tr('product_title')}</th><th>{tr('pack_price')}</th><th>{tr('unit_price')}</th><th>{tr('source')}</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id}>
                    <td>{r.observedOn}</td>
                    <td>{shopName(r.shop)}</td>
                    <td>{r.productTitle || '—'} {r.isPromo && <span className="badge">{tr('promo')}</span>}</td>
                    <td className="num">{fixed(r.packPriceEgp)} / {Number(r.packSize.toFixed(3))} {tr(staple.unit)}</td>
                    <td className="num">{fixed(r.unitPriceEgp)}</td>
                    <td>{r.sourceUrl ? <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{tr(`src_${r.source}`)}</a> : tr(`src_${r.source}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  }

  const priced = Object.values(data.prices);
  return (
    <>
      <p className="muted">{tr('prices_intro')} ({tr('egp')})</p>
      {priced.length === 0 && <p className="card muted">{tr('no_prices')}</p>}
      {[data.shops, data.references].map((group, i) => {
        const shops = group.filter((x) => priced.some((p) => p.shop === x.key));
        const rows = Object.values(meta.staples).filter((s) => priced.some((p) => p.staple === s.key && shops.some((x) => x.key === p.shop)));
        if (rows.length === 0) return null;
        return (
          <div key={i} className="card">
            {i === 1 && <h3>{tr('reference_sources')}</h3>}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th />
                    {shops.map((s) => (
                      <th key={s.key}>{s.emoji || '🏪'} {s.website ? <a href={s.website} target="_blank" rel="noopener noreferrer">{nameOf(s, lang)}</a> : nameOf(s, lang)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.key}>
                      <th className={styles.staple}>
                        {s.emoji || groupEmoji(s.foodGroup)} <button className="link" onClick={() => openHistory(s.key)}>{nameOf(s, lang)}</button>{' '}
                        <small className="muted">/ {tr(s.unit)}</small>
                      </th>
                      {shops.map((x) => {
                        const price = data.prices[`${s.key}|${x.key}`];
                        if (!price) return <td key={x.key} className="muted" title={tr('missing_price')}>{tr('missing_price')}</td>;
                        return (
                          <td key={x.key} className={price.stale ? `num ${styles.stale}` : 'num'}>
                            <strong>{fixed(price.unitPrice)}</strong>
                            <small className={styles.date}>
                              {dateText(price.observedOn, lang)}{price.stale && ` · ${tr('stale')}`} {price.isPromo && <span className="badge">{tr('promo')}</span>}
                            </small>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </>
  );
}
