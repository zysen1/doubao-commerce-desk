---
name: desk-resume
description: 恢复当前登录者上次使用的跨境运营项目，在用户启用自动保存后更新进度。
---

使用 project_read 查询本人存档。版本为 0 表示没有历史记录。只有工作台提供完整的 payload 且用户开启自动保存时，才把该值和已读的版本号 expectedRev 传给 project_save。保存后用 project_read 核对版本和原文。连接超时或版本冲突时保留当前页面，重新读取再让用户选择。不得在对话中展示存档内容，不要推测、拼凑或跨账号复用数据。
