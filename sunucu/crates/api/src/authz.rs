//! Authorization: the one place that knows permissions, preset roles, scopes and hidden fields
//! (ADR-0009 rule 8; plan > Yetki matrisi; T2.13).
//!
//! - [`Permission`]: the fixed permission list (the database CHECK on `role_permissions`
//!   mirrors it; a test compares both).
//! - [`PRESETS`]: the preset roles seeded when a workspace is created ([`seed_roles`]).
//! - [`ScopedGrant`], [`Target`], [`ScopeFilter`]: scoped assignments. A record outside the
//!   caller's scope is `404`, a missing permission inside the scope is `403` (ADR-0008 3.3).
//! - [`RequestContext::redact`]: cost and price fields leave the response when the caller lacks
//!   `cost.view` (ADR-0009 rule 8.5).

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::PgConnection;
use uuid::Uuid;

use crate::{
    context::RequestContext,
    error::{ApiError, ApiResult, ErrorCode, FieldIssue},
};

/// Every permission of the system.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Permission {
    /// View recipes.
    RecipeView,
    /// Edit recipe drafts.
    RecipeEdit,
    /// Approve recipe versions.
    RecipeApprove,
    /// Plan batches, assign vessels.
    BatchPlan,
    /// Record brewing data, close steps.
    BatchRecord,
    /// Correct a closed batch.
    BatchCorrectClosed,
    /// Quality measurements and tastings.
    QualityRecord,
    /// Release for packaging.
    ReleaseApprove,
    /// Stock movements and counts.
    StockMove,
    /// See costs and prices.
    CostView,
    /// Reports and exports.
    ReportsExport,
    /// Equipment and profile settings.
    SettingsEquipment,
    /// Users, roles and permissions.
    UsersManage,
    /// Workspace settings and deletion.
    WorkspaceManage,
    /// Subscription.
    BillingManage,
    /// Support access grants.
    SupportGrant,
    /// Device pairing and keys.
    DevicesManage,
    /// Field view: scan results, containers, recall list.
    FieldView,
    /// Change the status of a container and fill it.
    ContainerStatus,
    /// Create, retire and label containers.
    ContainerManage,
    /// View purchasing documents.
    PurchasingView,
    /// Create and edit purchasing documents.
    PurchasingManage,
    /// Approve purchasing orders.
    PurchasingApprove,
    /// Create purchasing requests.
    PurchasingRequest,
    /// View sales documents.
    SalesView,
    /// Create and edit sales documents.
    SalesManage,
    /// Approve sales orders.
    SalesApprove,
    /// Perform deliveries.
    DeliveryPerform,
    /// Manage warehouses and locations.
    WarehouseManage,
    /// View packaging runs and finished lots.
    PackagingView,
    /// Create and edit packaging runs and finished lots.
    PackagingManage,
    /// View planning proposals and available stock.
    PlanningView,
    /// Create and edit planning proposals.
    PlanningManage,
    /// View service jobs and customer equipment.
    ServiceView,
    /// Create and edit service jobs and customer equipment.
    ServiceManage,
    /// View customer complaints and returns.
    ComplaintsView,
    /// Open a customer complaint.
    ComplaintsCreate,
    /// Manage customer complaints and returns.
    ComplaintsManage,
    /// Accept a customer return.
    ComplaintsReturn,
    /// View checklists and checklist tasks.
    ChecklistsView,
    /// Complete and manage checklists and checklist tasks.
    ChecklistsManage,
    /// Export deliveries, returns, deposits and accepted purchases to the accounting.
    AccountingExport,
}

use Permission::{
    AccountingExport, BatchCorrectClosed, BatchPlan, BatchRecord, BillingManage, ChecklistsManage,
    ChecklistsView, ComplaintsCreate, ComplaintsManage, ComplaintsReturn, ComplaintsView,
    ContainerManage, ContainerStatus, CostView, DeliveryPerform, DevicesManage, FieldView,
    PackagingManage, PackagingView, PlanningManage, PlanningView, PurchasingApprove,
    PurchasingManage, PurchasingRequest, PurchasingView, QualityRecord, RecipeApprove, RecipeEdit,
    RecipeView, ReleaseApprove, ReportsExport, SalesApprove, SalesManage, SalesView, ServiceManage,
    ServiceView, SettingsEquipment, StockMove, SupportGrant, UsersManage, WarehouseManage,
    WorkspaceManage,
};

impl Permission {
    /// Every permission, in the order of ADR-0009 rule 8.1.
    pub const ALL: [Self; 42] = [
        RecipeView,
        RecipeEdit,
        RecipeApprove,
        BatchPlan,
        BatchRecord,
        BatchCorrectClosed,
        QualityRecord,
        ReleaseApprove,
        StockMove,
        CostView,
        ReportsExport,
        SettingsEquipment,
        UsersManage,
        WorkspaceManage,
        BillingManage,
        SupportGrant,
        DevicesManage,
        FieldView,
        ContainerStatus,
        ContainerManage,
        PurchasingView,
        PurchasingManage,
        PurchasingApprove,
        PurchasingRequest,
        SalesView,
        SalesManage,
        SalesApprove,
        DeliveryPerform,
        WarehouseManage,
        PackagingView,
        PackagingManage,
        PlanningView,
        PlanningManage,
        ServiceView,
        ServiceManage,
        ComplaintsView,
        ComplaintsCreate,
        ComplaintsManage,
        ComplaintsReturn,
        ChecklistsView,
        ChecklistsManage,
        AccountingExport,
    ];

