import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Style = components['schemas']['Style'];
export type StyleFit = components['schemas']['StyleFit'];
export type StyleMapping = components['schemas']['StyleMapping'];
export type StyleGuide = components['schemas']['StyleGuide'];
export type StyleGuideInput = components['schemas']['StyleGuideInput'];
export type StyleGuideImport = components['schemas']['StyleGuideImport'];
export type StyleGuideImported = components['schemas']['StyleGuideImported'];
export type StyleInput = components['schemas']['StyleInput'];
export type StylePage = components['schemas']['Page_Style'];
export type StyleMappingPage = components['schemas']['Page_StyleMapping'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listGuideStyles(
  workspaceId: string,
  guideId: string,
  signal?: AbortSignal,
): Promise<StylePage> {
  return apiFetch(
    `${base(workspaceId)}/style-guides/${encodeURIComponent(guideId)}/styles?limit=200`,
    { signal },
  );
}

export function listStyleMappings(
  workspaceId: string,
  fromGuideId: string,
  toGuideId: string,
  signal?: AbortSignal,
): Promise<StyleMappingPage> {
  const query = new URLSearchParams({
    from_guide_id: fromGuideId,
    to_guide_id: toGuideId,
    limit: '200',
  });
  return apiFetch(`${base(workspaceId)}/style-mappings?${query.toString()}`, { signal });
}

export function getStyleFit(
  workspaceId: string,
  recipeId: string,
  styleId: string,
  signal?: AbortSignal,
): Promise<StyleFit> {
  const query = new URLSearchParams({ style_id: styleId });
  return apiFetch(
    `${base(workspaceId)}/recipes/${encodeURIComponent(recipeId)}/style-fit?${query.toString()}`,
    { signal },
  );
}

const guidePath = (workspaceId: string, id: string): string =>
  `${base(workspaceId)}/style-guides/${encodeURIComponent(id)}`;
const stylePath = (workspaceId: string, id: string): string =>
  `${base(workspaceId)}/styles/${encodeURIComponent(id)}`;

type Versioned = { id: string; version: number };

const change = (item: Versioned, body: unknown) => ({
  method: 'PATCH',
  body,
  contentType: 'application/merge-patch+json' as const,
  ifMatch: `"${item.version}"`,
});
const removal = (item: Versioned) => ({ method: 'DELETE', ifMatch: `"${item.version}"` });

export function createStyleGuide(
  workspaceId: string,
  body: StyleGuideInput,
  idempotencyKey: string,
): Promise<StyleGuide> {
  return apiFetch(`${base(workspaceId)}/style-guides`, { method: 'POST', body, idempotencyKey });
}

/** Creates a guide from the text of a BeerJSON file. */
export function importStyleGuide(
  workspaceId: string,
  body: StyleGuideImport,
  idempotencyKey: string,
): Promise<StyleGuideImported> {
  return apiFetch(`${base(workspaceId)}/style-guides/import`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

export function updateStyleGuide(
  workspaceId: string,
  guide: Versioned,
  body: StyleGuideInput,
): Promise<StyleGuide> {
  return apiFetch(guidePath(workspaceId, guide.id), change(guide, body));
}

export function deleteStyleGuide(workspaceId: string, guide: Versioned): Promise<void> {
  return apiFetch(guidePath(workspaceId, guide.id), removal(guide));
}

export function createStyle(
  workspaceId: string,
  guideId: string,
  body: StyleInput,
  idempotencyKey: string,
): Promise<Style> {
  return apiFetch(`${guidePath(workspaceId, guideId)}/styles`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

export function updateStyle(
  workspaceId: string,
  style: Versioned,
  body: StyleInput,
): Promise<Style> {
  return apiFetch(stylePath(workspaceId, style.id), change(style, body));
}

export function deleteStyle(workspaceId: string, style: Versioned): Promise<void> {
  return apiFetch(stylePath(workspaceId, style.id), removal(style));
}
