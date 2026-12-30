export type FeatureAudience = "Breweries" | "Homebrewers";
export type FeatureModule = "core" | "devices" | "stock" | "production" | "quality" | "cost-reports" | "tax-compliance" | "team" | "connections";
export type FeatureStage =
  | "Homebrew MVP"
  | "Homebrew second release"
  | "Business core"
  | "Business second release"
  | "Later"
  | "Under consideration";

/** One expanded item of a capability group, in the same order as `items`. */
export type FeatureSectionDetail = {
  /** Short bold title of the row. */
  title: string;
  /** One or two sentences that expand the item in the same position. */
  text: string;
};

export type FeatureSection = {
  heading: string;
  intro: string;
  items: string[];
  /**
   * Lead of the capability page: one or two sentences. DS v2 plan, section 4.3.
   *
   * A group that carries a summary must carry one in every group of the feature.
   * `assertCapabilityContent()` checks that rule, so a half written capability set fails
   * the build instead of publishing a thin page.
   */
  summary?: string | undefined;
  /**
   * Expanded rows for the capability page, in the order of `items`. The length must match
   * `items`, so a reader sees the same list in both languages on one URL.
   */
  details?: readonly FeatureSectionDetail[] | undefined;
};

export type FeatureBase = {
  slug: string;
  title: string;
  eyebrow: string;
  summary: string;
  audiences: FeatureAudience[];
  stages: FeatureStage[];
  modules: FeatureModule[];
  sections: FeatureSection[];
  note?: string;
};

/** One of the 3–4 main capabilities shown on a feature detail page. */
export type FeatureCapability = {
  title: string;
  text: string;
};

/**
 * The short story a feature detail page tells before the full scope list:
 * a producer question, 3–4 main capabilities, the Business/Home difference
 * and the feature to read next. The full `sections` list stays unchanged.
 */
/**
 * Extra blocks of the "Connect your AI agent" page: an example conversation,
 * the limits, the connection steps and the brewery controls.
 */
export type FeatureAgentBlocks = {
  example: {
    question: string;
    reading: string;
    columns: string[];
    rows: string[][];
    answer: string[];
  };
  cannot: { title: string; text: string }[];
  steps: { title: string; text: string }[];
  controls: { title: string; text: string }[];
};

export type FeatureStory = {
  agent?: FeatureAgentBlocks;
  question: string;
  capabilities: FeatureCapability[];
  modes: { business: string; home: string };
  next: string;
};

export type FeaturePage = FeatureBase & FeatureStory;

