"""Comment categories of our own.

Replaces the file of the same path in the server image. Upstream's version is a stub
that knows no categories: the Powerpack addon is what normally provides them. This one
reads them from comment_categories.json (see custom/ayon-backend/README.md).

Every category is open to every user of the project. Guests get none, which is what
upstream gives them without Powerpack.
"""

import json
import re
from pathlib import Path
from typing import Any

from ayon_server.entities import ProjectEntity, UserEntity
from ayon_server.helpers.entity_access import EntityAccessHelper
from ayon_server.logging import logger

# the folder custom/ayon-backend, as docker-compose.yml mounts it
CATEGORIES_FILE = Path("/custom/ayon-backend/comment_categories.json")
DEFAULT_COLOR = "#999999"

_HEX_COLOR = re.compile(r"#[0-9a-fA-F]{6}")

# what the file held the last time it was read, and the file's stamp at that time
_cache: tuple[Any, list[dict[str, str]]] = ("not read yet", [])


def _parse(data: Any) -> list[dict[str, str]]:
    if not isinstance(data, list):
        raise ValueError("expected a list of categories")

    categories: list[dict[str, str]] = []
    names: set[str] = set()
    for item in data:
        name = str(item.get("name") or "").strip() if isinstance(item, dict) else ""
        if not name or name in names:
            logger.warning(f"Comment categories: ignored {item!r} (no name, or a repeated one)")
            continue
        color = item.get("color")
        if not isinstance(color, str) or not _HEX_COLOR.fullmatch(color):
            color = DEFAULT_COLOR
        names.add(name)
        categories.append({"name": name, "color": color})
    return categories


def _load_categories() -> list[dict[str, str]]:
    """The categories of the file. It is read again when it changes, without a restart.

    A file that is missing or broken gives no categories, which is how the server
    behaves without this module.
    """
    global _cache

    try:
        stat = CATEGORIES_FILE.stat()
        stamp = (stat.st_mtime_ns, stat.st_size)
    except OSError:
        stamp = None

    if stamp == _cache[0]:
        return _cache[1]

    categories: list[dict[str, str]] = []
    try:
        categories = _parse(json.loads(CATEGORIES_FILE.read_text(encoding="utf-8")))
    except (OSError, ValueError) as e:
        logger.warning(f"Comment categories: cannot use {CATEGORIES_FILE}: {e}")

    _cache = (stamp, categories)
    return categories


class ActivityCategories:
    @classmethod
    async def get_activity_categories(cls, project_name: str) -> list[dict[str, Any]]:
        """All categories: `name` and `color`. The same for every project."""
        _ = project_name
        # copies: callers add to what they get
        return [dict(category) for category in _load_categories()]

    @classmethod
    async def get_accessible_categories(
        cls,
        user: UserEntity,
        *,
        project_name: str | None = None,
        level: int = EntityAccessHelper.READ,
        project: ProjectEntity | None = None,
    ) -> list[str]:
        """The names of the categories the user may read, or post in (`level`).

        The server hides a comment from a user who is not a manager when its
        category is not in this list.
        """
        _ = project_name, level, project
        if user.is_guest:
            return []
        return [category["name"] for category in _load_categories()]
