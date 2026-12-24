---
name: merchant-project
description: 在商家本人授权的跨境工作台内读取或更新本人最近一个项目。
---

仅在商家使用本工作台时调用。用 project_read 读取当前账号的项目。rev 为 0 表示空项目。不要把项目正文或账号标识输出到会话。只接受工作台生成的完整 payload，用上次读取的 scope 与 expectedRev 调用 project_save。禁止跨账号复制、篡改标识或拼接项目内容。随后用 project_read 读回，版本与内容一致后再报告成功。若账号变化，停止写入并重新打开工作台。冲突和超时先保留当前更改，不得自动覆盖。
