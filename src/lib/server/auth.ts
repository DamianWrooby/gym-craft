import { error, type RequestEvent } from '@sveltejs/kit';

interface AuthenticatedUser {
    id: string;
    name: string;
    email: string;
    role: string;
}

export function getAuthenticatedUser(event: RequestEvent): AuthenticatedUser {
    const user = event.locals.user;
    if (!user) {
        error(401, 'Unauthorized');
    }
    return user;
}

export function assertOwnership(event: RequestEvent, resourceUserId: string): AuthenticatedUser {
    const user = getAuthenticatedUser(event);
    if (user.id !== resourceUserId) {
        error(403, 'Forbidden');
    }
    return user;
}
