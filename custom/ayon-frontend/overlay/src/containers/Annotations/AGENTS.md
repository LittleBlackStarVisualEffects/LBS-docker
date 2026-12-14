# Annotations (built-in)

Drawing on the frames of a reviewable in the viewer (`src/containers/Viewer`, the classic player in `src/containers/VideoPlayer`), and attaching the drawings to comments.

## Why it exists
Upstream ships annotations only as part of the Powerpack addon: `ViewerProvider` loads them as remote modules when `usePowerpack().powerLicense` is true. This folder is our own implementation, used when there is no Powerpack license. The license check is not touched and nothing here imitates the addon:
- `powerLicense` true: Powerpack's modules, with upstream's inert fallbacks until they load. Unchanged.
- `powerLicense` false (and the check has finished): the modules of this folder.

`ViewerProvider` (`src/context/viewer/ViewerContext.tsx`) picks one set and never mixes them. The two providers are different components, so a switch remounts the viewer; that is what makes swapping the `useAnnotations` hook safe. Keep it that way.

## Contract with the rest of the app
The viewer, the player and the comment input were written against Powerpack's modules, so this folder implements the same shapes (types in `src/containers/Viewer/index.ts`):
- `AnnotationsProvider`: one per viewer. Holds the drawings and the brush.
- `AnnotationsEditorProvider`: wraps the media. Gets `id` (the reviewable), `pageNumber` (0-based frame of a video, `1` for an image), `backgroundRef` (the `<video>` / `<img>`) and `containerDimensions` (natural size of the media).
- `AnnotationsCanvas`: rendered over the media with the natural `width` / `height`.
- `AnnotationTools`: rendered by `createToolbar()` into `#annotation-tools`.
- `useAnnotations()`: `{ annotations, removeAnnotation, exportAnnotationComposite }`, read by the player (timeline markers) and by `ViewerDetailsPanel`, which hands it to the feed.

An unsaved annotation (`AnnotationMetadata`) is one frame of one reviewable with something drawn on it:
- `range` is `[frame, frame]`, 1-based, always two values (`FileUploadCard` reads both).
- `versionId` must be the version the feed shows: `filterEntityAnnotations` matches on it.
- `name` is the file name of the upload and must be unique among the files of a comment.
- `thumbnail` is a blob URL of the frame with the drawing, `annotationData` a blob URL of the drawing alone (transparent PNG, natural size).

Posting (`useAnnotationsUpload`, in `shared`): `exportAnnotationComposite(id)` gives the frame with the drawing as a PNG, `annotationData` is fetched for the layer, both are uploaded, then `removeAnnotation(id)` is called. The comment stores `{ id, range, composite, transparent }` (file ids) in `data.annotations`.

## Things that are easy to break
- Frames. The player counts frames from 0, annotations from 1. `getFrameRange` converts. `useGoToFrame` takes `firstFrame: 1` for the built-in tools so "Jump to annotation" lands on the annotated frame (upstream lands one frame late).
- The frame under a drawing is captured when the drawing is started, not when it is exported: by then the player may be anywhere. It is kept as a PNG blob, plus a small canvas for thumbnails.
- Strokes are stored in media pixels and drawn through a scale transform. The visible canvases are sized to the screen, the exported ones to the media. A brush size is defined for media 1920 wide (`getStrokeScale`), so strokes look the same on any resolution.
- Clearing a frame is a stroke of mode `clear`, so it can be undone. `hasInk` decides whether a drawing is an annotation at all: an undone, cleared or erase-only drawing is not reported.
- Images are encoded after every stroke, asynchronously. A result is dropped when a newer stroke exists (`isCurrent`). `exportAnnotationComposite` waits for the encoding in progress, and `useAnnotationsUpload` reads `annotationData` after it, so a comment posted right after a stroke uploads that stroke. Replaced blob URLs are revoked late, an upload may still be reading them.
- Encoding uses `OffscreenCanvas.convertToBlob` where the browser has it. Measured on a 1280x720 layer in Edge it took about 10 ms every time, `toBlob` of a canvas element 8 to 40 ms.
- `AnnotationsCanvas.styled.ts`: never set `visibility: visible`, the player hides annotations while playing by hiding the parent.
- Posted annotations: the feed reports them through `setFeedAnnotations` of the details panel context. Other feeds (the panel behind the viewer) report to the same root context, so `ViewerDetailsPanel` also stores the viewer's own copy with its version id (`useViewerFeedAnnotations`). They are shown as `<img>` layers on their frames, for every reviewable of the version (the saved data has no reviewable).
- Shortcuts are `B` (draw) and `X` (erase). `E` is taken: the viewer uses it for the approved version.

## Checking changes
Nothing here needs the server. Mount `ViewerProvider` (with a `PowerpackContext` value of `powerLicense: false, isLoading: false`), the redux store and `VideoPlayer` or `ViewerImage` on a test page, with a `#annotation-tools` element, and drive it with Playwright: draw with the mouse, read pixels from the canvases, and decode what `useAnnotations()` returns. Check at least: stroke, undo / redo, erase, clear, colours, another frame, playing, `exportAnnotationComposite`, the layer, jump to frame, a posted annotation (stub `/api/projects/*/files/*`), an image, and `powerLicense: true` (the built-in tools must not render).
