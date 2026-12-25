//! CSV writer with cell escaping against formula injection.
//!
//! A cell that starts with `=`, `+`, `-`, `@`, tab or carriage return gets a leading single
//! quote, so a spreadsheet does not run it as a formula. A cell with a comma, a quote or a line
//! break goes in double quotes. Numbers are written with [`number`], which never needs the
//! quote.

/// Escapes one text cell.
#[must_use]
pub fn cell(text: &str) -> String {
    let mut t = text.to_owned();
    if t.starts_with(['=', '+', '-', '@', '\t', '\r']) {
        t.insert(0, '\'');
    }
    if t.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", t.replace('"', "\"\""))
    } else {
        t
    }
}

/// A number cell (no escaping: a finite number cannot start a formula, a negative sign is part
/// of the number).
#[must_use]
pub fn number(v: f64) -> String {
    format!("{v}")
}

/// One CSV line from escaped cells, ended with CRLF.
#[must_use]
pub fn line(cells: &[String]) -> String {
    let mut s = cells.join(",");
    s.push_str("\r\n");
    s
}

/// A header or text line: every cell is escaped.
#[must_use]
pub fn text_line(cells: &[&str]) -> String {
    line(&cells.iter().map(|c| cell(c)).collect::<Vec<_>>())
}
#[cfg(test)]
mod tests {
    use super::{cell, line, number, text_line};

    #[test]
    fn cell_plain_text() {
        assert_eq!(cell("hello"), "hello");
    }

    #[test]
    fn cell_formula_prefix_equals() {
        assert_eq!(cell("=SUM(A1)"), "'=SUM(A1)");
    }

    #[test]
    fn cell_formula_prefix_plus() {
        assert_eq!(cell("+1"), "'+1");
    }

    #[test]
    fn cell_formula_prefix_minus() {
        assert_eq!(cell("-1"), "'-1");
    }

    #[test]
    fn cell_formula_prefix_at() {
        assert_eq!(cell("@cmd"), "'@cmd");
    }

    #[test]
    fn cell_comma_in_text() {
        assert_eq!(cell("a,b"), "\"a,b\"");
    }

    #[test]
    fn cell_quote_in_text() {
        assert_eq!(cell("say \"hi\""), "\"say \"\"hi\"\"\"");
    }

    #[test]
    fn cell_newline_in_text() {
        assert_eq!(cell("a\nb"), "\"a\nb\"");
    }

    #[test]
    fn cell_formula_and_comma_combined() {
        assert_eq!(cell("=A,B"), "\"'=A,B\"");
    }

    #[test]
    fn number_integer() {
        assert_eq!(number(42.0), "42");
    }

    #[test]
    fn number_negative() {
        assert_eq!(number(-3.5), "-3.5");
    }

    #[test]
    fn line_two_cells_ends_with_crlf() {
        let cells = vec![String::from("a"), String::from("b")];
        assert_eq!(line(&cells), "a,b\r\n");
    }

    #[test]
    fn text_line_escapes_each_cell() {
        assert_eq!(
            text_line(&["=SUM", "plain", "a,b"]),
            "'=SUM,plain,\"a,b\"\r\n",
        );
    }
}
