"""Schema checks and validation for intersection grid artifacts.

The shared checks from ``puzzle_schema`` are bound to ``_require`` with
``partial`` at import time, so patching ``_require`` does not reach them.
"""

from __future__ import annotations

import re
from datetime import date
from functools import partial
from pathlib import Path
from typing import Any

from .puzzle_schema import (
    require_bilingual_text,
    require_hash,
    require_qid,
    validate_evidence,
)
from .quiz_schema import write_json_atomic

GRID_SCHEMA_VERSION = "kpop-intersection-grid-v1"
GRID_CATEGORIES = frozenset({"formed_on", "record_label", "has_member"})

GRID_ROOT_FIELDS = frozenset(
    {
        "schema_version",
        "grid_id",
        "dataset_version",
        "reference_date",
        "dimensions",
        "row_criteria",
        "col_criteria",
        "cells",
        "candidate_pool",
    }
)

CRITERION_FIELDS = frozenset({"id", "category", "label"})
DIMENSIONS_FIELDS = frozenset({"rows", "cols"})
CELL_FIELDS = frozenset({"row_index", "col_index", "valid_entity_ids", "evidence"})
CANDIDATE_FIELDS = frozenset({"id", "canonical_name", "names"})
CANDIDATE_OPTIONAL_FIELDS = frozenset({"aliases", "matched_criterion_ids"})

_DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")

def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(f"Invalid grid schema: {message}")

_require_hash = partial(require_hash, _require)
_require_qid = partial(require_qid, _require)
_require_bilingual_text = partial(require_bilingual_text, _require)
_validate_evidence = partial(validate_evidence, _require)

def _require_date(value: Any, field_name: str) -> None:
    _require(
        isinstance(value, str) and bool(_DATE_PATTERN.match(value)),
        f"{field_name} must be a valid ISO date YYYY-MM-DD",
    )
    try:
        date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(
            f"Invalid grid schema: {field_name} is not a calendar date"
        ) from exc

def _validate_criterion(criterion: Any, context: str) -> None:
    _require(isinstance(criterion, dict), f"{context} must be an object")
    _require(
        set(criterion.keys()) == CRITERION_FIELDS,
        f"{context} contains unexpected or missing fields",
    )
    _require(
        isinstance(criterion["id"], str) and len(criterion["id"]) > 0,
        f"{context}.id must be a non-empty string",
    )
    _require(
        criterion["category"] in GRID_CATEGORIES,
        f"{context}.category must be one of {sorted(GRID_CATEGORIES)}",
    )
    _require_bilingual_text(criterion["label"], f"{context}.label")

def _validate_candidate(candidate: Any, context: str) -> None:
    _require(isinstance(candidate, dict), f"{context} must be an object")
    keys = set(candidate.keys())
    _require(
        CANDIDATE_FIELDS <= keys <= CANDIDATE_FIELDS | CANDIDATE_OPTIONAL_FIELDS,
        f"{context} contains unexpected or missing fields",
    )
    _require_qid(candidate["id"], f"{context}.id")
    _require(
        isinstance(candidate["canonical_name"], str)
        and len(candidate["canonical_name"]) > 0,
        f"{context}.canonical_name must be a non-empty string",
    )
    _require_bilingual_text(candidate["names"], f"{context}.names")
    if "aliases" in candidate:
        aliases = candidate["aliases"]
        _require(
            isinstance(aliases, list)
            and all(isinstance(name, str) and name.strip() for name in aliases),
            f"{context}.aliases must be a list of non-empty strings",
        )
        _require(
            len(set(aliases)) == len(aliases),
            f"{context}.aliases must not repeat a name",
        )
    if "matched_criterion_ids" in candidate:
        matched = candidate["matched_criterion_ids"]
        _require(
            isinstance(matched, list)
            and all(isinstance(item, str) and len(item) > 0 for item in matched),
            f"{context}.matched_criterion_ids must be a list of non-empty strings",
        )
        _require(
            len(set(matched)) == len(matched),
            f"{context}.matched_criterion_ids must not repeat an id",
        )

