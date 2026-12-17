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

import "focus-visible";

import {
  EMPTY,
  NEVER,
  Observable,
  Subject,
  catchError,
  combineLatest,
  defer,
  delay,
  filter,
  fromEvent,
  map,
  merge,
  mergeWith,
  shareReplay,
  switchMap,
} from "rxjs";

import { configuration, feature } from "./_";
import {
  at,
  getActiveElement,
  getOptionalElement,
  getToggle,
  requestJSON,
  setLocation,
  setToggle,
  watchDocument,
  watchKeyboard,
  watchLocation,
  watchLocationTarget,
  watchMedia,
  watchPrint,
  watchScript,
  watchToggle,
  watchViewport,
} from "./browser";
import {
  getComponentElement,
  getComponentElements,
  mountAnnounce,
  mountBackToTop,
  mountConsent,
  mountContent,
  mountDialog,
  mountHeader,
  mountHeaderTitle,
  mountPalette,
  mountProgress,
  mountSearch,
  mountSearchHighlight,
  mountSidebar,
  mountSource,
  mountTableOfContents,
  mountTabs,
  SearchIndex,
  watchHeader,
  watchMain,
} from "./components";
import {
  fetchSitemap,
  setupAlternate,
  setupClipboardJS,
  setupInstantNavigation,
  setupNotebook,
  setupRedirects,
  setupVersionSelector,
} from "./integrations";
import { patchEllipsis, patchIndeterminate, patchScrollfix } from "./patches";
import "./polyfills";

/* ----------------------------------------------------------------------------
 * Functions - @todo refactor
 * ------------------------------------------------------------------------- */

/**
 * Fetch search index
 *
 * @returns Search index observable
 */
function fetchSearchIndex(): Observable<SearchIndex> {
  if (location.protocol === "file:") {
    return watchScript(`${new URL("search.js", config.base)}`).pipe(
      // @ts-ignore - @todo fix typings
      map(() => __index),
      catchError(() => NEVER),
      shareReplay(1),
    );
  } else {
    return requestJSON<SearchIndex>(new URL("search.json", config.base));
  }
}

/* ----------------------------------------------------------------------------
 * Application
 * ------------------------------------------------------------------------- */

// Yay, JavaScript is available
document.documentElement.classList.remove("no-js");
document.documentElement.classList.add("js");

// Set up navigation observables and subjects
const document$ = watchDocument();
const location$ = watchLocation();
const target$ = watchLocationTarget(location$);
const keyboard$ = watchKeyboard();

// Set up media observables
const viewport$ = watchViewport();
const tablet$ = watchMedia("(min-width: 60em)");
const screen$ = watchMedia("(min-width: 76.25em)");
const print$ = watchPrint();

// Retrieve search index, if search is enabled
const config = configuration();
const index$ = getOptionalElement(".md-search") ? fetchSearchIndex() : NEVER;

// Set up redirects
setupRedirects({ location$ });

// Set up Clipboard.js integration
const alert$ = new Subject<string>();
setupClipboardJS({ alert$ });

// Set up language selector
setupAlternate({ document$ });

// Prepare notebook cells before mounting code blocks
setupNotebook({ document$ });

// Set up progress indicator
const progress$ = new Subject<number>();

// Set up sitemap for instant navigation and previews
const sitemap$ = fetchSitemap(config.base);

// Set up instant navigation, if enabled
if (feature("navigation.instant"))
  setupInstantNavigation({
    sitemap$,
    location$,
    viewport$,
    progress$,
  }).subscribe(document$);

// Set up version selector
if (config.version?.provider === "mike") setupVersionSelector({ document$ });

// Always close drawer and search on navigation
merge(location$, target$)
  .pipe(delay(125))
  .subscribe(() => {
    setToggle("drawer", false);
    setToggle("search", false);
  });

// Set up drawer toggle button
const label = getOptionalElement<HTMLLabelElement>(".md-header [for=__drawer]");
const drawer = label ? document.createElement("button") : undefined;
if (drawer && label) {
  for (const { name, value } of Array.from(label.attributes))
    if (name !== "for") drawer.setAttribute(name, value);
  drawer.type = "button";
  drawer.dataset.mdComponent = "drawer";
  drawer.append(...Array.from(label.childNodes));
  label.replaceWith(drawer);

  // Toggle drawer when clicking on button
  fromEvent(drawer, "click").subscribe(() =>
    setToggle("drawer", !getToggle("drawer")),
  );

  // Close drawer when clicking on overlay
  const overlay = getOptionalElement(".md-overlay");
  if (overlay)
    fromEvent(overlay, "click").subscribe((ev) => {
      ev.preventDefault();
      setToggle("drawer", false);
      drawer.focus();
    });

  // Keep drawer accessible across page and viewport changes
  document$
    .pipe(
      map(() => getOptionalElement(".md-sidebar--primary")),
      switchMap((el) => el
        ? combineLatest([watchToggle("drawer"), screen$]).pipe(
            map(([active, screen]) => ({ el, active, screen })),
          )
        : EMPTY,
      ),
    )
      .subscribe(({ el, active, screen }) => {
        el.id ||= "__nav";
        const hidden = !active && !screen;
        if (hidden && el.contains(getActiveElement() ?? null)) drawer.focus();
        el.inert = hidden;
        drawer.setAttribute("aria-controls", el.id);
        drawer.setAttribute("aria-expanded", `${active}`);
      });
}

