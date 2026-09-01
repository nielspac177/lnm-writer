"""Resolving the display scale: limits, threshold band, and colormap centring.

A signed statistical map needs three decisions before it can be drawn, and every panel
showing that map has to make them identically or the panels are not comparable:

  1. **Limits.** Symmetric about zero by default, taken from a robust percentile of the
     absolute non-zero values so a few extreme voxels do not flatten the scale.
  2. **Threshold band.** Voxels inside it are hidden, not drawn in a neutral colour, so
     the anatomy underneath shows through. A scalar gives a symmetric band; a pair gives
     an asymmetric one, which the papers do use.
  3. **Colormap centring.** A diverging colormap fixes its neutral at position 0.5. Under
     linear normalization with asymmetric limits, zero lands somewhere else and the
     sign-to-hue contract silently breaks. Resampling the colormap restores it, and
     unlike TwoSlopeNorm it works with backends that accept only a colormap and a linear
     range.

``resolve_scale`` makes all three once and hands the same answer to every renderer.
"""

from __future__ import annotations

from dataclasses import dataclass

import matplotlib as mpl
import numpy as np
from matplotlib.colors import Colormap, ListedColormap, Normalize

from .io import map_values
from .style import resolve_cmap

__all__ = [
    "Scale",
    "surviving_fraction",
    "auto_threshold",
    "make_norm",
    "normalize_threshold",
    "recenter_diverging",
    "resolve_scale",
    "symmetric_limits",
]


def symmetric_limits(
    nifti,
    *,
    percentile: float = 98.0,
    round_to: float | None = None,
    minimum: float = 1e-6,
) -> tuple[float, float]:
    """Robust symmetric display limits ``(-v, +v)`` for a signed map.

    ``v`` is the given percentile of the absolute non-zero voxel values. Symmetric limits
    keep a diverging colormap centred on zero, which is the honest choice when +2 and -2
    have to read as equal and opposite.

    Rounding: ``None`` rounds up to a step scaled to the magnitude of ``v``, so a t-map at
    3.9 becomes 4.0 and an r-map at 0.28 becomes 0.30 rather than being flattened by a
    fixed step. A positive value forces that step; ``0`` disables rounding.
    """
    data = nifti if isinstance(nifti, np.ndarray) else map_values(nifti)
    nonzero = np.abs(data[np.isfinite(data) & (data != 0)])
    value = float(np.percentile(nonzero, percentile)) if nonzero.size else minimum
    if value > 0:
        if round_to is None:
            step = 0.5 * 10.0 ** np.floor(np.log10(value))
            value = float(np.ceil(value / step) * step)
        elif round_to > 0:
            value = float(np.ceil(value / round_to) * round_to)
    value = max(value, minimum)
    return -value, value


def auto_threshold(nifti_or_values, *, percentile: float = 75.0) -> float:
    """A magnitude threshold at a percentile of the absolute non-zero values.

    This suppresses the near-zero haze on an unthresholded map and is a drafting
    convenience, nothing more. A figure in a paper should carry a threshold with a
    statistical meaning, and callers who have one should pass it.
    """
    data = (nifti_or_values if isinstance(nifti_or_values, np.ndarray)
            else map_values(nifti_or_values))
    nonzero = np.abs(data[np.isfinite(data) & (data != 0)])
    return float(np.percentile(nonzero, percentile)) if nonzero.size else 0.0


def surviving_fraction(values, threshold_band) -> float:
    """The share of non-zero voxels a threshold leaves visible.

    This is the number that decides whether a figure reads as a network or as a heat
    blanket over the whole brain. Published circuit figures typically show a few per cent
    to about fifteen; above roughly a third, the anatomy stops showing through and the map
    no longer looks like a localization claim.
    """
    values = np.asarray(values, dtype=float)
    nonzero = values[np.isfinite(values) & (values != 0)]
    if not nonzero.size:
        return 0.0
    if threshold_band is None:
        return 1.0
    low, high = threshold_band
    return float(((nonzero <= low) | (nonzero >= high)).mean())


def threshold_for_fraction(values, fraction: float = 0.15) -> float:
    """The symmetric threshold that leaves roughly ``fraction`` of voxels visible.

    Used as the default when no threshold is given, so an unthresholded map does not paint
    the whole brain by accident. It is a display choice with no statistical meaning, and
    a caption must say so; a threshold with a statistical meaning should be passed
    explicitly.
    """
    values = np.asarray(values, dtype=float)
    nonzero = np.abs(values[np.isfinite(values) & (values != 0)])
    if not nonzero.size:
        return 0.0
    return float(np.percentile(nonzero, 100.0 * (1.0 - fraction)))


