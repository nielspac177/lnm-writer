"""The statistical panels this literature needs: p-values, forests, scatters, nulls.

Four things recur in every results figure in this field and none of them is a brain:

  * a **predicted-against-empirical scatter**, because a correlation coefficient hides
    leverage and in cohorts this size one patient often carries the result;
  * a **permutation null histogram** with the observed value marked, because a spatial
    similarity claim is meaningless without the null it was tested against;
  * a **forest table** for per-region or per-tract estimates;
  * **p-values formatted to one house rule**, so a figure and its manuscript text cannot
    disagree about whether a value is .04 or 0.040.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

import matplotlib.pyplot as plt
import numpy as np

from .style import apply_style

__all__ = ["format_p", "prediction_scatter", "permutation_null", "forest"]


def format_p(p: float, *, style: str = "ama") -> str:
    """Format a p-value to a house rule.

    ``ama`` follows the AMA Manual of Style: no leading zero, two decimals unless the
    first two are zeros in which case three, ``P<.001`` below that, ``P>.99`` above.
    ``plain`` keeps the leading zero and is what most neurology journals use.
    """
    if p is None or not np.isfinite(p):
        return "P = NA"
    p = float(p)
    if style == "ama":
        if p < 0.001:
            return "P<.001"
        if p > 0.99:
            return "P>.99"
        digits = 3 if p < 0.01 else 2
        value = Decimal(str(p)).quantize(Decimal(10) ** -digits, rounding=ROUND_HALF_UP)
        return f"P={str(value).lstrip('0')}"
    if p < 0.001:
        return "p < 0.001"
    return f"p = {p:.3f}" if p < 0.01 else f"p = {p:.2f}"


def prediction_scatter(
    predicted,
    observed,
    *,
    ax=None,
    groups=None,
    group_colors=None,
    xlabel: str = "connectivity to the model map",
    ylabel: str = "clinical improvement (%)",
    annotate: bool = True,
    rho: float | None = None,
    p: float | None = None,
    ci: tuple | None = None,
    p_style: str = "plain",
    band: bool = True,
    figsize: tuple = (3.0, 2.6),
):
    """Predicted against empirical outcome, with a fitted line and its confidence band.

    Every prediction claim in this literature needs this panel. Pass ``rho``, ``p`` and
    ``ci`` from your own analysis; nothing is recomputed here except the fitted line and
    its band, so the number in the panel is the number in the manuscript.
    """
    apply_style()
    x = np.asarray(predicted, dtype=float)
    y = np.asarray(observed, dtype=float)
    keep = np.isfinite(x) & np.isfinite(y)
    x, y = x[keep], y[keep]
    if x.size < 3:
        raise ValueError("prediction_scatter needs at least 3 finite pairs.")

    if ax is None:
        _, ax = plt.subplots(figsize=figsize)

    if groups is None:
        ax.scatter(x, y, s=16, facecolor="#356a86", edgecolor="white", linewidth=0.4, zorder=3)
    else:
        groups = np.asarray(groups)[keep]
        palette = group_colors or ["#356a86", "#c9622f", "#3d7a5c", "#9d5a76"]
        for i, name in enumerate(dict.fromkeys(groups)):
            sel = groups == name
            ax.scatter(x[sel], y[sel], s=16, facecolor=palette[i % len(palette)],
                       edgecolor="white", linewidth=0.4, label=str(name), zorder=3)
        ax.legend(frameon=False, fontsize=6, loc="best")

    slope, intercept = np.polyfit(x, y, 1)
    xs = np.linspace(x.min(), x.max(), 100)
    ax.plot(xs, slope * xs + intercept, color="#1c1b19", linewidth=1.0, zorder=2)

    if band:
        # Ordinary least-squares confidence band on the fitted mean.
        n = x.size
        residual = y - (slope * x + intercept)
        s_err = np.sqrt(np.sum(residual**2) / max(n - 2, 1))
        sxx = np.sum((x - x.mean()) ** 2)
        half = 1.96 * s_err * np.sqrt(1.0 / n + (xs - x.mean()) ** 2 / sxx) if sxx > 0 else 0
        ax.fill_between(xs, slope * xs + intercept - half, slope * xs + intercept + half,
                        color="#356a86", alpha=0.13, linewidth=0, zorder=1)

    ax.set_xlabel(xlabel)
    ax.set_ylabel(ylabel)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)

    if annotate and rho is not None:
        parts = [f"r = {rho:.2f}" if abs(rho) < 1 else f"r = {rho:g}"]
        if ci is not None:
            parts.append(f"95% CI [{ci[0]:.2f}, {ci[1]:.2f}]")
        if p is not None:
            parts.append(format_p(p, style=p_style))
        ax.text(0.03, 0.97, "\n".join(parts), transform=ax.transAxes, fontsize=7,
                ha="left", va="top")
    return ax


def permutation_null(
    null,
    observed: float,
    *,
    ax=None,
    bins: int = 60,
    xlabel: str = "spatial similarity (r)",
    p: float | None = None,
    p_style: str = "plain",
    figsize: tuple = (3.0, 2.2),
):
    """The permutation null with the observed value marked.

    A similarity claim without its null is not a claim. The number of permutations is
    printed on the panel because it sets the smallest p-value the test can resolve.
    """
    apply_style()
    null = np.asarray(null, dtype=float)
    null = null[np.isfinite(null)]
    if ax is None:
        _, ax = plt.subplots(figsize=figsize)

    ax.hist(null, bins=bins, color="#c2bfbb", edgecolor="none")
    ax.axvline(observed, color="#c9622f", linewidth=1.4, zorder=3)
    ax.set_xlabel(xlabel)
    ax.set_ylabel("permutations")
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)

    if p is None and null.size:
        # A permutation p can never be zero; the +1 convention bounds it by 1/(n+1).
        p = (np.sum(np.abs(null) >= abs(observed)) + 1) / (null.size + 1)
    label = f"observed {observed:.2f}"
    if p is not None:
        label += f"\n{format_p(p, style=p_style)}, {null.size:,} permutations"
    ax.text(0.97, 0.95, label, transform=ax.transAxes, fontsize=7, ha="right", va="top")
    return ax


def forest(
    labels,
    estimates,
    lower,
    upper,
    *,
    ax=None,
    reference: float = 0.0,
    xlabel: str = "effect (95% CI)",
    p_values=None,
    p_style: str = "ama",
    show_values: bool = True,
    figsize: tuple | None = None,
):
    """A forest table: label, interval, estimate, and p, one row per item.

    The marker is filled when the interval excludes the reference and open when it does
    not, so significance is legible without relying on colour. The numeric estimate gets
    its own column, because a forest plot without the numbers cannot be checked.
    """
    apply_style()
    labels = list(labels)
    est = np.asarray(estimates, dtype=float)
    lo = np.asarray(lower, dtype=float)
    hi = np.asarray(upper, dtype=float)
    n = len(labels)
    if not (len(est) == len(lo) == len(hi) == n):
        raise ValueError("labels, estimates, lower and upper must be the same length.")

    if ax is None:
        _, ax = plt.subplots(figsize=figsize or (3.4, 0.26 * n + 0.9))

    y = np.arange(n)[::-1]
    ax.axvline(reference, color="#8a8783", linewidth=0.7, zorder=1)
    for yi, e, l, h in zip(y, est, lo, hi):
        excludes = (l > reference) or (h < reference)
        ax.plot([l, h], [yi, yi], color="#1c1b19", linewidth=1.0, zorder=2)
        ax.plot([e], [yi], marker="o", markersize=4.2, zorder=3,
                color="#1c1b19",
                markerfacecolor="#1c1b19" if excludes else "white",
                markeredgewidth=0.9)

    ax.set_yticks(y)
    ax.set_yticklabels(labels, fontsize=7)
    ax.set_xlabel(xlabel)
    ax.set_ylim(-0.7, n - 0.3)
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.tick_params(axis="y", length=0)

    if show_values:
        xmax = ax.get_xlim()[1]
        for yi, e, l, h, i in zip(y, est, lo, hi, range(n)):
            text = f"{e:.2f} ({l:.2f} to {h:.2f})"
            if p_values is not None:
                text += f"   {format_p(p_values[i], style=p_style)}"
            ax.text(xmax * 1.04, yi, text, fontsize=6.5, va="center", ha="left")
    return ax
