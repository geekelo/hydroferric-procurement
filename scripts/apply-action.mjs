#!/usr/bin/env node
// Applies one procurement reducer action to a workspace JSON document.
// Used by the Rails API so domain rules stay in the shared JS reducer.

import { readFileSync, writeFileSync } from 'node:fs'
import { reducer } from '../src/domain/reducer.js'
import { createSeed } from '../src/domain/seed.js'

function usage() {
  console.error('Usage: apply-action.mjs <state.json> <action.json> [out.json]')
  console.error('   or: apply-action.mjs --seed [out.json]')
  process.exit(1)
}

const args = process.argv.slice(2)
if (!args.length) usage()

if (args[0] === '--seed') {
  const out = args[1] || ''
  const seed = { ...createSeed(), flash: null }
  const json = JSON.stringify(seed)
  if (out) writeFileSync(out, json)
  else process.stdout.write(json)
  process.exit(0)
}

const [statePath, actionPath, outPath] = args
if (!statePath || !actionPath) usage()

const state = JSON.parse(readFileSync(statePath, 'utf8'))
const action = JSON.parse(readFileSync(actionPath, 'utf8'))
const next = reducer(state, action)
const json = JSON.stringify(next)
if (outPath) writeFileSync(outPath, json)
else process.stdout.write(json)
