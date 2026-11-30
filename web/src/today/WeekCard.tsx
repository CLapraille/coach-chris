import type {
  ActionRequest,
  NextSession,
  RoutineItemView,
  SessionBlock,
  WeekSession,
  WeekView,
} from '@coach-chris/domain';
import { useState } from 'react';
import { ActionDialog } from '../actions/ActionDialog.tsx';
import { PlanSourceTag } from '../PlanSource.tsx';
import { RoleMark } from '../RoleMark.tsx';
import { Dose } from '../Dose.tsx';
import {
  SPORT_COLOR,
  longDate,
  sessionLabel,
  shortDate,
  stepDuration,
  weekdayShort,
  plannedMinutes,
} from '../format.ts';

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * Cette semaine et prochaine séance réunies (demande de l'utilisateur du 09/10) : la liste des jours, où la
 * prochaine séance se déplie (étapes, description, envoi sur la montre, détail). Chaque séance ouvre son Détail.
 */
export function WeekCard({
  week,
  next,
  evenings,
  today,
  onOpen,
  onOpenCalendar,
  onChanged,
}: {
  week: WeekView;
  next: NextSession | null;
  evenings: Record<string, RoutineItemView | null>;
  today: string;
  onOpen: (key: string) => void;
  onOpenCalendar: () => void;
  onChanged: () => void;
}) {
  const [action, setAction] = useState<ActionRequest | null>(null);
  const active = week.sessions.filter((s) => s.status !== 'skipped');
  const done = active.filter((s) => s.status === 'done' || s.match).length;
  const unplaced = active.filter((s) => s.status === 'todo' && !s.day);
  // La prochaine séance peut tomber la semaine suivante : elle s'affiche alors sous la liste.
  const nextInWeek = !!next?.day && week.days.some((d) => d.day === next.day);
  const nextPanel = next && <NextPanel next={next} onOpen={onOpen} onPush={(r) => setAction(r)} />;
  return (
    <article className="card s5 week-card">
      <header>
        <span className="label">Cette semaine{week.plan ? ` · ${done}/${active.length}` : ''}</span>
        <span>
          <PlanSourceTag source={week.plan?.source} /> <span className="src calc">Calculé</span>
        </span>
      </header>
      {week.plan?.focus && <p className="empty">Thème de la semaine : {week.plan.focus}</p>}
      {!week.plan && <p className="empty">Pas encore de plan pour cette semaine.</p>}
      <ol className="wk">
        {week.days.map(({ day }) => {
          const sessions = active.filter((s) => s.day === day);
          const evening = evenings[day];
          const past = day < today;
          return (
            <li
              key={day}
              className={day === today ? 'today' : past ? 'past' : ''}
              aria-current={day === today ? 'date' : undefined}
            >
              <b>{weekdayShort(day)}</b>
              <div>
                {sessions.length ? (
                  sessions.map((s) => (
                    <SessionLine key={s.key} s={s} onOpen={onOpen} isNext={s.key === next?.key} />
                  ))
                ) : (
                  <span className="wk-s rest">Repos</span>
                )}
                {sessions.some((s) => s.key === next?.key) && nextPanel}
                <small>{!past && evening ? `soir : + ${lowerFirst(evening.name)}` : '—'}</small>
              </div>
            </li>
          );
        })}
      </ol>
      {next && !nextInWeek && (
        <div className="wk-next-out">
          <span className="label">Prochaine séance{next.day ? ` · ${longDate(next.day)}` : ''}</span>
          <SessionLine s={next} onOpen={onOpen} isNext />
          {nextPanel}
        </div>
      )}
      {!next && week.plan && <p className="empty">Plus de séance à faire cette semaine.</p>}
      <p className="wk-foot">
        {week.warnings.length ? (
          week.warnings.map((w) => (
            <span key={w.rule + w.days.join()} className="w">
              ⚠ {w.message}.{' '}
            </span>
          ))
        ) : (
          <>
            <span className="ok">✓ Règles respectées</span> : pas deux courses d'affilée, pas de renforcement
            jambes la veille d'une intensité, au moins un jour de repos.{' '}
          </>
        )}
        {unplaced.length > 0 && (
          <span className="w">
            {unplaced.length === 1 ? '1 séance non placée' : `${unplaced.length} séances non placées`}.{' '}
          </span>
        )}
        <button type="button" className="linkbtn" onClick={onOpenCalendar}>
          Ajuster dans le Calendrier
        </button>
      </p>
      {action && <ActionDialog request={action} onClose={() => setAction(null)} onDone={onChanged} />}
    </article>
  );
}

function SessionLine({
  s,
  onOpen,
  isNext,
}: {
  s: WeekSession;
  onOpen: (key: string) => void;
  isNext: boolean;
}) {
  const doneOrLinked = s.status === 'done' || !!s.match;
  return (
    <span className={`wk-s${isNext ? ' next' : ''}`}>
      <i style={{ background: SPORT_COLOR[s.sport] }} />
      <button type="button" className="wk-open" onClick={() => onOpen(s.key)}>
        <RoleMark role={s.trainingType} />
        {sessionLabel(s)}
      </button>{' '}
      · {plannedMinutes(s)}
      {isNext && (
        <span className="wk-tag">
          prochaine<span className="wide-only"> séance</span>
        </span>
      )}
      {doneOrLinked && (
        <span
          className="ok"
          aria-label={s.status === 'done' ? 'faite' : 'faite, pas encore validée dans Campus'}
          title={s.status === 'done' ? undefined : 'Activité rattachée, pas encore validée dans Campus'}
        >
          ✓
        </span>
      )}
    </span>
  );
}

/** Prochaine séance dépliée : étapes et description ; à droite, envoi sur la montre (D126) et détail en pictogrammes. */
function NextPanel({
  next,
  onOpen,
  onPush,
}: {
  next: NextSession;
  onOpen: (key: string) => void;
  onPush: (r: ActionRequest) => void;
}) {
  const canPush = next.sport === 'run' && next.status === 'todo' && !next.match && !!next.day;
  return (
    <div className="nx wk-next" aria-label={`Prochaine séance : ${sessionLabel(next)}`}>
      <div className="wk-next-body">
        {next.blocks.map((b, i) => (
          <Block key={i} block={b} color={SPORT_COLOR[next.sport]} />
        ))}
        {/* Sur téléphone la barre est trop étroite pour ses libellés : la séance est aussi écrite en clair. */}
        <p className="nx-text phone-only">{next.blocks.map(blockText).join(' puis ')}</p>
        {next.description && <p className="nx-sub">{next.description}</p>}
      </div>
      <span className="wk-next-acts">
        {canPush && (
          <button
            className="btn icon watch"
            type="button"
            aria-label={next.pushed ? 'Renvoyer sur la montre' : 'Envoyer sur la montre'}
            title={
              next.pushed
                ? `Renvoyer sur la montre (envoyée le ${shortDate(next.pushed.at.slice(0, 10))})`
                : 'Envoyer sur la montre'
            }
            onClick={() => onPush({ type: 'garmin.push', sessionKey: next.key })}
          >
            <WatchIcon />
          </button>
        )}
        <button
          className="btn icon detail"
          type="button"
          aria-label="Détail"
          title="Détail"
          onClick={() => onOpen(next.key)}
        >
          <DetailIcon />
        </button>
      </span>
    </div>
  );
}

const icon = (path: React.ReactNode) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {path}
  </svg>
);
const WatchIcon = () =>
  icon(
    <>
      <rect x="6" y="6.5" width="12" height="11" rx="3" />
      <path d="M9 6.5l.7-3.5h4.6l.7 3.5M9 17.5l.7 3.5h4.6l.7-3.5M12 9.5V12l1.5 1" />
    </>,
  );
