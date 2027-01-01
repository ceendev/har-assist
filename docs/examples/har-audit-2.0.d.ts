// HAR Audit 2.0。接口描述 comment 字符串解码后的 JSON 对象。
// 每个 HAR 节点的 comment 保存序列化后的对象，解码后的 comment 保存原始纯文本备注。
// 可选字段不使用 null 代替缺省，实际值和预期值除外。
type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
type AuditStatus = "passed" | "failed" | "unaudited" | "unauditable" | "error"

/** log.comment */
export interface Audit {
  /** 文件级协议标识，严格匹配大写字符串。 */
  engine: "AUDITHAR"
  /** 审计版本按数字分段比较。标识匹配且 log.version >= 1.2、此版本 >= 2.0 时开启审计。 */
  version: string
  id?: string
  name?: string
  producer?: { name: string, version?: string }
  startedDateTime?: string
  endedDateTime?: string
  context?: { name: string, value: JsonValue }[]
  scripts?: { name: string, source: string, description?: string }[]
  status?: AuditStatus
  description?: string
  information?: string
  errors?: { code?: string, information: string }[]
  comment?: string
}

/** log.entries[i].comment */
export interface AuditEntry {
  id: number
  name?: string
  platform?: string
  platformVersion?: string
  comment?: string
}

/** log.entries[i].request.comment */
export interface AuditRequest {
  status?: AuditStatus
  code?: string
  description?: string
  information?: string
  url?: { host?: AuditField, path?: AuditField }
  comment?: string
}

/** log.entries[i].request.postData.comment */
export interface AuditPost {
  /** 根字段及可选的 $body 整体结论。 */
  fields?: AuditField[]
  comment?: string
}

/** 请求头和查询参数各自的 comment，以及 URL、正文和递归子项。 */
export interface AuditField {
  name?: string
  value?: JsonValue
  expected?: JsonValue
  ownership?: string
  description?: string
  inputs?: string
  algorithm?: string
  information?: string
  status?: AuditStatus
  code?: string
  children?: AuditField[]
  comment?: string
}

// AuditResponse 及响应头审计预留，当前保留响应原有的 comment。
