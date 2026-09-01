"""lnmfig — publication figures for connectome-based localization papers.

The figures in this literature follow a fixed grammar: a signed statistical map on a
cold-hot diverging scale, thresholded so the sub-threshold band goes transparent and the
anatomy shows through; the cortex as an inflated surface; the cerebellum as a SUIT
flatmap because cerebellar anatomy is unreadable on slices; sensitivity beside
specificity; the second modality overlaid on the first rather than beside it.

This package draws that grammar. Three things it does that a bare nilearn call does not:

  * **One scale, resolved once.** A cortex panel and a cerebellum panel drawn by two
    different toolkits share a colormap, symmetric limits, and a threshold, because a
    reader compares them and they are only comparable if the scale is identical.
  * **True printed size.** Figures are authored at the journal's column width in inches
    and exported without ``bbox_inches="tight"``, so the declared canvas is the delivered
    canvas and nothing silently shrinks below the minimum legible font size.
  * **Provenance.** Every render can emit the caption elements the genre requires -
    threshold, correction, template, test, sidedness - so a caption cannot quietly omit
    the number that makes the panel interpretable.

Entry points:

    from lnmfig import surface_panel, flatmap_panel, cortex_and_cerebellum
    from lnmfig import montage, glass_overlap, convergence_panel
    from lnmfig import audit_figure, caption_stub

Or the command line: ``lnmfig surface map.nii.gz --threshold 2.5 -o fig2``.
"""

from __future__ import annotations

__version__ = "0.1.0"

from .scale import Scale, auto_threshold, resolve_scale, symmetric_limits
from .style import (
    JOURNALS,
    LEAD_DIV,
    apply_style,
    journal,
    lnm_cold_hot,
    resolve_cmap,
)
from .io import RenderResult, load_map, map_values

__all__ = [
    "__version__",
    "Scale",
    "RenderResult",
    "JOURNALS",
    "LEAD_DIV",
    "apply_style",
    "auto_threshold",
    "caption_stub",
    "cortex_and_cerebellum",
    "audit_figure",
    "convergence_panel",
    "flatmap_panel",
    "glass_overlap",
    "journal",
    "lnm_cold_hot",
    "load_map",
    "map_values",
    "montage",
    "resolve_cmap",
    "resolve_scale",
    "surface_panel",
    "symmetric_limits",
]


def __getattr__(name: str):
    """Import the heavy renderers lazily.

    Importing lnmfig must not pull in nilearn and SUITPy, which together take seconds and
    are optional extras. Anyone who only wants a colormap or the audit should not pay for
    a surface toolkit they never call.
    """
    lazy = {
        "surface_panel": ("lnmfig.surface", "surface_panel"),
        "flatmap_panel": ("lnmfig.cerebellum", "flatmap_panel"),
        "cortex_and_cerebellum": ("lnmfig.compose", "cortex_and_cerebellum"),
        "montage": ("lnmfig.volume", "montage"),
        "glass_overlap": ("lnmfig.volume", "glass_overlap"),
        "convergence_panel": ("lnmfig.panels", "convergence_panel"),
        "audit_figure": ("lnmfig.audit", "audit_figure"),
        "caption_stub": ("lnmfig.caption", "caption_stub"),
    }
    if name in lazy:
        import importlib

        module, attr = lazy[name]
        return getattr(importlib.import_module(module), attr)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
