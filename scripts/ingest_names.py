"""Deeper name slices for the name generator, from the cleared sources in sources.json.

    python3 scripts/ingest_names.py SSA.zip [REGISTERS_DIR]   # writes src/web/data/name-ingest.json

SSA.zip is the national file from ssa.gov (it blocks scripts, so download it in a browser). Census and
Insee are fetched. REGISTERS_DIR holds the national-register downloads listed in REGISTERS below; without
it those origins are skipped.

Rules (mechanical; no theme tags, which are editorial):
- Eras: births 1880-1900 victorian, 1901-1929 early 20th century, 2000 on modern. Top names per sex per era
  by births; a name whose minority sex is at least 30% of its births in that era is unisex-neutral.
- A population register with no birth years (PESEL, Census surnames, IBGE Census 2022 surnames) counts as modern.
- SSA (CC0) top 250 per sex per era; Census 2010 surnames (public domain) top 300; Insee (Licence Ouverte)
  top 250 per sex, 1900-1929 and 2000 on.
- National registers: top 300 given names per sex per era and 300 surnames. Canada: Alberta 1980-2025 and
  BC 1924-2025 summed. England and Wales: ONS 1996-2025. Poland: PESEL living people (first names and
  both surname forms; a surname with a feminine form is gendered, so full names pair the right form).
  Argentina: RENAPER 2012-2024 for modern; datos.gob.ar 1922-1929 for early 20th century, kept only
  when the RENAPER file shows the name's sex (at least 90% one way). Brazil: IBGE Census 2010 births by
  decade for the top Census 2022 names (born before 1930 = early 20th century, 2000s = modern) and the Census
  2022 surname ranking. Registers that drop accents (RENAPER, IBGE) get them back only from a Wikidata
  label of the same language that matches unambiguously. Māori: DIA's Top 10 Māori names for 2022-2025;
  2016-2021 used a different count that let in names like Mia, Naomi and Nina (and fragments like "Ka"),
  so those years are left out. The first spelling of each "A/ Te A" group is kept.
- Wikidata (CC0): given-name and family-name items whose language of name (P407) is in LANGS, ranked by
  sitelinks, up to 150 per part; a language needs 25 items unless it's in ALWAYS. Items about people (Q5,
  and Q909 by name) and items named after a deity are skipped. English label as display, native label kept
  as script when it differs; a Latin-script native form is the better display. Labeled by language, never
  ethnicity. Not yet spot-checked by a language reviewer, which the register says.

Output is compact: one pack per origin and source, names as [name, part, gender, eras, native, qid] rows
that name-generator.ts expands on load.
"""
import csv, io, json, re, sys, time, unicodedata, urllib.parse, urllib.request, zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import date
from pathlib import Path

CENSUS_URL = 'https://www2.census.gov/topics/genealogy/2010surnames/names.zip'
INSEE_URL = 'https://www.insee.fr/fr/statistiques/fichier/8894961/prenoms-2024-nat_csv.zip'
WIKIDATA = 'https://query.wikidata.org/sparql'
ERAS = {'victorian': (1880, 1900), 'early-20th-century': (1901, 1929), 'modern': (2000, 2100)}
SSA_PER_SEX, SURNAMES, UNISEX_SHARE = 250, 300, 0.3
PER_SEX = 300
PER_LANG, MIN_LANG = 150, 25
ALWAYS = {'yiddish', 'fon'}
OUT = Path(__file__).resolve().parent.parent / 'src/web/data/name-ingest.json'
GENDER = {'feminine': 'f', 'masculine': 'm', 'unisex-neutral': 'u', None: ''}