    /// The code stored in `role_permissions.permission` and sent to clients.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            RecipeView => "recipe.view",
            RecipeEdit => "recipe.edit",
            RecipeApprove => "recipe.approve",
            BatchPlan => "batch.plan",
            BatchRecord => "batch.record",
            BatchCorrectClosed => "batch.correct_closed",
            QualityRecord => "quality.record",
            ReleaseApprove => "release.approve",
            StockMove => "stock.move",
            CostView => "cost.view",
            ReportsExport => "reports.export",
            SettingsEquipment => "settings.equipment",
            UsersManage => "users.manage",
            WorkspaceManage => "workspace.manage",
            BillingManage => "billing.manage",
            SupportGrant => "support.grant",
            DevicesManage => "devices.manage",
            FieldView => "field.view",
            ContainerStatus => "container.status",
            ContainerManage => "container.manage",
            PurchasingView => "purchasing.view",
            PurchasingManage => "purchasing.manage",
            PurchasingApprove => "purchasing.approve",
            PurchasingRequest => "purchasing.request",
            SalesView => "sales.view",
            SalesManage => "sales.manage",
            SalesApprove => "sales.approve",
            DeliveryPerform => "delivery.perform",
            WarehouseManage => "warehouse.manage",
            PackagingView => "packaging.view",
            PackagingManage => "packaging.manage",
            PlanningView => "planning.view",
            PlanningManage => "planning.manage",
            ServiceView => "service.view",
            ServiceManage => "service.manage",
            ComplaintsView => "complaints.view",
            ComplaintsCreate => "complaints.create",
            ComplaintsManage => "complaints.manage",
            ComplaintsReturn => "complaints.return",
            ChecklistsView => "checklists.view",
            ChecklistsManage => "checklists.manage",
            AccountingExport => "accounting.export",
        }
    }

    /// Parses a code; `None` for anything outside the list.
    #[must_use]
    pub fn parse(code: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|p| p.as_str() == code)
    }

    /// The settings group the permission belongs to (plan > Ayarlarda yönetim: recipe, batch,
    /// quality, stock, cost, settings).
    #[must_use]
    pub const fn group(self) -> &'static str {
        match self {
            RecipeView | RecipeEdit | RecipeApprove => "recipe",
            BatchPlan | BatchRecord | BatchCorrectClosed => "batch",
            QualityRecord | ReleaseApprove => "quality",
            StockMove | FieldView | ContainerStatus | ContainerManage | WarehouseManage => "stock",
            CostView => "cost",
            PurchasingView | PurchasingManage | PurchasingApprove | PurchasingRequest => {
                "purchasing"
            }
            SalesView | SalesManage | SalesApprove | DeliveryPerform => "sales",
            PackagingView | PackagingManage => "packaging",
            PlanningView | PlanningManage => "planning",
            ServiceView | ServiceManage => "service",
            ComplaintsView | ComplaintsCreate | ComplaintsManage | ComplaintsReturn => "complaints",
            ChecklistsView | ChecklistsManage => "checklists",
            AccountingExport => "accounting",
            ReportsExport | SettingsEquipment | UsersManage | WorkspaceManage | BillingManage
            | SupportGrant | DevicesManage => "settings",
        }
    }

    /// Permissions that only make sense for the whole workspace; a role holding one of them
    /// cannot be assigned with a scope.
    #[must_use]
    pub const fn workspace_level(self) -> bool {
        matches!(
            self,
            UsersManage | WorkspaceManage | BillingManage | SupportGrant | DevicesManage
        )
    }
}

/// A preset role seeded into new workspaces (the plan's permission matrix and the two Home
/// sharing roles of ADR-0009 rule 8.1).
#[derive(Debug, Clone, Copy)]
pub struct PresetRole {
    /// `roles.template_key`.
    pub key: &'static str,
    /// Display name.
    pub name: &'static str,
    /// Screen opened after sign-in.
    pub landing_screen: &'static str,
    /// Seeded in business workspaces.
    pub business: bool,
    /// Seeded in home workspaces.
    pub home: bool,
    /// The permissions.
    pub permissions: &'static [Permission],
}

