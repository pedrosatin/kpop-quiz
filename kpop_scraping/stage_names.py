"""Stage name of a person, proved by the lead of their own Wikipedia page (ADR 028, B6.2).

A person is shown by the stage name only when the intro extract of their own
English Wikipedia page, in the revision the collection kept, presents it as
the name the person is known by now ("known professionally as X", "better
known by her stage name X", "known mononymously as X") and the same spelling
is one of the person's names in the Wikidata revision (label, alias or
``P742``) or the title of that page. When the same parenthesis declares a
stylization of those letters ("Choa (stylized as ChoA)"), the stylized
spelling is the one shown; "also stylized as" only confirms the name. Each
part of that parenthesis, split at ";" and ",", must be a transcription in
hangul, kana, hanzi or Thai script (optionally labelled "Korean:"), a
"Korean pronunciation: [...]", the same letters in quotes or a stylization
of the same letters: anything else, such as an alternative ("or Jichu",
"also Jichu"), a date ("until 2016", "2016–2020") or a former name, refuses
the name. Everything else keeps the canonical name:
"also known as", "formerly known as", a name followed by "or"/"and" another
one, a name qualified by a place ("in South Korea"), a romanization of the
civil name and a name another published person or group already uses.

Only the games that opt in call :func:`with_stage_names`; the canonical name,
the aliases and every other game stay as they were.
"""

from __future__ import annotations

import re
import sqlite3
import unicodedata
from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace

from .entities import PSEUDONYM_ALIAS_TYPE
from .quiz_models import Entity, Evidence
from .revision_time import stored_revision_timestamp

STAGE_NAME_FACT_PREFIX = "stage_name"
MAX_LEAD_LENGTH = 600

_TRIGGER = re.compile(
    r"""(?:better\s+|best\s+|commonly\s+)?
    (?:
        known\s+(?:professionally|mononymously)\s+as
      | (?:professionally|mononymously)\s+known\s+as
      | known\s+as
      | (?:professionally\s+)?(?:known\s+)?(?:professionally\s+)?by\s+(?:his|her|their|the)\s+
        (?:stage\s+name|mononym)
    )\s+""",
    re.IGNORECASE | re.VERBOSE,
)
_REFUSED_BEFORE = re.compile(
    r"\b(?:also|formerly|previously|originally|once|later|simply|often|sometimes|"
    r"occasionally|and|or)\s*$",
    re.IGNORECASE,
)
_MAIN_VERB = re.compile(r"\s(?:is|was|are|were)\s")
_NAME_CHAR = re.compile(r"[\w\-'’]")
_PARENTHESIS = re.compile(r"\s*\((?P<inside>[^()]*)\)")
_SCRIPT = (
    "\u1100-\u11ff\u3130-\u318f\uac00-\ud7af"
    "\u3040-\u30ff\u31f0-\u31ff\uff66-\uff9f"
    "\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff"
    "\u0e00-\u0e7f"
)
_LANGUAGE = r"(?:Korean|Japanese|Chinese|Mandarin|Cantonese|Thai|Hangul|Hanja|Kanji|Katakana|Hiragana)"
_PARENTHESIS_PART = re.compile(r"(?:\[[^\[\]]*\]|[^;,\[\]])+")
_TRANSCRIPTION = re.compile(
    rf"(?:{_LANGUAGE}\s*:\s*)?[{_SCRIPT}](?:[\s·・]*[{_SCRIPT}])*", re.IGNORECASE
)
_PRONUNCIATION = re.compile(rf"{_LANGUAGE}\s+pronunciation\s*:\s*\[[^\[\]]*\]", re.IGNORECASE)
_QUOTED = re.compile(r"[\"“](?P<name>[^\"“”]+)[\"”]")
_STYLIZED = re.compile(
    r"(?P<also>also\s+)?styli[sz]ed\s+(?:as\s+(?P<name>\S(?:.*\S)?)|(?P<caps>in\s+all\s+caps))",
    re.IGNORECASE,
)
_DISAMBIGUATOR = re.compile(r"\s+\([^)]*\)$")
_SURNAME_VARIANTS = (
    {"lee", "yi", "rhee", "ri", "i"},
    {"park", "pak", "bak"},
    {"kim", "gim"},
    {"choi", "choe"},
    {"jung", "jeong", "chung", "joung"},
    {"jo", "cho"},
    {"kang", "gang"},
    {"yoon", "yun"},
    {"jang", "chang"},
    {"lim", "im", "rim"},
    {"oh", "o"},
    {"seo", "suh"},
    {"shin", "sin"},
    {"kwon", "gwon"},
    {"ahn", "an"},
    {"yoo", "yu", "ryu"},
    {"jeon", "jun", "chun"},
    {"ko", "go", "koh"},
    {"moon", "mun"},
    {"son", "sohn"},
    {"bae", "pae"},
    {"baek", "paek", "baik"},
    {"heo", "huh", "hur"},
    {"noh", "no", "roh"},
    {"kwak", "gwak"},
    {"sung", "seong"},
    {"joo", "ju", "chu"},
    {"woo", "u"},
    {"na", "ra"},
    {"jin", "chin"},
    {"ji", "chi"},
    {"um", "eom"},
    {"byun", "byeon"},
    {"doh", "do", "to"},
    {"ock", "ok"},
    {"gong", "kong"},
)


