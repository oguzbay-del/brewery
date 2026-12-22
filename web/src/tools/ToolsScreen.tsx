import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useWorkspace } from '../workspace/useWorkspace';
import { runTool } from './api';
import { GROUP_ORDER, TOOLS } from './definitions';
import type { GroupId, ToolDef } from './definitions';
import { ToolForm } from './ToolForm';
import type { ToolField } from './ToolForm';
import { getMessages } from './text';
import type { Messages } from './text';
import './tools.css';

// The browser never converts or calculates values. Inputs are sent in SI units
// and the server is the only place where calculations run.
function formFields(tool: ToolDef, text: Messages): ToolField[] {
  return tool.fields.map((field) => ({
    kind: field.kind,
    name: field.name,
    label: text.fields[field.name] ?? field.name,
    unit: field.unit ? text.units[field.unit] : undefined,
    step: field.step,
    optional: field.optional,
    options: field.options?.map((value) => ({
      value,
      label: text.options[field.name]?.[value] ?? value,
    })),
  }));
}

export function ToolsScreen() {
  const text = getMessages();
  const [activeGroup, setActiveGroup] = useState<GroupId>('refractometer');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const workspaceContext = useWorkspace() as unknown as {
    workspaceId?: string | null;
    id?: string | null;
    workspace?: { id?: string | null } | null;
    loading?: boolean;
    isLoading?: boolean;
    status?: string;
  };

  const workspaceId =
    workspaceContext.workspaceId ?? workspaceContext.id ?? workspaceContext.workspace?.id ?? null;
  const isLoading = workspaceContext.loading === true || workspaceContext.isLoading === true;

  function selectTab(index: number) {
    const group = GROUP_ORDER[index];
    if (!group) {
      return;
    }

    setActiveGroup(group);
    tabRefs.current[index]?.focus();
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number;

    switch (event.key) {
      case 'ArrowRight':
        nextIndex = (index + 1) % GROUP_ORDER.length;
        break;
      case 'ArrowLeft':
        nextIndex = (index - 1 + GROUP_ORDER.length) % GROUP_ORDER.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = GROUP_ORDER.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    selectTab(nextIndex);
  }

  const header = (
    <header className="tools-screen__header">
      <h1 id="tools-heading">{text.title}</h1>
      <p className="tools-screen__subtitle">{text.subtitle}</p>
    </header>
  );

  if (isLoading) {
    return (
      <section className="tools-screen" aria-labelledby="tools-heading">
        {header}
        <p className="tools-status" role="status">
          {text.loading}
        </p>
      </section>
    );
  }

  if (workspaceContext.status === 'error') {
    return (
      <section className="tools-screen" aria-labelledby="tools-heading">
        {header}
        <p className="tools-status" role="alert">
          {text.error}
        </p>
      </section>
    );
  }

  if (!workspaceId) {
    return (
      <section className="tools-screen" aria-labelledby="tools-heading">
        {header}
        <p className="tools-status" role="status">
          {text.noWorkspace}
        </p>
      </section>
    );
  }

  const visibleTools = TOOLS.filter((tool) => tool.group === activeGroup);

  return (
    <section className="tools-screen" aria-labelledby="tools-heading">
      {header}

      <div className="tools-tabs" role="tablist" aria-label={text.tabsLabel}>
        {GROUP_ORDER.map((group, index) => {
          const selected = group === activeGroup;

          return (
            <button
              key={group}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`tools-tab-${group}`}
              aria-selected={selected}
              aria-controls={`tools-panel-${group}`}
              tabIndex={selected ? 0 : -1}
              className={selected ? 'tools-tab tools-tab--active' : 'tools-tab'}
              onClick={() => setActiveGroup(group)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              {text.groups[group]}
            </button>
          );
        })}
      </div>

      <div
        className="tools-panel"
        role="tabpanel"
        id={`tools-panel-${activeGroup}`}
        aria-labelledby={`tools-tab-${activeGroup}`}
      >
        {visibleTools.map((tool) => (
          <section key={tool.id} className="tools-card" aria-labelledby={`tools-title-${tool.id}`}>
            <h3 id={`tools-title-${tool.id}`}>{text.tools[tool.id]}</h3>
            <ToolForm
              fields={formFields(tool, text)}
              text={text}
              resultKeys={tool.resultKeys}
              resultLabel={(key) => text.results[key]}
              warningLabel={(code) => text.warnings[code]}
              onSubmit={(values) =>
                runTool(workspaceId, tool.endpoint, { ...values, ...tool.fixed })
              }
            />
          </section>
        ))}
      </div>
    </section>
  );
}
