//! The day by day balance of the finished stock of one product (PS13, #2277). Only sums and
//! dates: the formulas of the beer stay in the engine.
//!
//! The first lot to expire goes out first. A demand that the stock does not meet on its day waits
//! and takes the next goods that arrive.

use std::collections::BTreeSet;

use chrono::{Days, NaiveDate};

/// Packages with the last day on which they can go out.
pub(crate) type Stock = (Option<NaiveDate>, i64);
/// Packages that arrive or leave on a day.
pub(crate) type Flow = (NaiveDate, i64);

/// What is known about the goods of a product.
#[derive(Debug, Clone, Default)]
pub(crate) struct Goods {
    pub stock: Vec<Stock>,
    pub supply: Vec<Flow>,
    /// In the order in which they are served on one day.
    pub demand: Vec<Flow>,
}

/// The balance at the end of a day on which something changes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Balance {
    pub day: NaiveDate,
    /// Packages that no demand up to this day needs.
    pub free: i64,
    /// Packages that demands up to this day still miss.
    pub missing: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Outcome {
    /// By day; the first one is today.
    pub days: Vec<Balance>,
    /// For each demand: packages that were not there on its day.
    pub short: Vec<i64>,
}

impl Outcome {
    /// The balance at the end of `day`; days before today give today.
    pub fn at(&self, day: NaiveDate) -> Balance {
        let i = self.days.partition_point(|b| b.day <= day);
        self.days[i.saturating_sub(1)]
    }
}

pub(crate) fn run(today: NaiveDate, goods: &Goods) -> Outcome {
    let mut days: BTreeSet<NaiveDate> = BTreeSet::from([today]);
    days.extend(goods.supply.iter().map(|f| f.0.max(today)));
    days.extend(goods.demand.iter().map(|f| f.0.max(today)));
    days.extend(
        goods
            .stock
            .iter()
            .filter_map(|s| s.0?.checked_add_days(Days::new(1)))
            .filter(|d| *d > today),
    );
    let mut stock = goods.stock.clone();
    stock.sort_by_key(|s| (s.0.is_none(), s.0));
    let mut order: Vec<usize> = (0..goods.demand.len()).collect();
    order.sort_by_key(|i| goods.demand[*i].0.max(today));
    let mut order = order.into_iter().peekable();
    let mut waiting: Vec<(usize, i64)> = Vec::new();
    let mut short = vec![0; goods.demand.len()];
    let mut out = Vec::with_capacity(days.len());
    for day in days {
        stock.retain(|s| s.0.is_none_or(|last| last >= day) && s.1 > 0);
        for (_, n) in goods.supply.iter().filter(|f| f.0.max(today) == day) {
            stock.push((None, *n));
        }
        let first_new = waiting.len();
        while let Some(i) = order.next_if(|i| goods.demand[*i].0.max(today) == day) {
            waiting.push((i, goods.demand[i].1));
        }
        for (_, need) in &mut waiting {
            for (_, n) in &mut stock {
                let take = (*need).min(*n);
                *need -= take;
                *n -= take;
            }
        }
        for (i, need) in &waiting[first_new..] {
            short[*i] = *need;
        }
        waiting.retain(|w| w.1 > 0);
        out.push(Balance {
            day,
            free: stock.iter().map(|s| s.1).sum(),
            missing: waiting.iter().map(|w| w.1).sum(),
        });
    }
    Outcome { days: out, short }
}

/// Whether `quantity` more packages can go out on `day` and no known demand misses more.
pub(crate) fn fits(
    today: NaiveDate,
    goods: &Goods,
    before: &Outcome,
    (day, quantity): Flow,
) -> bool {
    let mut with = goods.clone();
    with.demand.push((day, quantity));
    let after = run(today, &with);
    let (extra, known) = after.short.split_last().unwrap_or((&0, &[]));
    *extra == 0 && known == before.short
}

/// The most packages that can be promised for `day`.
pub(crate) fn promisable(today: NaiveDate, goods: &Goods, before: &Outcome, day: NaiveDate) -> i64 {
    let (mut yes, mut no) = (0, before.at(day).free + 1);
    while no - yes > 1 {
        let mid = yes + (no - yes) / 2;
        if fits(today, goods, before, (day, mid)) {
            yes = mid;
        } else {
            no = mid;
        }
    }
    yes
}

/// The first day on which `quantity` more packages can go out, or `None`.
pub(crate) fn earliest(
    today: NaiveDate,
    goods: &Goods,
    before: &Outcome,
    quantity: i64,
) -> Option<NaiveDate> {
    // The answer can only change on a day on which goods arrive.
    let mut days: BTreeSet<NaiveDate> = goods.supply.iter().map(|f| f.0.max(today)).collect();
    days.insert(today);
    days.into_iter()
        .find(|day| fits(today, goods, before, (*day, quantity)))
}

/// Goods that arrive this many days after a gap close it: the order waits for them, and a second
/// brew for the same gap would only be too much beer.
const SOON_DAYS: i64 = 7;

