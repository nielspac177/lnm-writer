"""Tests for lnmfig.

Everything that needs no optional dependency runs everywhere. The renderers that need
nilearn or SUITPy are skipped when those are absent rather than failing, so the suite is
useful in a minimal environment and still covers the renderers in a full one.

Synthetic volumes are used rather than real maps, so the suite carries no data and no
patient information.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import matplotlib
import nibabel as nib
import numpy as np
import pytest

matplotlib.use("Agg")

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lnmfig import audit, caption, io, panels, scale, stats, style, volume  # noqa: E402

MNI_AFFINE = np.array([[-2.0, 0, 0, 90], [0, 2.0, 0, -126], [0, 0, 2.0, -72], [0, 0, 0, 1]])


def synthetic(seed=0, shape=(40, 48, 40), signed=True):
    rng = np.random.default_rng(seed)
    data = rng.normal(0, 1.0, shape)
    data[12:20, 14:22, 12:20] += 6.0          # a positive blob
    if signed:
        data[24:30, 26:32, 20:26] -= 5.0      # and a negative one
    data[np.abs(data) < 0.4] = 0.0
    return nib.Nifti1Image(data, MNI_AFFINE)


def binary_mask(seed, shape=(40, 48, 40)):
    rng = np.random.default_rng(seed)
    data = np.zeros(shape)
    x, y, z = rng.integers(8, 28, 3)
    data[x:x + 6, y:y + 6, z:z + 6] = 1.0
    data[14:18, 16:20, 14:18] = 1.0           # a shared core in every mask
    return nib.Nifti1Image(data, MNI_AFFINE)


# ------------------------------------------------------------------- style ---

def test_colormaps_hide_subthreshold():
    """A sub-threshold voxel must be transparent, not painted a neutral colour."""
    assert style.lnm_cold_hot.get_bad()[3] == 0.0
    assert style.LEAD_DIV.get_bad()[3] == 0.0


def test_lead_div_step_sits_exactly_at_zero():
    """The Lead-DBS pair meets at a step; off-centre it puts mud where zero is."""
    below = style.LEAD_DIV(0.4999)
    above = style.LEAD_DIV(0.5001)
    assert below[2] > below[0]          # cool side is blue-dominant
    assert above[0] > above[2]          # warm side is red-dominant


def test_resolve_cmap_rejects_unknown_with_guidance():
    with pytest.raises(ValueError, match="Built in"):
        style.resolve_cmap("not-a-colormap")


def test_journal_widths_and_unknown_key():
    nature = style.journal("nature")
    assert nature.width("double") == pytest.approx(180 / 25.4)
    assert nature.min_dpi == 300
    with pytest.raises(ValueError, match="Known:"):
        style.journal("nope")
    with pytest.raises(ValueError, match="one_half"):
        style.journal("nature").width("one_half")


# ------------------------------------------------------------------- scale ---

def test_symmetric_limits_are_symmetric_and_rounded():
    low, high = scale.symmetric_limits(synthetic())
    assert low == -high
    assert high == pytest.approx(round(high, 6))


def test_symmetric_limits_scale_to_magnitude():
    """Rounding must not flatten a small-valued map to zero."""
    small = nib.Nifti1Image(synthetic().get_fdata() * 0.01, MNI_AFFINE)
    low, high = scale.symmetric_limits(small)
    assert 0 < high < 0.5


def test_threshold_band_symmetric_and_asymmetric():
    assert scale.normalize_threshold(2.5) == (-2.5, 2.5)
    assert scale.normalize_threshold((0.7, -1.0)) == (-1.0, 0.7)
    assert scale.normalize_threshold(None) is None


def test_asymmetric_limits_recenter_the_colormap():
    """Zero must render as the neutral colour even when the limits are asymmetric."""
    resolved = scale.resolve_scale(synthetic(), vmin=-2, vmax=6)
    assert "recentered" in resolved.cmap.name
    # Zero sits at 0.25 of the range; after recentring it must show the map's midpoint.
    assert resolved.cmap(0.25) == pytest.approx(style.lnm_cold_hot(0.5), abs=0.02)


def test_symmetric_limits_leave_the_colormap_alone():
    resolved = scale.resolve_scale(synthetic(), vmin=-4, vmax=4)
    assert "recentered" not in resolved.cmap.name


def test_scale_describe_states_the_threshold():
    described = scale.resolve_scale(synthetic(), threshold=2.5).describe()
    assert "thresholded at |2.5|" in described


def test_surviving_fraction_counts_what_is_shown():
    data = np.array([0.0, 0.1, 0.5, 1.0, -1.0, -0.2])
    assert scale.surviving_fraction(data, (-0.4, 0.4)) == pytest.approx(3 / 5)
    assert scale.surviving_fraction(data, None) == 1.0


def test_a_permissive_threshold_warns():
    """The failure this catches: a threshold that paints most of the brain."""
    resolved = scale.resolve_scale(synthetic(), threshold=0.001)
    assert resolved.shown > 0.9
    note = resolved.coverage_note()
    assert note is not None and "heat blanket" in note


def test_a_focal_threshold_does_not_warn():
    resolved = scale.resolve_scale(synthetic(), threshold=4.0)
    assert resolved.shown < 0.35
    assert resolved.coverage_note() is None


def test_default_threshold_keeps_the_map_focal():
    """An unthresholded signed map covers the whole brain, so a default is chosen."""
    resolved = scale.resolve_scale(synthetic())
    assert resolved.auto_threshold is True
    assert resolved.shown == pytest.approx(0.15, abs=0.03)
    assert "no statistical meaning" in resolved.describe()


def test_an_explicit_threshold_is_not_flagged_as_chosen():
    resolved = scale.resolve_scale(synthetic(), threshold=2.5)
    assert resolved.auto_threshold is False
    assert "no statistical meaning" not in resolved.describe()


def test_threshold_for_fraction_is_monotonic():
    values = synthetic().get_fdata()
    strict = scale.threshold_for_fraction(values, 0.05)
    loose = scale.threshold_for_fraction(values, 0.30)
    assert strict > loose


# ------------------------------------------------------------------ volume ---

def test_overlap_map_counts_masks():
    masks = [binary_mask(i) for i in range(5)]
    counts = volume.overlap_map(masks)
    assert counts.get_fdata().max() == 5.0     # the shared core is in every mask
    summary = volume.overlap_fraction(counts, n=5)
    assert summary["as_reported"] == "5/5 (100%)"


def test_overlap_map_as_fraction():
    counts = volume.overlap_map([binary_mask(i) for i in range(4)], as_fraction=True)
    assert counts.get_fdata().max() == pytest.approx(1.0)


def test_overlap_map_refuses_a_grid_mismatch():
    """Resampling a binary lesion mask changes what 'this voxel was damaged' means."""
    other = nib.Nifti1Image(np.zeros((20, 20, 20)), np.eye(4))
    with pytest.raises(ValueError, match="Grid mismatch"):
        volume.overlap_map([binary_mask(0), other])


def test_overlap_map_needs_input():
    with pytest.raises(ValueError, match="at least one"):
        volume.overlap_map([])


# ------------------------------------------------------------------- stats ---

@pytest.mark.parametrize(
    "value,expected",
    [(0.0004, "P<.001"), (0.003, "P=.003"), (0.0312, "P=.03"), (0.995, "P>.99")],
)
def test_format_p_follows_ama(value, expected):
    assert stats.format_p(value) == expected


def test_format_p_plain_keeps_the_leading_zero():
    assert stats.format_p(0.0312, style="plain") == "p = 0.03"
    assert stats.format_p(0.0004, style="plain") == "p < 0.001"


def test_prediction_scatter_needs_enough_points():
    with pytest.raises(ValueError, match="at least 3"):
        stats.prediction_scatter([1.0], [2.0])


def test_prediction_scatter_draws():
    rng = np.random.default_rng(1)
    x = rng.normal(size=40)
    ax = stats.prediction_scatter(x, 2 * x + rng.normal(size=40), rho=0.82, p=0.001,
                                  ci=(0.68, 0.90))
    assert any("0.82" in t.get_text() for t in ax.texts)


def test_permutation_null_p_is_never_zero():
    """A permutation p is bounded below by 1/(n+1); zero is not a possible value."""
    rng = np.random.default_rng(2)
    ax = stats.permutation_null(rng.normal(0, 0.1, 1000), observed=5.0)
    assert any("permutations" in t.get_text() for t in ax.texts)
    assert not any("p = 0.000" in t.get_text() for t in ax.texts)


def test_forest_rejects_ragged_input():
    with pytest.raises(ValueError, match="same length"):
        stats.forest(["a", "b"], [1.0], [0.5], [1.5])


def test_forest_marker_fill_encodes_significance():
    ax = stats.forest(["excludes", "includes"], [1.0, 0.1], [0.5, -0.4], [1.5, 0.6])
    fills = [line.get_markerfacecolor() for line in ax.lines if line.get_marker() == "o"]
    assert len(fills) == 2 and fills[0] != fills[1]


# ----------------------------------------------------------------- caption ---

def test_caption_stub_lists_every_placeholder():
    stub = caption.caption_stub(figure_number="3")
    assert stub["caption"].startswith("**Figure 3.**")
    assert len(stub["placeholders"]) >= 7
    for token in ("[THRESHOLD]", "[CORRECTION]", "[TEMPLATE]", "[TEST]", "[N]"):
        assert token in stub["caption"]


def test_caption_stub_uses_supplied_facts():
    stub = caption.caption_stub(
        what="Lesions map to one network", statistic="connectivity (t)",
        correction="voxel-wise FWE-corrected p < 0.05", template="MNI152 at 2 mm",
        test="two-sided two-sample t-test", n="14 lesion cases",
        panels={"A": "lesion locations"}, abbreviations={"FWE": "family-wise error"},
    )
    assert "[TEST]" not in stub["caption"]
    assert "family-wise error" in stub["caption"]


def test_missing_elements_finds_a_thin_caption():
    missing = caption.missing_elements("Figure 1. The network.")
    assert {"threshold", "correction", "test", "template", "n"} <= set(missing)


# ------------------------------------------------------------------- audit ---

def test_audit_flags_low_resolution(tmp_path):
    import matplotlib.pyplot as plt

    figure = plt.figure(figsize=(3.0, 2.0))
    path = tmp_path / "low.png"
    figure.savefig(path, dpi=72)
    plt.close(figure)

    report = audit.audit_figure(path, journal_key="nature", column="double")
    checks = {f["check"] for f in report["findings"]}
    assert "dpi" in checks
    assert report["counts"]["blocking"] >= 1


def test_audit_accepts_a_correctly_authored_figure(tmp_path):
    import matplotlib.pyplot as plt

    spec = style.journal("nature")
    figure = plt.figure(figsize=(spec.width("double"), 3.0))
    figure.add_subplot(111).plot([0, 1], [0, 1])
    path = tmp_path / "good.pdf"
    figure.savefig(path, dpi=300)
    plt.close(figure)

    report = audit.audit_figure(path, journal_key="nature", column="double")
    assert report["counts"]["blocking"] == 0
    assert report["facts"]["width_in"] == pytest.approx(spec.width("double"), abs=0.02)


def test_audit_rejects_an_unknown_extension(tmp_path):
    path = tmp_path / "notes.txt"
    path.write_text("not a figure")
    with pytest.raises(ValueError, match="Cannot audit"):
        audit.audit_figure(path)


def test_audit_missing_file():
    with pytest.raises(FileNotFoundError):
        audit.audit_figure("/nonexistent/figure.png")


def test_audit_checks_the_caption_too(tmp_path):
    import matplotlib.pyplot as plt

    figure = plt.figure(figsize=(style.journal("brain").width("double"), 3.0))
    path = tmp_path / "fig.pdf"
    figure.savefig(path, dpi=300)
    plt.close(figure)

    report = audit.audit_figure(path, journal_key="brain", caption="Figure 1. A network.")
    checks = {f["check"] for f in report["findings"]}
    assert "caption:threshold" in checks and "caption:correction" in checks


# ------------------------------------------------------------------ panels ---

def test_spatial_similarity_reports_its_caveat():
    result = panels.spatial_similarity(synthetic(0), synthetic(0))
    assert result["r"] == pytest.approx(1.0, abs=1e-9)
    assert "smooth maps correlate by construction" in result["caveat"]


def test_spatial_similarity_refuses_a_grid_mismatch():
    other = nib.Nifti1Image(np.zeros((10, 10, 10)), np.eye(4))
    with pytest.raises(ValueError, match="Grid mismatch"):
        panels.spatial_similarity(synthetic(), other)


# --------------------------------------------------------------------- io ---

def test_space_of_describes_the_grid():
    assert io.space_of(synthetic()) == "40x48x40 at 2x2x2 mm"


def test_save_does_not_crop_by_default(tmp_path):
    """bbox_inches='tight' silently changes the authored width, so it is off by default."""
    import matplotlib.pyplot as plt

    figure = plt.figure(figsize=(4.0, 3.0))
    result = io.RenderResult(figure)
    written = result.save(tmp_path / "canvas", formats=("pdf",), dpi=300)
    raw = Path(written[0]).read_bytes()
    import re

    box = re.search(rb"/MediaBox\s*\[\s*([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)", raw)
    width_in = (float(box.group(3)) - float(box.group(1))) / 72.0
    assert width_in == pytest.approx(4.0, abs=0.02)
    plt.close(figure)


# ---------------------------------------------------------------- leaddbs ---

def test_structure_mesh_lands_in_world_millimetres(tmp_path):
    """A mesh has to share a coordinate space with the electrode points drawn beside it."""
    pytest.importorskip("skimage")
    from lnmfig import leaddbs

    volume_data = np.zeros((40, 48, 40))
    volume_data[18:24, 20:26, 18:24] = 1.0
    path = tmp_path / "structure.nii.gz"
    nib.save(nib.Nifti1Image(volume_data, MNI_AFFINE), path)

    vertices, faces = leaddbs.structure_mesh(path)
    centre = vertices.mean(axis=0)
    # Voxel (21, 23, 21) through the affine.
    expected = MNI_AFFINE[:3, :3] @ np.array([20.5, 22.5, 20.5]) + MNI_AFFINE[:3, 3]
    assert centre == pytest.approx(expected, abs=1.5)
    assert len(faces) > 100


def test_write_stl_roundtrips(tmp_path):
    pytest.importorskip("skimage")
    from lnmfig import leaddbs

    volume_data = np.zeros((30, 30, 30))
    volume_data[10:20, 10:20, 10:20] = 1.0
    source = tmp_path / "cube.nii.gz"
    nib.save(nib.Nifti1Image(volume_data, MNI_AFFINE), source)

    vertices, faces = leaddbs.structure_mesh(source)
    path = leaddbs.write_stl(vertices, faces, tmp_path / "cube.stl")
    # 80-byte header, a 4-byte count, then 50 bytes per triangle.
    assert path.stat().st_size == 84 + 50 * len(faces)
    assert path.read_bytes()[:6] == b"lnmfig"


def test_unknown_scene_and_view_are_rejected():
    from lnmfig import leaddbs

    with pytest.raises(ValueError, match="Unknown scene"):
        leaddbs.render_structures({}, scene="nope")
    with pytest.raises(ValueError, match="Unknown view"):
        leaddbs.render_structures({}, view="sideways", scene="bare")


def test_explicit_root_is_authoritative():
    """Falling back to another install would render against a different template space."""
    from lnmfig import leaddbs

    with pytest.raises(FileNotFoundError, match="not a Lead-DBS installation"):
        leaddbs.find_leaddbs("/nonexistent/leaddbs")


def test_search_reports_where_it_looked(monkeypatch, tmp_path):
    from lnmfig import leaddbs

    monkeypatch.delenv("LEADDBS_ROOT", raising=False)
    monkeypatch.setattr(Path, "home", staticmethod(lambda: tmp_path))
    with pytest.raises(FileNotFoundError, match="Tried:"):
        leaddbs.find_leaddbs()


def test_leaddbs_root_env_is_honoured(monkeypatch, tmp_path):
    from lnmfig import leaddbs

    (tmp_path / "templates" / "space").mkdir(parents=True)
    monkeypatch.setenv("LEADDBS_ROOT", str(tmp_path))
    assert leaddbs.find_leaddbs() == tmp_path


def test_trim_crops_to_content():
    from lnmfig.leaddbs import _trim

    image = np.zeros((100, 100, 3), dtype=np.uint8)
    image[40:60, 30:50] = 255
    trimmed = _trim(image, "black", pad=2)
    assert trimmed.shape[0] == 24 and trimmed.shape[1] == 24


# ----------------------------------------------------------------- tracts ---

def _write_fibers(path, streamlines, *, transposed=False, v73=False):
    """Write a Lead-DBS fibre file in either on-disk layout."""
    import scipy.io as sio

    counts = np.array([[len(sl)] for sl in streamlines], dtype=float)
    rows = []
    for i, sl in enumerate(streamlines, start=1):
        block = np.column_stack([np.asarray(sl, dtype=float), np.full(len(sl), i)])
        rows.append(block)
    fibers = np.vstack(rows)
    if transposed:
        fibers = fibers.T
        counts = counts.T
    sio.savemat(path, {"fibers": fibers, "idx": counts, "ea_fibformat": "1.0"},
                do_compression=False, format="5" if not v73 else "5")
    return path


def _toy_streamlines():
    return [np.column_stack([np.full(6, -12.0), np.linspace(-20, 10, 6), np.linspace(0, 30, 6)]),
            np.column_stack([np.full(4, -14.0), np.linspace(-18, 4, 4), np.linspace(2, 24, 4)])]


def test_load_fibers_reads_the_row_major_layout(tmp_path):
    from lnmfig import tracts

    path = _write_fibers(tmp_path / "t.mat", _toy_streamlines())
    loaded = tracts.load_fibers(path)
    assert [len(sl) for sl in loaded] == [6, 4]
    assert loaded[0][0] == pytest.approx([-12.0, -20.0, 0.0])


def test_load_fibers_transposes_when_needed(tmp_path):
    """A v7.3 file arrives as 4 x N. Rendering it untransposed gives plausible noise."""
    from lnmfig import tracts

    upright = tracts.load_fibers(_write_fibers(tmp_path / "a.mat", _toy_streamlines()))
    flipped = tracts.load_fibers(
        _write_fibers(tmp_path / "b.mat", _toy_streamlines(), transposed=True))
    assert len(upright) == len(flipped)
    for one, other in zip(upright, flipped):
        assert one == pytest.approx(other)


def test_load_fibers_rejects_an_inconsistent_index(tmp_path):
    import scipy.io as sio
    from lnmfig import tracts

    path = tmp_path / "bad.mat"
    sio.savemat(path, {"fibers": np.zeros((10, 4)), "idx": np.array([[3.0], [3.0]])})
    with pytest.raises(ValueError, match="sums to 6 but"):
        tracts.load_fibers(path)


def test_load_fibers_rejects_a_non_fibre_file(tmp_path):
    import scipy.io as sio
    from lnmfig import tracts

    path = tmp_path / "other.mat"
    sio.savemat(path, {"something": np.zeros((4, 4))})
    with pytest.raises(ValueError, match="not a Lead-DBS fibre file"):
        tracts.load_fibers(path)


def test_subsampling_is_deterministic_and_keeps_whole_streamlines(tmp_path):
    from lnmfig import tracts

    many = [np.column_stack([np.full(5, i), np.arange(5.0), np.arange(5.0)]) for i in range(50)]
    path = _write_fibers(tmp_path / "many.mat", many)
    first = tracts.load_fibers(path, max_streamlines=8, seed=0)
    again = tracts.load_fibers(path, max_streamlines=8, seed=0)
    assert len(first) == 8
    assert all(len(sl) == 5 for sl in first)
    for one, other in zip(first, again):
        assert one == pytest.approx(other)


def test_thinning_keeps_the_endpoint(tmp_path):
    """A tube that stops short of the bundle's end is visibly truncated."""
    from lnmfig import tracts

    long_line = [np.column_stack([np.zeros(21), np.arange(21.0), np.zeros(21)])]
    path = _write_fibers(tmp_path / "long.mat", long_line)
    thinned = tracts.load_fibers(path, thin=5)[0]
    assert len(thinned) < 21
    assert thinned[-1][1] == pytest.approx(20.0)


