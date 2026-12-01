# Style guide comparison

The screen reads two style guide ranges and a stored recipe calculation summary. It does not calculate
whether a recipe fits a range. The style API does not provide a fit evaluation, so the host formats
and presents the server values and ranges without a fit claim.

Guide, style and recipe requests are cancelled when their selection changes or the screen closes.
The host supplies all visible text and metric formatting through `StyleComparisonLabels`.
