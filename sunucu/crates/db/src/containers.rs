//! Container data types shared by the database and API crates.

use serde::{Deserialize, Serialize};

/// The lifecycle state stored in container.status.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ContainerStatus {
    /// Clean and ready for use.
    Clean,
    /// Filled and in circulation.
    Filled,
    /// Temporarily outside the production site.
    Out,
    /// Used and awaiting cleaning.
    Dirty,
    /// Under maintenance; cannot be filled.
    Maintenance,
    /// Permanently retired; cannot be filled.
    Retired,
    /// Scanned into the load of a trip.
    Allocated,
    /// On the vehicle.
    OnVehicle,
    /// At a customer.
    WithCustomer,
    /// Empty, on the way back.
    Returning,
    /// Lost, with an approval; cannot be filled.
    Lost,
}

impl ContainerStatus {
    /// All accepted database values, in stable API order.
    pub const ALL: &'static [Self] = &[
        Self::Clean,
        Self::Filled,
        Self::Out,
        Self::Dirty,
        Self::Maintenance,
        Self::Retired,
        Self::Allocated,
        Self::OnVehicle,
        Self::WithCustomer,
        Self::Returning,
        Self::Lost,
    ];

    /// Returns the database representation.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Clean => "clean",
            Self::Filled => "filled",
            Self::Out => "out",
            Self::Dirty => "dirty",
            Self::Maintenance => "maintenance",
            Self::Retired => "retired",
            Self::Allocated => "allocated",
            Self::OnVehicle => "on_vehicle",
            Self::WithCustomer => "with_customer",
            Self::Returning => "returning",
            Self::Lost => "lost",
        }
    }

    /// Parses a database value. Unknown values are not silently mapped to a state.
    #[must_use]
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "clean" => Some(Self::Clean),
            "filled" => Some(Self::Filled),
            "out" => Some(Self::Out),
            "dirty" => Some(Self::Dirty),
            "maintenance" => Some(Self::Maintenance),
            "retired" => Some(Self::Retired),
            "allocated" => Some(Self::Allocated),
            "on_vehicle" => Some(Self::OnVehicle),
            "with_customer" => Some(Self::WithCustomer),
            "returning" => Some(Self::Returning),
            "lost" => Some(Self::Lost),
            _ => None,
        }
    }

    /// Whether a fill from this state is refused: only a clean container is filled. `Filled` has
    /// its own answer.
    #[must_use]
    pub const fn blocks_fill(self) -> bool {
        !matches!(self, Self::Clean | Self::Filled)
    }

    /// Whether only a shipment, a return or a loss changes this state.
    #[must_use]
    pub const fn is_tracked(self) -> bool {
        matches!(
            self,
            Self::Allocated | Self::OnVehicle | Self::WithCustomer | Self::Returning | Self::Lost
        )
    }
}

/// The two independent references that identify the latest container fill.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ContainerFillReferences {
    /// Packaging run line that produced the fill.
    pub last_fill_line_id: Option<uuid::Uuid>,
    /// Traceable stock lot used for recall.
    pub last_lot_id: Option<uuid::Uuid>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_values_round_trip() {
        for status in ContainerStatus::ALL {
            assert_eq!(ContainerStatus::parse(status.as_str()), Some(*status));
        }
        assert!(ContainerStatus::parse("unknown").is_none());
    }

    #[test]
    fn unsafe_states_block_filling() {
        assert!(ContainerStatus::Dirty.blocks_fill());
        assert!(ContainerStatus::Maintenance.blocks_fill());
        assert!(ContainerStatus::Retired.blocks_fill());
        assert!(!ContainerStatus::Clean.blocks_fill());
        assert!(ContainerStatus::Out.blocks_fill());
        assert!(ContainerStatus::Lost.blocks_fill());
        assert!(ContainerStatus::WithCustomer.blocks_fill());
        assert!(!ContainerStatus::Filled.blocks_fill());
    }
}