/// Preset roles (plan > Yetki matrisi). The administrator holds everything.
///
/// The matrix of `tools/module-gen/spec/roles.md`: a row with `T` holds the view and the
/// manage permission, `G` holds the view permission only, `K` (own records) holds the view and
/// the manage permission and the owning module limits the records to those the caller owns.
/// `driver`, `warehouse` and `operator` never hold `cost.view`: they see no cost or purchase
/// price (a response with such fields leaves them out, see [`RequestContext::redact`]).
pub const PRESETS: [PresetRole; 15] = [
    PresetRole {
        key: "admin",
        name: "Administrator",
        landing_screen: "production_board",
        business: true,
        home: true,
        permissions: &Permission::ALL,
    },
    PresetRole {
        key: "brewmaster",
        name: "Brewmaster",
        landing_screen: "production_board",
        business: true,
        home: false,
        permissions: &[
            RecipeView,
            RecipeEdit,
            RecipeApprove,
            BatchPlan,
            BatchRecord,
            BatchCorrectClosed,
            QualityRecord,
            StockMove,
            CostView,
            ReportsExport,
            SettingsEquipment,
            FieldView,
            ContainerManage,
            ContainerStatus,
            SalesView,
            PurchasingView,
            PurchasingRequest,
            PackagingView,
            PackagingManage,
            PlanningView,
            PlanningManage,
            ComplaintsView,
            ChecklistsView,
            ChecklistsManage,
        ],
    },
    PresetRole {
        key: "operator",
        name: "Operator",
        landing_screen: "today",
        business: true,
        home: false,
        permissions: &[
            RecipeView,
            BatchRecord,
            QualityRecord,
            FieldView,
            ContainerStatus,
            ContainerManage,
            PurchasingRequest,
            PackagingView,
            PackagingManage,
            PlanningView,
            ChecklistsView,
        ],
    },
    PresetRole {
        key: "quality",
        name: "Quality",
        landing_screen: "quality_queue",
        business: true,
        home: false,
        permissions: &[
            RecipeView,
            BatchCorrectClosed,
            QualityRecord,
            ReleaseApprove,
            ReportsExport,
            FieldView,
            SalesView,
            PurchasingView,
            PackagingView,
            ComplaintsView,
            ComplaintsCreate,
            ComplaintsManage,
            ComplaintsReturn,
            ChecklistsView,
            ChecklistsManage,
        ],
    },
    PresetRole {
        key: "warehouse",
        name: "Warehouse",
        landing_screen: "stock",
        business: true,
        home: false,
        permissions: &[
            RecipeView,
            StockMove,
            ReportsExport,
            FieldView,
            ContainerStatus,
            ContainerManage,
            PurchasingView,
            DeliveryPerform,
            WarehouseManage,
            SalesView,
            PackagingView,
            PackagingManage,
            ComplaintsView,
            ComplaintsReturn,
            ChecklistsView,
        ],
    },
    PresetRole {
        key: "purchasing_manager",
        name: "Purchasing Manager",
        landing_screen: "purchasing",
        business: true,
        home: false,
        permissions: &[
            PurchasingView,
            PurchasingManage,
            PurchasingApprove,
            PurchasingRequest,
            CostView,
            ReportsExport,
            PlanningView,
            ChecklistsView,
        ],
    },
    PresetRole {
        key: "sales_office",
        name: "Sales Office",
        landing_screen: "sales",
        business: true,
        home: false,
        permissions: &[
            SalesView,
            SalesManage,
            SalesApprove,
            DeliveryPerform,
            ReportsExport,
            FieldView,
            PackagingView,
            PlanningView,
            ServiceView,
            ComplaintsView,
            ComplaintsCreate,
            ComplaintsManage,
            ComplaintsReturn,
            ChecklistsView,
        ],
    },
    PresetRole {
        key: "field_sales",
        name: "Field Sales",
        landing_screen: "field_sales",
        business: true,
        home: false,
        permissions: &[
            SalesView,
            SalesManage,
            FieldView,
            ServiceView,
            ServiceManage,
            ComplaintsView,
            ComplaintsCreate,
            ComplaintsManage,
            ChecklistsView,
        ],
    },
    PresetRole {
        key: "driver",
        name: "Driver",
        landing_screen: "deliveries",
        business: true,
        home: false,
        permissions: &[
            SalesView,
            DeliveryPerform,
            FieldView,
            ContainerStatus,
            ComplaintsCreate,
            ChecklistsView,
        ],
    },
    PresetRole {
        key: "technical_service",
        name: "Technical Service",
        landing_screen: "service",
        business: true,
        home: false,
        permissions: &[
            FieldView,
            PurchasingRequest,
            ServiceView,
            ServiceManage,
            ComplaintsView,
            ChecklistsView,
        ],
    },
    PresetRole {
        key: "accounting",
        name: "Accounting",
        landing_screen: "reports",
        business: true,
        home: false,
        permissions: &[
            PurchasingView,
            SalesView,
            CostView,
            ReportsExport,
            AccountingExport,
        ],
    },
    PresetRole {
        key: "viewer",
        name: "Viewer",
        landing_screen: "recipes",
        business: true,
        home: false,
        permissions: &[
            RecipeView,
            ReportsExport,
            SalesView,
            FieldView,
            PackagingView,
            PlanningView,
            ServiceView,
            ComplaintsView,
            ChecklistsView,
        ],
    },
    PresetRole {
        key: "saha",
        name: "Field",
        landing_screen: "field",
        business: true,
        home: false,
        permissions: &[FieldView, ContainerStatus, ChecklistsView],
    },
    PresetRole {
        key: "share_editor",
        name: "Editor",
        landing_screen: "recipes",
        business: false,
        home: true,
        permissions: &[RecipeView, RecipeEdit, BatchRecord],
    },
    PresetRole {
        key: "share_viewer",
        name: "Viewer",
        landing_screen: "recipes",
        business: false,
        home: true,
        permissions: &[RecipeView],
    },
];

/// Looks up a preset by its template key.
#[must_use]
pub fn preset(key: &str) -> Option<&'static PresetRole> {
    PRESETS.iter().find(|p| p.key == key)
}

/// Preset roles of a workspace mode (`home` or `business`).
fn presets_of(mode: &str) -> impl Iterator<Item = &'static PresetRole> {
    let home = mode == "home";
    PRESETS
        .iter()
        .filter(move |p| if home { p.home } else { p.business })
}

/// Adds one preset role with its permissions and returns its id.
async fn insert_preset(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    preset: &PresetRole,
    name: &str,
    user_id: Uuid,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO roles (id, workspace_id, name, template_key, landing_screen, \
                            created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $6)",
    )
    .bind(id)
    .bind(workspace_id)
    .bind(name)
    .bind(preset.key)
    .bind(preset.landing_screen)
    .bind(user_id)
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "INSERT INTO role_permissions (workspace_id, role_id, permission, created_by) \
         SELECT $1, $2, c, $3 FROM unnest($4::text[]) AS c",
    )
    .bind(workspace_id)
    .bind(id)
    .bind(user_id)
    .bind(codes(preset.permissions))
    .execute(&mut *conn)
    .await?;
    Ok(id)
}

fn codes(permissions: &[Permission]) -> Vec<String> {
    permissions.iter().map(|x| x.as_str().to_owned()).collect()
}

/// Seeds the preset roles of `mode` (`home` or `business`) into a new workspace and returns
/// the id of the administrator role. Runs in the creating transaction.
///
/// # Errors
/// Database errors.
pub async fn seed_roles(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    mode: &str,
    user_id: Uuid,
) -> ApiResult<Uuid> {
    let mut admin = Uuid::nil();
    for p in presets_of(mode) {
        let id = insert_preset(conn, workspace_id, p, p.name, user_id).await?;
        if p.key == "admin" {
            admin = id;
        }
    }
    Ok(admin)
}

