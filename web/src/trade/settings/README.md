# Trade settings

## What it does

Read lists of the trade module: purchase items, warehouses and finished product cards. The
screen shows one list at a time and only the lists that the member may read
(`purchasing.view`, `sales.view`).

## Route

`#/settings/trade` (screen key `TRADE` in `shell/navigation.ts`), module `production`, Business
mode. The Settings page links to it.

## Text

All user-visible text comes from `texts.ts` (Turkish and English). `texts.test.ts` checks that
both languages fill the same keys. The navigation label is `ui.nav.settings_trade` in the text
catalog.
