import { resolveLocale } from '../i18n/catalog';
import { StateView } from '../kit';
import SearchScreen from './SearchScreen';
import type { SearchHit } from './api';
import { searchText, type SearchLocale } from './text';

export interface SearchRouteProps {
  workspaceId: string | null;
  onSelect: (hit: SearchHit) => void;
  locale?: SearchLocale;
}

/** E36 / pane-se. The shell owns workspace selection and result navigation. */
export function SearchRoute({ workspaceId, onSelect, locale = resolveLocale() }: SearchRouteProps) {
  const labels = searchText(locale);
  if (!workspaceId) return <StateView kind="empty" title={labels.workspaceRequired} />;
  return (
    <SearchScreen key={workspaceId} workspaceId={workspaceId} labels={labels} onSelect={onSelect} />
  );
}
