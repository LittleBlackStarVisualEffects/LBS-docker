import type { AnnotationMediaType } from '@containers/Viewer'

// 'pick' samples a colour from the media, then switches back to 'draw'
export type AnnotationTool = 'draw' | 'erase' | 'pick'

// a point in media pixels (the natural size of the video / image)
export type AnnotationPoint = [number, number]

// 'clear' wipes everything drawn before it, so clearing a frame can be undone like a stroke
export type AnnotationStroke = {
  mode: 'draw' | 'erase' | 'clear'
  color: string
  width: number // in media pixels
  points: AnnotationPoint[]
}

// what a drawing is drawn on: one frame of one reviewable of one version
export type AnnotationTarget = {
  versionId: string
  mediaId: string
  src: string
  mediaType: AnnotationMediaType
  page: number // 0-based frame of a video, 1 for an image
  width: number
  height: number
  atMediaTime: number
}

export type AnnotationDoc = {
  id: string
  key: string
  name: string
  target: AnnotationTarget
  strokes: AnnotationStroke[]
  undone: AnnotationStroke[]
  revision: number
}

// A canvas that is only rendered to, never shown. An off-screen canvas where the browser has
// one: it encoded faster and more regularly than `toBlob` of a canvas element when measured.
export type AnnotationSurface = HTMLCanvasElement | OffscreenCanvas
type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

// the frame under a drawing, captured when the drawing is started
export type AnnotationBackground = {
  full: Promise<Blob | null>
  thumb: AnnotationSurface | null
}

export type AnnotationMedia = HTMLCanvasElement | HTMLImageElement | HTMLVideoElement

export type AnnotationBrush = { color: string; size: number }

export const ANNOTATION_COLORS: { id: string; label: string; value: string }[] = [
  { id: 'white', label: 'White', value: '#FFFFFF' },
  { id: 'black', label: 'Black', value: '#0A0A0A' },
  { id: 'red', label: 'Red', value: '#E61E1E' },
  { id: 'blue', label: 'Blue', value: '#369BCE' },
]

export const BRUSH_SIZE_MIN = 1
export const BRUSH_SIZE_MAX = 40
export const DEFAULT_BRUSH: AnnotationBrush = { color: '#E61E1E', size: 6 }
// the eraser is wider than the brush of the same size
export const ERASER_FACTOR = 3
export const THUMBNAIL_WIDTH = 480

export const getDocKey = (versionId: string, mediaId: string, page: number) =>
  `${versionId}|${mediaId}|${page}`

// Frames of an annotation are 1-based, like the frame counter shows them. Always [start, end]:
// the feed reads both values.
export const getFrameRange = (mediaType: AnnotationMediaType, page: number): number[] => {
  const frame = mediaType === 'video' ? page + 1 : page
  return [frame, frame]
}

// A brush size is given for media 1920 wide, so a stroke looks the same on any resolution.
export const getStrokeScale = (width: number, height: number) =>
  Math.max(width, height, 1) / 1920

export const getStrokeWidth = (
  tool: 'draw' | 'erase',
  size: number,
  width: number,
  height: number,
) => size * getStrokeScale(width, height) * (tool === 'erase' ? ERASER_FACTOR : 1)

export const getAnnotationName = (target: AnnotationTarget, id: string) => {
  const suffix = id.replace(/-/g, '').slice(0, 6)
  if (target.mediaType !== 'video') return `image-${suffix}.png`
  return `frame-${String(target.page + 1).padStart(4, '0')}-${suffix}.png`
}

// the strokes that are still visible: everything after the last clear
const getLiveStrokes = (strokes: AnnotationStroke[]) => {
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (strokes[i].mode === 'clear') return strokes.slice(i + 1)
  }
  return strokes
}

// an annotation with nothing drawn (all undone, cleared or only erased) is not an annotation
export const hasInk = (strokes: AnnotationStroke[] = []) =>
  getLiveStrokes(strokes).some((stroke) => stroke.mode === 'draw')

const applyStrokeStyle = (ctx: Context2D, stroke: AnnotationStroke) => {
  const isErase = stroke.mode === 'erase'
  ctx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over'
  ctx.strokeStyle = isErase ? '#000000' : stroke.color
  ctx.fillStyle = isErase ? '#000000' : stroke.color
  ctx.lineWidth = stroke.width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
}

