import type { DataStatus, SourceName } from '@coach-chris/domain';
import { useEffect, useState } from 'react';
import { useApi, useFreshData, useOffline } from './api.ts';
import { TABS, depth, parseRoute, routeHash, type Route, type Tab } from './route.ts';
import { clock, parisDay, shortDate } from './format.ts';
import { Calendar } from './calendar/Calendar.tsx';
import { Data } from './data/Data.tsx';
import { Mobility } from './mobility/Mobility.tsx';
import { Season } from './season/Season.tsx';
import { SessionDetail } from './session/SessionDetail.tsx';
import { ThemeSwitch } from './theme.tsx';
import { Today } from './today/Today.tsx';
import { Loading } from './Loading.tsx';

export function App() {
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  const { tab, session } = route;
  // « Faire les tests » depuis Aujourd'hui : Mobilité s'ouvre sur le formulaire des auto-tests.
  const [openTests, setOpenTests] = useState(false);
  useEffect(() => {
    history.replaceState({ depth: depth() }, '', routeHash(parseRoute(location.hash)));
    const onPop = () => setRoute(parseRoute(location.hash));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = (r: Route) => {
    if (routeHash(r) === routeHash(route)) return;
    history.pushState({ depth: depth() + 1 }, '', routeHash(r));
    setRoute(r);
    window.scrollTo(0, 0);
  };
  const select = (t: Tab, tests = false) => {
    setOpenTests(tests);
    go({ tab: t, session: null });
  };
  const setSession = (key: string) => go({ tab, session: key });
  const back = () => {
    if (depth() > 0) history.back();
    else {
      history.replaceState({ depth: 0 }, '', routeHash({ tab, session: null }));
      setRoute({ tab, session: null });
    }
  };
  const status = useApi<DataStatus>('/data/status');
  useFreshData();
  const offline = useOffline();
  const st = status.state === 'ready' ? status.data : null;

  return (
    <>
      <div className="app">
        <aside className="side" aria-label="Navigation principale">
          <div className="brand">
            <i />
            CoachChris
          </div>
          <Nav tab={tab} onSelect={select} className="nav" />
          {st && <SyncState status={st} />}
          <ThemeSwitch />
        </aside>
        <main>
          {offline && (
            <p className="offline" role="status">
              Hors connexion · données du {shortDate(parisDay(offline))} à {clock(offline)}
            </p>
          )}
          {session ? (
            <SessionDetail key={session} sessionKey={session} onBack={back} />
          ) : tab === "Aujourd'hui" ? (
            <Today
              status={st}
              onNavigate={select}
              onOpenTests={() => select('Mobilité', true)}
              onOpenSession={setSession}
            />
          ) : tab === 'Calendrier' ? (
            <Calendar onOpenSession={setSession} />
          ) : tab === 'Saison' ? (
            <Season />
          ) : tab === 'Mobilité' ? (
            <Mobility startTesting={openTests} />
          ) : st && status.state === 'ready' ? (
            <Data status={st} onChanged={status.reload} />
          ) : status.state === 'error' ? (
            <p className="empty" role="alert">
              {status.error.message}
            </p>
          ) : (
            <Loading />
          )}
        </main>
      </div>
      <Nav tab={tab} onSelect={select} className="tabbar" label="Navigation mobile" bar />
    </>
  );
}

function Nav({
  tab,
  onSelect,
  className,
  label = 'Onglets',
  bar = false,
}: {
  tab: Tab;
  onSelect: (t: Tab) => void;
  className: string;
  label?: string;
  bar?: boolean;
}) {
  return (
    <nav className={className} aria-label={label}>
      {TABS.map((t) => (
        <button
          key={t}
          type="button"
          aria-current={t === tab ? 'page' : undefined}
          onClick={() => onSelect(t)}
        >
          {bar && <i />}
          {t}
        </button>
      ))}
    </nav>
  );
}

const NAME: Record<SourceName, string> = { garmin: 'Garmin', campus: 'Campus' };

function SyncState({ status }: { status: DataStatus }) {
  return (
    <div className="sync">
      {(['garmin', 'campus'] as const).map((s) => {
        const { lastOkAt, last } = status.sources[s];
        const cls =
          last?.outcome === 'token-expired'
            ? 'alert'
            : last?.outcome === 'error'
              ? 'warn'
              : lastOkAt
                ? ''
                : 'off';
        const text =
          last?.outcome === 'token-expired'
            ? 'jeton expiré'
            : lastOkAt
              ? `${shortDate(parisDay(lastOkAt))} ${clock(lastOkAt)}`
              : 'jamais synchronisé';
        return (
          <div key={s}>
            <span className={`dot ${cls}`} />
            {NAME[s]} · {text}
          </div>
        );
      })}
      {status.missingNights.map((d) => (
        <div key={d}>
          <span className="dot warn" />
          Nuit du {shortDate(d)} manquante
        </div>
      ))}
    </div>
  );
}
