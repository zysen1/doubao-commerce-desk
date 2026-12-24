#!/usr/bin/env python3
"""从官方 3.4.0 分发包制作连接指定存档服务的本机专用副本。"""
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


def package(source, url, trusted_host=None):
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
    require(plugin['version'] == '3.4.0' and plugin['name'] == 'merchant-operations-v340'
            and set(ext['mcpServers']) == {'feishu'}
            and set(json.loads(data['mcp.json'])['mcpServers']) == {'feishu'},
            '请使用未经修改的 3.4.0 标准分发包。')
    require(data[INDEX].count(b'<head>') == 1 and b'project-service' not in data[INDEX]
            and b'initial-project' not in data[INDEX], '工作台入口已变更。')
    app = data[WORKBENCH + 'web/app.js']
    require(all(k in app for k in (b'project-service', b'project_read', b'project_save')),
            '该工作台版本尚未支持个人存档。')
    plugin['name'] = 'merchant-archive-v340'
    ext['displayName'] = {'zh': '跨境电商运营工作台 · 个人存档', 'en': 'Global Commerce Desk Personal Archive'}
    ext['mcpServers'] = {'archive': {
        'displayName': {'zh': '个人项目存档'},
        'displayDescription': {'zh': '按当前登录账号读取与保存工作台项目进度。'},
    }}
    data['plugin.json'] = encode(plugin)
    data['mcp.json'] = encode({'mcpServers': {'archive': {'type': 'streamable-http', 'url': endpoint}}})
    data[INDEX] = data[INDEX].replace(b'<head>', b'<head>' + META, 1)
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
    parser.add_argument('--url', required=True, help='已发布应用的 MCP HTTPS 地址')
    parser.add_argument('--trusted-host', help='自有存档服务完整域名，仅精确匹配')
    parser.add_argument('--output', type=Path, default=OUTPUT, help='新的 ZIP 路径，已有文件不会覆盖')
    args = parser.parse_args()
    try:
        require(args.output.suffix.lower() == '.zip' and args.output.resolve() != SOURCE.resolve(),
                '请另选新的 ZIP 输出路径。')
        raw = package(SOURCE, args.url, args.trusted_host)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'wb') as out:
            out.write(raw)
    except FileExistsError:
        parser.error('目标已存在，请用 --output 选择新的文件名。')
    except (ValueError, BadZipFile, OSError, KeyError, TypeError) as exc:
        parser.error(str(exc) if type(exc) is ValueError else '请检查标准分发包和本机输出权限。')
    print('本机专用包已生成，导入后请核对服务授权与读写结果。')


if __name__ == '__main__':
    main()
