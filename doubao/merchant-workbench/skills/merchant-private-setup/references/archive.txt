import { principal } from './identity';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { gunzipSync } from 'node:zlib';
import {
  DRIZZLE_DATABASE,
  McpTools,
  McpTool,
  type PostgresJsDatabase,
  type Infer,
  type McpContext,
  type McpToolResult,
} from '@lark-apaas/fullstack-nestjs-core';
import { merchantSnapshots as table } from '../../database/schema';

const revision = z.number().int().min(0).max(2147483646);
const blob = z
  .string()
  .min(10)
  .max(32000)
  .regex(/^[A-Za-z0-9_-]+$/);
const Read = {};
const scopeCheck = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const Save = {
  scope: scopeCheck.describe('本次编辑开始时 project_read 返回的账号校验值。'),
  expectedRev: revision.describe('最近一次读取的本人版本号，首次为 0。'),
  payload: blob.describe('由工作台生成的 gzip、base64url 项目存档，原样传递。'),
};
const Receipt = {
  scope: scopeCheck
    .optional()
    .describe('当前账号校验值，仅用于阻止切号后的误写。'),
  rev: revision.optional().describe('服务端版本号，0 表示无存档。'),
  at: z.number().int().positive().optional().describe('服务器保存时间，毫秒。'),
  error: z
    .enum(['AUTH', 'IDENTITY', 'CONFLICT', 'QUOTA', 'CORRUPT'])
    .optional()
    .describe('失败原因，不可自动重试。'),
};
const Contents = {
  ...Receipt,
  payload: blob.optional().describe('仅供工作台核验和还原的本人项目。'),
};
const empty = {
  scope: undefined,
  rev: undefined,
  at: undefined,
  error: undefined,
};
const stamp = { rev: table.revision, at: table.savedMs };

@Injectable()
export class ArchiveService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}
  async read(user: McpContext['user']): Promise<Infer<typeof Contents>> {
    const owner = principal(user);
    if (!owner) return { ...empty, payload: undefined, error: 'AUTH' };
    const [row] = await this.db
      .select({ ...stamp, payload: table.payload })
      .from(table)
      .where(
        and(eq(table.ownerId, owner.id), eq(table.accountScope, owner.scope)),
      )
      .limit(1);
    return { ...empty, scope: owner.scope, payload: undefined, rev: 0, ...row };
  }
  async save(
    user: McpContext['user'],
    input: Infer<typeof Save>,
  ): Promise<Infer<typeof Receipt>> {
    const owner = principal(user);
    if (!owner) return { ...empty, error: 'AUTH' };
    if (input.scope !== owner.scope) return { ...empty, error: 'IDENTITY' };
    const { payload, expectedRev } = input;
    try {
      const v = JSON.parse(
        gunzipSync(Buffer.from(payload, 'base64url'), {
          maxOutputLength: 22 * 1024 * 1024,
        }).toString('utf8'),
      );
      if (
        !v?.view ||
        !v.project?.active ||
        !Array.isArray(v.project.products) ||
        !v.project.products.some(
          (p: { id: string }) => p.id === v.project.active,
        )
      )
        return { ...empty, error: 'CORRUPT' };
    } catch {
      return { ...empty, error: 'CORRUPT' };
    }
    if (expectedRev >= 2147483646) return { ...empty, error: 'QUOTA' };
    const values = { revision: expectedRev + 1, savedMs: Date.now(), payload };
    const [row] =
      expectedRev === 0
        ? await this.db
            .insert(table)
            .values({ ...values, ownerId: owner.id, accountScope: owner.scope })
            .onConflictDoNothing({ target: table.accountScope })
            .returning(stamp)
        : await this.db
            .update(table)
            .set(values)
            .where(
              and(
                and(
                  eq(table.ownerId, owner.id),
                  eq(table.accountScope, owner.scope),
                ),
                eq(table.revision, expectedRev),
              ),
            )
            .returning(stamp);
    return row
      ? { ...empty, scope: owner.scope, ...row }
      : { ...empty, error: 'CONFLICT' };
  }
}

@McpTools()
export class ArchiveTools {
  constructor(private readonly archive: ArchiveService) {}
  @McpTool({
    name: 'project_read',
    title: '恢复上次项目',
    description:
      '打开跨境工作台或核对写入时读取当前登录者的项目。返回版本和存档，版本为 0 表示尚未保存。出错时保留页面改动。',
    inputSchema: Read,
    outputSchema: Contents,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  })
  async read(
    _input: Infer<typeof Read>,
    ctx: McpContext,
  ): Promise<McpToolResult<typeof Contents>> {
    return { structuredContent: await this.archive.read(ctx.user) };
  }
  @McpTool({
    name: 'project_save',
    title: '保存当前项目',
    description:
      '用户授权后，使用工作台提供的完整存档和先前读取的版本更新本人项目。返回版本和保存时间。冲突或超时先读回，禁止盲目覆盖。',
    inputSchema: Save,
    outputSchema: Receipt,
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
  })
  async save(
    input: Infer<typeof Save>,
    ctx: McpContext,
  ): Promise<McpToolResult<typeof Receipt>> {
    return {
      structuredContent: await this.archive.save(ctx.user, input),
    };
  }
}
