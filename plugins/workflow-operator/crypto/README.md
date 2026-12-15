# 通用摘要与 API 签名算子（workflow-operator）

安装并启用后，宿主按方法名注册三个算子：

- `crypto.md5`：UTF-8 字符串 → 32 位小写 MD5 十六进制
- `crypto.sha1`：UTF-8 字符串 → 40 位小写 SHA-1 十六进制
- `crypto.yikeHeaders`：读取沙箱时钟和随机数，生成弈客公开直播 API 的签名请求头（非幂等，不访问网络）

## Workflow 调用

```json
{
  "id": "digest",
  "call": "crypto.md5",
  "args": {},
  "bindings": [
    { "from": "sourceText", "path": "$", "as": "text" }
  ],
  "yield": true
}
```

`md5` 与 `sha1` 都接收单个对象 `{ text: string }`，返回摘要字符串。空字符串和 Unicode 字符串均按 UTF-8 处理；非法 UTF-16 孤立代理项按 U+FFFD 替换。`yikeHeaders` 接收空对象或可选的 `timestamp` / `curtime` / `nonce`，返回弈客直播 API 的签名请求头；生产调用省略这三个字段时使用沙箱内当前时间和随机数，固定参数仅用于 smoke 验证。

## 设计边界

- 纯 JavaScript 自实现，不引入第三方依赖，不使用宿主加密 API。
- MD5 / SHA-1 是纯计算、幂等方法；`yikeHeaders` 是非幂等 I/O 方法，只读取沙箱时钟与随机数，不联网、不调用宿主 API。
- MD5 与 SHA-1 仅用于兼容既有协议签名、内容指纹等用途，不应作为密码存储或抗碰撞安全方案。
- `yikeHeaders` 只封装已验证的弈客公开 API 签名算法；不承担 HTTP 请求或业务结果解析。

## 验证

`plugin.json` 的 `smoke` 覆盖空字符串、ASCII、中文 UTF-8 测试向量，以及固定时间戳 / nonce 下的弈客签名结果，安装时由宿主在沙箱中逐字段校验。

## 许可证

MIT，与本仓库一致。