@dataclass(frozen=True)
class StageName:
    """The accepted name, where the lead writes it and where its spelling is confirmed."""

    name: str
    start: int
    end: int
    confirmed_by: str


def name_key(value: str) -> str:
    """Compare names without case, diacritics, spaces, hyphens or punctuation."""
    decomposed = unicodedata.normalize("NFKD", value)
    stripped = "".join(char for char in decomposed if not unicodedata.combining(char))
    return re.sub(r"[^0-9a-z]", "", stripped.casefold())


def stage_name_from_lead(
    extract: str,
    confirmations: Mapping[str, str],
    current_name: str,
) -> StageName | None:
    """Apply the rule to the start of a person's own Wikipedia extract.

    ``confirmations`` maps each confirmed spelling (Wikidata label, alias,
    ``P742`` and page title) to where it was read. The function returns
    ``None`` when the lead does not prove a stage name, when it proves more
    than one, or when the name is the current one or a romanization of it.
    """
    lead = _lead(extract)
    if lead is None:
        return None
    found: list[StageName] = []
    for match in _TRIGGER.finditer(lead):
        if not _top_level(lead, match.start()) or not _trigger_opens_clause(lead, match.start()):
            continue
        accepted = _name_at(extract, match.end(), len(lead), confirmations)
        if accepted is None:
            return None
        found.append(accepted)
    if len({item.name for item in found}) != 1:
        return None
    accepted = found[0]
    if name_key(accepted.name) == name_key(current_name):
        return None
    if _romanizes(accepted.name, (current_name, _lead_subject(extract))):
        return None
    return accepted