const DetailIcon = () =>
  icon(
    <>
      <path d="M5 4h10l4 4v12H5z" />
      <path d="M8.5 11h7M8.5 14.5h7M8.5 18h4" />
    </>,
  );

/** « 4 × (4′ Lent + 1′ Marche) » */
function blockText(block: SessionBlock): string {
  const steps = block.steps.map((s) => `${stepDuration(s.seconds)} ${s.name}`).join(' + ');
  return block.repeat > 1 ? `${block.repeat} × (${steps})` : steps;
}

function Block({ block, color }: { block: SessionBlock; color: string }) {
  const label = block.steps.map((s) => `${s.name} ${stepDuration(s.seconds)}`).join(', ');
  return (
    <div
      className="nx-bar"
      role="img"
      aria-label={block.repeat > 1 ? `${label}. À répéter ${block.repeat} fois.` : label}
      style={{ '--c': color } as React.CSSProperties}
    >
      {block.steps.map((s, i) => (
        <div
          key={i}
          className={s.kind === 'walk' || s.kind === 'rest' ? 'r' : ''}
          style={{ flex: s.seconds || 1 }}
        >
          <b>{s.name}</b>
          <Dose>{stepDuration(s.seconds)}</Dose>
        </div>
      ))}
      {block.repeat > 1 && <em>× {block.repeat}</em>}
    </div>
  );
}
