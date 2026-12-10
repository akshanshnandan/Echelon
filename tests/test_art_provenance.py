"""Every file shipped from web/public must have a provenance entry."""

import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "ART_PROVENANCE.md"


def shipped_public_files():
    out = subprocess.check_output(["git", "ls-files", "web/public"], cwd=ROOT, text=True)
    return [line.strip() for line in out.splitlines() if line.strip()]


class ArtProvenanceTest(unittest.TestCase):
    def setUp(self):
        self.text = DOC.read_text(encoding="utf-8")

    def test_every_public_asset_is_listed(self):
        missing = []
        for path in shipped_public_files():
            if path.startswith("web/public/research/"):
                continue  # covered as one group of data files
            if f"`{path}`" not in self.text:
                missing.append(path)
        self.assertEqual(missing, [], "add these to docs/ART_PROVENANCE.md")

    def test_research_data_group_is_covered(self):
        self.assertIn("`web/public/research/*.json`", self.text)
        count = sum(1 for p in shipped_public_files() if p.startswith("web/public/research/"))
        self.assertTrue(f"({count} files)" in self.text, f"research file count should read ({count} files)")

    def test_open_questions_and_no_licence_are_stated(self):
        for marker in ("Q1", "Q2", "Q3", "Q4", "Q5", "no LICENSE file"):
            self.assertTrue(marker in self.text, f"missing {marker!r}")

    def test_listed_public_files_exist(self):
        shipped = set(shipped_public_files())
        for token in self.text.split("`"):
            if token.startswith("web/public/") and "*" not in token and token.count(".") >= 1:
                self.assertIn(token, shipped, f"listed but not shipped: {token}")


if __name__ == "__main__":
    unittest.main()
