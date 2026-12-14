"""Lists the comment categories of a project for the current user.

Replaces the file of the same path in the server image. Upstream asks
EntityAccessHelper whether the user may use each category. Without Powerpack that
helper refuses whatever it is asked, so upstream's list is always empty. Ours are open
to every user of the project (see custom/ayon-backend/README.md).

The route and the response are upstream's.
"""

from typing import Any

from ayon_server.activities.activity_categories import ActivityCategories
from ayon_server.api.dependencies import AllowGuests, CurrentUser, ProjectName
from ayon_server.helpers.entity_access import EntityAccessHelper
from ayon_server.types import Field, OPModel

from .router import router


class ActivityCategoriesResponseModel(OPModel):
    categories: list[dict[str, Any]] = Field(..., example=[{"name": "category1"}])


@router.get("/activityCategories", dependencies=[AllowGuests])
async def get_activity_categories(
    user: CurrentUser,
    project_name: ProjectName,
) -> ActivityCategoriesResponseModel:
    # the categories the rest of the server lets this user post in
    writable = await ActivityCategories.get_accessible_categories(
        user,
        project_name=project_name,
        level=EntityAccessHelper.UPDATE,
    )

    cats = [
        # the web interface offers a category for a comment from level UPDATE
        {**cat, "access": {}, "accessLevel": EntityAccessHelper.UPDATE}
        for cat in await ActivityCategories.get_activity_categories(project_name)
        if cat["name"] in writable
    ]

    return ActivityCategoriesResponseModel(categories=cats)
