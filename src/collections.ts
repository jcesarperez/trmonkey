import Dexie, { type Table } from 'dexie'
import type { Collection } from './instruments'
import type { InstrumentMetadata } from './marketData'

export interface SavedInstrument extends Pick<InstrumentMetadata, 'id' | 'ticker' | 'mic'> {
  collections: Collection[]
}

class CollectionDatabase extends Dexie {
  instruments!: Table<SavedInstrument, string>

  constructor() {
    super('trmonkey-collections')
    this.version(1).stores({ instruments: 'id' })
  }
}

export const collectionDatabase = new CollectionDatabase()

export function toggleMembership({ id, ticker, mic }: InstrumentMetadata, collection: Collection) {
  return collectionDatabase.transaction('rw', collectionDatabase.instruments, async () => {
    const saved = await collectionDatabase.instruments.get(id)
    const current = saved?.collections ?? []
    const collections = current.includes(collection)
      ? current.filter(item => item !== collection) : [...current, collection]
    if (collections.length) await collectionDatabase.instruments.put({ id, ticker, mic, collections })
    else await collectionDatabase.instruments.delete(id)
  })
}
