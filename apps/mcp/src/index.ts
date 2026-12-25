import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { closeDb, openDb, runMigrations } from '@moodmd/db';
import { ensureDataDirs } from '@moodmd/core';
import { logger } from '@moodmd/shared';
import { registerMcpResources } from './resources.js';
import { registerMcpTools } from './tools.js';

async function main() {
  ensureDataDirs();
  const db = openDb();
  runMigrations(db);

  const server = new McpServer({
    name: 'moodmd',
    version: '0.1.0',
  });

  registerMcpResources(server, db);
  registerMcpTools(server, db);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info('MoodMD MCP server connected on stdio');

  const cleanup = () => {
    db.close();
    closeDb();
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

main().catch((err) => {
  logger.error('Fatal MCP error', { error: (err as Error).message });
  process.exit(1);
});
