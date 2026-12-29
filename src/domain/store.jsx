import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { api, apiEnabled, getToken, setToken } from '../lib/api.js'
import { connectWorkspaceLive } from '../lib/live.js'
import { createSeed } from './seed.js'
import { ensureApprovedCosts, ensureDocumentFlows, ensurePaymentProgress, ensureRecurrentPaymentInstances, ensureRequestComments, ensureRequestOfficers, ensureScheduledRequestPayments, reducer } from './reducer.js'
import { ensureUncategorizedProject } from './projects.js'
import { withVendorDefaults } from './vendors.js'

const KEY = 'hydroferric.procurement.v2'
const StoreContext = createContext(null)

function withSavedRequests(state) {
  return ensurePaymentProgress(ensureRecurrentPaymentInstances(ensureApprovedCosts(ensureDocumentFlows(ensureScheduledRequestPayments(ensureRequestOfficers(ensureRequestComments(ensureUncategorizedProject({
    ...state,
    suppliers: (state.suppliers || []).map(withVendorDefaults),
    requests: (state.requests || []).map((request) => (
      request.status === 'draft' ? { ...request, status: 'saved' } : request
    )),
  }))))))))
}

function withSupplierAccounts(state, seedSuppliers) {
  const seeded = Object.fromEntries((seedSuppliers || []).map((supplier) => [supplier.id, supplier]))
  return {
    ...state,
    suppliers: (state.suppliers || []).map((supplier) => {
      const fallback = seeded[supplier.id] || {}
      return withVendorDefaults({
        ...supplier,
        bankName: supplier.bankName || fallback.bankName || '',
        accountName: supplier.accountName || fallback.accountName || '',
        accountNumber: supplier.accountNumber || fallback.accountNumber || '',
        bankCode: supplier.bankCode || fallback.bankCode || '',
      })
    }),
  }
}

function loadLocalState() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed?.version === 1 && Array.isArray(parsed.users) && Array.isArray(parsed.requests) && parsed.policy) {
        const seed = createSeed()
        return { ...withSavedRequests(withSupplierAccounts(parsed, seed.suppliers)), flash: null }
      }
    }
  } catch {
    /* A damaged local record falls back to an empty workspace. */
  }
  return { ...createSeed(), flash: null }
}

function deskOnlyState(users) {
  return {
    version: 1,
    sessionUserId: null,
    policy: {},
    counters: {},
    users: users || [],
    projects: [],
    suppliers: [],
    requests: [],
    quotations: [],
    orders: [],
    invoices: [],
    verifications: [],
    schedules: [],
    payments: [],
    notifications: [],
    dismissals: [],
    audit: [],
    flash: null,
  }
}

function LocalStoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, null, loadLocalState)

  useEffect(() => {
    const { flash, ...rest } = state
    void flash
    try {
      localStorage.setItem(KEY, JSON.stringify(rest))
    } catch {
      /* The workspace still runs if the browser refuses the write. */
    }
  }, [state])

  useEffect(() => {
    if (!state.flash) return undefined
    const timer = window.setTimeout(() => dispatch({ type: 'clear-flash' }), 5200)
    return () => window.clearTimeout(timer)
  }, [state.flash])

  const apiSurface = useMemo(
    () => ({
      login: (email, password) => {
        const next = reducer(state, { type: 'login', email, password })
        dispatch({ type: 'login', email, password })
        return next.sessionUserId ? next : null
      },
      logout: () => dispatch({ type: 'logout' }),
      readNotifications: () => dispatch({ type: 'read-notifications' }),
      readNotification: (id) => dispatch({ type: 'read-notification', id }),
      dismissItem: (payload) => dispatch({ type: 'dismiss-item', ...payload }),
      saveRequest: (request) => dispatch({ type: 'save-request', request }),
      submitRequest: (id) => dispatch({ type: 'submit-request', id }),
      decideRequest: (id, decision, comment) => dispatch({ type: 'decide-request', id, decision, comment }),
      comment: (id, comment) => dispatch({ type: 'comment', id, comment }),
      addQuotation: (quotation) => dispatch({ type: 'add-quotation', quotation }),
      recommendQuotation: (requestId, quotationId, justification) =>
        dispatch({ type: 'recommend-quotation', requestId, quotationId, justification }),
      decideQuotation: (requestId, decision, comment) => dispatch({ type: 'decide-quotation', requestId, decision, comment }),
      revisePo: (payload) => dispatch({ type: 'revise-po', ...payload }),
      decideIncrease: (id, decision, comment) => dispatch({ type: 'decide-increase', id, decision, comment }),
      cancelPo: (id, reason) => dispatch({ type: 'cancel-po', id, reason }),
      saveSupplier: (supplier) => dispatch({ type: 'save-supplier', supplier }),
      setVendorStatus: (id, status, reason) => dispatch({ type: 'set-vendor-status', id, status, reason }),
      deleteVendor: (id) => dispatch({ type: 'delete-vendor', id }),
      reviewVendor: (payload) => dispatch({ type: 'review-vendor', ...payload }),
      saveInvoice: (invoice) => dispatch({ type: 'save-invoice', invoice }),
      resolveInvoice: (id, decision, comment) => dispatch({ type: 'resolve-invoice', id, decision, comment }),
      saveVerification: (payload) => dispatch({ type: 'save-verification', ...payload }),
      createSchedule: (payload) => dispatch({ type: 'create-schedule', ...payload }),
      updateSchedule: (id, lines) => dispatch({ type: 'update-schedule', id, lines }),
      submitSchedule: (id) => dispatch({ type: 'submit-schedule', id }),
      decideSchedule: (id, decision, comment) => dispatch({ type: 'decide-schedule', id, decision, comment }),
      confirmPayment: (payload) => dispatch({ ...payload, type: 'confirm-payment' }),
      notifySupplier: (id) => dispatch({ type: 'notify-supplier', id }),
      closeRequest: (payload) => dispatch({ type: 'close-request', ...(typeof payload === 'string' ? { id: payload } : payload) }),
      saveProject: (project) => dispatch({ type: 'save-project', project }),
      deleteProject: (projectId) => dispatch({ type: 'delete-project', projectId }),
      deleteRequest: (requestId) => dispatch({ type: 'delete-request', requestId }),
      projectUpdate: (id, text) => dispatch({ type: 'project-update', id, text }),
      addProjectDocument: (payload) => dispatch({ ...payload, type: 'add-project-document' }),
      addRequestFlowStep: (requestId, label, description) => dispatch({ type: 'add-request-flow-step', requestId, label, description }),
      removeRequestFlowStep: (requestId, stepId) => dispatch({ type: 'remove-request-flow-step', requestId, stepId }),
      reorderRequestFlowStep: (requestId, stepId, direction) => dispatch({ type: 'reorder-request-flow-step', requestId, stepId, direction }),
      assignDocumentApprover: (requestId, stepId, approverId) => dispatch({ type: 'assign-document-approver', requestId, stepId, approverId }),
      approveDocument: (projectId, documentId) => dispatch({ type: 'approve-document', projectId, documentId }),
      rejectDocument: (projectId, documentId, reason) => dispatch({ type: 'reject-document', projectId, documentId, reason }),
      approveFlowStep: (projectId, requestId, stepId) => dispatch({ type: 'approve-flow-step', projectId, requestId, stepId }),
      rejectFlowStep: (projectId, requestId, stepId, reason) => dispatch({ type: 'reject-flow-step', projectId, requestId, stepId, reason }),
      deleteDocument: (projectId, documentId) => dispatch({ type: 'delete-document', projectId, documentId }),
      setMobilizationPayment: (projectId, documentId, paymentStatus) => dispatch({ type: 'set-mobilization-payment', projectId, documentId, paymentStatus }),
      addMobilizationReceipt: (payload) => dispatch({ ...payload, type: 'add-mobilization-receipt' }),
      addRequestComment: (requestId, text) => dispatch({ type: 'add-request-comment', requestId, text }),
      resolveRequestComment: (requestId, commentId, resolutionNote) => dispatch({ type: 'resolve-request-comment', requestId, commentId, resolutionNote }),
      hideRequestComment: (requestId, commentId) => dispatch({ type: 'hide-request-comment', requestId, commentId }),
      archiveRequestComment: (requestId, commentId, archived = true) => dispatch({ type: 'archive-request-comment', requestId, commentId, archived }),
      addDocumentComment: (projectId, documentId, text) => dispatch({ type: 'add-document-comment', projectId, documentId, text }),
      resolveDocumentComment: (projectId, documentId, commentId, resolutionNote) => dispatch({ type: 'resolve-document-comment', projectId, documentId, commentId, resolutionNote }),
      hideDocumentComment: (projectId, documentId, commentId) => dispatch({ type: 'hide-document-comment', projectId, documentId, commentId }),
      archiveDocumentComment: (projectId, documentId, commentId, archived = true) => dispatch({ type: 'archive-document-comment', projectId, documentId, commentId, archived }),
      archiveCommentMonth: (month) => dispatch({ type: 'archive-comment-month', month }),
      designateStage: (payload) => dispatch({ type: 'designate-stage', ...payload }),
      flagRecord: (payload) => dispatch({ type: 'flag-record', ...payload }),
      unflagRecord: (payload) => dispatch({ type: 'unflag-record', ...payload }),
      requestFlag: (payload) => dispatch({ type: 'request-flag', ...payload }),
      ignoreFlagRequest: (requestId, flagRequestId) => dispatch({ type: 'ignore-flag-request', requestId, flagRequestId }),
      requestEdit: (payload) => dispatch({ type: 'request-edit', ...payload }),
      approveEditRequest: (requestId, editRequestId) => dispatch({ type: 'approve-edit-request', requestId, editRequestId }),
      ignoreEditRequest: (requestId, editRequestId) => dispatch({ type: 'ignore-edit-request', requestId, editRequestId }),
      archiveFlaggedRequest: (requestId, note = '') => dispatch({ type: 'archive-flagged-request', requestId, note }),
      setOperationalStatus: (requestId, status, note = '') => dispatch({ type: 'set-operational-status', requestId, status, note }),
      setExecutionDate: (payload) => dispatch({ type: 'set-execution-date', ...payload }),
      setApprovedCost: (requestId, amount) => dispatch({ type: 'set-approved-cost', requestId, amount }),
      returnPaymentRequest: (requestId, note) => dispatch({ type: 'return-payment-request', requestId, note }),
      reopenPaymentRequest: (requestId, note = '') => dispatch({ type: 'reopen-payment-request', requestId, note }),
      createPaymentRequest: (payload) => dispatch({ type: 'create-payment-request', ...payload }),
      deletePaymentRequest: (requestId, paymentRequestId) => dispatch({ type: 'delete-payment-request', requestId, paymentRequestId }),
      setPaymentRequestStatus: (requestId, paymentRequestId, status, note = '') => dispatch({ type: 'set-payment-request-status', requestId, paymentRequestId, status, note }),
      schedulePaymentRequest: (payload) => dispatch({ type: 'schedule-payment-request', ...payload }),
      archivePaymentRequest: (requestId, paymentRequestId) => dispatch({ type: 'archive-payment-request', requestId, paymentRequestId }),
      resendPaymentRequest: (requestId, paymentRequestId) => dispatch({ type: 'resend-payment-request', requestId, paymentRequestId }),
      markPaymentsPaying: (paymentIds) => dispatch({ type: 'mark-payments-paying', paymentIds }),
      markPaymentsPaid: (paymentIds, from = 'scheduled') => dispatch({ type: 'mark-payments-paid', paymentIds, from }),
      declineScheduledPayments: (paymentIds, note) => dispatch({ type: 'decline-scheduled-payments', paymentIds, note }),
      stopRecurrentPayment: (requestId, paymentRequestId) => dispatch({ type: 'stop-confirmed-payment', requestId, paymentRequestId }),
      stopConfirmedPayment: (requestId, paymentRequestId) => dispatch({ type: 'stop-confirmed-payment', requestId, paymentRequestId }),
      resumeConfirmedPayment: (requestId, paymentRequestId) => dispatch({ type: 'resume-confirmed-payment', requestId, paymentRequestId }),
      changePaymentSchedule: (payload) => dispatch({ type: 'change-payment-schedule', ...payload }),
      deletePayment: (payload) => dispatch({ type: 'delete-payment', ...payload }),
      saveUser: (user) => dispatch({ type: 'save-user', user }),
      savePolicy: (policy) => dispatch({ type: 'save-policy', policy }),
      restore: (data) => dispatch({ type: 'restore', data }),
      resetDemo: () => dispatch({ type: 'reset-demo' }),
    }),
    [state],
  )

  const value = useMemo(() => ({ state, ready: true, mode: 'local', ...apiSurface }), [state, apiSurface])
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

