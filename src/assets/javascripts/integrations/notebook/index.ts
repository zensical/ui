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

import type { Observable } from "rxjs"

/** Notebook theme state is synchronized with the site's palette. */
export function setupNotebookTheming(
  { document$ }: { document$: Observable<Document> }
): void {
  let update = () => {}
  const observer = new MutationObserver(() => update())

  document$.subscribe(() => {
    observer.disconnect()
    const notebooks = Array.from(
      document.querySelectorAll<HTMLElement>(".jupyter-wrapper")
    ).map(wrapper => {
      let selector = wrapper.dataset.jupyterDarkSelector?.trim() ?? ""
      if (selector) {
        try {
          wrapper.matches(selector)
        } catch (error) {
          console.error("Invalid notebook dark_selector:", selector, error)
          selector = ""
        }
      }
      return { wrapper, selector }
    })

    update = () => {
      for (const { wrapper, selector } of notebooks) {
        const theme = wrapper.dataset.jupyterTheme
        const scheme = wrapper.closest("[data-md-color-scheme]")
          ?.getAttribute("data-md-color-scheme")
        const dark = theme === "dark" || theme !== "light" && (
          selector
            ? wrapper.closest(selector) !== null
            : scheme === (wrapper.dataset.jupyterDarkScheme ?? "slate")
        )
        const light = dark ? "false" : "true"
        const name = dark ? "JupyterLab Dark" : "JupyterLab Light"
        for (const element of [
          wrapper,
          ...Array.from(wrapper.querySelectorAll<HTMLElement>(".jp-Notebook"))
        ]) {
          // Unchanged attributes are retained so observer callbacks settle.
          if (element.getAttribute("data-jp-theme-light") !== light)
            element.setAttribute("data-jp-theme-light", light)
          if (element.getAttribute("data-jp-theme-name") !== name)
            element.setAttribute("data-jp-theme-name", name)
        }
      }
    }
    update()

    // Ancestor attributes are observed for custom class and attribute
    // selectors. Observers for detached pages are removed on navigation.
    const ancestors = new Set<Element>()
    for (const { wrapper } of notebooks)
      for (let element: Element | null = wrapper; element; element = element.parentElement)
        ancestors.add(element)
    for (const element of ancestors)
      observer.observe(element, { attributes: true })
  })
}