# origin id: (Wikidata language, label, era). Already-shipped slices first.
LANGS = {
    'japanese': ('Q5287', 'Japanese', 'modern'), 'korean': ('Q9176', 'Korean', 'modern'), 'yoruba': ('Q34311', 'Yorùbá', 'modern'),
    'old-norse': ('Q35505', 'Old Norse', 'medieval'),
    'russian': ('Q7737', 'Russian', 'modern'), 'ukrainian': ('Q8798', 'Ukrainian', 'modern'), 'polish': ('Q809', 'Polish', 'modern'),
    'czech': ('Q9056', 'Czech', 'modern'), 'croatian': ('Q6654', 'Croatian', 'modern'), 'serbian': ('Q9299', 'Serbian', 'modern'),
    'bulgarian': ('Q7918', 'Bulgarian', 'modern'), 'romanian': ('Q7913', 'Romanian', 'modern'), 'hungarian': ('Q9067', 'Hungarian', 'modern'),
    'albanian': ('Q8748', 'Albanian', 'modern'), 'lithuanian': ('Q9083', 'Lithuanian', 'modern'), 'latvian': ('Q9078', 'Latvian', 'modern'),
    'estonian': ('Q9072', 'Estonian', 'modern'), 'icelandic': ('Q294', 'Icelandic', 'modern'), 'finnish': ('Q1412', 'Finnish', 'modern'),
    'norwegian': ('Q9043', 'Norwegian', 'modern'), 'swedish': ('Q9027', 'Swedish', 'modern'), 'danish': ('Q9035', 'Danish', 'modern'),
    'dutch': ('Q7411', 'Dutch', 'modern'), 'german': ('Q188', 'German', 'modern'), 'welsh': ('Q9309', 'Welsh', 'modern'),
    'irish': ('Q9142', 'Irish', 'modern'), 'scottish-gaelic': ('Q9314', 'Scottish Gaelic', 'modern'), 'breton': ('Q12107', 'Breton', 'modern'),
    'basque': ('Q8752', 'Basque', 'modern'), 'catalan': ('Q7026', 'Catalan', 'modern'), 'galician': ('Q9307', 'Galician', 'modern'),
    'italian': ('Q652', 'Italian', 'modern'), 'spanish': ('Q1321', 'Spanish', 'modern'), 'portuguese': ('Q5146', 'Portuguese', 'modern'),
    'arabic': ('Q13955', 'Arabic', 'modern'), 'turkish': ('Q256', 'Turkish', 'modern'), 'persian': ('Q9168', 'Persian', 'modern'),
    'hebrew': ('Q9288', 'Hebrew', 'modern'), 'armenian': ('Q8785', 'Armenian', 'modern'), 'georgian': ('Q8108', 'Georgian', 'modern'),
    'azerbaijani': ('Q9292', 'Azerbaijani', 'modern'), 'kazakh': ('Q9252', 'Kazakh', 'modern'), 'uzbek': ('Q9264', 'Uzbek', 'modern'),
    'tajik': ('Q9260', 'Tajik', 'modern'), 'kyrgyz': ('Q9255', 'Kyrgyz', 'modern'), 'tatar': ('Q25285', 'Tatar', 'modern'),
    'mongolian': ('Q9246', 'Mongolian', 'modern'), 'hindi': ('Q1568', 'Hindi', 'modern'), 'bangla': ('Q9610', 'Bangla', 'modern'),
    'urdu': ('Q1617', 'Urdu', 'modern'), 'punjabi': ('Q58635', 'Punjabi', 'modern'), 'tamil': ('Q5885', 'Tamil', 'modern'),
    'telugu': ('Q8097', 'Telugu', 'modern'), 'marathi': ('Q1571', 'Marathi', 'modern'), 'chinese': ('Q7850', 'Chinese', 'modern'),
    'vietnamese': ('Q9199', 'Vietnamese', 'modern'), 'indonesian': ('Q9240', 'Indonesian', 'modern'), 'malay': ('Q9237', 'Malay', 'modern'),
    'meitei': ('Q33868', 'Meitei', 'modern'), 'philippine-spanish': ('Q1006465', 'Philippine Spanish', 'modern'),
    'igbo': ('Q33578', 'Igbo', 'modern'), 'hausa': ('Q56475', 'Hausa', 'modern'), 'efik': ('Q35377', 'Efik', 'modern'),
    'ibibio': ('Q33792', 'Ibibio', 'modern'), 'dagbanli': ('Q32238', 'Dagbanli', 'modern'), 'farefare': ('Q35331', 'Farefare', 'modern'),
    'tyap': ('Q3912765', 'Tyap', 'modern'), 'idoma': ('Q35478', 'Idoma', 'modern'), 'isoko': ('Q35414', 'Isoko', 'modern'),
    'luganda': ('Q33368', 'Luganda', 'modern'), 'afrikaans': ('Q14196', 'Afrikaans', 'modern'),
    'brazilian-portuguese': ('Q750553', 'Brazilian Portuguese', 'modern'), 'yiddish': ('Q8641', 'Yiddish', 'modern'), 'fon': ('Q33291', 'Fon', 'modern'),
    'latin': ('Q397', 'Latin', 'ancient'), 'sanskrit': ('Q11059', 'Sanskrit', 'ancient'),
}
# Origins the curated pack already labels; Wikidata rows join them under that label.
CURATED_LABELS = {'irish': 'Irish / Ireland usage'}


