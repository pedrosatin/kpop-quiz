"""Command-line interface for deterministic intersection grid generation."""

from __future__ import annotations

import argparse
import sqlite3
from datetime import date
from pathlib import Path

from .grid_generator import generate_intersection_grid
from .grid_schema import write_intersection_grid_atomic
from .quiz_utils import PuzzleCliSpec, run_puzzle_cli


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Generate deterministic K-pop intersection grid JSON"
    )
    parser.add_argument(
        "--database",
        type=Path,
        required=True,
        help="Path to SQLite database",
    )
    parser.add_argument(
        "--output",
        type=Path,
        help="Output JSON file path (stdout if omitted)",
    )
    parser.add_argument(
        "--seed",
        type=str,
        help="Random seed for deterministic grid selection",
    )
    parser.add_argument(
        "--date",
        type=date.fromisoformat,
        help="Calendar date YYYY-MM-DD for daily grid puzzle",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    return run_puzzle_cli(
        PuzzleCliSpec(
            parser=build_parser(),
            game_slug="grid",
            game_label="Intersection grid",
            failure_label="Grid",
            id_key="grid_id",
            generate=generate_intersection_grid,
            write_atomic=write_intersection_grid_atomic,
            connect=sqlite3.connect,
        ),
        argv,
    )


if __name__ == "__main__":
    raise SystemExit(main())
