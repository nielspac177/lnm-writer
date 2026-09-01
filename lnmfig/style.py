"""Colormaps, publication rcParams, and journal page geometry.

Everything visual that more than one renderer needs to agree on lives here, so a
cortex panel, a cerebellar flatmap, and a slice montage of the same map cannot drift
apart. Three groups:

  * **Colormaps.** ``lnm_cold_hot`` is the field's diverging scheme: blue through cyan
    below zero, red through yellow above it, transparent in the sub-threshold band so
    the anatomy underneath shows. ``LEAD_DIV`` is the Lead-DBS cold/hot pair, which
    unlike the first has no white middle - the two halves meet at a step, and that step
    is placed exactly at 0.5 rather than left to fall between evenly spaced stops, which
    would put a band of mud where zero is.
  * **rcParams.** Applied on call, never on import, so importing the package does not
    mutate a caller's global style.
  * **Journal geometry.** Column widths and minimum type sizes, so a figure can be
    authored at its true printed size instead of scaled afterwards.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import matplotlib as mpl
import numpy as np
from matplotlib.colors import Colormap, LinearSegmentedColormap, ListedColormap, to_rgb

__all__ = [
    "ANAT",
    "JOURNALS",
    "LEAD_DIV",
    "PAPER_DIV",
    "PageSpec",
    "apply_style",
    "diverging",
    "journal",
    "lnm_cold_hot",
    "mm",
    "ramp_from",
    "resolve_cmap",
    "tint",
]

MM_PER_INCH = 25.4


def mm(value: float) -> float:
    """Millimetres to inches, for authoring at a journal's stated column width."""
    return value / MM_PER_INCH


# --------------------------------------------------------------------- colormaps ---

# Anchors on a 0..1 axis where 0 is most-negative, 0.5 is zero, 1 is most-positive.
# Near-white at the centre keeps an unthresholded map readable; in practice the centre
# is hidden by the threshold band.
_COLD_HOT_ANCHORS = [
    (0.00, (0.13, 0.20, 0.51)),   # deep blue, strong negative
    (0.15, (0.16, 0.36, 0.78)),
    (0.32, (0.27, 0.60, 0.94)),
    (0.46, (0.62, 0.85, 0.99)),   # light cyan, just below zero
    (0.50, (0.96, 0.96, 0.96)),   # near-white, zero
    (0.54, (0.90, 0.35, 0.20)),   # red, just above zero
    (0.68, (0.96, 0.52, 0.09)),
    (0.85, (0.99, 0.74, 0.09)),
    (1.00, (1.00, 0.95, 0.28)),   # yellow, strong positive
]

def _transparent_bad(cmap):
    """Make masked (sub-threshold) values transparent rather than a neutral colour.

    ``set_bad`` is on its way out of matplotlib in favour of ``with_extremes``, which
    older versions do not have, so both paths are kept.
    """
    if hasattr(cmap, "with_extremes"):
        out = cmap.with_extremes(bad=(0, 0, 0, 0))
        out.name = cmap.name
        return out
    cmap.set_bad(alpha=0.0)
    return cmap


lnm_cold_hot: LinearSegmentedColormap = _transparent_bad(
    LinearSegmentedColormap.from_list("lnm_cold_hot", list(_COLD_HOT_ANCHORS), N=256)
)

# The Lead-DBS pair. Green through blue below zero, orange through yellow above it, with
# no neutral between them. Explicit stop positions put the step exactly at 0.5; evenly
# spaced stops would blend deep blue into orange across five per cent of the range.
_LEAD_COOL = ["#74fa85", "#67df92", "#5cc89e", "#4eacac", "#4193b9",
              "#357ac7", "#2961d2", "#1c48de", "#102eea", "#0516f5"]
_LEAD_WARM = ["#ee8131", "#ef8f35", "#f19b38", "#f2a93b", "#f4b63f", "#f5c342",
              "#f7cf46", "#f9d949", "#fbe64d", "#fcf050", "#fefb53"]
LEAD_DIV = _transparent_bad(LinearSegmentedColormap.from_list(
    "lead_div",
    [(p, c) for p, c in zip(np.linspace(0.0, 0.4999, len(_LEAD_COOL)), _LEAD_COOL)]
    + [(p, c) for p, c in zip(np.linspace(0.5, 1.0, len(_LEAD_WARM)), _LEAD_WARM)],
))

# An odd stop count puts the neutral at exactly 0.5. An even count with white at index 10
# places zero at 0.476 and renders it as a faint warm pink.
_PAPER_DIV_STOPS = [
    "#4e5d9c", "#536aaf", "#5475c1", "#5780d3", "#5e8ddd", "#639be5",
    "#6aaaef", "#7cbaf5", "#95cbf8", "#aedefc",
    "#f0e9e8",
    "#eb7f5d", "#f08b55", "#f4974e", "#f7a449", "#f9b049", "#fbbd49",
    "#fccb49", "#fdd855", "#fee662", "#fcf26c",
]
PAPER_DIV = _transparent_bad(
    LinearSegmentedColormap.from_list("paper_div", _PAPER_DIV_STOPS)
)

# Anatomy underlay. Wide dynamic range on a very slightly warm grey so it sits with dark
# ink rather than reading as a pasted-in screenshot. Highlights are kept: a silhouette
# stroke, not a capped ramp, is what stops the brain dissolving into the page.
ANAT = LinearSegmentedColormap.from_list(
    "lnm_anat",
    ["#08080a", "#232120", "#423f3b", "#66625c", "#8d8880", "#b3ada4", "#d3ccc3", "#ece7e0"],
)

