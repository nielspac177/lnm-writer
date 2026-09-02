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
    "structures_panel",
    "structure_mesh",
    "export_via_matlab",
]

_TEMPLATE_SPACES = ("MNI152NLin2009bAsym", "MNI152NLin2009cAsym")


def find_leaddbs(root=None) -> Path:
    """Locate a Lead-DBS installation.

    An explicit ``root`` is authoritative: if it is given and does not hold a template
    space, that is an error rather than a reason to search elsewhere. Silently falling
    back to a different installation would render against a different template space,
    which produces a figure that looks correct and is not.

    Otherwise the search is ``LEADDBS_ROOT``, then the conventional locations under the
    home directory.
    """
    if root:
        candidate = Path(root)
        if (candidate / "templates" / "space").is_dir():
            return candidate
        raise FileNotFoundError(
            f"{candidate} is not a Lead-DBS installation: no templates/space directory. "
            "Tried only this path, because an explicit root is taken as authoritative."
        )

    candidates = []
    if os.environ.get("LEADDBS_ROOT"):
        candidates.append(Path(os.environ["LEADDBS_ROOT"]))
    candidates += [Path.home() / "leaddbs", Path.home() / "Documents" / "MATLAB" / "leaddbs",
                   Path.home() / "dev" / "leaddbs"]
    for candidate in candidates:
        if (candidate / "templates" / "space").is_dir():
            return candidate
    raise FileNotFoundError(
        "Could not find a Lead-DBS installation. Set LEADDBS_ROOT to it, or pass root=. "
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


# Anatomical camera positions, as (position, focal_point, view_up) directions. Lead-DBS
# scenes are conventionally viewed from an anterior-left-superior oblique, which shows the
# thalamic and pallidal structures separated rather than stacked.
_VIEWS = {
    # Anterior-superior with a slight medial tilt. A straight lateral view of left-sided
    # structures puts the pallidum in front of the thalamus, subthalamic nucleus and red
    # nucleus, which is anatomically true and useless as a figure.
    "oblique": ((-0.45, 1.0, 0.55), (0, 0, 1)),
    "lateral-oblique": ((-1.0, 0.75, 0.45), (0, 0, 1)),
    # A true sagittal camera, anterior to the left. This is the Lead-DBS default for a
    # tract figure and the view these bundles are conventionally shown in.
    "sagittal": ((-1, 0, 0), (0, 0, 1)),
    "anterior": ((0, 1, 0), (0, 0, 1)),
    "posterior": ((0, -1, 0), (0, 0, 1)),
    "left": ((-1, 0, 0), (0, 0, 1)),
    "right": ((1, 0, 0), (0, 0, 1)),
    "superior": ((0, 0, 1), (0, 1, 0)),
    "inferior": ((0, 0, -1), (0, 1, 0)),
}

# Muted, distinguishable hues. Saturated colours glow on a black scene and turn to poster
# paint on white, which is the usual reason a re-coloured render stops looking anatomical.
_STRUCTURE_COLORS = ["#4878a8", "#a8577a", "#4a8f68", "#b08030", "#7a6a9c",
                     "#c07050", "#5f8f9c", "#96795a"]


# Two scene styles. The Lead-DBS one is what the published renders look like: a dark
# ground, a faint translucent brain hull for context, and saturated lit structures inside
# it. Structures floating on white with no hull read as a chart, which is what the first
# version of this function produced.
_SCENES = {
    # The dark variant Lead-DBS exports by default.
    "leaddbs": {"background": "#000000", "glass_color": "#9ea8b8", "glass_opacity": 0.055,
                "opacity": 0.85, "glass": "cortex", "label_color": "#ffe14d"},
    # The same scene on white, for a figure that will be printed on paper.
    "leaddbs-light": {"background": "#ffffff", "glass_color": "#7c8698", "glass_opacity": 0.062,
                      "opacity": 0.85, "glass": "cortex", "label_color": "#4a4a4a"},
    "paper": {"background": "#ffffff", "glass_color": "#8a8a8a", "glass_opacity": 0.09,
              "opacity": 0.7, "glass": "brainmask", "label_color": "#5d5a56"},
    "bare": {"background": "#ffffff", "glass_color": "#8a8a8a", "glass_opacity": 0.05,
             "opacity": 0.55, "glass": None, "label_color": "#5d5a56"},
}

# Where each orientation letter sits, as a direction from the scene centre.
_ORIENTATION = {"L": (-1, 0, 0), "R": (1, 0, 0), "A": (0, 1, 0), "P": (0, -1, 0),
                "S": (0, 0, 1), "I": (0, 0, -1)}

# Which four letters are legible from each camera, in the order Lead-DBS prints them.
_VIEW_LABELS = {
    "anterior": ("R", "L", "S", "I"), "posterior": ("L", "R", "S", "I"),
    "left": ("P", "A", "S", "I"), "right": ("A", "P", "S", "I"),
    "superior": ("L", "R", "A", "P"), "inferior": ("L", "R", "P", "A"),
    "oblique": ("L", "R", "S", "I"), "lateral-oblique": ("P", "A", "S", "I"),
    "sagittal": ("P", "A", "S", "I"),
}


def _template_brainmask():
    """The template brain mask, for the glass hull, when a Lead-DBS install is findable."""
    try:
        space = _space_dir(find_leaddbs())
    except FileNotFoundError:
        return None
    for name in ("brainmask.nii.gz", "brainmask.nii", "mask.nii.gz"):
        candidate = space / name
        if candidate.exists():
            return candidate
    return None


def _add_orientation_labels(plotter, centre, extent, view, color):
    """Orientation letters at the scene margins, the way Lead-DBS prints them.

    A legend box would have to be typeset and cannot be, so the scene carries only the
    four single letters that tell a reader which way they are looking. Anything with words
    in it belongs in the matplotlib layer.
    """
    import numpy as _np

    for letter in _VIEW_LABELS.get(view, ("L", "R", "S", "I")):
        direction = _np.asarray(_ORIENTATION[letter], dtype=float)
        offset = direction * (_np.abs(direction) * extent).sum() * 0.60
        plotter.add_point_labels(
            [tuple(centre + offset)], [letter], text_color=color, font_size=26,
            shape=None, show_points=False, always_visible=True, bold=True,
        )


def _smooth_polydata(vertices, faces, *, iterations: int = 30):
    """A PyVista surface with smoothed geometry and per-vertex normals.

    Marching cubes on a 0.5 mm or 1 mm grid leaves visible voxel terracing. Taubin
    smoothing removes it without the shrinkage plain Laplacian smoothing causes, which
    matters when the mesh is a nucleus whose size is the point.
    """
    pv = require("pyvista")
    import numpy as _np

    faces = _np.asarray(faces)
    padded = _np.hstack([_np.full((faces.shape[0], 1), 3, dtype=faces.dtype), faces])
    mesh = pv.PolyData(_np.asarray(vertices, dtype=float), padded.ravel())
    if iterations:
        mesh = mesh.smooth_taubin(n_iter=iterations, pass_band=0.1)
    return mesh.compute_normals(auto_orient_normals=True, split_vertices=False)


def render_structures(
    structures=None,
    *,
    tracts=None,
    tract_colors=None,
    max_streamlines: int = 220,
    tube_radius: float = 0.1,
    tract_opacity: float = 0.55,
    points=None,
    trajectories=None,
    glass=None,
    view: str = "oblique",
    scene: str = "leaddbs",
    colors=None,
    opacity=None,
    glass_opacity: float | None = None,
    point_color: str = "#ff8c1a",
    point_radius: float = 0.7,
    background: str | None = None,
    orientation_labels: bool = True,
    hemi: str = "lh",
    root=None,
    projection: str = "orthographic",
    window_size: tuple = (1500, 1400),
    zoom: float = 1.0,
    level: float | None = None,
    smooth: int = 30,
    labels: bool = True,
    output=None,
    engine: str = "auto",
    return_labels: bool = False,
):
    """Render atlas structures as lit, smooth-shaded, translucent surfaces.

    ``structures`` maps a label to a NIfTI path. ``points`` is an ``(n, 3)`` array of
    millimetre coordinates for contacts or peaks; ``trajectories`` is a list of ``(m, 3)``
    polylines for electrode shafts; ``glass`` is a brain mask drawn as a faint hull.

    ``opacity`` is a single value or a mapping of label to value. Use the mapping whenever
    one structure encloses another: the external pallidum wraps the internal pallidum
    completely, so at a shared opacity the inner nucleus is invisible whatever the camera
    angle. Something like ``{"GPe": 0.16, "GPi": 0.5, "VIM": 0.75}`` is the usual shape.

    Rendering goes through VTK, which is what makes this look like an anatomical scene
    rather than a chart: surfaces are smooth-shaded with real lighting, and transparency
    is depth-peeled so overlapping nuclei composite in the right order. matplotlib's 3-D
    axes can do neither, which is why the earlier version of this function produced flat
    silhouettes that read as paper cut-outs.

    Returns the RGB image as an array, trimmed to its content. VTK cannot typeset a
    legend, so labels are not drawn into the scene; pass ``return_labels=True`` to get the
    label-to-colour mapping and draw them with :func:`structures_panel`, where the rest of
    the figure's type lives.
    """
    preset = _SCENES.get(scene)
    if preset is None:
        raise ValueError(f"Unknown scene {scene!r}. Choose from {sorted(_SCENES)}.")
    background = background if background is not None else preset["background"]
    opacity = opacity if opacity is not None else preset["opacity"]
    glass_opacity = glass_opacity if glass_opacity is not None else preset["glass_opacity"]
    if glass is None:
        glass = preset["glass"]
    structures = dict(structures or {})

    if engine == "matplotlib" or (engine == "auto" and not _has_pyvista()):
        return _render_structures_matplotlib(
            structures, points=points, colors=colors, opacity=opacity,
            point_color=point_color, level=level, view=view, output=output,
        )

    pv = require("pyvista")
    import numpy as _np

    if view not in _VIEWS:
        raise ValueError(f"Unknown view {view!r}. Choose from {sorted(_VIEWS)}.")

    plotter = pv.Plotter(off_screen=True, window_size=list(window_size))
    plotter.set_background(background)
    # Depth peeling is what makes several translucent nuclei composite correctly. Without
    # it VTK draws them in whatever order they were added, and a structure behind another
    # can appear in front of it.
    try:
        plotter.enable_depth_peeling(number_of_peels=8, occlusion_ratio=0.0)
    except Exception:
        pass

    palette = list(colors) if colors else _STRUCTURE_COLORS
    bounds = []
    rendered: dict = {}

    hull_bounds = None
    if glass is not None:
        if glass == "cortex":
            from .tracts import cortex_mesh

            vertices, faces = cortex_mesh(hemi=hemi, root=root)
        else:
            source = _template_brainmask() if glass == "brainmask" else glass
            vertices, faces = structure_mesh(source, level=level, smooth_mm=1.4)
        hull = _smooth_polydata(vertices, faces, iterations=12 if glass == "cortex" else 40)
        plotter.add_mesh(hull, color=preset["glass_color"], opacity=glass_opacity,
                         specular=0.05, ambient=0.45, diffuse=0.55, smooth_shading=True,
                         show_scalar_bar=False, backface_culling=False)
        hull_bounds = (vertices.min(axis=0), vertices.max(axis=0))
        bounds.append(hull_bounds)

    for i, (label, path) in enumerate(dict(structures).items()):
        vertices, faces = structure_mesh(path, level=level)
        mesh = _smooth_polydata(vertices, faces, iterations=smooth)
        this_opacity = opacity.get(label, 0.5) if isinstance(opacity, dict) else opacity
        plotter.add_mesh(
            mesh, color=palette[i % len(palette)], opacity=this_opacity,
            smooth_shading=True, specular=0.35, specular_power=18, ambient=0.22,
            diffuse=0.85, show_scalar_bar=False,
        )
        rendered[label] = palette[i % len(palette)]
        bounds.append((vertices.min(axis=0), vertices.max(axis=0)))

    if tracts:
        from .tracts import OKABE_ITO, load_fibers

        defaults = [OKABE_ITO[k] for k in ("reddish_purple", "bluish_green", "amber",
                                           "sky_blue", "yellow", "vermillion", "blue")]
        chosen = dict(tract_colors or {})
        for i, (label, source) in enumerate(dict(tracts).items()):
            streamlines = (source if isinstance(source, (list, tuple))
                           else load_fibers(source, max_streamlines=max_streamlines, thin=5))
            if not streamlines:
                continue
            color = chosen.get(label, defaults[i % len(defaults)])
            bundle = _polyline_block(streamlines)
            plotter.add_mesh(
                bundle.tube(radius=tube_radius, n_sides=6, capping=False),
                color=color, opacity=tract_opacity, smooth_shading=True,
                specular=0.25, ambient=0.30, diffuse=0.80, show_scalar_bar=False,
            )
            rendered[label] = color
            stacked = _np.vstack(streamlines)
            bounds.append((stacked.min(axis=0), stacked.max(axis=0)))

    if trajectories is not None:
        for line in trajectories:
            line = _np.atleast_2d(_np.asarray(line, dtype=float))
            if len(line) < 2:
                continue
            spline = pv.Spline(line, max(len(line) * 4, 40)).tube(radius=0.32, n_sides=24)
            plotter.add_mesh(spline, color="#2b2b2b", specular=0.5, smooth_shading=True,
                             show_scalar_bar=False)
            bounds.append((line.min(axis=0), line.max(axis=0)))

    if points is not None:
        points = _np.atleast_2d(_np.asarray(points, dtype=float))
        for point in points:
            plotter.add_mesh(
                pv.Sphere(radius=point_radius, center=point, theta_resolution=32,
                          phi_resolution=32),
                color=point_color, specular=0.6, specular_power=25, smooth_shading=True,
                show_scalar_bar=False,
            )
        bounds.append((points.min(axis=0), points.max(axis=0)))

    if not bounds:
        raise ValueError(
            "Nothing to render. Pass structures=, tracts=, points=, or a glass hull."
        )

    frame = hull_bounds if hull_bounds is not None else (
        _np.min([b[0] for b in bounds], axis=0), _np.max([b[1] for b in bounds], axis=0))
    centre = (frame[0] + frame[1]) / 2.0
    radius = float(_np.linalg.norm(frame[1] - frame[0])) or 1.0

    direction, up = _VIEWS[view]
    position = centre + _np.asarray(direction, dtype=float) * radius * 2.2
    plotter.camera_position = [tuple(position), tuple(centre), up]
    # Lead-DBS renders orthographically. Under perspective the near end of a long bundle
    # is drawn larger than the far end, so two tracts of equal length look unequal.
    if projection == "orthographic":
        plotter.camera.enable_parallel_projection()
        # Under parallel projection the framing comes from parallel_scale, the half-height
        # of the viewport in world units, and not from camera distance. Leaving it at the
        # default frames a few millimetres of the scene, which looks like a rendering
        # failure rather than a camera one.
        span = float(_np.max(frame[1] - frame[0]))
        plotter.camera.parallel_scale = span * 0.55 / max(zoom, 1e-6)
    else:
        plotter.camera.zoom(zoom)

    # Two lights rather than one: a key light gives the specular highlight that reads as a
    # curved surface, and a dim fill keeps the far side from going black.
    plotter.remove_all_lights()
    plotter.add_light(pv.Light(position=tuple(centre + _np.asarray([-1.0, 1.0, 1.0]) * radius * 3),
                               focal_point=tuple(centre), intensity=0.85))
    plotter.add_light(pv.Light(position=tuple(centre + _np.asarray([1.0, -0.6, -0.4]) * radius * 3),
                               focal_point=tuple(centre), intensity=0.35))

    if orientation_labels:
        _add_orientation_labels(plotter, centre, frame[1] - frame[0], view,
                                preset["label_color"])

    image = plotter.screenshot(return_img=True)
    plotter.close()

    image = _trim(image, background)
    if output is not None:
        from PIL import Image

        path = Path(output)
        path.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(image).save(path, dpi=(300, 300))
    if return_labels:
        return image, rendered
    return image


def _trim(image, background: str, pad: int = 12):
    """Crop a render to its content.

    Framing a 3-D scene by camera distance alone leaves an unpredictable margin, and the
    margin then differs between panels of the same figure. Cropping to the drawn content
    and padding by a fixed number of pixels makes every panel frame the same way.
    """
    import numpy as _np
    from matplotlib.colors import to_rgb

    ground = _np.array([round(255 * c) for c in to_rgb(background)], dtype=int)
    content = _np.abs(image.astype(int) - ground).sum(axis=2) > 12
    if not content.any():
        return image
    rows, cols = _np.where(content)
    r0, r1 = max(rows.min() - pad, 0), min(rows.max() + pad + 1, image.shape[0])
    c0, c1 = max(cols.min() - pad, 0), min(cols.max() + pad + 1, image.shape[1])
    return image[r0:r1, c0:c1]


def structures_panel(image, labels=None, *, ax=None, title=None, figsize=(3.2, 2.8),
                     label_size: float = 7.0):
    """Place a 3-D render into a matplotlib axes and typeset its labels there.

    Keeping the labels out of the VTK scene is what lets them match the type in every
    other panel of the figure, and lets them be edited in a vector file afterwards.
    """
    import matplotlib.pyplot as plt

    from .style import apply_style

    apply_style()
    if ax is None:
        _, ax = plt.subplots(figsize=figsize)
    ax.imshow(image)
    ax.set_xticks([])
    ax.set_yticks([])
    for side in ax.spines.values():
        side.set_visible(False)
    if labels:
        for i, (label, color) in enumerate(dict(labels).items()):
            ax.text(0.015, 0.97 - i * 0.075, "\u25cf " + label, transform=ax.transAxes,
                    color=color, fontsize=label_size, va="top", ha="left")
    if title:
        ax.set_title(title, fontsize=8, pad=3)
    return ax


def _polyline_block(streamlines):
    """Pack many streamlines into one PolyData of polylines.

    One actor per streamline would mean hundreds of actors per bundle, which VTK renders
    slowly and which makes transparency ordering worse. Packing them into a single mesh
    keeps one actor per tract.
    """
    pv = require("pyvista")
    import numpy as _np

    points, lines, offset = [], [], 0
    for line in streamlines:
        line = _np.asarray(line, dtype=float)
        points.append(line)
        lines.append(_np.hstack([len(line), _np.arange(offset, offset + len(line))]))
        offset += len(line)
    mesh = pv.PolyData()
    mesh.points = _np.vstack(points)
    mesh.lines = _np.hstack(lines)
    return mesh


def _has_pyvista() -> bool:
    import importlib.util

    return importlib.util.find_spec("pyvista") is not None


def _render_structures_matplotlib(structures, *, points, colors, opacity, point_color,
                                  level, view, output):
    """A no-VTK fallback.

    matplotlib's 3-D axes cannot light a surface or depth-sort transparency, so this
    produces flat silhouettes that are readable as a schematic and should not be presented
    as an anatomical render. Install pyvista for a figure.
    """
    import matplotlib.pyplot as plt
    import numpy as _np
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection

    from .style import apply_style

    apply_style()
    figure = plt.figure(figsize=(4.0, 3.6))
    ax = figure.add_subplot(111, projection="3d")
    palette = list(colors) if colors else _STRUCTURE_COLORS
    bounds = []
    for i, (label, path) in enumerate(dict(structures).items()):
        vertices, faces = structure_mesh(path, level=level)
        ax.add_collection3d(Poly3DCollection(
            vertices[faces], alpha=opacity, linewidths=0,
            facecolor=palette[i % len(palette)], edgecolor="none"))
        bounds.append((vertices.min(axis=0), vertices.max(axis=0)))
        ax.plot([], [], color=palette[i % len(palette)], linewidth=4, label=label)
    if points is not None:
        points = _np.atleast_2d(_np.asarray(points, dtype=float))
        ax.scatter(points[:, 0], points[:, 1], points[:, 2], s=14, color=point_color,
                   depthshade=False, zorder=5)
        bounds.append((points.min(axis=0), points.max(axis=0)))
    if bounds:
        low = _np.min([b[0] for b in bounds], axis=0)
        high = _np.max([b[1] for b in bounds], axis=0)
        centre, span = (low + high) / 2, float(_np.max(high - low)) / 2 * 1.15
        for setter, c in zip((ax.set_xlim, ax.set_ylim, ax.set_zlim), centre):
            setter(c - span, c + span)
    ax.set_box_aspect((1, 1, 1))
    ax.set_axis_off()
    ax.legend(frameon=False, fontsize=6.5, loc="upper left")
    if output is not None:
        figure.savefig(output, dpi=300, facecolor="white", bbox_inches="tight")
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