const featureBase: FeatureBase[] = [
  {
    slug: "recipe-design",
    modules: ["core"],
    title: "Recipe design & management",
    eyebrow: "RECIPES",
    summary: "From a guided first recipe to a deeply configurable professional formulation, GRISTORA keeps recipes understandable from version to version.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "Start the way that suits you", intro: "Four entry points lead into one consistent recipe workflow.", items: ["Start from a blank recipe with style- and target-led ingredient suggestions", "Use style-based starter templates and adapt them to your equipment and batch size", "Copy an existing recipe or create a deliberate new version", "Potential import paths for BeerXML, BeerJSON, BeerSmith .bsmx, Brewfather and Brewer's Friend may be evaluated with format-specific validation and ingredient, equipment, style and unit mapping before compatibility is claimed"] },
      { heading: "A recipe editor built for iteration", intro: "The editor is designed to make changes and their consequences visible.", items: ["Edit fermentables, hops, yeast, miscellaneous ingredients, mash, boil and fermentation details", "Adjust grain percentages and target OG, IBU or colour while keeping selected values in balance", "Convert all-grain recipes to extract and back; substitute ingredients and round quantities", "Scale by batch volume, brewhouse efficiency or equipment while recalculating losses", "Review recipe checks, warnings and one-step correction suggestions"] },
      { heading: "Styles, versions and collaboration", intro: "Keep the reference and history behind a recipe clear.", items: ["BJCP 2021, BJCP mead/cider and Brewers Association style guides, with custom guide support", "Compare style ranges and map a recipe between guides", "Compare two recipes or versions side by side", "Keep immutable published versions; business recipes move through draft, review and approval", "Lock a recipe against accidental edits and preserve the version used by each batch"] },
      { heading: "Recipe library and supported brew types", intro: "Keep a growing recipe collection organised and useful.", items: ["Organise recipes and batches with search, filters, folders and labels", "Pin favourites and choose which columns appear in recipe lists", "Support beer, mead, cider and seltzer recipes, including all-grain, extract, partial mash and BIAB approaches", "Keep recipe notes, colour choices, images and custom fields", "Archive and restore recipe history without silently overwriting published versions"] }
    ]
  },
  {
    slug: "brewing-calculations",
    modules: ["core"],
    title: "Brewing calculations",
    eyebrow: "THE CALCULATION ENGINE",
    summary: "A shared, server-side calculation engine serves the web and Apple apps, with clear inputs, consistent units and an explanation behind every result.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core", "Business second release", "Under consideration"],
    sections: [
      { heading: "Core recipe calculations", intro: "A broad calculation set supports formulation and review.", items: ["Original and final gravity (OG / FG), apparent attenuation and alcohol by volume (ABV)", "Bitterness (IBU), including Tinseth as the default, late additions, whirlpool and hop-stand behaviour", "Colour estimates with selectable calculation approach", "Mash-temperature and yeast-tolerance adjustments to fermentation estimates", "Batch, kettle, trub and volume-chain calculations"] },
      { heading: "Advanced brewing models", intro: "The engine includes specialist methods and configurable assumptions.", items: ["Hop-ageing and alpha-acid adjustments using supplied inputs", "Starter growth and pitching calculations", "Carbonation and priming for bottles and kegs, including keg headspace and pressure limits", "Mead and wine fermentation calculations, with corrected YAN handling", "Extract, partial-boil, dilution and no-chill calculation tools"] },
      { heading: "Explainable results", intro: "Technical transparency is a product principle.", items: ["A “How it was calculated” view for key results", "Calculation engine version stored with each saved result", "Consistent SI-based internal values with regional display and unit conversion", "Reference test vectors and golden-recipe validation for every engine release"] },
      { heading: "Specialist methods", intro: "Additional methods sit apart from the core calculation set.", items: ["No-chill IBU, hop-oil ratios, BU:GU and alternative IBU and colour methods", "Fruit additions, pH temperature correction and total-acidity adjustment for cider and wine", "Sour and mixed fermentation targets and barrel-ageing calculations", "Keg line-balance tools for hose diameter, length and serving pressure", "Method selection and advanced defaults in calculation settings"] }
    ],
  },
  {
    slug: "water-mash-yeast",
    modules: ["core"],
    title: "Water, mash & yeast",
    eyebrow: "PROCESS DESIGN",
    summary: "Plan water chemistry, mash steps and yeast preparation as connected parts of the recipe rather than isolated calculators.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Under consideration"],
    sections: [
      { heading: "Water profiles", intro: "Build a water profile from source water and a target style or recipe.", items: ["Save source-water and target-water profiles", "Enter a laboratory water report and manage ion concentrations", "Calculate salt additions and acid adjustments", "Review ion balance, hardness and regional hardness units", "Compare water profiles and retain the report used for a recipe"] },
      { heading: "Mash planning", intro: "The mash plan connects ingredient choices, temperatures and volumes.", items: ["Mash schedule with rests, temperatures, durations and infusion steps", "Mash pH estimation using the selected model", "Decoction calculator for mash volume and temperature steps", "Mash water, sparge water and volume calculations", "BIAB-specific equipment and absorption handling"] },
      { heading: "Yeast preparation", intro: "Keep yeast requirements and fermentation expectations visible.", items: ["Yeast selection and age details", "Starter planning, including two-stage starters", "Dry yeast pitching guidance by hectolitre in business mode", "Fermentation profiles and target conditions", "Harvest and generation tracking in the business core; advanced home mode can enable yeast management"] }
    ]
  },
  {
    slug: "brew-day",
    modules: ["core"],
    title: "Brew day & production records",
    eyebrow: "BREW DAY",
    summary: "A brew-day workspace keeps the recipe plan separate from what actually happened, while remaining usable beside wet equipment and paper records.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "A guided brew-day timeline", intro: "Move through a clear sequence on phone, tablet or web.", items: ["Full-screen step-by-step iPhone workflow and a detailed iPad/web step list", "Optional timers, start/finish controls and editable actual times", "Next-step guidance, target values and measurement entry", "Apple Live Activity, Dynamic Island and time-sensitive notifications on supported devices", "Multiple batches can run at the same time"] },
      { heading: "Plan versus actual", intro: "The batch records reality without silently changing the source recipe.", items: ["Record actual quantities, time, temperature and volume", "Add, skip, reorder or correct steps; record ingredient substitutions and additions", "Mark deviations", "Compare measured values with targets and receive contextual interpretation", "Optionally turn the actual outcome into a new recipe draft"] },
      { heading: "Paper-friendly workflow", intro: "Digital and paper workflows are designed to work together.", items: ["Printable A4 or US Letter brew sheets with planned and actual fields", "QR code connects a printed sheet to its batch", "Enter paper measurements in the same numbered sequence", "Scan brew sheets with Apple document scanning and review extracted values side by side", "Business workspaces can require scanned records and apply retention rules", "Customise brew-sheet sections and fields in Home mode", "Use quick measurement entry from reminders and supported system shortcuts"] }
    ]
  },
  {
    slug: "fermentation-monitoring",
    modules: ["core"],
    title: "Fermentation & batch tracking",
    eyebrow: "FERMENTATION",
    summary: "Follow each batch from brew day through fermentation, conditioning and packaging, using device readings or manual measurements.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "A complete batch timeline", intro: "Each brew has its own record and stage history.", items: ["Track planned, brewing, fermenting, conditioning, packaging, completed and cancelled stages", "Run multiple batches and fermenters concurrently", "Keep measurements, notes, photos and events on the batch timeline", "Compare plan and actual values in the batch summary", "Record tasting notes and use them to inform future recipe work"] },
      { heading: "Measurements and insights", intro: "Bring readings together in one view.", items: ["Gravity, temperature and pH readings from devices or manual entry", "Charts with measurement-source labels for device, manual and paper readings", "Fermentation progress highlights", "Dry-hop, cold-crash and packaging timing suggestions", "Manual-reading reminders when no sensor is connected"] },
      { heading: "Rules and alerts", intro: "Alerts respond to the process and do not create unnecessary noise.", items: ["Rules such as gravity stable for several days or temperature outside a target", "Three priority levels, quiet hours, grouped alerts and daily summaries", "One notification inbox with acknowledge, snooze, ignore and history", "Business shift routing and escalation to the next responsible person", "Quick SG and temperature entry directly from a manual-reading reminder", "Home widgets and tank-focused widgets for at-a-glance fermentation status"] },
      { heading: "Batch comparison and conditioning", intro: "Use completed batches to understand repeatability over time.", items: ["Compare batches made from the same recipe by OG, FG, efficiency and tasting score", "Track bottle and keg conditioning progress towards target carbonation in Home mode", "Turn tasting feedback into a recipe draft in Home mode"] }
    ]
  },
  {
    slug: "equipment-calibration",
    modules: ["core"],
    title: "Equipment & calibration",
    eyebrow: "EQUIPMENT",
    summary: "Equipment profiles reflect the real behaviour of a home setup or professional brewhouse, and improve through measured batch outcomes.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "Equipment profiles", intro: "Set up the equipment that shapes every calculation.", items: ["Guided equipment setup for a first profile", "Mash tun, kettle, fermenter and packaging vessel details", "Volume losses, grain absorption, evaporation, dead space and cooling shrinkage", "Multiple brewhouses and vessel profiles for business workspaces", "Equipment-specific recipe scaling and efficiency assumptions"] },
      { heading: "Vessel readiness", intro: "Professional vessel details connect equipment planning to production.", items: ["Tank capacity, pressure limit and current occupancy", "Cleaning status and last cleaning record", "Vessel availability in the production calendar", "Equipment calibration records"] }
    ]
  },
  {
    slug: "planning-scheduling",
    modules: ["core","production"],
    title: "Planning & scheduling",
    eyebrow: "PLAN THE WORK",
    summary: "Plan backwards from a target packaging date, understand the time required for each step and see how batches fit around equipment availability.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core", "Business second release"],
    sections: [
      { heading: "Calendar and backward planning", intro: "Work from the date you want the beer ready.", items: ["Plan brew day, fermentation steps, dry hop, cooling and packaging dates", "Schedule reminders from fermentation profiles", "Estimate heating and cooling time from power, volume and cooling equipment", "Use past equipment performance to improve timing estimates", "Business tank calendar with capacity and occupancy conflict warnings"] },
      { heading: "Parallel batches", intro: "Keep concurrent work visible.", items: ["See batches by stage and upcoming task", "Single “Today” list of tasks across all active batches", "Weekly tank calendar and daily tank-round printout", "Identify tank conflicts before assigning a batch", "Business tank-emptying suggestions and capacity optimisation"] },
      { heading: "Flexible views", intro: "The business production board adapts to the team.", items: ["Editable dashboard cards and ordering", "Role-specific default views", "Saved views such as active fermentations only", "Operator-focused Today view and wall-mounted display mode"] }
    ]
  },
  {
    slug: "inventory-costing",
    modules: ["stock","cost-reports"],
    title: "Inventory, ingredients & costing",
    eyebrow: "MATERIALS AND COST",
    summary: "Manage ingredients from a simple home stock list to professional lot-level traceability, with planned Home recipe costing and professional batch costs grounded in actual material values.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core", "Business second release", "Under consideration"],
    sections: [
      { heading: "Ingredient library", intro: "A shared ingredient catalogue supports recipe design and purchasing.", items: ["Malt, fermentables, hops, yeast, water and miscellaneous ingredients", "Detailed ingredient properties and custom ingredients", "Ingredient substitutions and stock-aware recipe planning", "Ingredient-specific units and regional display", "Custom malt analysis and certificate of analysis (COA) in business mode"] },
      { heading: "Stock and receiving", intro: "Stock handling scales with the workspace mode.", items: ["Home stock quantities, minimum levels and shopping list", "Business stock lots, supplier details, reservations and FIFO valuation", "Goods receiving, barcode support and stock counts", "Movement ledger for receipts, usage, transfers and adjustments", "Lot availability for production"] },
      { heading: "Recipe and batch costs", intro: "Understand material cost at the level that matters.", items: ["Planned optional recipe cost for homebrewers", "Business batch and per-litre cost using FIFO lot prices", "Bottle and serving cost based on package size", "Cost estimates based on FIFO lot prices and recorded quantities"] },
    ]
  },
  {
    slug: "production-management",
    modules: ["production"],
    title: "Brewery production management",
    eyebrow: "BUSINESS MODE",
    summary: "A production workspace for small breweries, focused on recipes, batches, tanks, people and records—not a general-purpose ERP.",
    audiences: ["Breweries"],
    stages: ["Business core", "Business second release"],
    sections: [
      { heading: "Production board and operator view", intro: "Give each role a useful view of what needs attention today.", items: ["Production board organised by batch stage and tank", "Today task list for operators", "Role-based dashboard and saved views", "Operator display for production-floor iPads", "Daily tank rounds and printable weekly tank calendar"] },
      { heading: "Tank and batch movements", intro: "Model the physical journey of beer through the brewery.", items: ["Tank detail with occupancy, status, pressure limit and cleaning status", "Transfer between vessels with volume and loss records", "Split one batch across multiple tanks", "Merge batches with calculated blend properties", "Capacity conflict checks and tank scheduling"] },
      { heading: "Production records", intro: "Keep the planned process and actual work connected.", items: ["Operator identity, step completion and actual measurements", "Deviation records and corrective decisions", "Batch traceability from ingredients through packaging, with lot-to-batch recall reports", "Multiple operators and simultaneous active batches", "Audit trail for changes to closed production records", "Warnings when a tank without a valid cleaning record is assigned", "Shift handover of open alerts and production notes"] }
    ],
    note: "GRISTORA is not an ERP. Sales, orders, distribution, keg tracking at customer sites, keg deposits, CRM and accounting are outside the product scope."
  },
  {
    slug: "quality-laboratory",
    modules: ["quality"],
    title: "Quality, laboratory & release",
    eyebrow: "QUALITY MANAGEMENT",
    summary: "Professional quality workflows are built around product specifications, lab results, tasting and a recorded release decision before packaging.",
    audiences: ["Breweries"],
    stages: ["Business core", "Business second release", "Under consideration"],
    sections: [
      { heading: "Product specifications", intro: "Define measurable target ranges for each beer.", items: ["Recipe-linked specifications for ABV, OG, FG, IBU, colour and pH", "Dissolved oxygen, turbidity, diacetyl and microbiology parameters", "Out-of-range warnings and deviation records", "Quality review linked to the batch and its recipe version"] },
      { heading: "Laboratory and sensory records", intro: "Keep analytical and tasting results with the batch.", items: ["Laboratory results for pH, dissolved oxygen, CO₂, ABV and microbiology", "Tasting notes, sensory score and descriptive attributes", "Correction records rather than silent edits to historical results", "Sensory panel and triangle-test workflows"] },
      { heading: "Release and process control", intro: "Make the decision to package explicit and traceable.", items: ["Quality hold, rejection and release decisions with reasons", "Release approval before packaging in business workflows", "HACCP checkpoints and dual sign-off"] },
    ]
  },
  {
    slug: "packaging-compliance",
    modules: ["production","tax-compliance"],
    title: "Packaging, CIP & compliance",
    eyebrow: "PACKAGING AND RECORDS",
    summary: "Packaging records, vessel cleaning and jurisdiction-aware reporting support professional production, with clear boundaries around what the system does not do.",
    audiences: ["Breweries"],
    stages: ["Business core", "Business second release"],
    sections: [
      { heading: "Packaging runs and containers", intro: "Record what was packaged, in which format and how much.", items: ["Bottle, can, keg and UK cask container types with configurable sizes", "Packaging quantities, litres, losses, packaging efficiency and lot codes", "Multiple container types within one batch", "Bottle priming, keg pressure carbonation, canning from BBT and cask conditioning guidance", "Package material and empty weight for packaging reporting"] },
      { heading: "Cleaning and cellar process", intro: "Connect cleaning records to vessel readiness.", items: ["CIP chemical, concentration, temperature, duration and verification", "Tank cleaning status and last-cleaned record", "Warnings when a tank without a valid cleaning record is assigned", "Spunding and forced carbonation planning", "Cask conditioning and finings calculations for the UK market"] },
      { heading: "Labels and regulatory reports", intro: "Support production-side reporting without pretending to replace accounting or sales systems.", items: ["Country-specific tax calculation methods and reporting templates", "US TTB, UK HMRC, Australia ATO, Germany Zoll and Türkiye reporting scope", "ABV or Plato-based tax calculations according to jurisdiction", "Label information such as ABV, lot code, allergens and nutrition where requirements are confirmed", "Deposit-return and packaging/EPR reports"] }
    ],
    note: "Sales and shipment quantities remain outside product scope; any context needed for production records would require manual entry or a separately validated import path."
  },
  {
    slug: "team-notifications",
    modules: ["core","team"],
    title: "Teams, roles & notifications",
    eyebrow: "PEOPLE AND WORKFLOWS",
    summary: "One workspace supports a solo brewer and a multi-role production team, with notifications routed to the right person and actions recorded.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "Home and business workspaces", intro: "The workspace chooses Home or Business mode without splitting the underlying recipe and batch history.", items: ["Select a mode during onboarding and change it later in workspace settings", "Home mode keeps advanced business fields out of the way", "Optional invitations to collaborate on a recipe or batch in Home mode", "Switching modes preserves recipes and history; hidden business records are not deleted"] },
      { heading: "Team, roles and shared devices", intro: "Business workspaces support role-based production work.", items: ["Invite users with time-limited invitations and assign one or more roles", "Owner, brewmaster, operator, quality, warehouse and read-only auditor roles", "Custom roles, copied roles, permission groups and optional vessel/area scope", "Person-by-permission overview and role-specific opening screens", "Shared production iPad with personal PIN, fast user switching and automatic lock"] },
      { heading: "Notifications and approvals", intro: "A single notification record stays consistent across devices.", items: ["In-app inbox, push notifications and optional daily email summary", "Three priority levels, quiet hours, grouped alerts and notification history", "Acknowledge, snooze, ignore or resolve notifications with an event record", "Business shift routing, escalation and shift handover", "Recipe approval, quality release and other role-based approval queues"] }
    ]
  },
  {
    slug: "connected-devices",
    modules: ["devices","connections"],
    title: "Connected devices & integrations",
    eyebrow: "CONNECTED BREWING",
    summary: "The planned direction considers read-only fermentation observations alongside professional sensor and industrial gateway data.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business second release", "Later", "Under consideration"],
    sections: [
      { heading: "Homebrewing devices", intro: "The planned direction considers read-only connections to selected fermentation monitors through dedicated adapters.", items: ["Potential adapter candidates include Tilt hydrometers, iSpindel and RAPT; each would require implementation and validation.", "A future webhook-based data path for bridges such as TiltBridge or Pitch may be evaluated after endpoint implementation and security review.", "The design may include renewable, device-specific keys.", "Planned device-to-batch pairing and calibration records.", "The intended workflow would show connection and reading status."] },
      { heading: "Professional sensors", intro: "The Business roadmap considers a tank-level monitoring workflow.", items: ["Planned measurement context may include gravity, pH, dissolved oxygen and pressure.", "Planned tank assignment and connection-status context.", "Potential API or CSV ingestion for professional sensors, subject to connector implementation and validation.", "Read-only industrial-gateway connectivity for protocols such as Modbus TCP, OPC UA and MQTT remains a planned direction, subject to implementation and security review.", "Sending control commands to equipment is outside scope"] },
      { heading: "Data use and reliability", intro: "The intended design aims to keep recorded measurements useful when a sensor connection is interrupted.", items: ["A device or gateway could buffer readings and forward them when connectivity returns.", "The planned records would show source labels and calibration context alongside measurements.", "Device adapters are intended to remain independent of any single manufacturer.", "Readings could inform fermentation trends and configured threshold alerts.", "The Business roadmap may include an API and production-data webhooks; Homebrew device webhooks are a separate design path. Any public endpoint remains subject to implementation, security review and release approval.", "The planned industrial-gateway direction is read-only; equipment command and control remains outside scope."] },
    ]
  },
  {
    slug: "connect-your-ai-agent",
    modules: ["connections"],
    title: "Ask your own AI about your beer",
    eyebrow: "CONNECT YOUR AI AGENT",
    summary: "You will be able to connect the assistant you already use to your recipes, batches and stock. It will read and draft, GRISTORA will calculate, and you will decide.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew second release", "Business second release"],
    sections: [
      {
        heading: "Reading and searching",
        intro: "With read permission, the assistant will work from your own records.",
        summary:
          "With read permission the assistant works from your own records. It will search and read what you allow it to reach, and read access alone changes nothing.",
        items: ["Search recipes, batches and stock", "Read recipes and their versions, and compare two versions", "Read batch records and fermentation measurements", "Read stock lots and the shopping list"],
        details: [
          { title: "Search across your records", text: "The assistant will search recipes, batches and stock. The search covers your own records inside the workspace that the connection is bound to." },
          { title: "Recipes and their versions", text: "It will read a recipe and its versions, and it will compare two versions. A published recipe version does not change, so the comparison stays factual." },
          { title: "Batch records", text: "It will read batch records and fermentation measurements, so an answer can point at the recorded values of one batch instead of a general guess." },
          { title: "Stock and the shopping list", text: "It will read stock lots and the shopping list. Stock movements stay in GRISTORA, and they are made by you or by your team." },
        ],
      },
      {
        heading: "Calculating and adding",
        intro: "The numbers will come from GRISTORA's calculation engine, not from the assistant.",
        summary:
          "The assistant drafts and adds. Every number it shows comes from the GRISTORA calculation engine, and what it adds stays a draft until you review it.",
        items: ["Ask GRISTORA to calculate or scale a recipe", "Add or edit a draft recipe", "Add a measurement to a batch", "Add or edit a shopping list line"],
        details: [
          { title: "Calculate and scale through the engine", text: "When you ask, the assistant will ask GRISTORA to calculate or scale a recipe. The calculation engine produces the numbers; the assistant does not calculate them itself." },
          { title: "Draft recipes", text: "It will add or edit a draft recipe. A draft stays a draft until you publish it, and a published recipe version does not change." },
          { title: "Measurements on a batch", text: "It will add a measurement to a batch, and you will find the value that you gave on the batch record." },
          { title: "Shopping list lines", text: "It will add or edit a shopping list line. The list stays a list: no stock movement happens through the connection." },
        ],
      },
      {
        heading: "Permissions and connection",
        intro: "You will choose what each connection can reach.",
        summary:
          "The connection is built on MCP and it is bound to one workspace. You choose the permissions, and you can remove the connection at any time.",
        items: ["Assistants that support MCP (Model Context Protocol)", "One workspace for each connection", "Separate read and write permissions", "Remove a connection at any time"],
        details: [
          { title: "Assistants that support MCP", text: "The connection is planned for assistants that support MCP (Model Context Protocol), for the second release of both Home and Business mode. It is not available today." },
          { title: "One workspace per connection", text: "Each connection will serve one workspace. Records of another workspace stay out of reach, even when the same person opens both." },
          { title: "Separate read and write permissions", text: "Read permission and write permission are separate choices. Cost data will need its own permission, and only when the role of that person may see costs." },
          { title: "Remove the connection", text: "You can remove a connection at any time. A workspace administrator will also be able to switch agent connections off for the whole workspace." },
        ],
      }
    ],
    note: "Planned for the second release of both Home and Business mode. It is not available today. The records your assistant reads will go to your own AI provider, under that provider's terms.",
  },
  {
    slug: "imports-exports-tools",
    modules: ["core","connections"],
    title: "Import, export & brewing tools",
    eyebrow: "PORTABILITY AND UTILITIES",
    summary: "The planned direction considers ways to bring existing recipe work into GRISTORA, keep records portable and use focused brewing tools alongside recipe and batch workflows.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Homebrew second release"],
    sections: [
      {
        heading: "Recipe portability",
        intro: "The roadmap may evaluate recipe portability through established brewing formats.",
        summary:
          "Moving recipes in and out is planned work, not a finished path. The roadmap evaluates established brewing file formats, and every path stays subject to format validation before compatibility is claimed.",
        items: ["Potential BeerXML and BeerJSON import/export paths, subject to format validation.", "A possible BeerSmith .bsmx import path, subject to format validation.", "Possible Brewfather and Brewer's Friend recipe export paths, subject to format validation.", "Planned import mapping would evaluate ingredient, equipment, style and unit matching.", "A planned review step could show source-versus-GRISTORA calculation differences before saving."],
        details: [
          { title: "BeerXML and BeerJSON", text: "Import and export paths for these two formats are listed as potential work, subject to format validation. No compatibility is claimed until that validation is done." },
          { title: "BeerSmith .bsmx", text: "A possible import path for the .bsmx file is listed as potential work. It stays subject to format validation, so it is not described as an available path today." },
          { title: "Brewfather and Brewer's Friend", text: "Recipe export paths for these two tools are also potential work, subject to format validation. The evaluation covers what a recipe file can carry between the two products." },
          { title: "Ingredient, equipment, style and unit matching", text: "Planned import mapping would evaluate how the ingredients, equipment, styles and units of a source file map onto GRISTORA fields, before a recipe is accepted." },
          { title: "A review step before saving", text: "A planned review step could show where the source calculation and the GRISTORA calculation differ, so you can see the difference before you save the recipe." },
        ],
      },
      {
        heading: "Focused brewing tools",
        intro: "Focused utilities sit within the relevant recipe or batch context.",
        summary:
          "Small brewing calculations sit inside the recipe or batch that they belong to, so a tool never becomes a separate page of unknown inputs. One future Home mode path stays a candidate, subject to implementation and validation.",
        items: ["Refractometer correction and gravity tools", "Carbonation and priming calculators for bottles, kegs and casks", "Dilution, volume and unit conversion", "Extract brewing tools for partial boils, top-up water and LME/DME/honey conversions", "Decoction and parti-gyle tools; parti-gyle is available in Home mode", "No-chill IBU adjustment and bottle/keg carbonation tracking in Home mode", "A future Home mode path may evaluate recipe transfer to selected brewing controllers, subject to implementation and validation."],
        details: [
          { title: "Refractometer correction", text: "Refractometer correction and gravity tools help you correct a reading before you use it as a gravity value in a recipe or on a batch record." },
          { title: "Carbonation and priming", text: "Carbonation and priming calculators cover bottles, kegs and casks, and they sit next to the batch that the calculation describes." },
          { title: "Dilution, volume and units", text: "Dilution, volume and unit conversion tools handle the arithmetic of a change of volume or of a change of unit, with the same unit display as the rest of the app." },
          { title: "Extract brewing tools", text: "Tools for partial boils, top-up water and LME, DME or honey conversions support extract recipes, where the volumes and the timing differ from an all-grain brew." },
          { title: "Decoction and parti-gyle", text: "Decoction and parti-gyle tools support two methods that need several calculated steps. Parti-gyle is available in Home mode." },
          { title: "No-chill and carbonation tracking", text: "In Home mode, no-chill IBU adjustment and bottle or keg carbonation tracking sit with the batch, so a later reading can be compared with the plan." },
          { title: "Recipe transfer to controllers", text: "A future Home mode path may evaluate transferring a recipe to selected brewing controllers. It is subject to implementation and validation, so it is not a supported path today." },
        ],
      },
      {
        heading: "Reports and custom records",
        intro: "Make useful records portable and printable.",
        summary:
          "Records that leave the screen stay readable on paper and portable as data. Printable record forms are part of the plan, and the export scope stays planned and subject to implementation and validation.",
        items: ["Brew sheets, tank rounds, fermentation and packaging forms", "Custom brew-sheet fields and layouts in Home mode", "The planned export scope may cover recipe, batch, equipment, water-profile, ingredient, device and support data.", "Potential CSV and JSON exports, with scanned documents and photos in downloadable archives, remain subject to implementation and validation.", "Competition-form output and custom recipe/batch fields in Home mode", "A possible Home mode path may evaluate laboratory water-report imports after format validation."],
        details: [
          { title: "Printable record forms", text: "Brew sheets, tank rounds, fermentation forms and packaging forms are planned as printable records, so the same data can be used beside wet equipment." },
          { title: "Custom brew sheets in Home mode", text: "In Home mode, brew-sheet fields and layouts can be customised, so the printed sheet keeps the fields that your brewing routine uses." },
          { title: "Planned export scope", text: "The planned export scope may cover recipe, batch, equipment, water profile, ingredient, device and support data. It is a planned scope, not a list of finished exports." },
          { title: "CSV and JSON exports", text: "Potential CSV and JSON exports, with scanned documents and photos in downloadable archives, remain subject to implementation and validation." },
          { title: "Competition forms in Home mode", text: "Home mode may also produce competition-form output and custom recipe or batch fields, so a record can be prepared for a submission format." },
          { title: "Laboratory water-report import", text: "A possible Home mode path may evaluate importing a laboratory water report after format validation, so the ion values enter the water profile once." },
        ],
      }
    ]
  },
  {
    slug: "platform-security-data",
    modules: ["connections"],
    title: "Platform, security & data ownership",
    eyebrow: "PLATFORM",
    summary: "The product is one connected system across Apple devices and desktop web, with a shared server-side engine and explicit data ownership controls.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      {
        heading: "Where GRISTORA runs",
        intro: "Each client has its own role.",
        summary:
          "Each client has one job. The iPad and the web app carry recipe design and planning, the iPhone carries brew day and measurements, and two platforms stay out of scope on purpose.",
        items: ["iPad: full-featured native SwiftUI app", "iPhone: brew day, measurements, fermentation, stock and shopping workflows, with read-only recipe views; recipe design and planning stay on iPad and web", "Web: full-featured React and TypeScript experience for Mac and PC browsers", "Apple Watch is not supported", "Android and separate Mac/Windows desktop apps are not in scope"],
        details: [
          { title: "iPad", text: "The iPad runs a full-featured native SwiftUI app. Recipe design and planning stay on the iPad and on the web." },
          { title: "iPhone", text: "The iPhone app covers brew day, measurements, fermentation, stock and shopping workflows, with read-only recipe views. Recipe design and planning are not moved to the phone." },
          { title: "Web", text: "The web app is a full-featured React and TypeScript experience for Mac and PC browsers, and it uses the same API and data model as the Apple apps." },
          { title: "Apple Watch", text: "Apple Watch is not supported. A measurement or a brew-day step is not expected to start on the watch." },
          { title: "Android and desktop apps", text: "Android and separate Mac or Windows desktop apps are not in scope. The browser path covers those machines." },
        ],
      },
      {
        heading: "One engine and one source of truth",
        intro: "The same calculation and business rules serve every client.",
        summary:
          "The calculation code runs on the server, and every client reads the same API and data model. Offline use is limited to a downloaded brew-day package, so a batch record has one source.",
        items: ["Rust calculation engine runs server-side; calculation code is not shipped to clients", "Shared API and data model across web and Apple applications", "Online-first operation with a limited downloaded brew-day package for offline timers and measurement entry", "No general offline synchronisation; queued brew-day measurements upload when connectivity returns", "Versioned calculation results and immutable recipe/batch references"],
        details: [
          { title: "Server-side engine", text: "The Rust calculation engine runs on the server, and calculation code is not shipped to clients. The same rules therefore serve the iPad, the iPhone and the browser." },
          { title: "One API and data model", text: "Web and Apple applications share one API and one data model, which is why a record reads the same way on every screen." },
          { title: "A limited offline package", text: "The product is online first. A limited brew-day package can be downloaded for offline timers and measurement entry, and no other offline use is promised." },
          { title: "Queued measurements upload later", text: "There is no general offline synchronisation. Brew-day measurements that were queued upload when connectivity returns." },
          { title: "Versioned results", text: "Calculation results keep their version, and recipe and batch references stay immutable, so a record can be read later with the values that produced it." },
        ],
      },
      {
        heading: "Security and data ownership",
        intro: "Security and portability are part of the platform.",
        summary:
          "Sign-in uses Apple or Google, and permissions are checked on the server. The portability scope, including an account-deletion request, stays planned.",
        items: ["Sign in with Apple or Google, with one-time email links as a fallback; no password-based signup", "Passkeys for business administrators, session management and remote sign-out", "Workspace separation, server-side permissions and append-only audit records", "Encrypted storage, protected file access and time-limited support access with customer consent", "The planned data-portability scope may include exporting recipes, batches, measurements, stock, equipment and files, alongside an account-deletion request workflow."],
        details: [
          { title: "Sign-in without a password", text: "You will sign in with Apple or Google, with one-time email links as a fallback. There is no password-based signup." },
          { title: "Passkeys for administrators", text: "Business administrators can use passkeys, with session management and remote sign-out, so a session can be ended from another device." },
          { title: "Separation and audit records", text: "Workspaces stay separate, permissions are checked on the server, and audit records are append-only, so a change stays visible in the record." },
          { title: "Storage and support access", text: "Storage is encrypted and file access is protected. Support access is time-limited, and it is given with customer consent." },
          { title: "Planned data portability", text: "The planned portability scope may include exporting recipes, batches, measurements, stock, equipment and files, alongside an account-deletion request workflow." },
        ],
      },
      {
        heading: "Support and service",
        intro: "Customer support remains part of the product experience.",
        summary:
          "Support runs as a visible record. You will see your requests and replies, and support access into your workspace is time-limited and logged.",
        items: ["Searchable help and support request inbox", "Customer-visible request history and replies", "Optional, time-limited support access with a reason and audit history", "Internal support workspace separated from the customer application", "System status and support diagnostics"],
        details: [
          { title: "Help and a support inbox", text: "Help is searchable, and a support request lands in a request inbox, so a question does not depend on one channel." },
          { title: "Visible request history", text: "You will see your request history and the replies, so the state of a request stays in your own record." },
          { title: "Time-limited support access", text: "Support access is optional and time-limited. It carries a reason, and it stays in an audit history." },
          { title: "A separate internal workspace", text: "The internal support workspace is separated from the customer application, so support work does not happen inside your records." },
          { title: "Status and diagnostics", text: "System status and support diagnostics give the support side a view of what is happening." },
        ],
      },
      {
        heading: "Workspace setup, preferences and subscription",
        intro: "The first-run and account experience centres on a workspace rather than a separate registration form.",
        summary:
          "The first launch sets up a workspace instead of a registration form. Preferences, units and language live in settings, and account export and deletion stay planned.",
        items: ["Guided first launch: choose Home or Business mode, data region and equipment profile", "Global search across recipes, batches, ingredients and stock", "Regional presets, category-specific units, local number/date formats and English/Turkish language support", "Theme, appearance, notifications, equipment, calculation and style-guide settings", "Subscription and entitlement management", "Account linking, session management, remote sign-out, and planned account export and deletion workflows"],
        details: [
          { title: "Guided first launch", text: "The first launch is guided: you choose Home or Business mode, the data region and the equipment profile. There is no separate registration form in front of it." },
          { title: "Global search", text: "Global search covers recipes, batches, ingredients and stock, so one search field reaches the record types that you use most." },
          { title: "Regional presets and units", text: "Regional presets, category-specific units and local number and date formats keep the display familiar, and English and Turkish are supported." },
          { title: "Workspace settings", text: "Theme, appearance, notifications, equipment, calculation and style-guide settings sit in one place, so a preference is set once for the workspace." },
          { title: "Subscription and entitlements", text: "Subscription and entitlement management keeps the plan of the workspace in one view." },
          { title: "Account controls", text: "Account linking, session management and remote sign-out belong to the account. Account export and deletion workflows are planned." },
        ],
      },
      {
        heading: "Apple and web experience",
        intro: "System-level conveniences where the platform supports them.",
        summary:
          "System-level conveniences appear where the platform supports them, and the app lock keeps a shared device safe. Watch and Android stay outside the supported set.",
        items: ["iOS Live Activities, Dynamic Island, widgets, time-sensitive notifications and document scanning", "Siri and Shortcuts integration as part of the Apple experience", "Apple Watch is not supported; Android and separate desktop apps are out of scope", "Face ID or PIN app lock, shared-device PIN and administrator passkeys", "Encrypted backups, data portability and customer-visible support access history"],
        details: [
          { title: "Live Activities and widgets", text: "On iOS, Live Activities, Dynamic Island, widgets, time-sensitive notifications and document scanning are part of the Apple experience where the system supports them." },
          { title: "Siri and Shortcuts", text: "Siri and Shortcuts integration is part of the Apple experience, so a measurement entry can be started from the system itself." },
          { title: "Out of scope platforms", text: "Apple Watch is not supported, and Android and separate desktop apps are out of scope." },
          { title: "App lock", text: "Face ID or PIN locks the app, a shared production device can use a shared-device PIN, and administrators can use passkeys." },
          { title: "Backups and portability", text: "Encrypted backups, data portability and a customer-visible history of support access belong to the same platform story." },
        ],
      }
    ]
  },
  {
    slug: "analytics-reports",
    modules: ["cost-reports"],
    title: "Reports, insights & sustainability",
    eyebrow: "REPORTING AND INSIGHTS",
    summary: "Operational reporting covers batches, recipes and brewery production.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core", "Business second release", "Under consideration"],
    sections: [
      {
        heading: "Batch and recipe learning",
        intro: "Use actual results to understand repeatability.",
        summary:
          "Reporting starts with the batch that just finished. The plan and the recorded result stay together, and later batches made from the same recipe can be read next to them.",
        items: ["Plan-versus-actual batch summary and tasting notes", "Compare batches made from the same recipe", "Trends for gravity, efficiency and tasting scores in Home mode"],
        details: [
          { title: "Plan and actual in one summary", text: "The batch summary puts the planned values next to the recorded ones, so a difference is visible on one screen instead of a page of numbers. Tasting notes stay with the same record." },
          { title: "Batches made from one recipe", text: "Batches that share a recipe can be compared with each other. This shows what changed between two runs of the same recipe, instead of judging a single batch on its own." },
          { title: "Trends in Home mode", text: "In Home mode, gravity, efficiency and tasting scores can be followed as trends across your own batches. The direction over time is easier to read than one measurement on one day." },
        ],
      },
      {
        heading: "Brewery reporting",
        intro: "Business reporting focuses on production and material performance.",
        summary:
          "Business reporting covers production and material performance. It reads the values that come from the batch records, from efficiency and volume loss through to ingredient cost and traceability.",
        items: ["Brewhouse, conversion and lautering efficiency", "Volume loss from brew day through packaging", "FIFO ingredient cost and cost per litre", "Tank utilisation, batch throughput and production dashboard metrics", "Lot traceability and recall report from ingredient lot to packaging run"],
        details: [
          { title: "Efficiency measures", text: "Brewhouse, conversion and lautering efficiency are reported from the values recorded on the batch. A drop can then be read against earlier batches, and not against a target alone." },
          { title: "Volume loss along the record", text: "Volume is followed from brew day through to packaging. The report shows where volume was lost, so the search starts at one stage instead of at the whole schedule." },
          { title: "Ingredient cost per litre", text: "Ingredient cost uses FIFO lot prices and the quantities recorded on the batch. Cost per litre follows from the same recorded values, so it can be checked against the record." },
          { title: "Production dashboard", text: "Tank utilisation, batch throughput and the production dashboard metrics summarise how the vessels are used and how many batches move through them." },
          { title: "Lot to packaging recall report", text: "A recall report follows an ingredient lot to the batches and the packaging runs that used it, which gives a recorded scope for a recall." },
        ],
      }
    ]
  }
];

