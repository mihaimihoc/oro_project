"""Run with:  python -m pytest scraper/test_units.py   (or just: python scraper/test_units.py)"""
from units import parse_pack, normalize

CASES = [
    ("Vdr Lapte 3,5% 1L", (1.0, "l")),
    ("Vdr Lapte 3,5%Gr. Canistra 1,8L", (1.8, "l")),
    ("Napolact Lapte 3,5% grasime 1,5 l", (1.5, "l")),
    ("Olympus Lapte De Consum 3,7%Gr. 1L", (1.0, "l")),
    ("Laptaria Cu Caimac Lapte 3,8%-4,1% 1L   ", (1.0, "l")),
    ("Lamai 500G", (0.5, "kg")),
    ("Usturoi 225G", (0.225, "kg")),
    ("Mionetto Prosecco Sp Orange Sec11%0,75L", (0.75, "l")),
    ("Bere Ursus 6x0.5L", (3.0, "l")),
    ("Iaurt 4 x 125 g", (0.5, "kg")),
    ("Delaco Lapte Pentru Cafea 10*7,5G", (0.075, "kg")),
    ("Oua M 10 buc", (10.0, "buc")),
    ("Smantana 330ml", (0.33, "l")),
    ("Avocado", (None, None)),
    ("Prodlacta Lapte Uht 3,5%Gr.1L", (1.0, "l")),
    ("K-Veggie Bautura Bio Din Soia Indulc.1L", (1.0, "l")),
    ("Hell Energy/Ice Cof.Doub.Espr250Mlsgr", (0.25, "l")),
    ("Hell Energy/Ice Coffee Cap.250Ml Sgr", (0.25, "l")),
]

HINTED = [
    ("Muller Milch Bau.Prot.Lap.Cio+Ban1,6%400", "Lapte aromat", (0.4, "l")),
    ("K-Veggie Prep.Veg.Cocos+Mango+Marac.400", "Produse vegetale desert", (0.4, "kg")),
    ("Danone Yopro Iau Prot. Unt Ara&Bana0%160", "Iaurt", (0.16, "kg")),
]


def test_hinted():
    for name, hint, expected in HINTED:
        assert parse_pack(name, hint=hint) == expected, (name, parse_pack(name, hint=hint), expected)


def test_parse_pack():
    for name, expected in CASES:
        assert parse_pack(name) == expected, (name, parse_pack(name), expected)


def test_weighted_default():
    assert parse_pack("Rosii", is_weighted=True) == (1.0, "kg")


def test_normalize():
    assert normalize("Ciocolată  cu LAPTE") == "ciocolata cu lapte"
    assert normalize("Brânză și ouă") == "branza si oua"


if __name__ == "__main__":
    test_parse_pack()
    test_weighted_default()
    test_hinted()
    test_normalize()
    print("all unit tests passed")
