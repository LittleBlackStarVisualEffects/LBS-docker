import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { v4 as uuid } from 'uuid'
import type { AnnotationMetadata, AnnotationsRecord } from '@containers/Viewer'
import type { SavedAnnotationMetadata } from '@shared/containers/Feed'
import { useLocalStorage } from '@shared/hooks/useLocalStorage'
import { AnnotationsStoreContext } from './AnnotationsContextInstance'
import type { AnnotationsStore } from './AnnotationsContextInstance'
import {
  BRUSH_SIZE_MAX,
  BRUSH_SIZE_MIN,
  DEFAULT_BRUSH,
  THUMBNAIL_WIDTH,
  getAnnotationName,
  getDocKey,
  getFrameRange,
  hasInk,
  renderComposite,
  renderLayer,
  renderThumbnail,
  scaleSurface,
  surfaceToBlob,
} from './AnnotationsHelpers'
import type {
  AnnotationBackground,
  AnnotationBrush,
  AnnotationDoc,
  AnnotationTool,
} from './AnnotationsHelpers'

type AnnotationsProviderProps = {
  versionId: string
  projectName?: string | null
  savedAnnotations?: SavedAnnotationMetadata[]
  children: ReactNode
}

const BRUSH_STORAGE_KEY = 'viewer-annotations-brush'
const NO_SAVED_ANNOTATIONS: SavedAnnotationMetadata[] = []
// a replaced blob URL may still be read by an upload that has just started
const REVOKE_DELAY = 30000

const revokeLater = (urls: (string | null | undefined)[] = []) => {
  const list = urls.filter((url): url is string => !!url)
  if (list.length) setTimeout(() => list.forEach((url) => URL.revokeObjectURL(url)), REVOKE_DELAY)
}

