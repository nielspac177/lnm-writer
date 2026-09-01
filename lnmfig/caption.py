"""Caption stubs that cannot quietly omit the elements the genre requires.

A caption in this literature has to stand alone, because figures are read out of order
and lifted into talks. The required elements are always the same: what each panel shows,
the statistic the colour encodes, the threshold and the correction, the template, the
test and its sidedness, what a shaded band is, whether multiple comparisons were
corrected, and every abbreviation expanded.

Anything not supplied comes back as a bracketed placeholder rather than a plausible
value, and the placeholders are listed so they can be filled in one pass. A caption that
reads well because a number was invented is worse than one that is visibly incomplete.
"""

from __future__ import annotations

import re

__all__ = ["caption_stub", "missing_elements", "REQUIRED_ELEMENTS"]

REQUIRED_ELEMENTS = {
    "panels": "what each panel shows, by letter",
    "statistic": "the statistic the colour scale encodes, with units",
    "threshold": "the display threshold",
    "correction": "the multiple comparison correction, or that none was applied",
    "template": "the template and voxel size",
    "test": "the statistical test and its sidedness",
    "n": "the sample size behind the panel",
    "band": "what any shaded band or error bar represents",
    "abbreviations": "every abbreviation expanded",
}

_PRESENT = {
    "threshold": [r"threshold", r"\|?[tT]\s*[>=]\s*[\d.]", r"thresholded"],
    "correction": [r"\bFWE\b", r"family[- ]wise", r"\bFDR\b", r"\bTFCE\b", r"cluster[- ]",
                   r"Bonferroni", r"corrected", r"no adjustment", r"uncorrected"],
    "template": [r"MNI", r"ICBM", r"fsaverage", r"SUIT", r"Talairach", r"template"],
    "test": [r"t-?test", r"Spearman", r"Pearson", r"Wilcoxon", r"permutation",
             r"Liebermeister", r"two-?sided", r"one-?sided", r"two-?tailed"],
    "n": [r"\bn\s*=\s*\d", r"\d+\s*(patients|cases|lesions|hemispheres|subjects|participants)"],
    "band": [r"confidence interval", r"95%\s*CI", r"standard (error|deviation)",
             r"shaded (area|band)", r"error bars?"],
    "statistic": [r"\b[tTzZrR]\b\s*(value|statistic|map)?", r"connectivity", r"probability",
                  r"correlation", r"improvement"],
}


def missing_elements(caption: str) -> list:
    """Which required caption elements a draft caption does not mention."""
    text = " ".join(caption.split())
    missing = []
    for key, patterns in _PRESENT.items():
        if not any(re.search(p, text, re.I) for p in patterns):
            missing.append(key)
    if not re.search(r"\([A-F]\)|panel [A-F]|^[A-F][.,) ]", text, re.I | re.M):
        missing.append("panels")
    return missing


def caption_stub(
    result=None,
    *,
    figure_number: str = "1",
    what: str | None = None,
    panels: dict | None = None,
    statistic: str | None = None,
    correction: str | None = None,
    template: str | None = None,
    test: str | None = None,
    n: str | None = None,
    band: str | None = None,
    abbreviations: dict | None = None,
) -> dict:
    """Build a caption stub from a render's provenance plus the facts you supply.

    Returns ``{"caption": str, "placeholders": [...]}``. Every unsupplied element becomes
    a bracketed placeholder collected in the second key, so nothing is silently invented
    and nothing is silently dropped.
    """
    provenance = getattr(result, "provenance", {}) or {}
    placeholders = []

    def field(value, token, note):
        if value:
            return value
        placeholders.append(f"[{token}] - {note}")
        return f"[{token}]"

    headline = field(what, "WHAT THE FIGURE SHOWS", "one sentence naming the claim")
    if not headline.endswith((".", "!", "?")):
        headline += "."
    sentences = [f"**Figure {figure_number}.** {headline}"]

    if panels:
        sentences.append(" ".join(f"({letter}) {text}" for letter, text in panels.items()))
    else:
        placeholders.append("[PANELS] - what each panel shows, by letter")
        sentences.append("(A) [PANELS]")

    anatomy = provenance.get("anatomy")
    if anatomy:
        sentences.append(f"Maps are shown on {anatomy}.")

    stat = field(statistic, "STATISTIC", "what the colour scale encodes, with units")
    scale = provenance.get("scale", "")
    threshold_phrase = ""
    if "thresholded" in scale:
        threshold_phrase = ", " + scale.split(", ", 1)[1]
    elif result is not None and getattr(result, "threshold", None) is not None:
        threshold_phrase = f", thresholded at |{abs(float(result.threshold)):g}|"
    else:
        placeholders.append("[THRESHOLD] - the display threshold")
        threshold_phrase = ", thresholded at [THRESHOLD]"
    sentences.append(f"Colour encodes {stat}{threshold_phrase}.")

    sentences.append(
        f"Statistical test: {field(test, 'TEST', 'the test and its sidedness')}; "
        f"{field(correction, 'CORRECTION', 'the correction, or state that none was applied')}."
    )
    sentences.append(
        f"Template: {field(template, 'TEMPLATE', 'template name and voxel size')}"
        + (f" ({provenance['source_grid']} in the source volume)."
           if provenance.get("source_grid") else ".")
    )
    sentences.append(f"Based on {field(n, 'N', 'the sample size behind the panel')}.")
    if band:
        sentences.append(f"Shaded bands show {band}.")

    if abbreviations:
        sentences.append(
            "Abbreviations: "
            + "; ".join(f"{k}, {v}" for k, v in abbreviations.items()) + "."
        )
    else:
        placeholders.append("[ABBREVIATIONS] - expand every abbreviation used")
        sentences.append("Abbreviations: [ABBREVIATIONS].")

    if provenance.get("shared_scale"):
        sentences.append(
            "The cortical and cerebellar panels are drawn on one resolved scale and are "
            "therefore directly comparable."
        )
    if provenance.get("note"):
        sentences.append(provenance["note"].capitalize() + ".")

    return {"caption": " ".join(sentences), "placeholders": placeholders,
            "printed_size": provenance.get("printed_size")}
