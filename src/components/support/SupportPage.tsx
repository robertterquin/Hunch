import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface Breadcrumb {
  label: string
  to: string
  current: string
}

interface SupportPageProps {
  breadcrumb?: Breadcrumb
  title: string
  description: string
  actions?: ReactNode
  children?: ReactNode
  className?: string
}

export function SupportPage({ breadcrumb, title, description, actions, children, className = '' }: SupportPageProps) {
  return (
    <div className={`page-stack support-page${className ? ` ${className}` : ''}`}>
      <section className="page-heading">
        <div>
          {breadcrumb && (
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <Link to={breadcrumb.to}>{breadcrumb.label}</Link>
              <span aria-hidden="true">/</span>
              <span>{breadcrumb.current}</span>
            </nav>
          )}
          <h1>{title}</h1>
          <p className="page-intro">{description}</p>
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </section>
      {children}
    </div>
  )
}