def load_stage_names(connection: sqlite3.Connection) -> dict[str, tuple[str, tuple[Evidence, ...]]]:
    """Stage name and evidence of each person whose own page proves one.

    Reads only the database: the accepted page of ``person_source_pages`` and
    its stored extract, which must belong to the revision kept for the person.
    A database without those tables, such as the publication reserve, proves
    nothing and every person keeps the canonical name. A name that would show
    two different people or a person and a group alike is dropped for all of
    them.
    """
    if not _has_tables(
        connection,
        ("person_source_pages", "source_pages", "source_revisions", "wikidata_entity_snapshots"),
    ) or not _has_column(connection, "entity_aliases", "snapshot_id"):
        return {}
    timestamp_column = (
        "sr.revision_timestamp"
        if _has_column(connection, "source_revisions", "revision_timestamp")
        else "NULL"
    )
    rows = connection.execute(
        f"""
        SELECT e.id, e.wikidata_id, e.canonical_name, sp.external_page_id, sp.title,
               sp.extract, sr.external_revision_id, {timestamp_column} AS revision_timestamp
        FROM person_source_pages p
        JOIN entities e ON e.id = p.person_entity_id
        JOIN source_pages sp ON sp.id = p.source_page_id
        JOIN source_revisions sr ON sr.id = p.source_revision_id AND sr.source_page_id = sp.id
        WHERE p.state = 'accepted' AND p.language = 'en' AND e.entity_type = 'person'
          AND sp.provider = 'wikipedia' AND sp.language = 'en'
          AND sp.wikidata_id = e.wikidata_id AND sp.revision_id = sr.external_revision_id
        ORDER BY e.wikidata_id
        """  # noqa: S608  # timestamp_column is a literal constant
    ).fetchall()
    names = _wikidata_names(connection)
    accepted: dict[str, tuple[str, tuple[Evidence, ...]]] = {}
    for row in rows:
        entity_id, qid = int(row[0]), str(row[1])
        page_id, revision = int(row[3]), int(row[6])
        page_locator = f"wikipedia:en:pageid={page_id}:revid={revision}"
        confirmations: dict[str, str] = {}
        for name, place, wikidata_revision in names.get(entity_id, ()):
            confirmations.setdefault(name, f"wikidata:{qid}:revid={wikidata_revision}#{place}")
        title = _DISAMBIGUATOR.sub("", str(row[4] or "")).strip()
        if title:
            confirmations.setdefault(title, f"{page_locator}#title")
        stage = stage_name_from_lead(str(row[5] or ""), confirmations, str(row[2]))
        if stage is None:
            continue
        timestamp = stored_revision_timestamp(row[7])
        fact_base_id = f"{STAGE_NAME_FACT_PREFIX}:{qid}"
        page_url = f"https://en.wikipedia.org/w/index.php?curid={page_id}&oldid={revision}"
        evidence = [
            Evidence(
                fact_base_id,
                "wikipedia:en",
                f"{page_locator}#extract[{stage.start}:{stage.end}]",
                page_url,
                revision,
                timestamp,
            )
        ]
        wikidata = re.match(r"wikidata:Q\d+:revid=(\d+)#", stage.confirmed_by)
        if wikidata:
            wikidata_revision = int(wikidata.group(1))
            evidence.append(
                Evidence(
                    fact_base_id,
                    "wikidata",
                    stage.confirmed_by,
                    "https://www.wikidata.org/w/index.php?title="
                    f"Special:EntityPage/{qid}&oldid={wikidata_revision}",
                    wikidata_revision,
                )
            )
        accepted[qid] = (stage.name, tuple(evidence))
    return _without_collisions(connection, accepted)


def with_stage_names(
    connection: sqlite3.Connection, entities: Mapping[int, Entity]
) -> dict[int, Entity]:
    """Copy ``entities`` with the proved stage name set on each person that has one."""
    stage_names = load_stage_names(connection)
    return {
        key: (
            replace(entity, display_name=stage_names[entity.wikidata_id][0],
                    display_evidence=stage_names[entity.wikidata_id][1])
            if entity.entity_type == "person" and entity.wikidata_id in stage_names
            else entity
        )
        for key, entity in entities.items()
    }


def _lead(extract: str) -> str | None:
    depth = 0
    limit = min(len(extract), MAX_LEAD_LENGTH)
    for index in range(limit):
        char = extract[index]
        if char in "([":
            depth += 1
        elif char in ")]":
            depth = max(0, depth - 1)
        elif depth == 0 and _MAIN_VERB.match(extract, index):
            return extract[:index]
    return None


def _top_level(text: str, position: int) -> bool:
    depth = 0
    for char in text[:position]:
        if char in "([":
            depth += 1
        elif char in ")]":
            depth = max(0, depth - 1)
    return depth == 0


def _trigger_opens_clause(lead: str, position: int) -> bool:
    before = lead[:position]
    if _REFUSED_BEFORE.search(before):
        return False
    return bool(re.search(r",\s*$", before))


def _name_at(
    extract: str, position: int, lead_end: int, confirmations: Mapping[str, str]
) -> StageName | None:
    candidates = sorted(
        (name for name in confirmations if name and extract.startswith(name, position)),
        key=lambda name: (-len(name), name),
    )
    if not candidates:
        return None
    name = candidates[0]
    end = position + len(name)
    following = extract[end:lead_end]
    if following[:1] and _NAME_CHAR.match(following[0]):
        return None
    if following.startswith(".") and "." in name:
        return None
    accepted = StageName(name, position, end, confirmations[name])
    parenthesis = _PARENTHESIS.match(following)
    if parenthesis:
        inside = end + parenthesis.start("inside")
        styled = _parenthesis_spelling(parenthesis.group("inside"), inside, accepted)
        if styled is None:
            return None
        accepted = styled
        following = following[parenthesis.end():]
    if not (following.strip() == "" or following.lstrip().startswith(",")):
        return None
    if re.match(r"\s*,?\s*(?:or|and)\b", following):
        return None
    return accepted


