import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import clsx from 'clsx'
import { useAnnotationsEditor, useAnnotationsStore } from './AnnotationsContextInstance'
import * as Styled from './AnnotationsCanvas.styled'
import {
  captureMedia,
  drawLastSegment,
  drawStroke,
  getBrushCursor,
  getDocKey,
  getFrameRange,
  getStrokeScale,
  getStrokeWidth,
  hasInk,
  renderStrokes,
  sampleColor,
} from './AnnotationsHelpers'
import type { AnnotationPoint, AnnotationStroke, AnnotationTarget } from './AnnotationsHelpers'

type AnnotationsCanvasProps = {
  // natural size of the media, strokes are stored in these pixels
  width?: number
  height?: number
}

// bigger canvases are slower to redraw and not sharper on any screen
const MAX_CANVAS_SIZE = 4096

// run a drawing with the context mapping media pixels to canvas pixels
const withMediaScale = (
  canvas: HTMLCanvasElement | null,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  clear = false,
) => {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (clear) ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (!width || !height) return
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
  draw(ctx)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

const AnnotationsCanvas = ({ width = 0, height = 0 }: AnnotationsCanvasProps) => {
  const store = useAnnotationsStore()
  const editor = useAnnotationsEditor()

  const containerRef = useRef<HTMLDivElement>(null)
  // the strokes of the frame
  const baseRef = useRef<HTMLCanvasElement>(null)
  // the stroke being drawn, on top, so drawing doesn't redraw the whole frame
  const liveRef = useRef<HTMLCanvasElement>(null)

  const strokeRef = useRef<AnnotationStroke | null>(null)
  const targetRef = useRef<AnnotationTarget | null>(null)

  // SIZE: the canvases are as sharp as the screen, whatever the size of the media
  const [displaySize, setDisplaySize] = useState({ width: 0, height: 0 })
  const hasContext = !!store && !!editor
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const update = () => {
      const { width, height } = container.getBoundingClientRect()
      setDisplaySize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height },
      )
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(container)
    return () => observer.disconnect()
  }, [hasContext])

  const pixelRatio = window.devicePixelRatio || 1
  const pixelWidth = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.round(displaySize.width * pixelRatio)))
  const pixelHeight = Math.max(
    1,
    Math.min(MAX_CANVAS_SIZE, Math.round(displaySize.height * pixelRatio)),
  )

  // DRAWINGS of the current frame
  const doc = store && editor ? store.docs[editor.docKey] : undefined
  const redrawBase = () =>
    withMediaScale(baseRef.current, width, height, (ctx) => doc && renderStrokes(ctx, doc.strokes), true)

  // resizing a canvas clears it, so this also runs when the size changes
  useLayoutEffect(() => {
    redrawBase()
  }, [doc, width, height, pixelWidth, pixelHeight])

  // drawings of posted comments on this frame
  const frame = editor ? getFrameRange(editor.mediaType, editor.page)[0] : 0
  const savedAnnotations = store?.savedAnnotations
  const savedLayers = useMemo(() => {
    const fileIds = new Set<string>()
    for (const annotation of savedAnnotations || []) {
      if (!annotation?.transparent || !Array.isArray(annotation.range)) continue
      const start = annotation.range[0]
      const end = annotation.range[1] ?? start
      if (frame >= start && frame <= end) fileIds.add(annotation.transparent)
    }
    return Array.from(fileIds)
  }, [savedAnnotations, frame])

  // a drawing without a version could never be posted: the comment input looks it up by version
  const tool = (store?.versionId && store.tool) || null
  const size = store?.size ?? 0
  const cursor = useMemo(() => {
    if (!tool) return undefined
    if (tool === 'pick') return 'crosshair'
    const displayScale = width ? displaySize.width / width : 1
    return getBrushCursor(getStrokeWidth(tool, size, width, height) * displayScale)
  }, [tool, size, width, height, displaySize.width])

  if (!store || !editor) return null

  const getPoint = (e: { clientX: number; clientY: number }): AnnotationPoint => {
    const rect = (liveRef.current as HTMLCanvasElement).getBoundingClientRect()
    return [
      ((e.clientX - rect.left) / (rect.width || 1)) * width,
      ((e.clientY - rect.top) / (rect.height || 1)) * height,
    ]
  }

  const drawLive = (stroke: AnnotationStroke) => {
    if (stroke.mode === 'erase') {
      // the eraser cuts into the strokes of the frame, segment by segment
      withMediaScale(baseRef.current, width, height, (ctx) => drawLastSegment(ctx, stroke))
    } else {
      withMediaScale(liveRef.current, width, height, (ctx) => drawStroke(ctx, stroke), true)
    }
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!tool || e.button !== 0 || !width || !height) return
    e.preventDefault()
    const point = getPoint(e)

    if (tool === 'pick') {
      const picked = sampleColor(
        editor.backgroundRef?.current,
        [baseRef.current],
        point,
        width,
        height,
      )
      if (picked) store.setColor(picked)
      store.setTool('draw')
      return
    }

    e.currentTarget.setPointerCapture(e.pointerId)
    strokeRef.current = {
      mode: tool,
      color: store.color,
      width: getStrokeWidth(tool, store.size, width, height),
      points: [point],
    }
    // the frame the stroke was started on, even if the player moves on before it ends
    targetRef.current = {
      versionId: store.versionId,
      mediaId: editor.mediaId,
      src: editor.src,
      mediaType: editor.mediaType,
      page: editor.page,
      width,
      height,
      atMediaTime: editor.atMediaTimeRef.current,
    }
    drawLive(strokeRef.current)
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = strokeRef.current
    if (!stroke) return
    const native = e.nativeEvent
    // every position the pointer went through since the last event, for smooth fast strokes
    const coalesced =
      typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
    const minDistance = getStrokeScale(width, height) * 0.75

    let added = false
    for (const event of coalesced.length ? coalesced : [native]) {
      const point = getPoint(event)
      const last = stroke.points[stroke.points.length - 1]
      if (Math.hypot(point[0] - last[0], point[1] - last[1]) < minDistance) continue
      stroke.points.push(point)
      added = true
      if (stroke.mode === 'erase') drawLive(stroke)
    }
    if (added && stroke.mode !== 'erase') drawLive(stroke)
  }

  const finishStroke = () => {
    const stroke = strokeRef.current
    const target = targetRef.current
    strokeRef.current = null
    targetRef.current = null
    if (!stroke || !target) return
    withMediaScale(liveRef.current, width, height, () => {}, true)

    const key = getDocKey(target.versionId, target.mediaId, target.page)
    if (stroke.mode === 'erase' && !hasInk(store.docs[key]?.strokes)) {
      // nothing to erase: not worth an undo step
      redrawBase()
      return
    }

    store.addStroke(target, stroke, () =>
      captureMedia(editor.backgroundRef?.current, target.width, target.height),
    )
  }

  return (
    <Styled.Container ref={containerRef} className={clsx({ hidden: !store.visible })}>
      {store.projectName &&
        savedLayers.map((fileId) => (
          <Styled.SavedLayer
            key={fileId}
            src={`/api/projects/${store.projectName}/files/${fileId}`}
            alt=""
            draggable={false}
          />
        ))}
      <Styled.Layer ref={baseRef} width={pixelWidth} height={pixelHeight} />
      <Styled.Layer
        ref={liveRef}
        width={pixelWidth}
        height={pixelHeight}
        className={clsx({ active: !!tool })}
        style={{ cursor }}
        data-testid="annotations-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onLostPointerCapture={finishStroke}
      />
    </Styled.Container>
  )
}

export default AnnotationsCanvas
