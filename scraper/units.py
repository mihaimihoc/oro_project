"""Pack size parsing from product names, e.g. "Zuzu Lapte 1,5% 1L" -> (1.0, 'l').

Sizes are converted to l, kg or buc. Names are cut at ~40 chars, so when the unit is
missing ("...Cio+Ban1,6%400") a trailing number is read as ml for drinks, g otherwise.
"""
import re
import unicodedata

_NUM = r"(\d+(?:[.,]\d+)?)"
# short units can't be followed by a letter, otherwise "l" matches inside words
_UNIT = r"(ml|cl(?![a-z])|ltr|l(?![a-z])|kg|gr|g(?![a-z])|buc(?:ati)?|pcs)"
_START = r"(?<![\d.,])(?<!\d[.,])"
_UNIT_END = r"(?!\d)"

MULTI_RE = re.compile(_START + r"(\d+)\s*[x*]\s*" + _NUM + r"\s*" + _UNIT + _UNIT_END)
SINGLE_RE = re.compile(r"(?<!\d)(?<!\d[.,])" + _NUM + r"\s*" + _UNIT + _UNIT_END)
TRAILING_RE = re.compile(r"(?<!\d)(?<!\d[.,])(\d{2,4})\s*(?:sgr)?\s*$")

LIQUID_HINTS = ("bautur", "lapte", "apa", "suc", "bere", "vin", "ulei", "sirop", "energizant",
                "spirtoase", "cafea rece", "iaurt de baut", "kefir", "sana", "otet", "sampon", "gel de dus",
                "detergent", "balsam")

FACTORS = {
    "ml": (0.001, "l"), "cl": (0.01, "l"), "l": (1.0, "l"), "ltr": (1.0, "l"),
    "g": (0.001, "kg"), "gr": (0.001, "kg"), "kg": (1.0, "kg"),
    "buc": (1.0, "buc"), "bucati": (1.0, "buc"), "pcs": (1.0, "buc"),
}


def _num(s):
    return float(s.replace(",", "."))


def parse_pack(name, is_weighted=False, hint=""):
    """Return (qty, unit) in base units, or (None, None) if the size can't be found."""
    text = name.lower()

    multi = list(MULTI_RE.finditer(text))
    if multi:
        m = multi[-1]
        count, qty, unit = int(m.group(1)), _num(m.group(2)), m.group(3)
        factor, base = FACTORS[unit]
        if count > 0 and qty > 0:
            return round(count * qty * factor, 6), base

    single = list(SINGLE_RE.finditer(text))
    if single:
        m = single[-1]
        qty, unit = _num(m.group(1)), m.group(2)
        factor, base = FACTORS[unit]
        if qty > 0:
            return round(qty * factor, 6), base

    if is_weighted:
        return 1.0, "kg"

    m = TRAILING_RE.search(text)
    if m and 20 <= int(m.group(1)) <= 5000:
        liquid = any(h in normalize(hint) for h in LIQUID_HINTS)
        return int(m.group(1)) / 1000, ("l" if liquid else "kg")
    return None, None


def normalize(text):
    """Lowercase and strip diacritics (ă->a, ș->s ...), used for search."""
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", text.lower()).strip()
