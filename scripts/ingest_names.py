"""Deeper name slices for the name generator, from the cleared sources in sources.json.

    python3 scripts/ingest_names.py            # downloads, writes src/web/data/name-ingest.json
    python3 scripts/ingest_names.py SSA.zip CENSUS.zip INSEE.zip   # same, from files already downloaded

Insee prénoms (Licence Ouverte): same era rules as SSA, rare-name bucket dropped.
Wikidata (CC0): given-name and family-name items whose language of name (P407) is Japanese, Korean,
Yorùbá or Old Norse, English label as display, native label kept as script when it differs. Items named
after a deity are skipped (the pack's rule: omit sacred names). Item links kept; not yet spot-checked
by a language reviewer, which the register says.

SSA national baby names (CC0): top names per era by total births, sex from the file; a name whose
minority sex is at least 30% of its births in that era is labeled unisex-neutral.
Census 2010 surnames (public domain): the most frequent surnames, names only, no counts kept.
Era and gender tags are mechanical from those rules; no theme tags (they're editorial).
"""
import csv, io, json, sys, urllib.parse, urllib.request, zipfile
from collections import defaultdict
from datetime import date
from pathlib import Path

SSA_URL = 'https://www.ssa.gov/oact/babynames/names.zip'
CENSUS_URL = 'https://www2.census.gov/topics/genealogy/2010surnames/names.zip'
INSEE_URL = 'https://www.insee.fr/fr/statistiques/fichier/8894961/prenoms-2024-nat_csv.zip'
WIKIDATA = 'https://query.wikidata.org/sparql'
LANGS = {'japanese': ('Q5287', 'Japanese', 'modern'), 'korean': ('Q9176', 'Korean', 'modern'), 'yoruba': ('Q34311', 'Yorùbá', 'modern'), 'old-norse': ('Q35505', 'Old Norse', 'medieval')}
PER_LANG = 400
ERAS = {'victorian': (1880, 1900), 'early-20th-century': (1901, 1929), 'modern': (2000, 2100)}
PER_SEX, SURNAMES, UNISEX_SHARE = 250, 300, 0.3
OUT = Path(__file__).resolve().parent.parent / 'src/web/data/name-ingest.json'


def fetch(url_or_path):
    if not url_or_path.startswith('https://'):
        return Path(url_or_path).read_bytes()
    request = urllib.request.Request(url_or_path, headers={'User-Agent': 'RPThreadBuddy-name-ingest/1.0 (https://rpthreadbuddy.app)'})
    return urllib.request.urlopen(request, timeout=120).read()


def ssa_names(blob):
    archive = zipfile.ZipFile(io.BytesIO(blob))
    years = {int(n[3:7]): n for n in archive.namelist() if n.startswith('yob') and n.endswith('.txt')}
    latest = max(years)
    counts_by_era = {}
    for era, (start, end) in ERAS.items():
        counts = counts_by_era[era] = defaultdict(lambda: {'F': 0, 'M': 0})
        for year in (y for y in range(start, min(end, latest) + 1) if y in years):
            for name, sex, count in csv.reader(io.TextIOWrapper(archive.open(years[year]), 'utf-8')):
                counts[name][sex] += int(count)
    return top_by_era(counts_by_era, PER_SEX), f'{ERAS["victorian"][0]}-{latest}'


def census_names(blob):
    archive = zipfile.ZipFile(io.BytesIO(blob))
    rows = csv.DictReader(io.TextIOWrapper(archive.open(next(n for n in archive.namelist() if n.lower().endswith('.csv'))), 'utf-8'))
    ranked = sorted(rows, key=lambda row: int(row['rank']))
    return [row['name'].title() for row in ranked if row['name'] != 'ALL OTHER NAMES'][:SURNAMES]


def top_by_era(counts_by_era, per_sex):
    """counts_by_era: {era: {name: {'F': n, 'M': n}}} -> [{'name', 'gender', 'eras'}]."""
    records = {}
    for era, counts in counts_by_era.items():
        for sex in 'FM':
            other = 'M' if sex == 'F' else 'F'
            for _, name in sorted((c[sex], name) for name, c in counts.items() if c[sex] >= c[other])[-per_sex:]:
                c = counts[name]
                gender = 'unisex-neutral' if min(c.values()) / sum(c.values()) >= UNISEX_SHARE else ('feminine' if sex == 'F' else 'masculine')
                records.setdefault((name, gender), {'name': name, 'gender': gender, 'eras': []})['eras'].append(era)
    return list(records.values())


