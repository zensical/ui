/*
 * Copyright (c) 2025-2026 Zensical and contributors
 *
 * SPDX-License-Identifier: MIT
 * Third-party contributions licensed under DCO
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to
 * deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
 * sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NON-INFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
 * FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
 * IN THE SOFTWARE.
 */

import { Translation, translation } from "~/_"
import { h } from "~/utilities"

/* ----------------------------------------------------------------------------
 * Helper types
 * ------------------------------------------------------------------------- */

/**
 * Mermaid diagram control type
 */
export type MermaidControlType =
  | "expand"
  | "zoom-in"
  | "zoom-out"
  | "reset"
  | "close"

/* ----------------------------------------------------------------------------
 * Data
 * ------------------------------------------------------------------------- */

/**
 * Mermaid diagram control translations
 */
const labels: Record<MermaidControlType, Translation> = {
  "expand":   "mermaid.expand",
  "zoom-in":  "mermaid.zoom.in",
  "zoom-out": "mermaid.zoom.out",
  "reset":    "mermaid.zoom.reset",
  "close":    "mermaid.close"
}

/* ----------------------------------------------------------------------------
 * Functions
 * ------------------------------------------------------------------------- */

/**
 * Render a control for Mermaid diagrams
 *
 * @param type - Control type
 *
 * @returns Element
 */
export function renderMermaidControl(
  type: MermaidControlType
): HTMLElement {
  return (
    <button
      class="md-mermaid__button"
      type="button"
      title={translation(labels[type])}
      data-md-type={type}
    ></button>
  )
}

/**
 * Render navigation for Mermaid diagram controls
 *
 * @param types - Control types
 *
 * @returns Element
 */
export function renderMermaidNavigation(
  types: MermaidControlType[]
): HTMLElement {
  return (
    <nav class="md-mermaid__nav">
      {types.map(renderMermaidControl)}
    </nav>
  )
}

/**
 * Render dialog showing a Mermaid diagram across the entire viewport
 *
 * @param host - Diagram host element
 *
 * @returns Element
 */
export function renderMermaidDialog(host: HTMLElement): HTMLElement {
  return (
    <dialog class="md-mermaid__dialog">{host}</dialog>
  )
}
