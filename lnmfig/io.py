"""Loading maps, and the result type every renderer returns.

``RenderResult`` carries the figure together with the scale that produced it. That
pairing is what lets one shared colorbar serve a cortex panel and a cerebellum panel
drawn by two different toolkits, and what lets a caption be generated from the render
rather than typed from memory.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import matplotlib as mpl
import matplotlib.pyplot as plt
import nibabel as nib
import numpy as np
from matplotlib.colors import Normalize

__all__ = ["RenderResult", "load_map", "map_values", "voxel_size", "space_of"]


def load_map(nifti) -> nib.Nifti1Image:
    """Accept a path or an already-loaded image and return a NIfTI image."""
    if isinstance(nifti, (str, Path)):
        path = Path(nifti)
        if not path.exists():
            raise FileNotFoundError(f"No such NIfTI file: {path}")
        return nib.load(str(path))
    return nifti


def map_values(nifti) -> np.ndarray:
    """Finite voxel values, with NaN and inf coerced to zero as they are displayed."""
    data = load_map(nifti).get_fdata()
    return np.nan_to_num(data, nan=0.0, posinf=0.0, neginf=0.0)


def voxel_size(nifti) -> tuple[float, ...]:
    """Voxel dimensions in millimetres."""
    return tuple(float(z) for z in load_map(nifti).header.get_zooms()[:3])


def space_of(nifti) -> str:
    """A short description of the image grid, for captions and audit messages.

    There is no reliable field in a NIfTI header that names the template, so this
    reports the shape and voxel size and leaves the template name to the caller. A
    caption that says "MNI152" when the grid is 91x109x91 at 2 mm is at least checkable.
    """
    img = load_map(nifti)
    zooms = voxel_size(img)
    shape = "x".join(str(int(s)) for s in img.shape[:3])
    return f"{shape} at {zooms[0]:g}x{zooms[1]:g}x{zooms[2]:g} mm"


@dataclass
class RenderResult:
    """A rendered figure plus the scale that produced it."""

    figure: plt.Figure
    axes: list = field(default_factory=list)
    cmap: mpl.colors.Colormap | None = None
    norm: Normalize | None = None
    vmin: float | None = None
    vmax: float | None = None
    threshold: object | None = None
    provenance: dict = field(default_factory=dict)

    @property
    def mappable(self) -> mpl.cm.ScalarMappable:
        sm = mpl.cm.ScalarMappable(norm=self.norm, cmap=self.cmap)
        sm.set_array([])
        return sm

    def save(
        self,
        stem,
        *,
        formats: tuple = ("png", "pdf"),
        dpi: int = 300,
        transparent: bool = False,
        tight: bool = False,
    ) -> list:
        """Write ``stem.<ext>`` for each format and return the paths.

        ``tight`` is off by default and should usually stay off. ``bbox_inches="tight"``
        crops to the drawn content, so the delivered figure is no longer the size it was
        authored at, and a figure authored at a journal's column width silently stops
        being that width. Author the canvas correctly instead.
        """
        stem = Path(stem)
        stem.parent.mkdir(parents=True, exist_ok=True)
        written = []
        for ext in formats:
            path = stem.with_suffix(f".{ext}")
            self.figure.savefig(
                path,
                dpi=dpi,
                transparent=transparent,
                facecolor=self.figure.get_facecolor(),
                **({"bbox_inches": "tight"} if tight else {}),
            )
            written.append(path)
        return written

    def size_inches(self) -> tuple[float, float]:
        w, h = self.figure.get_size_inches()
        return float(w), float(h)

    def close(self) -> None:
        plt.close(self.figure)
