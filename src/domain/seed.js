const policy = {
  singleLevelBelow: 0,
  bandStandard: 500000,
  bandElevated: 5000000,
  quotationApproverId: 'u-funmi',
  quotationManagementAbove: 5000000,
  paymentManagementAbove: 5000000,
  varianceTolerance: 0,
}

export function createSeed() {
  const users = [
    { id: 'u-ada', name: 'Adaeze Okonkwo', email: 'adaeze.okonkwo@hydroferric.example', role: 'requester', title: 'Project engineer', department: 'Projects', active: true, delegateId: null, delegateActive: false },
    { id: 'u-ibrahim', name: 'Ibrahim Musa', email: 'ibrahim.musa@hydroferric.example', role: 'reviewer', title: 'Operations reviewer', department: 'Operations', active: true, delegateId: null, delegateActive: false },
    { id: 'u-funmi', name: 'Funmilayo Adeyemi', email: 'funmilayo.adeyemi@hydroferric.example', role: 'approver', title: 'General manager', department: 'Executive', active: true, delegateId: null, delegateActive: false },
    { id: 'u-chinedu', name: 'Chinedu Okafor', email: 'chinedu.okafor@hydroferric.example', role: 'procurement', title: 'Procurement lead', department: 'Procurement', active: true, delegateId: null, delegateActive: false },
    { id: 'u-ngozi', name: 'Ngozi Eze', email: 'ngozi.eze@hydroferric.example', role: 'verifier', title: 'Project verifier', department: 'Projects', active: true, delegateId: null, delegateActive: false },
    { id: 'u-tunde', name: 'Tunde Bakare', email: 'tunde.bakare@hydroferric.example', role: 'finance', title: 'Finance controller', department: 'Finance', active: true, privileges: {}, delegateId: null, delegateActive: false },
    {
      id: 'u-kemi',
      name: 'Kemi Lawal',
      email: 'kemi.lawal@hydroferric.example',
      role: 'finance',
      title: 'Accounts officer',
      department: 'Finance',
      active: true,
      privileges: { see_schedules: false, act_create_schedule: false },
      delegateId: null,
      delegateActive: false,
    },
    { id: 'u-amaka', name: 'Amaka Nwosu', email: 'amaka.nwosu@hydroferric.example', role: 'admin', title: 'Systems administrator', department: 'Administration', active: true, privileges: {}, delegateId: null, delegateActive: false },
    { id: 'u-yusuf', name: 'Yusuf Danladi', email: 'yusuf.danladi@hydroferric.example', role: 'management', title: 'Managing director', department: 'Executive', active: true, delegateId: null, delegateActive: false },
  ]

  return {
    version: 1,
    sessionUserId: null,
    policy,
    counters: {
      requests: 0,
      quotations: 0,
      orders: 0,
      invoices: 0,
      verifications: 0,
      schedules: 0,
      payments: 0,
    },
    users,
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
    audit: [],
  }
}
