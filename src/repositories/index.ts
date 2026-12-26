import { isTauri } from '@/utils/platform'
import type { Repo } from './types'

let instance: Repo | null = null
let pending: Promise<Repo> | null = null

/**
 * 取得当前平台的存储实现。浏览器 → IndexedDB（Dexie），桌面 / 安卓 → SQLite。
 * 两个实现按需动态加载，互不进入对方的包。
 */
export async function getRepo(): Promise<Repo> {
  if (instance) return instance
  if (pending) return pending
  pending = (async () => {
    let repo: Repo
    if (isTauri()) {
      const { SqliteRepo } = await import('./sqlite')
      repo = new SqliteRepo()
    } else {
      const { IndexedDbRepo } = await import('./indexeddb')
      repo = new IndexedDbRepo()
    }
    await repo.init()
    instance = repo
    return repo
  })()
  return pending
}

/** 测试用：切换实现后重置缓存。 */
export function resetRepoForTests(): void {
  instance = null
  pending = null
}
