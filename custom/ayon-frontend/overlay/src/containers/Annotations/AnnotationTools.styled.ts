import { Button } from '@ynput/ayon-react-components'
import styled from 'styled-components'

export const ToolbarContainer = styled.div`
  width: min-content;
  position: relative;
`

export const Toolbar = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--base-gap-large);
  background-color: var(--md-sys-color-surface-container-high);
  border-radius: var(--border-radius-m);
  padding: 2px;
  width: fit-content;
  margin-bottom: 4px;
`

export const ToolsSection = styled.div`
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 2px;
  user-select: none;
`

export const ToolButton = styled(Button)`
  width: 32px;
  height: 32px;
  padding: 0;
  align-items: center;
  justify-content: center;

  &&.surface {
    background-color: transparent;

    &:hover:not(:disabled) {
      background-color: var(--md-sys-color-surface-container-highest-hover);
    }
  }

  &&.selected,
  &&.selected:hover:not(:disabled) {
    background-color: var(--md-sys-color-primary-container);

    &,
    .icon {
      color: var(--md-sys-color-on-primary-container);
    }
  }

  &.color {
    border-radius: 50%;
  }

  /* a colour keeps its own colour when selected, and gets a ring instead */
  &&.color.selected,
  &&.color.selected:hover:not(:disabled) {
    background-color: transparent;
    outline: 2px solid var(--md-sys-color-primary);
    outline-offset: -2px;
  }
`

export const Color = styled.div`
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid var(--md-sys-color-outline-variant);
`

export const Divider = styled.hr`
  margin: 0;
  border: 0;
  border-top: 1px solid var(--md-sys-color-outline-variant);
  width: 100%;
`

export const Brush = styled.div`
  position: relative;
`

export const BrushPreview = styled.button`
  display: block;
  padding: 0;
  border: 0;
  background: none;
  border-radius: var(--border-radius-m);
  cursor: pointer;

  &:hover,
  &.open {
    background-color: var(--md-sys-color-surface-container-highest-hover);
  }

  svg {
    display: block;
  }
`

/* opens over the media, to the left of the toolbar */
export const SizePopup = styled.div`
  position: absolute;
  top: 0;
  right: calc(100% + 6px);
  display: flex;
  align-items: center;
  gap: var(--base-gap-large);
  padding: 6px 10px;
  background-color: var(--md-sys-color-surface-container-high);
  border-radius: var(--border-radius-m);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
  white-space: nowrap;
  z-index: 10;

  input {
    width: 140px;
    margin: 0;
    accent-color: var(--md-sys-color-primary);
    cursor: pointer;
  }

  .value {
    min-width: 2ch;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
`

export const CustomColor = styled.div`
  position: relative;
  width: 32px;
  height: 32px;
`

/* invisible, under the palette button: only there so the colour picker opens next to it */
export const ColorInput = styled.input`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  opacity: 0;
  pointer-events: none;
`