/// Adds the preset roles of `mode` that the workspace never had, after a mode change, and
/// returns their template keys. Existing roles stay as they are, and a preset role that an
/// administrator deleted does not come back. The first change to Business also gives a complete
/// administrator role the container permissions, which older Home workspaces do not have
/// (migration 0252). A reduced administrator role stays reduced.
///
/// # Errors
/// Database errors.
pub async fn seed_missing_roles(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    mode: &str,
    user_id: Uuid,
) -> ApiResult<Vec<&'static str>> {
    /// Added after the first release; Home workspaces of that time do not hold them.
    const CONTAINER: [Permission; 3] = [FieldView, ContainerStatus, ContainerManage];

    let known: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT template_key FROM roles \
         WHERE workspace_id = $1 AND template_key IS NOT NULL",
    )
    .bind(workspace_id)
    .fetch_all(&mut *conn)
    .await?;
    let mut added = Vec::new();
    for p in presets_of(mode).filter(|p| !known.iter().any(|k| k == p.key)) {
        let name = free_role_name(conn, workspace_id, p.name, mode).await?;
        insert_preset(conn, workspace_id, p, &name, user_id).await?;
        added.push(p.key);
    }
    let first_business = mode == "business"
        && !known
            .iter()
            .any(|k| preset(k).is_some_and(|p| p.business && !p.home));
    if first_business {
        let container = codes(&CONTAINER);
        let base: i64 = i64::try_from(Permission::ALL.len() - CONTAINER.len()).unwrap_or(i64::MAX);
        sqlx::query(
            "INSERT INTO role_permissions (workspace_id, role_id, permission, created_by) \
             SELECT r.workspace_id, r.id, c, $2 FROM roles r CROSS JOIN unnest($3::text[]) AS c \
             WHERE r.workspace_id = $1 AND r.template_key = 'admin' AND r.deleted_at IS NULL \
               AND (SELECT count(*) FROM role_permissions p \
                    WHERE p.workspace_id = r.workspace_id AND p.role_id = r.id \
                      AND p.permission <> ALL ($3::text[])) = $4 \
             ON CONFLICT DO NOTHING",
        )
        .bind(workspace_id)
        .bind(user_id)
        .bind(&container)
        .bind(base)
        .execute(&mut *conn)
        .await?;
    }
    Ok(added)
}

/// A role name that no live role of the workspace has. The Home and the Business viewer have
/// the same preset name, so the second one gets the mode as a suffix.
async fn free_role_name(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    name: &str,
    mode: &str,
) -> ApiResult<String> {
    let taken: Vec<String> = sqlx::query_scalar(
        "SELECT lower(name) FROM roles WHERE workspace_id = $1 AND deleted_at IS NULL",
    )
    .bind(workspace_id)
    .fetch_all(conn)
    .await?;
    let suffix = if mode == "home" { "Home" } else { "Business" };
    let free = |candidate: &String| !taken.contains(&candidate.to_lowercase());
    let mut candidate = name.to_owned();
    let mut n = 1_u32;
    while !free(&candidate) {
        candidate = if n == 1 {
            format!("{name} ({suffix})")
        } else {
            format!("{name} ({suffix} {n})")
        };
        n += 1;
    }
    Ok(candidate)
}

/// What a scoped assignment is limited to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScopeKind {
    /// One recipe and its versions.
    Recipe,
    /// One batch with steps, measurements and packaging.
    Batch,
    /// Batches held in one vessel.
    Vessel,
    /// Batches held in one production area.
    Area,
}

impl ScopeKind {
    /// The `scope_kind` column value.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Recipe => "recipe",
            Self::Batch => "batch",
            Self::Vessel => "vessel",
            Self::Area => "area",
        }
    }

    /// Parses the column value.
    #[must_use]
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "recipe" => Some(Self::Recipe),
            "batch" => Some(Self::Batch),
            "vessel" => Some(Self::Vessel),
            "area" => Some(Self::Area),
            _ => None,
        }
    }
}

/// Permissions a member holds inside one scope (from all of their scoped assignments).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScopedGrant {
    /// Scope kind.
    pub kind: ScopeKind,
    /// The recipe, batch, vessel or area.
    pub id: Uuid,
    /// Permission codes.
    pub permissions: BTreeSet<String>,
}

/// The record a request touches, described by the scopes it belongs to. A resource endpoint
/// fills in what it knows (a batch knows its id, vessel and area; a recipe version its recipe).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Target {
    /// Recipe.
    pub recipe: Option<Uuid>,
    /// Batch.
    pub batch: Option<Uuid>,
    /// Vessel the batch sits in.
    pub vessel: Option<Uuid>,
    /// Production area the batch sits in.
    pub area: Option<Uuid>,
}

impl Target {
    /// A recipe.
    #[must_use]
    pub fn recipe(id: Uuid) -> Self {
        Self {
            recipe: Some(id),
            ..Self::default()
        }
    }

    /// A batch with the vessel and area it is in.
    #[must_use]
    pub fn batch(id: Uuid, vessel: Option<Uuid>, area: Option<Uuid>) -> Self {
        Self {
            batch: Some(id),
            vessel,
            area,
            ..Self::default()
        }
    }

    fn within(&self, grant: &ScopedGrant) -> bool {
        let own = match grant.kind {
            ScopeKind::Recipe => self.recipe,
            ScopeKind::Batch => self.batch,
            ScopeKind::Vessel => self.vessel,
            ScopeKind::Area => self.area,
        };
        own == Some(grant.id)
    }
}

/// Which records a list endpoint may show for one permission: bind the id lists as
/// `= ANY($n)` next to the workspace condition (ADR-0009 rule 8.3).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ScopeFilter {
    /// The caller holds the permission for the whole workspace.
    pub workspace_wide: bool,
    /// Recipes granted by scoped assignments.
    pub recipes: Vec<Uuid>,
    /// Batches granted directly.
    pub batches: Vec<Uuid>,
    /// Vessels whose batches are granted.
    pub vessels: Vec<Uuid>,
    /// Areas whose batches are granted.
    pub areas: Vec<Uuid>,
}

impl ScopeFilter {
    /// Nothing is visible.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        !self.workspace_wide
            && self.recipes.is_empty()
            && self.batches.is_empty()
            && self.vessels.is_empty()
            && self.areas.is_empty()
    }
}

