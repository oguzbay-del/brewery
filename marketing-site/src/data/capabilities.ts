/**
 * Capability page copy for the brewing-and-fermentation category (WP-14b).
 *
 * One entry exists for each capability page below a feature in this category.
 * Each entry expands text that already exists in the parent feature section
 * list. It adds no new claim, number, date, price or integration.
 *
 * Page id format: `<feature slug>/<section slug>`. The TR file uses the same
 * ids, feature slugs and section slugs.
 */

export interface CapabilityItem {
  /** Short label for one detail row. */
  title: string;
  /** One or two sentences. This line expands one item of the parent section. */
  body: string;
}

export interface CapabilityContent {
  /** Page id: `<feature>/<section>`. Same value in the TR file. */
  id: string;
  /** Parent feature slug. */
  feature: string;
  /** Parent section slug. */
  section: string;
  /** Category slug. */
  category: string;
  /** Lead paragraph. One or two sentences. */
  summary: string;
  /** Icon name in `public/icons/`. */
  icon: string;
  /** Optional product screen key from `src/data/productScreens.ts`. */
  screen?: string | undefined;
  /** Optional diagram path in `public/images/diagrams/`. */
  diagram?: string | undefined;
  /** Detail rows. Each row expands one line of the parent section. */
  items: CapabilityItem[];
  /** How the brewery workspace differs, where it does. */
  business?: string | undefined;
  /** How the home workspace differs, where it does. */
  home?: string | undefined;
}

export const capabilityCategory = 'brewing-and-fermentation';

