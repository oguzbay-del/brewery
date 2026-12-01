# Recipe scaling preview

The sheet reads the selected recipe version and sends one `batch_volume_l` value to the scale preview endpoint. The API accepts liters only. It also accepts a `factor`, but this sheet does not calculate the factor.

The server returns the scaled ingredient lines and an optional calculation summary. The sheet does not calculate or round ingredient amounts. The API contract does not define scaling rounding rules or support equipment and efficiency adjustments.

The API mapping rejects malformed successful responses instead of rendering partial data. The sheet distinguishes access denial, invalid targets, transient errors, retry, and empty ingredient results.

The sheet does not save a version. The host receives an isolated preview and a stable idempotency key through `onApply`. The key stays stable when the host retries the same apply intent. The host must use its own draft-patch API and idempotency behavior. The host must not apply the preview to an approved version.
