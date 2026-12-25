import { Icon } from '@iconify/react'

export function RouteErrorView() {
  return (
    <div className="app-shell">
      <main className="app-main" id="main-content" tabIndex={-1}>
        <div className="page-stack support-page">
          <section className="page-heading">
            <div>
              <p className="eyebrow">Unexpected error</p>
              <h1>Something went wrong loading this page.</h1>
              <p className="page-intro">
                A network interruption or recent update may have prevented this screen from loading. Reload to try again.
              </p>
            </div>
          </section>
          <section className="panel empty-panel">
            <Icon icon="ph:warning-circle-duotone" width={28} height={28} aria-hidden="true" />
            <h2>Unable to display this view</h2>
            <p>Your browser session is intact. Reload the page or return to the analyzer.</p>
            <div className="button-row" style={{ justifyContent: 'center' }}>
              <button className="button button-primary" type="button" onClick={() => window.location.reload()}>
                <Icon icon="ph:arrow-counter-clockwise" width={16} height={16} aria-hidden="true" />
                Reload page
              </button>
              <a className="button button-secondary" href="/analyze">
                Go to Analyze
              </a>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
