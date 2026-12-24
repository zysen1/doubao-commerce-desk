#!/usr/bin/env python3
"""为 3.5.1 生成商家服务或 Notion 版本，保留 3.4.0 的个人存档打包方式。"""
import argparse
import io
import json
import os
import re
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit
from zipfile import BadZipFile, ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'dist' / 'doubao-commerce-desk-3.4.0.zip'
CLOUD = ROOT / 'dist' / 'doubao-commerce-desk-3.5.1.zip'
OUTPUT = ROOT / '交付' / '跨境电商运营工作台-个人存档.zip'
WORKBENCH = 'com.doubao/workbench/'
INDEX = WORKBENCH + 'web/index.html'
META = b'<meta name="project-service" content="archive">'
MIAODA = 'miaoda.feishu.cn'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check_url(url, trusted_host=None):
    # Reject controls before urlsplit can strip them. Only plain DNS names and
    # simple route components are accepted. Never include the supplied URL in errors.
    require(re.fullmatch(r'https://[A-Za-z0-9.-]+/[A-Za-z0-9_/-]+', url) and len(url) <= 1024,
            '请使用不含凭据、端口、查询串或片段的 HTTPS 正式服务地址。')
    parts = urlsplit(url)
    host = parts.hostname
    require(host and len(host) <= 253 and re.fullmatch(
        r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}', host), '服务域名无效。')
    allowed = host == MIAODA or host.endswith('.' + MIAODA)
    if trusted_host is not None:
        require(host == trusted_host.lower(), '白名单必须与服务的完整域名一致。')
        allowed = True
    require(allowed, '请核对妙搭正式服务域名。自有服务需使用 --trusted-host 指定完整域名。')
    route = parts.path.strip('/').lower().split('/')
    require('//' not in parts.path and ('mcp' in route or 'mcp' in host.split('.')),
            '请复制 MCP 服务地址，勿使用应用首页或编辑链接。')
    blocked = {'preview', 'debug', 'dev', 'test', 'staging', 'sandbox', 'token', 'apikey', 'secret'}
    require(not blocked.intersection(route + host.split('.')), '请核对生产环境和身份验证方式。')
    return url


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def package(source, url=None, trusted_host=None, variant='personal'):
    require(variant in ('personal', 'merchant', 'notion'), '未知的存档类型。')
    if variant == 'notion':
        require(not url and not trusted_host, 'Notion 版本仅连接官方服务，无需指定地址。')
        endpoint = 'https://mcp.notion.com/mcp'
    else:
        require(bool(url), '需要已发布的 MCP 地址。')
        endpoint = check_url(url, trusted_host)
    with ZipFile(source) as z:
        files = z.infolist()
        require(len(files) <= 1024 and len(set(z.namelist())) == len(files), 'ZIP 项目过多或重复。')
        require(sum(i.file_size for i in files) <= 16_000_000 and
                all(i.file_size <= 2_000_000 for i in files), '源文件超过工作台大小限制。')
        require(all('..' not in PurePosixPath(i.filename).parts and '\\' not in i.filename and
                    (i.filename in ('plugin.json', 'mcp.json') or
                     i.filename.startswith(('com.doubao/', 'skills/'))) for i in files),
                '源包包含预期外的文件。')
        data = {i.filename: z.read(i) for i in files}

    plugin = json.loads(data['plugin.json'])
    ext = plugin['extensions']['com.doubao']
    personal = variant == 'personal'
    version, name = ('3.4.0', 'merchant-operations-v340') if personal else ('3.5.1', 'merchant-cloud-v351')
    require(plugin['version'] == version and plugin['name'] == name
            and set(ext['mcpServers']) == {'feishu' if personal else 'deskcloud351'}
            and set(json.loads(data['mcp.json'])['mcpServers']) == {'feishu' if personal else 'deskcloud351'},
            '请使用未经修改的 ' + version + ' 标准分发包。')
    cloud = b'<meta name="project-service" content="cloud">'
    html = data[INDEX]
    require(html.count(b'<head>') == 1 and b'initial-project' not in html
            and html.count(b'project-service') == html.count(cloud) == int(not personal),
            '工作台入口已变更。')
    app = data[WORKBENCH + 'web/app.js']
    require(all(k in app for k in (b'project-service', b'project_read', b'project_save')),
            '该工作台版本尚未支持存档。')
    key = 'archive' if personal else 'deskteam351'
    if personal:
        plugin['name'] = 'merchant-archive-v340'
        suffix, label = '个人存档', '个人项目存档'
        detail = '按当前登录账号读取与保存工作台项目进度。'
        data[INDEX] = html.replace(b'<head>', b'<head>' + META, 1)
    else:
        if variant == 'merchant':
            plugin['name'] = 'merchant-operations-v351'
            suffix, label = '商家版', '跨境项目 · 商家 3.5'
            detail = '授权后自动保存商品、客户、草稿和进度。存档服务由工作台提供方管理，按登录账号隔离。'
        else:
            require(b'notion-get-self' in app and b'notion-list-pages' in app, '缺少 Notion 存档支持。')
            key = 'desknotion351'
            plugin['name'] = 'merchant-notion-v351'
            suffix, label = 'Notion', '跨境项目 · Notion 3.5'
            detail = '授权后在本人的 Notion 私人页面自动保存商品、客户、报价与草稿。请勿共享或移动存档。'
        data[INDEX] = html.replace(cloud, cloud.replace(b'cloud', variant.encode()))
        ext['displayDescription']['zh'] = '工厂找客户、核报价，网店做推广、跟订单。' + detail
    ext['displayName'] = {'zh': '跨境电商运营工作台 · ' + suffix,
                          'en': 'Global Commerce Desk ' + variant.title()}
    ext['mcpServers'] = {key: {'displayName': {'zh': label}, 'displayDescription': {'zh': detail}}}
    data['plugin.json'] = encode(plugin)
    data['mcp.json'] = encode({'mcpServers': {key: {'type': 'streamable-http', 'url': endpoint}}})
    require(sum(len(v) for k, v in data.items() if k.startswith(WORKBENCH)) <= 5 * 1024 * 1024,
            '工作台资源超过 5 MiB。')
    require(sum(map(len, data.values())) <= 16_000_000 and
            all(len(blob) <= 2_000_000 for blob in data.values()), '输出文件超过工作台大小限制。')
    result = io.BytesIO()
    with ZipFile(result, 'w') as z:
        for name, blob in sorted(data.items()):
            info = ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            z.writestr(info, blob, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(result) as z:
        require(len(result.getvalue()) <= 16_000_000 and z.testzip() is None, '输出包校验失败。')
    return result.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('--variant', choices=['personal', 'merchant', 'notion'], default='personal')
    parser.add_argument('--url', help='已发布应用的 MCP HTTPS 地址')
    parser.add_argument('--trusted-host', help='自有存档服务完整域名，仅精确匹配')
    parser.add_argument('--output', type=Path, help='新的 ZIP 路径，已有文件不会覆盖')
    args = parser.parse_args()
    if not args.output:
        args.output = OUTPUT if args.variant == 'personal' else OUTPUT.with_name('desk-' + args.variant + '-3.5.zip')
    try:
        require(args.output.suffix.lower() == '.zip' and args.output.resolve() != SOURCE.resolve(),
                '请另选新的 ZIP 输出路径。')
        raw = package(SOURCE if args.variant == 'personal' else CLOUD, args.url, args.trusted_host, args.variant)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'wb') as out:
            out.write(raw)
    except FileExistsError:
        parser.error('目标已存在，请用 --output 选择新的文件名。')
    except (ValueError, BadZipFile, OSError, KeyError, TypeError) as exc:
        parser.error(str(exc) if type(exc) is ValueError else '请检查标准分发包和本机输出权限。')
    print('工作台安装包已生成，导入后请核对服务授权与读写结果。')


if __name__ == '__main__':
    main()
