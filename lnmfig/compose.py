"""Composing panels into a figure at its true printed size.

A figure authored at an arbitrary size and scaled afterwards has no defined font size,
which is how figures end up with 4 pt axis labels in print. Everything here is authored
in inches at the journal's stated column width and exported without ``bbox_inches``, so
the declared canvas is the delivered canvas.
"""

from __future__ import annotations

import matplotlib.pyplot as plt
import numpy as np

from .io import RenderResult, space_of
from .scale import resolve_scale
from .style import apply_style, journal

__all__ = ["cortex_and_cerebellum", "grid", "label_panels"]


def cortex_and_cerebellum(
    nifti,
    *,
    cmap="lnm_cold_hot",
    vmin: float | None = None,
    vmax: float | None = None,
    threshold=None,
    percentile: float = 98.0,
    round_to: float | None = None,
    hemis: tuple = ("left", "right"),
    views: tuple = ("lateral", "medial"),
    mesh: str = "fsaverage",
    title: str | None = None,
    cbar_label: str = "connectivity (t)",
    flatmap_label: str = "cerebellum (SUIT flatmap)",
    output=None,
    dpi: int = 300,
    width: float | None = None,
    journal_key: str = "generic",
    column: str = "double",
    height: float | None = None,
    cortex_frac: float = 0.62,
) -> RenderResult:
    """The field's standard whole-brain panel: inflated cortex plus SUIT flatmap.

    The scale is resolved once here and handed to both anatomies, so the cortex and the
    cerebellum are strictly comparable and one colorbar serves both. This is the property
    a Lead-DBS render does not have, because it contrasts each map independently.

    Width defaults to the journal's double-column measure. Pass ``width`` in inches to
    override.
    """
    apply_style()
    from .cerebellum import flatmap_panel
    from .surface import surface_panel

    spec = journal(journal_key)
    width = width or spec.width(column)
    height = height or width * 0.57

    sc = resolve_scale(
        nifti, cmap=cmap, vmin=vmin, vmax=vmax, threshold=threshold,
        percentile=percentile, round_to=round_to,
    )

    fig = plt.figure(figsize=(width, height))
    # A multi-line title grows downward from its anchor and would land on the "Left" and
    # "Right" column labels, which sit just above the cortex grid. Push the grid down one
    # title line per extra line.
    title_lines = (title.count("\n") + 1) if title else 1
    grid_top = 0.89 - 0.05 * (title_lines - 1)
    outer = fig.add_gridspec(
        1, 2, width_ratios=[cortex_frac, 1 - cortex_frac],
        left=0.01, right=0.99, top=grid_top, bottom=0.17, wspace=0.02,
    )

    nrow, ncol = len(views), len(hemis)
    cortex_grid = outer[0, 0].subgridspec(nrow, ncol, wspace=-0.02, hspace=-0.08)
    cortex_axes = np.empty((nrow, ncol), dtype=object)
    for i in range(nrow):
        for j in range(ncol):
            cortex_axes[i, j] = fig.add_subplot(cortex_grid[i, j], projection="3d")
    surface_panel(
        nifti, cmap=cmap, vmin=sc.vmin, vmax=sc.vmax, threshold=threshold, mesh=mesh,
        hemis=hemis, views=views, colorbar=False, figure=fig, axes=cortex_axes,
    )

    flat_grid = outer[0, 1].subgridspec(3, 1, height_ratios=[0.12, 1.0, 0.12])
    flat_ax = fig.add_subplot(flat_grid[1, 0])
    flatmap_panel(
        nifti, cmap=cmap, vmin=sc.vmin, vmax=sc.vmax, threshold=threshold,
        colorbar=False, title=flatmap_label, figure=fig, axes=flat_ax,
    )

    result = RenderResult(
        fig, list(cortex_axes.ravel()) + [flat_ax], sc.cmap, sc.norm, sc.vmin, sc.vmax,
        threshold,
        provenance={"anatomy": f"inflated {mesh} cortex and SUIT cerebellar flatmap",
                    "grid": f"{'/'.join(views)} x {'/'.join(hemis)}",
                    "scale": sc.describe(),
                    **({"WARNING": sc.coverage_note()} if sc.coverage_note() else {}),
                    "shared_scale": "cortex and cerebellum on one resolved scale",
                    "printed_size": f"{width:.2f} x {height:.2f} in "
                                    f"({spec.name}, {column} column)",
                    "source_grid": space_of(nifti)},
    )

    cax = fig.add_axes([0.30, 0.085, 0.40, 0.030])
    cb = fig.colorbar(result.mappable, cax=cax, orientation="horizontal")
    cb.outline.set_visible(False)
    cb.ax.tick_params(labelsize=7, length=2)
    cb.set_ticks([sc.vmin, 0, sc.vmax])
    cb.set_label(cbar_label, fontsize=8, labelpad=2)

    if title:
        fig.suptitle(title, fontsize=10, fontweight="bold", y=0.98)
    if output is not None:
        result.save(output, dpi=dpi)
    return result


def grid(
    nrow: int,
    ncol: int,
    *,
    journal_key: str = "generic",
    column: str = "double",
    width: float | None = None,
    height: float | None = None,
    aspect: float = 0.62,
    **gridspec_kwargs,
):
    """A figure and axes grid authored at a journal's true printed width.

    Returns ``(figure, axes)`` where axes is an ``nrow`` by ``ncol`` object array, so a
    composite can be assembled by handing individual axes to the renderers.
    """
    apply_style()
    spec = journal(journal_key)
    width = width or spec.width(column)
    height = height or width * aspect
    fig = plt.figure(figsize=(width, height))
    gs = fig.add_gridspec(nrow, ncol, **gridspec_kwargs)
    axes = np.empty((nrow, ncol), dtype=object)
    for i in range(nrow):
        for j in range(ncol):
            axes[i, j] = fig.add_subplot(gs[i, j])
    return fig, axes


def label_panels(axes, labels=None, *, size: float = 10, weight: str = "bold",
                 dx: float = -0.02, dy: float = 0.012) -> None:
    """Put A, B, C outside the top-left corner of each axes.

    Panel letters go outside the axes, not inside, because inside they land on the data
    and readers of a brain figure cannot tell a letter from an annotation.
    """
    axes = np.asarray(axes, dtype=object).ravel()
    labels = labels or [chr(ord("A") + i) for i in range(len(axes))]
    for ax, text in zip(axes, labels):
        fig = ax.get_figure()
        pos = ax.get_position()
        fig.text(max(pos.x0 + dx, 0.004), min(pos.y1 + dy, 0.996), text,
                 fontsize=size, fontweight=weight, ha="left", va="bottom")