export const brewingAndFermentationCapabilities: CapabilityContent[] = [
  {
    id: 'brew-day/brew-day-record',
    feature: 'brew-day',
    section: 'brew-day-record',
    category: capabilityCategory,
    icon: 'timer',
    summary:
      'The brew day record follows one batch from the first measurement to the last, in the order the work is done. You enter what you measured, and GRISTORA keeps each value next to the target that was planned before the day started.',
    items: [
      {
        title: 'Opens from the recipe version',
        body:
          'The record starts from the recipe version in use and from the planned batch size. Planned targets are fixed at the start, so a reading entered later does not change what the plan was.',
      },
      {
        title: 'Entries in the order of the day',
        body:
          'Water, mash, boil, hop additions and transfer each have their own step. A step keeps the time it was saved, so the record reads in the order the day happened.',
      },
      {
        title: 'Measured next to planned',
        body:
          'A measured value is stored with the target it belongs to. Both values show on the same row and not in a separate report.',
      },
      {
        title: 'One record for the whole batch',
        body:
          'Brew day is the first part of the batch record and not a separate sheet. Later fermentation and packaging entries join the same record.',
      },
    ],
    business:
      'In a brewery workspace the record is linked to the vessel and to the person who saved it. Other team members can read the record while the day is still open.',
    home:
      'In a home workspace the record is short by design. You enter the values you measured and skip the rest.',
  },
  {
    id: 'brew-day/batch-timeline',
    feature: 'brew-day',
    section: 'batch-timeline',
    category: capabilityCategory,
    icon: 'calendar-days',
    diagram: '/images/diagrams/business-batch-timeline.svg',
    summary:
      'The batch timeline shows what happened and when, on one vertical line. A step appears because a record was saved, not because the same work was written down a second time.',
    items: [
      {
        title: 'Steps come from records',
        body:
          'A step is added to the timeline when the matching record is saved. Nothing on the line is typed by hand, so the line cannot disagree with the record.',
      },
      {
        title: 'Planned and done are kept apart',
        body:
          'A planned step stays marked as planned until the record exists. You can see what is still open for the batch without reading every entry.',
      },
      {
        title: 'Time order is kept',
        body:
          'Each entry keeps the time it was saved. The order on the line is the order of the work, and nothing on the line is moved later.',
      },
      {
        title: 'The line continues after packaging',
        body:
          'The same batch record keeps the full line. It stays readable when you return to the batch weeks later, and an older entry keeps the place it had on the day.',
      },
    ],
    business:
      'Team members with the right role can add a record to the same batch timeline, so the line is one history for the whole team.',
    home:
      'The home timeline shows one batch at a time and only the steps you recorded.',
  },
  {
    id: 'brew-day/target-vs-actual',
    feature: 'brew-day',
    section: 'target-vs-actual',
    category: capabilityCategory,
    icon: 'arrow-left-right',
    diagram: '/images/diagrams/target-vs-actual-example.svg',
    summary:
      'A target is set before the batch starts and a measured value is entered after the reading. GRISTORA keeps both values and shows the difference between them as part of the batch record.',
    items: [
      {
        title: 'Targets come from the recipe',
        body:
          'Planned gravity, volume and hop amounts are read from the recipe version the batch was started with. They do not move when a measured value is added.',
      },
      {
        title: 'Measured values are entered once',
        body:
          'A measured value is typed one time. The same value then shows wherever the batch is shown, so the record and the report cannot disagree. You do not type the same reading again for the report.',
      },
      {
        title: 'The difference is shown, not scored',
        body:
          'GRISTORA shows the gap between the target and the measured value. It does not grade the batch, it does not hide the gap, and you decide what the numbers mean for the batch.',
      },
      {
        title: 'The calculation stays visible',
        body:
          'Where a value is calculated, the method and the inputs stay next to the result. You can open the step and check it. The calculation can be read again later from the same batch record.',
      },
    ],
    business:
      'In a brewery workspace the comparison sits inside the batch record that the team reads after the day.',
    home:
      'In a home workspace the comparison is shown for the batch in front of you.',
  },
  {
    id: 'fermentation/fermentation-profile',
    feature: 'fermentation',
    section: 'fermentation-profile',
    category: capabilityCategory,
    icon: 'activity',
    diagram: '/images/diagrams/fermentation-profile-example.svg',
    summary:
      'A fermentation profile holds the plan for temperature and time for one batch. Readings taken during fermentation are shown against that plan, so you can see where the batch is at any point.',
    items: [
      {
        title: 'One profile for one batch',
        body:
          'The profile belongs to the batch record. It is not a global setting that changes every batch in the workspace, so a second batch keeps its own profile.',
      },
      {
        title: 'Readings sit against the plan',
        body:
          'A temperature reading from the fermenter is shown at the point on the profile where it was taken. The plan stays visible behind it.',
      },
      {
        title: 'Change history is kept',
        body:
          'If the plan is changed during fermentation, the earlier version stays in the record with the time of the change. You can see which version was active at any point.',
      },
      {
        title: 'The profile is a record, not a control panel',
        body:
          'The profile holds what was planned and what was measured. It does not switch equipment on or off. It is a record of the plan and the readings.',
      },
    ],
    business:
      'In a brewery workspace the profile is linked to the vessel that holds the batch, so the plan and the vessel read together.',
    home:
      'In a home workspace the profile opens with the batch record and is quick to check on a phone.',
  },
  {
    id: 'fermentation/observations',
    feature: 'fermentation',
    section: 'observations',
    category: capabilityCategory,
    icon: 'bar-chart-3',
    diagram: '/images/diagrams/fermentation-observation-timeline.svg',
    summary:
      'Fermentation observations are the readings you take while the batch ferments: gravity, temperature, appearance and taste. Each observation is stored with the time it was taken and the source it came from.',
    items: [
      {
        title: 'Time and source are part of the reading',
        body:
          'An observation is not a bare number. It keeps the time it was taken and the source it came from. The time and source stay with the value in the batch record.',
      },
      {
        title: 'Manual and device readings are marked',
        body:
          'A reading that was typed and a reading that came from a device carry different sources, so the difference is clear in the list.',
      },
      {
        title: 'Notes stay with the reading',
        body:
          'A short note can sit next to an observation. It stays with the reading when the batch is opened again. The note is part of the same list entry.',
      },
      {
        title: 'The list reads in time order',
        body:
          'Observations are listed in the order they were taken. A new reading never hides the older ones, and two readings taken close together still show their own times.',
      },
    ],
    business:
      'In a brewery workspace observations from more than one person collect on the same batch list with their own times.',
    home:
      'In a home workspace observations are a short list that you can add to from the batch screen.',
  },
  {
    id: 'fermentation/batch-tracking',
    feature: 'fermentation',
    section: 'batch-tracking',
    category: capabilityCategory,
    icon: 'workflow',
    summary:
      'Batch tracking follows one batch from brew day to packaging on a single record. The current step comes from the last saved record, so the status is not typed a second time.',
    items: [
      {
        title: 'One record across all steps',
        body:
          'Brew day, fermentation, transfer and packaging write to the same batch record. No step starts a new sheet, so a note from brew day is still there at packaging.',
      },
      {
        title: 'Status comes from the record',
        body:
          'The step a batch is at follows from the last record that was saved. There is no separate status field to keep in sync.',
      },
      {
        title: 'Open steps are visible',
        body:
          'A step with no record yet stays visible as open, so you can see what the batch still needs. The list of open steps gets shorter as records are saved.',
      },
      {
        title: 'Batches are found by name',
        body:
          'A batch opens by its name or its number, and the full record opens from there. Each batch keeps one name, so the same batch is found under the same name at every step.',
      },
    ],
    business:
      'In a brewery workspace a batch can be filtered by the vessel it is in, so the list matches what is on the floor.',
    home:
      'In a home workspace the batch list is short enough to read from the top.',
  },
  {
    id: 'equipment/equipment-records',
    feature: 'equipment',
    section: 'equipment-records',
    category: capabilityCategory,
    icon: 'boxes',
    summary:
      'A vessel, a fermenter or an instrument can have its own record. The record holds what the item is, where it is used and which batches it has been used for.',
    items: [
      {
        title: 'One record per item',
        body:
          'Each item gets its own record. The record is not copied into every batch that uses the item.',
      },
      {
        title: 'Batches link to the item',
        body:
          'When a batch uses the item, the batch record points at it. The item then shows the batches it was used for, and each batch opens the item from the same link.',
      },
      {
        title: 'Notes stay with the item',
        body:
          'Remarks you add stay on the item record and are visible from the batches that use it. The note is not copied into each batch, so one place holds the text.',
      },
      {
        title: 'Items stay readable after use',
        body:
          'An item that is no longer in use keeps its record, so older batches still read correctly. Its name stays in the record, so an older batch still shows where the work was done.',
      },
    ],
    business:
      'In a brewery workspace the item list is shared by the team, so the vessel on the floor and the vessel in the record are the same entry.',
    home:
      'In a home workspace the item list holds the few vessels and instruments you use.',
  },
  {
    id: 'equipment/calibration-record',
    feature: 'equipment',
    section: 'calibration-record',
    category: capabilityCategory,
    icon: 'gauge',
    diagram: '/images/diagrams/calibration-record-model.svg',
    summary:
      'Calibration is stored as its own record and linked to the instrument it belongs to. A reading keeps the calibration that was in use when the reading was taken, so the value and the calibration behind it read together.',
    items: [
      {
        title: 'Calibration is a dated record',
        body:
          'Each calibration entry is saved with the time it was recorded and the instrument it belongs to.',
      },
      {
        title: 'The instrument keeps the history',
        body:
          'Calibration entries collect on the instrument record, so the history is in one place. Older entries stay readable, so you can see what was in use before the current calibration.',
      },
      {
        title: 'Readings point at the calibration',
        body:
          'A reading taken after a calibration refers to that calibration entry. You can see which entry was in use, and the link stays with the reading in the batch record.',
      },
      {
        title: 'The last calibration is visible',
        body:
          'The instrument record shows when a calibration was last saved, next to the readings that follow it. This makes the current calibration easy to find.',
      },
    ],
    business:
      'In a brewery workspace the instrument record is shared by the team, so a calibration saved by one person is visible to the next.',
    home:
      'In a home workspace a calibration entry takes a few moments to add and stays with the instrument.',
  },
  {
    id: 'equipment/measurement-source',
    feature: 'equipment',
    section: 'measurement-source',
    category: capabilityCategory,
    icon: 'radio',
    diagram: '/images/diagrams/measurement-source-context.svg',
    summary:
      'A measured value is easier to trust when you know where it came from. GRISTORA stores the source of a reading together with the value and the time it was taken.',
    items: [
      {
        title: 'The source is stored with the value',
        body:
          'A reading carries its source, its time and its value. The three stay together in the same place, so a value never appears without its time and source.',
      },
      {
        title: 'Manual entry is a source',
        body:
          'A value typed by a person is stored as a manual entry and is not hidden behind a device label. A typed value keeps the person who entered it, so the source is not guessed later.',
      },
      {
        title: 'The source shows in the record',
        body:
          'The source is visible on the batch record and is kept when the batch is opened again. You can tell from the record how the value got there. The source is not lost when the record is read later.',
      },
      {
        title: 'Sources can be read together',
        body:
          'Readings from different sources can be read next to each other for the same batch. Two readings taken at the same time from different sources can be compared in place.',
      },
    ],
    business:
      'In a brewery workspace the source of a reading tells the team which instrument or device produced it.',
    home:
      'In a home workspace the source shows which instrument, or which person, gave the reading.',
  },
  {
    id: 'connected-devices/device-connections',
    feature: 'connected-devices',
    section: 'device-connections',
    category: capabilityCategory,
    icon: 'wifi',
    summary:
      'A connected device can add readings to a batch record without typing. The device stays visible as the source of each reading it sends.',
    items: [
      {
        title: 'One entry per device',
        body:
          'Each device has its own entry and keeps the readings that came from it. The entry lists the readings the device sent, with the time each one was added.',
      },
      {
        title: 'Readings keep the device as source',
        body:
          'A reading that arrives from a device is stored with that device as its source. The device stays the source when the batch is opened again.',
      },
      {
        title: 'Manual entry stays available',
        body:
          'A reading can still be typed when no device is connected. Both sources are shown in the same list, and a batch with no connected device still keeps one full record. The batch record does not depend on a device.',
      },
      {
        title: 'The device entry is the first place to look',
        body:
          'When a reading is expected and is not in the list, the device entry shows what the batch received from it. The device entry and the batch record point at each other, so the reading is found from either side.',
      },
    ],
    business:
      'In a brewery workspace one device entry can serve the batches that use that device, and the team sees the same status.',
    home:
      'In a home workspace a device entry is optional. The batch record works with typed values alone.',
  },
  {
    id: 'connected-devices/reading-import',
    feature: 'connected-devices',
    section: 'reading-import',
    category: capabilityCategory,
    icon: 'arrow-left-right',
    summary:
      'Readings recorded outside GRISTORA can be added to a batch record. Imported values sit next to manual and device readings with their time and their source.',
    items: [
      {
        title: 'Imported values keep their time',
        body:
          'A reading taken outside GRISTORA keeps the time it was taken and not the time it was added. A value added later for a reading taken earlier is shown at the time it was taken.',
      },
      {
        title: 'Imported values show their source',
        body:
          'An imported reading is marked as imported, so the source is clear next to a manual entry. The imported mark stays on the reading when the batch is opened again.',
      },
      {
        title: 'One list for all readings',
        body:
          'Manual, device and imported readings are shown in the same list in time order. One list keeps the order of the day, whichever source gave the reading. The list does not separate readings by source.',
      },
      {
        title: 'Nothing is overwritten',
        body:
          'An import adds readings. It does not replace a value that is already in the batch record, so an existing value stays as it was and the added reading sits next to it. Both values remain in the record.',
      },
    ],
    business:
      'In a brewery workspace imported readings join the shared batch record, so the team reads one list.',
    home:
      'In a home workspace imported readings are optional and use the same batch list.',
  },
];

/** Look up one capability page by its id. */
export function getCapabilityById(
  id: string,
): CapabilityContent | undefined {
  return brewingAndFermentationCapabilities.find(
    (capability) => capability.id === id,
  );
}

/** List the capability pages that belong to one feature. */
export function getCapabilitiesForFeature(
  feature: string,
): CapabilityContent[] {
  return brewingAndFermentationCapabilities.filter(
    (capability) => capability.feature === feature,
  );
}