// Set up global keyboard handlers
keyboard$
  .pipe(filter(({ mode, meta }) => mode === "global" && !meta))
  .subscribe((key) => {
    switch (key.type) {
      // Go to previous page
      case ",":
      case "p":
        const prev = document.querySelector("link[rel=prev]");
        if (prev instanceof HTMLLinkElement) setLocation(prev);
        break;

      // Go to next page
      case ".":
      case "n":
        const next = document.querySelector("link[rel=next]");
        if (next instanceof HTMLLinkElement) setLocation(next);
        break;

      // Open search
      case "/":
        const el = document.querySelector("[data-md-component=search] button");
        if (el instanceof HTMLButtonElement) {
          el.click();
          key.claim();
        }
        break;

      // Expand navigation, see https://bit.ly/3ZjG5io
      case "Enter":
        const active = getActiveElement();
        if (active instanceof HTMLLabelElement) active.click();
        break;

      // Close navigation drawer
      case "Escape":
        if (getToggle("drawer")) {
          setToggle("drawer", false);
          drawer?.focus();
          key.claim();
        }
    }
  });

// Set up patches
patchEllipsis({ viewport$, document$ });
patchIndeterminate({ document$, tablet$ });
patchScrollfix({ document$ });

// Set up header and main area observable
const header$ = watchHeader(getComponentElement("header"), { viewport$ });
const main$ = document$.pipe(
  map(() => getComponentElement("main")),
  switchMap((el) => watchMain(el, { viewport$, header$ })),
  shareReplay(1),
);

// Set up control component observables
const control$ = merge(
  // Consent
  ...getComponentElements("consent").map((el) => mountConsent(el, { target$ })),

  // Dialog
  ...getComponentElements("dialog").map((el) => mountDialog(el, { alert$ })),

  // Color palette
  ...getComponentElements("palette").map((el) => mountPalette(el)),

  // Progress bar
  ...getComponentElements("progress").map((el) =>
    mountProgress(el, { progress$ }),
  ),

  // Search
  ...getComponentElements("search").map((el) => mountSearch(el, { index$ })),

  // Repository information
  ...getComponentElements("source").map((el) => mountSource(el)),
);

// Set up content component observables
const content$ = defer(() =>
  merge(
    // Announcement bar
    ...getComponentElements("announce").map((el) => mountAnnounce(el)),

    // Content
    ...getComponentElements("content").map((el) =>
      mountContent(el, { sitemap$, viewport$, target$, print$ }),
    ),

    // Search highlighting
    ...getComponentElements("content").map((el) =>
      feature("search.highlight")
        ? mountSearchHighlight(el, { index$, location$ })
        : EMPTY,
    ),

    // Header
    ...getComponentElements("header").map((el) =>
      mountHeader(el, { viewport$, header$, main$ }),
    ),

    // Header title
    ...getComponentElements("header-title").map((el) =>
      mountHeaderTitle(el, { viewport$, header$ }),
    ),

    // Sidebar
    ...getComponentElements("sidebar").map((el) =>
      el.getAttribute("data-md-type") === "navigation"
        ? at(screen$, () => mountSidebar(el, { viewport$, header$, main$ }))
        : at(tablet$, () => mountSidebar(el, { viewport$, header$, main$ })),
    ),

    // Navigation tabs
    ...getComponentElements("tabs").map((el) =>
      mountTabs(el, { viewport$, header$ }),
    ),

    // Table of contents
    ...getComponentElements("toc").map((el) =>
      mountTableOfContents(el, {
        viewport$,
        header$,
        main$,
        target$,
      }),
    ),

    // Back-to-top button
    ...getComponentElements("top").map((el) =>
      mountBackToTop(el, { viewport$, header$, main$, target$ }),
    ),
  ),
);

// Set up component observables
const component$ = document$.pipe(
  switchMap(() => content$),
  mergeWith(control$),
  shareReplay(1),
);

// Subscribe to all components
component$.subscribe();

/* ----------------------------------------------------------------------------
 * Exports
 * ------------------------------------------------------------------------- */

window.document$ = document$; // Document observable
window.location$ = location$; // Location subject
window.target$ = target$; // Location target observable
window.keyboard$ = keyboard$; // Keyboard observable
window.viewport$ = viewport$; // Viewport observable
window.tablet$ = tablet$; // Media tablet observable
window.screen$ = screen$; // Media screen observable
window.print$ = print$; // Media print observable
window.alert$ = alert$; // Alert subject
window.progress$ = progress$; // Progress indicator subject
window.component$ = component$; // Component observable
