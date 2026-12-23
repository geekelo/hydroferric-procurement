// Privileges control what an officer can see and which actions they may take.
// Role defaults match the existing desks. Per-person toggles store only overrides.

export const PRIVILEGES = [
  { id: 'see_pending', group: 'see', label: 'Pending Decisions', hint: 'Items waiting for this desk.' },
  { id: 'see_done', group: 'see', label: 'Done Decisions', hint: 'Decisions already taken.' },
  { id: 'see_projects', group: 'see', label: 'Projects', hint: 'Project lists and project pages.' },
  { id: 'see_requests', group: 'see', label: 'Requests', hint: 'Requisition lists and request detail.' },
  { id: 'see_schedules', group: 'see', label: 'Payment Schedules', hint: 'Payment windows and schedule records.' },
  { id: 'see_disbursements', group: 'see', label: 'Disbursements', hint: 'Recorded payments and confirmations.' },
  { id: 'see_reports', group: 'see', label: 'Reports', hint: 'Filtered reports and exports.' },
  { id: 'see_activity', group: 'see', label: 'Activity', hint: 'Audit and activity trail.' },
  { id: 'see_admin', group: 'see', label: 'Users and Roles', hint: 'Administration desk.' },
  { id: 'see_suppliers', group: 'see', label: 'Vendors', hint: 'Vendor profiles, bank details and reviews.' },
  { id: 'see_orders', group: 'see', label: 'Purchase Orders', hint: 'Issued purchase orders.' },
  { id: 'see_invoices', group: 'see', label: 'Invoices', hint: 'Supplier invoices.' },
  { id: 'act_create_request', group: 'act', label: 'Raise Requests', hint: 'Create and submit requisitions.' },
  { id: 'act_decide_approvals', group: 'act', label: 'Decide Approvals', hint: 'Approve, return or reject request, quotation and payment stages.' },
  { id: 'act_source', group: 'act', label: 'Source Quotations', hint: 'Record offers and recommend a supplier.' },
  { id: 'act_issue_po', group: 'act', label: 'Issue Purchase Orders', hint: 'Generate and revise purchase orders.' },
  { id: 'act_file_documents', group: 'act', label: 'File Documents', hint: 'Upload into the document flow.' },
  { id: 'act_approve_documents', group: 'act', label: 'Review Documents', hint: 'Accept or reject filed documents, then approve or disapprove the stage. A rejected document does not block the stage.' },
  { id: 'act_edit_document_flow', group: 'act', label: 'Edit Document Flow', hint: 'Add or remove stages on a request.' },
  { id: 'act_designate_stage', group: 'act', label: 'Designate Approvers', hint: 'Name who decides each approval stage.' },
  { id: 'act_manage_suppliers', group: 'act', label: 'Manage Vendors', hint: 'Add, edit, inactivate, reactivate and delete unused vendors.' },
  { id: 'act_record_invoice', group: 'act', label: 'Record Invoices', hint: 'Capture and match supplier invoices.' },
  { id: 'act_create_schedule', group: 'act', label: 'Create Payment Schedules', hint: 'Draft and submit payment windows.' },
  { id: 'act_confirm_payment', group: 'act', label: 'Record Payment Confirmation', hint: 'Confirm bank payment and receipts.' },
  { id: 'act_notify_supplier', group: 'act', label: 'Notify Suppliers', hint: 'Send payment notices.' },
  { id: 'act_verify_delivery', group: 'act', label: 'Verify Delivery', hint: 'Complete project verification checklists.' },
  { id: 'act_manage_users', group: 'act', label: 'Manage People and Policy', hint: 'Users, roles, privileges and approval thresholds.' },
]

export const PRIVILEGE_KEYS = PRIVILEGES.map((item) => item.id)

const SEE = {
  pending: 'see_pending',
  done: 'see_done',
  desk: 'see_pending',
  projects: 'see_projects',
  requests: 'see_requests',
  reports: 'see_reports',
  activity: 'see_activity',
  admin: 'see_admin',
  suppliers: 'see_suppliers',
  orders: 'see_orders',
  invoices: 'see_invoices',
}

const ALL_SEE = Object.fromEntries(PRIVILEGES.filter((item) => item.group === 'see').map((item) => [item.id, true]))
const ALL_ACT = Object.fromEntries(PRIVILEGES.filter((item) => item.group === 'act').map((item) => [item.id, true]))

const NONE = Object.fromEntries(PRIVILEGE_KEYS.map((key) => [key, false]))

function pack(keys) {
  return { ...NONE, ...Object.fromEntries(keys.map((key) => [key, true])) }
}

const PAYMENT_SEE = ['see_schedules', 'see_disbursements']

