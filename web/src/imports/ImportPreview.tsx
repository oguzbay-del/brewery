import type { ImportPreview as ImportPreviewData } from './api';
import ImportMatches, { type LineChoice, type LineChoices } from './ImportMatches';
import type { ImportText } from './text';
import { formatTemplate } from './text';

export interface ImportPreviewProps {
  workspaceId: string;
  choices: LineChoices;
  /** Lines whose record was deleted after the preview. */
  gone: ReadonlySet<string>;
  onChoose: (key: string, choice: LineChoice | undefined) => void;
  preview: ImportPreviewData;
  strings: ImportText;
  /** True while the apply request is in flight. */
  busy: boolean;
  /** True once the import has been applied. */
  applied: boolean;
  /** False when the caller cannot apply an import. */
  canWrite: boolean;
  onApply: () => void;
}

export default function ImportPreview({
  workspaceId,
  choices,
  gone,
  onChoose,
  preview,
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
        <h2 className="imports__preview-title">{strings.previewTitle}</h2>
        {preview.file_name && <p className="imports__preview-source">{preview.file_name}</p>}
        <p className="imports__badge" data-status={preview.status}>
          {preview.status === 'applied' ? strings.statuses.applied : strings.statuses.parsed}
        </p>
      </header>

      <div className="imports__section">
        <h3 className="imports__section-title">
          {strings.recipes} ({recipeCount})
        </h3>
        {recipeCount === 0 ? (
          <p className="imports__muted">{strings.noRecipes}</p>
        ) : (
          <ul className="imports__recipes" data-testid="import-recipes">
            {preview.recipes.map((recipe) => (
              <li key={recipe.index} className="imports__recipe">
                <span className="imports__recipe-name">{recipe.name || strings.unnamedRecipe}</span>
                {recipe.style && <span className="imports__recipe-meta">{recipe.style}</span>}
                {recipe.equipment && (
                  <span className="imports__recipe-meta">{recipe.equipment}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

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
        <h3 className="imports__section-title">
          {formatTemplate(strings.unmatchedCount, { count: warnings.length })}
        </h3>
        {warnings.length === 0 ? (
          <p className="imports__muted">{strings.unmatchedEmpty}</p>
        ) : (
          <ul className="imports__unmatched" data-testid="import-unmatched">
            {warnings.map((warning, index) => (
              <li key={`${index}-${warning}`} className="imports__unmatched-item">
                <span className="imports__unmatched-reason">{warning}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="imports__preview-footer">
        <button
          className="imports__button imports__button--primary"
          type="button"
          data-testid="import-apply"
          onClick={onApply}
          disabled={busy || applied || !canWrite}
        >
          {busy ? strings.applying : applied ? strings.applied : strings.apply}
        </button>
        <p className="imports__hint">{strings.idempotency}</p>
      </footer>
    </section>
  );
}