def fetch(url_or_path):
    if not str(url_or_path).startswith('https://'):
        return Path(url_or_path).read_bytes()
    request = urllib.request.Request(url_or_path, headers={'User-Agent': 'RPThreadBuddy-name-ingest/1.0 (https://rpthreadbuddy.app)'})
    for attempt in range(4):
        try:
            return urllib.request.urlopen(request, timeout=180).read()
        except Exception:
            if attempt == 3: raise
            time.sleep(5 * (attempt + 1))


def era_of(year):
    return next((era for era, (start, end) in ERAS.items() if start <= year <= end), None)


def top_by_era(counts_by_era, per_sex):
    """counts_by_era: {era: {name: {'F': n, 'M': n}}} -> [{'name', 'gender', 'eras'}]."""
    records = {}
    for era, counts in counts_by_era.items():
        for sex in 'FM':
            other = 'M' if sex == 'F' else 'F'
            for _, name in sorted((c[sex], name) for name, c in counts.items() if c[sex] >= c[other] and c[sex] > 0)[-per_sex:]:
                c = counts[name]
                gender = 'unisex-neutral' if min(c.values()) / sum(c.values()) >= UNISEX_SHARE else ('feminine' if sex == 'F' else 'masculine')
                records.setdefault((name, gender), {'name': name, 'gender': gender, 'eras': []})['eras'].append(era)
    return list(records.values())


def tally():
    return defaultdict(lambda: defaultdict(lambda: {'F': 0, 'M': 0}))


# ---------- spreadsheets (stdlib only) ----------
XNS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'


