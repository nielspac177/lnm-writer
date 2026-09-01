"""Optional-dependency guards that fail with an instruction, not a traceback."""

from __future__ import annotations

import importlib
import importlib.util

_EXTRAS = {
    "nilearn": "surface",
    "SUITPy": "cerebellum",
    "pandas": "stats",
    "skimage": "mesh",
}

_INSTALL_NAME = {"skimage": "scikit-image"}


def _installed(top: str) -> bool:
    try:
        return importlib.util.find_spec(top) is not None
    except (ImportError, ValueError):
        return False


def require(module: str):
    """Import an optional dependency or submodule, or raise with the reason.

    Accepts a dotted path, because `import nilearn` does not bind `nilearn.plotting`
    and the caller almost always wants the submodule.

    A package that is present but fails to import is reported as exactly that, with the
    underlying error. Telling someone to install what they already have wastes their time
    and hides the real problem, which is usually a version conflict.
    """
    if module.split(".")[0] == "SUITPy":
        _patch_suitpy_matplotlib()
    try:
        return importlib.import_module(module)
    except ImportError as exc:
        top = module.split(".")[0]
        package = _INSTALL_NAME.get(top, top)
        if _installed(top):
            raise ImportError(
                f"{package} is installed but failed to import: {exc}. This is usually a "
                f"version conflict with another package rather than a missing install."
            ) from exc
        extra = _EXTRAS.get(top, "all")
        raise ImportError(
            f"{package} is needed for this renderer and is not installed. "
            f"Install it with:  pip install 'lnmfig[{extra}]'   (or: pip install {package})"
        ) from exc


def _patch_suitpy_matplotlib() -> None:
    """Restore ``matplotlib.cm.get_cmap`` for SUITPy on matplotlib 3.9 and later.

    SUITPy 1.3.2 imports ``get_cmap`` from ``matplotlib.cm`` at module load. That
    function was deprecated in matplotlib 3.7 and removed in 3.9, so on any current
    matplotlib SUITPy cannot be imported at all and the cerebellar flatmap is simply
    unavailable.

    Rather than pinning every user of this package to an old matplotlib, the removed name
    is restored as the one-line equivalent it always was. The alternative, pinning, would
    hold back every other figure in the paper to fix one import.
    """
    import matplotlib
    import matplotlib.cm

    if hasattr(matplotlib.cm, "get_cmap"):
        return
    matplotlib.cm.get_cmap = lambda name=None, lut=None: (
        matplotlib.colormaps[name] if lut is None else matplotlib.colormaps[name].resampled(lut)
    )
