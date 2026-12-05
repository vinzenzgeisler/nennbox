import type { RequestContext } from './context.js';
import type {
  ArtifactJobEnqueueInput,
  ArtifactJobEnqueueResult,
  ArtifactJobRepository,
} from './artifact-model.js';

export function queueArtifactJob(
  ctx: RequestContext,
  repository: ArtifactJobRepository,
  input: ArtifactJobEnqueueInput,
): Promise<ArtifactJobEnqueueResult> {
  if (input.kind === 'entries_csv' && !ctx.permissions.has('role:admin'))
    throw new Error('Forbidden');
  return repository.enqueue(ctx, input);
}
