// E60 "Devam et" (plan › Gezinme, rule 7): the half-finished recipe wizard stays on this
// device until the recipe is created or the user deletes the draft. It holds only the values
// that the user typed or selected.

export const WIZARD_STEPS = ['kind', 'equipment', 'style', 'targets', 'review'] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

export interface WizardTargets {
  batchVolume: string;
  efficiency: string;
  originalGravity: string;
  bitterness: string;
  color: string;
}

export interface WizardProgress {
  step: WizardStep;
  kind: string;
  equipmentId: string;
  styleGuideId: string;
  styleId: string;
  name: string;
  targets: WizardTargets;
}

/** One draft for each user and workspace. A shared device does not show another user's draft. */
function storageKey(workspaceId: string, userId: string): string {
  return `gristora.recipe_wizard.${userId}.${workspaceId}`;
}

function isProgress(value: unknown): value is WizardProgress {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  const targets = item['targets'] as Record<string, unknown> | null | undefined;
  return (
    (WIZARD_STEPS as readonly unknown[]).includes(item['step']) &&
    ['kind', 'equipmentId', 'styleGuideId', 'styleId', 'name'].every(
      (key) => typeof item[key] === 'string',
    ) &&
    typeof targets === 'object' &&
    targets !== null &&
    ['batchVolume', 'efficiency', 'originalGravity', 'bitterness', 'color'].every(
      (key) => typeof targets[key] === 'string',
    )
  );
}

export function loadWizardProgress(workspaceId: string, userId = ''): WizardProgress | null {
  try {
    const raw = localStorage.getItem(storageKey(workspaceId, userId));
    const value: unknown = raw === null ? null : JSON.parse(raw);
    return isProgress(value) ? value : null;
  } catch {
    return null;
  }
}

/** Keeps the draft. A wizard without a selected kind has nothing to keep. */
export function saveWizardProgress(
  workspaceId: string,
  userId: string | undefined,
  progress: WizardProgress,
): void {
  if (!progress.kind) return;
  try {
    localStorage.setItem(storageKey(workspaceId, userId ?? ''), JSON.stringify(progress));
  } catch {
    // Storage can be unavailable in private browsing: the wizard then keeps no draft.
  }
}

export function clearWizardProgress(workspaceId: string, userId = ''): void {
  try {
    localStorage.removeItem(storageKey(workspaceId, userId));
  } catch {
    // Nothing is stored without storage.
  }
}