def test_polyline_block_packs_every_point():
    pytest.importorskip("pyvista")
    from lnmfig.leaddbs import _polyline_block

    streamlines = _toy_streamlines()
    block = _polyline_block(streamlines)
    assert block.n_points == sum(len(sl) for sl in streamlines)
    assert block.n_cells == len(streamlines)


# ------------------------------------------------- optional renderers ------

nilearn = pytest.importorskip("nilearn", reason="surface rendering needs nilearn")


def test_montage_renders(tmp_path):
    result = volume.montage(synthetic(), threshold=2.0, plane="axial", n_cuts=3,
                            background=False, cbar_label="t")
    written = result.save(tmp_path / "montage", formats=("png",))
    assert written[0].exists() and written[0].stat().st_size > 5000
    assert "thresholded" in result.provenance["scale"]
    result.close()


def test_glass_overlap_reports_the_peak(tmp_path):
    result = volume.glass_overlap([binary_mask(i) for i in range(4)], n=4)
    assert result.provenance["peak"] == "4/4 (100%)"
    result.save(tmp_path / "overlap", formats=("png",))
    result.close()


def test_cli_montage_runs(tmp_path):
    source = tmp_path / "map.nii.gz"
    nib.save(synthetic(), source)
    completed = subprocess.run(
        [sys.executable, "-m", "lnmfig.cli", "montage", str(source),
         "-o", str(tmp_path / "cli"), "--threshold", "2", "--formats", "png"],
        capture_output=True, text=True,
        cwd=str(Path(__file__).resolve().parents[1]),
    )
    assert completed.returncode == 0, completed.stderr
    assert (tmp_path / "cli.png").exists()
    assert "scale" in completed.stdout
