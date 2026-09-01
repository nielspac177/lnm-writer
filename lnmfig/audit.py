"""Checking a finished figure file against what a journal will accept.

This is the visual analogue of a reporting audit. It answers questions that are cheap to
check mechanically and expensive to be caught on at proof stage: is the resolution high
enough at the printed size, is the printed size the column width it was meant to be, is
the colour mode right, does the image survive greyscale, and does the caption carry the
elements the genre requires.

Like the manuscript audit, it checks presence and geometry. It cannot tell you whether a
figure is good.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from pathlib import Path

from .style import MM_PER_INCH, journal

__all__ = ["audit_figure"]

_RASTER = {".png", ".tif", ".tiff", ".jpg", ".jpeg"}
_VECTOR = {".pdf", ".svg", ".eps", ".ai"}


def _finding(severity, check, message, fix):
    return {"severity": severity, "check": check, "message": message, "fix": fix}


def _raster_facts(path: Path) -> dict:
    from PIL import Image

    with Image.open(path) as im:
        dpi = im.info.get("dpi")
        facts = {
            "kind": "raster",
            "pixels": tuple(im.size),
            "mode": im.mode,
            "dpi": float(dpi[0]) if dpi and dpi[0] else None,
        }
        # Greyscale separability: convert and measure how much of the tonal range the
        # image actually uses. A figure whose whole signal lands in a narrow band of
        # luminance loses its magnitude information the moment it is printed in B/W.
        grey = im.convert("L")
        histogram = grey.histogram()
        used = [i for i, count in enumerate(histogram) if count > 0]
        facts["grey_range"] = (min(used), max(used)) if used else (0, 0)
        facts["grey_spread"] = (max(used) - min(used)) / 255.0 if used else 0.0
    return facts


def _svg_facts(path: Path) -> dict:
    text = path.read_text(errors="ignore")
    facts = {"kind": "vector", "format": "svg"}
    root = ET.fromstring(text) if text.lstrip().startswith("<") else None
    if root is not None:
        for attribute in ("width", "height"):
            value = root.get(attribute)
            if value:
                facts[attribute] = value
    sizes = [float(s) for s in re.findall(r"font-size\s*:\s*([\d.]+)", text)]
    sizes += [float(s) for s in re.findall(r'font-size="([\d.]+)', text)]
    if sizes:
        facts["min_font_px"] = min(sizes)
        facts["n_text_sizes"] = len(set(round(s, 1) for s in sizes))
    facts["has_text"] = "<text" in text
    return facts


def _pdf_facts(path: Path) -> dict:
    facts = {"kind": "vector", "format": "pdf"}
    raw = path.read_bytes()
    match = re.search(rb"/MediaBox\s*\[\s*([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)", raw)
    if match:
        x0, y0, x1, y1 = (float(v) for v in match.groups())
        # A PDF point is 1/72 inch.
        facts["width_in"] = round((x1 - x0) / 72.0, 3)
        facts["height_in"] = round((y1 - y0) / 72.0, 3)
    # Type 3 fonts are bitmapped outlines; journals asking for "editable text" mean
    # Type 1 or TrueType, which matplotlib writes when pdf.fonttype is 42.
    facts["type3_fonts"] = b"/Type3" in raw
    facts["has_fonts"] = b"/Font" in raw
    return facts


def audit_figure(
    path,
    *,
    journal_key: str = "generic",
    column: str = "double",
    caption: str | None = None,
) -> dict:
    """Audit one figure file, and optionally its caption.

    Returns ``{"file", "facts", "findings", "counts"}``. Findings are graded blocking,
    fix, and consider, in that order.
    """
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"No such figure file: {path}")

    spec = journal(journal_key)
    suffix = path.suffix.lower()
    findings = []

    if suffix in _RASTER:
        facts = _raster_facts(path)
    elif suffix == ".svg":
        facts = _svg_facts(path)
    elif suffix == ".pdf":
        facts = _pdf_facts(path)
    elif suffix in _VECTOR:
        facts = {"kind": "vector", "format": suffix.lstrip(".")}
    else:
        raise ValueError(
            f"Cannot audit {suffix!r}. Supported: {sorted(_RASTER | _VECTOR)}."
        )

    facts["size_bytes"] = path.stat().st_size
    target_in = spec.width(column)
    facts["target_width_in"] = round(target_in, 3)
    facts["journal"] = spec.name

    if suffix.lstrip(".") not in spec.formats:
        findings.append(_finding(
            "consider", "format",
            f"{spec.name} lists {', '.join(spec.formats)} as its figure formats; this is "
            f"{suffix.lstrip('.')}.",
            "Export in one of the listed formats for submission. Keep this one for drafting.",
        ))

    if facts["kind"] == "raster":
        dpi = facts.get("dpi")
        if not dpi:
            findings.append(_finding(
                "fix", "dpi", "The file carries no DPI metadata, so its printed size is undefined.",
                "Save with an explicit dpi, for example figure.savefig(path, dpi=300).",
            ))
        else:
            printed = facts["pixels"][0] / dpi
            facts["printed_width_in"] = round(printed, 3)
            facts["printed_width_mm"] = round(printed * MM_PER_INCH, 1)
            if dpi < spec.min_dpi * 0.995:  # PNG stores px/m, so 300 dpi reads as 299.9994
                findings.append(_finding(
                    "blocking", "dpi",
                    f"{dpi:.0f} dpi is below the {spec.min_dpi} dpi {spec.name} requires.",
                    f"Re-export at {spec.min_dpi} dpi or higher. Upscaling the existing "
                    "raster does not add resolution; re-render from the source.",
                ))
            if abs(printed - target_in) > 0.35 * target_in:
                findings.append(_finding(
                    "fix", "printed-size",
                    f"Printed width is {printed:.2f} in but the {column} column is "
                    f"{target_in:.2f} in.",
                    "Author the figure at the column width rather than scaling it later; "
                    "scaling changes every font size on the page.",
                ))
            effective = facts["pixels"][0] / target_in
            facts["effective_dpi_at_column_width"] = round(effective, 1)
            if effective < spec.min_dpi * 0.995:
                findings.append(_finding(
                    "blocking", "effective-dpi",
                    f"At the {column} column width this image resolves to "
                    f"{effective:.0f} dpi, below the required {spec.min_dpi}.",
                    f"Render at least {int(target_in * spec.min_dpi)} pixels wide.",
                ))
        if facts["mode"] in {"P", "1"}:
            findings.append(_finding(
                "fix", "colour-mode",
                f"Colour mode is {facts['mode']}, a palette or bilevel image.",
                "Export as RGB (or CMYK where the journal asks for it).",
            ))
        if facts["grey_spread"] < 0.55:
            findings.append(_finding(
                "consider", "greyscale",
                f"Converted to greyscale the image uses only {facts['grey_spread']:.0%} "
                "of the tonal range, so magnitude may not survive black-and-white printing.",
                "Check the figure in greyscale. A cold-hot map is robust to the common "
                "colour-vision deficiencies but its poles are close in luminance.",
            ))
    else:
        if facts.get("min_font_px") and facts["min_font_px"] < spec.min_font_pt:
            findings.append(_finding(
                "blocking", "font-size",
                f"Smallest text is {facts['min_font_px']:g}, below the "
                f"{spec.min_font_pt:g} pt minimum for {spec.name}.",
                "Raise the font size at the authored size. Do not scale the figure up "
                "afterwards; that changes the column width.",
            ))
        if facts.get("width_in"):
            if abs(facts["width_in"] - target_in) > 0.35 * target_in:
                findings.append(_finding(
                    "fix", "printed-size",
                    f"Canvas is {facts['width_in']:.2f} in wide but the {column} column is "
                    f"{target_in:.2f} in.",
                    "Author at the column width and export without bbox_inches='tight', "
                    "which crops the canvas to the content and silently changes the width.",
                ))
        if facts.get("type3_fonts"):
            findings.append(_finding(
                "fix", "fonts",
                "The PDF embeds Type 3 fonts, which are outlines rather than editable text.",
                "Set matplotlib's pdf.fonttype to 42 before saving. lnmfig.apply_style() "
                "does this.",
            ))

    if caption:
        missing = _caption_findings(caption)
        findings.extend(missing)

    order = {"blocking": 0, "fix": 1, "consider": 2}
    findings.sort(key=lambda f: order[f["severity"]])
    counts = {level: sum(1 for f in findings if f["severity"] == level)
              for level in ("blocking", "fix", "consider")}
    return {"file": str(path), "facts": facts, "findings": findings, "counts": counts}


def _caption_findings(caption: str) -> list:
    from .caption import REQUIRED_ELEMENTS, missing_elements

    severity = {"threshold": "blocking", "correction": "blocking", "test": "fix",
                "template": "fix", "statistic": "fix", "n": "fix",
                "panels": "fix", "band": "consider", "abbreviations": "consider"}
    out = []
    for key in missing_elements(caption):
        out.append(_finding(
            severity.get(key, "consider"), f"caption:{key}",
            f"The caption does not mention {REQUIRED_ELEMENTS[key]}.",
            "A caption has to stand alone: figures are read out of order and lifted into "
            "talks. Add it, or state explicitly that it does not apply.",
        ))
    return out
