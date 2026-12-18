/**
 * Calculation method reference: a summary on /technical-principles/ and one
 * subpage per family at /technical-principles/methods/<slug>/ (and /tr/...).
 *
 * Source of truth: the formula specification in `formuller/` at the repository root
 * (`specRef` names the file each family summarises; it is not rendered). This page
 * describes methods only. It must not show computed results or imply a live calculator,
 * and the golden-test status must stay "pending" until `formuller/ALTIN-TEST.md`
 * records reference-tool and brew-day values (see web-stratejisi/41).
 */
export type MethodEntry = {
  name: string;
  detail: string;
};

export type MethodGoldenTest = {
  /** Golden-test scenarios from formuller/ALTIN-TEST.md that cover this family. Empty when none. */
  scenarios: string[];
  /** Draft pass threshold from ALTIN-TEST.md; empty when the family has none. */
  threshold: string;
  status: string;
};

export type MethodFamily = {
  id: string;
  /** URL segment of the subpage: /technical-principles/methods/<slug>/ (same in TR). */
  slug: string;
  number: string;
  title: string;
  summary: string;
  specRef: string;
  methods: MethodEntry[];
  inputs: string[];
  units: string[];
  assumptions: string[];
  limits: string[];
  goldenTest: MethodGoldenTest;
};