def _parenthesis_spelling(inside: str, offset: int, stage: StageName) -> StageName | None:
    shown = stage
    for part in _PARENTHESIS_PART.finditer(inside):
        text = part.group().strip()
        if not text:
            continue
        if _TRANSCRIPTION.fullmatch(text) or _PRONUNCIATION.fullmatch(text):
            continue
        quoted = _QUOTED.fullmatch(text)
        if quoted:
            if name_key(quoted.group("name")) != name_key(stage.name):
                return None
            continue
        stylized = _STYLIZED.fullmatch(text)
        if stylized is None:
            return None
        if stylized.group("caps"):
            styled = StageName(stage.name.upper(), stage.start, stage.end, stage.confirmed_by)
        else:
            start = offset + part.start() + (len(part.group()) - len(part.group().lstrip()))
            start += stylized.start("name")
            styled_name = stylized.group("name")
            styled = StageName(styled_name, start, start + len(styled_name), stage.confirmed_by)
        if name_key(styled.name) != name_key(stage.name):
            return None
        if not stylized.group("also") and shown is stage:
            shown = styled
    return shown


def _lead_subject(extract: str) -> str:
    return re.split(r"\s*[(,]", extract, maxsplit=1)[0].strip()


def _surname_group(token: str) -> frozenset[str]:
    key = name_key(token)
    for variants in _SURNAME_VARIANTS:
        if key in variants:
            return frozenset(variants)
    return frozenset({key})


def _romanizes(name: str, civil_names: Iterable[str]) -> bool:
    tokens = [token for token in re.split(r"[\s\-]+", name) if token]
    if len(tokens) < 2:
        return False
    for civil in civil_names:
        civil_tokens = [token for token in re.split(r"[\s\-]+", civil) if token]
        if not civil_tokens:
            continue
        if name_key(name) == name_key(civil):
            return True
        surnames = _surname_group(civil_tokens[0]) | _surname_group(civil_tokens[-1])
        if any(_surname_group(token) & surnames for token in tokens):
            return True
    return False


def _wikidata_names(connection: sqlite3.Connection) -> dict[int, list[tuple[str, str, int]]]:
    rows = connection.execute(
        """
        SELECT a.entity_id, a.name, a.language, a.alias_type, a.source_property,
               ws.external_revision_id
        FROM entity_aliases a
        JOIN wikidata_entity_snapshots ws ON ws.id = a.snapshot_id
        WHERE (a.language IN ('en', 'pt') AND a.alias_type IN ('label', 'alias'))
           OR a.alias_type = ?
        ORDER BY a.entity_id, a.alias_type, a.language, a.name
        """,
        (PSEUDONYM_ALIAS_TYPE,),
    ).fetchall()
    names: dict[int, list[tuple[str, str, int]]] = defaultdict(list)
    for entity_id, name, language, alias_type, source_property, revision in rows:
        if alias_type == PSEUDONYM_ALIAS_TYPE:
            place = f"claims.{source_property or 'P742'}"
        else:
            place = f"{'labels' if alias_type == 'label' else 'aliases'}.{language}"
        names[int(entity_id)].append((str(name).strip(), place, int(revision)))
    return names


def _without_collisions(
    connection: sqlite3.Connection,
    accepted: dict[str, tuple[str, tuple[Evidence, ...]]],
) -> dict[str, tuple[str, tuple[Evidence, ...]]]:
    rows = connection.execute(
        "SELECT wikidata_id, entity_type, canonical_name FROM entities "
        "WHERE entity_type IN ('person', 'group') ORDER BY wikidata_id"
    ).fetchall()
    kept = dict(accepted)
    while True:
        owners: dict[str, set[str]] = defaultdict(set)
        for qid, entity_type, canonical in rows:
            shown = kept[qid][0] if entity_type == "person" and qid in kept else str(canonical)
            owners[name_key(shown)].add(str(qid))
        clashing = {
            qid for qid in kept if len(owners[name_key(kept[qid][0])]) > 1
        }
        if not clashing:
            return kept
        for qid in clashing:
            del kept[qid]


def _has_tables(connection: sqlite3.Connection, tables: Iterable[str]) -> bool:
    present = {
        str(row[0])
        for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")
    }
    return all(table in present for table in tables)


def _has_column(connection: sqlite3.Connection, table: str, column: str) -> bool:
    return any(row[1] == column for row in connection.execute(f"PRAGMA table_info({table})"))
