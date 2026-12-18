import type { RequestContext } from '@nennbox/core';

export const actorOf = (ctx: RequestContext) =>
  ctx.subject
    ? `${ctx.subject.issuer}#${ctx.subject.subject}`
    : ctx.correlationId;
