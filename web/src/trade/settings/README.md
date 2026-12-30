# Trade settings

## What it does

Three read lists of the trade module: purchase items, warehouses and finished product cards.
The screen shows one list at a time. Each list has its own loading, empty, error and
permission view.

## Rule of the Kit

Outside `src/kit/` the screens use no native control, list, table or heading. They use
`SearchField` and `Button` from the Kit. A record of a list is a block of labelled values,
not an HTML table.

## Text

All user-visible text comes from `texts.ts`, which holds Turkish and English side by side.
The screens read the text with `useTradeSettingsText()` and `useTradeSettingsLocale()`.
`texts.test.ts` checks that both languages fill the same keys.

## Route wiring

The shell route table adds the entries of this feature with one call:

```tsx
...tradeSettingsRoutes(hasPermission),
```

`tradeSettingsRoutes` returns one entry for the path `/trade/settings`. The entry carries
`modes: ['business']`, so the route and the navigation entry stay out in the other modes. It
returns an empty list for a member without `purchasing.view`. The text key of the navigation
label is `ui.trade.settings.title`, and the shell text catalog holds that key in Turkish and in
English.

`tradeSettingsRoutePermissions(hasPermission)` maps the permission check onto the three props of
the route: `purchasing.view`, `cost.view` and `sales.view`.