/// A gap that a new brew can close.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Gap {
    /// The first day of the gap.
    pub since: NaiveDate,
    /// Packages that close it until the end of the balance.
    pub quantity: i64,
}

/// Compares the balance from `from` (the first day on which a new brew can be ready) with the
/// minimum stock. `undated` packages are on their way and close a part of the gap.
pub(crate) fn gap(
    outcome: &Outcome,
    supply: &[Flow],
    minimum: i64,
    undated: i64,
    from: Option<NaiveDate>,
) -> Option<Gap> {
    // A balance holds until the next one; before `from` a new brew cannot help.
    let soon = |day: NaiveDate| -> i64 {
        supply
            .iter()
            .filter(|f| f.0 > day && (f.0 - day).num_days() <= SOON_DAYS)
            .map(|f| f.1)
            .sum()
    };
    let lack = |b: &Balance| {
        minimum + b.missing - b.free - undated - soon(from.map_or(b.day, |f| b.day.max(f)))
    };
    let start = from.map_or(0, |from| {
        outcome
            .days
            .partition_point(|b| b.day <= from)
            .saturating_sub(1)
    });
    let first = (start..outcome.days.len()).find(|i| lack(&outcome.days[*i]) > 0)?;
    // The gap can be older than the first day that a brew can help.
    let since = (0..=first)
        .rev()
        .take_while(|i| lack(&outcome.days[*i]) > 0)
        .last()?;
    Some(Gap {
        since: outcome.days[since].day,
        quantity: outcome.days[first..].iter().map(lack).max()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(n: u64) -> NaiveDate {
        NaiveDate::from_ymd_opt(2027, 1, 4).expect("date") + Days::new(n)
    }

    fn goods(stock: &[Stock], supply: &[Flow], demand: &[Flow]) -> Goods {
        Goods {
            stock: stock.to_vec(),
            supply: supply.to_vec(),
            demand: demand.to_vec(),
        }
    }

    #[test]
    fn a_later_promise_keeps_the_goods_of_a_known_order() {
        // 10 in stock, 8 ordered for day 7, 20 arrive on day 14.
        let g = goods(&[(None, 10)], &[(d(14), 20)], &[(d(7), 8)]);
        let o = run(d(0), &g);
        assert_eq!(o.short, [0]);
        assert_eq!(promisable(d(0), &g, &o, d(0)), 2);
        assert_eq!(promisable(d(0), &g, &o, d(14)), 22);
        assert_eq!(earliest(d(0), &g, &o, 2), Some(d(0)));
        assert_eq!(earliest(d(0), &g, &o, 3), Some(d(14)));
        assert_eq!(earliest(d(0), &g, &o, 23), None);
    }

    #[test]
    fn goods_that_expire_do_not_meet_a_later_demand() {
        let g = goods(&[(Some(d(3)), 5), (None, 2)], &[], &[(d(4), 4)]);
        let o = run(d(0), &g);
        assert_eq!(o.short, [2]);
        assert_eq!(o.at(d(3)).free, 7);
        assert_eq!(o.at(d(9)).missing, 2);
        // The lot that expires on day 3 can still go out before.
        assert_eq!(promisable(d(0), &g, &o, d(2)), 5);
    }

    #[test]
    fn a_waiting_demand_takes_the_next_goods() {
        let g = goods(&[(None, 1)], &[(d(5), 10)], &[(d(1), 4), (d(6), 7)]);
        let o = run(d(0), &g);
        assert_eq!(o.short, [3, 0]);
        assert_eq!(o.at(d(1)).missing, 3);
        assert_eq!(
            o.at(d(6)),
            Balance {
                day: d(6),
                free: 0,
                missing: 0
            }
        );
        // A demand that is late already does not get later by another promise.
        assert_eq!(promisable(d(0), &g, &o, d(5)), 0);
    }

    #[test]
    fn a_gap_counts_the_minimum_and_the_goods_on_their_way() {
        let g = goods(&[(None, 10)], &[], &[(d(7), 8), (d(14), 6)]);
        let o = run(d(0), &g);
        assert_eq!(
            gap(&o, &[], 0, 0, None),
            Some(Gap {
                since: d(14),
                quantity: 4
            })
        );
        assert_eq!(
            gap(&o, &[], 5, 0, None),
            Some(Gap {
                since: d(7),
                quantity: 9
            })
        );
        assert_eq!(gap(&o, &[], 5, 9, None), None);
        // A brew that is ready on day 20 is late for the gap of day 7.
        assert_eq!(
            gap(&o, &[], 5, 0, Some(d(20))),
            Some(Gap {
                since: d(7),
                quantity: 9
            })
        );
        // Goods that arrive before the brew can be ready close the gap without it.
        let g = goods(&[], &[(d(9), 5)], &[(d(1), 5)]);
        assert_eq!(gap(&run(d(0), &g), &g.supply, 0, 0, Some(d(20))), None);
    }
}
