import { RETIRE_KM, type ShoeView, type TrendWeek, type TrendsView } from '@coach-chris/domain';
import { useApi } from '../api.ts';
import { decimal, shortDate } from '../format.ts';

/**
 * Tendances (D196) : douleur à côté du volume couru, progression aérobie, chaussures (D198). Une semaine sans
 * donnée reste un trou, jamais une estimation. Deux graphiques séparés plutôt qu'un double axe.
 */
export function Trends() {
  const res = useApi<TrendsView>('/trends');
  if (res.state !== 'ready') {
    return res.state === 'error' ? (
      <article className="card s12">
        <p className="empty" role="alert">
          Tendances indisponibles : {res.error.message}
        </p>
      </article>
    ) : null;
  }
  const t = res.data;
  if (!Array.isArray(t.weeks) || !t.weeks.length) return null;
  return (
    <>
      <PainCard t={t} />
      <AerobicCard t={t} />
      <ShoesCard shoes={t.shoes} />
    </>
  );
}

const W = 360;
const L = 30;
const R = 344;
const pace = (s: number) => `${Math.floor(s / 60)}′${String(Math.round(s % 60)).padStart(2, '0')}`;
const week = (w: TrendWeek) => `Semaine du ${shortDate(w.monday)}`;

function xs(n: number) {
  const step = (R - L) / Math.max(1, n);
  return { step, x: (i: number) => L + step * (i + 0.5) };
}