const featureStories: Record<string, FeatureStory> = {
  "recipe-design": {
    question: "Which change made the last batch better, and can you brew it the same way again?",
    capabilities: [
      { title: "Four ways to start", text: "Begin from a blank recipe, a style-based template or a copy of an existing recipe, then fit it to your equipment and batch size." },
      { title: "An editor that shows consequences", text: "Adjust grain percentages or targets for OG, IBU and colour and see the effect on the rest of the recipe before brew day." },
      { title: "Versions you can rely on", text: "Published versions stay unchanged, each batch keeps the version it used, and two versions can be compared side by side." },
      { title: "Styles as a reference", text: "Check a recipe against BJCP and Brewers Association style ranges, or against a custom guide." },
    ],
    modes: {
      business: "Recipes move through draft, review and approval, and a locked recipe guards against accidental edits.",
      home: "A guided first recipe and starter templates keep the editor approachable, with the same versioning underneath.",
    },
    next: "brewing-calculations",
  },
  "brewing-calculations": {
    question: "Where did this number come from, and would it come out the same next time?",
    capabilities: [
      { title: "Core recipe values", text: "Original and final gravity, attenuation, ABV, IBU and colour, worked out from clearly listed inputs." },
      { title: "Specialist models", text: "Starters, carbonation and priming, mead and cider fermentation, dilution and no-chill tools sit beside the core set." },
      { title: "How it was calculated", text: "Key results open an explanation of their inputs and method, and each saved result keeps the engine version that produced it." },
      { title: "One engine for every screen", text: "The calculation engine runs on the server, so web, iPad and iPhone use the same rules and units." },
    ],
    modes: {
      business: "Method selection and advanced defaults let a brewery calculate the same way across all of its recipes.",
      home: "The same engine sits behind a simpler recipe view, with specialist methods available in calculation settings.",
    },
    next: "water-mash-yeast",
  },
  "water-mash-yeast": {
    question: "Do the water, mash and yeast plans still fit the recipe you are about to brew?",
    capabilities: [
      { title: "Water profiles from real reports", text: "Enter a laboratory water report, set a target profile and work out salt and acid additions." },
      { title: "A mash plan tied to the recipe", text: "Rests, temperatures, infusion and decoction steps, mash pH estimates and water volumes in one schedule." },
      { title: "Yeast preparation in view", text: "Plan starters, including two-stage starters, and keep yeast age and fermentation targets with the recipe." },
    ],
    modes: {
      business: "Dry-yeast pitching guidance per hectolitre and yeast harvest and generation tracking belong to the business core.",
      home: "BIAB equipment and grain absorption are handled directly, and advanced home mode can enable yeast management.",
    },
    next: "brew-day",
  },
  "brew-day": {
    question: "What did you actually do on brew day, and how far was it from the plan?",
    capabilities: [
      { title: "A step-by-step timeline", text: "Move through brew day on iPhone, iPad or web, with timers, target values and measurement entry at each step." },
      { title: "Plan and actual side by side", text: "Record real quantities, times, temperatures and volumes, and mark deviations without changing the source recipe." },
      { title: "Paper when it suits the floor", text: "Print an A4 or US Letter brew sheet with a QR code, then enter or scan the readings back into the same batch." },
    ],
    modes: {
      business: "Several batches can run at once, and a workspace can require scanned brew sheets and apply retention rules.",
      home: "Brew-sheet sections and fields can be customised, and the actual outcome can become a draft for the next recipe.",
    },
    next: "fermentation-monitoring",
  },
  "fermentation-monitoring": {
    question: "Which batch needs attention today, and is fermentation going the way you planned?",
    capabilities: [
      { title: "One timeline per batch", text: "Stages, readings, notes, photos and events stay together from brew day through packaging." },
      { title: "Readings with their source", text: "Gravity, temperature and pH from a device, manual entry or paper, each labelled with where it came from." },
      { title: "Alerts without noise", text: "Rules such as stable gravity or temperature outside a target, with priority levels, quiet hours and one notification inbox." },
      { title: "Learn from finished batches", text: "Compare batches made from the same recipe by OG, FG, efficiency and tasting score." },
    ],
    modes: {
      business: "Alerts follow shift routing and escalate to the next responsible person, and tank widgets show status at a glance.",
      home: "Manual-reading reminders, bottle and keg conditioning progress, and tasting feedback that can become a recipe draft.",
    },
    next: "equipment-calibration",
  },
  "equipment-calibration": {
    question: "Do your calculations reflect how your own equipment really behaves?",
    capabilities: [
      { title: "Guided equipment profiles", text: "Describe the mash tun, kettle, fermenter and packaging vessels in a guided setup." },
      { title: "Losses that match reality", text: "Grain absorption, evaporation, dead space and cooling shrinkage feed into recipe scaling and efficiency." },
      { title: "Vessel readiness", text: "Tank capacity, pressure limit, occupancy and the last cleaning record sit with each vessel." },
    ],
    modes: {
      business: "Several brewhouses and vessel profiles, vessel availability in the production calendar and calibration records.",
      home: "A first profile for a home setup that becomes more accurate as measured batch outcomes come in.",
    },
    next: "planning-scheduling",
  },
  "planning-scheduling": {
    question: "If the beer has to be ready on a given date, when does it need to be brewed?",
    capabilities: [
      { title: "Plan backwards from the date", text: "Place brew day, fermentation steps, dry hop, cooling and packaging around the date the beer should be ready." },
      { title: "Realistic timings", text: "Heating and cooling estimates use power, volume and equipment, and improve with past equipment performance." },
      { title: "All active work in one list", text: "A single Today list gathers the tasks of every active batch." },
    ],
    modes: {
      business: "A tank calendar with capacity and conflict warnings, role-based production views and a wall-mounted display mode.",
      home: "Reminders from fermentation profiles keep a few batches at home on schedule.",
    },
    next: "inventory-costing",
  },
  "inventory-costing": {
    question: "Is the malt for the next brew in stock, and what did this batch really cost?",
    capabilities: [
      { title: "One ingredient library", text: "Malt, hops, yeast, water and other ingredients with their properties, substitutions and custom entries." },
      { title: "Stock that follows the lot", text: "Receiving, counts and a movement ledger record what came in, what was used and what is still available." },
      { title: "Costs from recorded values", text: "Batch and per-litre cost come from FIFO lot prices and the quantities recorded on the batch." },
    ],
    modes: {
      business: "Stock lots, supplier details, reservations, barcode support and COA records, with lot availability for production.",
      home: "Simple stock quantities, minimum levels and a shopping list, with optional recipe costing planned.",
    },
    next: "production-management",
  },
  "production-management": {
    question: "What does the team need to do today, and where is each beer right now?",
    capabilities: [
      { title: "A board for every role", text: "The production board groups batches by stage and tank, and operators get their own Today list." },
      { title: "The physical journey of the beer", text: "Transfers, splits and blends between vessels are recorded with volumes and losses." },
      { title: "Records that stay connected", text: "Operator steps, measurements, deviations and corrective decisions stay with the batch, with an audit trail on closed records." },
      { title: "Shift handover", text: "Open alerts and production notes pass from one shift to the next." },
    ],
    modes: {
      business: "Made for small breweries: production-floor iPads, tank rounds, cleaning-status warnings and lot-to-batch recall reports.",
      home: "Not part of Home mode. Homebrewers keep brew day, fermentation and batch records in the shared core workspace.",
    },
    next: "quality-laboratory",
  },
  "quality-laboratory": {
    question: "Is this batch within specification, and who decided it can be packaged?",
    capabilities: [
      { title: "Specifications per beer", text: "Target ranges for ABV, OG, FG, IBU, colour and pH, plus dissolved oxygen, turbidity and microbiology." },
      { title: "Lab and sensory records", text: "Laboratory results and tasting scores stay with the batch, and corrections are recorded rather than written over." },
      { title: "An explicit release decision", text: "Hold, reject or release a batch with a recorded reason before packaging." },
    ],
    modes: {
      business: "Release approval before packaging, sensory panels and HACCP checkpoints with dual sign-off.",
      home: "Not part of Home mode. Homebrewers record tasting notes on the batch timeline.",
    },
    next: "packaging-compliance",
  },
  "packaging-compliance": {
    question: "What was packaged, in which format, and was the tank clean before the beer went in?",
    capabilities: [
      { title: "Packaging runs", text: "Bottle, can, keg and UK cask formats, with quantities, losses, packaging efficiency and lot codes." },
      { title: "Cleaning tied to readiness", text: "CIP chemical, concentration, temperature and verification are recorded, and assigning an uncleaned tank raises a warning." },
      { title: "Production-side reporting", text: "Jurisdiction-specific tax calculations and report templates support production records; they do not replace accounting or sales systems." },
    ],
    modes: {
      business: "Several container types in one batch, carbonation planning and cask conditioning guidance for the UK market.",
      home: "Not part of Home mode. Homebrewers plan bottle priming and keg carbonation with the brewing tools.",
    },
    next: "team-notifications",
  },
  "team-notifications": {
    question: "Who needs to know about this, and who is allowed to change it?",
    capabilities: [
      { title: "One workspace, two modes", text: "Choose Home or Business mode at the start and change it later without losing recipes or history." },
      { title: "Roles and permissions", text: "Owner, brewmaster, operator, quality, warehouse and read-only auditor roles, plus custom roles." },
      { title: "Notifications for the right person", text: "In-app inbox, push notifications and an optional daily email summary, with a record of who acknowledged what." },
      { title: "Approval queues", text: "Recipe approval, quality release and other role-based approvals in one place." },
    ],
    modes: {
      business: "Shared production iPads with personal PINs, shift routing, escalation and shift handover.",
      home: "Advanced business fields stay out of the way, and you can invite someone to collaborate on a recipe or batch.",
    },
    next: "connected-devices",
  },
  "connected-devices": {
    question: "Could readings from your fermenters reach the batch record without anyone retyping them?",
    capabilities: [
      { title: "Read-only by design", text: "The planned direction only receives observations; sending control commands to equipment is outside scope." },
      { title: "Fermentation monitors under evaluation", text: "Adapters for monitors such as Tilt, iSpindel and RAPT are candidates, each subject to implementation and validation." },
      { title: "Source and calibration context", text: "Planned records would show where a reading came from and the calibration behind it." },
    ],
    modes: {
      business: "The roadmap considers tank-level sensors and read-only industrial gateways later, subject to connector work and security review.",
      home: "Selected fermentation monitors are the starting point, and manual readings work without any device.",
    },
    next: "connect-your-ai-agent",
  },
  "connect-your-ai-agent": {
    question: "Could you ask about your own batches in plain words, in the assistant you already use?",
    capabilities: [
      { title: "Read and search", text: "It will look through your recipes, batches, measurements and stock, within the permissions you give." },
      { title: "Calculate and scale", text: "It will ask GRISTORA to calculate or scale a recipe. The calculation engine will produce the numbers." },
      { title: "Add drafts and records", text: "With write permission it will add draft recipes, measurements and shopping list lines. You will review them." },
    ],
    agent: {
      example: {
        question: "Why did my last three IPAs miss the target final gravity?",
        reading: "The assistant reads three batch records",
        columns: ["Batch", "Target FG", "Measured FG", "Mash, target 66.0 °C"],
        rows: [
          ["IPA 14", "1.012", "1.016", "67.8 °C"],
          ["IPA 15", "1.012", "1.015", "67.4 °C"],
          ["IPA 16", "1.012", "1.014", "67.1 °C"],
        ],
        answer: [
          "All three mashed warmer than planned and finished above the target. The warmest mash finished highest.",
          "Three batches are not proof. Check your mash thermometer before you change the recipe.",
        ],
      },
      cannot: [
        { title: "It will not publish", text: "A draft stays a draft until you publish it. A published recipe version does not change." },
        { title: "It will not approve", text: "Recipe approval and quality release stay with people." },
        { title: "It will not delete", text: "No recipe, batch, measurement or stock record can be deleted through the connection." },
        { title: "It will not move stock", text: "Stock movements stay in GRISTORA, done by you or your team." },
      ],
      steps: [
        { title: "Copy the address", text: "In GRISTORA, open the connected apps settings and copy the MCP address." },
        { title: "Add it to your assistant", text: "Paste the address into the connection settings of an assistant that supports MCP." },
        { title: "Choose what it can access", text: "On the GRISTORA approval page, pick the workspace and the permissions. Write access and costs are separate choices." },
      ],
      controls: [
        { title: "Role permissions", text: "A connection will never have more rights than the role of the person who made it." },
        { title: "Separate cost permission", text: "Costs will be shared only with a separate permission, and only if the role may see costs." },
        { title: "Audit trail", text: "Each record added or changed through the connection will be marked in the audit trail as made through MCP. Reading is not logged there." },
        { title: "Administrator switch", text: "A workspace administrator will be able to turn agent connections off for the whole workspace. Existing connections will end." },
      ],
    },
    modes: {
      business: "Each team member will connect their own assistant within their role. An administrator will be able to switch connections off.",
      home: "Ask why a batch turned out differently, then save a scaled recipe as a draft to review.",
    },
    next: "imports-exports-tools",
  },
  "imports-exports-tools": {
    question: "Can you bring your existing recipes with you, and take your records out again?",
    capabilities: [
      { title: "Recipe portability under evaluation", text: "BeerXML, BeerJSON and other established formats are being evaluated, subject to format validation." },
      { title: "Focused brewing tools", text: "Refractometer correction, carbonation and priming, dilution and unit conversion inside the recipe or batch they belong to." },
      { title: "Printable records", text: "Brew sheets, tank rounds, fermentation and packaging forms that can be printed and used on the floor." },
    ],
    modes: {
      business: "Tank rounds and production forms support the brewery floor alongside the batch record.",
      home: "Custom brew-sheet fields, parti-gyle tools, competition forms and bottle and keg carbonation tracking.",
    },
    next: "platform-security-data",
  },
  "platform-security-data": {
    question: "Where does your brewing data live, and can you take it with you?",
    capabilities: [
      { title: "Apple devices and the web", text: "A native iPad app, an iPhone app for brew day and measurements, and a full web app for Mac and PC browsers." },
      { title: "One engine, one source of truth", text: "Calculations run on the server, and every client shares the same API and data model." },
      { title: "Sign-in without passwords", text: "Sign in with Apple or Google, with one-time email links as a fallback." },
      { title: "Data you can take out", text: "The planned portability scope covers exporting recipes, batches, measurements and files, plus an account-deletion request." },
    ],
    modes: {
      business: "Administrator passkeys, workspace separation, server-side permissions and append-only audit records.",
      home: "Face ID or PIN app lock and a guided first launch that sets up the workspace and equipment profile.",
    },
    next: "analytics-reports",
  },
  "analytics-reports": {
    question: "Are your batches becoming more consistent, and where is volume being lost?",
    capabilities: [
      { title: "Plan versus actual", text: "Each batch summary compares targets with recorded results and tasting notes." },
      { title: "Batch-to-batch comparison", text: "Compare batches made from the same recipe to see how repeatable they are." },
      { title: "Production reporting", text: "Brewhouse efficiency, volume loss from brew day to packaging and cost per litre." },
    ],
    modes: {
      business: "Tank utilisation, batch throughput, FIFO ingredient cost and recall reports from ingredient lot to packaging run.",
      home: "Trends for gravity, efficiency and tasting scores across your own batches.",
    },
    next: "recipe-design",
  },
};

