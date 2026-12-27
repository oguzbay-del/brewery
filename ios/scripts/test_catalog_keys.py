#!/usr/bin/env python3
"""Unit tests for the catalog key check in validate.py.

Run with isolated mode on Linux: python3 -I ios/scripts/test_catalog_keys.py

The tests load validate.py by explicit path so that isolated mode (-I) works
even though the script directory is not on sys.path.
"""
import importlib.util
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
_SPEC = importlib.util.spec_from_file_location("ios_validate", HERE / "validate.py")
validate = importlib.util.module_from_spec(_SPEC)
sys.modules[_SPEC.name] = validate
_SPEC.loader.exec_module(validate)


CATALOG = {
    "texts": {
        "tr": {
            "ui": {"nav.home": "Ana sayfa", "modules.title": "Modüller"},
            "fields": {"recipe.boil_time_min": {"label": "Kaynatma süresi"}},
        },
        "en": {
            "ui": {"nav.home": "Home", "modules.title": "Modules"},
            "fields": {"recipe.boil_time_min": {"label": "Boil time"}},
        },
    }
}


class ScanTests(unittest.TestCase):
    def test_literal_text_call_is_found(self):
        source = 'let title = UiText.text("nav.home")\n'
        self.assertEqual(validate.scan_catalog_refs(source), [(1, "nav.home")])

    def test_literal_text_call_with_extra_argument_is_found(self):
        source = 'let t = UiText.text("nav.home", locale: .en)\n'
        self.assertEqual(validate.scan_catalog_refs(source), [(1, "nav.home")])

    def test_literal_title_key_is_found(self):
        source = 'Page(titleKey: "modules.title")\n'
        self.assertEqual(validate.scan_catalog_refs(source), [(1, "modules.title")])

    def test_title_key_assignment_is_found(self):
        source = 'let key = Page(titleKey = "nav.home")\n'
        self.assertEqual(validate.scan_catalog_refs(source), [(1, "nav.home")])

    def test_interpolated_string_is_skipped(self):
        source = 'let t = UiText.text("nav.\\(tab)")\n'
        self.assertEqual(validate.scan_catalog_refs(source), [])

    def test_empty_string_is_skipped(self):
        source = 'Page(titleKey: "")\n'
        self.assertEqual(validate.scan_catalog_refs(source), [])

    def test_line_comment_is_ignored(self):
        source = '// UiText.text("nav.home")\nlet x = 1\n'
        self.assertEqual(validate.scan_catalog_refs(source), [])

    def test_block_comment_is_ignored(self):
        source = '/* UiText.text("nav.home") */\n'
        self.assertEqual(validate.scan_catalog_refs(source), [])


class CatalogCheckTests(unittest.TestCase):
    def test_valid_key_passes(self):
        refs = [(3, "nav.home")]
        self.assertEqual(validate.catalog_ref_errors(refs, CATALOG, "Demleme/Home.swift"), [])

    def test_key_outside_ui_map_is_rejected(self):
        # recipe.boil_time_min exists only under `fields`, not `ui`.
        refs = [(2, "recipe.boil_time_min")]
        messages = validate.catalog_ref_errors(refs, CATALOG, "Demleme/Home.swift")
        self.assertEqual(len(messages), 2)

    def test_missing_key_reports_both_locales(self):
        refs = [(7, "nav.missing")]
        messages = validate.catalog_ref_errors(refs, CATALOG, "Demleme/Home.swift")
        self.assertEqual(len(messages), 2)
        self.assertTrue(all("Demleme/Home.swift:7" in m for m in messages))
        self.assertTrue(all("nav.missing" in m for m in messages))

    def test_missing_locale_value_reports_only_that_locale(self):
        catalog = {
            "texts": {
                "tr": {"ui": {"nav.home": "Ana sayfa", "only.tr": "Yalnız"}},
                "en": {"ui": {"nav.home": "Home"}},
            }
        }
        refs = [(1, "only.tr")]
        messages = validate.catalog_ref_errors(refs, catalog, "Demleme/X.swift")
        self.assertEqual(len(messages), 1)
        self.assertIn("en", messages[0])
        self.assertNotIn("'tr'", messages[0])

    def test_end_to_end_valid_source(self):
        source = (
            "struct V: View {\n"
            "  var body: some View {\n"
            '    Text(UiText.text("modules.title"))\n'
            '    // UiText.text("nav.missing")\n'
            "  }\n"
            "}\n"
        )
        refs = validate.scan_catalog_refs(source)
        self.assertEqual(refs, [(3, "modules.title")])
        self.assertEqual(validate.catalog_ref_errors(refs, CATALOG, "Demleme/V.swift"), [])


class IPadStateKeyTest(unittest.TestCase):
    def test_reports_a_key_that_the_table_does_not_have(self):
        table = '        "close": ("Kapat", "Close"),\n'
        source = 'Button(IPadText.state("close")) {}\nText(IPadText.state("water"))\n'
        self.assertEqual(validate.missing_ipad_state_keys(table, source), ["water"])


if __name__ == "__main__":
    unittest.main()
