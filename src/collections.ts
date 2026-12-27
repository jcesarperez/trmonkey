import Dexie, { type Table } from 'dexie'
import type { Collection } from './instruments'
import type { InstrumentMetadata } from './marketData'

export interface SavedInstrument extends InstrumentMetadata {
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

export function toggleMembership(metadata: InstrumentMetadata, collection: Collection) {
  const { id, ticker, mic } = metadata
  return collectionDatabase.transaction('rw', collectionDatabase.instruments, async () => {
    const saved = await collectionDatabase.instruments.get(id)
    const current = saved?.collections ?? []
    const collections = current.includes(collection)
      ? current.filter(item => item !== collection) : [...current, collection]
    if (collections.length) await collectionDatabase.instruments.put({ id, ticker, mic, isin: metadata.isin, aliases: metadata.aliases, currency: metadata.currency, type: metadata.type, name: metadata.name, exchange: metadata.exchange, source: metadata.source, collections })
    else await collectionDatabase.instruments.delete(id)
    return collections.includes(collection)
  })
}

/** Backfill legacy reference data without recreating removed instruments or changing membership. */
export function restoreSavedMetadata(references: InstrumentMetadata[]) {
  return collectionDatabase.transaction('rw', collectionDatabase.instruments, async () => {
    for (const reference of references) {
      const saved = await collectionDatabase.instruments.get(reference.id)
      if (!saved) continue
      const name = saved.name ?? reference.name
      const isin = saved.isin ?? reference.isin
      if (name === saved.name && isin === saved.isin) continue
      await collectionDatabase.instruments.update(saved.id, {
        name,
        exchange: saved.exchange ?? reference.exchange,
        currency: saved.currency ?? reference.currency,
        type: saved.type ?? reference.type,
        isin,
      })
    }
  })
}
