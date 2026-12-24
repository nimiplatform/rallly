# Rallly 会议排期伴侣

Rallly 会议排期伴侣是原生 Nimi 桌面客户端，通过官方 **OpenAPI v1** 直连你的**自建 Rallly 服务器**（或 **Rallly Cloud Pro** 空间）。你可以查看真实投票选项与参与者回应、复制公开投票链接让他人无需登录直接投票、经明确确认后创建/确认排期/删除投票、导出 `.ics` 日历文件，并按需调用 Nimi Runtime 的 **AI 排期助手**。

## 快速开始

1. **生成 Space API Key** — 在自建 Rallly（所有空间免费支持 API v1）或 Rallly Cloud Pro 空间的 **Space Settings -> API Keys** 中创建 API Key。
2. **连接服务器** — 启动后输入你的 Rallly 服务器地址（如 `https://rallly.example.com` 或 `https://api.rallly.co`）和 Space API Key，点击 **Test Connection** 验证后再点击 **Connect to Rallly**。
3. **查看投票与分享真实链接** — 选择任意投票即可查看所有候选时间、实时票数与参与者可用性矩阵；复制服务器生成的真实 `inviteUrl` 给其他浏览器投票后点击 **Refresh** 即可看到最新票数。
4. **创建、定档或删除投票** — 创建新投票、定档最终时间（可选是否通知参与者）及删除投票均需明确二次确认后才向服务器提交写入请求。

## 配置与 AI 助手

- 连接自建 Rallly 后即可直接使用全部排期与管理功能，启动时不强制登录 Nimi。
- 点击 **AI Assistant** 可按需调用 `scheduler` 文本生成槽位总结共识与冲突、起草确认通知或从自然语言生成投票草案（草案仍需在创建弹窗中核对确认后才会发布）。

## 数据与隐私

- 服务器地址与经 Electron `safeStorage` 加密的 Space API Key 保存在本机 Nimi Host Profile 的 `userData/rallly-companion/` 目录中，绝不以明文落盘；若系统加密不可用，密钥仅保留在当前会话内存中。
- 所有请求均经由受控主进程代理转发至你明确配置的服务器源，渲染进程无法读取原始 API Key。

## 已知限制

- 需要可访问的自建 Rallly（支持 OpenAPI v1）或 Rallly Cloud Pro 空间（免费版 Rallly Cloud 会返回 `403 SPACE_NOT_PRO`）。
- 未连接服务器时不提供虚假演示数据。

## 帮助与上游项目

- 问题反馈：[Nimi Issues](https://github.com/nimiplatform/nimi/issues)
- 上游开源项目（AGPL-3.0）：https://github.com/lukevella/rallly
