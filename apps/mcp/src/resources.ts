import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  getBoardBySlug,
  getLatestVersion,
  getVersionById,
  listBoards,
  type DbInstance,
} from '@moodmd/db';

function loadRubricMarkdown(kind: 'web' | 'mobile'): string {
  const filename = kind === 'web' ? 'web-rubric.md' : 'mobile-rubric.md';
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '..', '..', '..', '..', 'references', filename),
    path.resolve(here, '..', '..', '..', 'references', filename),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p, 'utf8');
    }
  }
  throw new Error(`Rubric file not found: ${filename}`);
}

function resolveActiveOrLatestVersion(db: DbInstance, slug: string) {
  const board = getBoardBySlug(db, slug);
  if (!board) {
    throw new Error(`Board not found for slug "${slug}"`);
  }
  const version = board.active_version_id
    ? getVersionById(db, board.active_version_id)
    : getLatestVersion(db, board.id);
  if (!version) {
    throw new Error(`Board "${slug}" has no generated design versions yet`);
  }
  return { board, version };
}

export function registerMcpResources(server: McpServer, db: DbInstance): void {
  server.resource(
    'boards-list',
    'designmd://boards',
    {
      description: 'JSON list of all MoodMD boards',
      mimeType: 'application/json',
    },
    async (uri) => {
      const boards = listBoards(db).map((b) => ({
        id: b.id,
        slug: b.slug,
        name: b.name,
        active_version: b.active_version_number,
        updated_at: b.updated_at,
      }));
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(boards, null, 2),
          },
        ],
      };
    },
  );

  server.resource(
    'board-design-md',
    new ResourceTemplate('designmd://board/{slug}/design-md', { list: undefined }),
    {
      description: 'Active version DESIGN.md for a MoodMD board (single platform or web if both exist)',
      mimeType: 'text/markdown',
    },
    async (uri, variables) => {
      const slug = String(variables.slug ?? '');
      const { version } = resolveActiveOrLatestVersion(db, slug);
      const md = version.design_md_web || version.design_md_mobile || version.design_md;
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/markdown',
            text: md,
          },
        ],
      };
    },
  );

  server.resource(
    'board-design-md-web',
    new ResourceTemplate('designmd://board/{slug}/design-md/web', { list: undefined }),
    {
      description: 'Active version Web DESIGN.md for a MoodMD board',
      mimeType: 'text/markdown',
    },
    async (uri, variables) => {
      const slug = String(variables.slug ?? '');
      const { version } = resolveActiveOrLatestVersion(db, slug);
      if (!version.design_md_web) {
        throw new Error(`Board "${slug}" v${version.version} has no web DESIGN.md`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/markdown',
            text: version.design_md_web,
          },
        ],
      };
    },
  );

  server.resource(
    'board-design-md-mobile',
    new ResourceTemplate('designmd://board/{slug}/design-md/mobile', { list: undefined }),
    {
      description: 'Active version Mobile DESIGN.md for a MoodMD board',
      mimeType: 'text/markdown',
    },
    async (uri, variables) => {
      const slug = String(variables.slug ?? '');
      const { version } = resolveActiveOrLatestVersion(db, slug);
      if (!version.design_md_mobile) {
        throw new Error(`Board "${slug}" v${version.version} has no mobile DESIGN.md`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/markdown',
            text: version.design_md_mobile,
          },
        ],
      };
    },
  );

  server.resource(
    'board-preview-tokens',
    new ResourceTemplate('designmd://board/{slug}/preview-tokens.json', { list: undefined }),
    {
      description: 'Active version preview_tokens JSON for a MoodMD board',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      const slug = String(variables.slug ?? '');
      const { version } = resolveActiveOrLatestVersion(db, slug);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: version.preview_tokens_json,
          },
        ],
      };
    },
  );

  server.resource(
    'rubric-web',
    'designmd://rubric/web',
    {
      description: 'Web UI synthesis rubric (dual-theme Light & Dark DESIGN.md specification)',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: loadRubricMarkdown('web'),
        },
      ],
    }),
  );

  server.resource(
    'rubric-mobile',
    'designmd://rubric/mobile',
    {
      description: 'Mobile App synthesis rubric (dual-theme Light & Dark DESIGN.md specification)',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: loadRubricMarkdown('mobile'),
        },
      ],
    }),
  );
}
