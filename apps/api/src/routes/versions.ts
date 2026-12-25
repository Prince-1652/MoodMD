import type { FastifyInstance } from 'fastify';
import { updateVersionFeedback, type DbInstance } from '@moodmd/db';
import { UpdateFeedbackSchema } from '@moodmd/shared';

export function registerVersionRoutes(app: FastifyInstance, db: DbInstance): void {
  app.patch<{ Params: { versionId: string } }>(
    '/api/versions/:versionId/feedback',
    async (request, reply) => {
      const parsed = UpdateFeedbackSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.flatten() });
      }
      const updated = updateVersionFeedback(
        db,
        request.params.versionId,
        parsed.data.feedback_note,
      );
      if (!updated) {
        return reply.status(404).send({ error: 'Version not found' });
      }
      return updated;
    },
  );
}
