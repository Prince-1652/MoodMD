import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  attachDerivedPlatform,
  createVersion,
  getBoardBySlug,
  getBoardDetail,
  getLatestVersion,
  getVersionById,
  getVersionByNumber,
  listBoards,
  upgradeVersionTheme,
  type DbInstance,
} from '@moodmd/db';
import {
  computeCanvasHash,
  downscaleImageForMcp,
  evaluateSynthesisState,
  expandTargetPlatforms,
  fillMissingTonalRamps,
  resolveDataDir,
  writeDesignMdFile,
} from '@moodmd/core';
import {
  DualPreviewTokensSchema,
  PlatformSchema,
  logger,
  type DesignVersion,
  type Platform,
} from '@moodmd/shared';

function jsonResult(data: unknown, isError = false) {
  return {
    isError,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function resolvePlatformMarkdown(
  ver: DesignVersion,
  platform?: Platform,
): { ok: true; markdown: string; platform: Platform } | { ok: false; error: string } {
  const hasWeb = Boolean(ver.design_md_web && ver.design_md_web.trim().length > 0);
  const hasMobile = Boolean(ver.design_md_mobile && ver.design_md_mobile.trim().length > 0);

  if (platform === 'web') {
    return hasWeb
      ? { ok: true, markdown: ver.design_md_web!, platform: 'web' }
      : { ok: false, error: `Version v${ver.version} does not have a 'web' DESIGN.md.` };
  }
  if (platform === 'mobile') {
    return hasMobile
      ? { ok: true, markdown: ver.design_md_mobile!, platform: 'mobile' }
      : { ok: false, error: `Version v${ver.version} does not have a 'mobile' DESIGN.md.` };
  }

  if (hasWeb && hasMobile) {
    return {
      ok: false,
      error: "Board has both 'web' and 'mobile' DESIGN.md files. Specify platform: 'web' or 'mobile'.",
    };
  }
  if (hasWeb) return { ok: true, markdown: ver.design_md_web!, platform: 'web' };
  if (hasMobile) return { ok: true, markdown: ver.design_md_mobile!, platform: 'mobile' };
  if (ver.design_md && ver.design_md.trim().length > 0) {
    return { ok: true, markdown: ver.design_md, platform: 'web' };
  }
  return { ok: false, error: `Version v${ver.version} has no DESIGN.md content.` };
}

export function registerMcpTools(server: McpServer, db: DbInstance): void {
  server.tool(
    'list_boards',
    'List all MoodMD boards, slugs, item counts, and latest/active version numbers.',
    {},
    async () => {
      const boards = listBoards(db);
      return jsonResult(boards);
    },
  );

  server.tool(
    'get_moodboard_for_synthesis',
    'Fetch board synthesis state (unchanged, derive_theme or derive_platform without images, or needs_synthesis with downscaled images, sticky notes, fonts, and previous version).',
    {
      slug: z.string().min(1),
      force: z.boolean().optional(),
    },
    async ({ slug, force }) => {
      const board = getBoardBySlug(db, slug);
      if (!board) {
        return jsonResult({ error: `Board not found: ${slug}` }, true);
      }

      const detail = getBoardDetail(db, board.id);
      if (!detail) {
        return jsonResult({ error: `Board detail missing: ${slug}` }, true);
      }

      const latestVersion = getLatestVersion(db, board.id);
      const activeVersion = board.active_version_id
        ? getVersionById(db, board.active_version_id)
        : null;
      const parentVersion = activeVersion ?? latestVersion;

      // Compare against latest's own parent baseline when active == latest and no feedback yet.
      let hashForCheck: string;
      if (
        latestVersion &&
        !force &&
        parentVersion?.id === latestVersion.id &&
        latestVersion.feedback_note.trim() === ''
      ) {
        const latestParent = latestVersion.parent_version_id
          ? getVersionById(db, latestVersion.parent_version_id)
          : null;
        hashForCheck = computeCanvasHash({
          assets: detail.assets,
          notes: detail.notes,
          fonts: detail.fonts,
          parentVersionId: latestVersion.parent_version_id,
          feedbackNote: latestParent?.feedback_note ?? '',
        });
      } else {
        hashForCheck = computeCanvasHash({
          assets: detail.assets,
          notes: detail.notes,
          fonts: detail.fonts,
          parentVersionId: parentVersion?.id ?? null,
          feedbackNote: parentVersion?.feedback_note ?? '',
        });
      }

      const decision = evaluateSynthesisState(
        detail.board,
        latestVersion,
        hashForCheck,
        Boolean(force),
      );

      if (decision.status === 'unchanged') {
        return jsonResult({
          status: 'unchanged',
          latest_version: latestVersion!.version,
          active_version: activeVersion?.version ?? null,
          canvas_hash: hashForCheck,
          target_platforms: decision.target_platforms,
          existing_platforms: decision.existing_platforms,
          message:
            'Moodboard semantic inputs and feedback have not changed since the latest version. Pass force=true to regenerate anyway.',
        });
      }

      const mappedFonts = detail.fonts.map((f) => ({
        id: f.id,
        font_family: f.font_family,
        filename: f.filename,
        notes: f.notes,
      }));

      if (decision.status === 'derive_theme') {
        return jsonResult({
          status: 'derive_theme',
          upgrade_version_id: latestVersion!.id,
          version: latestVersion!.version,
          existing_theme: decision.existing_theme,
          missing_theme: decision.missing_theme,
          missing_platforms: decision.missing_platforms,
          target_platforms: detail.board.target_platforms,
          existing_preview_tokens: decision.existing_preview_tokens,
          existing_design_md_web: latestVersion!.design_md_web,
          existing_design_md_mobile: latestVersion!.design_md_mobile,
          fonts: mappedFonts,
          canvas_hash: hashForCheck,
        });
      }

      if (decision.status === 'derive_platform') {
        return jsonResult({
          status: 'derive_platform',
          derive_for_version_id: latestVersion!.id,
          version: latestVersion!.version,
          missing_platforms: decision.missing_platforms,
          existing_platforms: decision.existing_platforms,
          preview_tokens: JSON.parse(latestVersion!.preview_tokens_json) as unknown,
          fonts: mappedFonts,
          canvas_hash: hashForCheck,
        });
      }

      const currentCanvasHash = computeCanvasHash({
        assets: detail.assets,
        notes: detail.notes,
        fonts: detail.fonts,
        parentVersionId: parentVersion?.id ?? null,
        feedbackNote: parentVersion?.feedback_note ?? '',
      });

      const summaryContext = {
        status: 'needs_synthesis' as const,
        board: {
          id: detail.board.id,
          slug: detail.board.slug,
          name: detail.board.name,
          description: detail.board.description,
          target_platforms: detail.board.target_platforms,
        },
        target_platforms: decision.target_platforms,
        canvas_hash: currentCanvasHash,
        current_input_hash: currentCanvasHash,
        parent_version: parentVersion
          ? {
              id: parentVersion.id,
              version: parentVersion.version,
              feedback_note: parentVersion.feedback_note,
              synthesis_summary: parentVersion.synthesis_summary,
              design_md_web: parentVersion.design_md_web,
              design_md_mobile: parentVersion.design_md_mobile,
              preview_tokens: JSON.parse(parentVersion.preview_tokens_json) as unknown,
            }
          : null,
        notes: detail.notes.map((n) => ({
          id: n.id,
          content: n.content,
        })),
        fonts: mappedFonts,
        assets: detail.assets.map((a) => ({
          id: a.id,
          filename: a.filename,
          notes: a.notes,
          width: a.width,
          height: a.height,
        })),
      };

      const content: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mimeType: string }
      > = [
        {
          type: 'text',
          text: JSON.stringify(summaryContext, null, 2),
        },
      ];

      const dataDir = resolveDataDir();
      // Keep aggregate raw image bytes under ~750 KB (~1 MB base64) so MCP host doesn't offload images to files.
      const perImageMaxBytes = Math.max(
        80_000,
        Math.min(300_000, Math.floor(750_000 / Math.max(1, detail.assets.length))),
      );
      for (const asset of detail.assets) {
        const absPath = path.join(dataDir, asset.rel_path);
        if (!fs.existsSync(absPath)) continue;
        const downscaled = await downscaleImageForMcp(absPath, { maxBytes: perImageMaxBytes });
        logger.info('Prepared MCP image asset', {
          filename: asset.filename,
          bytes: downscaled.bytes,
          budget: perImageMaxBytes,
        });
        content.push({
          type: 'text',
          text: `Image Asset: ${asset.filename} (${asset.width}x${asset.height}) | Notes: ${asset.notes || '(none)'}`,
        });
        content.push({
          type: 'image',
          data: downscaled.data,
          mimeType: downscaled.mimeType,
        });
      }

      return { content };
    },
  );

  server.tool(
    'save_design_version',
    'Save a new dual-theme DESIGN.md version, upgrade a legacy single-theme version in-place via upgrade_version_id, or attach a derived platform DESIGN.md via derive_for_version_id.',
    {
      slug: z.string().min(1),
      upgrade_version_id: z.string().min(1).optional(),
      derive_for_version_id: z.string().min(1).optional(),
      canvas_hash: z.string().min(1).optional(),
      input_hash: z.string().min(1).optional(),
      target_platforms: z.array(PlatformSchema).optional(),
      design_md: z.string().min(1).optional(),
      design_md_web: z.string().min(1).optional(),
      design_md_mobile: z.string().min(1).optional(),
      preview_tokens: z.record(z.unknown()).optional(),
      synthesis_summary: z.string().optional(),
      parent_version_id: z.string().optional(),
    },
    async ({
      slug,
      upgrade_version_id,
      derive_for_version_id,
      canvas_hash,
      input_hash,
      target_platforms,
      design_md,
      design_md_web,
      design_md_mobile,
      preview_tokens,
      synthesis_summary,
      parent_version_id,
    }) => {
      const board = getBoardBySlug(db, slug);
      if (!board) {
        return jsonResult({ error: `Board not found: ${slug}` }, true);
      }

      if (derive_for_version_id) {
        const targetVer = getVersionById(db, derive_for_version_id);
        if (!targetVer || targetVer.board_id !== board.id) {
          return jsonResult(
            { error: `Version not found for board "${slug}": ${derive_for_version_id}` },
            true,
          );
        }
        if (!design_md_web && !design_md_mobile) {
          return jsonResult(
            { error: 'Derive mode requires design_md_web and/or design_md_mobile.' },
            true,
          );
        }
        const updated = attachDerivedPlatform(db, derive_for_version_id, {
          design_md_web,
          design_md_mobile,
        })!;
        return jsonResult({
          id: updated.id,
          version: updated.version,
          board_slug: board.slug,
          derived: true,
          design_md_web: Boolean(updated.design_md_web),
          design_md_mobile: Boolean(updated.design_md_mobile),
        });
      }

      if (!preview_tokens) {
        return jsonResult({ error: 'preview_tokens is required.' }, true);
      }

      const parsed = DualPreviewTokensSchema.safeParse(preview_tokens);
      if (!parsed.success) {
        return jsonResult(
          {
            error: 'Invalid DualPreviewTokens schema (both modes.light and modes.dark are required)',
            issues: parsed.error.flatten(),
          },
          true,
        );
      }

      const requiredPlatforms = target_platforms ?? expandTargetPlatforms(board.target_platforms);
      const webMd =
        design_md_web ??
        (design_md && requiredPlatforms.length === 1 && requiredPlatforms[0] === 'web'
          ? design_md
          : undefined);
      const mobileMd =
        design_md_mobile ??
        (design_md && requiredPlatforms.length === 1 && requiredPlatforms[0] === 'mobile'
          ? design_md
          : undefined);

      const missingRequired = requiredPlatforms.filter((p) =>
        p === 'web' ? !webMd?.trim() : !mobileMd?.trim(),
      );
      if (missingRequired.length > 0) {
        return jsonResult(
          {
            error: `Missing required DESIGN.md content for platform(s): ${missingRequired.join(', ')}`,
          },
          true,
        );
      }

      const completedTokens = fillMissingTonalRamps(parsed.data);

      if (upgrade_version_id) {
        const targetVer = getVersionById(db, upgrade_version_id);
        if (!targetVer || targetVer.board_id !== board.id) {
          return jsonResult(
            { error: `Version not found for board "${slug}": ${upgrade_version_id}` },
            true,
          );
        }
        const upgraded = upgradeVersionTheme(db, upgrade_version_id, {
          preview_tokens_json: JSON.stringify(completedTokens),
          design_md_web: webMd,
          design_md_mobile: mobileMd,
        })!;
        return jsonResult({
          upgraded: true,
          id: upgraded.id,
          version: upgraded.version,
          board_slug: board.slug,
          design_md_web: Boolean(upgraded.design_md_web),
          design_md_mobile: Boolean(upgraded.design_md_mobile),
        });
      }

      const resolvedHash = canvas_hash ?? input_hash;
      if (!resolvedHash) {
        return jsonResult({ error: 'canvas_hash (or input_hash) is required for a new version.' }, true);
      }

      const created = createVersion(db, {
        board_id: board.id,
        parent_version_id: parent_version_id ?? board.active_version_id ?? null,
        canvas_hash: resolvedHash,
        design_md_web: webMd ?? null,
        design_md_mobile: mobileMd ?? null,
        preview_tokens_json: JSON.stringify(completedTokens),
        synthesis_summary: synthesis_summary ?? '',
      });

      return jsonResult({
        id: created.id,
        version: created.version,
        board_slug: board.slug,
        active_version_id: created.id,
        design_md_web: Boolean(created.design_md_web),
        design_md_mobile: Boolean(created.design_md_mobile),
      });
    },
  );

  server.tool(
    'get_design_md',
    'Return DESIGN.md for the active (or specified) version and platform of a board.',
    {
      slug: z.string().min(1),
      version: z.number().int().positive().optional(),
      platform: PlatformSchema.optional(),
    },
    async ({ slug, version, platform }) => {
      const board = getBoardBySlug(db, slug);
      if (!board) {
        return jsonResult({ error: `Board not found: ${slug}` }, true);
      }

      const ver =
        version !== undefined
          ? getVersionByNumber(db, board.id, version)
          : board.active_version_id
            ? getVersionById(db, board.active_version_id)
            : getLatestVersion(db, board.id);

      if (!ver) {
        return jsonResult({ error: `No matching design version found for "${slug}"` }, true);
      }

      const resolved = resolvePlatformMarkdown(ver, platform);
      if (!resolved.ok) {
        return jsonResult({ error: resolved.error }, true);
      }

      return {
        content: [{ type: 'text' as const, text: resolved.markdown }],
      };
    },
  );

  server.tool(
    'sync_design_md_to_project',
    'Write active (or specified) DESIGN.md into target_dir within DESIGNMD_ALLOWED_PROJECTS_DIR.',
    {
      slug: z.string().min(1),
      target_dir: z.string().min(1),
      version: z.number().int().positive().optional(),
      platform: PlatformSchema.optional(),
    },
    async ({ slug, target_dir, version, platform }) => {
      const board = getBoardBySlug(db, slug);
      if (!board) {
        return jsonResult({ error: `Board not found: ${slug}` }, true);
      }

      const ver =
        version !== undefined
          ? getVersionByNumber(db, board.id, version)
          : board.active_version_id
            ? getVersionById(db, board.active_version_id)
            : getLatestVersion(db, board.id);

      if (!ver) {
        return jsonResult({ error: `No matching design version found for "${slug}"` }, true);
      }

      const resolved = resolvePlatformMarkdown(ver, platform);
      if (!resolved.ok) {
        return jsonResult({ error: resolved.error }, true);
      }

      try {
        const result = writeDesignMdFile({
          targetPath: target_dir,
          content: resolved.markdown,
        });
        return jsonResult({
          writtenPath: result.writtenPath,
          version: ver.version,
          platform: resolved.platform,
          slug: board.slug,
        });
      } catch (err) {
        return jsonResult({ error: (err as Error).message }, true);
      }
    },
  );
}
