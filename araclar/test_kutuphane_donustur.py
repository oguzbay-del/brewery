"""Unit tests of the pure helpers of araclar/kutuphane_donustur.py (no source data needed).

Run with: python3 -I araclar/test_kutuphane_donustur.py
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import kutuphane_donustur as k  # noqa: E402


class Helpers(unittest.TestCase):
    def test_single_value_rule(self):
        self.assertEqual(k.single({"typical": 7, "min": 1, "unit": "%"}), 7.0)
        self.assertEqual(k.single({"min": 13, "max": 16, "unit": "%"}), 14.5)
        self.assertEqual(k.single({"min": 73, "unit": "%"}), 73.0)
        self.assertEqual(k.single({"max": 8, "unit": "%"}), 8.0)
        self.assertIsNone(k.single({"unit": "%"}))
        self.assertIsNone(k.single(None))

    def test_colour_and_power_units(self):
        self.assertAlmostEqual(k.to_srm(150, "EBC"), 76.142, places=3)
        self.assertAlmostEqual(k.to_srm(10, "Lovi"), 12.786, places=3)
        self.assertEqual(k.to_srm(0, "Lovi"), 0.0)
        self.assertEqual(k.to_srm(5, "SRM"), 5)
        self.assertAlmostEqual(k.to_lintner(250, "WK"), 76.0, places=6)
        self.assertAlmostEqual(k.to_celsius(68, "F"), 20.0, places=6)
        with self.assertRaises(ValueError):
            k.to_srm(1, "XYZ")

    def test_yield_from_potential(self):
        self.assertAlmostEqual(k.yield_from_potential(1.04621), 100.0, places=6)
        self.assertEqual(k.yield_from_potential(1.0), 0.0)

    def test_hopdb_zero_means_missing(self):
        self.assertEqual(k.range_mid(7.0, 10.5), 8.75)
        self.assertEqual(k.range_mid(7.5, 0.0), 7.5)
        self.assertIsNone(k.range_mid(0.0, 0.0))

    def test_names(self):
        self.assertEqual(k.normalise("Hallertauer Mittelfrüh®"), "hallertauermittelfruh")
        self.assertEqual(k.clean_hop_name("Nelson sauvin  - machops"), "Nelson Sauvin")
        self.assertEqual(k.clean_hop_name("Pride of ringwood"), "Pride of Ringwood")
        self.assertEqual(k.clean_hop_name("Hbc 682 c.v."), "HBC 682 C.V.")
        self.assertEqual(k.clean_hop_name("Superdelic , hops"), "Superdelic")
        self.assertEqual(k.country_code("United States"), "US")
        self.assertIsNone(k.country_code(""))

    def test_compact_drops_missing_values_only(self):
        self.assertEqual(k.compact({"a": None, "b": 0.0, "c": False}), {"b": 0.0, "c": False})

    def test_hop_merge_keeps_base_values_and_fills_gaps(self):
        obd = [
            {"_id": "hops/varieties/x", "name": "Xen", "alpha_acid": {"typical": 10, "unit": "%"}},
            {
                "_id": "hops/varieties/y",
                "name": "Yo",
                "alpha_acid": {"typical": 5, "unit": "%"},
                "beta_acid": {"typical": 4, "unit": "%"},
            },
        ]
        hopdb = [
            {"name": "xen", "alpha_from": 20, "alpha_to": 22, "beta_from": 3, "beta_to": 5},
            {"name": "Yo", "alpha_from": 1, "alpha_to": 1, "beta_from": 1, "beta_to": 1},
            {"name": "New one", "country": "Germany", "source": "S", "alpha_from": 6, "alpha_to": 8},
            {"name": "No alpha", "alpha_from": 0, "alpha_to": 0},
        ]
        stats = {}
        rows = {r["name"]: r for r in k.convert_hops(obd, hopdb, stats)}
        self.assertEqual(rows["Xen"]["detail"], {"alpha_pct": 10.0, "beta_pct": 4.0})
        self.assertEqual(rows["Xen"]["data_license"], "ODbL-1.0; MIT")
        self.assertEqual(rows["Yo"]["detail"], {"alpha_pct": 5.0, "beta_pct": 4.0})
        self.assertEqual(rows["New One"]["origin"], "DE")
        self.assertEqual(rows["New One"]["data_license"], "MIT")
        self.assertNotIn("No Alpha", rows)
        self.assertEqual((stats["hopdb_merged"], stats["hopdb_added"]), (2, 1))


if __name__ == "__main__":
    unittest.main()
