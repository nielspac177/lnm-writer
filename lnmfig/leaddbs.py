"""Reading Lead-DBS geometry, mostly without MATLAB.

Lead-DBS holds things no Python toolkit has: subcortical atlases segmented against
histology, electrode reconstructions in template space, stimulation volumes, and
normative tract bundles. The question is how to get them into a figure.

The approach here is **geometry out, rendering in Python**. Lead-DBS's own 3-D scene
functions want a live figure window, and driving them headlessly means a framebuffer,
software OpenGL, and a screenshot whose resolution and colour you do not fully control.
Reading the geometry instead and rendering it in matplotlib gives a vector figure, a
scale shared with every other panel, and a pipeline that runs in continuous integration.

Most of it needs no MATLAB at all, because Lead-DBS stores its atlases as one NIfTI per
structure, and an isosurface of a NIfTI is a mesh. MATLAB is needed only for artifacts
stored in MATLAB's own format that have no NIfTI equivalent, chiefly fibre tracts.

.. warning::
   Do not call ``ea_getptopts`` on a dataset you care about from a scripted session.
   Some Lead-DBS checkouts carry a local patch that copies files out of ``rawdata/``
   when options are read, so *reading* a subject's options can modify the dataset.
   Nothing in this module calls it, and :func:`export_via_matlab` runs only the script
   shipped alongside this file.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

import numpy as np

from ._deps import require
from .io import load_map

__all__ = [
    "find_leaddbs",
    "list_atlases",
    "atlas_structures",
    "structure_mesh",
    "write_stl",
    "read_reconstruction",
    "render_structures",
    "export_via_matlab",
]

_TEMPLATE_SPACES = ("MNI152NLin2009bAsym", "MNI152NLin2009cAsym")


def find_leaddbs(root=None) -> Path:
    """Locate a Lead-DBS installation.

    Checks the argument, then ``LEADDBS_ROOT``, then the usual sibling checkouts. Raises
    with what it tried rather than guessing, because rendering against the wrong template
    space produces a figure that looks right and is not.
    """
    candidates = []
    if root:
        candidates.append(Path(root))
    if os.environ.get("LEADDBS_ROOT"):
        candidates.append(Path(os.environ["LEADDBS_ROOT"]))
    candidates += [Path.home() / "leaddbs", Path("/Volumes/Niels_mac/leaddbs-develop"),
                   Path("/Volumes/Niels_mac/leaddbs-master")]
    for candidate in candidates:
        if (candidate / "templates" / "space").is_dir():
            return candidate
    raise FileNotFoundError(
        "Could not find a Lead-DBS installation. Set LEADDBS_ROOT, or pass root=. "
        f"Tried: {', '.join(str(c) for c in candidates)}"
    )


def _space_dir(root: Path, space: str | None = None) -> Path:
    base = root / "templates" / "space"
    if space:
        path = base / space
        if not path.is_dir():
            raise FileNotFoundError(f"No template space {space!r} under {base}.")
        return path
    for name in _TEMPLATE_SPACES:
        if (base / name).is_dir():
            return base / name
    available = sorted(p.name for p in base.iterdir() if p.is_dir())
    raise FileNotFoundError(f"No known template space under {base}. Found: {available}")


def list_atlases(root=None, space: str | None = None) -> list:
    """Every atlas directory in the installation's template space."""
    atlases = _space_dir(find_leaddbs(root), space) / "atlases"
    if not atlases.is_dir():
        raise FileNotFoundError(f"No atlases directory at {atlases}.")
    return sorted(p.name for p in atlases.iterdir()
                  if p.is_dir() and not p.name.startswith("."))


def atlas_structures(atlas: str, root=None, space: str | None = None) -> dict:
    """Map structure name to file path, per hemisphere, for one atlas.

    Returns ``{"lh": {...}, "rh": {...}, "mixed": {...}}``. Lead-DBS atlases store one
    NIfTI per structure per side, which is what makes a Python-only mesh possible.
    """
    directory = _space_dir(find_leaddbs(root), space) / "atlases" / atlas
    if not directory.is_dir():
        available = list_atlases(root, space)
        raise FileNotFoundError(
            f"No atlas {atlas!r}. Available: {', '.join(available[:12])}"
            f"{' ...' if len(available) > 12 else ''}"
        )
    out = {}
    for side in ("lh", "rh", "mixed"):
        side_dir = directory / side
        if side_dir.is_dir():
            out[side] = {
                p.name.replace(".nii.gz", "").replace(".nii", ""): p
                for p in sorted(side_dir.iterdir())
                if p.suffix in {".nii", ".gz"} and not p.name.startswith(".")
            }
    if not out:
        raise FileNotFoundError(
            f"Atlas {atlas!r} has no lh/rh/mixed subdirectories with NIfTI structures. "
            "Some atlases ship only as atlas_index.mat, which needs export_via_matlab."
        )
    return out