const AnnotationsProvider = ({
  versionId,
  projectName = null,
  savedAnnotations = NO_SAVED_ANNOTATIONS,
  children,
}: AnnotationsProviderProps) => {
  // the brush is kept between sessions, the tool is not: a viewer opens without one
  const [brush, setBrush] = useLocalStorage<AnnotationBrush>(BRUSH_STORAGE_KEY, DEFAULT_BRUSH)
  const color = typeof brush?.color === 'string' ? brush.color : DEFAULT_BRUSH.color
  const size = Math.min(
    BRUSH_SIZE_MAX,
    Math.max(BRUSH_SIZE_MIN, Number(brush?.size) || DEFAULT_BRUSH.size),
  )
  const setColor = useCallback(
    (value: string) => setBrush((prev) => ({ ...DEFAULT_BRUSH, ...prev, color: value })),
    [setBrush],
  )
  const setSize = useCallback(
    (value: number) => setBrush((prev) => ({ ...DEFAULT_BRUSH, ...prev, size: value })),
    [setBrush],
  )

  const [tool, setTool] = useState<AnnotationTool | null>(null)
  const [visible, setVisible] = useState(true)
  // a stroke drawn on hidden annotations could not be seen
  useEffect(() => {
    if (tool) setVisible(true)
  }, [tool])

  const [docs, setDocs] = useState<Record<string, AnnotationDoc>>({})
  const [annotations, setAnnotations] = useState<AnnotationsRecord>({})

  // The ref is the source of truth, so strokes committed in the same tick build on each other.
  const docsRef = useRef(docs)
  const versionIdRef = useRef(versionId)
  versionIdRef.current = versionId
  const backgrounds = useRef(new Map<string, AnnotationBackground>())
  const publishedRevisions = useRef(new Map<string, number>())
  // the newest drawing of each annotation still being turned into images
  const publishing = useRef(new Map<string, Promise<void>>())
  const blobUrls = useRef(new Map<string, (string | null | undefined)[]>())

  const commitDocs = useCallback((next: Record<string, AnnotationDoc>) => {
    docsRef.current = next
    setDocs(next)
  }, [])

  const addStroke = useCallback<AnnotationsStore['addStroke']>(
    (target, stroke, capture) => {
      const key = getDocKey(target.versionId, target.mediaId, target.page)
      let doc = docsRef.current[key]
      if (!doc) {
        const id = uuid()
        doc = {
          id,
          key,
          name: getAnnotationName(target, id),
          target,
          strokes: [],
          undone: [],
          revision: 0,
        }
      }

      // The frame is captured when its drawing is started: by the time the comment
      // is posted the player may be on another frame.
      if (!backgrounds.current.has(doc.id)) {
        const frame = capture()
        if (frame) {
          backgrounds.current.set(doc.id, {
            full: surfaceToBlob(frame),
            thumb: scaleSurface(frame, THUMBNAIL_WIDTH),
          })
        }
      }

      commitDocs({
        ...docsRef.current,
        [key]: {
          ...doc,
          strokes: [...doc.strokes, stroke],
          undone: [],
          revision: doc.revision + 1,
        },
      })
    },
    [commitDocs],
  )

  const updateDoc = useCallback(
    (key: string, update: (doc: AnnotationDoc) => Partial<AnnotationDoc> | null) => {
      const doc = docsRef.current[key]
      if (!doc) return
      const changes = update(doc)
      if (!changes) return
      commitDocs({
        ...docsRef.current,
        [key]: { ...doc, ...changes, revision: doc.revision + 1 },
      })
    },
    [commitDocs],
  )

  const undo = useCallback(
    (key: string) =>
      updateDoc(key, (doc) => {
        const last = doc.strokes[doc.strokes.length - 1]
        if (!last) return null
        return { strokes: doc.strokes.slice(0, -1), undone: [...doc.undone, last] }
      }),
    [updateDoc],
  )

  const redo = useCallback(
    (key: string) =>
      updateDoc(key, (doc) => {
        const last = doc.undone[doc.undone.length - 1]
        if (!last) return null
        return { strokes: [...doc.strokes, last], undone: doc.undone.slice(0, -1) }
      }),
    [updateDoc],
  )

  // clearing is a stroke of its own, so it can be undone
  const clear = useCallback(
    (key: string) =>
      updateDoc(key, (doc) => {
        if (!hasInk(doc.strokes)) return null
        return {
          strokes: [...doc.strokes, { mode: 'clear', color: '', width: 0, points: [] }],
          undone: [],
        }
      }),
    [updateDoc],
  )

  const dropDocs = useCallback(
    (ids: string[]) => {
      if (!ids.length) return
      const dropped = new Set(ids)
      for (const id of ids) {
        backgrounds.current.delete(id)
        publishedRevisions.current.delete(id)
        publishing.current.delete(id)
        revokeLater(blobUrls.current.get(id))
        blobUrls.current.delete(id)
      }
      commitDocs(
        Object.fromEntries(
          Object.entries(docsRef.current).filter(([, doc]) => !dropped.has(doc.id)),
        ),
      )
      setAnnotations((prev) => {
        if (!ids.some((id) => id in prev)) return prev
        const next = { ...prev }
        for (const id of ids) delete next[id]
        return next
      })
    },
    [commitDocs],
  )

  // called by the comment input: when a card is removed, and after an annotation is uploaded
  const removeAnnotation = useCallback((id: string) => dropDocs([id]), [dropDocs])

  const clearAll = useCallback(
    (page?: number) =>
      dropDocs(
        Object.values(docsRef.current)
          .filter(
            (doc) =>
              doc.target.versionId === versionIdRef.current &&
              (page === undefined || doc.target.page === page),
          )
          .map((doc) => doc.id),
      ),
    [dropDocs],
  )

  // Turn a drawing into what the comment input needs: a thumbnail of the frame with
  // the drawing, and the drawing alone as a transparent image.
  const publish = useCallback(async (doc: AnnotationDoc) => {
    const isCurrent = () => {
      const current = docsRef.current[doc.key]
      return current?.id === doc.id && current.revision === doc.revision
    }

    const setMetadata = (metadata: AnnotationMetadata | null) => {
      revokeLater(blobUrls.current.get(doc.id))
      if (metadata) blobUrls.current.set(doc.id, [metadata.thumbnail, metadata.annotationData])
      else blobUrls.current.delete(doc.id)
      setAnnotations((prev) => {
        const next = { ...prev }
        if (metadata) next[doc.id] = metadata
        else if (doc.id in next) delete next[doc.id]
        else return prev
        return next
      })
    }

    if (!hasInk(doc.strokes)) return setMetadata(null)

    const { target } = doc
    const layer = renderLayer(doc.strokes, target.width, target.height)
    const background = backgrounds.current.get(doc.id)
    const thumbnail = renderThumbnail(background?.thumb ?? null, layer, THUMBNAIL_WIDTH)
    const [layerBlob, thumbnailBlob] = await Promise.all([
      surfaceToBlob(layer),
      surfaceToBlob(thumbnail, 'image/jpeg', 0.85),
    ])
    // a newer stroke is already being published, or the drawing is gone
    if (!isCurrent() || !layerBlob) return

    setMetadata({
      id: doc.id,
      page: target.page,
      name: doc.name,
      range: getFrameRange(target.mediaType, target.page),
      width: target.width,
      height: target.height,
      thumbnail: thumbnailBlob ? URL.createObjectURL(thumbnailBlob) : null,
      annotationData: URL.createObjectURL(layerBlob),
      versionId: target.versionId,
      src: target.src,
      mediaType: target.mediaType,
      atMediaTime: target.atMediaTime,
    })
  }, [])

  useEffect(() => {
    for (const doc of Object.values(docs)) {
      if (publishedRevisions.current.get(doc.id) === doc.revision) continue
      publishedRevisions.current.set(doc.id, doc.revision)
      const published = publish(doc).catch((error) =>
        console.error('Annotations: could not prepare the annotation', error),
      )
      publishing.current.set(doc.id, published)
    }
  }, [docs, publish])

  // The image attached to the comment: the frame with the drawing on top.
  // The comment input uploads the layer right after this, so the newest layer is
  // published before this resolves (see useAnnotationsUpload).
  const exportAnnotationComposite = useCallback(async (id: string) => {
    await publishing.current.get(id)
    const doc = Object.values(docsRef.current).find((d) => d.id === id)
    if (!doc || !hasInk(doc.strokes)) return null
    try {
      const layer = renderLayer(doc.strokes, doc.target.width, doc.target.height)
      const background = (await backgrounds.current.get(id)?.full) ?? null
      return await surfaceToBlob(await renderComposite(background, layer))
    } catch (error) {
      console.error('Annotations: could not export the annotation', error)
      return null
    }
  }, [])

  useEffect(
    () => () => {
      for (const urls of blobUrls.current.values()) {
        for (const url of urls) if (url) URL.revokeObjectURL(url)
      }
      blobUrls.current.clear()
    },
    [],
  )

  const value = useMemo<AnnotationsStore>(
    () => ({
      versionId,
      projectName,
      savedAnnotations,
      tool,
      setTool,
      color,
      setColor,
      size,
      setSize,
      visible,
      setVisible,
      docs,
      addStroke,
      undo,
      redo,
      clear,
      clearAll,
      annotations,
      removeAnnotation,
      exportAnnotationComposite,
    }),
    [
      versionId,
      projectName,
      savedAnnotations,
      tool,
      color,
      setColor,
      size,
      setSize,
      visible,
      docs,
      addStroke,
      undo,
      redo,
      clear,
      clearAll,
      annotations,
      removeAnnotation,
      exportAnnotationComposite,
    ],
  )

  return <AnnotationsStoreContext.Provider value={value}>{children}</AnnotationsStoreContext.Provider>
}

export default AnnotationsProvider
