import { Icon } from '@iconify/react'
import { Link } from 'react-router-dom'
import { SupportPage } from '../components/support/SupportPage'

export function NotFoundPage() {
  return (
    <SupportPage
      eyebrow="Not found"
      title="This page does not exist."
      description="The link may be outdated or mistyped. You can return to the analyzer to check an OJT or internship listing."
    >
      <section className="panel empty-panel">
        <Icon icon="ph:warning-circle-duotone" width={28} height={28} aria-hidden="true" />
        <h2>Page not found</h2>
        <p>Use the navigation bar or head back to Analyze to start a fresh check.</p>
        <Link className="button button-primary" to="/analyze">
          Go to Analyze <Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" />
        </Link>
      </section>
    </SupportPage>
  )
}