def xlsx_rows(path, sheet_index=0):
    """Rows of one sheet as {column letter: text}."""
    z = zipfile.ZipFile(path)
    shared = []
    if 'xl/sharedStrings.xml' in z.namelist():
        shared = [''.join(t.text or '' for t in si.iter(XNS + 't')) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).iter(XNS + 'si')]
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    sheet = list(ET.fromstring(z.read('xl/workbook.xml')).iter(XNS + 'sheet'))[sheet_index]
    target = rels[sheet.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')].lstrip('/')
    for row in ET.fromstring(z.read(target if target.startswith('xl/') else 'xl/' + target)).iter(XNS + 'row'):
        values = {}
        for cell in row.iter(XNS + 'c'):
            v = cell.find(XNS + 'v')
            text = shared[int(v.text)] if cell.get('t') == 's' else ''.join(t.text or '' for t in cell.iter(XNS + 't')) if cell.get('t') == 'inlineStr' else (v.text if v is not None else '')
            values[re.match(r'[A-Z]+', cell.get('r')).group()] = text
        yield values


def nice(name):
    """REGISTER CASE -> Title Case, keeping particles and hyphens sensible."""
    name = name.strip()
    return '-'.join(' '.join(w[:1].upper() + w[1:].lower() for w in part.split(' ')) for part in name.split('-')) if name.isupper() or name.islower() else name


def bare(name):
    return ''.join(ch for ch in unicodedata.normalize('NFD', name.lower()) if unicodedata.category(ch) != 'Mn')


# ---------- US, France ----------
def ssa_names(blob):
    archive = zipfile.ZipFile(io.BytesIO(blob))
    years = {int(n[3:7]): n for n in archive.namelist() if n.startswith('yob') and n.endswith('.txt')}
    latest = max(years)
    counts = tally()
    for year, file in years.items():
        if era := era_of(year):
            for name, sex, count in csv.reader(io.TextIOWrapper(archive.open(file), 'utf-8')):
                counts[era][name][sex] += int(count)
    return top_by_era(counts, SSA_PER_SEX), f'{ERAS["victorian"][0]}-{latest}'


def census_names(blob):
    archive = zipfile.ZipFile(io.BytesIO(blob))
    rows = csv.DictReader(io.TextIOWrapper(archive.open(next(n for n in archive.namelist() if n.lower().endswith('.csv'))), 'utf-8'))
    ranked = sorted(rows, key=lambda row: int(row['rank']))
    return [row['name'].title() for row in ranked if row['name'] != 'ALL OTHER NAMES'][:SURNAMES]


def insee_names(blob):
    archive = zipfile.ZipFile(io.BytesIO(blob))
    text = io.TextIOWrapper(archive.open(next(n for n in archive.namelist() if n.lower().endswith('.csv'))), 'utf-8')
    counts = tally()
    for row in csv.DictReader(text, delimiter=';'):
        year, name = row['periode'], row['prenom']
        if not year.isdigit() or name.startswith('_'):
            continue
        if (era := era_of(int(year))) in ('early-20th-century', 'modern'):
            counts[era][name.title()]['F' if row['sexe'] == '2' else 'M'] += int(row['valeur'])
    return top_by_era(counts, SSA_PER_SEX)


# ---------- national registers ----------
def canada(d):
    counts = tally()
    for file in sorted((d / 'alberta').glob('*.xlsx')):
        for row in xlsx_rows(file):
            if row.get('E', '').isdigit() and (era := era_of(int(row['E']))) and row.get('C', '').isdigit():
                counts[era][nice(row['B'])]['F' if row['D'].strip() == 'Girl' else 'M'] += int(row['C'])
    for file, sex in ((d / 'bc/bc-popular-girls-names.csv', 'F'), (d / 'bc/bc-popular-boys-names.csv', 'M')):
        for row in csv.DictReader(io.StringIO(file.read_text('utf-8-sig'))):
            for year, count in row.items():
                if year.isdigit() and count and count.strip().isdigit() and (era := era_of(int(year))):
                    counts[era][nice(row['NAME'])][sex] += int(count)
    return top_by_era(counts, PER_SEX), []


def england_wales(d):
    counts = tally()
    for sheet, sex in ((3, 'F'), (4, 'M')):  # Table_1 girls, Table_2 boys
        header = None
        for row in xlsx_rows(d / 'ons/babynames1996to2025.xlsx', sheet):
            if row.get('A') == 'Name':
                header = {col: int(text[:4]) for col, text in row.items() if text.endswith('Count')}
            elif header and row.get('A'):
                for col, year in header.items():
                    if (era := era_of(year)) and row.get(col, '').isdigit():
                        counts[era][row['A'].strip()][sex] += int(row[col])
    return top_by_era(counts, PER_SEX), []


def poland(d):
    def ranked(file):
        rows = list(csv.reader(io.StringIO((d / 'poland' / file).read_text('utf-8-sig'))))[1:]
        return [(nice(name), int(re.sub(r'\D', '', count))) for name, count, *_ in rows if name.strip()]
    counts = {'modern': defaultdict(lambda: {'F': 0, 'M': 0})}
    for file, sex in (('imiona_zenskie_pesel_2020-01-21.csv', 'F'), ('imiona_meskie_pesel_2020-01-21.csv', 'M')):
        for name, count in ranked(file):
            counts['modern'][name][sex] += count
    men, women = ranked('nazwiska_meskie_pesel_2019-04-15.csv'), ranked('nazwiska_zenskie_pesel_2019-04-15.csv')
    women_names = {n for n, _ in women}
    surnames = []
    # Pair each masculine surname with its feminine form (-ski/-ska, -cki/-cka, -dzki/-dzka); others are one form.
    for name, _ in men:
        if len(surnames) >= SURNAMES:
            break
        feminine = re.sub(r'(sk|ck|dzk)i$', r'\1a', name)
        if feminine != name and feminine in women_names:
            surnames += [(name, 'masculine'), (feminine, 'feminine')]
        elif name in women_names:
            surnames.append((name, None))
    return top_by_era(counts, PER_SEX), surnames[:SURNAMES]


def argentina(d, accents):
    modern = defaultdict(lambda: {'F': 0, 'M': 0})
    for row in csv.DictReader(io.StringIO((d / 'argentina/renaper_nombres_frecuentes_2012_2024.csv').read_text('utf-8-sig'))):
        if row['sexo'] in 'FM':
            modern[nice(row['nombre'])][row['sexo']] += int(row['cantidad'])
    sex_of = {bare(name): ('F' if c['F'] >= 9 * c['M'] else 'M' if c['M'] >= 9 * c['F'] else None) for name, c in modern.items()}
    early = defaultdict(lambda: {'F': 0, 'M': 0})
    archive = zipfile.ZipFile(d / 'argentina/historico-nombres.zip')
    for row in csv.DictReader(io.TextIOWrapper(archive.open('historico-nombres.csv'), 'utf-8', errors='replace')):
        if row['anio'].isdigit() and era_of(int(row['anio'])) == 'early-20th-century' and (sex := sex_of.get(bare(row['nombre'].strip()))):
            early[nice(row['nombre'])][sex] += int(row['cantidad'])
    records = top_by_era({'modern': modern, 'early-20th-century': early}, PER_SEX)
    return [{**r, 'name': accents.get(bare(r['name']), r['name'])} for r in records], []


def brazil(d, accents):
    decades = json.loads((d / 'brazil/censo2010-decadas-by-name.json').read_text('utf-8'))['names']
    counts = tally()
    for sex, names in decades.items():
        for name, periods in names.items():
            for period, count in periods.items():
                era = 'early-20th-century' if period == '1930[' else 'modern' if period == '[2000,2010[' else None
                if era:
                    counts[era][accents.get(bare(name), nice(name))][sex] += count
    surnames = json.loads((d / 'brazil/censo2022-sobrenomes.json').read_text('utf-8'))['items'][:SURNAMES]
    return top_by_era(counts, PER_SEX), [(accents.get(bare(r['nome']), nice(r['nome'])), None) for r in surnames]


def maori(d):
    data = json.loads((d / 'nz/smartstart-maori-top10-web-2016-2025.json').read_text('utf-8'))['data']
    seen = {}
    for key, sex in (('girls', 'feminine'), ('boys', 'masculine')):
        for year, rows in data[key].items():
            if year >= '2022':
                for row in rows:
                    name = row['name'].replace('*', '').split('/')[0].strip()
                    seen[name] = sex if seen.get(name, sex) == sex else 'unisex-neutral'
    return [{'name': n, 'gender': g, 'eras': ['modern']} for n, g in seen.items()], []


REGISTERS = {  # origin: (label, reader, needs accents, first-name sources, surname sources)
    'canada': ('Canada usage', canada, False, ['alberta-baby-names', 'bc-baby-names'], []),
    'england-wales': ('England and Wales usage', england_wales, False, ['ons-baby-names'], []),
    'poland': ('Poland usage', poland, False, ['pesel-first-names'], ['pesel-surnames']),
    'argentina': ('Argentina usage', argentina, True, ['renaper-nombres', 'argentina-historico-nombres'], []),
    'brazil': ('Brazil usage', brazil, True, ['ibge-nomes'], ['ibge-nomes']),
    'maori': ('Māori', maori, False, ['dia-maori-names'], []),
}
BASIS = {'maori': 'language'}


# ---------- Wikidata ----------
# One query per class keeps each one under the endpoint's time limit (German alone times out otherwise);
# the deity check runs afterwards on just the items found.
QUERY = '''SELECT ?item ?label ?native ?links WHERE {
  ?item wdt:P31 wd:%s; wdt:P407 wd:%s; wikibase:sitelinks ?links; rdfs:label ?label FILTER(LANG(?label) = "en")
  OPTIONAL { ?item wdt:P1705 ?native }
} ORDER BY DESC(?links) LIMIT 600'''
EXCLUDE = '''SELECT DISTINCT ?item WHERE {
  VALUES ?item { %s }
  { ?item wdt:P31 wd:Q5 } UNION { ?item wdt:P138 ?d . ?d wdt:P31/wdt:P279* wd:Q178885 }
}'''
CLASSES = {'feminine': 'Q11879590', 'masculine': 'Q12308941', 'unisex-neutral': 'Q3409032', 'family': 'Q101352'}
CACHE = None  # set from main: a folder of raw query results, so a re-run doesn't hit the endpoint again


def sparql(query):
    key = CACHE / (__import__('hashlib').sha1(query.encode()).hexdigest() + '.json') if CACHE else None
    if key and key.exists():
        return json.loads(key.read_text('utf-8'))
    rows = json.loads(fetch(WIKIDATA + '?' + urllib.parse.urlencode({'query': query, 'format': 'json'})))['results']['bindings']
    if key:
        key.write_text(json.dumps(rows), 'utf-8')
    time.sleep(1)
    return rows


def is_latin(text):
    return all(ord(ch) < 0x250 or 0x1E00 <= ord(ch) <= 0x1EFF or unicodedata.category(ch) == 'Mn' for ch in text)


def wikidata_names(lang_id):
    rows = [{**row, 'kind': {'value': kind}} for kind, cls in CLASSES.items() for row in sparql(QUERY % (cls, lang_id))]
    rows.sort(key=lambda row: -int(row['links']['value']))
    qids = sorted({row['item']['value'].rsplit('/', 1)[1] for row in rows})
    skip = {'Q909'}  # Jorge Luis Borges, filed with a language of name
    for i in range(0, len(qids), 300):
        skip |= {r['item']['value'].rsplit('/', 1)[1] for r in sparql(EXCLUDE % ' '.join('wd:' + q for q in qids[i:i + 300]))}
    seen, done, out = set(), set(), []
    for row in rows:
        label, kind = row['label']['value'], row['kind']['value']
        native = row.get('native', {}).get('value')
        if native and is_latin(native):  # a Latin-script native form (Eiríkr, Adébáyọ̀) is the better display
            label, native = native, None
        qid = row['item']['value'].rsplit('/', 1)[1]
        if qid in skip or (label, kind) in seen or qid in done or not label[:1].isalpha() or re.search(r'[(\d]', label):
            continue
        seen.add((label, kind)); done.add(qid)
        out.append({'name': label, 'kind': kind, 'qid': qid, 'native': native if native and native != label else None})
    return out


# ---------- output ----------
def pack(origin, label, basis, sources, suffix, rows):
    return {'origin': origin, 'label': label, 'basis': basis, 'sources': sources, 'suffix': suffix, 'names': rows}


def row(name, part, gender, eras, native=None, qid=None):
    r = [name, part[0], GENDER[gender], eras]
    return r + [native or '', qid] if qid else r + [native] if native else r


def main(ssa, registers=None):
    global CACHE
    if registers:
        CACHE = Path(registers) / 'wikidata-cache'
        CACHE.mkdir(exist_ok=True)
    packs, origins, summary = [], {}, []
    firsts, years = ssa_names(fetch(ssa))
    lasts = census_names(fetch(CENSUS_URL))
    packs.append(pack('us', 'United States usage', 'regional-usage', ['ssa-national'], 'ssa', [row(r['name'], 'first', r['gender'], r['eras']) for r in firsts]))
    packs.append(pack('us', 'United States usage', 'regional-usage', ['census-2010'], 'census', [row(n, 'last', None, ['modern']) for n in lasts]))
    france = insee_names(fetch(INSEE_URL))
    packs.append(pack('france', 'France usage', 'regional-usage', ['insee-france-national'], 'insee', [row(r['name'], 'first', r['gender'], r['eras']) for r in france]))
    summary += [f'US {len(firsts)}+{len(lasts)} ({years})', f'France {len(france)}']

    wiki, dropped = {}, []
    for origin, (lang_id, origin_label, era) in LANGS.items():
        found = wikidata_names(lang_id)
        given = [r for r in found if r['kind'] != 'family'][:PER_LANG]
        family = [r for r in found if r['kind'] == 'family'][:PER_LANG]
        if len(given) + len(family) < MIN_LANG and origin not in ALWAYS:
            dropped.append(f'{origin_label} ({len(given) + len(family)})')
            continue
        wiki[origin] = found
        label = CURATED_LABELS.get(origin, origin_label)
        rows = [row(r['name'], 'last' if r['kind'] == 'family' else 'first', None if r['kind'] == 'family' else r['kind'], [era], r['native'], r['qid']) for r in given + family]
        packs.append(pack(origin, label, 'language', ['wikidata'], None, rows))
        origins[origin] = [label, 'language']
        summary.append(f'{origin_label} {len(given)}+{len(family)}')

    if registers:
        d = Path(registers)
        accents = {}
        for lang in ('spanish', 'portuguese', 'brazilian-portuguese'):
            for r in wiki.get(lang, []):
                accents.setdefault(bare(r['name']), set()).add(r['name'])
        accents = {k: next(iter(v)) for k, v in accents.items() if len(v) == 1 and next(iter(v)).lower() != k}  # one accented form only
        for origin, (label, reader, needs_accents, first_sources, last_sources) in REGISTERS.items():
            given, surnames = reader(d, accents) if needs_accents else reader(d)
            basis = BASIS.get(origin, 'regional-usage')
            packs.append(pack(origin, label, basis, first_sources, 'reg', [row(r['name'], 'first', r['gender'], r['eras']) for r in given]))
            if surnames:
                packs.append(pack(origin, label, basis, last_sources, 'reg', [row(n, 'last', g, ['modern']) for n, g in surnames]))
            origins[origin] = [label, basis]
            summary.append(f'{label} {len(given)}+{len(surnames)}')

    OUT.write_text(json.dumps({'snapshot': date.today().isoformat(), 'ssaYears': years, 'origins': origins, 'packs': packs}, ensure_ascii=False, separators=(',', ':')) + '\n', 'utf-8')
    print(', '.join(summary))
    print('Dropped under the threshold: ' + (', '.join(dropped) or 'none'))
    print(f'-> {OUT} ({OUT.stat().st_size:,} bytes)')


if __name__ == '__main__':
    main(*sys.argv[1:])