def _validate_root_fields(payload: dict[str, Any]) -> None:
    _require(isinstance(payload, dict), "root payload must be an object")
    _require(
        set(payload.keys()) == GRID_ROOT_FIELDS,
        f"root payload has missing or extra fields: {sorted(set(payload.keys()) ^ GRID_ROOT_FIELDS)}",
    )
    _require(
        payload["schema_version"] == GRID_SCHEMA_VERSION, "schema_version must match"
    )
    _require_hash(payload["grid_id"], "grid_id")
    _require_hash(payload["dataset_version"], "dataset_version")
    _require_date(payload["reference_date"], "reference_date")

def _validate_dimensions(dimensions: Any) -> None:
    _require(isinstance(dimensions, dict), "dimensions must be an object")
    _require(
        set(dimensions.keys()) == DIMENSIONS_FIELDS,
        "dimensions fields must be rows and cols",
    )
    _require(
        type(dimensions["rows"]) is int and dimensions["rows"] == 3,
        "dimensions.rows must be 3",
    )
    _require(
        type(dimensions["cols"]) is int and dimensions["cols"] == 3,
        "dimensions.cols must be 3",
    )

def _validate_axis_criteria(
    criteria: Any, context: str, singular_name: str
) -> set[str]:
    _require(isinstance(criteria, list), f"{context} must be a list")
    _require(len(criteria) == 3, f"{context} must have exactly 3 items")
    ids: set[str] = set()
    categories: set[str] = set()
    for idx, crit in enumerate(criteria):
        _validate_criterion(crit, f"{context}[{idx}]")
        _require(
            crit["id"] not in ids,
            f"duplicate {singular_name} id: {crit['id']}",
        )
        ids.add(crit["id"])
        categories.add(crit["category"])
    return categories

def _validate_candidate_pool(candidate_pool: Any) -> set[str]:
    _require(isinstance(candidate_pool, list), "candidate_pool must be a list")
    _require(len(candidate_pool) >= 1, "candidate_pool must not be empty")
    candidate_qids: set[str] = set()
    for idx, cand in enumerate(candidate_pool):
        _validate_candidate(cand, f"candidate_pool[{idx}]")
        _require(
            cand["id"] not in candidate_qids, f"duplicate candidate id: {cand['id']}"
        )
        candidate_qids.add(cand["id"])
    return candidate_qids

def _validate_cells(cells: Any, candidate_qids: set[str]) -> None:
    _require(isinstance(cells, list), "cells must be a list")
    _require(len(cells) == 9, "cells must contain exactly 9 cells")
    seen_coords: set[tuple[int, int]] = set()

    for idx, cell in enumerate(cells):
        _require(isinstance(cell, dict), f"cells[{idx}] must be an object")
        _require(
            set(cell.keys()) == CELL_FIELDS,
            f"cells[{idx}] has missing or extra fields",
        )
        r_idx = cell["row_index"]
        c_idx = cell["col_index"]
        _require(
            type(r_idx) is int and 0 <= r_idx <= 2,
            f"cells[{idx}].row_index must be 0, 1, or 2",
        )
        _require(
            type(c_idx) is int and 0 <= c_idx <= 2,
            f"cells[{idx}].col_index must be 0, 1, or 2",
        )
        coord = (r_idx, c_idx)
        _require(coord not in seen_coords, f"duplicate cell coordinate: {coord}")
        seen_coords.add(coord)

        valid_entities = cell["valid_entity_ids"]
        _require(
            isinstance(valid_entities, list),
            f"cells[{idx}].valid_entity_ids must be a list",
        )
        _require(
            len(valid_entities) >= 1, f"cells[{idx}].valid_entity_ids must not be empty"
        )
        _require(
            len(valid_entities) == len(set(valid_entities)),
            f"cells[{idx}].valid_entity_ids contains duplicates",
        )
        for entity_idx, qid in enumerate(valid_entities):
            _require_qid(qid, f"cells[{idx}].valid_entity_ids[{entity_idx}]")
            _require(
                qid in candidate_qids,
                f"cells[{idx}].valid_entity_ids[{entity_idx}] ({qid}) not found in candidate_pool",
            )

        evidence_list = cell["evidence"]
        _require(
            isinstance(evidence_list, list), f"cells[{idx}].evidence must be a list"
        )
        _require(len(evidence_list) >= 1, f"cells[{idx}].evidence must not be empty")
        for ev_idx, ev in enumerate(evidence_list):
            _validate_evidence(ev, f"cells[{idx}].evidence[{ev_idx}]")

    expected_coords = {(r, c) for r in range(3) for c in range(3)}
    _require(
        seen_coords == expected_coords, "cells must cover all 9 positions (0..2, 0..2)"
    )