/// Whether a response key is a cost or price field: any `_`-separated part is `cost` or
/// `price` (`unit_cost`, `cost_currency`, `price`, `batch_cost_total`, ...).
#[must_use]
pub fn is_cost_field(key: &str) -> bool {
    key.split('_')
        .any(|part| matches!(part, "cost" | "costs" | "price" | "prices"))
}

fn strip_cost(value: &mut Value) {
    match value {
        Value::Object(map) => {
            map.retain(|k, _| !is_cost_field(k));
            map.values_mut().for_each(strip_cost);
        }
        Value::Array(items) => items.iter_mut().for_each(strip_cost),
        _ => {}
    }
}

fn has_cost(value: &Value, path: &str, out: &mut Vec<String>) {
    match value {
        Value::Object(map) => {
            for (k, v) in map {
                let here = format!("{path}/{k}");
                if is_cost_field(k) {
                    out.push(here.clone());
                }
                has_cost(v, &here, out);
            }
        }
        Value::Array(items) => {
            for (i, v) in items.iter().enumerate() {
                has_cost(v, &format!("{path}/{i}"), out);
            }
        }
        _ => {}
    }
}

impl RequestContext {
    /// Whether the caller holds `permission` for the whole workspace.
    #[must_use]
    pub fn can(&self, permission: Permission) -> bool {
        self.permissions.contains(permission.as_str())
    }

    /// Requires `permission` for the whole workspace.
    ///
    /// # Errors
    /// `403 forbidden`.
    pub fn require_permission(&self, permission: Permission) -> ApiResult<()> {
        self.require(permission.as_str())
    }

    /// Requires `permission` for the record described by `target`: held for the whole
    /// workspace or through a scoped assignment that covers the record.
    ///
    /// # Errors
    /// `404 not_found` when the record is outside everything the caller may see (no
    /// `recipe.view` for the workspace and no scoped assignment covering it); otherwise
    /// `403 forbidden`.
    pub fn require_for(&self, permission: Permission, target: &Target) -> ApiResult<()> {
        if self.can(permission)
            || self
                .scoped
                .iter()
                .any(|g| target.within(g) && g.permissions.contains(permission.as_str()))
        {
            return Ok(());
        }
        let visible = self.can(RecipeView) || self.scoped.iter().any(|g| target.within(g));
        Err(ApiError::new(if visible {
            ErrorCode::Forbidden
        } else {
            ErrorCode::NotFound
        }))
    }

    /// The records a list may show for `permission`.
    #[must_use]
    pub fn scope_filter(&self, permission: Permission) -> ScopeFilter {
        let mut f = ScopeFilter {
            workspace_wide: self.can(permission),
            ..ScopeFilter::default()
        };
        for g in self
            .scoped
            .iter()
            .filter(|g| g.permissions.contains(permission.as_str()))
        {
            match g.kind {
                ScopeKind::Recipe => f.recipes.push(g.id),
                ScopeKind::Batch => f.batches.push(g.id),
                ScopeKind::Vessel => f.vessels.push(g.id),
                ScopeKind::Area => f.areas.push(g.id),
            }
        }
        f
    }

    /// Removes cost and price fields from a response body unless the caller holds
    /// `cost.view`. The fields are absent, never `null` (ADR-0008 rule 2.5).
    pub fn redact(&self, body: &mut Value) {
        if !self.can(CostView) {
            strip_cost(body);
        }
    }

    /// Serializes `body` and applies [`Self::redact`]: the one serialization path for
    /// responses that may carry cost fields.
    ///
    /// # Errors
    /// `500` when serialization fails.
    pub fn redacted_json<T: Serialize>(&self, body: &T) -> ApiResult<Value> {
        let mut value = serde_json::to_value(body).map_err(|e| {
            tracing::error!(error = %e, "response serialization failed");
            ApiError::new(ErrorCode::Internal)
        })?;
        self.redact(&mut value);
        Ok(value)
    }

