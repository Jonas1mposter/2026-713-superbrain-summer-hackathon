// 数据访问抽象层（当前为内存空实现，未连接任何数据库）。
//
// 设计意图：上层 services / routes 只依赖 Repository<T> 接口，
// 主题确定后只需在本文件实现具体的数据源（首选 Cloudflare D1，免费 5GB、无 MAU 上限），
// 业务代码无需改动。这是"先搭骨架、后接数据"的关键解耦点。

export interface Entity {
  id: string
}

export interface Repository<T extends Entity> {
  list(): Promise<T[]>
  get(id: string): Promise<T | null>
  create(input: Omit<T, 'id'>): Promise<T>
}

// 占位实现：始终返回空 / 抛“未接入”错误。
class InMemoryRepository<T extends Entity> implements Repository<T> {
  async list(): Promise<T[]> {
    return []
  }
  async get(): Promise<T | null> {
    return null
  }
  async create(): Promise<T> {
    throw new Error('数据层尚未接入：请在 repository.ts 实现 Repository 以连接数据库')
  }
}

// 工厂方法：未来可根据环境变量（如 env.DB_PROVIDER）切换数据源。
// 例：'d1' -> D1Repository（Cloudflare D1），'memory' -> 当前占位实现。
export function createRepository<T extends Entity>(): Repository<T> {
  // const provider = process.env.DB_PROVIDER // 'memory' | 'd1'
  return new InMemoryRepository<T>()
}
