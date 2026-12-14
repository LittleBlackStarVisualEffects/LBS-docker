import { useEffect, useMemo, useRef } from 'react'
import type { AnnotationsEditorProviderProps } from '@containers/Viewer'
import { AnnotationsEditorContext, useAnnotationsStore } from './AnnotationsContextInstance'
import type { AnnotationsEditor } from './AnnotationsContextInstance'
import { getDocKey, isTypingTarget } from './AnnotationsHelpers'

// Wraps the media being annotated (the video player or the image) and its toolbar.
const AnnotationsEditorProvider = ({
  children,
  id,
  src,
  mediaType,
  backgroundRef,
  containerDimensions,
  pageNumber,
  atMediaTime = 0,
}: AnnotationsEditorProviderProps) => {
  const store = useAnnotationsStore()

  const mediaId = id || src
  const width = containerDimensions?.width || 0
  const height = containerDimensions?.height || 0
  const docKey = getDocKey(store?.versionId || '', mediaId, pageNumber)

  // changes on every frame of a playing video, which the canvas doesn't need to render for
  const atMediaTimeRef = useRef(atMediaTime)
  atMediaTimeRef.current = atMediaTime

  const value = useMemo<AnnotationsEditor>(
    () => ({
      mediaId,
      src,
      mediaType,
      page: pageNumber,
      width,
      height,
      docKey,
      backgroundRef,
      atMediaTimeRef,
    }),
    [mediaId, src, mediaType, pageNumber, width, height, docKey, backgroundRef],
  )

  // SHORTCUTS: B draws, X erases, Ctrl+Z / Ctrl+Shift+Z undo and redo the current frame.
  // (E is taken: the viewer uses it to jump to the approved version.)
  const docKeyRef = useRef(docKey)
  docKeyRef.current = docKey
  const setTool = store?.setTool
  const undo = store?.undo
  const redo = store?.redo
  useEffect(() => {
    if (!setTool || !undo || !redo) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      const key = e.key.toLowerCase()

      if (e.ctrlKey || e.metaKey) {
        if (e.altKey) return
        if (key === 'z') {
          e.preventDefault()
          if (e.shiftKey) redo(docKeyRef.current)
          else undo(docKeyRef.current)
        } else if (key === 'y') {
          e.preventDefault()
          redo(docKeyRef.current)
        }
        return
      }

      if (e.altKey || e.shiftKey) return
      if (key === 'b') setTool((tool) => (tool === 'draw' ? null : 'draw'))
      else if (key === 'x') setTool((tool) => (tool === 'erase' ? null : 'erase'))
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [setTool, undo, redo])

  return (
    <AnnotationsEditorContext.Provider value={value}>{children}</AnnotationsEditorContext.Provider>
  )
}

export default AnnotationsEditorProvider
