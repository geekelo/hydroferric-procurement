// Privileges control what an officer can see and which actions they may take.
// Role defaults match the existing desks. Per-person toggles store only overrides.

export const PRIVILEGES = [
  { id: 'see_pending', group: 'see', label: 'Pending decisions', hint: 'Items waiting for this desk.' },
  { id: 'see_done', group: 'see', label: 'Done decisions', hint: 'Decisions already taken.' },
  { id: 'see_projects', group: 'see', label: 'Projects', hint: 'Project lists and project pages.' },
  { id: 'see_requests', group: 'see', label: 'Requests', hint: 'Requisition lists and request detail.' },
  { id: 'see_payments', group: 'see', label: 'Payments', hint: 'Schedules, disbursements and payment detail.' },
  { id: 'see_reports', group: 'see', label: 'Reports', hint: 'Filtered reports and exports.' },
  { id: 'see_activity', group: 'see', label: 'Activity', hint: 'Audit and activity trail.' },
  { id: 'see_admin', group: 'see', label: 'Users and roles', hint: 'Administration desk.' },
  { id: 'see_suppliers', group: 'see', label: 'Suppliers', hint: 'Supplier profiles.' },
  { id: 'see_orders', group: 'see', label: 'Purchase orders', hint: 'Issued purchase orders.' },
  { id: 'see_invoices', group: 'see', label: 'Invoices', hint: 'Supplier invoices.' },
  { id: 'act_create_request', group: 'act', label: 'Raise requests', hint: 'Create and submit requisitions.' },
  { id: 'act_decide_approvals', group: 'act', label: 'Decide approvals', hint: 'Approve, return or reject request, quotation and payment stages.' },
  { id: 'act_source', group: 'act', label: 'Source quotations', hint: 'Record offers and recommend a supplier.' },
  { id: 'act_issue_po', group: 'act', label: 'Issue purchase orders', hint: 'Generate and revise purchase orders.' },
  { id: 'act_file_documents', group: 'act', label: 'File documents', hint: 'Upload into the document flow.' },
  { id: 'act_approve_documents', group: 'act', label: 'Review documents', hint: 'Approve or reject filed documents and stages.' },
  { id: 'act_edit_document_flow', group: 'act', label: 'Edit document flow', hint: 'Add or remove stages on a request.' },
  { id: 'act_designate_stage', group: 'act', label: 'Designate approvers', hint: 'Name who decides each approval stage.' },
  { id: 'act_manage_suppliers', group: 'act', label: 'Manage suppliers', hint: 'Add and edit supplier profiles.' },
  { id: 'act_record_invoice', group: 'act', label: 'Record invoices', hint: 'Capture and match supplier invoices.' },
  { id: 'act_confirm_payment', group: 'act', label: 'Record payment confirmation', hint: 'Confirm bank payment and receipts.' },
  { id: 'act_notify_supplier', group: 'act', label: 'Notify suppliers', hint: 'Send payment notices.' },
  { id: 'act_verify_delivery', group: 'act', label: 'Verify delivery', hint: 'Complete project verification checklists.' },
  { id: 'act_manage_users', group: 'act', label: 'Manage people and policy', hint: 'Users, roles, privileges and approval thresholds.' },
]

export const PRIVILEGE_KEYS = PRIVILEGES.map((item) => item.id)

const SEE = {
  pending: 'see_pending',
  done: 'see_done',
  projects: 'see_projects',
  requests: 'see_requests',
  payments: 'see_payments',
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

export const ROLE_PRIVILEGES = {
  requester: pack([
    'see_projects', 'see_requests', 'see_reports', 'see_suppliers', 'see_orders', 'see_invoices',
    'act_create_request', 'act_file_documents', 'act_edit_document_flow', 'act_designate_stage',
  ]),
  reviewer: pack([
    'see_pending', 'see_done', 'see_requests', 'see_orders', 'see_invoices',
    'act_create_request', 'act_decide_approvals', 'act_approve_documents',
  ]),
  approver: pack([
    'see_pending', 'see_done', 'see_requests', 'see_payments', 'see_orders', 'see_invoices',
    'act_create_request', 'act_decide_approvals', 'act_approve_documents',
  ]),
  procurement: pack([
    'see_projects', 'see_requests', 'see_reports', 'see_suppliers', 'see_orders', 'see_invoices', 'see_payments',
    'act_create_request', 'act_source', 'act_issue_po', 'act_file_documents', 'act_edit_document_flow',
    'act_designate_stage', 'act_manage_suppliers', 'act_record_invoice',
  ]),
  verifier: pack([
    'see_pending', 'see_done', 'see_projects', 'see_requests',
    'act_create_request', 'act_approve_documents', 'act_verify_delivery',
  ]),
  finance: pack([
    'see_projects', 'see_requests', 'see_payments', 'see_reports', 'see_suppliers', 'see_orders', 'see_invoices',
    'act_create_request', 'act_file_documents', 'act_edit_document_flow', 'act_manage_suppliers',
    'act_record_invoice', 'act_confirm_payment', 'act_notify_supplier', 'act_decide_approvals',
  ]),
  management: pack([
    'see_activity', 'see_projects', 'see_requests', 'see_payments', 'see_reports', 'see_suppliers', 'see_orders', 'see_invoices',
    'act_create_request', 'act_decide_approvals', 'act_file_documents', 'act_approve_documents', 'act_edit_document_flow',
  ]),
  admin: { ...ALL_SEE, ...ALL_ACT },
}

export function rolePrivilegeDefaults(role) {
  return { ...(ROLE_PRIVILEGES[role] || ROLE_PRIVILEGES.requester) }
}

export function effectivePrivileges(user) {
  const defaults = rolePrivilegeDefaults(user?.role)
  const overrides = user?.privileges && typeof user.privileges === 'object' ? user.privileges : {}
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

export function canSeeSection(user, section) {
  const key = sectionPrivilege(section)
  if (!key) return true
  return hasPrivilege(user, key)
}
