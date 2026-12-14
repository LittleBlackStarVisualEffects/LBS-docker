import { createContext, useContext } from 'react'
import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type {
  AnnotationMediaType,
  AnnotationsContextType,
  AnnotationsRecord,
} from '@containers/Viewer'
import type { SavedAnnotationMetadata } from '@shared/containers/Feed'
import type {
  AnnotationDoc,
  AnnotationMedia,
  AnnotationStroke,
  AnnotationSurface,
  AnnotationTarget,
  AnnotationTool,
} from './AnnotationsHelpers'

// The drawings of a viewer and the brush they are drawn with.
export type AnnotationsStore = {
  versionId: string
  projectName: string | null
  // annotations of the comments already posted on this version
  savedAnnotations: SavedAnnotationMetadata[]

  tool: AnnotationTool | null
  setTool: Dispatch<SetStateAction<AnnotationTool | null>>
  color: string
  setColor: (color: string) => void
  size: number
  setSize: (size: number) => void
  visible: boolean
  setVisible: Dispatch<SetStateAction<boolean>>

  // unsaved drawings, by doc key (version, reviewable and frame)
  docs: Record<string, AnnotationDoc>
  addStroke: (
    target: AnnotationTarget,
    stroke: AnnotationStroke,
    capture: () => AnnotationSurface | null,
  ) => void
  undo: (key: string) => void
  redo: (key: string) => void
  clear: (key: string) => void
  clearAll: (page?: number) => void

  // the same drawings as the comment input reads them
  annotations: AnnotationsRecord
  removeAnnotation: (id: string) => void
  exportAnnotationComposite: (id: string) => Promise<Blob | null>
}

export const AnnotationsStoreContext = createContext<AnnotationsStore | null>(null)

export const useAnnotationsStore = () => useContext(AnnotationsStoreContext)

// The media being drawn on.
export type AnnotationsEditor = {
  mediaId: string
  src: string
  mediaType: AnnotationMediaType
  page: number
  width: number
  height: number
  docKey: string
  backgroundRef?: MutableRefObject<AnnotationMedia | null>
  atMediaTimeRef: MutableRefObject<number>
}

export const AnnotationsEditorContext = createContext<AnnotationsEditor | null>(null)

export const useAnnotationsEditor = () => useContext(AnnotationsEditorContext)

const noAnnotations: AnnotationsContextType = {
  annotations: {},
  removeAnnotation: () => {},
  exportAnnotationComposite: async () => null,
}

// The hooks the viewer hands to the player and the details panel. They may run
// outside the provider (e.g. while the viewer switches providers), so they never throw.
export const useBuiltinAnnotations = (): AnnotationsContextType => {
  const store = useContext(AnnotationsStoreContext)
  if (!store) return noAnnotations
  const { annotations, removeAnnotation, exportAnnotationComposite } = store
  return { annotations, removeAnnotation, exportAnnotationComposite }
}

const noClear = () => {}

export const useBuiltinDrawHistory = () => {
  const store = useContext(AnnotationsStoreContext)
  return { clear: store?.clearAll ?? noClear }
}
