import styled from 'styled-components'

// Fills the media it is drawn on. Never set `visibility: visible` here: the player
// hides its annotations while playing by hiding the parent.
export const Container = styled.div`
  position: absolute;
  inset: 0;
  pointer-events: none;
  user-select: none;

  &.hidden {
    visibility: hidden;
  }
`

export const Layer = styled.canvas`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;

  &.active {
    pointer-events: auto;
    touch-action: none;
  }
`

// the drawing of a posted comment
export const SavedLayer = styled.img`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
`
