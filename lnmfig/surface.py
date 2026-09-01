"""The cortex as an inflated surface.

The convention in this literature is an inflated cortical surface shaded by sulcal
depth, with the volumetric map projected onto it. The projection samples between the
white and pial meshes rather than at one depth, because a single-depth sample misses
either gyral crowns or sulcal fundi depending on where it sits.

fsaverage is used because it is the closest open, reproducible realization of the look
the published figures have. Papers that show a single flipped hemisphere are matched by
passing ``hemis=("left",)``.
"""

from __future__ import annotations

import inspect
from functools import lru_cache

import matplotlib.pyplot as plt
import numpy as np

from ._deps import require
from .io import RenderResult, load_map, space_of
from .scale import resolve_scale
from .style import apply_style

__all__ = ["surface_panel", "project_to_fsaverage"]

_VIEWS = {"lateral", "medial", "dorsal", "ventral", "anterior", "posterior"}
_HEMIS = {"left", "right"}


def _reject_unknown(tokens, allowed: set, kind: str) -> None:
    bad = [t for t in tokens if t not in allowed]
    if bad:
        raise ValueError(f"Unknown {kind}(s) {bad}. Choose from {sorted(allowed)}.")


@lru_cache(maxsize=4)
def _fsaverage(mesh: str):
    """Fetch and cache an fsaverage bundle. 'fsaverage' is the 164k-vertex mesh."""
    datasets = require("nilearn.datasets")
    return datasets.fetch_surf_fsaverage(mesh)


@lru_cache(maxsize=1)
def _plot_surf_params() -> frozenset:
    """Which keyword arguments this nilearn version's plot_surf_stat_map accepts."""
    plotting = require("nilearn.plotting")
    try:
        return frozenset(inspect.signature(plotting.plot_surf_stat_map).parameters)
    except (ValueError, TypeError):
        return frozenset()


def project_to_fsaverage(
    nifti,
    *,
    mesh: str = "fsaverage",
    hemis: tuple = ("left", "right"),
    interpolation: str = "linear",
    radius: float = 3.0,
) -> dict:
    """Project a volume onto fsaverage vertices, sampling white to pial."""
    _reject_unknown(hemis, _HEMIS, "hemi")
    surface = require("nilearn.surface")
    img = load_map(nifti)
    fs = _fsaverage(mesh)
    out = {}
    for hemi in hemis:
        texture = surface.vol_to_surf(
            img,
            fs[f"pial_{hemi}"],
            inner_mesh=fs[f"white_{hemi}"],
            interpolation=interpolation,
            radius=radius,
        )
        out[hemi] = np.nan_to_num(texture)
    return out


