# 维护者如何预装豆包技能

商家直接导入工作台即可使用随包的八项技能。以下步骤仅供维护者手动运行。安装、打开工作台和普通构建都不会触发搜索、登录或授权。

1. 按[豆包开发说明](https://open.doubao.com/document/plugin-docs-center/build/prepare-dev-env-dbx-cli)安装 dbx，在终端运行 `dbx auth login`，用 `dbx auth status` 核对目标账号。
2. 在仓库根目录运行 `node scripts/prepare-official-skills.mjs`。首次运行只预览，逐项列出待追加、已声明或跳过的技能。
3. 核对名称、来源和 ID。要追加全部匹配项，复制预览末尾带 `--apply` 和校验码的完整命令并手动执行。脚本重新查询，仅当匹配项和原清单与预览一致时才写入。未登录、查询失败或来源冲突时保持原状。
4. 检查 `doubao/merchant-workbench/com.doubao/workbench/preinstall-resources.json`，执行 `npm run build`。安装新版后在豆包工作中核验实际可用性。第三方服务仍需各账号单独授权，见[数据与插件](connections.md)。

候选名单包括电商选品、跨境商品信息优化、跨境广告&内容运营增长、跨境合规税务与履约、电商视觉文案策划、营销热点策略师、物流表格分析、电商商品素材、短视频脚本与分镜、电商客服方案、产品海报设计师、营销素材审核、商机赢单策略。仅在 `dbx workbench resource search` 返回唯一同名的 `official` 技能时采用。缺失或同名多项会跳过，其他匹配项仍可确认。脚本保留已有声明，不修改首页、上传或安装。

如只需一项，先运行 `node scripts/bind-resources.mjs 电商选品`，再将返回的完整 `source:type:id` 作为第二个参数重新运行。单项工具另可选商店技能或插件。两个脚本都排除个人和企业资源，不接受工程 ID 或分享链接代替预装标识。
