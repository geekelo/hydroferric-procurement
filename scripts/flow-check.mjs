import { createSeed } from '../src/domain/seed.js'
import { reducer } from '../src/domain/reducer.js'

function run(state, action) {
  const next = reducer(state, action)
  if (next.flash?.tone === 'bad') throw new Error(`${action.type}: ${next.flash.text}`)
  return next
}

let state = createSeed()
if (state.projects.length !== 1 || state.projects[0].name !== 'Uncategorized Requests' || state.requests.length || state.suppliers.length) {
  throw new Error('seed should start with only Uncategorized Requests')
}
if (!state.users.some((user) => user.id === 'u-amaka')) throw new Error('officer accounts missing')

state = run(state, { type: 'login', email: 'amaka.nwosu@hydroferric.example', password: 'Hydroferric#2026' })
state = run(state, {
  type: 'save-project',
  project: {
    code: 'NEW-01',
    name: 'New works',
    department: 'Projects',
    ownerId: 'u-ada',
    budget: 1000000,
    site: 'Site',
    paymentHold: false,
    status: 'active',
    description: 'A project created after the workspace was cleared.',
    startDate: '2026-12-01',
    endDate: '2027-01-31',
  },
})
const project = state.projects.find((item) => item.code === 'NEW-01')
if (!project) throw new Error('project was not saved')

state = run(state, { type: 'login', email: 'adaeze.okonkwo@hydroferric.example', password: 'Hydroferric#2026' })
state = run(state, {
  type: 'save-request',
  request: {
    title: 'Site consumables',
    department: 'Projects',
    projectId: project.id,
    urgency: 'normal',
    vessel: '',
    justification: 'Need consumables for the new works.',
    items: [{ id: 'line-1', description: 'Gloves', qty: 10, unit: 'pcs', unitCost: 1500 }],
    attachments: [],
  },
})
if (state.requests.length !== 1) throw new Error('request was not saved')
if (state.requests[0].status !== 'saved') throw new Error(`expected saved, got ${state.requests[0].status}`)

state = run(state, {
  type: 'save-request',
  request: {
    title: 'Loose request',
    department: 'Projects',
    projectId: '',
    urgency: 'normal',
    vessel: '',
    justification: 'This request has no chosen project.',
    items: [{ id: 'line-2', description: 'Tape', qty: 2, unit: 'pcs', unitCost: 500 }],
    attachments: [],
  },
})
const loose = state.requests.find((item) => item.title === 'Loose request')
if (loose?.projectId !== 'p-uncategorized') throw new Error('blank project should file under Uncategorized Requests')

const blocked = reducer(state, { type: 'delete-project', projectId: project.id })
if (blocked.flash?.tone !== 'bad') throw new Error('owner should not delete a project that still has requests')

state = run(state, { type: 'login', email: 'amaka.nwosu@hydroferric.example', password: 'Hydroferric#2026' })
state = run(state, { type: 'delete-project', projectId: project.id })
if (state.projects.some((item) => item.id === project.id)) throw new Error('admin delete should remove the project')
if (state.requests.find((item) => item.id === state.requests.find((row) => row.title === 'Site consumables')?.id)?.projectId !== 'p-uncategorized') {
  throw new Error('admin project delete should move requests to Uncategorized Requests')
}

const denied = reducer({ ...state, sessionUserId: 'u-ada' }, { type: 'delete-request', requestId: loose.id })
if (denied.flash?.tone !== 'bad') throw new Error('only the site admin can delete a request')
state = run(state, { type: 'delete-request', requestId: loose.id })
if (state.requests.some((item) => item.id === loose.id)) throw new Error('admin delete should remove the request')

console.log('flow ok', state.requests[0].number)
