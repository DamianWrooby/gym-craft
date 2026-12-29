import { m } from '$lib/paraglide/messages.js';
import { sendVerification } from '$lib/server/email-verification';
import { to } from 'await-to-js';
import { createResponse } from '$lib/utils/response';
import { assertOwnership } from '$lib/server/auth';
import type { RequestEvent } from './$types';

export async function POST(event: RequestEvent): Promise<Response> {
    const user = assertOwnership(event, event.params.userId);

    const [verificationError, result] = await to(sendVerification(user));
    if (verificationError) return createResponse(400, { message: m.api_verify_not_sent() });

    if (result === 'limited') return createResponse(429, { message: m.verify_resend_limited() });

    return createResponse(200, { message: m.home_verify_sent() });
}
