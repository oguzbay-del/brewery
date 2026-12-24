import { useState } from 'react';
import { useTranslate } from '../../i18n/useText';
import { NEW_RECIPE_HASH } from '../../shell/screenLinks';
import { clearWizardProgress, loadWizardProgress, WIZARD_STEPS } from './progress';
import './recipeWizard.css';

/** E60: the "Devam et" card of the recipe list for a half-finished recipe wizard. */
export function ResumeCard({ workspaceId, userId }: { workspaceId: string; userId?: string }) {
  const translate = useTranslate();
  const [progress, setProgress] = useState(() => loadWizardProgress(workspaceId, userId));
  if (!progress) return null;

  return (
    <section className="recipe-resume" aria-labelledby="recipe-resume-title">
      <h2 id="recipe-resume-title">{translate('ui.resume.title')}</h2>
      <p>
        <strong>
          {translate('ui.resume.recipe_wizard', {
            number: WIZARD_STEPS.indexOf(progress.step) + 1,
            total: WIZARD_STEPS.length,
          })}
        </strong>
        {progress.name && <span> {progress.name}</span>}
      </p>
      <div className="recipe-resume__actions">
        <a href={NEW_RECIPE_HASH}>{translate('ui.resume.action')}</a>
        <button
          type="button"
          onClick={() => {
            clearWizardProgress(workspaceId, userId);
            setProgress(null);
          }}
        >
          {translate('ui.resume.discard')}
        </button>
      </div>
    </section>
  );
}
