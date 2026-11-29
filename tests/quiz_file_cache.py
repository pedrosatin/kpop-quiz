from __future__ import annotations

import ast
import hashlib
import json
import os
import sys
import tempfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager, suppress
from functools import lru_cache
from pathlib import Path

try:
    import fcntl
except ImportError:
    fcntl = None

CACHE_DIR_ENV = "KPOP_TEST_QUIZ_CACHE"
GENERATIONS_LOG = "generations.log"
PACKAGE = "kpop_scraping"
PACKAGE_DIR = Path(__file__).resolve().parent.parent / PACKAGE
RUNNER_MODULE = "daily_puzzles_runner"
GENERATOR_FUNCTION = "_generate_quiz"


def shared_directory() -> Path | None:
    value = os.environ.get(CACHE_DIR_ENV)
    if not value:
        return None
    directory = Path(value)
    directory.mkdir(parents=True, exist_ok=True)
    return directory


def _module_path(package_dir: Path, module: str) -> Path | None:
    candidate = package_dir / f"{module}.py"
    return candidate if candidate.is_file() else None


def _import_bindings(tree: ast.Module) -> dict[str, list[tuple[str | None, str]]]:
    prefix = f"{PACKAGE}."
    bindings: dict[str, list[tuple[str | None, str]]] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            if node.level == 1:
                source = node.module
                is_package = True
            elif node.level == 0 and node.module == PACKAGE:
                source = None
                is_package = True
            elif node.level == 0 and node.module and node.module.startswith(prefix):
                source = node.module.removeprefix(prefix)
                is_package = True
            else:
                source = None
                is_package = False
            for alias in node.names:
                local = alias.asname or alias.name
                module = (source or alias.name) if is_package else None
                bindings.setdefault(local, []).append((module, f"from:{node.level}:{node.module}:{alias.name}->{local}"))
        elif isinstance(node, ast.Import):
            for alias in node.names:
                local = alias.asname or alias.name
                module = alias.name.removeprefix(prefix) if alias.name.startswith(prefix) else None
                bindings.setdefault(local, []).append((module, f"import:{alias.name}->{local}"))
    bindings.pop("*", None)
    return bindings


def _module_closure(package_dir: Path, roots: set[str]) -> dict[str, bytes]:
    sources: dict[str, bytes] = {}
    pending = sorted(roots)
    while pending:
        module = pending.pop()
        path = _module_path(package_dir, module)
        if module in sources or path is None:
            continue
        sources[module] = path.read_bytes()
        tree = ast.parse(sources[module])
        imported = {
            target
            for entries in _import_bindings(tree).values()
            for target, _ in entries
            if target is not None
        }
        pending.extend(imported - sources.keys())
    return sources


def _runner_parts(package_dir: Path) -> tuple[list[str], set[str]]:
    path = package_dir / f"{RUNNER_MODULE}.py"
    text = path.read_text(encoding="utf-8")
    tree = ast.parse(text)
    imports = _import_bindings(tree)
    definitions: dict[str, ast.stmt] = {}
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            definitions[node.name] = node
        elif isinstance(node, (ast.Assign, ast.AnnAssign)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            for target in targets:
                for name in ast.walk(target):
                    if isinstance(name, ast.Name):
                        definitions[name.id] = node
    if GENERATOR_FUNCTION not in definitions:
        raise LookupError(f"{RUNNER_MODULE}.{GENERATOR_FUNCTION} not found")
    seen: set[str] = set()
    segments: list[str] = []
    modules: set[str] = set()
    pending = [GENERATOR_FUNCTION]
    while pending:
        name = pending.pop()
        if name in seen:
            continue
        seen.add(name)
        if name in imports:
            for module, binding in imports[name]:
                segments.append(binding)
                if module is not None:
                    modules.add(module)
        elif name in definitions:
            node = definitions[name]
            segments.append(ast.get_source_segment(text, node) or "")
            pending.extend(n.id for n in ast.walk(node) if isinstance(n, ast.Name))
    return sorted(set(segments)), modules


def generator_modules(package_dir: Path = PACKAGE_DIR) -> list[str]:
    _, roots = _runner_parts(package_dir)
    return sorted(_module_closure(package_dir, roots))


def _generator_digest(package_dir: Path) -> str:
    segments, roots = _runner_parts(package_dir)
    digest = hashlib.sha256()
    for segment in segments:
        digest.update(b"runner\0" + segment.encode("utf-8") + b"\0")
    for module, source in sorted(_module_closure(package_dir, roots).items()):
        digest.update(module.encode("utf-8") + b"\0" + hashlib.sha256(source).digest())
    return digest.hexdigest()


@lru_cache(maxsize=None)
def _installed_generator_digest() -> str:
    return _generator_digest(PACKAGE_DIR)


def generator_digest(package_dir: Path | None = None) -> str:
    if package_dir is None:
        return _installed_generator_digest()
    return _generator_digest(package_dir)


def quiz_key(
    database: bytes,
    iso_date: str,
    base_seed: str,
    timer_seconds: int | None,
    related_clues: bool,
    *,
    generator: str | None = None,
) -> str:
    parts = {
        "database": hashlib.sha256(database).hexdigest(),
        "arguments": [iso_date, base_seed, timer_seconds, related_clues],
        "generator": generator if generator is not None else generator_digest(),
        "python": list(sys.version_info[:2]),
    }
    return hashlib.sha256(json.dumps(parts, sort_keys=True).encode("utf-8")).hexdigest()


@contextmanager
def _exclusive(path: Path) -> Iterator[None]:
    with open(path, "a+b") as handle:
        if fcntl is not None:
            fcntl.flock(handle, fcntl.LOCK_EX)
        try:
            yield
        finally:
            if fcntl is not None:
                fcntl.flock(handle, fcntl.LOCK_UN)


def _write_atomic(path: Path, data: bytes) -> None:
    descriptor, temporary = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(descriptor, "wb") as handle:
            handle.write(data)
        os.replace(temporary, path)
    except BaseException:
        with suppress(FileNotFoundError):
            os.unlink(temporary)
        raise


def load_or_generate(directory: Path, key: str, generate: Callable[[], bytes]) -> bytes:
    path = directory / f"{key}.pickle"
    with suppress(FileNotFoundError):
        return path.read_bytes()
    with _exclusive(directory / f"{key}.lock"):
        with suppress(FileNotFoundError):
            return path.read_bytes()
        data = generate()
        _write_atomic(path, data)
        with open(directory / GENERATIONS_LOG, "a", encoding="utf-8") as log:
            log.write(f"{key} {os.getpid()}\n")
        return data


def generations(directory: Path) -> list[str]:
    try:
        lines = (directory / GENERATIONS_LOG).read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return []
    return [line.split()[0] for line in lines if line.strip()]