export const methodFamilies: MethodFamily[] = [
  {
    id: "method-gravity-alcohol-colour",
    slug: "gravity-alcohol-colour",
    number: "01",
    title: "Gravity, alcohol and colour",
    summary: "How original and final gravity, alcohol, attenuation and beer colour are intended to be estimated from a recipe and from readings.",
    specRef: "formuller/01-yogunluk-alkol-renk.md",
    methods: [
      { name: "Gravity points", detail: "Each fermentable contributes points from its extract potential, scaled by brewhouse efficiency and batch volume." },
      { name: "Final gravity estimate", detail: "Derived from yeast attenuation, with an adjustment for mash temperature and for ingredients that do not ferment." },
      { name: "Balling relation for alcohol", detail: "Real extract and alcohol by weight from original and apparent extract, converted to ABV with a density ratio rather than a single-factor shortcut." },
      { name: "Apparent and real attenuation", detail: "Calculated from original, apparent and real extract in °Plato." },
      { name: "Morey colour equation", detail: "Malt colour units from fermentable colour, weight and post-boil volume, converted to SRM and shown as EBC where preferred." },
      { name: "Measurement corrections", detail: "Hydrometer temperature correction, and refractometer conversion with a wort correction factor and a separate correction once fermentation has started." },
    ],
    inputs: ["Fermentable amount, extract potential and colour", "Batch and post-boil volume", "Brewhouse efficiency", "Yeast attenuation and mash temperature", "Measured gravity, reading temperature and calibration temperature", "Refractometer reading and original gravity"],
    units: ["SG and °Plato", "SRM, EBC and °Lovibond", "°Brix", "Percent for efficiency and attenuation", "Metric, US and Imperial volume and mass, converted to consistent internal values"],
    assumptions: ["Efficiency is an input from the brewer's equipment, not a prediction.", "Gravity thresholds are compared in fixed units of 0.00001 SG, so floating-point rounding cannot change a result.", "Intermediate values are not rounded for display inside the engine."],
    limits: ["The final gravity figure is an estimate. It does not predict how a fermentation will finish.", "Attenuation is not meaningful when original gravity is at or near 1.000.", "Refractometer readings after fermentation starts need the original gravity and the separate correction."],
    goldenTest: {
      scenarios: ["Single-step ale with pale and some crystal malt", "Stout with a high share of roasted malt", "High-gravity beer at 1.080 or above", "Extract with steeping grains", "The same recipe mashed at two temperatures", "A recipe scaled to a larger batch"],
      threshold: "OG and FG ±0.001 SG · colour ±1 EBC · ABV ±0.1 percentage points",
      status: "Pending. No reference-tool or brew-day values are recorded yet.",
    },
  },
  {
    id: "method-hops-bitterness",
    slug: "hops-bitterness",
    number: "02",
    title: "Hops and bitterness",
    summary: "How bitterness in IBU is intended to be estimated for boil, first-wort and whirlpool additions, with three published models available side by side.",
    specRef: "formuller/02-hop-ibu.md",
    methods: [
      { name: "Tinseth", detail: "Utilisation from a boil-gravity factor and a boil-time factor (Glenn Tinseth, 1997)." },
      { name: "Rager", detail: "An alternative utilisation curve with its own gravity adjustment." },
      { name: "Garetz", detail: "An iterative model that includes the concentration factor between final and boil volume." },
      { name: "Temperature factor", detail: "Whirlpool and below-boiling additions use an isomerisation rate relative to 100 °C, after Malowicki and Shellhammer (2005)." },
      { name: "Altitude and boil gravity", detail: "Boiling point falls with altitude and lowers utilisation. Late extract additions change the boil gravity profile over time." },
      { name: "Supporting tools", detail: "AAU/HBU, scaling to a target IBU, hop-to-volume ratios and alpha-acid loss with storage age." },
    ],
    inputs: ["Hop amount, alpha acid and form", "Use: boil, first wort, whirlpool or dry hop", "Time and whirlpool temperature", "Boil volume, final volume and boil gravity", "Altitude"],
    units: ["g or oz", "Percent alpha acid", "Minutes", "°C or °F", "m or ft", "L or gal", "IBU"],
    assumptions: ["Dry-hop additions add no IBU.", "Form and first-wort factors are configurable defaults, not measured values.", "Boiling point is estimated from altitude with a linear approximation."],
    limits: ["IBU models are empirical estimates, and the three models give different figures for the same recipe.", "Calculated IBU is not a laboratory measurement and not a measure of perceived bitterness.", "Beers cooled without a chiller need a separate late-bitterness adjustment."],
    goldenTest: {
      scenarios: ["Whirlpool and late hops", "Additions at 60, 15 and 0 minutes with pellets", "The same recipe with leaf hops", "High altitude", "Cooling without a chiller"],
      threshold: "IBU ±1 or ±3%, whichever is larger",
      status: "Pending. No reference-tool or brew-day values are recorded yet.",
    },
  },
  {
    id: "method-water-mash-ph",
    slug: "water-mash-ph",
    number: "03",
    title: "Water chemistry and mash pH",
    summary: "How water profiles, residual alkalinity, mash pH and acid additions are intended to be estimated, with two mash pH models kept side by side.",
    specRef: "formuller/03-su-ph.md",
    methods: [
      { name: "Salt-to-ion matrix", detail: "Ion contribution of each brewing salt to mash, sparge, boil and fermenter water profiles." },
      { name: "Alkalinity and Kolbach residual alkalinity", detail: "Alkalinity from bicarbonate, effective hardness from calcium and magnesium, and residual alkalinity as their difference." },
      { name: "Sulfate-to-chloride ratio", detail: "Calculated from the mash water profile and shown with a descriptive balance band." },
      { name: "Mash pH estimate", detail: "Grist pH from malt colour, shifted by residual alkalinity through a slope that depends on mash thickness. Two empirical slope models are calculated side by side." },
      { name: "Acid additions", detail: "Lactic acid, phosphoric acid and acid malt amounts, using the acid's dissociation at the target pH. Sparge acidification has its own target." },
      { name: "Profile matching", detail: "Salt additions that best approach a target profile, found with non-negative least squares." },
    ],
    inputs: ["Source water ions: calcium, magnesium, sodium, sulfate, chloride and bicarbonate", "Salt additions and where they are added", "Grain weights and colours", "Mash thickness and water volumes", "Acid type and strength", "Target mash pH and target sparge pH"],
    units: ["ppm (mg/L)", "ppm as CaCO₃ and mEq/L", "L/kg", "Percent acid by weight", "pH"],
    assumptions: ["All bicarbonate counts as alkalinity. Carbonate and water pH are not modelled.", "Grist acidity is estimated from malt colour, not measured by titration.", "Chalk is treated as fully dissolved, and a warning says its effect can be overstated without an acidic mash."],
    limits: ["Mash pH is an estimate, and the two models can disagree.", "The buffering of the second model is marked for validation.", "The default model will be the one closer to mash pH measured with a calibrated meter."],
    goldenTest: {
      scenarios: ["Soft water with added acid, with measured mash pH", "Hard carbonate water, with measured mash pH"],
      threshold: "No tolerance. Both models are recorded side by side against the measured pH.",
      status: "Pending. No reference-tool or brew-day values are recorded yet.",
    },
  },
  {
    id: "method-yeast-carbonation",
    slug: "yeast-carbonation",
    number: "04",
    title: "Yeast and carbonation",
    summary: "How yeast viability, cell counts, starters, priming sugar and keg pressure are intended to be estimated.",
    specRef: "formuller/04-maya-mead-karbonasyon.md",
    methods: [
      { name: "Viability", detail: "Compounding loss at a constant monthly rate from the production date, with a lower floor." },
      { name: "Pitch rate targets", detail: "Million cells per millilitre per °Plato, with ranges for ale, lager and hybrid beers." },
      { name: "Starter growth", detail: "A power-law relation between inoculation rate and growth, with a stir-plate factor and a capped growth factor. One- and two-step starters." },
      { name: "Residual CO₂", detail: "Dissolved CO₂ from the highest temperature the beer reached after fermentation." },
      { name: "Priming sugar", detail: "Dextrose for a target CO₂ volume, with sucrose and dry malt extract equivalents." },
      { name: "Keg pressure", detail: "Gauge pressure from temperature and target volumes, from a fit to carbonation tables." },
    ],
    inputs: ["Yeast form, production date and cells per pack", "Batch volume and original gravity", "Beer type: ale, lager or hybrid", "Starter volume and stir plate", "Target CO₂ volumes and temperature", "Priming sugar type"],
    units: ["Billion cells", "Million cells/mL/°P", "g/hL for dry yeast", "L or gal", "CO₂ volumes or g/L", "°C or °F", "psi or bar"],
    assumptions: ["Dry yeast is counted at a fixed number of cells per gram.", "The stir-plate effect is a fixed multiplier.", "Keg priming uses the same sugar amount as bottle priming."],
    limits: ["Viability and growth models are rules of thumb, not cell counts.", "Priming results depend on the temperature entered being the highest the beer reached.", "Keg pressure is gauge pressure and depends on a correct temperature reading."],
    goldenTest: {
      scenarios: [],
      threshold: "",
      status: "Not covered by the current golden-test plan.",
    },
  },
  {
    id: "method-mash-volumes",
    slug: "mash-volumes",
    number: "05",
    title: "Mash, water and volumes",
    summary: "How strike and infusion temperatures, sparge water and the volume chain from water to packaging are intended to be calculated.",
    specRef: "formuller/05-mash-hacimler.md",
    methods: [
      { name: "Strike water temperature", detail: "A heat balance in the form of the published strike-water equation, with grain specific heat and an optional mash tun term." },
      { name: "Infusion and decoction", detail: "Hot-water amount and temperature for step infusions, and the volume to pull for a decoction." },
      { name: "BIAB", detail: "Full-volume mash water for brew-in-a-bag, without a separate sparge." },
      { name: "Sparge water", detail: "Batch and fly sparge volumes from pre-boil volume, grain absorption, deadspace and mash water." },
      { name: "Volume chain", detail: "Boil-off from rate and time, cooling shrinkage, trub and fermenter losses, from total water to packaged volume." },
      { name: "Parti-gyle and dilution", detail: "Splitting runnings into two worts, and water needed to reach a target gravity." },
    ],
    inputs: ["Grain weight and temperature", "Mash steps, temperatures and water-to-grain ratio", "Mash tun mass, heat capacity, volume and deadspace", "Boil time and evaporation rate", "Cooling shrinkage, trub and fermenter losses", "Top-up water and batch size"],
    units: ["kg or lb", "L, gal or qt", "°C or °F", "L/kg or qt/lb", "Volume per hour or percent per hour", "Minutes"],
    assumptions: ["Losses come from the brewer's measured equipment profile. They are not predicted.", "The mash tun counts only for the part in contact with the mash.", "Grain absorption uses an adjustable default per kilogram of grain."],
    limits: ["Heat balance assumes no heat loss to air during the step.", "Volume results are only as good as the equipment profile behind them."],
    goldenTest: {
      scenarios: ["BIAB with a different kettle loss", "Batch sparge with two waters", "A recipe scaled to a larger batch"],
      threshold: "Strike, sparge and end-of-boil volume ±0.1 L",
      status: "Pending. No reference-tool or brew-day values are recorded yet.",
    },
  },
];