def structure_mesh(nifti, *, level: float | None = None, smooth_mm: float = 0.6,
                   step: int = 1):
    """An isosurface mesh of a structure, in millimetre world coordinates.

    Returns ``(vertices, faces)``. Vertices are transformed through the image affine, so
    the mesh lands in the same millimetre space as everything else in the figure and can
    be plotted against electrode coordinates without a second registration step.
    """
    measure = require("skimage.measure")
    img = load_map(nifti)
    data = np.nan_to_num(np.asarray(img.dataobj, dtype=float))
    if smooth_mm and smooth_mm > 0:
        from scipy.ndimage import gaussian_filter

        zooms = np.array(img.header.get_zooms()[:3], dtype=float)
        data = gaussian_filter(data, sigma=smooth_mm / np.maximum(zooms, 1e-6))

    finite = data[np.isfinite(data)]
    if level is None:
        peak = float(finite.max()) if finite.size else 0.0
        if peak <= 0:
            raise ValueError("Structure image has no positive values to contour.")
        # Half the peak is the usual choice for a probabilistic structure and is exact
        # for a binary mask.
        level = peak * 0.5

    vertices, faces, _, _ = measure.marching_cubes(data, level=level, step_size=step)
    affine = img.affine
    world = vertices @ affine[:3, :3].T + affine[:3, 3]
    return world, faces


def write_stl(vertices, faces, path) -> Path:
    """Write a binary STL, so a mesh can go to any 3-D tool without MATLAB."""
    vertices = np.asarray(vertices, dtype=np.float32)
    faces = np.asarray(faces, dtype=np.int64)
    triangles = vertices[faces]
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    lengths = np.linalg.norm(normals, axis=1, keepdims=True)
    normals = np.divide(normals, np.where(lengths == 0, 1, lengths))

    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "wb") as handle:
        handle.write(b"lnmfig binary STL".ljust(80, b"\0"))
        handle.write(np.uint32(len(faces)).tobytes())
        record = np.zeros(len(faces), dtype=np.dtype([
            ("normal", "<f4", 3), ("v", "<f4", (3, 3)), ("attr", "<u2")]))
        record["normal"] = normals
        record["v"] = triangles
        handle.write(record.tobytes())
    return path


def read_reconstruction(mat_path) -> dict:
    """Read a Lead-DBS ``ea_reconstruction.mat`` without MATLAB.

    Returns the electrode contact coordinates and trajectory per side, in whichever
    spaces the file stores. Loading the .mat directly avoids Lead-DBS's option-reading
    path entirely, which is the path that can modify a dataset.
    """
    sio = require("scipy.io")
    mat_path = Path(mat_path)
    raw = sio.loadmat(str(mat_path), squeeze_me=True, struct_as_record=False)
    if "reco" not in raw:
        raise ValueError(
            f"{mat_path.name} has no 'reco' struct. Keys present: "
            f"{[k for k in raw if not k.startswith('__')]}"
        )
    reco = raw["reco"]
    out = {"file": str(mat_path), "spaces": {}}
    for space in ("mni", "scrf", "native", "acpc"):
        block = getattr(reco, space, None)
        if block is None:
            continue
        entry = {}
        for field in ("coords_mm", "trajectory", "markers"):
            value = getattr(block, field, None)
            if value is None:
                continue
            if field == "markers":
                entry["markers"] = "present"
                continue
            try:
                entry[field] = [np.asarray(side, dtype=float).tolist()
                                for side in np.atleast_1d(value)]
            except Exception:
                entry[field] = "unreadable"
        if entry:
            out["spaces"][space] = entry
    if not out["spaces"]:
        raise ValueError(f"No coordinate blocks found in {mat_path.name}.")
    return out


