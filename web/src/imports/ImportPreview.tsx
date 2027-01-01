import { formatGravity, formatNumber } from '../i18n/numbers';
import type { ImportPreview as ImportPreviewData, ImportRecipe } from './api';
import ImportMatches, { type LineChoice, type LineChoices } from './ImportMatches';
import type { ImportText } from './text';
import { formatTemplate } from './text';
import { Heading, Label, List, ListItem, Option, SelectBox } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

export interface ImportPreviewProps {
  workspaceId: string;
  choices: LineChoices;
  /** Lines whose record was deleted after the preview. */
  gone: ReadonlySet<string>;
  onChoose: (key: string, choice: LineChoice | undefined) => void;
  preview: ImportPreviewData;
  /** Equipment profiles of the workspace. The choice does not show without one. */
  equipmentProfiles: { id: string; name?: string }[];
  equipmentId: string;
  onEquipmentChange: (equipmentId: string) => void;
  strings: ImportText;
  /** True while the apply request is in flight. */
  busy: boolean;
  /** True once the import has been applied. */
  applied: boolean;
  /** False when the caller cannot apply an import. */
  canWrite: boolean;
  onApply: () => void;
}

/** What the file states for a recipe, as one line. Empty when it states nothing. */
function sourceFigures(source: ImportRecipe['source'] | undefined): string {
  const parts: string[] = [];
  if (source?.og_sg != null) parts.push(`OG ${formatGravity(source.og_sg)}`);
  if (source?.fg_sg != null) parts.push(`FG ${formatGravity(source.fg_sg)}`);
  if (source?.ibu != null)
    parts.push(`IBU ${formatNumber(source.ibu, { maximumFractionDigits: 0 })}`);
  if (source?.srm != null)
    parts.push(`SRM ${formatNumber(source.srm, { maximumFractionDigits: 1 })}`);
  if (source?.abv_pct != null)
    parts.push(`ABV ${formatNumber(source.abv_pct, { maximumFractionDigits: 1 })}%`);
  return parts.join(' · ');
}

export default function ImportPreview({
  workspaceId,
  choices,
  gone,
  onChoose,
  preview,
  equipmentProfiles,
  equipmentId,
  onEquipmentChange,
  strings,
  busy,
  applied,
  canWrite,
  onApply,
}: ImportPreviewProps) {
  const recipeCount = preview.recipes.length;
  const warnings = [
    ...(preview.warnings ?? []),
    ...preview.recipes.flatMap((recipe) => recipe.warnings ?? []),
  ];

  return (
    <section className="imports__preview" data-testid="import-preview">
      <header className="imports__preview-header">
        <Heading level={2} className="imports__preview-title">
          {strings.previewTitle}
        </Heading>
        {preview.file_name && <p className="imports__preview-source">{preview.file_name}</p>}
        <p className="imports__badge" data-status={preview.status}>
          {preview.status === 'applied' ? strings.statuses.applied : strings.statuses.parsed}
        </p>
      </header>

      <div className="imports__section">
        <Heading level={3} className="imports__section-title">
          {strings.recipes} ({recipeCount})
        </Heading>
        {recipeCount === 0 ? (
          <p className="imports__muted">{strings.noRecipes}</p>
        ) : (
          <List className="imports__recipes" data-testid="import-recipes">
            {preview.recipes.map((recipe) => (
              <ListItem key={recipe.index} className="imports__recipe">
                <span className="imports__recipe-name">{recipe.name || strings.unnamedRecipe}</span>
                {recipe.style && <span className="imports__recipe-meta">{recipe.style}</span>}
                {recipe.equipment && (
                  <span className="imports__recipe-meta">{recipe.equipment}</span>
                )}
                {sourceFigures(recipe.source) && (
                  <span className="imports__recipe-meta">
                    {strings.sourceFigures}: {sourceFigures(recipe.source)}
                  </span>
                )}
              </ListItem>
            ))}
          </List>
        )}
      </div>

      {recipeCount > 0 && equipmentProfiles.length > 0 && (
        <div className="imports__section">
          <Label className="imports__label" htmlFor="import-equipment">
            {strings.equipment}
          </Label>
          <SelectBox
            className="imports__select"
            id="import-equipment"
            value={equipmentId}
            disabled={busy || applied || !canWrite}
            onChange={(event) => onEquipmentChange(event.target.value)}
          >
            <Option value="">{strings.equipmentFromFile}</Option>
            {equipmentProfiles.map((profile) => (
              <Option key={profile.id} value={profile.id}>
                {profile.name ?? profile.id}
              </Option>
            ))}
          </SelectBox>
          {equipmentId && <p className="imports__hint">{strings.equipmentHint}</p>}
        </div>
      )}

      {preview.recipes.some((recipe) => recipe.matches.length > 0) && (
        <ImportMatches
          workspaceId={workspaceId}
          recipes={preview.recipes}
          choices={choices}
          gone={gone}
          strings={strings}
          editable={!busy && !applied && canWrite}
          onChoose={onChoose}
        />
      )}

      <div className="imports__section">
        <Heading level={3} className="imports__section-title">
          {formatTemplate(strings.unmatchedCount, { count: warnings.length })}
        </Heading>
        {warnings.length === 0 ? (
          <p className="imports__muted">{strings.unmatchedEmpty}</p>
        ) : (
          <List className="imports__unmatched" data-testid="import-unmatched">
            {warnings.map((warning, index) => (
              <ListItem key={`${index}-${warning}`} className="imports__unmatched-item">
                <span className="imports__unmatched-reason">{warning}</span>
              </ListItem>
            ))}
          </List>
        )}
      </div>

      <footer className="imports__preview-footer">
        <Button
          variant="primary"
          className="imports__button imports__button--primary"
          type="button"
          data-testid="import-apply"
          onClick={onApply}
          isDisabled={busy || applied || !canWrite}
        >
          {busy ? strings.applying : applied ? strings.applied : strings.apply}
        </Button>
        <p className="imports__hint">{strings.idempotency}</p>
      </footer>
    </section>
  );
}
