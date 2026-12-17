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

import {
  Observable,
  Subscription,
  finalize,
  fromEvent,
  ignoreElements,
  map,
  merge,
  switchMap,
  takeUntil,
  tap
} from "rxjs"

import { feature } from "~/_"
import { watchElementSize } from "~/browser"
import {
  Tooltip,
  mountInlineTooltip2
} from "~/components/tooltip2"
import {
  MermaidControlType,
  renderMermaidDialog,
  renderMermaidNavigation
} from "~/templates"
import { h } from "~/utilities"

import { Component } from "../../../_"

import zoomCSS from "./index.css"

/* ----------------------------------------------------------------------------
 * Types
 * ------------------------------------------------------------------------- */

/**
 * Mermaid diagram zoom
 */
export interface MermaidZoom {
  scale: number                        // Current scale
}

/* ----------------------------------------------------------------------------
 * Helper types
 * ------------------------------------------------------------------------- */

/**
 * Rendered Mermaid diagram
 */
export interface MermaidRender {
  svg: string                          // SVG markup
  bindFunctions?: (el: ParentNode) => void // Bind interactions
}

/**
 * Point relative to the diagram host
 */
interface Point {
  x: number                            // Horizontal offset
  y: number                            // Vertical offset
}

/* ----------------------------------------------------------------------------
 * Data
 * ------------------------------------------------------------------------- */

/**
 * Scale bounds - the lower bound fits the diagram to the viewport
 */
const MIN_SCALE = 1
const MAX_SCALE = 8

/**
 * Scale factor applied by the zoom buttons
 */
const STEP = 1.5

/**
 * Distance a pointer must travel before a press turns into panning
 */
const THRESHOLD = 4

/* ----------------------------------------------------------------------------
 * Helper functions
 * ------------------------------------------------------------------------- */

/**
 * Clamp a value to the given bounds
 *
 * @param value - Value
 * @param min - Lower bound
 * @param max - Upper bound
 *
 * @returns Clamped value
 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Normalize wheel delta to pixels
 *
 * @param ev - Wheel event
 * @param el - Element receiving the event
 *
 * @returns Vertical delta in pixels
 */
function getWheelDelta(ev: WheelEvent, el: HTMLElement): number {
  switch (ev.deltaMode) {
    case WheelEvent.DOM_DELTA_LINE: return ev.deltaY * 16
    case WheelEvent.DOM_DELTA_PAGE: return ev.deltaY * el.clientHeight
    default:                        return ev.deltaY
  }
}

/**
 * Render a diagram into a new host element that can be zoomed
 *
 * The diagram is rendered again into its own closed shadow root, so it can be
 * shown in a dialog while the original diagram stays in the page. Identifiers
 * inside the SVG don't collide, as each shadow root has its own scope.
 *
 * @param render - Rendered diagram
 *
 * @returns Host and canvas element
 */
function renderZoomableDiagram(
  { svg, bindFunctions }: MermaidRender
): { host: HTMLElement, canvas: HTMLElement } {
  const host = h("div", { class: "mermaid md-mermaid" })
  const canvas = h("div", { class: "canvas" })
  canvas.innerHTML = svg

  // Create a shadow root, inject diagram and project controls through a slot
  const shadow = host.attachShadow({ mode: "closed" })
  const viewport = h("div", { class: "viewport" }, canvas)
  shadow.append(h("style", {}, zoomCSS), viewport, h("slot"))
  bindFunctions?.(shadow)

  // Render controls into the light DOM of the host
  host.append(renderMermaidNavigation(["zoom-in", "zoom-out", "reset", "close"]))
  return { host, canvas }
}

/* ----------------------------------------------------------------------------
 * Functions
 * ------------------------------------------------------------------------- */