def render_structures(
    structures,
    *,
    ax=None,
    colors=None,
    alpha: float = 0.35,
    points=None,
    point_color: str = "#c9622f",
    elev: float = 18,
    azim: float = -60,
    level: float | None = None,
    figsize: tuple = (4.0, 3.4),
):
    """Draw atlas structures as translucent 3-D surfaces, with optional points.

    ``structures`` is a mapping of label to NIfTI path. ``points`` is an ``(n, 3)`` array
    of millimetre coordinates, for electrode contacts or peak locations. Everything is in
    world millimetres, so the structures and the points are in one space by construction.
    """
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection

    from .style import apply_style

    apply_style()
    import matplotlib.pyplot as plt

    if ax is None:
        figure = plt.figure(figsize=figsize)
        ax = figure.add_subplot(111, projection="3d")

    palette = colors or ["#356a86", "#9d5a76", "#3d7a5c", "#9b6f2a", "#6a5d8a"]
    bounds = []
    for i, (label, path) in enumerate(dict(structures).items()):
        vertices, faces = structure_mesh(path, level=level)
        collection = Poly3DCollection(
            vertices[faces], alpha=alpha, linewidths=0,
            facecolor=palette[i % len(palette)], edgecolor="none",
        )
        ax.add_collection3d(collection)
        bounds.append((vertices.min(axis=0), vertices.max(axis=0)))
        ax.plot([], [], color=palette[i % len(palette)], linewidth=4, label=label)

    if points is not None:
        points = np.atleast_2d(np.asarray(points, dtype=float))
        ax.scatter(points[:, 0], points[:, 1], points[:, 2], s=14,
                   color=point_color, depthshade=False, zorder=5)
        bounds.append((points.min(axis=0), points.max(axis=0)))

    if bounds:
        low = np.min([b[0] for b in bounds], axis=0)
        high = np.max([b[1] for b in bounds], axis=0)
        centre, span = (low + high) / 2, float(np.max(high - low)) / 2 * 1.15
        for setter, c in zip((ax.set_xlim, ax.set_ylim, ax.set_zlim), centre):
            setter(c - span, c + span)
    ax.set_box_aspect((1, 1, 1))
    ax.view_init(elev=elev, azim=azim)
    ax.set_xlabel("x (mm)", fontsize=7)
    ax.set_ylabel("y (mm)", fontsize=7)
    ax.set_zlabel("z (mm)", fontsize=7)
    ax.tick_params(labelsize=6)
    ax.legend(frameon=False, fontsize=6.5, loc="upper left")
    return ax


def export_via_matlab(
    outputs,
    *,
    leaddbs_root=None,
    matlab: str | None = None,
    what: str = "fibers",
    fibers=None,
    max_streamlines: int = 400,
    timeout: int = 900,
) -> dict:
    """Run the bundled headless MATLAB exporter for artifacts Python cannot read.

    Only fibre tracts need this: they are stored in MATLAB's own format with no NIfTI
    equivalent. Atlases and reconstructions are read directly by the functions above.

    The script writes plain files (JSON and TSV) and opens no figure window, so it runs
    under ``-batch`` without a display. It never touches subject options, which is the
    Lead-DBS path that can modify a dataset.
    """
    outputs = Path(outputs)
    outputs.mkdir(parents=True, exist_ok=True)
    script = Path(__file__).with_name("matlab") / "lnmfig_export.m"
    if not script.exists():
        raise FileNotFoundError(f"Bundled exporter missing at {script}.")

    binary = matlab or shutil.which("matlab") or _find_matlab()
    if not binary:
        raise FileNotFoundError(
            "MATLAB was not found. Pass matlab='/path/to/matlab', or add it to PATH. "
            "Only fibre-tract export needs MATLAB; atlases and reconstructions do not."
        )

    arguments = {
        "leaddbs_root": str(find_leaddbs(leaddbs_root)),
        "out_dir": str(outputs),
        "what": what,
        "fibers": str(fibers) if fibers else "",
        "max_streamlines": int(max_streamlines),
    }
    (outputs / "lnmfig_export_args.json").write_text(json.dumps(arguments, indent=2))

    command = [
        binary, "-nodesktop", "-nosplash", "-batch",
        f"addpath('{script.parent}'); lnmfig_export('{outputs / 'lnmfig_export_args.json'}');",
    ]
    completed = subprocess.run(command, capture_output=True, text=True, timeout=timeout)
    return {
        "returncode": completed.returncode,
        "stdout": completed.stdout[-4000:],
        "stderr": completed.stderr[-4000:],
        "outputs": sorted(str(p) for p in outputs.iterdir()),
    }


def _find_matlab() -> str | None:
    for app in sorted(Path("/Applications").glob("MATLAB_R*.app"), reverse=True):
        for candidate in (app / "bin" / "matlab", app / "bin" / "maci64" / "matlab",
                          app / "bin" / "maca64" / "matlab"):
            if candidate.exists():
                return str(candidate)
    return None
