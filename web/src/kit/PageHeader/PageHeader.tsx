import type { ReactNode } from 'react';
import './PageHeader.css';

export interface PageHeaderProps {
  title: ReactNode;
  headingId?: string;
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  description?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, headingId, level = 1, description, actions }: PageHeaderProps) {
  const Heading = `h${level}` as const;

  return (
    <header className="kit-page-header">
      <div className="kit-page-header-copy">
        <Heading id={headingId} className="kit-page-header-title">
          {title}
        </Heading>
        {description != null && <div className="kit-page-header-description">{description}</div>}
      </div>
      {actions != null && <div className="kit-page-header-actions">{actions}</div>}
    </header>
  );
}
