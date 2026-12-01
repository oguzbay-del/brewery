# Recipe scaling preview

The sheet reads the selected recipe version and sends one `batch_volume_l` value to the scale preview endpoint. The API accepts liters only. It also accepts a `factor`, but this sheet does not calculate the factor.

The server returns the scaled ingredient lines and an optional calculation summary. The sheet does not calculate or round ingredient amounts. The API contract does not define scaling rounding rules or support equipment and efficiency adjustments.

The sheet does not save a version. The host can pass the preview to its draft-patch handler through `onApply`. The host must not apply the preview to an approved version.