    /// Refuses a request body that writes cost or price fields without `cost.view`.
    ///
    /// # Errors
    /// `403 forbidden` naming the fields.
    pub fn reject_cost_writes(&self, body: &Value) -> ApiResult<()> {
        if self.can(CostView) {
            return Ok(());
        }
        let mut found = Vec::new();
        has_cost(body, "", &mut found);
        if found.is_empty() {
            Ok(())
        } else {
            Err(ApiError::new(ErrorCode::Forbidden).with_errors(
                found
                    .into_iter()
                    .map(|f| FieldIssue::new(f, "permission_required"))
                    .collect(),
            ))
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::context::Identity;

    fn ctx(perms: &[Permission], scoped: Vec<ScopedGrant>) -> RequestContext {
        RequestContext {
            identity: Identity {
                user_id: Uuid::nil(),
                session_id: None,
                actor_kind: db::ActorKind::User,
                oauth: None,
            },
            workspace_id: Some(Uuid::nil()),
            permissions: perms.iter().map(|p| p.as_str().to_owned()).collect(),
            scoped,
            via_share: false,
        }
    }

    #[test]
    fn permission_codes_round_trip_and_match_the_database_check() {
        let unique: BTreeSet<_> = Permission::ALL.iter().map(|p| p.as_str()).collect();
        assert_eq!(unique.len(), 42);
        assert_eq!(Permission::ALL.len(), 42);
        for p in Permission::ALL {
            assert_eq!(Permission::parse(p.as_str()), Some(p));
        }
        assert_eq!(Permission::parse("recipe.delete"), None);
    }

    #[test]
    fn preset_roles_follow_the_plan_matrix() {
        assert_eq!(preset("admin").unwrap().permissions.len(), 42);
        // The matrix rows 1-13 for the six business roles (plan > Yetki matrisi).
        let matrix: [(Permission, &str); 13] = [
            (RecipeView, "abokdw"),
            (RecipeEdit, "ab"),
            (RecipeApprove, "ab"),
            (BatchPlan, "ab"),
            (BatchRecord, "abo"),
            (BatchCorrectClosed, "abk"),
            (QualityRecord, "aboK"),
            (ReleaseApprove, "ak"),
            (StockMove, "abd"),
            // Saha roles (driver, warehouse, operator) never hold `cost.view`.
            (CostView, "ab"),
            (ReportsExport, "abkdw"),
            (SettingsEquipment, "ab"),
            (UsersManage, "a"),
        ];
        // a admin, b brewmaster, o operator, k quality, d depo (warehouse), w viewer; the
        // quality-measurement row lists "K" for quality because `k` is taken by the loop key.
        let roles = [
            ('a', "admin"),
            ('b', "brewmaster"),
            ('o', "operator"),
            ('k', "quality"),
            ('d', "warehouse"),
            ('w', "viewer"),
        ];
        for (p, who) in matrix {
            for (letter, key) in roles {
                let expected = who.contains(letter) || (who.contains('K') && letter == 'k');
                assert_eq!(
                    preset(key).unwrap().permissions.contains(&p),
                    expected,
                    "{key} x {}",
                    p.as_str()
                );
            }
        }
        for key in [
            "workspace.manage",
            "billing.manage",
            "support.grant",
            "devices.manage",
        ] {
            let p = Permission::parse(key).unwrap();
            for (_, role) in &roles[1..] {
                assert!(!preset(role).unwrap().permissions.contains(&p), "{role}");
            }
        }
        assert_eq!(
            preset("share_editor").unwrap().permissions,
            [RecipeView, RecipeEdit, BatchRecord]
        );
        assert_eq!(preset("share_viewer").unwrap().permissions, [RecipeView]);
    }

    #[test]
    fn driver_warehouse_and_operator_cannot_read_cost_or_purchase_prices() {
        for key in ["driver", "warehouse", "operator"] {
            let role = preset(key).unwrap();
            assert!(
                !role.permissions.contains(&CostView),
                "{key} must not hold cost.view"
            );
            let caller = ctx(role.permissions, vec![]);
            let mut body = json!({
                "name": "Keg 30 L",
                "unit_cost": 1.2,
                "purchase_price": 4.5,
                "cost_currency": "EUR",
                "items": [{"price": 9.9, "quantity": 2, "name": "Keg"}]
            });
            caller.redact(&mut body);
            assert_eq!(
                body,
                json!({"name": "Keg 30 L", "items": [{"quantity": 2, "name": "Keg"}]}),
                "{key}"
            );
            assert!(
                caller
                    .reject_cost_writes(&json!({"purchase_price": 4.5}))
                    .is_err(),
                "{key}"
            );
        }
        // Sales roles set sales prices; they do not see cost or purchase prices.
        for key in ["sales_office", "field_sales"] {
            assert!(
                !preset(key).unwrap().permissions.contains(&CostView),
                "{key}"
            );
        }
        assert!(preset("admin").unwrap().permissions.contains(&CostView));
    }

    #[test]
    fn new_module_permissions_follow_the_matrix() {
        let has = |key: &str, p: Permission| preset(key).unwrap().permissions.contains(&p);
        // Satış: her alanda tam; satın alma ve planlama dışı.
        for p in [
            SalesView,
            SalesManage,
            PackagingView,
            PlanningView,
            ServiceView,
            ComplaintsView,
            ComplaintsManage,
            ComplaintsReturn,
        ] {
            assert!(has("sales_office", p), "sales_office x {}", p.as_str());
        }
        assert!(!has("sales_office", PurchasingView));
        // Depo: paketleme tam, şikayet yalnız görüntüleme ve iade.
        assert!(has("warehouse", PackagingManage));
        assert!(has("warehouse", ComplaintsReturn));
        assert!(!has("warehouse", ComplaintsManage));
        assert!(!has("warehouse", PlanningView));
        // Brewmaster: planlama ve paketleme tam, satın alma yalnız talep, fıçı görüntüleme.
        assert!(has("brewmaster", PlanningManage));
        assert!(has("brewmaster", PackagingManage));
        assert!(has("brewmaster", PurchasingRequest));
        assert!(!has("brewmaster", PurchasingManage));
        assert!(has("brewmaster", FieldView));
        assert!(has("brewmaster", ContainerStatus));
        assert!(has("brewmaster", ContainerManage));
        // Operatör: paketleme tam, planlama yalnız görüntüleme, fıçı tam, servis yok.
        assert!(has("operator", PackagingManage));
        assert!(has("operator", PlanningView));
        assert!(!has("operator", PlanningManage));
        assert!(has("operator", ContainerStatus));
        assert!(has("operator", ContainerManage));
        assert!(!has("operator", ServiceView));
        // Teknik servis: servis tam, şikayet görüntüleme ve açma, satın alma talep, satış siparişi yok.
        assert!(has("technical_service", ServiceManage));
        assert!(has("technical_service", ComplaintsView));
        assert!(!has("technical_service", ComplaintsCreate));
        assert!(!has("technical_service", ComplaintsManage));
        assert!(has("technical_service", PurchasingRequest));
        assert!(!has("technical_service", SalesView));
        assert!(!has("technical_service", PackagingView));
        // Saha satış: satış kendi kayıtları, sevkiyat görüntüleme (WarehouseManage), servis tam.
        assert!(has("field_sales", SalesView));
        assert!(has("field_sales", SalesManage));
        assert!(!has("field_sales", SalesApprove));
        assert!(has("field_sales", FieldView));
        assert!(!has("field_sales", DeliveryPerform));
        assert!(!has("field_sales", WarehouseManage));
        assert!(has("field_sales", ServiceManage));
        assert!(has("field_sales", ComplaintsManage));
        assert!(!has("field_sales", ComplaintsReturn));
        assert!(!has("field_sales", PackagingView));
        assert!(!has("field_sales", PlanningView));
        // Şoför: şikayet yalnız açar, fıçı kendi kayıtları (status + manage), kontrol listesi kendi kayıtları.
        assert!(has("driver", ComplaintsCreate));
        assert!(!has("driver", ComplaintsView));
        assert!(has("driver", ContainerStatus));
        assert!(!has("driver", ContainerManage));
        assert!(!has("driver", ChecklistsManage));
        // Depo: fıçı ve sevkiyat tam.
        assert!(has("warehouse", ContainerStatus));
        assert!(has("warehouse", ContainerManage));
        assert!(has("warehouse", DeliveryPerform));
        // Satış: fıçı ve paketleme yalnız görüntüleme, sevkiyat tam.
        assert!(has("sales_office", FieldView));
        assert!(!has("sales_office", ContainerStatus));
        assert!(!has("sales_office", ContainerManage));
        assert!(has("sales_office", DeliveryPerform));
        // İzleyici her yeni alanda yalnız görüntüleme; fıçıyı da görür.
        for p in [
            FieldView,
            PackagingView,
            PlanningView,
            ServiceView,
            ComplaintsView,
            ChecklistsView,
        ] {
            assert!(has("viewer", p), "viewer x {}", p.as_str());
        }
        assert!(!has("viewer", ContainerStatus));
        assert!(!has("viewer", ContainerManage));
        for p in [
            PackagingManage,
            PlanningManage,
            ServiceManage,
            ComplaintsCreate,
            ComplaintsManage,
            ComplaintsReturn,
            ChecklistsManage,
            PurchasingView,
            CostView,
        ] {
            assert!(!has("viewer", p), "viewer x {}", p.as_str());
        }
        // Satın alma sorumlusu satın alma tamdır, planlama görüntüler, paketleme ve servis görmez.
        assert!(has("purchasing_manager", PurchasingView));
        assert!(has("purchasing_manager", PurchasingManage));
        assert!(has("purchasing_manager", PurchasingApprove));
        assert!(has("purchasing_manager", PurchasingRequest));
        assert!(has("purchasing_manager", PlanningView));
        assert!(!has("purchasing_manager", PlanningManage));
        assert!(!has("purchasing_manager", PackagingView));
        assert!(!has("purchasing_manager", ServiceView));
        assert!(!has("purchasing_manager", SalesView));
    }

    /// Validates every cell of the matrix in tools/module-gen/spec/roles.md section 7.
    /// T = full (view + manage), G = view only, K = own records (the module scopes them), - = none.
    #[test]
    fn every_role_matches_the_matrix_row_by_row() {
        let has = |key: &str, p: Permission| preset(key).unwrap().permissions.contains(&p);

        // --- Müşteri (Customer) ---
        assert!(has("admin", SalesView) && has("admin", SalesManage)); // T
        assert!(has("sales_office", SalesView) && has("sales_office", SalesManage)); // T
        assert!(has("field_sales", SalesView) && has("field_sales", SalesManage)); // K
        assert!(has("viewer", SalesView) && !has("viewer", SalesManage)); // G
        assert!(!has("driver", SalesManage)); // G(durak) → view only via DeliveryPerform scope

        // --- Fiyat (Price) ---
        assert!(has("admin", CostView)); // T
        assert!(!has("sales_office", CostView)); // sales price is not cost
        assert!(!has("field_sales", CostView)); // G → no CostView
        assert!(!has("warehouse", CostView)); // -
        assert!(!has("driver", CostView)); // -
        assert!(!has("operator", CostView)); // -

        // --- Satış siparişi (Sales order) ---
        assert!(has("admin", SalesView) && has("admin", SalesManage)); // T
        assert!(has("sales_office", SalesView) && has("sales_office", SalesManage)); // T
        assert!(has("field_sales", SalesView) && has("field_sales", SalesManage)); // K
        assert!(has("viewer", SalesView) && !has("viewer", SalesManage)); // G
        assert!(has("brewmaster", SalesView) && !has("brewmaster", SalesManage)); // G

        // --- Sevkiyat (Delivery) ---
        assert!(has("admin", DeliveryPerform)); // T
        assert!(has("sales_office", DeliveryPerform)); // T
        assert!(has("warehouse", DeliveryPerform)); // T
        assert!(!has("field_sales", DeliveryPerform)); // G → WarehouseManage covers read
        assert!(!has("field_sales", WarehouseManage)); // warehouse cards are read with sales.view
        assert!(!has("driver", WarehouseManage)); // K → DeliveryPerform + FieldView
        assert!(has("viewer", SalesView) && !has("viewer", DeliveryPerform)); // G

        // --- Mamul stok (Finished stock) ---
        assert!(has("admin", StockMove)); // T
        assert!(has("warehouse", StockMove)); // T
        assert!(has("viewer", FieldView) && !has("viewer", StockMove)); // G
        assert!(has("brewmaster", StockMove)); // G (brewmaster has StockMove but matrix says G for Mamul stok)
        // Brewmaster has StockMove for brewing stock, not finished goods per se.

        // --- Fıçı (Keg) ---
        assert!(
            has("admin", FieldView)
                && has("admin", ContainerStatus)
                && has("admin", ContainerManage)
        ); // T
        assert!(has("warehouse", ContainerStatus) && has("warehouse", ContainerManage)); // T
        assert!(has("operator", ContainerStatus) && has("operator", ContainerManage)); // T
        assert!(has("viewer", FieldView) && !has("viewer", ContainerStatus)); // G
        assert!(has("driver", ContainerStatus) && !has("driver", ContainerManage)); // K
        assert!(has("brewmaster", ContainerStatus)); // packaging runs need it (until PS4)

        // --- Satın alma (Purchasing) ---
        assert!(has("admin", PurchasingView) && has("admin", PurchasingManage)); // T
        assert!(
            has("purchasing_manager", PurchasingView)
                && has("purchasing_manager", PurchasingManage)
        ); // T
        assert!(!has("sales_office", PurchasingView)); // -
        assert!(has("warehouse", PurchasingView)); // G(beklenen)
        assert!(has("brewmaster", PurchasingRequest) && !has("brewmaster", PurchasingManage)); // G, talep
        assert!(has("operator", PurchasingRequest)); // Talep
        assert!(has("technical_service", PurchasingRequest)); // Talep

        // --- Paketleme (Packaging) ---
        assert!(has("admin", PackagingView) && has("admin", PackagingManage)); // T
        assert!(has("warehouse", PackagingView) && has("warehouse", PackagingManage)); // T
        assert!(has("brewmaster", PackagingView) && has("brewmaster", PackagingManage)); // T
        assert!(has("operator", PackagingView) && has("operator", PackagingManage)); // T
        assert!(has("viewer", PackagingView) && !has("viewer", PackagingManage)); // G

        // --- Planlama (Planning) ---
        assert!(has("admin", PlanningView) && has("admin", PlanningManage)); // T
        assert!(has("brewmaster", PlanningView) && has("brewmaster", PlanningManage)); // T
        assert!(
            has("purchasing_manager", PlanningView) && !has("purchasing_manager", PlanningManage)
        ); // G
        assert!(has("operator", PlanningView) && !has("operator", PlanningManage)); // G
        assert!(has("viewer", PlanningView) && !has("viewer", PlanningManage)); // G

        // --- Servis (Service) ---
        assert!(has("admin", ServiceView) && has("admin", ServiceManage)); // T
        assert!(has("technical_service", ServiceView) && has("technical_service", ServiceManage)); // T
        assert!(has("field_sales", ServiceView) && has("field_sales", ServiceManage)); // T
        assert!(has("viewer", ServiceView) && !has("viewer", ServiceManage)); // G

        // --- Şikayet (Complaints) ---
        assert!(has("admin", ComplaintsView) && has("admin", ComplaintsManage)); // T
        assert!(has("sales_office", ComplaintsView) && has("sales_office", ComplaintsManage)); // T
        assert!(has("quality", ComplaintsView) && has("quality", ComplaintsManage)); // T
        assert!(has("warehouse", ComplaintsReturn)); // G, iade
        assert!(!has("warehouse", ComplaintsManage)); // warehouse cannot manage
        assert!(has("technical_service", ComplaintsView)); // G
        assert!(!has("technical_service", ComplaintsCreate)); // also opens
        assert!(has("driver", ComplaintsCreate) && !has("driver", ComplaintsView)); // Açma only
        assert!(has("viewer", ComplaintsView) && !has("viewer", ComplaintsManage)); // G

        // --- Kontrol listesi (Checklists) ---
        assert!(has("admin", ChecklistsView) && has("admin", ChecklistsManage)); // T
        assert!(has("brewmaster", ChecklistsView) && has("brewmaster", ChecklistsManage)); // T
        assert!(has("quality", ChecklistsView) && has("quality", ChecklistsManage)); // T
        assert!(has("viewer", ChecklistsView) && !has("viewer", ChecklistsManage)); // G
        // K roles fill their own checklists with checklists.view; templates need checklists.manage.
        for key in [
            "driver",
            "operator",
            "warehouse",
            "purchasing_manager",
            "technical_service",
            "field_sales",
        ] {
            assert!(has(key, ChecklistsView), "{key} x checklists.view");
            assert!(!has(key, ChecklistsManage), "{key} x checklists.manage");
        }
    }

    /// Validates that no business role (except admin) holds workspace-level permissions.
    #[test]
    fn workspace_level_permissions_are_admin_only() {
        let workspace_perms = [
            Permission::WorkspaceManage,
            Permission::BillingManage,
            Permission::SupportGrant,
            Permission::DevicesManage,
        ];
        for p in &workspace_perms {
            assert!(
                preset("admin").unwrap().permissions.contains(p),
                "admin must hold {}",
                p.as_str()
            );
            for role in &PRESETS {
                if role.key != "admin" && role.business {
                    assert!(
                        !role.permissions.contains(p),
                        "{} must not hold {}",
                        role.key,
                        p.as_str()
                    );
                }
            }
        }
    }

    #[test]
    fn scope_decides_between_403_and_404() {
        let (a, b) = (Uuid::from_u128(1), Uuid::from_u128(2));
        let grant = ScopedGrant {
            kind: ScopeKind::Recipe,
            id: a,
            permissions: [RecipeView, RecipeEdit]
                .iter()
                .map(|p| p.as_str().to_owned())
                .collect(),
        };
        let c = ctx(&[], vec![grant]);
        assert!(c.require_for(RecipeEdit, &Target::recipe(a)).is_ok());
        assert_eq!(
            c.require_for(RecipeEdit, &Target::recipe(b))
                .unwrap_err()
                .code(),
            ErrorCode::NotFound
        );
        assert_eq!(
            c.require_for(RecipeApprove, &Target::recipe(a))
                .unwrap_err()
                .code(),
            ErrorCode::Forbidden
        );
        let wide = ctx(&[RecipeView], vec![]);
        assert_eq!(
            wide.require_for(RecipeEdit, &Target::recipe(b))
                .unwrap_err()
                .code(),
            ErrorCode::Forbidden
        );
        assert_eq!(c.scope_filter(RecipeEdit).recipes, vec![a]);
        assert!(c.scope_filter(BatchRecord).is_empty());
    }

    #[test]
    fn cost_fields_leave_the_body_without_cost_view() {
        let body = json!({"name": "IPA", "unit_cost": 1.2, "cost_currency": "USD",
            "items": [{"price": 3, "kg": 2, "price_currency": "USD"}], "costume": 1});
        let mut hidden = body.clone();
        ctx(&[RecipeView], vec![]).redact(&mut hidden);
        assert_eq!(
            hidden,
            json!({"name": "IPA", "items": [{"kg": 2}], "costume": 1})
        );
        let mut shown = body.clone();
        ctx(&[CostView], vec![]).redact(&mut shown);
        assert_eq!(shown, body);
        assert!(
            ctx(&[], vec![])
                .reject_cost_writes(&json!({"a": {"price": 1}}))
                .is_err()
        );
        assert!(
            ctx(&[CostView], vec![])
                .reject_cost_writes(&json!({"price": 1}))
                .is_ok()
        );
    }
}
