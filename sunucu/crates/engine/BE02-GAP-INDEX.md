# BE-02 recipe and calculation gap index

Issue: #886. Base: `origin/main` at `c1b280ae9a89da931c23d871883732e6453d1b92` (merged into this branch).

## Verified evidence (2026-12-02)

- `sozlesme/proto/engine/v1/recipe.proto` defines only `Calculate` for recipes. No proto defines a recipe scaling RPC, so E47 needs a BE-01 contract before the API handler can use engine scaling.
- `cargo test -p engine -p engine-service -p engine-client` passes on this head (engine 168 unit tests, all suites `ok`, 0 failed).

## Ownership

- BE-02 owns feature calculations in `sunucu/crates/engine/**`, `engine-service/**`,
  `engine-client/**`, and `api/src/engine.rs`, `recipes.rs`, `recipe_org.rs`, and `tools.rs`.
- PR #747 owns `engine-service/src/check.rs`. BE-02 does not change it.
- BE-01 owns proto changes, the API operation registry, generated OpenAPI, and generated
  clients. BE-02 records the exact contract handoff for any proto-dependent operation.
- Existing screen PRs #787, #789, #791, #793, and #798 remain owned by their authors.
  BE-02 does not change their web files.

## Verified capabilities

| Screens | Verified server capability | Gap decision |
| --- | --- | --- |
| E01, E02 | `RecipeService.Calculate` returns OG, FG, virtual OG, pre-boil SG, ABV, ABW, IBU, SRM/EBC, mash efficiency, energy, and carbohydrate values. `recipe_version_calculate` calls it. | No engine formula gap. |
| E12, E53 | `WaterService` provides water profiles, salt additions, acid adjustment, salt matching, profile matching, and mash pH. `api/src/tools.rs` exposes `water-calculate`, `acid-adjust`, and `profile-match`. The engine and service validate metric units and typed field errors. | No BE-02 calculation gap. The report input and UI remain separate screen work. |
| E13 | `MashService` provides strike, infusion, decoction, volume-chain, schedule, sparge, and total-water calculations. `YeastService` provides pitch plans and mead nutrient plans. | The service layer is present. BE-01 must publish the missing HTTP operations before frontend integration. |
| E18 | `recipe_version_compare` returns server header, line, and calculation-summary differences. | No engine gap. |
| E27 | `FermentationService` provides tracking and schedule operations. Forecast is not a separate RPC; whether TrackFermentation covers it is not verified. | No engine gap. The profile CRUD and route integration are separate screen work. |
| E33 | The engine recipe kinds include cider, mead, wine, and seltzer. Yeast operations include mead nutrients. | No engine type gap. A complete recipe creation contract remains screen/API work. |
| E38 | Style guides expose range data and recipe summaries provide calculated values. | Style-fit semantics and a fit result contract are absent. Do not infer a weighted score. |
| E47 | The engine implements approved `scale_factor`, `round_to`, `yeast_packs`, gravity scaling, bitterness scaling, mash scaling, and scaling records. `recipe_version_scale` currently applies a linear factor in the API handler. | A BE-01 contract is required for equipment, efficiency, target mode, per-batch fields, salt water ratios, recomputed acid/yeast/mash, and rounding. |
| E51 | API calculation responses carry final values and the engine client preserves all proto fields. `RecipeSummary` does not carry formulas, sources, intermediate values, or explanation records. | The explanation schema and localization boundary require an approved contract. Do not generate prose or steps by inference. |
| E54 | `FermentationService` provides iSpindel and Tilt calibration operations and typed warnings. | No engine gap. Publish the approved HTTP operation through BE-01 before UI integration. |

## Missing approved child tasks

1. **E38 style fit.**
   Define the fit dimensions, range inclusion at both boundaries, missing-value behavior, and
   output shape. The implementation needs a typed pure-engine function and an API operation.
   BE-01 owns the proto and registry handoff.
2. **E47 equipment-aware scaling.**
   Expose the existing approved engine scaling rules. Return per-line factors, rounded amounts,
   recomputed recipe summary, warnings, and the scaling record. Do not duplicate formula logic in
   `api/src/recipes.rs`. BE-01 owns the request and response contract.
3. **E51 calculation explanation.**
   Define a machine-readable record of formula/source, unit, input values, intermediate values,
   result, precision, and warning. Keep display text in the client. Apply it to recipe, water,
   mash, yeast, fermentation, and tool operations only after each formula owner approves the
   record.
4. **E03 boil schedule and E13 integrated mash-starter operations.**
   Verify the product schedule inputs and outputs. Add a contract only for operations backed by
   approved formulas. Do not infer a boil-step state model from the UI.

## Acceptance for the next implementation

- Use one child issue and one PR for each operation package.
- Keep formulas in `engine` and conversions and enum mapping in `engine-service`.
- Add typed `engine::Error` paths for non-finite values, invalid enum values, empty required
  inputs, zero denominators, and out-of-range units.
- Preserve metric proto units, documented precision, and raw engine results.
- Add edge-case tests in the engine crate, service error tests, and relevant API contract tests.
- Give BE-01 a concrete proto delta and wait for the registered operation before frontend work.
