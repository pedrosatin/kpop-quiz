"""Command-line interface for deterministic connections puzzle generation."""

from __future__ import annotations

import argparse
import sqlite3
from datetime import date
from pathlib import Path

from .connections_generator import generate_connections_puzzle
from .connections_schema import write_connections_puzzle_atomic
from .quiz_utils import PuzzleCliSpec, run_puzzle_cli


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Generate deterministic K-pop connections puzzle JSON"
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
        help="Random seed for deterministic puzzle selection",
    )
    parser.add_argument(
        "--date",
        type=date.fromisoformat,
        help="Calendar date YYYY-MM-DD for daily connections puzzle",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    return run_puzzle_cli(
        PuzzleCliSpec(
            parser=build_parser(),
            game_slug="connections",
            game_label="Connections puzzle",
            failure_label="Connections puzzle",
            id_key="puzzle_id",
            generate=generate_connections_puzzle,
            write_atomic=write_connections_puzzle_atomic,
            connect=sqlite3.connect,
        ),
        argv,
    )


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
