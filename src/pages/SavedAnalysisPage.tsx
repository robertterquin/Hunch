import { useState } from 'react'
import { Icon } from '@iconify/react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnalysisReportView } from '../components/AnalysisReportView'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { SupportPage } from '../components/support/SupportPage'
import { formatDate, reportTitle } from '../data/supportContent'
import { useAppState } from '../app/stateContext'

export function SavedAnalysisPage() {
  const { analysisId } = useParams()
  const navigate = useNavigate()
  const { savedReports, deleteReport, toggleChecklistItem, user, isSupabaseConfigured, isAuthLoading } = useAppState()
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  if (isSupabaseConfigured && !user && !isAuthLoading) {
    return (
      <SupportPage breadcrumb={{ label: 'Saved', to: '/saved', current: 'Report' }} title="Sign in required" description="Saved reports are private to your account.">
        <section className="panel empty-panel">
          <Icon icon="ph:lock-simple-duotone" width={28} height={28} aria-hidden="true" />
          <h2>Sign in to open this report.</h2>
          <p>Sign in to view or manage reports saved privately to your account.</p>
          <Link className="button button-primary" to="/auth/sign-in">Sign in to continue <Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" /></Link>
        </section>
      </SupportPage>
    )
  }

  if (isSupabaseConfigured && isAuthLoading) {
    return (
      <SupportPage breadcrumb={{ label: 'Saved', to: '/saved', current: 'Report' }} title="Loading report" description="Checking your account before loading private report data.">
        <section className="panel empty-panel">
          <Icon icon="ph:magnifying-glass-duotone" width={28} height={28} aria-hidden="true" />
          <h2>Loading saved report</h2>
          <p>Hunch is loading your private report details.</p>
        </section>
      </SupportPage>
    )
  }

  const report = savedReports.find((item) => item.id === analysisId)
  if (!report) return <SupportPage breadcrumb={{ label: 'Saved', to: '/saved', current: 'Not found' }} title="Report not found" description="This private report may have been deleted or is not available in the current session."><section className="panel empty-panel"><Icon icon="ph:warning-circle-duotone" width={28} height={28} aria-hidden="true" /><h2>That report is unavailable.</h2><Link className="button button-primary" to="/saved">Back to Saved</Link></section></SupportPage>

  const confirmDelete = async () => {
    setIsDeleteDialogOpen(false)
    setDeleteError('')
    setIsDeleting(true)
    const result = await deleteReport(report.id)
    setIsDeleting(false)
    if (result.error) {
      setDeleteError(result.error)
      return
    }
    navigate('/saved', { replace: true })
  }

  const title = reportTitle(report)
  const handleEditAndRecheck = () => {
    navigate('/analyze', {
      state: {
        editReport: {
          text: report.originalText,
          sourceType: report.sourceType,
          title,
        },
      },
    })
  }

  return <>
    <SupportPage breadcrumb={{ label: 'Saved', to: '/saved', current: title }} title={title} description={`Saved ${formatDate(report.createdAt)}`} actions={<Link className="button button-secondary" to="/saved"><Icon icon="ph:arrow-left" width={16} height={16} aria-hidden="true" />Back to Saved</Link>}>
      {deleteError && <div className="notice notice-error" role="alert"><Icon icon="ph:warning-circle" width={16} height={16} aria-hidden="true" />{deleteError}</div>}
      <div className="detail-actions"><button className="button button-danger-outline" type="button" onClick={() => setIsDeleteDialogOpen(true)} disabled={isDeleting}><Icon icon="ph:trash" width={16} height={16} aria-hidden="true" />{isDeleting ? 'Deleting...' : 'Delete report'}</button><Link className="button button-secondary" to={`/compare?ids=${report.id}`}><Icon icon="ph:check-square" width={16} height={16} aria-hidden="true" />Compare reports</Link></div>
      <AnalysisReportView key={report.id} report={report} onToggleChecklist={(checklistId) => toggleChecklistItem(report.id, checklistId)} onEditAndRecheck={handleEditAndRecheck} />
    </SupportPage>
    <ConfirmDialog open={isDeleteDialogOpen} title="Delete this report?" description="This private report and its saved checklist progress will be permanently removed." confirmLabel="Delete report" danger onCancel={() => setIsDeleteDialogOpen(false)} onConfirm={() => void confirmDelete()} />
  </>
}
