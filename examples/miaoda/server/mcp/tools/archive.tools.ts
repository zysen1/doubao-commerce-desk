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
import { deskSnapshots as table } from '../../database/schema';

const revision = z.number().int().min(0).max(2147483646);
const blob = z
  .string()
  .min(10)
  .max(32000)
  .regex(/^[A-Za-z0-9_-]+$/);
const Read = {};
export const Save = {
  expectedRev: revision.describe('最近一次读取的本人版本号，首次为 0。'),
  payload: blob.describe('由工作台生成的 gzip、base64url 项目存档，原样传递。'),
};
const Receipt = {
  rev: revision.optional().describe('服务端版本号，0 表示无存档。'),
  at: z.number().int().positive().optional().describe('服务器保存时间，毫秒。'),
  error: z
    .enum(['AUTH', 'CONFLICT', 'QUOTA', 'CORRUPT'])
    .optional()
    .describe('失败原因，不可自动重试。'),
};
const Contents = {
  ...Receipt,
  payload: blob.optional().describe('仅供工作台核验和还原的本人项目。'),
};
const empty = { rev: undefined, at: undefined, error: undefined };
const stamp = { rev: table.revision, at: table.savedMs };

@Injectable()
export class ArchiveService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}
  async read(owner: string | undefined): Promise<Infer<typeof Contents>> {
    if (!owner) return { ...empty, payload: undefined, error: 'AUTH' };
    const [row] = await this.db
      .select({ ...stamp, payload: table.payload })
      .from(table)
      .where(eq(table.ownerId, owner))
      .limit(1);
    return { ...empty, payload: undefined, rev: 0, ...row };
  }
  async save(
    owner: string | undefined,
    input: Infer<typeof Save>,
  ): Promise<Infer<typeof Receipt>> {
    if (!owner) return { ...empty, error: 'AUTH' };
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
            .values({ ...values, ownerId: owner })
            .onConflictDoNothing({ target: table.ownerId })
            .returning(stamp)
        : await this.db
            .update(table)
            .set(values)
            .where(
              and(eq(table.ownerId, owner), eq(table.revision, expectedRev)),
            )
            .returning(stamp);
    return row ? { ...empty, ...row } : { ...empty, error: 'CONFLICT' };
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
    return { structuredContent: await this.archive.read(ctx.user.userId) };
  }
  @McpTool({
    name: 'project_save',
    title: '保存当前项目',
    description:
      '用户启用自动保存后，使用工作台提供的完整存档和先前读取的版本更新本人项目。返回版本和保存时间。冲突或超时先读回，禁止盲目覆盖。',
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
      structuredContent: await this.archive.save(ctx.user.userId, input),
    };
  }
}
