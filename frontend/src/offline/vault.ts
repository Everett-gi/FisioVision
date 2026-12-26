import { type Box, createKey, open, openBytes, seal, sealBytes } from './box'

/*
 * O cofre: um IndexedDB com três gavetas. Nas caixas, tudo está cifrado. A chave de cada conta fica na gaveta das chaves,
 * de um jeito que o código usa mas não lê; apagar a chave torna as caixas dela ilegíveis de uma vez.
 * O que ele não faz: proteger de quem usa o aparelho desbloqueado, com a conta aberta. Isso é da senha do aparelho.
 */
const NAME = 'fisionation'
const KEYS = 'chaves'
const BOXES = 'caixas'
const OWNER = 'dono'

/** De quem é o cofre aberto agora. Trancado: a sessão acabou, e os dados esperam a mesma pessoa entrar de novo. */
interface Owner {
  userId: string
  locked: boolean
}

/** A chave de uma conta e a última vez que ela foi vista aqui, com a sessão valendo. */
interface KeyRow {
  key: CryptoKey
  seenAt: number
}

const asked = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

let opening: Promise<IDBDatabase> | undefined
function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => {
      for (const drawer of [KEYS, BOXES, OWNER]) request.result.createObjectStore(drawer)
    }
    request.onsuccess = () => {
      // Outra aba com versão nova do app, ou o navegador limpando: solta, e abre de novo quando precisar.
      request.result.onversionchange = () => request.result.close()
      request.result.onclose = () => {
        opening = undefined
      }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
  }).catch((error) => {
    opening = undefined
    throw error
  })
  return opening
}

async function read<T>(drawer: string, id: IDBValidKey): Promise<T | undefined> {
  const db = await database()
  return asked(db.transaction(drawer).objectStore(drawer).get(id) as IDBRequest<T | undefined>)
}

/** Só termina quando o navegador diz que gravou em disco. */
async function write(drawers: string[], change: (store: (drawer: string) => IDBObjectStore) => void) {
  const db = await database()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(drawers, 'readwrite', { durability: 'strict' })
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
    change((drawer) => tx.objectStore(drawer))
  })
}

const all = (userId: string, prefix = '') =>
  IDBKeyRange.bound(`${userId}/${prefix}`, `${userId}/${prefix}\uffff`)

export class Vault {
  private constructor(
    readonly userId: string,
    private readonly key: CryptoKey,
  ) {}

  /** O cofre desta conta, se ela já baixou o app neste aparelho. */
  static async of(userId: string): Promise<Vault | undefined> {
    const row = await read<KeyRow>(KEYS, userId)
    return row && new Vault(userId, row.key)
  }

  static async create(userId: string): Promise<Vault> {
    const known = await Vault.of(userId)
    if (known) return known
    const key = await createKey()
    const row: KeyRow = { key, seenAt: Date.now() }
    await write([KEYS], (store) => store(KEYS).put(row, userId))
    return new Vault(userId, key)
  }

  async get<T>(name: string): Promise<T | undefined> {
    const place = `${this.userId}/${name}`
    const box = await read<Box>(BOXES, place)
    return box && open<T>(this.key, place, box)
  }

  async put(name: string, value: unknown): Promise<void> {
    const place = `${this.userId}/${name}`
    const box = await seal(this.key, place, value)
    await write([BOXES], (store) => store(BOXES).put(box, place))
  }

  async getBytes(name: string): Promise<ArrayBuffer | undefined> {
    const place = `${this.userId}/${name}`
    const box = await read<Box>(BOXES, place)
    return box && openBytes(this.key, place, box)
  }

  async putBytes(name: string, bytes: BufferSource): Promise<void> {
    const place = `${this.userId}/${name}`
    const box = await sealBytes(this.key, place, bytes)
    await write([BOXES], (store) => store(BOXES).put(box, place))
  }

  /** Tudo que começa com este nome, já aberto. */
  async list<T>(prefix: string): Promise<Map<string, T>> {
    const db = await database()
    const store = db.transaction(BOXES).objectStore(BOXES)
    const range = all(this.userId, prefix)
    const [places, boxes] = await Promise.all([
      asked(store.getAllKeys(range)),
      asked(store.getAll(range) as IDBRequest<Box[]>),
    ])
    const values = await Promise.all(boxes.map((box, i) => open<T>(this.key, String(places[i]), box)))
    return new Map(values.map((value, i) => [String(places[i]).slice(this.userId.length + 1), value]))
  }

  async names(prefix: string): Promise<string[]> {
    const db = await database()
    const places = await asked(db.transaction(BOXES).objectStore(BOXES).getAllKeys(all(this.userId, prefix)))
    return places.map((place) => String(place).slice(this.userId.length + 1))
  }

  async drop(...names: string[]): Promise<void> {
    if (names.length === 0) return
    await write([BOXES], (store) => {
      for (const name of names) store(BOXES).delete(`${this.userId}/${name}`)
    })
  }

  /** Apaga a chave e as caixas desta conta. Sem a chave, nem uma cópia antiga das caixas se abre. */
  static async erase(userId: string): Promise<void> {
    await write([KEYS], (store) => store(KEYS).delete(userId))
    await write([BOXES, OWNER], (store) => {
      store(BOXES).delete(all(userId))
      const owner = store(OWNER).get(OWNER) as IDBRequest<Owner | undefined>
      owner.onsuccess = () => {
        if (owner.result?.userId === userId) store(OWNER).delete(OWNER)
      }
    })
  }

  static owner = () => read<Owner>(OWNER, OWNER)

  static async setOwner(userId: string, locked: boolean): Promise<void> {
    const owner: Owner = { userId, locked }
    const row = await read<KeyRow>(KEYS, userId)
    await write([OWNER, KEYS], (store) => {
      store(OWNER).put(owner, OWNER)
      if (row && !locked) store(KEYS).put({ ...row, seenAt: Date.now() }, userId)
    })
  }

  /** Conta que não é a de agora e não aparece há [limit]: os dados dela não ficam esquecidos no aparelho. */
  static async eraseForgotten(limit: number): Promise<void> {
    const owner = await Vault.owner()
    for (const userId of await Vault.accounts()) {
      if (userId === owner?.userId && !owner.locked) continue
      const row = await read<KeyRow>(KEYS, userId)
      if (Date.now() - (row?.seenAt ?? 0) > limit) await Vault.erase(userId)
    }
  }

  /** As contas com cofre neste aparelho. Olhar não cria nada: quem não baixou o app continua sem cofre. */
  static async accounts(): Promise<string[]> {
    const known = await indexedDB.databases?.()
    if (known && !known.some((found) => found.name === NAME)) return []
    const db = await database()
    return (await asked(db.transaction(KEYS).objectStore(KEYS).getAllKeys())).map(String)
  }
}
