export function canManageVendors(user) {
  return Boolean(user && user.active !== false && ['admin', 'management'].includes(user.role))
}

export function canSeeInactiveVendors(user) {
  return canManageVendors(user)
}

export function vendorIsActive(vendor) {
  return Boolean(vendor && vendor.status !== 'inactive')
}

export function withVendorDefaults(vendor) {
  if (!vendor) return vendor
  return {
    ...vendor,
    status: vendor.status === 'inactive' ? 'inactive' : 'active',
    specialNotes: vendor.specialNotes || '',
    statusReason: vendor.statusReason || '',
    statusHistory: Array.isArray(vendor.statusHistory) ? vendor.statusHistory : [],
    reviews: Array.isArray(vendor.reviews) ? vendor.reviews : [],
    documents: Array.isArray(vendor.documents) ? vendor.documents : [],
  }
}

export function vendorUsedOnPayment(state, vendor) {
  if (!vendor) return false
  const name = String(vendor.name || '').trim().toLowerCase()
  for (const request of state.requests || []) {
    for (const item of request.paymentRequests || []) {
      if (item.supplierId && item.supplierId === vendor.id) return true
      if (name && String(item.vendorName || '').trim().toLowerCase() === name) return true
    }
  }
  for (const payment of state.payments || []) {
    if (payment.supplierId && payment.supplierId === vendor.id) return true
    if (name && String(payment.vendorName || '').trim().toLowerCase() === name) return true
  }
  return false
}

export function visibleVendors(state, user) {
  const list = (state.suppliers || []).map(withVendorDefaults)
  if (canSeeInactiveVendors(user)) return list
  return list.filter(vendorIsActive)
}

export function activeVendors(state) {
  return (state.suppliers || []).map(withVendorDefaults).filter(vendorIsActive).sort((a, b) => a.name.localeCompare(b.name))
}

export function findVendorForPayment(state, item) {
  if (!item) return null
  if (item.supplierId) {
    const byId = (state.suppliers || []).find((vendor) => vendor.id === item.supplierId)
    if (byId) return withVendorDefaults(byId)
  }
  const name = String(item.vendorName || '').trim().toLowerCase()
  if (!name) return null
  const byName = (state.suppliers || []).find((vendor) => String(vendor.name || '').trim().toLowerCase() === name)
  return byName ? withVendorDefaults(byName) : null
}

export function vendorsOnRequestPayments(state, request) {
  const found = new Map()
  for (const item of request?.paymentRequests || []) {
    const vendor = findVendorForPayment(state, item)
    if (vendor) found.set(vendor.id, vendor)
  }
  return [...found.values()]
}

export function canReviewVendorOnRequest(user, request, vendor, state) {
  if (!user || !request || !vendor || user.active === false) return false
  if ((request.oicId || request.requesterId) !== user.id) return false
  return vendorsOnRequestPayments(state, request).some((item) => item.id === vendor.id)
}

export function vendorReviewFor(vendor, requestId, authorId) {
  return (vendor?.reviews || []).find((review) => review.requestId === requestId && review.authorId === authorId) || null
}
