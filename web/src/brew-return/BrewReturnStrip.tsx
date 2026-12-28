import { useEffect, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { useModuleAccess } from '../modules/ModulesProvider';
import { useHashLocation } from '../shell/routes';
import { brewDayHash } from '../shell/screenLinks';
import { useWorkspace } from '../workspace/useWorkspace';
import { useOpenBrewDay } from './presence';
import { formatRemaining, readRunningBrewDay, type RunningBrewDay } from './running';
import './brew-return.css';
import { TextLink } from '../kit/Elements/Elements';

/** A low rate: the countdown runs in the browser and needs no request. */
export const BREW_RETURN_POLL_MS = 60_000;

const isVisible = () => document.visibilityState !== 'hidden';

/**
 * Reads the running brew day. It reads again each minute, after a route change and when the tab
 * shows again. A hidden tab sends no request. A failed read keeps the last answer.
 */
function useRunningBrewDay(workspaceId: string | null): RunningBrewDay | null {
  const [state, setState] = useState<{ workspaceId: string; day: RunningBrewDay | null } | null>(
    null,
  );
  const hash = useHashLocation();
  const openId = useOpenBrewDay();

  useEffect(() => {
    if (!workspaceId) return;
    let controller = new AbortController();
    const read = () => {
      controller.abort();
      if (!isVisible()) return;
      controller = new AbortController();
      const { signal } = controller;
      readRunningBrewDay(workspaceId, signal).then(
        (day) => {
          if (!signal.aborted) setState({ workspaceId, day });
        },
        () => undefined,
      );
    };
    read();
    const timer = window.setInterval(read, BREW_RETURN_POLL_MS);
    document.addEventListener('visibilitychange', read);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
      controller.abort();
    };
  }, [workspaceId, hash, openId]);

  return state && state.workspaceId === workspaceId ? state.day : null;
}

function Remaining({ endsAt }: { endsAt: number }) {
  const translate = useTranslate();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (isVisible()) setNow(Date.now());
    }, 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const left = endsAt - now;
  return (
    <span className="brew-return__time">
      {left > 0
        ? translate('ui.brew_return.time_left', { time: formatRemaining(left) })
        : translate('ui.brew_return.time_up')}
    </span>
  );
}

/** E60: the "back to brew day" strip. It shows while a brew day runs and is not on the screen. */
export function BrewReturnStrip() {
  const translate = useTranslate();
  const workspace = useWorkspace();
  const access = useModuleAccess('core');
  const openId = useOpenBrewDay();
  const usable = access === 'on' || access === 'read_only';
  const day = useRunningBrewDay(
    workspace.status === 'ready' && usable ? workspace.workspaceId : null,
  );

  if (!day || day.batchId === openId) return null;
  return (
    <TextLink className="brew-return" href={brewDayHash(day.batchId)}>
      <span className="brew-return__title">
        {translate('ui.brew_return.open_step', { number: day.number, total: day.total })}
      </span>
      <span>{day.stepName}</span>
      {day.endsAt !== null && <Remaining key={day.endsAt} endsAt={day.endsAt} />}
    </TextLink>
  );
}
