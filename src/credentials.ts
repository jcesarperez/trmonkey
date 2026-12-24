import Dexie, { type Table } from 'dexie'
import { resetHistoryCache } from './historyCache'

export interface Credential { id: 'eulerpool'; revision: string; key: string }

class CredentialDatabase extends Dexie {
  credentials!: Table<Credential, string>

  constructor() {
    super('trmonkey-credentials')
    this.version(1).stores({ credentials: 'id' })
  }
}

const database = new CredentialDatabase()

export const readCredential = () => database.credentials.get('eulerpool')

// Compare revisions in the same transaction so an older tab cannot overwrite
// or remove a credential configured by another tab while validation was pending.
export async function replaceCredential(expected: string | undefined, next?: Credential) {
  const updated = await database.transaction('rw', database.credentials, async () => {
    const current = await readCredential()
    if (current?.revision !== expected) return false
    if (next) {
      await database.credentials.put(next)
      await database.credentials.delete('twelve-data')
    }
    else await database.credentials.delete('eulerpool')
    return true
  })
  // The old revision is inaccessible even if the optional cache database fails.
  if (updated && expected) await resetHistoryCache(expected, true).catch(() => {})
  return updated
}

export class CredentialStorageError extends Error {}
