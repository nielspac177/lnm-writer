"""The canonical panels of this literature, assembled from the renderers.

The genre's figure sequence is fixed: inputs and method, then the core result with
sensitivity beside specificity, then the robustness grid, then the derived network with
the input sites inside it, then the convergence figure. These are the two panels that
carry real argumentative weight and are easy to get wrong.
"""

from __future__ import annotations

import matplotlib.pyplot as plt
import numpy as np

from .io import RenderResult, load_map, map_values
from .scale import resolve_scale
from .style import apply_style, journal

__all__ = ["sensitivity_specificity", "convergence_panel", "spatial_similarity"]


def sensitivity_specificity(
    sensitivity,
    specificity,
    *,
    plane: str = "axial",
    cuts=None,
    n_cuts: int = 5,
    sensitivity_label: str = "sensitivity: maps overlapping",
    specificity_label: str = "specificity: cases vs controls",
    sensitivity_cmap="YlOrRd",
    specificity_cmap="lnm_cold_hot",
    sensitivity_threshold=None,
    specificity_threshold=None,
    title: str | None = None,
    journal_key: str = "generic",
    column: str = "double",
    output=None,
    dpi: int = 300,
) -> RenderResult:
    """Sensitivity above, specificity below, on one canvas.

    These two belong in one figure. Splitting them puts the claim in one figure and its
    control in another, which is exactly the wrong emphasis, and reviewers of this
    literature read them as a pair.

    The two maps carry different quantities - a count of overlapping cases and a group
    contrast - so they get different colormaps and separate colorbars on purpose. Forcing
    one scale on them would imply a comparability they do not have.
    """
    apply_style()
    from .volume import montage

    spec = journal(journal_key)
    width = spec.width(column)
    fig = plt.figure(figsize=(width, width * 0.62))

    top = 0.90 if title else 0.97
    rows = [(0.545, top - 0.545, sensitivity, sensitivity_cmap, sensitivity_threshold,
             sensitivity_label),
            (0.135, 0.545 - 0.19, specificity, specificity_cmap, specificity_threshold,
             specificity_label)]

    results = []
    for bottom, height, img, cmap, threshold, label in rows:
        sc = resolve_scale(img, cmap=cmap, threshold=threshold,
                           symmetric=cmap != "YlOrRd")
        from ._deps import require

        plotting = require("nilearn.plotting")
        native = None
        if sc.threshold_band is not None:
            low, high = sc.threshold_band
            native = max(abs(low), abs(high)) or None
        plotting.plot_stat_map(
            load_map(img), display_mode={"axial": "z", "coronal": "y", "sagittal": "x"}[plane],
            cut_coords=list(cuts) if cuts is not None else n_cuts,
            cmap=sc.cmap, vmin=sc.vmin, vmax=sc.vmax, threshold=native,
            colorbar=False, annotate=True, black_bg=False, figure=fig,
            axes=(0.02, bottom, 0.80, height),
        )
        cax = fig.add_axes([0.86, bottom + height * 0.22, 0.022, height * 0.56])
        cb = fig.colorbar(
            plt.cm.ScalarMappable(norm=sc.norm, cmap=sc.cmap), cax=cax
        )
        cb.outline.set_visible(False)
        cb.ax.tick_params(labelsize=6.5, length=2)
        cb.set_ticks([sc.vmin, sc.vmax] if sc.vmin >= 0 else [sc.vmin, 0, sc.vmax])
        fig.text(0.02, bottom + height + 0.012, label, fontsize=8, fontweight="bold",
                 ha="left", va="bottom")
        results.append(sc)

    if title:
        fig.suptitle(title, fontsize=10, fontweight="bold", y=0.975)

    result = RenderResult(
        fig, [], results[0].cmap, results[0].norm, results[0].vmin, results[0].vmax,
        sensitivity_threshold,
        provenance={"panels": "sensitivity (top) and specificity (bottom)",
                    "sensitivity_scale": results[0].describe(),
                    "specificity_scale": results[1].describe(),
                    "note": "separate scales: the two panels carry different quantities",
                    "printed_size": f"{width:.2f} in ({spec.name}, {column} column)"},
    )
    if output is not None:
        result.save(output, dpi=dpi)
    return result


