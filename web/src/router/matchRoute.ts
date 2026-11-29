export type RouteParams = Record<string, string>;

export type RouteMatch = {
  pattern: string;
  params: RouteParams;
};

export type ParsedLocation = {
  path: string;
  query: URLSearchParams;
};

const decodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const normalizePath = (rawPath: string): string => {
  if (rawPath === '') {
    return '/';
  }

  if (rawPath.length > 1 && rawPath.endsWith('/')) {
    return rawPath.slice(0, -1);
  }

  return rawPath;
};

export const parseLocation = (url: string): ParsedLocation => {
  const hashIndex = url.indexOf('#');
  const withoutHash = hashIndex === -1 ? url : url.slice(0, hashIndex);

  const queryIndex = withoutHash.indexOf('?');
  const rawPath = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
  const queryString = queryIndex === -1 ? '' : withoutHash.slice(queryIndex + 1);

  // Keep the path encoded. `matchRoute` splits on `/` before it decodes a
  // segment, so an encoded slash (`%2F`) stays inside one segment.
  const path = normalizePath(rawPath);

  return { path, query: new URLSearchParams(queryString) };
};

export const matchRoute = (patterns: readonly string[], path: string): RouteMatch | null => {
  const pathSegments = path.split('/');

  for (const pattern of patterns) {
    const patternSegments = pattern.split('/');

    if (patternSegments.length !== pathSegments.length) {
      continue;
    }

    const params: RouteParams = {};
    let isMatch = true;

    for (let index = 0; index < patternSegments.length; index += 1) {
      const patternSegment = patternSegments[index];
      const pathSegment = pathSegments[index];

      if (patternSegment === undefined || pathSegment === undefined) {
        isMatch = false;
        break;
      }

      if (patternSegment.startsWith(':')) {
        if (pathSegment === '') {
          isMatch = false;
          break;
        }

        params[patternSegment.slice(1)] = decodeSegment(pathSegment);
        continue;
      }

      if (patternSegment !== decodeSegment(pathSegment)) {
        isMatch = false;
        break;
      }
    }

    if (isMatch) {
      return { pattern, params };
    }
  }

  return null;
};
