"""The cerebellum as a SUIT flatmap.

Cerebellar anatomy on standard slices is unreadable to most readers, which is why the
published figures in this literature show a SUIT flatmap instead and say so in the
Methods. ``space="FSL"`` samples an MNI152 volume onto the flatmap directly through the
FSL-MNI152 cerebellar surfaces, with no intermediate SUIT reslicing step.
"""

from __future__ import annotations

import contextlib

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.collections import PolyCollection

from ._deps import require
from .io import RenderResult, load_map, space_of
from .scale import resolve_scale
from .style import apply_style

__all__ = ["flatmap_panel", "map_to_flatmap"]


def _draw_faces(vertices, faces, face_color, borders, bordercolor, bordersize,
                new_figure, backgroundcolor, frame):
    """Draw the flatmap triangles as one PolyCollection.

    A drop-in replacement for SUITPy's own matplotlib renderer, which builds one
    ``Polygon`` per face and calls it as ``Polygon(xy, True)``. That positional
    ``closed`` argument was removed in matplotlib 3.9, so SUITPy 1.3.2 cannot draw a
    flatmap on any current matplotlib. Only the drawing primitive is replaced here:
    the sampling, colour mapping, underlay blending, thresholding, and border geometry
    all remain SUITPy's, so nothing about the science changes.

    Building one PolyCollection instead of ~28,000 Polygon patches is also roughly an
    order of magnitude faster.
    """
    vertices = np.asarray(vertices)
    faces = np.asarray(faces)
    if frame is None:
        frame = [np.nanmin(vertices[:, 0]), np.nanmax(vertices[:, 0]),
                 np.nanmin(vertices[:, 1]), np.nanmax(vertices[:, 1])]
    inside = ((vertices[:, 0] >= frame[0]) & (vertices[:, 0] <= frame[1])
              & (vertices[:, 1] >= frame[2]) & (vertices[:, 1] <= frame[3]))
    keep = np.any(inside[faces], axis=1)

    collection = PolyCollection(
        vertices[faces[keep], 0:2],
        facecolors=np.asarray(face_color)[keep],
        edgecolors=np.asarray(face_color)[keep],
        linewidths=0.5,
    )
    if new_figure:
        plt.figure(figsize=(7, 7))
    ax = plt.gca()
    ax.add_collection(collection)
    ax.set_xlim(frame[0], frame[1])
    ax.set_ylim(frame[2], frame[3])
    ax.axis("equal")
    ax.axis("off")
    plt.gcf().set_facecolor(backgroundcolor)

    if borders is not None:
        borders = np.asarray(borders)
        ax.plot(borders[:, 0], borders[:, 1], color=bordercolor, marker=".",
                linestyle="None", markersize=bordersize, linewidth=0)
    return ax


@contextlib.contextmanager
def _modern_matplotlib(flatmap):
    """Swap SUITPy's renderer for ours only while we are drawing."""
    original = flatmap._render_matplotlib
    flatmap._render_matplotlib = _draw_faces
    try:
        yield
    finally:
        flatmap._render_matplotlib = original


def map_to_flatmap(
    nifti,
    *,
    space: str = "FSL",
    ignore_zeros: bool = True,
    depths=(0.0, 0.2, 0.4, 0.6, 0.8, 1.0),
) -> np.ndarray:
    """Sample a volume onto the SUIT flatmap vertices."""
    flatmap = require("SUITPy.flatmap")
    data = flatmap.vol_to_surf(
        load_map(nifti), space=space, ignore_zeros=ignore_zeros, depths=list(depths)
    )
    data = np.asarray(data, dtype=float)
    return data[:, 0] if data.ndim > 1 else data


def flatmap_panel(
    nifti,
    *,
    cmap="lnm_cold_hot",
    vmin: float | None = None,
    vmax: float | None = None,
    threshold=None,
    space: str = "FSL",
    percentile: float = 98.0,
    round_to: float | None = None,
    borders: bool = True,
    bordercolor: str = "0.35",
    bordersize: float = 1.2,
    underscale: tuple = (-0.6, 0.6),
    colorbar: bool = True,
    cbar_label: str | None = None,
    title: str | None = None,
    figure=None,
    axes=None,
    figsize: tuple = (3.2, 3.0),
) -> RenderResult:
    """Draw a map on the SUIT flatmap, on the same scale as its cortical panel.

    Sub-threshold vertices are left transparent so the grey cerebellar underlay shows
    through, matching the cortex panel's treatment of the same band.
    """
    apply_style()
    flatmap = require("SUITPy.flatmap")
    sc = resolve_scale(
        nifti, cmap=cmap, vmin=vmin, vmax=vmax, threshold=threshold,
        percentile=percentile, round_to=round_to,
    )
    data = map_to_flatmap(nifti, space=space)

    if axes is None:
        figure = figure or plt.figure(figsize=figsize)
        # Hold back a band at the bottom for the colorbar and its label; a full-height
        # axes pushes both off the canvas.
        base = 0.22 if colorbar else 0.02
        axes = figure.add_axes([0.02, base, 0.96, (0.90 if title else 0.97) - base])
    else:
        figure = figure or axes.get_figure()
    plt.sca(axes)

    with _modern_matplotlib(flatmap):
        flatmap.plot(
            data.copy(),  # SUITPy thresholds in place; keep our array clean
            overlay_type="func",
            cmap=sc.cmap,
            cscale=[sc.vmin, sc.vmax],
            threshold=list(sc.threshold_band) if sc.threshold_band is not None else None,
            borders="borders.txt" if borders else None,
            bordercolor=bordercolor,
            bordersize=bordersize,
            underscale=list(underscale),
            new_figure=False,
            colorbar=False,
            backgroundcolor="w",
        )
    axes.set_aspect("equal")
    axes.axis("off")
    if title:
        axes.set_title(title, fontsize=9, pad=2)

    result = RenderResult(
        figure, [axes], sc.cmap, sc.norm, sc.vmin, sc.vmax, threshold,
        provenance={"anatomy": "SUIT cerebellar flatmap (Diedrichsen & Zotow 2015)",
                    "sampling": f"SUITPy vol_to_surf, space={space}",
                    "scale": sc.describe(),
                    **({"WARNING": sc.coverage_note()} if sc.coverage_note() else {}), "source_grid": space_of(nifti)},
    )
    if colorbar:
        _colorbar(figure, axes, result, cbar_label)
    return result


def _colorbar(figure, axes, result: RenderResult, label: str | None) -> None:
    pos = axes.get_position()
    cax = figure.add_axes(
        [pos.x0 + pos.width * 0.30, max(pos.y0 - 0.10, 0.115), pos.width * 0.40, 0.032]
    )
    cb = figure.colorbar(result.mappable, cax=cax, orientation="horizontal")
    cb.outline.set_visible(False)
    cb.ax.tick_params(labelsize=7, length=2)
    cb.set_ticks([result.vmin, 0, result.vmax])
    if label:
        cb.set_label(label, fontsize=8, labelpad=2)
