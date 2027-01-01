import { User } from './models/user.model';

declare global {
    declare namespace App {
        interface Locals {
            user: User;
        }

        interface Error {
            message: string;
            /** The server could not be reached, so the page did not load. */
            unreachable?: boolean;
        }

        interface Platform {}

        interface Session {}

        interface Stuff {}

        interface PageData {}
    }
}