def spatial_similarity(map_a, map_b, *, mask=None, method: str = "spearman") -> dict:
    """Voxel-wise similarity between two maps on the same grid.

    Reported with the caveat it needs: two smooth brain maps correlate above zero by
    construction, so this number means nothing without a null. Build one with
    ``lnmfig.stats.permutation_null``, and read ``references/statistics.md`` on why an
    outcome-label permutation is not a spatial null.
    """
    a_img, b_img = load_map(map_a), load_map(map_b)
    if a_img.shape[:3] != b_img.shape[:3]:
        raise ValueError(
            f"Grid mismatch: {a_img.shape[:3]} vs {b_img.shape[:3]}. Resample both maps "
            "to one grid before comparing them."
        )
    a, b = map_values(a_img).ravel(), map_values(b_img).ravel()
    keep = np.isfinite(a) & np.isfinite(b) & ((a != 0) | (b != 0))
    if mask is not None:
        keep &= map_values(mask).ravel() > 0
    a, b = a[keep], b[keep]

    if method == "spearman":
        from scipy.stats import spearmanr

        r, p = spearmanr(a, b)
    elif method == "pearson":
        from scipy.stats import pearsonr

        r, p = pearsonr(a, b)
    else:
        raise ValueError("method must be 'spearman' or 'pearson'.")

    return {
        "method": method,
        "r": float(r),
        "p_parametric": float(p),
        "n_voxels": int(a.size),
        "caveat": (
            "Parametric p is not a valid test of map similarity: voxels are not "
            "independent and smooth maps correlate by construction. Test against a "
            "permutation or spatial-autocorrelation-preserving null."
        ),
    }


def convergence_panel(
    primary,
    secondary,
    *,
    primary_label: str = "derived from source 1",
    secondary_label: str = "derived from source 2",
    threshold=None,
    secondary_threshold=None,
    primary_cmap="lnm_cold_hot",
    secondary_cmap="winter",
    plane: str = "axial",
    cuts=None,
    n_cuts: int = 5,
    similarity: dict | None = None,
    title: str | None = None,
    journal_key: str = "generic",
    column: str = "double",
    output=None,
    dpi: int = 300,
) -> RenderResult:
    """The convergence figure: the second map overlaid on the first, not beside it.

    In a convergent paper this panel is the argument, so the convergence has to be
    visible before the statistic is read. Side-by-side panels make the reader do that
    work; an overlay does not.

    Pass ``similarity`` from :func:`spatial_similarity` to have the statistic printed,
    together with the reminder that it needs a null.
    """
    apply_style()
    from ._deps import require

    plotting = require("nilearn.plotting")
    spec = journal(journal_key)
    width = spec.width(column)
    fig = plt.figure(figsize=(width, width * 0.36))

    sc = resolve_scale(primary, cmap=primary_cmap, threshold=threshold)
    native = None
    if sc.threshold_band is not None:
        low, high = sc.threshold_band
        native = max(abs(low), abs(high)) or None

    display = plotting.plot_stat_map(
        load_map(primary),
        display_mode={"axial": "z", "coronal": "y", "sagittal": "x"}[plane],
        cut_coords=list(cuts) if cuts is not None else n_cuts,
        cmap=sc.cmap, vmin=sc.vmin, vmax=sc.vmax, threshold=native, colorbar=False,
        annotate=True, black_bg=False, figure=fig,
        axes=(0.02, 0.26, 0.96, (0.86 if title else 0.95) - 0.26),
    )
    # The second modality goes on as contours rather than a filled layer: a filled
    # overlay hides the map underneath, and hiding the first map defeats the panel.
    second_threshold = secondary_threshold if secondary_threshold is not None else threshold
    display.add_contours(
        load_map(secondary),
        levels=[abs(float(second_threshold))] if second_threshold else None,
        colors="#1b7f4f", linewidths=0.9,
    )

    cax = fig.add_axes([0.30, 0.115, 0.28, 0.035])
    cb = fig.colorbar(
        plt.cm.ScalarMappable(norm=sc.norm, cmap=sc.cmap), cax=cax,
        orientation="horizontal",
    )
    cb.outline.set_visible(False)
    cb.ax.tick_params(labelsize=6.5, length=2)
    cb.set_ticks([sc.vmin, 0, sc.vmax])
    cb.set_label(primary_label, fontsize=7, labelpad=2)
    fig.text(0.64, 0.135, f"— {secondary_label}", fontsize=7, color="#1b7f4f",
             ha="left", va="center")

    if similarity:
        fig.text(0.64, 0.055, f"spatial {similarity['method']} r = {similarity['r']:.2f} "
                              f"({similarity['n_voxels']:,} voxels); test against a null",
                 fontsize=6.5, color="#5d5a56", ha="left", va="center")
    if title:
        fig.suptitle(title, fontsize=10, fontweight="bold", y=0.97)

    result = RenderResult(
        fig, [display], sc.cmap, sc.norm, sc.vmin, sc.vmax, threshold,
        provenance={"panels": "second modality contoured over the first",
                    "primary": primary_label, "secondary": secondary_label,
                    "scale": sc.describe(),
                    "printed_size": f"{width:.2f} in ({spec.name}, {column} column)"},
    )
    if output is not None:
        result.save(output, dpi=dpi)
    return result