// The context must already map media pixels to canvas pixels.
export const drawStroke = (ctx: Context2D, stroke: AnnotationStroke) => {
  const points = stroke.points
  if (!points.length || stroke.mode === 'clear') return
  ctx.save()
  applyStrokeStyle(ctx, stroke)
  ctx.beginPath()
  if (points.length === 1) {
    ctx.arc(points[0][0], points[0][1], stroke.width / 2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // curve through the midpoints, so a fast stroke doesn't show its corners
    ctx.moveTo(points[0][0], points[0][1])
    for (let i = 1; i < points.length - 1; i++) {
      const midX = (points[i][0] + points[i + 1][0]) / 2
      const midY = (points[i][1] + points[i + 1][1]) / 2
      ctx.quadraticCurveTo(points[i][0], points[i][1], midX, midY)
    }
    const last = points[points.length - 1]
    ctx.lineTo(last[0], last[1])
    ctx.stroke()
  }
  ctx.restore()
}

// the last segment of a stroke, for erasing while the pointer moves
export const drawLastSegment = (ctx: Context2D, stroke: AnnotationStroke) => {
  const points = stroke.points
  if (!points.length || stroke.mode === 'clear') return
  drawStroke(ctx, { ...stroke, points: points.slice(-2) })
}

export const renderStrokes = (ctx: Context2D, strokes: AnnotationStroke[]) => {
  for (const stroke of getLiveStrokes(strokes)) drawStroke(ctx, stroke)
}

const createSurface = (width: number, height: number): AnnotationSurface => {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

const getContext2D = (surface: AnnotationSurface, options?: CanvasRenderingContext2DSettings) =>
  (surface as HTMLCanvasElement).getContext('2d', options) as Context2D | null

// the drawing alone, on a transparent canvas the size of the media
export const renderLayer = (strokes: AnnotationStroke[], width: number, height: number) => {
  const surface = createSurface(width, height)
  const ctx = getContext2D(surface)
  if (ctx) renderStrokes(ctx, strokes)
  return surface
}

// The current frame of the media, or null when it can't be read (not loaded, or cross-origin).
export const captureMedia = (media: AnnotationMedia | null | undefined, width: number, height: number) => {
  if (!media || !width || !height) return null
  if (media instanceof HTMLVideoElement && media.readyState < 2) return null
  try {
    const surface = createSurface(width, height)
    const ctx = getContext2D(surface)
    if (!ctx) return null
    ctx.drawImage(media, 0, 0, surface.width, surface.height)
    // throws for cross-origin media, which could not be exported later either
    ctx.getImageData(0, 0, 1, 1)
    return surface
  } catch (error) {
    console.warn('Annotations: could not capture the frame', error)
    return null
  }
}

export const scaleSurface = (source: AnnotationSurface, maxWidth: number) => {
  const scale = Math.min(1, maxWidth / source.width)
  const surface = createSurface(source.width * scale, source.height * scale)
  getContext2D(surface)?.drawImage(source, 0, 0, surface.width, surface.height)
  return surface
}

// the frame with the drawing on top, small, for the card in the comment input
export const renderThumbnail = (
  background: AnnotationSurface | null,
  layer: AnnotationSurface,
  maxWidth: number,
) => {
  const scale = Math.min(1, maxWidth / layer.width)
  const surface = createSurface(layer.width * scale, layer.height * scale)
  const ctx = getContext2D(surface)
  if (!ctx) return surface
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, surface.width, surface.height)
  if (background) ctx.drawImage(background, 0, 0, surface.width, surface.height)
  ctx.drawImage(layer, 0, 0, surface.width, surface.height)
  return surface
}

// the frame with the drawing on top, at the size of the media
export const renderComposite = async (
  background: Blob | null,
  layer: AnnotationSurface,
): Promise<AnnotationSurface> => {
  const surface = createSurface(layer.width, layer.height)
  const ctx = getContext2D(surface)
  if (!ctx) return surface
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, surface.width, surface.height)
  if (background) {
    const bitmap = await createImageBitmap(background)
    ctx.drawImage(bitmap, 0, 0, surface.width, surface.height)
    bitmap.close()
  }
  ctx.drawImage(layer, 0, 0)
  return surface
}

export const surfaceToBlob = async (
  surface: AnnotationSurface,
  type = 'image/png',
  quality?: number,
): Promise<Blob | null> => {
  try {
    if ('convertToBlob' in surface) return await surface.convertToBlob({ type, quality })
    return await new Promise<Blob | null>((resolve) => surface.toBlob(resolve, type, quality))
  } catch (error) {
    console.warn('Annotations: could not export the canvas', error)
    return null
  }
}

// The colour at a point (in media pixels) of the media with the drawings on top.
export const sampleColor = (
  media: AnnotationMedia | null | undefined,
  layers: (HTMLCanvasElement | null)[],
  point: AnnotationPoint,
  width: number,
  height: number,
): string | null => {
  try {
    const ctx = getContext2D(createSurface(1, 1), { willReadFrequently: true })
    if (!ctx) return null
    const [x, y] = point
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, 1, 1)
    if (media) ctx.drawImage(media, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1)
    for (const layer of layers) {
      if (!layer || !layer.width || !layer.height) continue
      const layerX = Math.floor((x / width) * layer.width)
      const layerY = Math.floor((y / height) * layer.height)
      ctx.drawImage(layer, layerX, layerY, 1, 1, 0, 0, 1, 1)
    }
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return '#' + [r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase()
  } catch (error) {
    console.warn('Annotations: could not pick a colour', error)
    return null
  }
}

// a ring the size of the brush on screen
export const getBrushCursor = (diameter: number) => {
  // browsers ignore cursor images above 128px
  const size = Math.max(4, Math.min(120, Math.round(diameter)))
  const center = size / 2 + 2
  const circle = `cx="${center}" cy="${center}" r="${size / 2}" fill="none"`
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size + 4}" height="${size + 4}">` +
    `<circle ${circle} stroke="black" stroke-width="2.5"/>` +
    `<circle ${circle} stroke="white" stroke-width="1"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${center} ${center}, crosshair`
}

// keys typed here are text (or belong to the comment input), not shortcuts
export const isTypingTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false
  return (
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
    target.isContentEditable ||
    !!target.closest('.block-shortcuts')
  )
}

export const isSameColor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

// <input type="color"> only takes #rrggbb
export const toColorInputValue = (color: string) =>
  /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : '#ffffff'
