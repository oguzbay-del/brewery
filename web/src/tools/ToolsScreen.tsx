import { useState } from 'react';
import { useWorkspace } from '../workspace/useWorkspace';
import { runTool } from './api';
import { GROUP_ORDER, TOOLS } from './definitions';
import type { GroupId, ToolDef } from './definitions';
import { ToolForm } from './ToolForm';
import type { ToolField } from './ToolForm';
import { getMessages } from './text';
import type { Messages } from './text';
import './tools.css';
import { Heading } from '../kit/Elements/Elements';
import { Tabs } from '../kit/Tabs/Tabs';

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

  const header = (
    <header className="tools-screen__header">
      <Heading level={1} id="tools-heading">
        {text.title}
      </Heading>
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

  return (
    <section className="tools-screen" aria-labelledby="tools-heading">
      {header}

      <Tabs
        label={text.tabsLabel}
        selectedKey={activeGroup}
        onSelectionChange={(id) => setActiveGroup(id as GroupId)}
        tabs={GROUP_ORDER.map((group) => ({
          id: group,
          label: text.groups[group],
          content: (
            <div className="tools-panel">
              {TOOLS.filter((tool) => tool.group === group).map((tool) => (
                <section
                  key={tool.id}
                  className="tools-card"
                  aria-labelledby={`tools-title-${tool.id}`}
                >
                  <Heading level={3} id={`tools-title-${tool.id}`}>
                    {text.tools[tool.id]}
                  </Heading>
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
          ),
        }))}
      />
    </section>
  );
}
