import { apiEnabled, apiBase, getToken } from './api.js'

const DB_NAME = 'hydroferric-files'
const STORE = 'files'
const MAX_BYTES = 15 * 1024 * 1024
const ACCEPT = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.rtf,.odt,.ods'

const EXTENSION_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  csv: 'text/csv',
  rtf: 'application/rtf',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
}

export function fileAccept() {
  return ACCEPT
}

export function fileKind(name = '', type = '') {
  const ext = String(name).split('.').pop()?.toLowerCase() || ''
  const mime = String(type || EXTENSION_TYPES[ext] || '').toLowerCase()
  if (mime.startsWith('image/')) return 'image'
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (mime.startsWith('text/') || ext === 'txt' || ext === 'csv') return 'text'
  return 'file'
}

export function canPreviewFile(name, type) {
  return ['image', 'pdf', 'text'].includes(fileKind(name, type))
}

function localId() {
  return `file-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Could not open local file storage.'))
  })
}

async function localPut(id, record) {
  const db = await openDb()
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(record, id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('Could not store the file.'))
  })
  db.close()
}

async function localGet(id) {
  const db = await openDb()
  const record = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const request = tx.objectStore(STORE).get(id)
    request.onsuccess = () => resolve(request.result || null)
    request.onerror = () => reject(request.error || new Error('Could not read the file.'))
  })
  db.close()
  return record
}

async function apiUpload(file) {
  const body = new FormData()
  body.append('file', file)
  const response = await fetch(`${apiBase()}/api/v1/files`, {
    method: 'POST',
    headers: { Accept: 'application/json', Authorization: `Bearer ${getToken()}` },
    body,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error || 'The file could not be stored.')
  return data.file
}

async function apiFetch(fileId, download = false) {
  const path = download ? `/api/v1/files/${fileId}/download` : `/api/v1/files/${fileId}`
  const response = await fetch(`${apiBase()}${path}`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(data?.error || 'The file could not be opened.')
  }
  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition') || ''
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^\";]+)/i)
  const name = match ? decodeURIComponent(match[1].replace(/"/g, '')) : ''
  return { blob, type: blob.type || response.headers.get('Content-Type') || '', name }
}

export async function storeUploadedFile(file) {
  if (!file) throw new Error('Choose a document to upload.')
  if (file.size > MAX_BYTES) throw new Error('That file is larger than 15 MB.')
  if (apiEnabled()) return apiUpload(file)
  const id = localId()
  const type = file.type || EXTENSION_TYPES[file.name.split('.').pop()?.toLowerCase()] || 'application/octet-stream'
  await localPut(id, { name: file.name, size: file.size, type, blob: file })
  return { id, name: file.name, size: file.size, type, fileId: id }
}

export async function loadStoredFile(fileId) {
  if (!fileId) throw new Error('This file was not stored, so it cannot be opened.')
  if (apiEnabled()) return apiFetch(fileId, false)
  const record = await localGet(fileId)
  if (!record) throw new Error('File not found.')
  return { blob: record.blob, type: record.type, name: record.name }
}

export async function downloadStoredFile(fileId, fallbackName = 'document') {
  const loaded = apiEnabled() ? await apiFetch(fileId, true) : await loadStoredFile(fileId)
  const url = URL.createObjectURL(loaded.blob)
  const link = document.createElement('a')
  link.href = url
  link.download = loaded.name || fallbackName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function uploadIfNeeded(file) {
  if (!file) return null
  if (file.fileId && !(file instanceof File)) return file
  const stored = await storeUploadedFile(file)
  return { ...stored, fileId: stored.id || stored.fileId }
}
