//! Client IP behind trusted proxies (`X-Forwarded-For`).
//!
//! Each proxy appends the address that it sees. So only the entries at the right end come from
//! our proxies; the caller can put any text to the left of them.

/// Highest accepted `TRUSTED_PROXY_HOPS`.
pub const MAX_PROXY_HOPS: u8 = 5;

/// The number of `X-Forwarded-For` entries that our proxies write. `0` (do not read the
/// header) unless `TRUST_FORWARDED_FOR` is `1` or `true`; then `TRUSTED_PROXY_HOPS`,
/// default `1`.
///
/// # Errors
/// `TRUSTED_PROXY_HOPS` is not a number from 1 to [`MAX_PROXY_HOPS`].
pub fn proxy_hops<F>(lookup: F) -> Result<u8, String>
where
    F: Fn(&str) -> Option<String>,
{
    if !lookup("TRUST_FORWARDED_FOR").is_some_and(|v| matches!(v.trim(), "1" | "true")) {
        return Ok(0);
    }
    let raw = lookup("TRUSTED_PROXY_HOPS").unwrap_or_default();
    let raw = raw.trim();
    if raw.is_empty() {
        return Ok(1);
    }
    raw.parse()
        .ok()
        .filter(|n| (1..=MAX_PROXY_HOPS).contains(n))
        .ok_or_else(|| format!("must be a number from 1 to {MAX_PROXY_HOPS}, got {raw:?}"))
}

/// The entry that the outermost trusted proxy wrote: the `hops`-th from the right, over all
/// `X-Forwarded-For` header lines in order. `None` when `hops` is 0, when there are fewer
/// entries, or when that entry is empty.
#[must_use]
pub fn client_ip<'a, I>(header_values: I, hops: u8) -> Option<String>
where
    I: IntoIterator<Item = &'a [u8]>,
{
    let index = usize::from(hops).checked_sub(1)?;
    // Lossy: bytes that the caller sends must not hide the entries that a proxy adds.
    let joined = header_values
        .into_iter()
        .map(String::from_utf8_lossy)
        .collect::<Vec<_>>()
        .join(",");
    joined
        .rsplit(',')
        .nth(index)
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(values: &[&str], hops: u8) -> Option<String> {
        client_ip(values.iter().map(|v| v.as_bytes()), hops)
    }

    #[test]
    fn takes_the_entry_of_the_outermost_trusted_proxy() {
        assert_eq!(
            ip(&["spoofed, 203.0.113.7"], 1).as_deref(),
            Some("203.0.113.7")
        );
        assert_eq!(
            ip(&["spoofed, 203.0.113.7, 34.1.2.3"], 2).as_deref(),
            Some("203.0.113.7")
        );
        // Several header lines count as one list.
        assert_eq!(
            ip(&["spoofed", "203.0.113.7"], 1).as_deref(),
            Some("203.0.113.7")
        );
    }

    #[test]
    fn gives_nothing_when_the_header_cannot_be_trusted() {
        assert_eq!(ip(&["203.0.113.7"], 0), None);
        assert_eq!(ip(&["203.0.113.7"], 2), None);
        assert_eq!(ip(&[], 1), None);
        assert_eq!(ip(&["203.0.113.7, "], 1), None);
    }

    #[test]
    fn bad_bytes_from_the_caller_keep_the_proxy_entry() {
        let value: &[u8] = b"\xff\xfe, 203.0.113.7";
        assert_eq!(client_ip([value], 1).as_deref(), Some("203.0.113.7"));
    }

    #[test]
    fn hops_from_the_environment() {
        let hops = |trust: &str, n: &str| {
            proxy_hops(|name| match name {
                "TRUST_FORWARDED_FOR" => Some(trust.to_owned()),
                "TRUSTED_PROXY_HOPS" => Some(n.to_owned()),
                _ => None,
            })
        };
        assert_eq!(proxy_hops(|_| None), Ok(0));
        assert_eq!(hops("false", "2"), Ok(0));
        assert_eq!(hops("true", ""), Ok(1));
        assert_eq!(hops("1", " 2 "), Ok(2));
        assert!(hops("true", "0").is_err());
        assert!(hops("true", "9").is_err());
        assert!(hops("true", "many").is_err());
    }
}
