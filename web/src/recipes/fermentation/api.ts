import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

type RecipeFermentationInput = components['schemas']['RecipeFermentationInput'];

/**
 * `recipe_version_fermentation_profile_set`: the server copies the saved profile into the draft.
 * `null` removes the profile.
 */
export function setRecipeFermentationProfile(
  workspaceId: string,
  versionId: string,
  profileId: string | null,
  etag: string,
): Promise<unknown> {
  const body: RecipeFermentationInput = { profile_id: profileId };
  return apiFetch(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}/fermentation-profile`,
    { method: 'PUT', body, ifMatch: etag },
  );
}