for _cm in (lnm_cold_hot, LEAD_DIV, PAPER_DIV, ANAT):
    try:
        mpl.colormaps.register(_cm, force=True)
        mpl.colormaps.register(_cm.reversed(), force=True)
    except (ValueError, AttributeError):  # older matplotlib, or already registered
        pass


def resolve_cmap(cmap: str | Colormap | None) -> Colormap:
    """Return a Colormap from a name, a Colormap, or None.

    Resolution order: this module's maps, matplotlib's registry, then nilearn's
    neuroimaging maps (``cold_hot``, ``roy_big_bl``, ``black_blue``). ``None`` gives the
    field default.
    """
    if cmap is None:
        return lnm_cold_hot
    if isinstance(cmap, Colormap):
        return cmap
    local = {"lnm_cold_hot": lnm_cold_hot, "lead_div": LEAD_DIV,
             "paper_div": PAPER_DIV, "lnm_anat": ANAT}
    if cmap in local:
        return local[cmap]
    try:
        return mpl.colormaps[cmap]
    except KeyError:
        pass
    try:
        from nilearn.plotting import cm as ncm

        candidate = getattr(ncm, cmap, None)
        if isinstance(candidate, Colormap):
            return candidate
    except Exception:  # nilearn is an optional extra
        pass
    raise ValueError(
        f"Unknown colormap {cmap!r}. Built in: lnm_cold_hot, lead_div, paper_div, "
        f"lnm_anat, plus any matplotlib or nilearn colormap name."
    )


def tint(color: str, amount: float) -> str:
    """Mix a colour toward white (amount > 0) or toward near-black (amount < 0)."""
    r, g, b = to_rgb(color)
    if amount >= 0:
        r, g, b = [c + (1.0 - c) * amount for c in (r, g, b)]
    else:
        k = -amount
        ink = to_rgb("#1c1b19")
        r, g, b = [c + (t - c) * k for c, t in zip((r, g, b), ink)]
    return "#%02x%02x%02x" % tuple(int(round(255 * c)) for c in (r, g, b))


def ramp_from(color: str, name: str = "accent") -> LinearSegmentedColormap:
    """A single-hue sequential ramp: page-white through the accent to its shade."""
    return LinearSegmentedColormap.from_list(
        name, ["#ffffff", tint(color, 0.80), tint(color, 0.45), color, tint(color, -0.35)]
    )


def diverging(low: str, high: str, name: str = "div") -> LinearSegmentedColormap:
    """A two-hue diverging ramp with a white middle, for signed maps."""
    return _transparent_bad(LinearSegmentedColormap.from_list(
        name,
        [tint(low, -0.35), low, tint(low, 0.45), "#ffffff",
         tint(high, 0.45), high, tint(high, -0.35)],
    ))


def greyscale_of(cmap: Colormap, n: int = 256) -> np.ndarray:
    """Perceptual luminance of a colormap sampled at n points, for greyscale checks."""
    rgb = np.asarray(cmap(np.linspace(0, 1, n)))[:, :3]
    return rgb @ np.array([0.2126, 0.7152, 0.0722])


# --------------------------------------------------------------------- rcParams ---

_STYLE = {
    "font.family": "sans-serif",
    "font.sans-serif": ["Arial", "Helvetica", "DejaVu Sans"],
    "font.size": 8,
    "axes.labelsize": 8,
    "axes.titlesize": 9,
    "xtick.labelsize": 7,
    "ytick.labelsize": 7,
    "legend.fontsize": 7,
    "axes.linewidth": 0.6,
    "xtick.major.width": 0.6,
    "ytick.major.width": 0.6,
    "figure.dpi": 150,
    "savefig.dpi": 300,
    # Type 42 keeps text editable in Illustrator instead of outlining it, which is what
    # journals mean when they ask for "editable fonts".
    "pdf.fonttype": 42,
    "ps.fonttype": 42,
    "svg.fonttype": "none",
}


def apply_style() -> None:
    """Set the shared publication rcParams. Idempotent, and never called on import."""
    mpl.rcParams.update(_STYLE)


# ------------------------------------------------------------- journal geometry ---

@dataclass(frozen=True)
class PageSpec:
    """One journal's figure geometry, in inches."""

    key: str
    name: str
    widths_mm: dict
    min_font_pt: float
    min_dpi: int
    formats: tuple

    def width(self, which: str = "single") -> float:
        """Figure width in inches. `which` is single, one_half, double, or triple."""
        if which not in self.widths_mm:
            available = ", ".join(sorted(self.widths_mm))
            raise ValueError(
                f"{self.name} has no '{which}' column width. Available: {available}."
            )
        return mm(self.widths_mm[which])


@lru_cache(maxsize=1)
def _journal_table() -> dict:
    path = Path(__file__).with_name("data") / "journals.json"
    return json.loads(path.read_text())["journals"]


def journal(key: str = "generic") -> PageSpec:
    """Look up a journal's figure geometry.

    The stored values come from author guides and journals revise them, so check the
    current guide before submission. Unknown keys list what is available rather than
    silently falling back, because a figure authored to the wrong width is worse than
    one that failed to build.
    """
    table = _journal_table()
    k = key.strip().lower()
    if k not in table:
        raise ValueError(f"Unknown journal {key!r}. Known: {', '.join(sorted(table))}.")
    entry = table[k]
    widths = {n: v for n, v in entry.items()
              if n in {"single", "one_half", "double", "triple"}}
    return PageSpec(
        key=k, name=entry["name"], widths_mm=widths,
        min_font_pt=float(entry["min_font_pt"]), min_dpi=int(entry["min_dpi"]),
        formats=tuple(entry["formats"]),
    )


JOURNALS = tuple(sorted(_journal_table()))
