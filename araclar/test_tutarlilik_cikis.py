#!/usr/bin/env python3
"""Tutarlılık aracının temiz çıkışını denetler.

Çalıştırma (repo kökünden): python3 -I araclar/test_tutarlilik_cikis.py
"""
import re
import subprocess
import unittest
from pathlib import Path

KOK = Path(__file__).resolve().parents[1]
ARAC = "araclar/tutarlilik.py"
ZAMAN_ASIMI_SN = 120

_sonuc = None


def arac_calistir():
    """Aracı bir kez çalıştırır ve sonucu saklar."""
    global _sonuc
    if _sonuc is None:
        _sonuc = subprocess.run(
            ["python3", "-I", ARAC],
            cwd=str(KOK),
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            timeout=ZAMAN_ASIMI_SN,
        )
    return _sonuc


class TestTutarlilikCikis(unittest.TestCase):
    def test_cikis_kodu_ve_ozet(self):
        sonuc = arac_calistir()
        self.assertEqual(
            sonuc.returncode,
            0,
            "Araç sıfırdan farklı çıkış kodu verdi: "
            f"{sonuc.returncode}\nSTDOUT:\n{sonuc.stdout[-3000:]}\n"
            f"STDERR:\n{sonuc.stderr[-3000:]}",
        )
        self.assertTrue(
            any(s.startswith("ÖZET:") for s in sonuc.stdout.splitlines()),
            "Çıktıda 'ÖZET:' ile başlayan satır yok",
        )
        self.assertIn("0 hata", sonuc.stdout, "Çıktıda '0 hata' yok")
        self.assertEqual(sonuc.stderr, "", f"Araç stderr yazdı: {sonuc.stderr!r}")

    def test_baslik_numaralari(self):
        sonuc = arac_calistir()
        numaralar = []
        for satir in sonuc.stdout.splitlines():
            if not satir.startswith("=="):
                continue
            eslesme = re.fullmatch(r"== (\d+)\. (.+) ==", satir)
            self.assertIsNotNone(
                eslesme,
                f"Başlık '== N. ... ==' biçiminde değil: {satir!r}",
            )
            numaralar.append(int(eslesme.group(1)))
        self.assertTrue(numaralar, "Çıktıda başlık satırı yok")
        self.assertEqual(
            numaralar,
            list(range(1, len(numaralar) + 1)),
            f"Başlık numaraları 1'den başlayıp boşluksuz artmıyor: {numaralar}",
        )


if __name__ == '__main__':
    unittest.main()
