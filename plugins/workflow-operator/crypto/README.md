# 通用摘要算法算子（workflow-operator）

安装并启用后，宿主按方法名注册两个纯计算算子：

- `crypto.md5`：UTF-8 字符串 → 32 位小写 MD5 十六进制
- `crypto.sha1`：UTF-8 字符串 → 40 位小写 SHA-1 十六进制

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

两个方法都接收单个对象 `{ text: string }`，返回摘要字符串。空字符串和 Unicode 字符串均按 UTF-8 处理；非法 UTF-16 孤立代理项按 U+FFFD 替换。

## 设计边界

- 纯 JavaScript 自实现，不引入第三方依赖，不使用宿主加密 API。
- 零网络、零时钟、零随机数、零宿主能力；同一输入始终得到同一结果。
- MD5 与 SHA-1 仅用于兼容既有协议签名、内容指纹等用途，不应作为密码存储或抗碰撞安全方案。
- 当前仅实现 MD5 / SHA-1；不提供 HMAC 或其他算法。

## 验证

`plugin.json` 的 `smoke` 覆盖空字符串、ASCII 和中文 UTF-8 测试向量，安装时由宿主在沙箱中逐字段校验。

## 许可证

MIT，与本仓库一致。
