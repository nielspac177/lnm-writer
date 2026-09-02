"""Lead-DBS streamline atlases.

Streamline tubes are what make a Lead-DBS scene look like one. A render of nuclei
alone reads as a diagram of blobs; the tracts are the anatomy the figure is about.

Lead-DBS stores a tract atlas as one ``.mat`` per bundle holding a flat point cloud plus
a run-length index, in one of two on-disk layouts depending on which MATLAB version wrote
it. Both are handled here, and the layout is verified rather than assumed, because a
silently transposed fibre array still renders — as a cloud of noise that looks like a
tractography failure rather than a bug.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

__all__ = [
    "OKABE_ITO",
    "cortex_mesh",
    "list_tracts",
    "load_fibers",
    "subsample_streamlines",
    "tract_path",
]

# The palette Lead-DBS figures conventionally use for tract bundles. It is Okabe-Ito,
# which stays distinguishable under the common colour-vision deficiencies, and these are
# the hues readers of this literature will already associate with these bundles.
OKABE_ITO = {
    "reddish_purple": "#CC7899",
    "bluish_green": "#009E73",
    "amber": "#F2A81A",
    "sky_blue": "#57B5E8",
    "yellow": "#F0E442",
    "vermillion": "#D65E00",
    "blue": "#0072B2",
    "black": "#000000",
}


def _read_mat(path):
    """Read a Lead-DBS ``.mat``, whichever MATLAB version wrote it."""
    import scipy.io as sio

    path = Path(path)
    try:
        loaded = sio.loadmat(path)
        return {k: v for k, v in loaded.items() if not k.startswith("__")}, False
    except NotImplementedError:
        import h5py

        with h5py.File(path, "r") as handle:
            return {k: np.asarray(handle[k]) for k in handle if not k.startswith("#")}, True


def load_fibers(path, *, max_streamlines: int | None = None, thin: int = 1, seed: int = 0):
    """Load one tract as a list of ``(m, 3)`` arrays of MNI millimetre coordinates.

    ``max_streamlines`` keeps a deterministic random subset of whole streamlines, which is
    how these renders stay legible: a bundle of six thousand streamlines drawn in full is
    an opaque slab. ``thin`` keeps every nth point along each streamline, which costs
    nothing visually once the streamline is drawn as a smoothed tube.
    """
    data, from_hdf5 = _read_mat(path)
    if "fibers" not in data or "idx" not in data:
        raise ValueError(
            f"{Path(path).name} is not a Lead-DBS fibre file: expected 'fibers' and 'idx', "
            f"found {sorted(data)}."
        )

    fibers = np.asarray(data["fibers"], dtype=float)
    counts = np.asarray(data["idx"], dtype=np.int64).ravel()

    # MATLAB v7.3 writes HDF5 with the dimensions reversed, so an N x 4 array arrives as
    # 4 x N. Decide from the shape rather than the file version: a file that has been
    # round-tripped through another tool may not follow its version's convention.
    if fibers.ndim != 2:
        raise ValueError(f"{Path(path).name}: 'fibers' should be 2-D, got shape {fibers.shape}.")
    if fibers.shape[1] != 4 and fibers.shape[0] == 4:
        fibers = fibers.T
    if fibers.shape[1] != 4:
        raise ValueError(
            f"{Path(path).name}: 'fibers' should have 4 columns (x, y, z, streamline id), "
            f"got shape {fibers.shape}."
        )

    # The run-length index has to account for every point. If it does not, the array is
    # transposed or truncated, and rendering it would produce plausible-looking noise.
    total = int(counts.sum())
    if total != len(fibers):
        raise ValueError(
            f"{Path(path).name}: 'idx' sums to {total} but 'fibers' holds {len(fibers)} "
            "points. The file is inconsistent, or its layout was misread."
        )

    ends = np.cumsum(counts)
    starts = ends - counts
    order = np.arange(len(counts))
    if max_streamlines is not None and len(counts) > max_streamlines:
        order = np.random.default_rng(seed).choice(len(counts), max_streamlines, replace=False)
        order.sort()

    step = max(int(thin), 1)
    streamlines = []
    for i in order:
        points = fibers[starts[i] : ends[i], :3]
        if step > 1 and len(points) > 2 * step:
            # Keep the final point: a tube that stops short of the bundle's end is visibly
            # truncated where it should terminate.
            points = np.vstack([points[::step], points[-1]])
        if len(points) >= 2:
            streamlines.append(points)
    return streamlines


def subsample_streamlines(streamlines, count: int, *, seed: int = 0):
    """A deterministic subset of whole streamlines."""
    streamlines = list(streamlines)
    if count >= len(streamlines):
        return streamlines
    picks = np.random.default_rng(seed).choice(len(streamlines), count, replace=False)
    return [streamlines[i] for i in sorted(picks)]


def tract_path(atlas: str, name: str, *, hemi: str = "lh", root=None) -> Path:
    """Locate one tract file inside a Lead-DBS atlas."""
    from .leaddbs import _space_dir, find_leaddbs

    directory = _space_dir(find_leaddbs(root)) / "atlases" / atlas / hemi
    candidate = directory / f"{name}.mat"
    if not candidate.exists():
        available = sorted(p.stem for p in directory.glob("*.mat")) if directory.is_dir() else []
        raise FileNotFoundError(
            f"No tract {name!r} in {atlas!r} ({hemi}). "
            + (f"Available: {', '.join(available)}" if available else f"{directory} does not exist.")
        )
    return candidate


def list_tracts(atlas: str, *, hemi: str = "lh", root=None) -> dict:
    """Every streamline bundle in a Lead-DBS atlas, as name to path."""
    from .leaddbs import _space_dir, find_leaddbs

    directory = _space_dir(find_leaddbs(root)) / "atlases" / atlas / hemi
    if not directory.is_dir():
        raise FileNotFoundError(f"{directory} does not exist.")
    return {p.stem: p for p in sorted(directory.glob("*.mat"))}


def cortex_mesh(*, hemi: str = "lh", root=None, resolution: str = "low"):
    """The Lead-DBS cortical surface, for the glass brain.

    Lead-DBS draws its glass brain from this surface rather than from a thresholded brain
    mask. The difference is visible: the mask's isosurface carries voxel terracing and a
    blocky outline, while this mesh gives the smooth cortical silhouette the published
    renders show.
    """
    from .leaddbs import _space_dir, find_leaddbs

    space = _space_dir(find_leaddbs(root))
    stem = "CortexLowRes_15000V" if resolution == "low" else "CortexHiRes"
    path = space / "cortex" / f"{stem}.mat"
    if not path.exists():
        available = sorted(p.name for p in (space / "cortex").glob("*.mat")) if (space / "cortex").is_dir() else []
        raise FileNotFoundError(
            f"{path} does not exist." + (f" Available: {', '.join(available)}" if available else "")
        )

    data, _ = _read_mat(path)
    suffix = {"lh": "_lh", "rh": "_rh", "both": ""}[hemi]
    vertices = np.asarray(data[f"Vertices{suffix}"], dtype=float)
    faces = np.asarray(data[f"Faces{suffix}"], dtype=np.int64)
    if vertices.shape[0] == 3 and vertices.shape[1] != 3:
        vertices, faces = vertices.T, faces.T
    # MATLAB face indices are 1-based.
    return vertices, faces - 1