def validate_intersection_grid(payload: dict[str, Any]) -> None:
    """Validate that payload conforms to intersection-grid-v1 specification.

    Raises ValueError when the payload is invalid.
    """
    _validate_root_fields(payload)
    _validate_dimensions(payload.get("dimensions"))

    row_categories = _validate_axis_criteria(
        payload.get("row_criteria"), "row_criteria", "row criterion"
    )
    col_categories = _validate_axis_criteria(
        payload.get("col_criteria"), "col_criteria", "col criterion"
    )

    shared_categories = row_categories & col_categories
    _require(
        not shared_categories,
        f"row_criteria and col_criteria must not share categories: {sorted(shared_categories)}",
    )

    candidate_qids = _validate_candidate_pool(payload.get("candidate_pool"))
    _validate_cells(payload.get("cells"), candidate_qids)
    _validate_matched_criterion_ids(payload)

def _validate_matched_criterion_ids(payload: dict[str, Any]) -> None:
    board_ids = {criterion["id"] for criterion in payload["row_criteria"]} | {
        criterion["id"] for criterion in payload["col_criteria"]
    }
    row_ids = [criterion["id"] for criterion in payload["row_criteria"]]
    col_ids = [criterion["id"] for criterion in payload["col_criteria"]]
    by_id = {candidate["id"]: candidate for candidate in payload["candidate_pool"]}
    any_matched = False
    for idx, candidate in enumerate(payload["candidate_pool"]):
        matched = candidate.get("matched_criterion_ids")
        if matched is None:
            continue
        any_matched = True
        unknown = [item for item in matched if item not in board_ids]
        _require(
            not unknown,
            f"candidate_pool[{idx}].matched_criterion_ids contains ids not on this board: {unknown}",
        )
    if not any_matched:
        return
    for idx, cell in enumerate(payload["cells"]):
        row_id = row_ids[cell["row_index"]]
        col_id = col_ids[cell["col_index"]]
        valid_set = set(cell["valid_entity_ids"])
        for entity_idx, qid in enumerate(cell["valid_entity_ids"]):
            matched = by_id[qid].get("matched_criterion_ids")
            if matched is None:
                continue
            _require(
                row_id in matched and col_id in matched,
                f"cells[{idx}].valid_entity_ids[{entity_idx}] ({qid}) must list "
                f"{row_id!r} and {col_id!r} in matched_criterion_ids",
            )
        for cand_idx, candidate in enumerate(payload["candidate_pool"]):
            matched = candidate.get("matched_criterion_ids")
            if matched is None:
                continue
            if row_id in matched and col_id in matched:
                _require(
                    candidate["id"] in valid_set,
                    f"candidate_pool[{cand_idx}] ({candidate['id']}) lists both "
                    f"{row_id!r} and {col_id!r} so it must appear in cells[{idx}].valid_entity_ids",
                )

def write_intersection_grid_atomic(target_path: Path, payload: dict[str, Any]) -> bytes:
    """Validate and atomically write an intersection grid JSON file."""
    return write_json_atomic(target_path, payload, validate_intersection_grid)
