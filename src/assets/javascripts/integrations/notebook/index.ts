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
  EMPTY,
  Observable,
  distinctUntilChanged,
  map,
  merge,
  share,
  startWith,
  switchMap,
  tap
} from "rxjs"

import { getElements, watchElementAttributes } from "~/browser"
import { h } from "~/utilities"

/* ----------------------------------------------------------------------------
 * Helper types
 * ------------------------------------------------------------------------- */

/**
 * Setup options
 */
interface SetupOptions {
  document$: Observable<Document>      // Document subject
}

/* ----------------------------------------------------------------------------
 * Helper functions
 * ------------------------------------------------------------------------- */

/**
 * Prepare notebook inputs before mounting regular code blocks
 *
 * @param el - Notebook wrapper
 */
function prepareNotebook(el: HTMLElement): void {
  const inputs = getElements(".jp-InputArea-editor .highlight-ipynb > pre", el)
  for (const pre of inputs) {
    if (pre.querySelector(":scope > code"))
      continue

    // Empty cells can still have saved outputs
    if (!pre.textContent?.trim()) {
      pre.closest(".jp-Cell-inputWrapper")?.setAttribute("hidden", "")
      continue
    }

    // Retain the syntax highlighting emitted by Pygments
    const code = h("code")
    while (pre.firstChild)
      code.appendChild(pre.firstChild)
    pre.appendChild(code)

    // Replace the exporter's copy control with the native code toolbar
    const button = pre.closest(".CodeMirror")?.querySelector(".notebook-copy")
    if (button) {
      if (!pre.closest(".no-copy"))
        pre.classList.add("copy")
      button.remove()
    }
  }

  // Keep the prompt direction available to screen readers
  for (const prompt of getElements(".jp-InputPrompt, .jp-OutputPrompt", el)) {
    const match = prompt.textContent?.match(/^(In|Out)\s*(\[[\d\s*]*\]):$/)
    if (match && !prompt.childElementCount)
      prompt.replaceChildren(
        h("span", { class: "md-visually-hidden" }, `${match[1]} `),
        match[2]
      )
  }
}

/**
 * Resolve a custom dark selector, falling back to the configured scheme
 * if the selector is invalid.
 *
 * @param el - Notebook wrapper
 *
 * @returns Dark selector, if valid
 */
function getDarkSelector(el: HTMLElement): string | undefined {
  const selector = el.dataset.jupyterDarkSelector?.trim()
  if (selector) {
    try {
      el.matches(selector)
      return selector
    } catch (error) {
      console.error("Invalid notebook dark_selector:", selector, error)
    }
  }
  return undefined
}

/**
 * Check whether a notebook should use the dark palette
 *
 * @param el - Notebook wrapper
 * @param selector - Custom dark selector
 *
 * @returns Whether the notebook is dark
 */
function isDark(el: HTMLElement, selector?: string): boolean {
  const theme = el.dataset.jupyterTheme
  if (theme === "dark" || theme === "light")
    return theme === "dark"

  if (selector)
    return el.closest(selector) !== null

  const parent = el.closest<HTMLElement>("[data-md-color-scheme]")
  const scheme = el.dataset.jupyterDarkScheme ?? "slate"
  return parent?.dataset.mdColorScheme === scheme
}

/**
 * Watch for changes to each notebook's effective palette
 *
 * @param els - Notebook wrappers on the current page
 *
 * @returns Notebook theme observable
 */
function watchNotebookThemes(
  els: HTMLElement[]
): Observable<{ el: HTMLElement, dark: boolean }> {
  if (!els.length)
    return EMPTY

  // Resolve custom dark selectors for each notebook
  const notebooks = els.map(el => ({ el, selector: getDarkSelector(el) }))

  // Custom selectors can depend on any attribute of an ancestor.
  // Share one observer for all notebooks on the current page.
  const ancestors = new Set<HTMLElement>()
  for (const el of els) {
    let parent: HTMLElement | null = el
    while (parent && !ancestors.has(parent)) {
      ancestors.add(parent)
      parent = parent.parentElement
    }
  }

  // If any notebook has a custom selector, we cannot watch for attributes
  const attributes = notebooks.some(({ selector }) => selector)
    ? undefined
    : [
        "data-md-color-scheme",
        "data-jupyter-theme",
        "data-jupyter-dark-scheme"
      ]

  // Watch for changes to any ancestor's attributes and share the observable
  const changes$ = watchElementAttributes(ancestors, attributes)
    .pipe(share())

  // Emit the effective palette for each notebook whenever any ancestor changes
  return merge(
      ...notebooks.map(({ el, selector }) => changes$
        .pipe(
          startWith(undefined),
          map(() => isDark(el, selector)),
          distinctUntilChanged(),
          map(dark => ({ el, dark }))
        )
    )
  )
}

/* ----------------------------------------------------------------------------
 * Functions
 * ------------------------------------------------------------------------- */

/**
 * Set up notebook cells and synchronize their palettes on navigation
 *
 * @param options - Options
 */
export function setupNotebook({ document$ }: SetupOptions): void {
  document$
    .pipe(
      map(() => getElements(".jupyter-wrapper")),
      tap(els => els.forEach(prepareNotebook)),
      switchMap(watchNotebookThemes)
    )
      .subscribe(({ el, dark }) => {
        for (const target of [el, ...getElements(".jp-Notebook", el)]) {
          target.dataset.jpThemeLight = String(!dark)
          target.dataset.jpThemeName = dark ? "JupyterLab Dark" : "JupyterLab Light"
        }
      })
}
