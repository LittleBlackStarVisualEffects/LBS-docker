import { FC, useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { getPlatformShortcutKey, KeyMode } from '@shared/util/platform'
import { useAnnotationsEditor, useAnnotationsStore } from './AnnotationsContextInstance'
import * as Styled from './AnnotationTools.styled'
import {
  ANNOTATION_COLORS,
  BRUSH_SIZE_MAX,
  BRUSH_SIZE_MIN,
  hasInk,
  isSameColor,
  toColorInputValue,
} from './AnnotationsHelpers'
import type { AnnotationTool } from './AnnotationsHelpers'

const BRUSH_PREVIEW_PATH =
  'M1 8C4 6 6.11281 4.17197 11.2163 3.04472C16.3198 1.91747 17.5402 6.01789 23.8648 6.01789C30.1894 6.01789 32.5 3.5 37 1'

// The toolbar of the annotations, shown next to the media through a portal of the viewer.
const AnnotationTools: FC = () => {
  const store = useAnnotationsStore()
  const editor = useAnnotationsEditor()

  const [sizeOpen, setSizeOpen] = useState(false)
  const brushRef = useRef<HTMLDivElement>(null)
  const colorInputRef = useRef<HTMLInputElement>(null)

  // close the size slider when clicking anywhere else
  useEffect(() => {
    if (!sizeOpen) return
    const handlePointerDown = (e: PointerEvent) => {
      if (!brushRef.current?.contains(e.target as Node)) setSizeOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [sizeOpen])

  if (!store) return null

  const { tool, setTool, color, setColor, size, setSize, visible, setVisible } = store
  const docKey = editor?.docKey
  const doc = docKey ? store.docs[docKey] : undefined
  const canUndo = !!doc?.strokes.length
  const canRedo = !!doc?.undone.length
  const canClear = hasInk(doc?.strokes)

  const toggleTool = (next: AnnotationTool) => setTool(tool === next ? null : next)

  // picking a colour is picking the brush
  const selectColor = (value: string) => {
    setColor(value)
    if (tool !== 'draw') setTool('draw')
  }

  const isCustomColor = !ANNOTATION_COLORS.some(({ value }) => isSameColor(value, color))

  const openColorPicker = () => {
    const input = colorInputRef.current
    if (!input) return
    if (typeof input.showPicker === 'function') input.showPicker()
    else input.click()
  }

  const toggleVisible = () => {
    // nothing can be drawn on hidden annotations
    if (visible) setTool(null)
    setVisible(!visible)
  }

  // the preview follows the brush, within what fits in the button
  const previewWidth = Math.min(14, Math.max(2, size))

  return (
    <Styled.ToolbarContainer>
      <Styled.Toolbar data-testid="annotation-tools">
        <Styled.Brush ref={brushRef}>
          <Styled.BrushPreview
            type="button"
            className={clsx({ open: sizeOpen })}
            onClick={() => setSizeOpen(!sizeOpen)}
            data-tooltip="Brush size"
            aria-label="Brush size"
          >
            <svg width="66" height="40" viewBox="0 0 66 40" fill="none">
              {/* an outline, so a dark brush shows on the dark toolbar */}
              <path
                d={BRUSH_PREVIEW_PATH}
                stroke="var(--md-sys-color-outline)"
                strokeWidth={previewWidth + 2}
                strokeLinecap="round"
                style={{ transform: 'translate(14px, 14px)' }}
              />
              <path
                d={BRUSH_PREVIEW_PATH}
                stroke={color}
                strokeWidth={previewWidth}
                strokeLinecap="round"
                style={{ transform: 'translate(14px, 14px)' }}
              />
            </svg>
          </Styled.BrushPreview>
          {sizeOpen && (
            <Styled.SizePopup>
              <span>Size</span>
              <input
                type="range"
                min={BRUSH_SIZE_MIN}
                max={BRUSH_SIZE_MAX}
                step={1}
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
                aria-label="Brush size"
              />
              <span className="value">{size}</span>
            </Styled.SizePopup>
          )}
        </Styled.Brush>

        <Styled.Divider />

        <Styled.ToolsSection>
          <Styled.ToolButton
            icon="brush"
            selected={tool === 'draw'}
            onClick={() => toggleTool('draw')}
            data-tooltip="Draw"
            data-shortcut="B"
            data-testid="annotation-tool-draw"
          />
          <Styled.ToolButton
            icon="ink_eraser"
            selected={tool === 'erase'}
            onClick={() => toggleTool('erase')}
            data-tooltip="Erase"
            data-shortcut="X"
            data-testid="annotation-tool-erase"
          />
        </Styled.ToolsSection>

        <Styled.Divider />

        <Styled.ToolsSection>
          {ANNOTATION_COLORS.map(({ id, label, value }) => (
            <Styled.ToolButton
              key={id}
              className="color"
              selected={isSameColor(value, color)}
              onClick={() => selectColor(value)}
              data-tooltip={label}
              aria-label={label}
            >
              <Styled.Color style={{ backgroundColor: value }} />
            </Styled.ToolButton>
          ))}
          <Styled.CustomColor>
            <Styled.ColorInput
              ref={colorInputRef}
              type="color"
              tabIndex={-1}
              aria-hidden
              value={toColorInputValue(color)}
              onChange={(e) => selectColor(e.target.value)}
            />
            <Styled.ToolButton
              icon="palette"
              className="color"
              selected={isCustomColor}
              onClick={openColorPicker}
              iconProps={isCustomColor ? { style: { color } } : undefined}
              data-tooltip="Custom color"
            />
          </Styled.CustomColor>
          <Styled.ToolButton
            icon="colorize"
            className="color"
            selected={tool === 'pick'}
            onClick={() => toggleTool('pick')}
            data-tooltip="Pick a color from the frame"
          />
        </Styled.ToolsSection>

        <Styled.Divider />

        <Styled.ToolsSection>
          <Styled.ToolButton
            icon="undo"
            disabled={!canUndo}
            onClick={() => docKey && store.undo(docKey)}
            data-tooltip="Undo"
            data-shortcut={getPlatformShortcutKey('z', [KeyMode.Ctrl])}
            data-testid="annotation-undo"
          />
          <Styled.ToolButton
            icon="redo"
            disabled={!canRedo}
            onClick={() => docKey && store.redo(docKey)}
            data-tooltip="Redo"
            data-shortcut={getPlatformShortcutKey('z', [KeyMode.Ctrl, KeyMode.Shift])}
            data-testid="annotation-redo"
          />
          <Styled.ToolButton
            icon="delete"
            disabled={!canClear}
            onClick={() => docKey && store.clear(docKey)}
            data-tooltip="Clear this frame"
            data-testid="annotation-clear"
          />
          <Styled.ToolButton
            icon={visible ? 'visibility' : 'visibility_off'}
            onClick={toggleVisible}
            data-tooltip={visible ? 'Hide annotations' : 'Show annotations'}
            data-testid="annotation-visibility"
          />
        </Styled.ToolsSection>
      </Styled.Toolbar>
    </Styled.ToolbarContainer>
  )
}

export default AnnotationTools
