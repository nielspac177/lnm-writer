"""Volumetric views: slice montages, glass brains, and the overlap map.

nilearn already draws a good slice montage and a good glass brain, and reimplementing
either would be a step backwards. What this module adds is the part nilearn does not
have and this literature cannot do without: the **overlap map**, which counts how many
input masks cover each voxel and is the arithmetic behind every sensitivity claim in
the field. It also forces every view onto the scale resolved once for the whole figure,
so a montage and a surface panel of the same map are comparable.
"""

from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import nibabel as nib
import numpy as np

from ._deps import require
from .io import RenderResult, load_map, map_values, space_of
from .scale import resolve_scale
from .style import apply_style

__all__ = ["montage", "glass_overlap", "overlap_map", "overlap_fraction"]


def overlap_map(
    masks,
    *,
    threshold: float | None = None,
    binarize: bool = True,
    reference=None,
    as_fraction: bool = False,
) -> nib.Nifti1Image:
    """Count how many input maps cover each voxel.

    This is the operation behind the sensitivity claim in every lesion network mapping
    paper: threshold each map, binarize it, and overlay them all to find where the
    largest fraction of cases agree. The count is returned as an image so it can be
    rendered, saved, or queried for the peak fraction.

    ``threshold`` is applied to each input as a magnitude before binarizing. Leave it
    ``None`` when the inputs are already binary masks. ``as_fraction`` divides by the
    number of inputs, giving the proportion a paper actually reports.

    Every input must share a grid with the first, or with ``reference`` when given.
    Mismatched grids raise rather than being silently resampled, because resampling a
    binary lesion mask changes what "this voxel was damaged" means.
    """
    paths = list(masks)
    if not paths:
        raise ValueError("overlap_map needs at least one input map.")

    first = load_map(reference if reference is not None else paths[0])
    shape, affine = first.shape[:3], first.affine
    total = np.zeros(shape, dtype=np.float64)

    for item in paths:
        img = load_map(item)
        if img.shape[:3] != shape or not np.allclose(img.affine, affine, atol=1e-4):
            name = item if isinstance(item, (str, Path)) else "<image>"
            raise ValueError(
                f"Grid mismatch for {name}: {img.shape[:3]} vs {shape}. "
                "Resample every input to one grid before overlaying; lnmfig will not "
                "resample binary masks for you, because interpolation changes what a "
                "lesion mask means."
            )
        data = np.nan_to_num(img.get_fdata())
        if threshold is not None:
            data = np.where(np.abs(data) >= abs(threshold), data, 0.0)
        total += (data != 0).astype(np.float64) if binarize else data

    if as_fraction:
        total /= float(len(paths))
    return nib.Nifti1Image(total, affine, first.header)


def overlap_fraction(overlap, n: int | None = None) -> dict:
    """The peak of an overlap map, as the fraction a Results section reports."""
    data = map_values(overlap)
    peak = float(np.nanmax(data)) if data.size else 0.0
    out = {"peak_count": peak, "n_voxels_at_peak": int(np.sum(data == peak))}
    if n:
        out["peak_fraction"] = peak / float(n)
        out["as_reported"] = f"{int(peak)}/{n} ({100.0 * peak / n:.0f}%)"
    return out


