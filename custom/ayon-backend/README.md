# Custom backend

Our changes to the AYON server ([ynput/ayon-backend](https://github.com/ynput/ayon-backend)). Each Python file here replaces the file of the same path under `/backend` in the server image: `docker-compose.yml` mounts it over it.

| Path | What it is |
| --- | --- |
| `comment_categories.json` | The comment categories |
| `ayon_server/activities/activity_categories.py` | Where the server gets its categories from |
| `api/activities/activity_categories.py` | The endpoint that lists them for the web interface |

## Comment categories

A comment can carry a category: a coloured label that the feed and the inbox can filter by. The server has the whole mechanism, but its list of categories is an empty stub. The Powerpack addon is what normally fills it in. These two files fill it in from `comment_categories.json` instead:

```json
[
  { "name": "Internal", "color": "#5bb8f5" },
  { "name": "Client", "color": "#f5a65b" }
]
```

`color` is `#rrggbb`. The list is the same for every project. The server reads the file again when it changes, so no restart is needed. A page that is already open keeps the old list until it is reloaded.

Who gets what:

- Every user of a project sees every category and can post in it.
- Guests get no categories, as without this change.

The web interface needs the matching change in [custom/ayon-frontend](../ayon-frontend/README.md), or the category picker keeps asking for Powerpack.

### Renaming or removing a category

A comment stores the name of its category. The server hides a comment from every user who is not a manager or an admin when its category is not in the list. So after a category is renamed or removed, the comments that carry the old name disappear for artists. They are not deleted: put the name back in the file and they show again.

### Limits

There are no rules per category (who may read it, who may post in it), which Powerpack has. Adding them means changing `get_accessible_categories` in the first file. Everything else on the server already asks that function.

## Another server version

These files replace upstream's, so compare them when `AYON_STACK_SERVER_TAG` changes. For `ynput/ayon:1.16.8-20261006` upstream's files have these SHA-256 sums:

```
f608951cbd0d164dab78400953ebbb3e5e092703e21d9d41f232aca1039fd775  ayon_server/activities/activity_categories.py
52bf07d6a4950291cf6bc12e9bc9808794232b13d7faec76f793313ac1885c7a  api/activities/activity_categories.py
```

Check a new image with `docker run --rm --entrypoint sha256sum ynput/ayon:<tag> /backend/ayon_server/activities/activity_categories.py /backend/api/activities/activity_categories.py` (in Git Bash, put `MSYS_NO_PATHCONV=1` in front). If a sum differs, read what upstream changed and carry it over before starting the server on that image.

A change to a Python file here needs a restart of the server (`docker compose restart server`).
