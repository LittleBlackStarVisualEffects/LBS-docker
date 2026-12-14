# Custom frontend

Our changes to the AYON web frontend ([ynput/ayon-frontend](https://github.com/ynput/ayon-frontend)).
The server image ships upstream's frontend in `/frontend`. This folder holds what we change in it, and a script that builds the result into `./frontend/dist`.

| Path | What it is |
| --- | --- |
| `upstream.patch` | Our edits to upstream files |
| `overlay/` | Files upstream doesn't have, copied over the checkout as they are |
| `build.sh` | Clones upstream at the commit of the server image, applies both, builds |

`./frontend` itself is gitignored: it is a checkout of upstream, made by the script.

## Built-in annotations

Upstream ships the drawing tools of the viewer only with the Powerpack addon. Without a Powerpack license the viewer shows a disabled toolbar with a Powerpack button on top. This change gives the viewer tools of its own for that case:

- brush with a size, eraser, four colours, a custom colour and a colour picker
- undo, redo, clear the frame, hide and show the drawings
- a drawing is attached to the comment the same way Powerpack attaches it, so the feed shows it as usual
- annotated frames are marked on the timeline, posted drawings are shown on their frames, and "Jump to annotation" lands on the annotated frame

The license check is not touched. With a Powerpack license, Powerpack's own tools load as before and none of this code runs.

The code is in `overlay/src/containers/Annotations`. Its `AGENTS.md` explains how it fits into the viewer and what is easy to break.

## Comment categories

The category picker of the comment box asks for Powerpack when there is no license. With this change it also works when the server has categories of its own, which is what [custom/ayon-backend](../ayon-backend/README.md) adds. With no categories the Powerpack prompt stays.

The change is one condition in `CommentInput.tsx`, in `upstream.patch`. The rest of the web interface (the tag on a comment, the filters of the feed and the inbox) shows categories without asking for a license.

## Build

Needs git, Node.js 24 and yarn 1.

```bash
bash custom/ayon-frontend/build.sh
```

The first run clones upstream into `./frontend` and installs its dependencies, which takes a few minutes. The script can be run again at any time. It stops without changing anything if `./frontend` has edits to our files that this folder doesn't have. `--force` overwrites them, `--no-build` skips the build.

## Serve

The server serves whatever is in `/frontend`. The `server` service of `docker-compose.yml` mounts the build over it:

```yaml
      - "./frontend/dist:/frontend"
```

Build before starting the server. Docker creates a missing `./frontend/dist` as an empty folder, and the web UI is then blank.

After a build, restart the server (`docker compose restart server`): it reads `index.html` once, at startup. Remove the mount to go back to the frontend of the image.

## Change it

Work in `./frontend` (`yarn dev` there gives hot reload), then copy the result back from Git Bash:

```bash
cd frontend
git diff > ../custom/ayon-frontend/upstream.patch
cp -R src/containers/Annotations/. ../custom/ayon-frontend/overlay/src/containers/Annotations/
```

Use Git Bash for this. PowerShell's `>` re-encodes the patch, and it no longer applies.

## Another server version

The frontend must be built from the commit the server image was built from.

1. Read `frontend_commit` from the image: `docker run --rm --entrypoint cat ynput/ayon:<tag> /backend/RELEASE` (in Git Bash, put `MSYS_NO_PATHCONV=1` in front).
2. In `./frontend`: `git stash`, `git fetch origin`, `git checkout --detach <commit>`, `git stash pop`, and resolve the conflicts if upstream changed the same lines.
3. Set `FRONTEND_COMMIT` in `build.sh`, refresh the patch as in "Change it", and build.