def montage(
    nifti,
    *,
    background=None,
    plane: str = "axial",
    cuts=None,
    n_cuts: int = 6,
    cmap="lnm_cold_hot",
    vmin: float | None = None,
    vmax: float | None = None,
    threshold=None,
    percentile: float = 98.0,
    round_to: float | None = None,
    colorbar: bool = True,
    cbar_label: str | None = None,
    title: str | None = None,
    annotate: bool = True,
    figsize: tuple | None = None,
    figure=None,
    axes=None,
) -> RenderResult:
    """A slice montage on the figure's shared scale.

    ``plane`` is axial, coronal, sagittal, or ``"ortho"`` for one of each. ``cuts`` are
    coordinates in millimetres; omit them and nilearn chooses ``n_cuts`` automatically.
    """
    apply_style()
    plotting = require("nilearn.plotting")

    modes = {"axial": "z", "coronal": "y", "sagittal": "x", "ortho": "ortho"}
    if plane not in modes:
        raise ValueError(f"plane must be one of {sorted(modes)}, not {plane!r}.")

    if background is None:
        # nilearn's plot_stat_map draws nothing behind the map when bg_img is None, and a
        # map floating on white is not a brain figure. The MNI152 template is the right
        # default for the 2 mm MNI grids this literature works in.
        from nilearn.datasets import load_mni152_template

        background = load_mni152_template(resolution=2)
    elif background is False:
        background = None

    sc = resolve_scale(
        nifti, cmap=cmap, vmin=vmin, vmax=vmax, threshold=threshold,
        percentile=percentile, round_to=round_to,
    )
    native_threshold = None
    if sc.threshold_band is not None:
        low, high = sc.threshold_band
        native_threshold = abs(high) if abs(low) == abs(high) else max(abs(low), abs(high))

    owns_figure = figure is None and axes is None
    panel_rect = None
    if owns_figure:
        n_panels = n_cuts if cuts is None else len(cuts)
        width = figsize[0] if figsize else min(1.5 * n_panels + 0.4, 9.0)
        height = figsize[1] if figsize else 2.9
        figure = plt.figure(figsize=(width, height))
        # Fractions of the canvas held back so the colorbar and the title get their own
        # bands. Drawing either over the slices is what the first version did.
        bottom = (0.27 if colorbar else 0.03)
        top = 0.90 if title else 0.99
        panel_rect = (0.02, bottom, 0.96, top - bottom)

    display = plotting.plot_stat_map(
        load_map(nifti),
        bg_img=background,
        display_mode=modes[plane],
        cut_coords=list(cuts) if cuts is not None else (None if plane == "ortho" else n_cuts),
        cmap=sc.cmap,
        vmin=sc.vmin,
        vmax=sc.vmax,
        threshold=native_threshold if native_threshold else None,
        colorbar=False,
        annotate=annotate,
        black_bg=False,
        title=None,
        figure=figure,
        axes=axes if axes is not None else panel_rect,
    )
    figure = figure or display.frame_axes.get_figure()

    result = RenderResult(
        figure, [display], sc.cmap, sc.norm, sc.vmin, sc.vmax, threshold,
        provenance={"anatomy": f"{plane} slice montage",
                    "cuts": ", ".join(f"{c:g}" for c in cuts) if cuts else f"{n_cuts} automatic",
                    "scale": sc.describe(),
                    **({"WARNING": sc.coverage_note()} if sc.coverage_note() else {}), "source_grid": space_of(nifti)},
    )
    if colorbar:
        cax = figure.add_axes([0.34, 0.145, 0.32, 0.032])
        cb = figure.colorbar(result.mappable, cax=cax, orientation="horizontal")
        cb.outline.set_visible(False)
        cb.ax.tick_params(labelsize=7, length=2)
        cb.set_ticks([sc.vmin, 0, sc.vmax])
        if cbar_label:
            cb.set_label(cbar_label, fontsize=8, labelpad=2)
    if title:
        figure.suptitle(title, fontsize=10, fontweight="bold", y=0.975)
    return result


def glass_overlap(
    masks,
    *,
    threshold: float | None = None,
    n: int | None = None,
    cmap="YlOrRd",
    title: str | None = None,
    cbar_label: str | None = None,
    display_mode: str = "lyrz",
    figsize: tuple = (7.0, 2.9),
    figure=None,
) -> RenderResult:
    """A glass-brain projection of how many inputs cover each voxel.

    This is the Figure 1A of the genre: every causal site in one view, with the density
    of agreement legible. Pass ``n`` to have the colorbar labelled as a fraction of the
    cohort rather than a bare count.
    """
    apply_style()
    plotting = require("nilearn.plotting")

    counts = overlap_map(masks, threshold=threshold)
    peak = overlap_fraction(counts, n=n or len(list(masks)))

    owns_figure = figure is None
    figure = figure or plt.figure(figsize=figsize)
    display = plotting.plot_glass_brain(
        counts, display_mode=display_mode, colorbar=False, cmap=cmap,
        vmin=0, vmax=peak["peak_count"], plot_abs=False, black_bg=False,
        figure=figure, title=None,
        axes=(0.02, 0.28, 0.96, (0.88 if title else 0.96) - 0.28) if owns_figure else None,
    )

    from matplotlib.colors import Normalize

    result = RenderResult(
        figure, [display], __import__("matplotlib").colormaps[cmap]
        if isinstance(cmap, str) else cmap,
        Normalize(0, peak["peak_count"]), 0.0, peak["peak_count"], threshold,
        provenance={"anatomy": "glass-brain projection of overlap counts",
                    "peak": peak.get("as_reported", str(peak["peak_count"])),
                    "n_inputs": len(list(masks))},
    )
    cax = figure.add_axes([0.34, 0.155, 0.32, 0.032])
    cb = figure.colorbar(result.mappable, cax=cax, orientation="horizontal")
    cb.outline.set_visible(False)
    cb.ax.tick_params(labelsize=7, length=2)
    cb.set_ticks([0, peak["peak_count"]])
    cb.set_label(cbar_label or f"maps covering voxel (peak {peak['peak_count']:.0f})",
                 fontsize=8, labelpad=2)
    if title:
        figure.suptitle(title, fontsize=10, fontweight="bold", y=0.975)
    return result