/**
 * Attaches each feature's page story to its base data. Shared by the
 * English and Turkish catalogues so both fail the build in the same way.
 */
export function withStories(base: FeatureBase[], stories: Record<string, FeatureStory>, label: string): FeaturePage[] {
  const slugs = new Set(base.map((feature) => feature.slug));
  return base.map((feature) => {
    const story = stories[feature.slug];
    if (!story) throw new Error(`${label}: feature ${feature.slug} has no page story`);
    if (!story.question.trim()) throw new Error(`${label}: feature ${feature.slug} needs a producer question`);
    if (story.capabilities.length < 3 || story.capabilities.length > 4) {
      throw new Error(`${label}: feature ${feature.slug} must show 3 or 4 main capabilities`);
    }
    if (story.capabilities.some((capability) => !capability.title.trim() || !capability.text.trim())) {
      throw new Error(`${label}: feature ${feature.slug} has an empty capability`);
    }
    if (!story.modes.business.trim() || !story.modes.home.trim()) {
      throw new Error(`${label}: feature ${feature.slug} needs Business and Home mode text`);
    }
    if (story.next === feature.slug || !slugs.has(story.next)) {
      throw new Error(`${label}: feature ${feature.slug} has an invalid next feature: ${story.next}`);
    }
    return { ...feature, ...story };
  });
}

