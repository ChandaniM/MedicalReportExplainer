"""Parse a stored lab report and write the result as JSON next to it.

Usage:
    python parse_report.py <file_path> --meta '<report metadata as JSON>'

Writes <file_path without extension>.json in the same folder.
Exit code 0 on success. Exit code 1 with a message on stderr on failure.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import pdfplumber

PDF_MIME_TYPE = "application/pdf"
PARSER_NAME = "pdfplumber"
JSON_EXTENSION = ".json"
JSON_INDENT = 2
EXIT_FAILURE = 1

Table = List[List[str]]


def clean_table(table: List[List[Optional[str]]]) -> Table:
    """Replace empty cells with "" and trim whitespace in every cell.

    Args:
        table: Raw rows from pdfplumber, where a cell may be None.

    Returns:
        The same rows with string cells only.
    """
    return [[(cell or "").strip() for cell in row] for row in table]


def parse_pdf(file_path: Path) -> List[Dict[str, Any]]:
    """Extract text and tables from every page of a PDF.

    Args:
        file_path: Path to the PDF file.

    Returns:
        One entry per page: {"page", "text", "tables"}.

    Raises:
        Exception: If the file is not a readable PDF.
    """
    pages: List[Dict[str, Any]] = []
    with pdfplumber.open(file_path) as pdf:
        for number, page in enumerate(pdf.pages, start=1):
            pages.append(
                {
                    "page": number,
                    "text": (page.extract_text() or "").strip(),
                    "tables": [clean_table(table) for table in page.extract_tables()],
                }
            )
    return pages


def parse_report(file_path: Path, meta: Dict[str, Any]) -> Path:
    """Read the report from its location, parse it, and write the JSON file beside it.

    Only PDFs are parsed. Images get an empty page list, because reading them needs OCR.

    Args:
        file_path: Where the report file is stored.
        meta: Report metadata from the backend; copied into the JSON as-is.

    Returns:
        Path of the JSON file that was written.

    Raises:
        FileNotFoundError: If the report file does not exist.
        Exception: If the PDF cannot be parsed.
    """
    if not file_path.is_file():
        raise FileNotFoundError(f"Report file not found: {file_path}")

    pages = parse_pdf(file_path) if meta.get("mimeType") == PDF_MIME_TYPE else []
    result = {
        **meta,
        "parsedAt": datetime.now(timezone.utc).isoformat(),
        "parser": PARSER_NAME,
        "pages": pages,
    }

    json_path = file_path.with_suffix(JSON_EXTENSION)
    json_path.write_text(json.dumps(result, indent=JSON_INDENT, ensure_ascii=False), encoding="utf-8")
    return json_path


def main(argv: Optional[List[str]] = None) -> int:
    """Command-line entry point used by the Node backend.

    Args:
        argv: Arguments without the program name; defaults to sys.argv[1:].

    Returns:
        Process exit code: 0 on success, 1 on failure.
    """
    parser = argparse.ArgumentParser(description="Parse a lab report into JSON.")
    parser.add_argument("file_path", type=Path, help="Path of the stored report file")
    parser.add_argument("--meta", default="{}", help="Report metadata as a JSON object")
    args = parser.parse_args(argv)

    try:
        meta = json.loads(args.meta)
        json_path = parse_report(args.file_path, meta)
    except Exception as error:  # noqa: BLE001 - report any failure to the caller and exit non-zero
        print(f"parse_report failed: {error}", file=sys.stderr)
        return EXIT_FAILURE

    print(json_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
