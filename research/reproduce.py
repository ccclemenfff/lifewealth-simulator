"""Reproduce the paper's 30-year USD benchmark using Python's standard library."""

import csv
from html import unescape
from io import StringIO
from math import ceil, prod
import random
import re
from urllib.request import urlopen


RETURNS_URL = "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/histretSP.html"
CPI_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCNS&cosd=1927-01-01&coed=2025-12-31"
YEARS = range(1928, 2026)
HORIZON = 30
TRIALS = 5_000
SEED = 42


def read_url(url):
    with urlopen(url, timeout=25) as response:
        return response.read().decode("utf-8", errors="replace")


def market_factors():
    returns = {}
    for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>", read_url(RETURNS_URL), re.S | re.I):
        cells = [
            unescape(re.sub(r"<[^>]*>", "", cell)).strip()
            for cell in re.findall(r"<t[dh]\b[^>]*>(.*?)</t[dh]>", row, re.S | re.I)
        ]
        if len(cells) < 5 or not re.fullmatch(r"\d{4}", cells[0]):
            continue
        if cells[1].endswith("%") and cells[4].endswith("%"):
            returns[int(cells[0])] = tuple(float(cells[index][:-1]) / 100 for index in (1, 4))

    cpi_rows = csv.reader(StringIO(read_url(CPI_URL)))
    next(cpi_rows)
    december_cpi = {
        int(date[:4]): float(value)
        for date, value in cpi_rows
        if date[5:7] == "12" and value not in ("", ".")
    }
    missing = [year for year in YEARS if year not in returns or year not in december_cpi or year - 1 not in december_cpi]
    if missing:
        raise ValueError(f"Missing annual return or CPI data for {missing}")
    # Each factor keeps stock, bond and inflation observations from the same year.
    return [
        (1 + 0.6 * returns[year][0] + 0.4 * returns[year][1])
        / (december_cpi[year] / december_cpi[year - 1])
        for year in YEARS
    ]


def sample_paths(factors, block_size):
    generator = random.Random(SEED)
    for _ in range(TRIALS):
        path = []
        for _ in range(HORIZON // block_size):
            start = generator.randrange(len(factors) - block_size + 1)
            path.extend(factors[start:start + block_size])
        yield path


def required_capital(path, shock_year):
    need = 0.0
    for year in range(HORIZON, 0, -1):
        draw = 40_000 + 100_000 * (year == shock_year)
        need = draw + need / path[year - 1]
    return need


def summarize(paths):
    paths = list(paths)
    rank = ceil(0.9 * len(paths)) - 1
    return [sorted(required_capital(path, shock) for path in paths)[rank] for shock in (None, 3, 20)]


def main():
    factors = market_factors()
    historical = [factors[start:start + HORIZON] for start in range(len(factors) - HORIZON + 1)]
    constant = [[prod(path) ** (1 / HORIZON)] * HORIZON for path in historical]
    comparisons = [
        ("Paired constant return", constant),
        ("Rolling historical", historical),
        ("Monte Carlo, block 5", sample_paths(factors, 5)),
        ("Monte Carlo, block 1", sample_paths(factors, 1)),
    ]
    print("1928-2025 | 60/40 | 30 years | 90% coverage | constant purchasing-power USD")
    print(f"{'Method':26} {'Base':>14} {'Shock year 3':>14} {'Shock year 20':>14}")
    for label, paths in comparisons:
        base, early, late = summarize(paths)
        print(f"{label:26} {base:14,.2f} {early:14,.2f} {late:14,.2f}")


if __name__ == "__main__":
    main()
