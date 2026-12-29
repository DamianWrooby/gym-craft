<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    import { applyAction, enhance } from '$app/forms';
    import { getToastStore } from '@skeletonlabs/skeleton';
    import { makeToast } from '$lib/utils/toasts.js';
    import Card from '@components/card/Card.svelte';
    import Spinner from '@components/loading/spinner/Spinner.svelte';
    import type { SubmitFunction } from '@sveltejs/kit';
    import type { ActionData, PageData } from './$types';

    export let data: PageData;
    export let form: ActionData;

    const toastStore = getToastStore();
    let loading = false;

    const onSubmit: SubmitFunction = () => {
        loading = true;
        return async ({ result }) => {
            loading = false;
            if (result.type === 'error') {
                makeToast(toastStore, m.common_server_error(), 'variant-filled-error');
                return;
            }
            await applyAction(result);
            if (result.type === 'redirect') {
                makeToast(toastStore, m.reset_password_success(), 'variant-filled-success');
            }
        };
    };
</script>

<Card width="1/4">
    <section class="grow flex flex-col justify-center">
        <h1 class="h1 text-2xl text-center font-bold">{m.reset_password_heading()}</h1>
        {#if !data.username || (form && 'linkInvalid' in form)}
            <p class="py-5 text-center" role="alert">{m.reset_password_link_invalid()}</p>
            <p class="text-center">
                <a class="text-primary-500 hover:text-primary-700" href="/app/forgot-password"
                    >{m.reset_password_request_new()}</a>
            </p>
        {:else}
            <p class="pb-8 text-center break-words">
                {m.reset_password_account()} <strong>{data.username}</strong>
            </p>
            <form method="POST" use:enhance={onSubmit}>
                <!-- Tells password managers which saved login to update. -->
                <input type="text" autocomplete="username" value={data.username} readonly hidden />
                <div class="p-1 max-w-sm m-auto">
                    <label class="label" for="password">{m.reset_password_new()}</label>
                    <input
                        class="input"
                        id="password"
                        name="password"
                        type="password"
                        autocomplete="new-password"
                        aria-describedby="password-rule"
                        required />
                    <p
                        id="password-rule"
                        class="text-sm pt-1"
                        class:text-error-500={form && 'passwordComplexity' in form}>
                        {m.register_password_rule()}
                    </p>
                </div>
                <div class="p-1 max-w-sm m-auto pb-5">
                    <label class="label" for="confirmPassword">{m.register_confirm_password()}</label>
                    <input
                        class="input"
                        id="confirmPassword"
                        name="confirmPassword"
                        type="password"
                        autocomplete="new-password"
                        required />
                    {#if form && 'passwordsExact' in form}
                        <p class="text-error-500" role="alert">{m.register_passwords_mismatch()}</p>
                    {/if}
                </div>
                <div class="text-center">
                    <button class="btn variant-filled-primary" type="submit" disabled={loading}>
                        {#if loading}
                            <Spinner size={4} />
                        {/if}
                        <span>{m.reset_password_submit()}</span>
                    </button>
                </div>
            </form>
        {/if}
    </section>
</Card>
