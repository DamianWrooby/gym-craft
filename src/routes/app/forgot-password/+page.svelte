<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    import { enhance } from '$app/forms';
    import { getToastStore } from '@skeletonlabs/skeleton';
    import { makeToast } from '$lib/utils/toasts.js';
    import Card from '@components/card/Card.svelte';
    import Spinner from '@components/loading/spinner/Spinner.svelte';
    import type { SubmitFunction } from '@sveltejs/kit';
    import type { ActionData } from './$types';

    export let form: ActionData;

    const toastStore = getToastStore();
    let loading = false;

    const onSubmit: SubmitFunction = () => {
        loading = true;
        return async ({ result, update }) => {
            loading = false;
            if (result.type === 'error') makeToast(toastStore, m.common_server_error(), 'variant-filled-error');
            else await update({ reset: false });
        };
    };
</script>

<Card width="1/4">
    <section class="grow flex flex-col justify-center">
        <h1 class="h1 text-2xl text-center font-bold">{m.forgot_password_heading()}</h1>
        {#if form && 'sent' in form}
            <p class="pt-5 text-center" role="status">{m.forgot_password_sent()}</p>
        {:else}
            <p class="pb-8 text-center">{m.forgot_password_subheading()}</p>
            <form method="POST" use:enhance={onSubmit}>
                <div class="p-1 max-w-sm m-auto pb-5">
                    <label class="label" for="email">{m.auth_email()}</label>
                    <input class="input" id="email" name="email" type="email" autocomplete="email" required />
                    {#if form && 'emailInvalid' in form}
                        <p class="text-error-500" role="alert">{m.register_email_invalid()}</p>
                    {:else if form && 'tooManyRequests' in form}
                        <p class="text-error-500" role="alert">{m.forgot_password_too_many()}</p>
                    {/if}
                </div>
                <div class="text-center">
                    <button class="btn variant-filled-primary" type="submit" disabled={loading}>
                        {#if loading}
                            <Spinner size={4} />
                        {/if}
                        <span>{m.forgot_password_submit()}</span>
                    </button>
                </div>
            </form>
        {/if}
        <p class="pt-5 text-center">
            <a class="text-primary-500 hover:text-primary-700" href="/app/login">{m.forgot_password_back()}</a>
        </p>
    </section>
</Card>
