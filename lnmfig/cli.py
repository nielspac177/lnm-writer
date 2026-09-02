"""The ``lnmfig`` command.

Every subcommand writes a figure and prints a short provenance block naming the scale,
the threshold, the anatomy, and the printed size, so what went into the figure is
recoverable from the terminal scrollback and can be pasted into a caption.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import __version__


def _common(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("map", help="NIfTI statistical map to render")
    parser.add_argument("-o", "--output", required=True,
                        help="output path stem, without extension")
    parser.add_argument("--threshold", type=float, default=None,
                        help="display threshold as a magnitude; sub-threshold voxels "
                             "are hidden so the anatomy shows through")
    parser.add_argument("--vmin", type=float, default=None)
    parser.add_argument("--vmax", type=float, default=None)
    parser.add_argument("--cmap", default="lnm_cold_hot",
                        help="lnm_cold_hot (default), lead_div, paper_div, or any "
                             "matplotlib or nilearn colormap name")
    parser.add_argument("--label", default=None, help="colorbar label, e.g. 'connectivity (t)'")
    parser.add_argument("--title", default=None)
    parser.add_argument("--formats", default="png,pdf",
                        help="comma-separated output formats (default: png,pdf)")
    parser.add_argument("--dpi", type=int, default=300)
    parser.add_argument("--journal", default="generic")
    parser.add_argument("--column", default="double",
                        choices=["single", "one_half", "double", "triple"])


def _report(result, written) -> None:
    print(f"wrote {', '.join(str(p) for p in written)}")
    warning = (result.provenance or {}).pop("WARNING", None)
    for key, value in (result.provenance or {}).items():
        print(f"  {key}: {value}")
    if warning:
        print(f"\n  ! {warning}")
    width, height = result.size_inches()
    print(f"  canvas: {width:.2f} x {height:.2f} in")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        prog="lnmfig",
        description="Publication figures for lesion network mapping papers.",
    )
    parser.add_argument("--version", action="version", version=f"lnmfig {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("surface", help="map on the inflated cortex")
    _common(p)
    p.add_argument("--mesh", default="fsaverage",
                   help="fsaverage for final figures, fsaverage6 for fast drafts")
    p.add_argument("--hemis", default="left,right")
    p.add_argument("--views", default="lateral,medial")

    p = sub.add_parser("flatmap", help="map on the SUIT cerebellar flatmap")
    _common(p)
    p.add_argument("--space", default="FSL")

    p = sub.add_parser("whole-brain", help="cortex and cerebellum on one shared scale")
    _common(p)
    p.add_argument("--mesh", default="fsaverage")

    p = sub.add_parser("montage", help="slice montage on an anatomical underlay")
    _common(p)
    p.add_argument("--plane", default="axial",
                   choices=["axial", "coronal", "sagittal", "ortho"])
    p.add_argument("--cuts", default=None, help="comma-separated coordinates in mm")
    p.add_argument("--n-cuts", type=int, default=6)

    p = sub.add_parser("overlap", help="glass-brain overlap of several masks")
    p.add_argument("masks", nargs="+", help="NIfTI masks, all on one grid")
    p.add_argument("-o", "--output", required=True)
    p.add_argument("--threshold", type=float, default=None)
    p.add_argument("--title", default=None)
    p.add_argument("--formats", default="png,pdf")
    p.add_argument("--dpi", type=int, default=300)
    p.add_argument("--save-counts", default=None,
                   help="also write the overlap count map as a NIfTI")

    p = sub.add_parser("convergence", help="second map contoured over the first")
    _common(p)
    p.add_argument("secondary", help="the second map, overlaid as contours")
    p.add_argument("--secondary-threshold", type=float, default=None)
    p.add_argument("--primary-label", default="derived from source 1")
    p.add_argument("--secondary-label", default="derived from source 2")
    p.add_argument("--similarity", action="store_true",
                   help="compute and print the voxel-wise spatial correlation")

    p = sub.add_parser("audit", help="check a finished figure against a journal's rules")
    p.add_argument("figure")
    p.add_argument("--journal", default="generic")
    p.add_argument("--column", default="double",
                   choices=["single", "one_half", "double", "triple"])
    p.add_argument("--caption", default=None, help="caption text, or a path to it")
    p.add_argument("--json", action="store_true")

    p = sub.add_parser("caption", help="a caption stub with explicit placeholders")
    p.add_argument("--figure-number", default="1")
    p.add_argument("--what", default=None)
    p.add_argument("--statistic", default=None)
    p.add_argument("--threshold", default=None)
    p.add_argument("--correction", default=None)
    p.add_argument("--template", default=None)
    p.add_argument("--test", default=None)
    p.add_argument("--n", default=None)

    p = sub.add_parser("atlas", help="list Lead-DBS atlases, or one atlas's structures")
    p.add_argument("name", nargs="?", default=None)
    p.add_argument("--root", default=None)

    p = sub.add_parser("tracts", help="Lead-DBS streamline atlases in a glass brain")
    p.add_argument("--tract", action="append", required=True, metavar="ATLAS:NAME",
                   help="repeatable, e.g. --tract 'DBS Tractography Atlas (Middlebrooks 2020):DRTT'")
    p.add_argument("--structure", action="append", default=[], metavar="ATLAS:NAME",
                   help="repeatable, drawn as a solid white body")
    p.add_argument("-o", "--output", required=True)
    p.add_argument("--view", default="sagittal")
    p.add_argument("--scene", default="leaddbs-light",
                   help="leaddbs (black), leaddbs-light (white), paper, bare")
    p.add_argument("--hemi", default="lh")
    p.add_argument("--max-streamlines", type=int, default=220)
    p.add_argument("--root", default=None)
    p.add_argument("--dpi", type=int, default=400)
    p.add_argument("--formats", default="png,pdf")

    p = sub.add_parser("mesh", help="export a structure as an STL mesh")
    p.add_argument("structure", help="NIfTI structure image")
    p.add_argument("-o", "--output", required=True)
    p.add_argument("--level", type=float, default=None)

    args = parser.parse_args(argv)
    formats = tuple(f.strip() for f in getattr(args, "formats", "png").split(",") if f.strip())

    import matplotlib

    matplotlib.use("Agg")

    if args.command == "tracts":
        import matplotlib.pyplot as plt

        from .leaddbs import atlas_structures, render_structures
        from .style import apply_style
        from .tracts import OKABE_ITO, tract_path

        palette = [OKABE_ITO[k] for k in ("reddish_purple", "bluish_green", "amber",
                                          "sky_blue", "yellow", "vermillion", "blue")]

        def split(spec, flag):
            atlas, _, name = spec.rpartition(":")
            if not atlas or not name:
                raise SystemExit(f"{flag} wants 'Atlas Name:ITEM', got {spec!r}")
            return atlas, name

        bundles, colors = {}, {}
        for i, spec in enumerate(args.tract):
            atlas, name = split(spec, "--tract")
            label = name.replace("_", " ")
            bundles[label] = tract_path(atlas, name, hemi=args.hemi, root=args.root)
            colors[label] = palette[i % len(palette)]

        structures = {}
        for spec in args.structure:
            atlas, name = split(spec, "--structure")
            structures[name] = atlas_structures(atlas, root=args.root)[args.hemi][name]

        image, _ = render_structures(
            structures, tracts=bundles, tract_colors=colors,
            colors=["#ffffff"] * max(len(structures), 1),
            opacity={k: 0.85 for k in structures}, view=args.view, scene=args.scene,
            hemi=args.hemi, root=args.root, max_streamlines=args.max_streamlines,
            orientation_labels=False, return_labels=True, window_size=(1800, 1500),
        )

        apply_style()
        dark = args.scene == "leaddbs"
        figure, ax = plt.subplots(figsize=(3.6, 3.0))
        ax.imshow(image)
        ax.set_xticks([])
        ax.set_yticks([])
        for side in ax.spines.values():
            side.set_visible(False)
        for label, color in colors.items():
            ax.plot([], [], color=color, lw=2.4, label=label)
        ax.legend(frameon=False, fontsize=6.2, loc="lower left", handlelength=1.5,
                  labelspacing=0.28, labelcolor="white" if dark else "black")
        ground = "black" if dark else "white"
        figure.patch.set_facecolor(ground)
        written = []
        for suffix in formats:
            path = Path(args.output).with_suffix(f".{suffix}")
            path.parent.mkdir(parents=True, exist_ok=True)
            figure.savefig(path, dpi=args.dpi, facecolor=ground, bbox_inches="tight")
            written.append(path)
        print(f"wrote {', '.join(str(w) for w in written)}")
        print(f"  tracts: {', '.join(bundles)}")
        print(f"  streamlines per tract: up to {args.max_streamlines}, seed 0")
        print(f"  view: {args.view}, orthographic, scene {args.scene}")
        return 0

    if args.command == "audit":
        from .audit import audit_figure

        caption = args.caption
        # Treat the argument as a path only when it could be one. A caption is long text
        # and passing it to Path().exists() raises "File name too long".
        if caption and len(caption) < 256 and "\n" not in caption:
            candidate = Path(caption)
            if candidate.exists():
                caption = candidate.read_text()
        report = audit_figure(args.figure, journal_key=args.journal,
                              column=args.column, caption=caption)
        if args.json:
            print(json.dumps(report, indent=2, default=str))
            return 1 if report["counts"]["blocking"] else 0
        counts = report["counts"]
        print(f"{report['file']}  ({report['facts'].get('journal')}, {args.column} column)")
        for key, value in report["facts"].items():
            if key not in {"journal", "size_bytes"}:
                print(f"  {key}: {value}")
        print(f"\n{counts['blocking']} blocking, {counts['fix']} to fix, "
              f"{counts['consider']} to consider")
        for finding in report["findings"]:
            print(f"\n  [{finding['severity']}] {finding['check']}")
            print(f"    {finding['message']}")
            print(f"    fix: {finding['fix']}")
        return 1 if counts["blocking"] else 0

    if args.command == "caption":
        from .caption import caption_stub

        stub = caption_stub(
            figure_number=args.figure_number, what=args.what, statistic=args.statistic,
            correction=args.correction, template=args.template, test=args.test, n=args.n,
        )
        print(stub["caption"])
        if stub["placeholders"]:
            print("\nPlaceholders to fill:")
            for item in stub["placeholders"]:
                print(f"  {item}")
        return 0

    if args.command == "atlas":
        from .leaddbs import atlas_structures, list_atlases

        if args.name is None:
            for name in list_atlases(args.root):
                print(name)
        else:
            for side, structures in atlas_structures(args.name, args.root).items():
                print(f"{side}: {len(structures)} structures")
                for label in sorted(structures):
                    print(f"  {label}")
        return 0

    if args.command == "mesh":
        from .leaddbs import structure_mesh, write_stl

        vertices, faces = structure_mesh(args.structure, level=args.level)
        path = write_stl(vertices, faces, args.output)
        print(f"wrote {path}  ({len(vertices)} vertices, {len(faces)} faces)")
        return 0

    if args.command == "overlap":
        from .volume import glass_overlap, overlap_fraction, overlap_map

        result = glass_overlap(args.masks, threshold=args.threshold, title=args.title)
        _report(result, result.save(args.output, formats=formats, dpi=args.dpi))
        if args.save_counts:
            import nibabel as nib

            counts = overlap_map(args.masks, threshold=args.threshold)
            nib.save(counts, args.save_counts)
            print(f"  counts: {args.save_counts}")
            print(f"  peak: {overlap_fraction(counts, n=len(args.masks))}")
        return 0

    shared = dict(cmap=args.cmap, vmin=args.vmin, vmax=args.vmax,
                  threshold=args.threshold, title=args.title)

    if args.command == "surface":
        from .surface import surface_panel

        result = surface_panel(
            args.map, mesh=args.mesh,
            hemis=tuple(h.strip() for h in args.hemis.split(",")),
            views=tuple(v.strip() for v in args.views.split(",")),
            cbar_label=args.label, **shared,
        )
    elif args.command == "flatmap":
        from .cerebellum import flatmap_panel

        result = flatmap_panel(args.map, space=args.space, cbar_label=args.label, **shared)
    elif args.command == "whole-brain":
        from .compose import cortex_and_cerebellum

        result = cortex_and_cerebellum(
            args.map, mesh=args.mesh, cbar_label=args.label or "connectivity (t)",
            journal_key=args.journal, column=args.column,
            **{k: v for k, v in shared.items() if k != "title"}, title=args.title,
        )
    elif args.command == "montage":
        from .volume import montage

        cuts = tuple(float(c) for c in args.cuts.split(",")) if args.cuts else None
        result = montage(args.map, plane=args.plane, cuts=cuts, n_cuts=args.n_cuts,
                         cbar_label=args.label, **shared)
    elif args.command == "convergence":
        from .panels import convergence_panel, spatial_similarity

        similarity = None
        if args.similarity:
            similarity = spatial_similarity(args.map, args.secondary)
            print(f"spatial {similarity['method']} r = {similarity['r']:.3f} over "
                  f"{similarity['n_voxels']:,} voxels")
            print(f"  {similarity['caveat']}")
        result = convergence_panel(
            args.map, args.secondary, threshold=args.threshold,
            secondary_threshold=args.secondary_threshold,
            primary_label=args.primary_label, secondary_label=args.secondary_label,
            similarity=similarity, title=args.title,
            journal_key=args.journal, column=args.column,
        )
    else:  # pragma: no cover - argparse rejects anything else
        parser.error(f"unhandled command {args.command}")

    _report(result, result.save(args.output, formats=formats, dpi=args.dpi))
    result.close()
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