def normalize_threshold(threshold) -> tuple[float, float] | None:
    """Coerce a threshold into a ``(neg, pos)`` band, or None."""
    if threshold is None:
        return None
    if np.isscalar(threshold):
        magnitude = abs(float(threshold))
        return (-magnitude, magnitude)
    low, high = float(threshold[0]), float(threshold[1])
    return (min(low, high), max(low, high))


def make_norm(vmin: float, vmax: float) -> Normalize:
    return Normalize(vmin=vmin, vmax=vmax)


def recenter_diverging(
    cmap: Colormap, vmin: float, vmax: float, vcenter: float = 0.0, n: int = 256
) -> Colormap:
    """Warp a diverging colormap so ``vcenter`` lands on its midpoint under linear scaling."""
    if not (vmin < vcenter < vmax):
        return cmap
    position = (vcenter - vmin) / (vmax - vmin)
    if abs(position - 0.5) < 1e-6:
        return cmap
    xs = np.linspace(0.0, 1.0, n)
    source = np.where(
        xs <= position,
        0.5 * xs / position,
        0.5 + 0.5 * (xs - position) / (1.0 - position),
    )
    out = ListedColormap(cmap(source), name=f"{cmap.name}_recentered")
    bad = cmap.get_bad()
    if hasattr(out, "with_extremes"):
        recentered = out.with_extremes(bad=bad)
        recentered.name = out.name
        return recentered
    out.set_bad(bad)
    return out


def _resolve_limits(nifti, vmin, vmax, *, percentile, round_to, symmetric):
    if vmin is not None and vmax is not None:
        return float(vmin), float(vmax)
    low, high = symmetric_limits(nifti, percentile=percentile, round_to=round_to)
    if vmax is not None:
        return (-abs(float(vmax)), abs(float(vmax))) if symmetric else (low, float(vmax))
    if vmin is not None:
        return (-abs(float(vmin)), abs(float(vmin))) if symmetric else (float(vmin), high)
    return low, high


@dataclass
class Scale:
    """The resolved display scale, shared by every renderer of one map."""

    cmap: mpl.colors.Colormap
    vmin: float
    vmax: float
    norm: Normalize
    threshold_band: tuple[float, float] | None
    shown: float = 1.0
    auto_threshold: bool = False

    def coverage_note(self) -> str | None:
        """A warning when the threshold leaves so much visible that anatomy disappears."""
        if self.shown > 0.35:
            return (
                f"This threshold shows {self.shown:.0%} of non-zero voxels. Published "
                "circuit figures usually show under 15%, and above about a third the "
                "anatomical underlay stops showing through, so the panel reads as a heat "
                "blanket rather than a network. Raise the threshold, or say in the caption "
                "that the whole map is displayed deliberately."
            )
        return None

    def describe(self) -> str:
        """A caption-ready phrase for the scale, without inventing a statistic name."""
        band = ""
        if self.threshold_band is not None:
            low, high = self.threshold_band
            band = (f", thresholded at |{abs(high):g}|" if abs(low) == abs(high)
                    else f", thresholded below {low:g} and above {high:g}")
        auto = " (chosen for display, no statistical meaning)" if self.auto_threshold else ""
        return (f"scale {self.vmin:g} to {self.vmax:g}{band}{auto}, "
                f"showing {self.shown:.0%} of non-zero voxels")


def resolve_scale(
    nifti,
    *,
    cmap="lnm_cold_hot",
    vmin: float | None = None,
    vmax: float | None = None,
    threshold=None,
    percentile: float = 98.0,
    round_to: float | None = None,
    symmetric: bool = True,
    default_fraction: float = 0.15,
) -> Scale:
    """Resolve colormap, limits, and threshold band once, for every panel of one map.

    With no threshold given, one is chosen that leaves about ``default_fraction`` of
    non-zero voxels visible, and flagged as a display choice. An unthresholded signed map
    covers the whole brain in colour, which hides the anatomy and misrepresents a
    localization result as a global one.
    """
    resolved = resolve_cmap(cmap)
    values = nifti if isinstance(nifti, np.ndarray) else map_values(nifti)
    vmin, vmax = _resolve_limits(
        nifti, vmin, vmax, percentile=percentile, round_to=round_to, symmetric=symmetric
    )
    if vmin < 0 < vmax and abs(vmin) != abs(vmax):
        resolved = recenter_diverging(resolved, vmin, vmax, 0.0)

    chosen = False
    if threshold is None and default_fraction:
        threshold = threshold_for_fraction(values, default_fraction)
        chosen = True
    band = normalize_threshold(threshold)
    return Scale(resolved, vmin, vmax, make_norm(vmin, vmax), band,
                 shown=surviving_fraction(values, band), auto_threshold=chosen)
