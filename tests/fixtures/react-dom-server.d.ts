/**
 * Minimal typing for `react-dom/server` used by the settings-tab render
 * tests. The package ships no declarations and `@types/react-dom` is not a
 * dependency of this standalone plugin, so the one function the tests call is
 * declared here (the runtime module resolves normally under Node).
 */

declare module 'react-dom/server' {
  import type { ReactElement } from 'react'

  export function renderToStaticMarkup(element: ReactElement): string
}
