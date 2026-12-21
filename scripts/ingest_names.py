"""Deeper US name slices for the name generator, from the two cleared public sources.

    python3 scripts/ingest_names.py            # downloads, writes src/web/data/name-ingest.json
    python3 scripts/ingest_names.py SSA.zip CENSUS.zip   # same, from files already downloaded

SSA national baby names (CC0): top names per era by total births, sex from the file; a name whose
minority sex is at least 30% of its births in that era is labeled unisex-neutral.
Census 2010 surnames (public domain): the most frequent surnames, names only, no counts kept.
Era and gender tags are mechanical from those rules; no theme tags (they're editorial).
"""
import csv, io, json, sys, urllib.request, zipfile
from collections import defaultdict
from datetime import date
from pathlib import Path

SSA_URL = 'https://www.ssa.gov/oact/babynames/names.zip'
CENSUS_URL = 'https://www2.census.gov/topics/genealogy/2010surnames/names.zip'
ERAS = {'victorian': (1880, 1900), 'early-20th-century': (1901, 1929), 'modern': (2000, 2100)}
PER_SEX, SURNAMES, UNISEX_SHARE = 250, 300, 0.3
OUT = Path(__file__).resolve().parent.parent / 'src/web/data/name-ingest.json'


def fetch(url_or_path):
    if Path(url_or_path).exists():
        return Path(url_or_path).read_bytes()
    request = urllib.request.Request(url_or_path, headers={'User-Agent': 'name-ingest/1.0'})
    return urllib.request.urlopen(request, timeout=120).read()


def ssa_names(blob):
    archive = zipfile.ZipFile(io.BytesIO(blob))
    years = {int(n[3:7]): n for n in archive.namelist() if n.startswith('yob') and n.endswith('.txt')}
    latest = max(years)
    records = {}
    for era, (start, end) in ERAS.items():
        counts = defaultdict(lambda: {'F': 0, 'M': 0})
        for year in (y for y in range(start, min(end, latest) + 1) if y in years):
            for name, sex, count in csv.reader(io.TextIOWrapper(archive.open(years[year]), 'utf-8')):
                counts[name][sex] += int(count)
        for sex in 'FM':
            top = sorted((c[sex], name) for name, c in counts.items() if c[sex] >= c['M' if sex == 'F' else 'F'])[-PER_SEX:]
            for _, name in top:
                c = counts[name]
                gender = 'unisex-neutral' if min(c.values()) / sum(c.values()) >= UNISEX_SHARE else ('feminine' if sex == 'F' else 'masculine')
                key = (name, gender)
                records.setdefault(key, {'name': name, 'gender': gender, 'eras': []})['eras'].append(era)
    return list(records.values()), f'{ERAS["victorian"][0]}-{latest}'


def census_names(blob):
    archive = zipfile.ZipFile(io.BytesIO(blob))
    rows = csv.DictReader(io.TextIOWrapper(archive.open(next(n for n in archive.namelist() if n.lower().endswith('.csv'))), 'utf-8'))
    ranked = sorted(rows, key=lambda row: int(row['rank']))
    return [row['name'].title() for row in ranked if row['name'] != 'ALL OTHER NAMES'][:SURNAMES]


def main(ssa=SSA_URL, census=CENSUS_URL):
    firsts, years = ssa_names(fetch(ssa))
    lasts = census_names(fetch(census))
    base = {'origin': 'us', 'originLabel': 'United States usage', 'originBasis': 'regional-usage', 'themeTags': [], 'meaning': None, 'nativeScript': None, 'fictionalStyle': None}
    names = [{**base, 'id': f'us-first-{r["name"].lower()}-{r["gender"][0]}-ssa', 'name': r['name'], 'part': 'first', 'gender': r['gender'], 'eras': r['eras'], 'sources': [{'id': 'ssa-national'}]} for r in firsts]
    names += [{**base, 'id': f'us-last-{n.lower()}-census', 'name': n, 'part': 'last', 'gender': None, 'eras': ['modern'], 'sources': [{'id': 'census-2010'}]} for n in lasts]
    OUT.write_text(json.dumps({'snapshot': date.today().isoformat(), 'ssaYears': years, 'names': names}, ensure_ascii=False, indent=1) + '\n', 'utf-8')
    print(f'{len(firsts)} given names ({years}), {len(lasts)} surnames -> {OUT}')


if __name__ == '__main__':
    main(*sys.argv[1:])