export const ROLE_PRIVILEGES = {
  requester: pack([
    'see_pending', 'see_done', 'see_projects', 'see_requests', 'see_reports', 'see_suppliers', 'see_orders', 'see_invoices',
    'act_create_request', 'act_file_documents', 'act_edit_document_flow', 'act_designate_stage',
  ]),
  reviewer: pack([
    'see_pending', 'see_done', 'see_projects', 'see_requests', 'see_suppliers', 'see_orders', 'see_invoices',
    'act_create_request', 'act_decide_approvals', 'act_approve_documents',
  ]),
  approver: pack([
    'see_pending', 'see_done', 'see_projects', 'see_requests', 'see_schedules', 'see_disbursements', 'see_suppliers', 'see_orders', 'see_invoices',
    'act_create_request', 'act_decide_approvals', 'act_approve_documents',
  ]),
  procurement: pack([
    'see_pending', 'see_done', 'see_projects', 'see_requests', 'see_reports', 'see_suppliers', 'see_orders', 'see_invoices',
    'see_schedules', 'see_disbursements',
    'act_create_request', 'act_source', 'act_issue_po', 'act_file_documents', 'act_edit_document_flow',
    'act_designate_stage', 'act_record_invoice',
  ]),
  verifier: pack([
    'see_pending', 'see_done', 'see_projects', 'see_requests', 'see_suppliers',
    'act_create_request', 'act_approve_documents', 'act_verify_delivery',
  ]),
  finance: pack([
    'see_pending', 'see_done', 'see_projects', 'see_requests', 'see_schedules', 'see_disbursements', 'see_reports',
    'see_suppliers', 'see_orders', 'see_invoices',
    'act_create_request', 'act_file_documents', 'act_edit_document_flow',
    'act_record_invoice', 'act_create_schedule', 'act_confirm_payment', 'act_notify_supplier', 'act_decide_approvals',
  ]),
  management: pack([
    'see_pending', 'see_done', 'see_activity', 'see_projects', 'see_requests', 'see_schedules', 'see_disbursements', 'see_reports',
    'see_suppliers', 'see_orders', 'see_invoices',
    'act_create_request', 'act_decide_approvals', 'act_file_documents', 'act_approve_documents', 'act_edit_document_flow',
    'act_manage_suppliers',
  ]),
  admin: { ...ALL_SEE, ...ALL_ACT },
}

export function rolePrivilegeDefaults(role) {
  return { ...(ROLE_PRIVILEGES[role] || ROLE_PRIVILEGES.requester) }
}

function migrateOverrides(overrides) {
  if (!overrides || typeof overrides !== 'object') return {}
  const next = { ...overrides }
  // Older backups used a single see_payments flag.
  if (Object.prototype.hasOwnProperty.call(next, 'see_payments')) {
    const value = Boolean(next.see_payments)
    if (!Object.prototype.hasOwnProperty.call(next, 'see_schedules')) next.see_schedules = value
    if (!Object.prototype.hasOwnProperty.call(next, 'see_disbursements')) next.see_disbursements = value
    delete next.see_payments
  }
  return next
}

export function effectivePrivileges(user) {
  const defaults = rolePrivilegeDefaults(user?.role)
  const overrides = migrateOverrides(user?.privileges)
  const next = { ...defaults }
  for (const key of PRIVILEGE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(overrides, key)) next[key] = Boolean(overrides[key])
  }
  return next
}

export function hasPrivilege(user, key) {
  if (!user || user.active === false) return false
  return Boolean(effectivePrivileges(user)[key])
}

export function hasReviewerPrivileges(user) {
  if (!user || user.active === false) return false
  return user.role === 'reviewer'
    || hasPrivilege(user, 'act_approve_documents')
    || hasPrivilege(user, 'act_decide_approvals')
}

export function privilegeOverrides(role, effective) {
  const defaults = rolePrivilegeDefaults(role)
  const overrides = {}
  for (const key of PRIVILEGE_KEYS) {
    const value = Boolean(effective?.[key])
    if (value !== Boolean(defaults[key])) overrides[key] = value
  }
  return overrides
}

export function sectionPrivilege(section) {
  return SEE[section] || null
}

export function canSeePayments(user) {
  return PAYMENT_SEE.some((key) => hasPrivilege(user, key))
}

export function canSeeSection(user, section) {
  if (section === 'payments') return canSeePayments(user)
  if (section === 'disbursements') return hasPrivilege(user, 'see_disbursements')
  if (section === 'payment-requests' || section === 'account-requests') return hasPrivilege(user, 'see_requests')
  if (section === 'desk' || section === 'pending' || section === 'done') {
    return hasPrivilege(user, 'see_pending') || hasPrivilege(user, 'see_done')
  }
  const key = sectionPrivilege(section)
  if (!key) return true
  return hasPrivilege(user, key)
}

export function privilegesByGroup() {
  return {
    see: PRIVILEGES.filter((item) => item.group === 'see'),
    act: PRIVILEGES.filter((item) => item.group === 'act'),
  }
}
