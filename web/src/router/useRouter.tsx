import {
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactElement,
  useSyncExternalStore,
} from 'react';

import { type ParsedLocation, type RouteMatch, matchRoute, parseLocation } from './matchRoute';

export type NavigateOptions = {
  replace?: boolean;
};

type LocationSnapshot = {
  key: string;
  location: ParsedLocation;
};

const SERVER_LOCATION: ParsedLocation = {
  path: '/',
  query: new URLSearchParams(),
};

let snapshot: LocationSnapshot | null = null;

// The key is `pathname + search`. `useSyncExternalStore` compares snapshots
// with `Object.is`, so the parsed object is kept while the key is the same.
const readLocation = (): LocationSnapshot => {
  const key = `${window.location.pathname}${window.location.search}`;

  if (snapshot !== null && snapshot.key === key) {
    return snapshot;
  }

  snapshot = { key, location: parseLocation(key) };

  return snapshot;
};

const getLocation = (): ParsedLocation => readLocation().location;

const getServerLocation = (): ParsedLocation => SERVER_LOCATION;

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener('popstate', onChange);

  return () => {
    window.removeEventListener('popstate', onChange);
  };
};

export const navigate = (to: string, options?: NavigateOptions): void => {
  if (options?.replace === true) {
    window.history.replaceState(null, '', to);
  } else {
    window.history.pushState(null, '', to);
  }

  // `pushState` and `replaceState` do not send an event. Send one here so that
  // the subscribers update.
  window.dispatchEvent(new PopStateEvent('popstate'));
};

export const useLocation = (): ParsedLocation =>
  useSyncExternalStore(subscribe, getLocation, getServerLocation);

export const useRouteMatch = (patterns: readonly string[]): RouteMatch | null =>
  matchRoute(patterns, useLocation().path);

const isPlainLeftClick = (event: MouseEvent<HTMLAnchorElement>): boolean =>
  event.button === 0 &&
  !event.defaultPrevented &&
  !event.altKey &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.shiftKey;

// A path that starts with `/` stays on the same origin. A path that starts
// with `//` is a different origin.
const isLocalPath = (href: string): boolean => href.startsWith('/') && !href.startsWith('//');

export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
};

export const Link = ({ href, target, download, onClick, ...rest }: LinkProps): ReactElement => {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>): void => {
    onClick?.(event);

    if (event.defaultPrevented) {
      return;
    }

    // A link with `download` starts a download. It does not change the route.
    // Do not call `preventDefault`: the browser must do the default action.
    if (
      download !== undefined ||
      target !== undefined ||
      !isPlainLeftClick(event) ||
      !isLocalPath(href)
    ) {
      return;
    }

    event.preventDefault();
    navigate(href);
  };

  return <a {...rest} href={href} target={target} download={download} onClick={handleClick} />;
};
