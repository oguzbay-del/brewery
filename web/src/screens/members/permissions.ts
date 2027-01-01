/** The permission codes of the server by settings group, in the order of the role form. */
export const PERMISSION_GROUPS: readonly [group: string, codes: readonly string[]][] = [
  ['recipe', ['recipe.view', 'recipe.edit', 'recipe.approve']],
  ['batch', ['batch.plan', 'batch.record', 'batch.correct_closed']],
  ['quality', ['quality.record', 'release.approve']],
  [
    'stock',
    ['stock.move', 'field.view', 'container.status', 'container.manage', 'warehouse.manage'],
  ],
  ['cost', ['cost.view']],
  [
    'purchasing',
    ['purchasing.view', 'purchasing.request', 'purchasing.manage', 'purchasing.approve'],
  ],
  ['sales', ['sales.view', 'sales.manage', 'sales.approve', 'delivery.perform']],
  ['packaging', ['packaging.view', 'packaging.manage']],
  ['planning', ['planning.view', 'planning.manage']],
  ['service', ['service.view', 'service.manage']],
  [
    'complaints',
    ['complaints.view', 'complaints.create', 'complaints.manage', 'complaints.return'],
  ],
  ['checklists', ['checklists.view', 'checklists.manage']],
  ['accounting', ['accounting.export']],
  [
    'settings',
    [
      'reports.export',
      'settings.equipment',
      'users.manage',
      'workspace.manage',
      'billing.manage',
      'support.grant',
      'devices.manage',
    ],
  ],
];