def surface_panel(
    nifti,
    *,
    cmap="lnm_cold_hot",
    vmin: float | None = None,
    vmax: float | None = None,
    threshold=None,
    mesh: str = "fsaverage",
    surf_kind: str = "infl",
    hemis: tuple = ("left", "right"),
    views: tuple = ("lateral", "medial"),
    bg_on_data: bool = True,
    darkness: float = 0.5,
    alpha: float = 1.0,
    percentile: float = 98.0,
    round_to: float | None = None,
    grid_labels: bool = True,
    colorbar: bool = True,
    cbar_label: str | None = None,
    title: str | None = None,
    figure=None,
    axes=None,
    figsize: tuple | None = None,
) -> RenderResult:
    """Draw a map on the inflated cortex as a views-by-hemispheres grid.

    Pass ``figure`` and ``axes`` (a grid of 3-D axes) to draw into a composite; otherwise
    a figure is created. ``mesh="fsaverage6"`` renders in seconds and is the right choice
    while drafting; ``"fsaverage"`` takes about a minute and is the right choice for the
    final figure.
    """
    apply_style()
    _reject_unknown(views, _VIEWS, "view")
    _reject_unknown(hemis, _HEMIS, "hemi")
    plotting = require("nilearn.plotting")

    sc = resolve_scale(
        nifti, cmap=cmap, vmin=vmin, vmax=vmax, threshold=threshold,
        percentile=percentile, round_to=round_to,
    )
    textures = project_to_fsaverage(nifti, mesh=mesh, hemis=hemis)
    fs = _fsaverage(mesh)
    nrow, ncol = len(views), len(hemis)

    owns_figure = axes is None
    if axes is None:
        figsize = figsize or (2.6 * ncol, 2.4 * nrow)
        figure = figure or plt.figure(figsize=figsize)
        axes = np.empty((nrow, ncol), dtype=object)
        for i in range(nrow):
            for j in range(ncol):
                axes[i, j] = figure.add_subplot(
                    nrow, ncol, i * ncol + j + 1, projection="3d"
                )
    else:
        axes = np.asarray(axes, dtype=object).reshape(nrow, ncol)
        figure = figure or axes[0, 0].get_figure()

    accepted = _plot_surf_params()
    for i, view in enumerate(views):
        for j, hemi in enumerate(hemis):
            ax = axes[i, j]
            texture = textures[hemi]
            native_threshold = None
            if sc.threshold_band is not None:
                low, high = sc.threshold_band
                if abs(low) == abs(high):
                    native_threshold = abs(high)
                else:
                    # nilearn only takes a symmetric magnitude, so an asymmetric band is
                    # applied to the texture instead and left as NaN, which the colormap
                    # renders transparent.
                    texture = texture.copy()
                    texture[(texture > low) & (texture < high)] = np.nan
            kwargs = dict(
                bg_map=fs[f"sulc_{hemi}"], hemi=hemi, view=view, cmap=sc.cmap,
                vmin=sc.vmin, vmax=sc.vmax, threshold=native_threshold,
                symmetric_cbar=abs(sc.vmin) == abs(sc.vmax), bg_on_data=bg_on_data,
                alpha=alpha, colorbar=False, axes=ax, figure=figure,
            )
            # `darkness` was deprecated in nilearn 0.11 and removed in 0.13.
            if "darkness" in accepted:
                kwargs["darkness"] = darkness
            plotting.plot_surf_stat_map(fs[f"{surf_kind}_{hemi}"], texture, **kwargs)
            ax.set_title("")

    _zoom(axes)
    if owns_figure:
        figure.subplots_adjust(left=0.02, right=0.98, top=0.88, bottom=0.10,
                               wspace=-0.05, hspace=-0.05)
    if grid_labels:
        _label_grid(figure, axes, hemis, views)

    result = RenderResult(
        figure, list(axes.ravel()), sc.cmap, sc.norm, sc.vmin, sc.vmax, threshold,
        provenance={"anatomy": f"inflated {mesh} cortex, sulcal-depth shaded",
                    "projection": "vol_to_surf, white to pial",
                    "grid": f"{'/'.join(views)} x {'/'.join(hemis)}",
                    "scale": sc.describe(),
                    **({"WARNING": sc.coverage_note()} if sc.coverage_note() else {}), "source_grid": space_of(nifti)},
    )
    if colorbar:
        _colorbar(figure, result, cbar_label)
    if title:
        figure.suptitle(title, fontsize=10, fontweight="bold", y=0.985)
    return result


def _zoom(axes) -> None:
    """Remove nilearn's default whitespace margin around each 3-D axis."""
    for ax in np.asarray(axes).ravel():
        try:
            ax.set_box_aspect(None, zoom=1.35)
        except Exception:
            pass
        ax.margins(0)


def _label_grid(figure, axes, hemis, views) -> None:
    """Label columns by hemisphere and rows by view, from the axes' own geometry."""
    nrow, ncol = axes.shape
    pos = np.vectorize(lambda a: a.get_position(), otypes=[object])(axes)
    top = max(pos[0, j].y1 for j in range(ncol))
    left = min(pos[i, 0].x0 for i in range(nrow))
    for j, hemi in enumerate(hemis):
        xc = float(np.mean([pos[i, j].x0 + pos[i, j].width / 2 for i in range(nrow)]))
        figure.text(xc, min(top + 0.012, 0.995), hemi.capitalize(),
                    ha="center", va="bottom", fontsize=9)
    if nrow > 1:
        for i, view in enumerate(views):
            yc = float(np.mean([pos[i, j].y0 + pos[i, j].height / 2 for j in range(ncol)]))
            figure.text(max(left - 0.006, 0.004), yc, view,
                        ha="left", va="center", rotation=90, fontsize=8)


def _colorbar(figure, result: RenderResult, label: str | None) -> None:
    cax = figure.add_axes([0.30, 0.045, 0.40, 0.022])
    cb = figure.colorbar(result.mappable, cax=cax, orientation="horizontal")
    cb.outline.set_visible(False)
    cb.ax.tick_params(labelsize=7, length=2)
    cb.set_ticks([result.vmin, 0, result.vmax])
    if label:
        cb.set_label(label, fontsize=8)