/** Résumé d'une semaine pour l'infobulle et le tableau. */
function weekText(w: TrendWeek): string {
  return [
    `${week(w)} : ${w.runMin} min courues`,
    w.dPlusM ? `D+ ${w.dPlusM} m` : null,
    w.foot.avg !== null
      ? `pied ${decimal(w.foot.avg)}/10 en moyenne (pire ${w.foot.max}, ${w.foot.days} matin${w.foot.days > 1 ? 's' : ''})`
      : 'pied non noté',
    w.shinMax !== null ? `tibia ${w.shinMax}/10 au pire` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function PainCard({ t }: { t: TrendsView }) {
  const n = t.weeks.length;
  const { step, x } = xs(n);
  const maxMin = Math.max(30, ...t.weeks.map((w) => w.runMin));
  // Volume : barres de 0 à maxMin entre y=14 et y=84.
  const vy = (m: number) => 84 - (m / maxMin) * 70;
  // Douleur : 0–10 entre y=14 et y=104.
  const py = (v: number) => 104 - (v / 10) * 90;
  const line = (pick: (w: TrendWeek) => number | null) => {
    let d = '';
    let pen = false;
    t.weeks.forEach((w, i) => {
      const v = pick(w);
      if (v === null) return void (pen = false);
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${py(v).toFixed(1)} `;
      pen = true;
    });
    return d;
  };
  const series = [
    {
      key: 'foot',
      label: 'Pied (moyenne des matins)',
      color: 'var(--c-foot)',
      pick: (w: TrendWeek) => w.foot.avg,
    },
    {
      key: 'shin',
      label: 'Tibia (pire après course)',
      color: 'var(--c-shin)',
      pick: (w: TrendWeek) => w.shinMax,
    },
  ];
  const anyPain = t.weeks.some((w) => w.foot.avg !== null || w.shinMax !== null);
  const bar = Math.min(18, step - 6);
  return (
    <article className="card s12 tr-card" aria-label="Douleur et volume de course">
      <header>
        <span className="label">Douleur et volume de course · {n} semaines</span>
        <span className="src calc">Calculé</span>
      </header>
      <div className="tr-panels">
        <div className="tr-panel">
          <span className="tr-title">Minutes courues par semaine (sans la marche)</span>
          <svg
            className="tr-chart"
            viewBox={`0 0 ${W} 100`}
            role="img"
            aria-label="Minutes courues par semaine"
          >
            <line x1={L} x2={R} y1={84} y2={84} className="tr-axis" />
            <text x={L - 5} y={vy(maxMin) + 3} textAnchor="end">
              {maxMin}
            </text>
            <text x={L - 5} y={87} textAnchor="end">
              0
            </text>
            {t.weeks.map((w, i) =>
              w.runMin > 0 ? (
                <rect
                  key={w.monday}
                  x={x(i) - bar / 2}
                  y={vy(w.runMin)}
                  width={bar}
                  height={84 - vy(w.runMin)}
                  rx={2}
                  fill="var(--run)"
                />
              ) : null,
            )}
            {t.weeks.map((w, i) => (
              <text key={w.monday} x={x(i)} y={97} textAnchor="middle" className="tr-tick">
                {i % 2 === n % 2 ? '' : shortDate(w.monday)}
              </text>
            ))}
            {t.weeks.at(-1)!.runMin > 0 && (
              <text x={x(n - 1)} y={vy(t.weeks.at(-1)!.runMin) - 4} textAnchor="middle" className="tr-val">
                {t.weeks.at(-1)!.runMin}
              </text>
            )}
            {t.weeks.map((w, i) => (
              <rect key={w.monday} x={x(i) - step / 2} y={0} width={step} height={100} className="tr-hit">
                <title>{weekText(w)}</title>
              </rect>
            ))}
          </svg>
        </div>
        <div className="tr-panel">
          <span className="tr-title">Douleur /10</span>
          <ul className="tr-legend">
            {series.map((s) => (
              <li key={s.key}>
                <i style={{ background: s.color }} /> {s.label}
              </li>
            ))}
            <li>
              <i className="tr-limit" /> limite {t.painLimit}/10
            </li>
          </ul>
          {anyPain ? (
            <svg
              className="tr-chart"
              viewBox={`0 0 ${W} 112`}
              role="img"
              aria-label="Douleur du pied et du tibia par semaine"
            >
              {[0, 5, 10].map((v) => (
                <g key={v}>
                  <line x1={L} x2={R} y1={py(v)} y2={py(v)} className="tr-grid" />
                  <text x={L - 5} y={py(v) + 3} textAnchor="end">
                    {v}
                  </text>
                </g>
              ))}
              <line x1={L} x2={R} y1={py(t.painLimit)} y2={py(t.painLimit)} className="tr-limit-line" />
              {series.map((s) => (
                <g key={s.key}>
                  <path d={line(s.pick)} fill="none" stroke={s.color} strokeWidth={2} />
                  {t.weeks.map((w, i) => {
                    const v = s.pick(w);
                    return v === null ? null : (
                      <circle
                        key={w.monday}
                        cx={x(i)}
                        cy={py(v)}
                        r={4}
                        fill={s.color}
                        stroke="var(--surface)"
                        strokeWidth={2}
                      />
                    );
                  })}
                </g>
              ))}
              {t.weeks.map((w, i) => (
                <rect key={w.monday} x={x(i) - step / 2} y={0} width={step} height={112} className="tr-hit">
                  <title>{weekText(w)}</title>
                </rect>
              ))}
            </svg>
          ) : (
            <p className="empty">
              Aucune douleur notée sur la période (check-in du pied, tibia après les courses).
            </p>
          )}
        </div>
      </div>
      <TrendTable t={t} />
    </article>
  );
}

function AerobicCard({ t }: { t: TrendsView }) {
  const points = t.weeks.flatMap((w, i) => (w.aerobic ? [{ i, w, a: w.aerobic }] : []));
  const n = t.weeks.length;
  const { x } = xs(n);
  const paces = points.map((p) => p.a.paceSPerKm);
  const lo = Math.min(...paces) - 10;
  const hi = Math.max(...paces) + 10;
  // Plus rapide en haut : allure basse = y petit.
  const y = (s: number) => 14 + ((s - lo) / Math.max(1, hi - lo)) * 76;
  let d = '';
  let prev = -2;
  for (const p of points) {
    d += `${p.i === prev + 1 ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.a.paceSPerKm).toFixed(1)} `;
    prev = p.i;
  }
  const first = points[0];
  const last = points.at(-1);
  const gain = first && last && last !== first ? first.a.paceSPerKm - last.a.paceSPerKm : null;
  return (
    <article className="card s7 tr-card" aria-label="Progression aérobie">
      <header>
        <span className="label">Progression aérobie</span>
        <span className="src calc">Calculé</span>
      </header>
      {points.length === 0 ? (
        <p className="empty">
          Pas encore de tour couru sous {t.hrCap} bpm en extérieur (au moins 1 km dans la semaine).
        </p>
      ) : (
        <>
          <p className="tr-sub">
            Allure des tours courus sous {t.hrCap} bpm, en extérieur. Plus haut = plus rapide à effort égal.
            {gain !== null &&
              ` ${gain > 0 ? `${pace(gain)} /km plus rapide` : gain < 0 ? `${pace(-gain)} /km plus lent` : 'Même allure'} qu'au début de la période.`}
          </p>
          <svg
            className="tr-chart"
            viewBox={`0 0 ${W} 108`}
            role="img"
            aria-label="Allure sous le plafond de FC par semaine"
          >
            {[lo + 10, hi - 10].map((v) => (
              <g key={v}>
                <line x1={L} x2={R} y1={y(v)} y2={y(v)} className="tr-grid" />
                <text x={L - 5} y={y(v) + 3} textAnchor="end">
                  {pace(v)}
                </text>
              </g>
            ))}
            <path d={d} fill="none" stroke="var(--run)" strokeWidth={2} />
            {points.map((p) => (
              <circle
                key={p.w.monday}
                cx={x(p.i)}
                cy={y(p.a.paceSPerKm)}
                r={4}
                fill="var(--run)"
                stroke="var(--surface)"
                strokeWidth={2}
              >
                <title>
                  {week(p.w)} : {pace(p.a.paceSPerKm)} /km sur {decimal(p.a.km)} km, FC {p.a.avgHr}
                </title>
              </circle>
            ))}
            {last && (
              <text x={x(last.i)} y={y(last.a.paceSPerKm) - 8} textAnchor="middle" className="tr-val">
                {pace(last.a.paceSPerKm)}
              </text>
            )}
            {t.weeks.map((w, i) => (
              <text key={w.monday} x={x(i)} y={104} textAnchor="middle" className="tr-tick">
                {i % 2 === n % 2 ? '' : shortDate(w.monday)}
              </text>
            ))}
          </svg>
        </>
      )}
    </article>
  );
}

function ShoesCard({ shoes }: { shoes: ShoeView[] | null }) {
  return (
    <article className="card s5" aria-label="Chaussures">
      <header>
        <span className="label">Chaussures</span>
        <span className="src garmin">Garmin</span>
      </header>
      {shoes === null ? (
        <p className="empty">Pas encore lues dans Garmin : elles arrivent à la prochaine synchro.</p>
      ) : shoes.length === 0 ? (
        <p className="empty">
          Aucune paire déclarée dans Garmin Connect (Équipement). Déclare-les pour suivre leur kilométrage.
        </p>
      ) : (
        <ul className="shoes">
          {shoes.map((s) => {
            const max = s.maxKm ?? RETIRE_KM;
            const ratio = s.km / max;
            const state = ratio >= 1 ? 'alert' : ratio >= 0.85 ? 'warn' : 'ok';
            return (
              <li key={s.name}>
                <div className="shoe-head">
                  <b>{s.name}</b>
                  {s.runDefault && <span className="muted text-xs">par défaut</span>}
                  <span className="num">
                    {s.km} / {max} km
                  </span>
                </div>
                <span className="shoe-bar" role="img" aria-label={`${s.km} km sur ${max}`}>
                  <i className={state} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
                </span>
                <small className={state === 'ok' ? 'muted' : `text-${state}`}>
                  {state === 'alert'
                    ? '⚠ À remplacer : amorti usé, risque de blessure accru'
                    : state === 'warn'
                      ? '! Bientôt à remplacer'
                      : `${s.activities !== undefined ? `${s.activities} sorties` : ''}${s.since ? ` depuis le ${shortDate(s.since)}` : ''}`}
                  {s.maxKm === null && state === 'ok' && ` · repère ${RETIRE_KM} km`}
                </small>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

function TrendTable({ t }: { t: TrendsView }) {
  return (
    <details className="tr-table">
      <summary>Tableau</summary>
      <table>
        <thead>
          <tr>
            <th>Semaine</th>
            <th className="r">Couru (min)</th>
            <th className="r">D+ (m)</th>
            <th className="r">Pied moy.</th>
            <th className="r">Pied pire</th>
            <th className="r">Tibia pire</th>
            <th className="r">Allure &lt; {t.hrCap}</th>
          </tr>
        </thead>
        <tbody>
          {t.weeks.map((w) => (
            <tr key={w.monday}>
              <td>{shortDate(w.monday)}</td>
              <td className="r">{w.runMin}</td>
              <td className="r">{w.dPlusM || '—'}</td>
              <td className="r">{w.foot.avg === null ? '—' : decimal(w.foot.avg)}</td>
              <td className="r">{w.foot.max ?? '—'}</td>
              <td className="r">{w.shinMax ?? '—'}</td>
              <td className="r">{w.aerobic ? `${pace(w.aerobic.paceSPerKm)} /km` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