/**
 * Watch zoom of a Mermaid diagram
 *
 * Zooming scales and translates the canvas wrapping the SVG, while a viewport
 * of the size of the host element clips the overflow. As the diagram is shown
 * in a dialog covering the page, the wheel zooms without a modifier key, which
 * is also how browsers report a pinch gesture on a trackpad.
 *
 * @param host - Diagram host element
 * @param canvas - Canvas wrapping the SVG inside the shadow root
 *
 * @returns Mermaid zoom observable
 */
export function watchMermaidZoom(
  host: HTMLElement, canvas: HTMLElement
): Observable<MermaidZoom> {
  return new Observable<MermaidZoom>(observer => {
    const subscription = new Subscription()
    const pointers = new Map<number, Point>()
    let scale = MIN_SCALE, x = 0, y = 0
    let travel = 0, panning = false, suppress = false

    // Compute position relative to the host
    const getPoint = (ev: MouseEvent): Point => {
      const { left, top } = host.getBoundingClientRect()
      return {
        x: ev.clientX - left - host.clientLeft,
        y: ev.clientY - top  - host.clientTop
      }
    }

    // Keep the scaled canvas covering the host, so it can't get lost
    const render = () => {
      const w = host.clientWidth  - canvas.offsetWidth  * scale
      const h = host.clientHeight - canvas.offsetHeight * scale
      x = clamp(x, Math.min(0, w), Math.max(0, w))
      y = clamp(y, Math.min(0, h), Math.max(0, h))
      canvas.style.transform = scale === MIN_SCALE
        ? ""
        : `translate(${x}px, ${y}px) scale(${scale})`
      host.toggleAttribute("data-md-zoomed", scale > MIN_SCALE)
      observer.next({ scale })
    }

    // Scale by the given factor, keeping the given point in place
    const zoom = (factor: number, { x: px, y: py }: Point) => {
      let next = clamp(scale * factor, MIN_SCALE, MAX_SCALE)
      if (Math.abs(next - MIN_SCALE) < 1e-3)
        next = MIN_SCALE
      x = px - (px - x) * next / scale
      y = py - (py - y) * next / scale
      scale = next
      render()
    }

    // Compute the center of the host
    const center = (): Point => ({
      x: host.clientWidth  / 2,
      y: host.clientHeight / 2
    })

    // Handle controls
    for (const button of host.querySelectorAll<HTMLElement>("button"))
      subscription.add(fromEvent(button, "click").subscribe(() => {
        switch (button.dataset.mdType as MermaidControlType) {
          case "zoom-in":  return zoom(STEP, center())
          case "zoom-out": return zoom(1 / STEP, center())
          case "reset":    return zoom(MIN_SCALE / scale, center())
        }
      }))

    // Handle wheel and trackpad pinch
    subscription.add(
      fromEvent<WheelEvent>(host, "wheel", { passive: false })
        .subscribe(ev => {
          ev.preventDefault()
          const delta = clamp(getWheelDelta(ev, host), -100, 100)
          zoom(Math.exp(-delta / 300), getPoint(ev))
        })
    )

    // Handle start of drag and pinch
    subscription.add(
      fromEvent<PointerEvent>(host, "pointerdown").subscribe(ev => {
        suppress = false
        if ((ev.target as Element).closest("nav"))
          return
        if (ev.pointerType === "mouse" && ev.button !== 0)
          return
        pointers.set(ev.pointerId, getPoint(ev))
        if (pointers.size === 1) {
          travel  = 0
          panning = false
        }
      })
    )

    // Handle drag to pan and pinch to zoom
    subscription.add(
      fromEvent<PointerEvent>(host, "pointermove").subscribe(ev => {
        const prev = pointers.get(ev.pointerId)
        if (!prev)
          return

        // Update pointer position
        const curr = getPoint(ev)
        pointers.set(ev.pointerId, curr)

        // Two pointers: scale by the change of distance around the midpoint
        if (pointers.size === 2) {
          const [other] = [...pointers]
            .filter(([id]) => id !== ev.pointerId)
            .map(([, point]) => point)
          const before = Math.hypot(prev.x - other.x, prev.y - other.y)
          const after  = Math.hypot(curr.x - other.x, curr.y - other.y)
          panning = true
          if (before > 0)
            zoom(after / before, {
              x: (curr.x + other.x) / 2,
              y: (curr.y + other.y) / 2
            })

        // One pointer: pan once it traveled far enough
        } else if (pointers.size === 1 && scale > MIN_SCALE) {
          travel += Math.hypot(curr.x - prev.x, curr.y - prev.y)
          if (!panning && travel < THRESHOLD)
            return
          if (!panning) {
            panning = true
            host.setPointerCapture(ev.pointerId)
            host.setAttribute("data-md-panning", "")
          }
          x += curr.x - prev.x
          y += curr.y - prev.y
          render()
        }
      })
    )

    // Handle end of drag and pinch
    subscription.add(
      merge(
        fromEvent<PointerEvent>(host, "pointerup"),
        fromEvent<PointerEvent>(host, "pointercancel")
      )
        .subscribe(ev => {
          if (!pointers.delete(ev.pointerId) || pointers.size)
            return
          host.removeAttribute("data-md-panning")
          suppress = panning
          panning  = false
        })
    )

    // Don't treat the end of panning as a click on the diagram
    subscription.add(
      fromEvent(host, "click", { capture: true }).subscribe(ev => {
        if (!suppress)
          return
        suppress = false
        ev.preventDefault()
        ev.stopPropagation()
      })
    )

    // Keep the canvas within bounds when the host is resized
    subscription.add(watchElementSize(host).subscribe(() => render()))
    return () => subscription.unsubscribe()
  })
}

