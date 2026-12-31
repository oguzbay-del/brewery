import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Style = components['schemas']['Style'];
export type StyleFit = components['schemas']['StyleFit'];
export type StyleMapping = components['schemas']['StyleMapping'];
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
