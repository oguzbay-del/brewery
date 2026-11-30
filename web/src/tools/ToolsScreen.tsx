import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useWorkspace } from '../workspace/useWorkspace';
import {
  alcohol,
  carbonation,
  dilution,
  gravityConvert,
  hydrometerCorrect,
  refractometerFermenting,
  refractometerUnfermented,
} from './api';
import type { ToolResult } from './api';
import { ToolForm } from './ToolForm';
import type { ToolField } from './ToolForm';
import { getMessages } from './text';
import type { Messages } from './text';
import './tools.css';

type GroupId = 'refractometer' | 'carbonation' | 'dilution' | 'converter';

type ToolId =
  | 'refractometer-unfermented'
  | 'refractometer-fermenting'
  | 'carbonation'
  | 'dilution'
  | 'gravity-convert'
  | 'hydrometer-correct'
  | 'alcohol';

type ToolConfig = {
  id: ToolId;
  group: GroupId;
  fields: ToolField[];
  submit: (workspaceId: string, values: Record<string, number | string>) => Promise<ToolResult>;
};

const GROUP_ORDER: GroupId[] = ['refractometer', 'carbonation', 'dilution', 'converter'];

// The browser never converts or calculates values. Inputs are sent in SI units
// and the server is the only place where calculations run.
function toNumber(values: Record<string, number | string>, name: string): number {
  const value = values[name];
  return typeof value === 'number' ? value : Number(value);
}

function toText(values: Record<string, number | string>, name: string): string {
  return String(values[name] ?? '');
}

function gravityOptions(text: Messages): ToolField['options'] {
  return [
    { value: 'sg', label: text.units.gravity },
    { value: 'plato', label: text.units.plato },
    { value: 'brix', label: text.units.brix },
  ];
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

  const toolDefinitions: ToolConfig[] = [
    {
      id: 'refractometer-unfermented',
      group: 'refractometer',
      fields: [
        {
          kind: 'number',
          name: 'brix',
          label: text.fields.brix,
          unit: text.units.brix,
          step: '0.1',
        },
      ],
      submit: (id, values) => refractometerUnfermented(id, { brix: toNumber(values, 'brix') }),
    },
    {
      id: 'refractometer-fermenting',
      group: 'refractometer',
      fields: [
        {
          kind: 'number',
          name: 'brix',
          label: text.fields.brix,
          unit: text.units.brix,
          step: '0.1',
        },
        {
          kind: 'number',
          name: 'original_gravity',
          label: text.fields.original_gravity,
          unit: text.units.gravity,
          step: '0.001',
        },
      ],
      submit: (id, values) =>
        refractometerFermenting(id, {
          brix: toNumber(values, 'brix'),
          original_gravity: toNumber(values, 'original_gravity'),
        }),
    },
    {
      id: 'carbonation',
      group: 'carbonation',
      fields: [
        {
          kind: 'number',
          name: 'temperature_c',
          label: text.fields.temperature_c,
          unit: text.units.celsius,
          step: '0.1',
        },
        {
          kind: 'number',
          name: 'pressure_kpa',
          label: text.fields.pressure_kpa,
          unit: text.units.kilopascal,
          step: '1',
        },
      ],
      submit: (id, values) =>
        carbonation(id, {
          temperature_c: toNumber(values, 'temperature_c'),
          pressure_kpa: toNumber(values, 'pressure_kpa'),
        }),
    },
    {
      id: 'dilution',
      group: 'dilution',
      fields: [
        {
          kind: 'number',
          name: 'current_gravity',
          label: text.fields.current_gravity,
          unit: text.units.gravity,
          step: '0.001',
        },
        {
          kind: 'number',
          name: 'current_volume_l',
          label: text.fields.current_volume_l,
          unit: text.units.liter,
          step: '0.1',
        },
        {
          kind: 'number',
          name: 'target_gravity',
          label: text.fields.target_gravity,
          unit: text.units.gravity,
          step: '0.001',
        },
      ],
      submit: (id, values) =>
        dilution(id, {
          current_gravity: toNumber(values, 'current_gravity'),
          current_volume_l: toNumber(values, 'current_volume_l'),
          target_gravity: toNumber(values, 'target_gravity'),
        }),
    },
    {
      id: 'gravity-convert',
      group: 'converter',
      fields: [
        {
          kind: 'number',
          name: 'value',
          label: text.fields.value,
          step: '0.001',
        },
        {
          kind: 'select',
          name: 'from',
          label: text.fields.from,
          options: gravityOptions(text),
        },
        {
          kind: 'select',
          name: 'to',
          label: text.fields.to,
          options: gravityOptions(text),
        },
      ],
      submit: (id, values) =>
        gravityConvert(id, {
          value: toNumber(values, 'value'),
          from: toText(values, 'from'),
          to: toText(values, 'to'),
        }),
    },
    {
      id: 'hydrometer-correct',
      group: 'converter',
      fields: [
        {
          kind: 'number',
          name: 'reading',
          label: text.fields.reading,
          unit: text.units.gravity,
          step: '0.001',
        },
        {
          kind: 'number',
          name: 'temperature_c',
          label: text.fields.temperature_c,
          unit: text.units.celsius,
          step: '0.1',
        },
        {
          kind: 'number',
          name: 'calibration_temperature_c',
          label: text.fields.calibration_temperature_c,
          unit: text.units.celsius,
          step: '0.1',
        },
      ],
      submit: (id, values) =>
        hydrometerCorrect(id, {
          reading: toNumber(values, 'reading'),
          temperature_c: toNumber(values, 'temperature_c'),
          calibration_temperature_c: toNumber(values, 'calibration_temperature_c'),
        }),
    },
    {
      id: 'alcohol',
      group: 'converter',
      fields: [
        {
          kind: 'number',
          name: 'original_gravity',
          label: text.fields.original_gravity,
          unit: text.units.gravity,
          step: '0.001',
        },
        {
          kind: 'number',
          name: 'final_gravity',
          label: text.fields.final_gravity,
          unit: text.units.gravity,
          step: '0.001',
        },
      ],
      submit: (id, values) =>
        alcohol(id, {
          original_gravity: toNumber(values, 'original_gravity'),
          final_gravity: toNumber(values, 'final_gravity'),
        }),
    },
  ];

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

  const visibleTools = toolDefinitions.filter((tool) => tool.group === activeGroup);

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
              fields={tool.fields}
              text={text}
              onSubmit={(values) => tool.submit(workspaceId, values)}
            />
          </section>
        ))}
      </div>
    </section>
  );
}
