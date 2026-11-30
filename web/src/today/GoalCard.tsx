import type { BlockView, GoalView } from '@coach-chris/domain';
import { PlanSourceTag } from '../PlanSource.tsx';
import { GOAL_LABEL, decimal, hoursMinutes, shortDate } from '../format.ts';

/** L'affûtage de la prochaine course s'annonce sur la carte du bloc 6 semaines avant (D199). */
const TAPER_NOTICE_DAYS = 42;

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export function GoalCard({
  goal,
  block,
  today,
}: {
  goal: GoalView | null;
  block: BlockView | null;
  today: string;
}) {
  if (block) return <BlockCard block={block} today={today} />;
  return (
    <article className="card s5">
      <header>
        <span className="label">Objectif en cours</span>
        <span className="src campus">Campus</span>
      </header>
      {goal ? <Goal goal={goal} today={today} /> : <p className="empty">Aucun objectif actif dans Campus.</p>}
    </article>
  );
}

function Goal({ goal, today }: { goal: GoalView; today: string }) {
  const left = daysBetween(today, goal.endDate);
  const n = goal.durationInWeeks;
  const testWeek = goal.test ? Math.floor(daysBetween(goal.startDate, goal.test.weekDate) / 7) : -1;
  return (
    <div className="goal">
      <div className="goal-title">
        <h3>{GOAL_LABEL[goal.goalType] ?? goal.goalType}</h3>
        {left >= 0 && <span className="muted num text-lg">J-{left}</span>}
      </div>
      {goal.description && <p className="nx-sub">{goal.description}</p>}
      <div className="plan">
        <div
          className="phase-bar"
          style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
          role="img"
          aria-label={goal.weekIndex ? `Semaine ${goal.weekIndex} sur ${n}` : `${n} semaines`}
        >
          {Array.from({ length: n }, (_, i) => {
            const cls =
              goal.weekIndex && i < goal.weekIndex - 1
                ? 'done'
                : goal.weekIndex && i === goal.weekIndex - 1
                  ? 'now'
                  : i === testWeek
                    ? 'test'
                    : '';
            const title = i === testWeek && goal.test ? `S${i + 1} · ${goal.test.name}` : `S${i + 1}`;
            return <b key={i} className={cls} title={title} />;
          })}
        </div>
        <div className="plan-bot">
          <span>{shortDate(goal.startDate)}</span>
          {goal.weekIndex && (
            <span>
              S{goal.weekIndex}/{n}
            </span>
          )}
          <span>{goal.test ? `test ${shortDate(goal.endDate)}` : `fin ${shortDate(goal.endDate)}`}</span>
        </div>
      </div>
      <div className="goal-stats">
        <Stat
          value={goal.sessionsDone}
          unit={goal.sessionsTotal ? `/ ${goal.sessionsTotal} séances` : 'séances'}
        />
        <Stat value={goal.distanceKm === undefined ? undefined : decimal(goal.distanceKm)} unit="km courus" />
        <Stat value={goal.timeS === undefined ? undefined : hoursMinutes(goal.timeS)} unit="de course" />
      </div>
    </div>
  );
}

function Stat({ value, unit }: { value: string | number | undefined; unit: string }) {
  return (
    <div>
      <b className={`num ${value === undefined ? 'na' : ''}`}>{value ?? '—'}</b>
      <span>{unit}</span>
    </div>
  );
}

/** Bloc du plan Claude en cours (D185) : avancement du bloc et prochaine course de la Saison. */
function BlockCard({ block, today }: { block: BlockView; today: string }) {
  const left = daysBetween(today, block.end);
  const n = block.weeks;
  const race = block.race;
  return (
    <article className="card s5">
      <header>
        <span className="label">Bloc en cours</span>
        <PlanSourceTag source="claude" />
      </header>
      <div className="goal">
        <div className="goal-title">
          <h3>{block.name}</h3>
          {left >= 0 && <span className="muted num text-lg">J-{left}</span>}
        </div>
        <p className="nx-sub">
          Phase {block.phase}
          {block.objectif && ` · ${block.objectif}`}
        </p>
        <div className="plan">
          <div
            className="phase-bar"
            style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
            role="img"
            aria-label={`Semaine ${block.weekIndex} sur ${n}`}
          >
            {Array.from({ length: n }, (_, i) => (
              <b
                key={i}
                className={i < block.weekIndex - 1 ? 'done' : i === block.weekIndex - 1 ? 'now' : ''}
                title={`S${i + 1}`}
              />
            ))}
          </div>
          <div className="plan-bot">
            <span>{shortDate(block.start)}</span>
            <span>
              S{block.weekIndex}/{n}
            </span>
            <span>fin {shortDate(block.end)}</span>
          </div>
        </div>
        <div className="goal-stats">
          <Stat value={block.sessionsDone} unit={`/ ${block.sessionsTotal} séances`} />
          <Stat value={block.runMinutes} unit="min courues" />
          {race ? (
            <div>
              <b className="num">J-{race.daysUntil}</b>
              <span>
                {race.priority} · {race.name}
                {race.dateConfirmed
                  ? ` · ${shortDate(race.date)}`
                  : ` · ${race.dateLabel ?? shortDate(race.date)} ?`}
              </span>
            </div>
          ) : (
            <Stat value={undefined} unit="pas de course à venir" />
          )}
        </div>
        {race?.taper && daysBetween(today, race.taper.start) <= TAPER_NOTICE_DAYS && (
          <p className="nx-sub">
            {race.taper.start <= today
              ? `Affûtage en cours pour ${race.name} : volume réduit, intensité gardée courte.`
              : `Affûtage pour ${race.name} dès le ${shortDate(race.taper.start)} (${race.taper.weeks > 1 ? `${race.taper.weeks} semaines` : 'semaine de course'}) : le bloc doit le prévoir.`}
          </p>
        )}
      </div>
    </article>
  );
}
