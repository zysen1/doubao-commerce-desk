# 产品建模与素材导出 · Blender

VE-01 是演示用的概念产品。瓶身直径 77 mm，含提环总高 243 mm，瓶上印有 600 mL。瓶身、旋盖、密封圈、提环、轴件和标志可分别编辑。直径与总高分别控制横向和纵向比例，容量只控制印字。模板不计算真实容积、保温时长或生产公差。发布前请按实物校对形状、规格和商标授权。

## 三个可调模板

| 参数 | 演示产品 | 默认外形尺寸 | 默认容量印字 | 默认色 |
| --- | --- | --- | --- | --- |
| `--template bottle` | 户外水壶 | 直径 77 mm，高 243 mm | 600 mL | `#94C7E5` |
| `--template box` | 折叠包装纸盒 | 宽 90 mm，深 45 mm，高 150 mm | 留空 | `#CBBAF0` |
| `--template can` | 铝制饮料罐 | 直径 66 mm，高 122 mm | 330 mL | `#C4E6A1` |

省略 `--template` 默认生成水壶。纸盒带纸边、端盖和独立烫印图形。饮料罐带底圈、卷边、拉环和柑橘插画。图案属于模板，换品牌时可在 Blender 中替换或隐藏。用于实际商品前，请确认图案、配色、容量与产品一致。

## 随附素材

安装包自带水壶、盒子和饮料罐的可编辑 Blender 与 GLB 模板。源码在 `public/renders/` 保存模型和静音示例短片 `compact.mp4`，在 `data/thumbnails/` 保存商品预览图。预览和下载无需另装 Blender。重新渲染场景时才需要下面的工具。

## 在项目根目录运行

可安装 Blender 4.5 并把 `blender` 放入 PATH，或用 Python 3.11 创建独立环境。

```sh
python3.11 -m venv "$HOME/.cache/vela-blender/env"
"$HOME/.cache/vela-blender/env/bin/python" -m pip install 'bpy==4.5.18'
```

生成另一款产品时，请为每次任务使用独立的输出目录。同名文件会覆盖。

```sh
python3 blender/build.py --out ./exports/VE-02 \
  --brand '望岳' --color '#25334E' --width 88 --height 216 --volume 750 \
  --size 1024 --samples 16 --views front,angle,detail,hero
python3 blender/verify.py ./exports/VE-02
```

复现冰川蓝演示款可使用下列命令。珊瑚橙和鼠尾草绿分别使用 `#F07755` 与 `#9AB59C`，以 `--render-only --views angle --size 1024 --samples 16` 输出后另存。

```sh
python3 blender/build.py --out ./exports/VE-01 \
  --brand VELA --color '#94C7E5' --width 77 --height 243 --volume 600 \
  --size 1400 --samples 24 --views front,angle,detail,hero
```

生成纸盒和易拉罐时文件名保持一致，仍为 `vela.glb`、`vela.blend` 与各视角同名的 PNG。随附的示例文件按模板名另存以便浏览。

```sh
python3 blender/build.py --template box --out ./exports/carton \
  --width 90 --depth 45 --height 150 --brand VELA --views angle
python3 blender/build.py --template can --out ./exports/drink \
  --width 66 --height 122 --volume 330 --brand VELA --views angle
```

## 接入工作台

- `--out` 为必填目录。服务端应生成任务目录，并用参数数组直接启动命令。等待进程成功结束后再将文件加入素材库。
- `--views` 可组合 `front`、`angle`、`side`、`detail`、`hero`。每个视角对应同名 PNG。默认生成正面、斜侧面与特写。传入 `none` 只导出模型，传入 `--render-only` 只出图片。
- `--brand` 最多 32 个可打印字符。仅在水壶模板使用 `VELA` 时附带示例山峰标志。传入空字符串可留白。中文使用系统字体，可设置 `VELA_FONT` 指向有权使用且覆盖所需字形的字体文件。
- `--color` 使用六位十六进制 sRGB 色值。脚本会根据瓶身明度自动切换深浅两种文字颜色。
- `--width` 支持 30 至 350 mm，`--height` 支持 50 至 500 mm，纸盒参数 `--depth` 支持 10 至 300 mm。大幅改变长宽比也会改变转轴和字标比例。`--volume` 支持 0 至 5000 mL，0 表示隐藏容量。
- `--size` 支持 128 至 4096 像素，`--samples` 支持 1 至 256。交互预览可用 `--size 640 --samples 8 --views angle`。
- 启动器优先使用当前 Python 可导入的 bpy。也可通过 `BLENDER` 指定可执行文件，或通过 `VELA_PYTHON` 指定已安装 bpy 的解释器。脚本在独立进程里新建空场景，请勿直接在有未保存内容的 Blender 会话中执行 `bottle.py`。
- `verify.py` 用标准库检查 GLB 结构、BLEND 文件大小和 PNG 数据完整性。交付前还用 Blender 分别读取三个示例的源文件和 GLB，确认相同模型的尺寸一致。水壶的外包尺寸为 77.40 × 77.07 × 243.00 mm，包含凸出的转轴和印字。


## 工作台与视频

工作台可离线读取模板网格，支持鼠标或触控旋转、键盘方向键微调、主体换色、规格调整、中文换标和导出。前端 PNG 与 GLB 使用调整后的形状和字样，Blender 下载按钮提供随附的原始模板。自定义商品会清除示例容量、VELA 山峰和字样，默认隐藏饮料罐与纸盒上的装饰图案。前端用软件绘制三维网格，禁用 WebGL 仍可操作。工作台快速预览与 Cycles 渲染的照明效果会有差别。

水壶样片展示穿绳回弹、旋盖特写与品牌定格。公开版采用静音视频。

```sh
PY="$HOME/.cache/vela-blender/env/bin/python"
"$PY" -m pip install 'imageio-ffmpeg==0.8.2'
"$PY" blender/reel.py --frames ./exports/reel-frames --width 540 --samples 3 \
  --out ./exports/reel.mp4 --mini ./exports/mini.mp4
```

可用 `--score` 加上已获授权的音轨。`--preview` 只渲染关键帧。正式渲染会跳过已有帧，预览与正式制作请使用不同的帧目录。若更改商品与品牌，还需修改 `reel.py` 中对应模型、片尾字标和容量。此片按演示水壶的提环与尺寸设计。