function ApiStoreProvider({ children }) {
  const [state, setState] = useState(() => deskOnlyState([]))
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const revision = useRef(0)

  const fail = useCallback((error) => {
    setState((current) => ({
      ...current,
      flash: { tone: 'bad', text: error?.message || 'The API request failed.', focus: null },
    }))
  }, [])

  const signOutLocally = useCallback(async (error) => {
    setToken('')
    setState({
      ...deskOnlyState([]),
      flash: { tone: 'bad', text: error?.message || 'Sign in first.', focus: null },
    })
  }, [])

  const applyWorkspace = useCallback((workspace) => {
    revision.current += 1
    setState({ ...withSavedRequests(workspace), flash: workspace.flash || null })
  }, [])

  const refreshWorkspace = useCallback(async () => {
    if (!getToken()) return
    const seen = revision.current
    try {
      const data = await api.workspace()
      if (revision.current !== seen) return
      setState((current) => ({ ...withSavedRequests(data.workspace), flash: current.flash || null }))
    } catch (error) {
      if (error?.status === 401) await signOutLocally(error)
    }
  }, [signOutLocally])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const token = getToken()
        if (token) {
          try {
            const data = await api.workspace()
            if (cancelled) return
            applyWorkspace(data.workspace)
          } catch {
            setToken('')
            setState(deskOnlyState([]))
          }
        } else {
          setState(deskOnlyState([]))
        }
      } catch (error) {
        if (!cancelled) fail(error)
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => { cancelled = true }
  }, [applyWorkspace, fail])

  useEffect(() => {
    if (!state.flash) return undefined
    const timer = window.setTimeout(() => {
      setState((current) => ({ ...current, flash: null }))
    }, 5200)
    return () => window.clearTimeout(timer)
  }, [state.flash])

  useEffect(() => {
    if (!ready || !state.sessionUserId || !getToken()) return undefined
    return connectWorkspaceLive(() => { void refreshWorkspace() })
  }, [ready, state.sessionUserId, refreshWorkspace])

  const run = useCallback(async (command) => {
    setBusy(true)
    try {
      const data = await api.command(command)
      applyWorkspace(data.workspace)
      return data.workspace
    } catch (error) {
      if (error?.status === 401) await signOutLocally(error)
      else fail(error)
      throw error
    } finally {
      setBusy(false)
    }
  }, [applyWorkspace, fail, signOutLocally])

  const apiSurface = useMemo(
    () => ({
      login: async (email, password) => {
        setBusy(true)
        try {
          const data = await api.login(email, password)
          setToken(data.token)
          applyWorkspace(data.workspace)
          return data.workspace
        } catch (error) {
          fail(error)
          return null
        } finally {
          setBusy(false)
        }
      },
      logout: async () => {
        setBusy(true)
        try {
          await api.logout()
        } catch {
          /* Session may already be gone. */
        } finally {
          setToken('')
          revision.current += 1
          setState(deskOnlyState([]))
          setBusy(false)
        }
      },
      readNotifications: () => { void run({ type: 'read-notifications' }) },
      readNotification: (id) => { void run({ type: 'read-notification', id }) },
      dismissItem: (payload) => { void run({ type: 'dismiss-item', ...payload }) },
      saveRequest: (request) => { void run({ type: 'save-request', request }) },
      submitRequest: (id) => { void run({ type: 'submit-request', id }) },
      decideRequest: (id, decision, comment) => { void run({ type: 'decide-request', id, decision, comment }) },
      comment: (id, comment) => { void run({ type: 'comment', id, comment }) },
      addQuotation: (quotation) => { void run({ type: 'add-quotation', quotation }) },
      recommendQuotation: (requestId, quotationId, justification) => {
        void run({ type: 'recommend-quotation', requestId, quotationId, justification })
      },
      decideQuotation: (requestId, decision, comment) => { void run({ type: 'decide-quotation', requestId, decision, comment }) },
      revisePo: (payload) => { void run({ type: 'revise-po', ...payload }) },
      decideIncrease: (id, decision, comment) => { void run({ type: 'decide-increase', id, decision, comment }) },
      cancelPo: (id, reason) => { void run({ type: 'cancel-po', id, reason }) },
      saveSupplier: (supplier) => { void run({ type: 'save-supplier', supplier }) },
      setVendorStatus: (id, status, reason) => { void run({ type: 'set-vendor-status', id, status, reason }) },
      deleteVendor: (id) => { void run({ type: 'delete-vendor', id }) },
      reviewVendor: (payload) => run({ type: 'review-vendor', ...payload }),
      saveInvoice: (invoice) => { void run({ type: 'save-invoice', invoice }) },
      resolveInvoice: (id, decision, comment) => { void run({ type: 'resolve-invoice', id, decision, comment }) },
      saveVerification: (payload) => { void run({ type: 'save-verification', ...payload }) },
      createSchedule: (payload) => { void run({ type: 'create-schedule', ...payload }) },
      updateSchedule: (id, lines) => { void run({ type: 'update-schedule', id, lines }) },
      submitSchedule: (id) => { void run({ type: 'submit-schedule', id }) },
      decideSchedule: (id, decision, comment) => { void run({ type: 'decide-schedule', id, decision, comment }) },
      confirmPayment: (payload) => run({ ...payload, type: 'confirm-payment' }),
      notifySupplier: (id) => { void run({ type: 'notify-supplier', id }) },
      closeRequest: (payload) => run({ type: 'close-request', ...(typeof payload === 'string' ? { id: payload } : payload) }),
      saveProject: (project) => { void run({ type: 'save-project', project }) },
      deleteProject: (projectId) => { void run({ type: 'delete-project', projectId }) },
      deleteRequest: (requestId) => { void run({ type: 'delete-request', requestId }) },
      projectUpdate: (id, text) => { void run({ type: 'project-update', id, text }) },
      addProjectDocument: (payload) => run({ ...payload, type: 'add-project-document' }),
      addRequestFlowStep: (requestId, label, description) => { void run({ type: 'add-request-flow-step', requestId, label, description }) },
      removeRequestFlowStep: (requestId, stepId) => { void run({ type: 'remove-request-flow-step', requestId, stepId }) },
      reorderRequestFlowStep: (requestId, stepId, direction) => { void run({ type: 'reorder-request-flow-step', requestId, stepId, direction }) },
      assignDocumentApprover: (requestId, stepId, approverId) => { void run({ type: 'assign-document-approver', requestId, stepId, approverId }) },
      approveDocument: (projectId, documentId) => { void run({ type: 'approve-document', projectId, documentId }) },
      rejectDocument: (projectId, documentId, reason) => { void run({ type: 'reject-document', projectId, documentId, reason }) },
      approveFlowStep: (projectId, requestId, stepId) => { void run({ type: 'approve-flow-step', projectId, requestId, stepId }) },
      rejectFlowStep: (projectId, requestId, stepId, reason) => { void run({ type: 'reject-flow-step', projectId, requestId, stepId, reason }) },
      deleteDocument: (projectId, documentId) => { void run({ type: 'delete-document', projectId, documentId }) },
      setMobilizationPayment: (projectId, documentId, paymentStatus) => {
        void run({ type: 'set-mobilization-payment', projectId, documentId, paymentStatus })
      },
      addMobilizationReceipt: (payload) => run({ ...payload, type: 'add-mobilization-receipt' }),
      addRequestComment: (requestId, text) => { void run({ type: 'add-request-comment', requestId, text }) },
      resolveRequestComment: (requestId, commentId, resolutionNote) => {
        void run({ type: 'resolve-request-comment', requestId, commentId, resolutionNote })
      },
      hideRequestComment: (requestId, commentId) => { void run({ type: 'hide-request-comment', requestId, commentId }) },
      archiveRequestComment: (requestId, commentId, archived = true) => {
        void run({ type: 'archive-request-comment', requestId, commentId, archived })
      },
      addDocumentComment: (projectId, documentId, text) => { void run({ type: 'add-document-comment', projectId, documentId, text }) },
      resolveDocumentComment: (projectId, documentId, commentId, resolutionNote) => {
        void run({ type: 'resolve-document-comment', projectId, documentId, commentId, resolutionNote })
      },
      hideDocumentComment: (projectId, documentId, commentId) => { void run({ type: 'hide-document-comment', projectId, documentId, commentId }) },
      archiveDocumentComment: (projectId, documentId, commentId, archived = true) => {
        void run({ type: 'archive-document-comment', projectId, documentId, commentId, archived })
      },
      archiveCommentMonth: (month) => { void run({ type: 'archive-comment-month', month }) },
      designateStage: (payload) => { void run({ type: 'designate-stage', ...payload }) },
      flagRecord: (payload) => { void run({ type: 'flag-record', ...payload }) },
      unflagRecord: (payload) => { void run({ type: 'unflag-record', ...payload }) },
      requestFlag: (payload) => { void run({ type: 'request-flag', ...payload }) },
      ignoreFlagRequest: (requestId, flagRequestId) => { void run({ type: 'ignore-flag-request', requestId, flagRequestId }) },
      requestEdit: (payload) => { void run({ type: 'request-edit', ...payload }) },
      approveEditRequest: (requestId, editRequestId) => { void run({ type: 'approve-edit-request', requestId, editRequestId }) },
      ignoreEditRequest: (requestId, editRequestId) => { void run({ type: 'ignore-edit-request', requestId, editRequestId }) },
      archiveFlaggedRequest: (requestId, note = '') => { void run({ type: 'archive-flagged-request', requestId, note }) },
      setOperationalStatus: (requestId, status, note = '') => { void run({ type: 'set-operational-status', requestId, status, note }) },
      setApprovedCost: (requestId, amount) => { void run({ type: 'set-approved-cost', requestId, amount }) },
      returnPaymentRequest: (requestId, note) => { void run({ type: 'return-payment-request', requestId, note }) },
      reopenPaymentRequest: (requestId, note = '') => { void run({ type: 'reopen-payment-request', requestId, note }) },
      createPaymentRequest: (payload) => { void run({ type: 'create-payment-request', ...payload }) },
      deletePaymentRequest: (requestId, paymentRequestId) => { void run({ type: 'delete-payment-request', requestId, paymentRequestId }) },
      setPaymentRequestStatus: (requestId, paymentRequestId, status, note = '') => { void run({ type: 'set-payment-request-status', requestId, paymentRequestId, status, note }) },
      schedulePaymentRequest: (payload) => { void run({ type: 'schedule-payment-request', ...payload }) },
      archivePaymentRequest: (requestId, paymentRequestId) => { void run({ type: 'archive-payment-request', requestId, paymentRequestId }) },
      resendPaymentRequest: (requestId, paymentRequestId) => { void run({ type: 'resend-payment-request', requestId, paymentRequestId }) },
      markPaymentsPaying: (paymentIds) => run({ type: 'mark-payments-paying', paymentIds }),
      markPaymentsPaid: (paymentIds, from = 'scheduled') => run({ type: 'mark-payments-paid', paymentIds, from }),
      declineScheduledPayments: (paymentIds, note) => run({ type: 'decline-scheduled-payments', paymentIds, note }),
      stopRecurrentPayment: (requestId, paymentRequestId) => { void run({ type: 'stop-confirmed-payment', requestId, paymentRequestId }) },
      stopConfirmedPayment: (requestId, paymentRequestId) => { void run({ type: 'stop-confirmed-payment', requestId, paymentRequestId }) },
      resumeConfirmedPayment: (requestId, paymentRequestId) => { void run({ type: 'resume-confirmed-payment', requestId, paymentRequestId }) },
      changePaymentSchedule: (payload) => { void run({ type: 'change-payment-schedule', ...payload }) },
      deletePayment: (payload) => { void run({ type: 'delete-payment', ...payload }) },
      saveUser: (user) => { void run({ type: 'save-user', user }) },
      savePolicy: (policy) => { void run({ type: 'save-policy', policy }) },
      restore: async (data) => {
        setBusy(true)
        try {
          const result = await api.restore(data)
          applyWorkspace(result.workspace)
        } catch (error) {
          if (error?.status === 401) await signOutLocally(error)
          else fail(error)
        } finally {
          setBusy(false)
        }
      },
      resetDemo: async () => {
        setBusy(true)
        try {
          const result = await api.resetDemo()
          applyWorkspace(result.workspace)
        } catch (error) {
          if (error?.status === 401) await signOutLocally(error)
          else fail(error)
        } finally {
          setBusy(false)
        }
      },
    }),
    [applyWorkspace, fail, run, signOutLocally],
  )

  const value = useMemo(
    () => ({ state, ready, busy, mode: 'api', ...apiSurface }),
    [state, ready, busy, apiSurface],
  )
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function StoreProvider({ children }) {
  if (apiEnabled()) return <ApiStoreProvider>{children}</ApiStoreProvider>
  return <LocalStoreProvider>{children}</LocalStoreProvider>
}

// The hook lives beside the provider so the context object stays private.
// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  const value = useContext(StoreContext)
  if (!value) throw new Error('The procurement store is missing.')
  return value
}
