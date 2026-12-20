import { createSeed } from '../src/domain/seed.js'
import { reducer } from '../src/domain/reducer.js'

function run(state, action) {
  const next = reducer(state, action)
  if (next.flash?.tone === 'bad') throw new Error(`${action.type}: ${next.flash.text}`)
  return next
}

let state = createSeed()
if (state.projects.length || state.requests.length || state.suppliers.length) {
  throw new Error('seed still contains demonstration records')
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
const project = state.projects[0]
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

console.log('flow ok', state.requests[0].number)
