/**
 * 去掉 Vue 的响应式代理，得到可结构化克隆 / 可入库的纯对象。
 *
 * IndexedDB 的 put / bulkPut 走结构化克隆，遇到 Proxy 会直接抛 DataCloneError；
 * 而 stores 里的数据几乎都是 ref / reactive 的，展开运算符（{...obj}）只能剥掉最外层，
 * 嵌套的数组、对象仍是代理。所以写入前统一过一遍 JSON 往返（数据模型本身就是 JSON 安全的）。
 */
export function plain<T>(value: T): T {
  if (value === undefined || value === null) return value
  return JSON.parse(JSON.stringify(value)) as T
}
