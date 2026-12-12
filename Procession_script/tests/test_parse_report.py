"""Tests for parse_report.py."""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from parse_report import main  # noqa: E402


def make_pdf(text: str) -> bytes:
    """Build a small, valid one-page PDF containing one line of text.

    Args:
        text: ASCII text without parentheses.

    Returns:
        PDF file contents.
    """
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET"
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        "/Resources << /Font << /F1 5 0 R >> >> >>",
        f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    body = "%PDF-1.4\n"
    offsets = []
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(body))
        body += f"{index} 0 obj\n{obj}\nendobj\n"
    xref_start = len(body)
    body += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"
    body += "".join(f"{offset:010d} 00000 n \n" for offset in offsets)
    body += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_start}\n%%EOF\n"
    return body.encode("latin-1")


def test_writes_json_with_pdf_text(tmp_path: Path) -> None:
    pdf_path = tmp_path / "abc.pdf"
    pdf_path.write_bytes(make_pdf("Glucose 98 mg/dL"))

    exit_code = main([str(pdf_path), "--meta", json.dumps({"id": "abc", "mimeType": "application/pdf"})])

    result = json.loads((tmp_path / "abc.json").read_text())
    assert exit_code == 0
    assert result["id"] == "abc"
    assert result["parser"] == "pdfplumber"
    assert result["pages"][0]["text"] == "Glucose 98 mg/dL"


def test_image_gets_empty_pages(tmp_path: Path) -> None:
    png_path = tmp_path / "scan.png"
    png_path.write_bytes(b"\x89PNG\r\n\x1a\n")

    assert main([str(png_path), "--meta", json.dumps({"mimeType": "image/png"})]) == 0
    assert json.loads((tmp_path / "scan.json").read_text())["pages"] == []


def test_broken_pdf_fails(tmp_path: Path) -> None:
    pdf_path = tmp_path / "broken.pdf"
    pdf_path.write_bytes(b"%PDF-1.4\nbroken")

    assert main([str(pdf_path), "--meta", json.dumps({"mimeType": "application/pdf"})]) == 1
    assert not (tmp_path / "broken.json").exists()


def test_missing_file_fails(tmp_path: Path) -> None:
    assert main([str(tmp_path / "nope.pdf")]) == 1