/**
 * Mount zoom for a Mermaid diagram
 *
 * The diagram in the page only gets a button to expand it, as zooming within
 * the bounds of the diagram leaves too little room to make out the details.
 * The button opens a modal dialog across the entire viewport, which fits the
 * diagram to the screen, and can be zoomed and panned from there. Closing the
 * dialog, also via the escape key, removes it again.
 *
 * Controls are rendered into the light DOM of the host and projected through a
 * slot, so they can be styled like all other controls, while the diagram stays
 * in its closed shadow root.
 *
 * @param el - Diagram host element
 * @param render - Rendered diagram
 *
 * @returns Mermaid zoom component observable
 */
export function mountMermaidZoom(
  el: HTMLElement, render: MermaidRender
): Observable<Component<MermaidZoom | Tooltip>> {
  const nav = renderMermaidNavigation(["expand"])
  const button = nav.firstElementChild as HTMLElement
  el.classList.add("md-mermaid")
  el.append(nav)

  // Mount tooltip, if enabled - the dialog's controls use their native titles,
  // as tooltips are rendered into the page, which the modal dialog covers
  const tooltips$ = feature("content.tooltips")
    ? [mountInlineTooltip2(button, { viewport$ })]
    : []

  // Open dialog on click and zoom until it is closed
  const zoom$ = fromEvent(button, "click")
    .pipe(
      switchMap(() => {
        const { host, canvas } = renderZoomableDiagram(render)
        const dialog = renderMermaidDialog(host) as HTMLDialogElement
        document.body.append(dialog)
        dialog.showModal()

        // Close dialog via close button, and never scroll the page beneath
        const close = host.querySelector("[data-md-type=close]")!
        return merge(
          fromEvent(close, "click")
            .pipe(
              tap(() => dialog.close()),
              ignoreElements()
            ),
          fromEvent(dialog, "wheel", { passive: false })
            .pipe(
              tap(ev => ev.preventDefault()),
              ignoreElements()
            ),
          watchMermaidZoom(host, canvas)
        )
          .pipe(
            takeUntil(fromEvent(dialog, "close")),
            finalize(() => dialog.remove())
          )
      }),
      map(state => ({ ref: el, ...state }))
    )

  // Create and return component
  return merge(zoom$, ...tooltips$)
}
