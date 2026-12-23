import Dexie, { type Table } from 'dexie'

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
export function replaceCredential(expected: string | undefined, next?: Credential) {
  return database.transaction('rw', database.credentials, async () => {
    const current = await readCredential()
    if (current?.revision !== expected) return false
    if (next) {
      await database.credentials.put(next)
      await database.credentials.delete('twelve-data')
    }
    else await database.credentials.delete('eulerpool')
    return true
  })
}

export class CredentialStorageError extends Error {}