export const features: FeaturePage[] = withStories(featureBase, featureStories, "features.ts");

const seenFeatureSlugs = new Set<string>();
for (const feature of features) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(feature.slug)) {
    throw new Error(`Invalid feature slug: ${feature.slug}`);
  }
  if (seenFeatureSlugs.has(feature.slug)) {
    throw new Error(`Duplicate feature slug: ${feature.slug}`);
  }
  seenFeatureSlugs.add(feature.slug);
  if (feature.audiences.length === 0 || new Set(feature.audiences).size !== feature.audiences.length) {
    throw new Error(`Feature ${feature.slug} must have unique audience labels`);
  }
  if (feature.stages.length === 0 || new Set(feature.stages).size !== feature.stages.length) {
    throw new Error(`Feature ${feature.slug} must have unique roadmap stages`);
  }
  if (feature.sections.length === 0 || feature.sections.some((section) => !section.heading.trim() || section.items.length === 0)) {
    throw new Error(`Feature ${feature.slug} must have non-empty content sections`);
  }
}

function isBlank(value: string): boolean {
  return value.trim() === "";
}

/**
 * WP-14 capability content check. Run by the English file and by the Turkish file.
 *
 * A capability group carries two extra fields: a `summary` for the page lead and one detail row
 * per item. The rule is per feature: a feature carries both fields in every group, or in none.
 * One category can therefore be written without waiting for the other categories, and a half
 * written feature fails the build instead of publishing a thin capability page.
 */
export function assertCapabilityContent(base: readonly FeatureBase[], label: string): void {
  for (const feature of base) {
    if (!feature.sections.some((section) => section.summary !== undefined)) continue;

    for (const section of feature.sections) {
      const where = `${label}: feature ${feature.slug}, group "${section.heading}"`;
      if (section.summary === undefined) {
        throw new Error(`${where} has no capability summary.`);
      }
      if (isBlank(section.summary)) {
        throw new Error(`${where} has an empty capability summary.`);
      }
      const details = section.details;
      if (!details) {
        throw new Error(`${where} has no capability detail rows.`);
      }
      if (details.length !== section.items.length) {
        throw new Error(`${where} has ${section.items.length} items and ${details.length} detail rows.`);
      }
      for (const detail of details) {
        if (isBlank(detail.title) || isBlank(detail.text)) {
          throw new Error(`${where} has an empty capability detail row.`);
        }
      }
    }
  }
}

assertCapabilityContent(featureBase, "features.ts");