def insee_names(blob):
    archive = zipfile.ZipFile(io.BytesIO(blob))
    text = io.TextIOWrapper(archive.open(next(n for n in archive.namelist() if n.lower().endswith('.csv'))), 'utf-8')
    counts = {era: defaultdict(lambda: {'F': 0, 'M': 0}) for era in ('early-20th-century', 'modern')}
    for row in csv.DictReader(text, delimiter=';'):
        year, name = row['periode'], row['prenom']
        if not year.isdigit() or name.startswith('_'):
            continue
        era = next((e for e in counts if ERAS[e][0] <= int(year) <= ERAS[e][1]), None)
        if era:
            counts[era][name.title()]['F' if row['sexe'] == '2' else 'M'] += int(row['valeur'])
    return top_by_era(counts, PER_SEX)


QUERY = '''SELECT ?item ?label ?native ?kind WHERE {
  VALUES (?kind ?class) { ("feminine" wd:Q11879590) ("masculine" wd:Q12308941) ("unisex-neutral" wd:Q3409032) ("family" wd:Q101352) }
  ?item wdt:P31 ?class; wdt:P407 wd:%s; rdfs:label ?label FILTER(LANG(?label) = "en")
  OPTIONAL { ?item wdt:P1705 ?native }
  FILTER NOT EXISTS { ?item wdt:P138 ?d . ?d wdt:P31/wdt:P279* wd:Q178885 }
} LIMIT 5000'''


def wikidata_names(lang_id):
    url = WIKIDATA + '?' + urllib.parse.urlencode({'query': QUERY % lang_id, 'format': 'json'})
    rows = json.loads(fetch(url))['results']['bindings']
    seen, out = set(), []
    for row in rows:
        label, kind = row['label']['value'], row['kind']['value']
        native = row.get('native', {}).get('value')
        if native and all(ord(ch) < 0x2E80 for ch in native):  # Latin-script native form (Eiríkr, Adébáyọ̀) is the better display
            label, native = native, None
        if (label, kind) in seen or not label[:1].isalpha():
            continue
        seen.add((label, kind))
        out.append({'name': label, 'kind': kind, 'native': native if native and native != label else None, 'url': row['item']['value'].replace('http://', 'https://')})
    return out


def main(ssa=SSA_URL, census=CENSUS_URL, insee=INSEE_URL):
    firsts, years = ssa_names(fetch(ssa))
    lasts = census_names(fetch(census))
    base = {'origin': 'us', 'originLabel': 'United States usage', 'originBasis': 'regional-usage', 'themeTags': [], 'meaning': None, 'nativeScript': None, 'fictionalStyle': None}
    names = [{**base, 'id': f'us-first-{r["name"].lower()}-{r["gender"][0]}-ssa', 'name': r['name'], 'part': 'first', 'gender': r['gender'], 'eras': r['eras'], 'sources': [{'id': 'ssa-national'}]} for r in firsts]
    names += [{**base, 'id': f'us-last-{n.lower()}-census', 'name': n, 'part': 'last', 'gender': None, 'eras': ['modern'], 'sources': [{'id': 'census-2010'}]} for n in lasts]
    france = insee_names(fetch(insee))
    fr = {**base, 'origin': 'france', 'originLabel': 'France usage'}
    names += [{**fr, 'id': f'france-first-{r["name"].lower()}-{r["gender"][0]}-insee', 'name': r['name'], 'part': 'first', 'gender': r['gender'], 'eras': r['eras'], 'sources': [{'id': 'insee-france-national'}]} for r in france]
    summary = [f'France {len(france)}']
    for origin, (lang_id, origin_label, era) in LANGS.items():
        found = wikidata_names(lang_id)
        given = [r for r in found if r['kind'] != 'family'][:PER_LANG]
        family = [r for r in found if r['kind'] == 'family'][:PER_LANG]
        wd = {**base, 'origin': origin, 'originLabel': origin_label, 'originBasis': 'language', 'eras': [era]}
        names += [{**wd, 'id': f'{origin}-{"last" if r["kind"] == "family" else "first"}-{r["url"].rsplit("/", 1)[1]}', 'name': r['name'], 'part': 'last' if r['kind'] == 'family' else 'first', 'gender': None if r['kind'] == 'family' else r['kind'], 'nativeScript': r['native'], 'sources': [{'id': 'wikidata', 'url': r['url']}]} for r in given + family]
        summary.append(f'{origin_label} {len(given)}+{len(family)}')
    OUT.write_text(json.dumps({'snapshot': date.today().isoformat(), 'ssaYears': years, 'names': names}, ensure_ascii=False, indent=1) + '\n', 'utf-8')
    print(f'US {len(firsts)}+{len(lasts)} ({years}), ' + ', '.join(summary) + f' -> {OUT}')


if __name__ == '__main__':
    main(*sys.argv[1:])
