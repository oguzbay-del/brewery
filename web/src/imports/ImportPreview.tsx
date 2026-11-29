import type { ImportPreview as ImportPreviewData } from './api';
import type { ImportText } from './text';
import { formatTemplate } from './text';

export interface ImportPreviewProps {
  preview: ImportPreviewData;
  strings: ImportText;
  /** True while the apply request is in flight. */
  busy: boolean;
  /** True once the import has been applied. */
  applied: boolean;
  onApply: () => void;
}

export default function ImportPreview({
  preview,
  strings,
  busy,
  applied,
  onApply,
}: ImportPreviewProps) {
  const recipeCount = preview.recipes.length;
  const unmatchedLines = preview.unmatchedLines;

  return (
    <section className="imports__preview" data-testid="import-preview">
      <header className="imports__preview-header">
        <h2 className="imports__preview-title">{strings.previewTitle}</h2>
        {preview.sourceName && <p className="imports__preview-source">{preview.sourceName}</p>}
        <p className="imports__badge" data-status={preview.status}>
          {strings.statuses[preview.status]}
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
              <li key={recipe.id} className="imports__recipe">
                <span className="imports__recipe-name">{recipe.name || strings.unnamedRecipe}</span>
                {recipe.style && <span className="imports__recipe-meta">{recipe.style}</span>}
                {recipe.batchSizeLiters !== null && (
                  <span className="imports__recipe-meta">
                    {formatTemplate(strings.batchSize, { liters: recipe.batchSizeLiters })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="imports__section">
        <h3 className="imports__section-title">
          {formatTemplate(strings.unmatchedCount, { count: unmatchedLines.length })}
        </h3>
        {unmatchedLines.length === 0 ? (
          <p className="imports__muted">{strings.unmatchedEmpty}</p>
        ) : (
          <ul className="imports__unmatched" data-testid="import-unmatched">
            {unmatchedLines.map((line, index) => (
              <li key={`${line.line}-${index}`} className="imports__unmatched-item">
                <span className="imports__unmatched-line">
                  {formatTemplate(strings.lineNumber, { number: line.line })}
                </span>
                <span className="imports__unmatched-reason">
                  {line.reason || strings.unknownReason}
                </span>
                {line.text && <code className="imports__unmatched-text">{line.text}</code>}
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
          disabled={busy || applied}
        >
          {busy ? strings.applying : applied ? strings.applied : strings.apply}
        </button>
        <p className="imports__hint">{strings.idempotency}</p>
      </footer>
    </section>
  );
}
